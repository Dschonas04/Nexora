// Runtime settings: the ones an administrator changes from the browser.
//
// The split against config.conf is deliberate. What has to be known before the
// database is open, its address, the listening port, the signing secret,
// lives in the file. What may change while the server runs lives here, because
// nobody can edit a file inside a container from a web page.
//
// Values are cached in memory and re-read only when something writes, so the
// hot paths (every registration, every upload) cost a map lookup rather than a
// query.
package handlers

import (
	"context"
	"log"
	"net/http"
	"strconv"
	"strings"
	"sync"
	"time"

	"github.com/jackc/pgx/v5"

	"nexora/internal/config"
	"nexora/internal/lizenz"
	"nexora/internal/middleware"
)

// Einstellung describes one setting for the interface: what it is called, what
// it means, and what can go wrong. The descriptions travel to the
// browser so the page does not carry its own copy that drifts. Short lines on
// purpose: the settings page is a switchboard, not a manual.
type Einstellung struct {
	Schluessel string `json:"key"`
	Wert       string `json:"value"`
	Art        string `json:"type"` // "janein", "zahl", "text", "liste"
	Titel      string `json:"title"`
	Erklaerung string `json:"description"`
	Warnung    string `json:"warning,omitempty"`
	Vorgabe    string `json:"default"`
	Umgebung   string `json:"fromEnv,omitempty"` // env var that overrides this key at start
	AusDatei   bool   `json:"fromFile"`          // true: value still comes from config.conf
	// Hinterlegt: for a secret the value never travels to the browser, only
	// whether one is stored.
	Hinterlegt   bool   `json:"isSet,omitempty"`
	GeaendertVon string `json:"updatedBy,omitempty"`
	GeaendertAm  string `json:"updatedAt,omitempty"`
}

// bekannt lists every setting that may be changed at runtime. A key that is not
// in here is rejected, otherwise a crafted request could write arbitrary rows
// into the table and a later reader would trust them.
var bekannt = map[string]struct {
	Art        string
	Titel      string
	Erklaerung string
	Warnung    string
}{
	"sicherung_token": {
		Art:        "text",
		Titel:      "Losungswort für die Sicherung",
		Erklaerung: "Leer: Sicherung nur aus dem Panel, mit Anmeldung. Gesetzt: GET /api/system/backup nimmt statt der Sitzung dieses Wort an.",
		Warnung:    "Das Archiv enthält alles: Passwort-Hashes, Freigabe-Tokens, Anhänge. Gesetzt und verwaltet unter Wartung.",
	},
	"registration_open": {
		Art:        "janein",
		Titel:      "Selbstregistrierung",
		Erklaerung: "An: POST /api/auth/register steht offen. Aus: 403, Konten legt nur ein Administrator an. Das allererste Konto entsteht in beiden Fällen und wird Administrator.",
		Warnung:    "Für eine erreichbare Instanz aus, sonst genügt die Adresse zum Anlegen eines Kontos.",
	},
	"zweitfaktor_pflicht": {
		Art:        "janein",
		Titel:      "Zweiter Faktor vorgeschrieben",
		Erklaerung: "An: jedes Konto wird nach dem Anmelden zur Einrichtung geführt und kann den zweiten Faktor nicht mehr selbst abschalten. Aus: jeder entscheidet für sich. Konten aus SSO bringen ihren zweiten Faktor vom Anbieter mit und sind davon nicht betroffen.",
		Warnung:    "Vor dem Einschalten selbst einrichten. Wer keinen zweiten Faktor hat, kommt sonst nur noch über die Einrichtung weiter.",
	},
	"zweitfaktor_aussteller": {
		Art:        "text",
		Titel:      "Name in der Authenticator-App",
		Erklaerung: "Steht als Aussteller im QR-Code und damit über dem Code in der App. Leer: Nexora. Sinnvoll, wenn jemand mehrere Instanzen im selben Telefon hat.",
	},
	"allowed_domains": {
		Art:        "liste",
		Titel:      "Erlaubte E-Mail-Domänen",
		Erklaerung: "Kommagetrennt, verglichen wird der Teil hinter dem @ auf Gleichheit, in Kleinbuchstaben. Leer = keine Prüfung. Greift nur bei der Selbstregistrierung, nicht bei LDAP, SSO oder angelegten Konten.",
	},
	"max_attachment_mb": {
		Art:        "zahl",
		Titel:      "Größte Datei je Anhang (MB)",
		Erklaerung: "Grenze je einzelner Datei, geprüft beim Hochladen. Darüber entscheidet der Platz im Datenverzeichnis oder im Objektspeicher.",
		Warnung:    "In der Kette gilt der kleinste Wert. client_max_body_size im vorgeschalteten nginx bricht die Übertragung ab, bevor Nexora sie sieht. Die Messung unten ermittelt, was wirklich durchkommt.",
	},
	"session_hours": {
		Art:        "zahl",
		Titel:      "Gültigkeit einer Anmeldung (Stunden)",
		Erklaerung: "Laufzeit einer Zeile in der Tabelle sitzungen und des dazugehörigen JWT. Ab der Hälfte der Laufzeit setzt der nächste Aufruf beides neu, samt Cookie.",
		Warnung:    "Wirkt auf neu angelegte und auf verlängerte Sitzungen. Bereits offene behalten ihre Frist bis zur nächsten Verlängerung.",
	},
	"trash_days": {
		Art:        "zahl",
		Titel:      "Papierkorb leert sich nach (Tagen)",
		Erklaerung: "Frist ab dem Löschen. 0 = kein Ablauf. Ein Lauf je Stunde, instanzweit, entfernt Seite, Versionen und Anhänge.",
		Warnung:    "Löscht endgültig, ohne Rückfrage. Wiederherstellung nur aus einer Sicherung der Datenbank.",
	},
	"search_dictionary": {
		Art:        "text",
		Titel:      "Wörterbuch der Volltextsuche",
		Erklaerung: "PostgreSQL-Textsuchkonfiguration für to_tsvector: german, english oder simple. simple stemmt nicht und trifft dafür in keiner Sprache daneben.",
		Warnung:    "Die Spalte ist mit dem alten Wörterbuch erzeugt. Erst ein Neuaufbau des Suchindex stellt sie um.",
	},
	"echtzeit": {
		Art:        "janein",
		Titel:      "Gemeinsames Bearbeiten",
		Erklaerung: "Änderungen laufen als einzelne Schritte über WebSocket, jeder Reiter sieht sie sofort. Schreibrecht kommt aus der Freigabe der Seite.",
		Warnung:    "Aus = die Seite wird beim Speichern vollständig geschrieben, der letzte Schreiber gewinnt. Die Konflikterkennung bleibt.",
	},
	// Sign-in through an identity provider (paid extra "sso"). Set here, these
	// take effect at once, no restart: the provider is looked up anew at every
	// sign-in anyway. config.conf and the environment stay the fallback.
	"public_url": {
		Art:        "text",
		Titel:      "Öffentliche Adresse",
		Erklaerung: "Die Adresse, unter der der Browser Nexora aufruft, ohne Schrägstrich am Ende, etwa https://wiki.example.de. Daraus entsteht die Rücksprungadresse für SSO, dazu die Links in Mails und Webhooks.",
	},
	"oidc_enabled": {
		Art:        "janein",
		Titel:      "Anmeldung über SSO",
		Erklaerung: "An: Die Anmeldeseite zeigt einen Knopf für den Anbieter. Konten werden über die bestätigte E-Mail-Adresse gefunden oder beim ersten Mal angelegt. Ein bestehendes Konto mit Passwort muss unter Konten für SSO freigegeben werden.",
		Warnung:    "Braucht Aussteller, Client-ID und öffentliche Adresse. Die Anmeldung mit Passwort bleibt daneben bestehen.",
	},
	"oidc_issuer": {
		Art:        "text",
		Titel:      "Aussteller (Issuer)",
		Erklaerung: "Adresse des Realms beim Anbieter, bei Keycloak https://host:8180/realms/<realm>. Nexora liest darunter /.well-known/openid-configuration.",
	},
	"oidc_client_id": {
		Art:        "text",
		Titel:      "Client-ID",
		Erklaerung: "Name des Clients beim Anbieter. Dort als Rücksprungadresse <öffentliche Adresse>/api/auth/oidc/callback eintragen.",
	},
	"oidc_secret": {
		Art:        "geheim",
		Titel:      "Client-Geheimnis",
		Erklaerung: "Das Geheimnis des vertraulichen Clients. Wird nie angezeigt, nur ersetzt. Leer bei einem öffentlichen Client.",
	},
	"oidc_button_text": {
		Art:        "text",
		Titel:      "Beschriftung des Knopfes",
		Erklaerung: "Steht auf dem Knopf der Anmeldeseite, etwa „Mit Keycloak anmelden“.",
	},
	"oidc_admin_group": {
		Art:        "text",
		Titel:      "Gruppe für Administratoren",
		Erklaerung: "Wer diese Gruppe im Token führt, wird Administrator, sofern das Konto über SSO angelegt wurde. Leer: niemand wird über SSO Administrator.",
	},
	// A language model answers questions about the wiki and writes flashcards.
	// Any server with the OpenAI interface; without an address there are cards
	// by the rules only, and no questions.
	"lernen_ki_adresse": {
		Art:        "text",
		Titel:      "Sprachmodell: Adresse",
		Erklaerung: "Basisadresse einer OpenAI-kompatiblen Schnittstelle, etwa http://ollama:11434/v1 oder https://llm.example.org/v1. Damit gibt es „Fragen ans Wiki“ und Lernkarten vom Sprachmodell. Leer: beides aus.",
		Warnung:    "Text aus den Seiten geht an diese Adresse: passende Abschnitte bei einer Frage, die ganze Seite bei Lernkarten, alle Seiten für die Suche nach Bedeutung.",
	},
	"lernen_ki_modell": {
		Art:        "text",
		Titel:      "Sprachmodell: Modell",
		Erklaerung: "Name des Modells, wie der Server ihn erwartet, etwa llama3.1:8b oder gemma-3-12b-it.",
	},
	"lernen_ki_schluessel": {
		Art:        "geheim",
		Titel:      "Sprachmodell: Schlüssel",
		Erklaerung: "Wird als Bearer-Token mitgeschickt. Leer für lokale Server ohne Anmeldung. Wird nie angezeigt, nur ersetzt.",
	},
	"fragen_modell": {
		Art:        "text",
		Titel:      "Suche nach Bedeutung: Modell",
		Erklaerung: "Name eines Embedding-Modells auf demselben Server, etwa embeddinggemma. Damit finden Fragen auch Seiten, die andere Wörter benutzen. Leer: Fragen suchen nur nach Wörtern.",
		Warnung:    "Nach einem Wechsel werden alle Seiten neu berechnet. Bis dahin finden Fragen weniger.",
	},
	"seitenbreite": {
		Art:        "auswahl",
		Titel:      "Breite einer Seite",
		Erklaerung: "Vorgabe für Seiten ohne eigene Angabe. voll = ganze Fensterbreite, normal = fester Satzspiegel.",
		Warnung:    "Seiten mit eigenem Wert behalten ihn.",
	},
}

// reihenfolge is the order the administration shows the settings in. What is
// missing here cannot be set in the browser, see TestJedeEinstellungIstSichtbar.
var reihenfolge = []string{
	"registration_open", "allowed_domains",
	"zweitfaktor_pflicht", "zweitfaktor_aussteller",
	"max_attachment_mb", "session_hours", "trash_days", "search_dictionary",
	"echtzeit",
	"seitenbreite",
	"lernen_ki_adresse", "lernen_ki_modell", "fragen_modell", "lernen_ki_schluessel",
	"public_url", "oidc_enabled", "oidc_issuer", "oidc_client_id", "oidc_secret",
	"oidc_button_text", "oidc_admin_group",
}

// umgebungsname maps a setting to the environment variable that overrides it at
// start. Only the keys that config.go actually reads are in here, naming one
// that is never read would send someone hunting for an effect that cannot
// happen. What is missing lives in the database alone.
var umgebungsname = map[string]string{
	"registration_open": "NEXORA_REGISTRATION_OPEN",
	"allowed_domains":   "NEXORA_ALLOWED_DOMAINS",
	"max_attachment_mb": "NEXORA_MAX_ATTACHMENT_MB",
	"session_hours":     "NEXORA_SESSION_HOURS",
	"search_dictionary": "NEXORA_SEARCH_DICTIONARY",
	"public_url":        "NEXORA_PUBLIC_URL",
	"oidc_enabled":      "NEXORA_OIDC_ENABLED",
	"oidc_issuer":       "NEXORA_OIDC_ISSUER",
	"oidc_client_id":    "NEXORA_OIDC_CLIENT_ID",
	"oidc_secret":       "NEXORA_OIDC_SECRET",
	"oidc_button_text":  "NEXORA_OIDC_BUTTON_TEXT",
	"oidc_admin_group":  "NEXORA_OIDC_ADMIN_GROUP",
}

// grundtoene are the permitted base tones. A fixed list instead of free
// input: the colour values behind the names live in the stylesheet, and an
// unknown name would produce an interface without colours. Since the move the
// tone is chosen on the account (see aussehen.go), no longer in the
// administration.
var grundtoene = map[string]bool{"weiss": true, "grau": true, "dunkel": true}

// speicher keeps the values in memory.
var speicher struct {
	sync.RWMutex
	werte map[string]string
	basis config.Konfig // what came from the file, as a fallback
}

// EinstellungenLaden fills the cache at startup. Rows in the database win over
// the file: they were set deliberately and later.
func (s *Server) EinstellungenLaden(ctx context.Context, k config.Konfig) {
	speicher.Lock()
	defer speicher.Unlock()

	speicher.basis = k
	speicher.werte = map[string]string{}

	var schluessel, wert string
	rows, _ := s.Pool.Query(ctx, `SELECT schluessel, wert FROM einstellungen`)
	_, err := pgx.ForEachRow(rows, []any{&schluessel, &wert}, func() error {
		if _, ok := bekannt[schluessel]; ok {
			speicher.werte[schluessel] = wert
		}
		return nil
	})
	if err != nil {
		log.Printf("Einstellungen laden: %v", err)
	}
	if len(speicher.werte) > 0 {
		log.Printf("Einstellungen: %d Werte aus der Datenbank überschreiben die Datei", len(speicher.werte))
	}
}

// wert returns the effective value: database first, then the file.
func wert(schluessel string) string {
	speicher.RLock()
	defer speicher.RUnlock()
	if v, ok := speicher.werte[schluessel]; ok {
		return v
	}
	return ausDatei(schluessel, speicher.basis)
}

func ausDatei(schluessel string, k config.Konfig) string {
	switch schluessel {
	case "registration_open":
		return janein(k.RegistrierungOffen)
	case "allowed_domains":
		return strings.Join(k.ErlaubteDomaenen, ", ")
	case "max_attachment_mb":
		return strconv.Itoa(k.MaxAnhangMB)
	case "trash_days":
		return strconv.Itoa(k.PapierkorbTage)
	case "session_hours":
		return strconv.Itoa(k.SitzungStunden)
	case "search_dictionary":
		return k.SuchWoerterbuch
	case "echtzeit":
		return "ja"
	case "seitenbreite":
		return "voll"
	case "zweitfaktor_pflicht":
		return "nein"
	case "zweitfaktor_aussteller":
		return "Nexora"
	case "public_url":
		return k.OeffentlicheURL
	case "oidc_enabled":
		return janein(k.OIDCAktiv)
	case "oidc_issuer":
		return k.OIDCAussteller
	case "oidc_client_id":
		return k.OIDCClientID
	case "oidc_secret":
		return k.OIDCGeheimnis
	case "oidc_button_text":
		return k.OIDCKnopfText
	case "oidc_admin_group":
		return k.OIDCGruppeAdmin
	}
	return ""
}

func janein(b bool) string {
	if b {
		return "ja"
	}
	return "nein"
}

// RegistrierungOffen, ErlaubteDomaenen and MaxAnhangBytes are the questions the
// handlers actually ask. They read from the cache so a change takes effect at
// once, without a restart.
func RegistrierungOffen() bool { return wert("registration_open") == "ja" }

// ZweitfaktorPflicht says whether the instance requires the second factor of
// every account.
func ZweitfaktorPflicht() bool { return wert("zweitfaktor_pflicht") == "ja" }

// ZweitfaktorAussteller is the name the entry appears under in the
// authenticator app. Empty would be a nameless row there, which is why it falls
// back to the name of the program.
func ZweitfaktorAussteller() string {
	if a := strings.TrimSpace(wert("zweitfaktor_aussteller")); a != "" {
		return a
	}
	return "Nexora"
}

// echtzeitAn reports whether collaborative editing is allowed. The UI asks
// first and the realtime layer checks again: a disabled feature that can be
// abused via an open path is not considered off.
func (s *Server) echtzeitAn() bool { return wert("echtzeit") == "ja" }

// Seitenbreite is the default width for pages that do not specify one. An
// unknown value would create a CSS class that does not exist and therefore
// fall back to the narrow layout, so we validate it here rather than in the
// client.
func Seitenbreite() string {
	b := wert("seitenbreite")
	if !breiten[b] || b == "" {
		return "voll"
	}
	return b
}

func ErlaubteDomaenen() []string {
	var out []string
	for _, t := range strings.Split(wert("allowed_domains"), ",") {
		if t = strings.TrimSpace(strings.ToLower(t)); t != "" {
			out = append(out, t)
		}
	}
	return out
}

func MaxAnhangBytes() int64 {
	n, err := strconv.Atoi(wert("max_attachment_mb"))
	if err != nil || n <= 0 {
		return maxUploadBytes
	}
	return int64(n) << 20
}

// PapierkorbTage is the deadline after which a deleted page disappears by
// itself. 0 means never, and then the trash stays until somebody empties it.
func PapierkorbTage() int {
	n, err := strconv.Atoi(wert("trash_days"))
	if err != nil || n < 0 {
		return 30
	}
	return n
}

// EinfuhrGrenze is the ceiling for one import as a whole.
//
// Derived from the attachment limit rather than a setting of its own: an archive
// contains many files, and the attachment limit still applies to each one inside
// it. A second knob governing the same thing in the large would be one more
// adjustment that eventually contradicts the first.
func EinfuhrGrenze() int64 {
	return MaxAnhangBytes() * 8
}

// SitzungDauer is how long a newly issued token stays valid. Only new sign-ins
// are affected: a token already handed out carries its own expiry and cannot be
// shortened afterwards.
func SitzungDauer() time.Duration {
	return time.Duration(SitzungStunden()) * time.Hour
}

// SitzungStunden is the same figure in hours. The database counts in hours, not
// in nanoseconds.
func SitzungStunden() int {
	n, err := strconv.Atoi(wert("session_hours"))
	if err != nil || n <= 0 {
		return 12
	}
	return n
}

// istHexFarbe checks #rrggbb. Deliberately narrow: the value is written into a
// CSS variable in the browser, and whatever ends up there has to be harmless.
func istHexFarbe(s string) bool {
	if len(s) != 7 || s[0] != '#' {
		return false
	}
	for _, c := range s[1:] {
		if !((c >= '0' && c <= '9') || (c >= 'a' && c <= 'f') || (c >= 'A' && c <= 'F')) {
			return false
		}
	}
	return true
}

// Design serves the appearance to every signed-in account, not only to
// administrators: the administration is closed to ordinary accounts, but the
// appearance is not -- it is their own.
//
// Base tone and accent come from the account's row, the page width remains a
// matter for the instance. Hence the two origins in one response.
func (s *Server) Design(w http.ResponseWriter, r *http.Request) {
	a := s.aussehenLesen(r)
	writeJSON(w, http.StatusOK, map[string]string{
		"baseColor": a.Grundton,
		"language":  a.Sprache,
		"accent":    a.Akzent,
		// The width sits here and not among the settings: those are reserved
		// for administrators, and this value is needed by everyone who looks at
		// a page.
		"pageWidth": Seitenbreite(),
	})
}

// ListEinstellungen returns every changeable setting with its description.
func (s *Server) ListEinstellungen(w http.ResponseWriter, r *http.Request) {
	if !s.isAdmin(r.Context(), middleware.UserID(r)) {
		writeErr(w, http.StatusForbidden, "nur für Administratoren")
		return
	}

	// Origin and last change travel along: an administrator should see whether a
	// value still comes from the file or whether somebody set it here.
	type aenderung struct{ von, am string }
	art := map[string]aenderung{}
	var k string
	var a aenderung
	rows, _ := s.Pool.Query(r.Context(),
		`SELECT schluessel, geaendert_von, to_char(geaendert_am, 'YYYY-MM-DD HH24:MI') FROM einstellungen`)
	if _, err := pgx.ForEachRow(rows, []any{&k, &a.von, &a.am}, func() error { art[k] = a; return nil }); err != nil {
		writeErr(w, http.StatusInternalServerError, "query failed")
		return
	}

	speicher.RLock()
	basis := speicher.basis
	gesetzt := map[string]bool{}
	for k := range speicher.werte {
		gesetzt[k] = true
	}
	speicher.RUnlock()

	// A fixed order: a map iterates at random, and a page whose fields swap
	// places on every load is unusable.

	liste := make([]Einstellung, 0, len(reihenfolge))
	for _, k := range reihenfolge {
		b := bekannt[k]
		e := Einstellung{
			Schluessel: k,
			Wert:       wert(k),
			Art:        b.Art,
			Titel:      b.Titel,
			Erklaerung: b.Erklaerung,
			Warnung:    b.Warnung,
			Vorgabe:    ausDatei(k, basis),
			Umgebung:   umgebungsname[k],
			AusDatei:   !gesetzt[k],
		}
		if a, ok := art[k]; ok {
			e.GeaendertVon, e.GeaendertAm = a.von, a.am
		}
		if b.Art == "geheim" {
			e.Hinterlegt = e.Wert != ""
			e.Wert, e.Vorgabe = "", ""
		}
		liste = append(liste, e)
	}
	writeJSON(w, http.StatusOK, liste)
}

type setzenReq struct {
	Schluessel string `json:"key"`
	Wert       string `json:"value"`
}

// SetzeEinstellung writes one setting.
func (s *Server) SetzeEinstellung(w http.ResponseWriter, r *http.Request) {
	uid := middleware.UserID(r)
	if !s.isAdmin(r.Context(), uid) {
		writeErr(w, http.StatusForbidden, "nur für Administratoren")
		return
	}

	var req setzenReq
	if err := decode(r, &req); err != nil {
		writeErr(w, http.StatusBadRequest, "invalid body")
		return
	}
	b, ok := bekannt[req.Schluessel]
	if !ok {
		// Unknown keys are rejected rather than stored. Otherwise arbitrary rows
		// could be placed here that a later reader would trust.
		writeErr(w, http.StatusBadRequest, "unbekannte Einstellung")
		return
	}

	wertNeu := strings.TrimSpace(req.Wert)
	switch b.Art {
	case "janein":
		if wertNeu != "ja" && wertNeu != "nein" {
			writeErr(w, http.StatusBadRequest, "erwartet ja oder nein")
			return
		}
	case "zahl":
		n, err := strconv.Atoi(wertNeu)
		// Zero is only a value for the trash, where it means "never by itself".
		// For an attachment limit or a session lifetime it would be an instance
		// that accepts nothing or signs nobody in.
		if err != nil || n < 0 || (n == 0 && req.Schluessel != "trash_days") {
			writeErr(w, http.StatusBadRequest, "erwartet eine Zahl größer null")
			return
		}
		if req.Schluessel == "trash_days" && n > 3650 {
			writeErr(w, http.StatusBadRequest, "höchstens 3650 Tage")
			return
		}
		if req.Schluessel == "max_attachment_mb" && n > 2048 {
			writeErr(w, http.StatusBadRequest, "höchstens 2048 MB")
			return
		}
		// An upper bound so nobody accidentally sets a session to years: 8760
		// hours are one year, and beyond that the figure is a typo in practice.
		if req.Schluessel == "session_hours" && n > 8760 {
			writeErr(w, http.StatusBadRequest, "höchstens 8760 Stunden, das ist ein Jahr")
			return
		}
	case "auswahl":
		// An empty width exists only on a PAGE ("as the instance provides it");
		// as the default itself it would be a reference to itself.
		if req.Schluessel == "seitenbreite" && (wertNeu == "" || !breiten[wertNeu]) {
			writeErr(w, http.StatusBadRequest, "erwartet normal, breit oder voll")
			return
		}
	case "geheim":
		// Nothing to check; an empty value removes the secret.
	case "text":
		if (req.Schluessel == "public_url" || req.Schluessel == "oidc_issuer" || req.Schluessel == "lernen_ki_adresse") && wertNeu != "" {
			wertNeu = strings.TrimRight(wertNeu, "/")
			if !strings.HasPrefix(wertNeu, "https://") && !strings.HasPrefix(wertNeu, "http://") {
				writeErr(w, http.StatusBadRequest, "erwartet eine Adresse mit https://")
				return
			}
		}
		if req.Schluessel == "search_dictionary" {
			switch wertNeu {
			case "german", "english", "simple":
			default:
				writeErr(w, http.StatusBadRequest, "erwartet german, english oder simple")
				return
			}
		}
	}

	// Self-registration must not be switched off while there is no account at
	// all, or nobody could get in any more, since the first account becomes the
	// administrator.
	if req.Schluessel == "registration_open" && wertNeu == "nein" {
		var anzahl int
		_ = s.Pool.QueryRow(r.Context(), `SELECT count(*) FROM users`).Scan(&anzahl)
		if anzahl == 0 {
			writeErr(w, http.StatusBadRequest, "es existiert noch kein Konto. Das erste muss sich anlegen können.")
			return
		}
	}

	var name string
	_ = s.Pool.QueryRow(r.Context(), `SELECT name FROM users WHERE id=$1`, uid).Scan(&name)

	_, err := s.Pool.Exec(r.Context(),
		`INSERT INTO einstellungen (schluessel, wert, geaendert_von) VALUES ($1, $2, $3)
		 ON CONFLICT (schluessel) DO UPDATE
		 SET wert = EXCLUDED.wert, geaendert_am = now(), geaendert_von = EXCLUDED.geaendert_von`,
		req.Schluessel, wertNeu, name)
	if err != nil {
		writeErr(w, http.StatusInternalServerError, "konnte nicht gespeichert werden")
		return
	}

	speicher.Lock()
	speicher.werte[req.Schluessel] = wertNeu
	speicher.Unlock()

	// A secret neither goes into the audit trail nor back to the browser.
	sichtbar := wertNeu
	if b.Art == "geheim" {
		sichtbar = ""
		if wertNeu != "" {
			sichtbar = "(geändert)"
		}
	}
	s.spurAusRequest(r, AktEinstellung, "einstellung", req.Schluessel, b.Titel,
		map[string]any{"wert": sichtbar})
	writeJSON(w, http.StatusOK, map[string]string{"value": sichtbar})
}

// einstellungSchreiben stores a value and brings the cache along with it.
//
// Extracted because, besides `SetzeEinstellung`, a second path also writes
// (the generated passphrase for metrics). Two identical INSERTs would be two
// chances to forget updating the in-memory cache, leaving the database with
// the new value while the cache still returned the old.
func (s *Server) einstellungSchreiben(ctx context.Context, schluessel, wertNeu string) error {
	_, err := s.Pool.Exec(ctx,
		`INSERT INTO einstellungen (schluessel, wert, geaendert_von) VALUES ($1, $2, $3)
		 ON CONFLICT (schluessel) DO UPDATE
		 SET wert = EXCLUDED.wert, geaendert_am = now(), geaendert_von = EXCLUDED.geaendert_von`,
		schluessel, wertNeu, "")
	if err != nil {
		return err
	}
	speicher.Lock()
	speicher.werte[schluessel] = wertNeu
	speicher.Unlock()
	return nil
}

// speicherOeffentlicheURL is the address the instance can be reached at, as
// far as anybody has entered one.
func speicherOeffentlicheURL() string {
	return strings.TrimRight(wert("public_url"), "/")
}

// LoescheEinstellung removes the override and lets the file value take over
// again. Useful when someone is unsure what they changed.
func (s *Server) LoescheEinstellung(w http.ResponseWriter, r *http.Request) {
	uid := middleware.UserID(r)
	if !s.isAdmin(r.Context(), uid) {
		writeErr(w, http.StatusForbidden, "nur für Administratoren")
		return
	}
	schluessel := r.URL.Query().Get("key")
	if _, ok := bekannt[schluessel]; !ok {
		writeErr(w, http.StatusBadRequest, "unbekannte Einstellung")
		return
	}
	if _, err := s.Pool.Exec(r.Context(),
		`DELETE FROM einstellungen WHERE schluessel=$1`, schluessel); err != nil {
		writeErr(w, http.StatusInternalServerError, "konnte nicht zurückgesetzt werden")
		return
	}
	speicher.Lock()
	delete(speicher.werte, schluessel)
	speicher.Unlock()

	s.spurAusRequest(r, AktEinstellungZurueck, "einstellung", schluessel, "", nil)
	// A secret falls back to the file value, which must not reach the browser
	// either.
	zurueck := wert(schluessel)
	if bekannt[schluessel].Art == "geheim" {
		zurueck = ""
	}
	writeJSON(w, http.StatusOK, map[string]string{"value": zurueck})
}

// SystemZustand is the read-only half of the settings page: what cannot be
// changed here, plus the numbers an administrator wants at a glance.
func (s *Server) SystemZustand(w http.ResponseWriter, r *http.Request) {
	if !s.isAdmin(r.Context(), middleware.UserID(r)) {
		writeErr(w, http.StatusForbidden, "nur für Administratoren")
		return
	}
	ctx := r.Context()

	zahl := func(sql string) int {
		var n int
		_ = s.Pool.QueryRow(ctx, sql).Scan(&n)
		return n
	}

	speicher.RLock()
	k := speicher.basis
	speicher.RUnlock()

	var dbGroesse, dbVersion string
	_ = s.Pool.QueryRow(ctx, `SELECT pg_size_pretty(pg_database_size(current_database()))`).Scan(&dbGroesse)
	_ = s.Pool.QueryRow(ctx, `SHOW server_version`).Scan(&dbVersion)

	// The largest tables, so it is visible where the space goes. Without that
	// "8711 kB" stays a number that says nothing.
	type tabelle struct {
		Name   string `json:"name"`
		Zeilen int64  `json:"rows"`
		Platz  string `json:"bytes"`
	}
	rows, _ := s.Pool.Query(ctx, `
		SELECT c.relname,
		       coalesce(s.n_live_tup, 0),
		       pg_size_pretty(pg_total_relation_size(c.oid))
		FROM pg_class c
		JOIN pg_namespace n ON n.oid = c.relnamespace
		LEFT JOIN pg_stat_user_tables s ON s.relid = c.oid
		WHERE c.relkind = 'r' AND n.nspname = 'public'
		ORDER BY pg_total_relation_size(c.oid) DESC
		LIMIT 12`)
	tabellen, err := pgx.CollectRows(rows, pgx.RowToStructByPos[tabelle])
	if err != nil {
		log.Printf("Systemübersicht, Tabellen: %v", err)
	}

	// Attachments take space on disk, not in the database, so the total belongs
	// in a line of its own.
	var anhangBytes int64
	_ = s.Pool.QueryRow(ctx, `SELECT coalesce(sum(size), 0) FROM attachments`).Scan(&anhangBytes)

	// Who signed in last and how many failed attempts there were: the two
	// questions one asks a security overview first.
	var letzteAnmeldung, letzterFehlversuch string
	_ = s.Pool.QueryRow(ctx,
		`SELECT to_char(max(zeitpunkt), 'YYYY-MM-DD HH24:MI') FROM pruefspur WHERE aktion=$1`,
		AktAnmeldung).Scan(&letzteAnmeldung)
	_ = s.Pool.QueryRow(ctx,
		`SELECT to_char(max(zeitpunkt), 'YYYY-MM-DD HH24:MI') FROM pruefspur WHERE aktion=$1`,
		AktAnmeldungFehl).Scan(&letzterFehlversuch)

	fehlversuche24 := zahl(`SELECT count(*) FROM pruefspur
	                        WHERE aktion='` + AktAnmeldungFehl + `' AND zeitpunkt > now() - interval '24 hours'`)

	// Admins by name: a number alone does not answer who can actually look
	// into everything.
	type konto struct {
		Name  string `json:"name"`
		Email string `json:"email"`
	}
	rows, _ = s.Pool.Query(ctx, `SELECT name, email FROM users WHERE role='admin' ORDER BY created_at`)
	admins, err := pgx.CollectRows(rows, pgx.RowToStructByPos[konto])
	if err != nil {
		log.Printf("Systemübersicht, Administratoren: %v", err)
	}

	z := lizenz.Aktuell()
	frei := []string{}
	for _, f := range lizenz.Alle {
		if lizenz.Frei(f) {
			frei = append(frei, string(f))
		}
	}

	writeJSON(w, http.StatusOK, map[string]any{
		"license": map[string]any{
			"valid":     z.Gueltig,
			"holder":    z.Inhaber,
			"expiresAt": z.LaeuftAb,
			"reason":    z.Grund,
			"unlocked":  frei,
			"all":       len(lizenz.Alle),
		},
		"counts": map[string]int{
			"accounts":          zahl(`SELECT count(*) FROM users`),
			"admins":            zahl(`SELECT count(*) FROM users WHERE role='admin'`),
			"pages":             zahl(`SELECT count(*) FROM pages WHERE deleted_at IS NULL`),
			"trash":             zahl(`SELECT count(*) FROM pages WHERE deleted_at IS NOT NULL`),
			"versions":          zahl(`SELECT count(*) FROM page_versions`),
			"attachments":       zahl(`SELECT count(*) FROM attachments`),
			"comments":          zahl(`SELECT count(*) FROM kommentare WHERE geloescht_am IS NULL`),
			"auditEntries":      zahl(`SELECT count(*) FROM pruefspur`),
			"withoutSearchText": zahl(`SELECT count(*) FROM pages WHERE length(trim(content_text))=0 AND deleted_at IS NULL`),
		},
		"fileOnly": map[string]any{
			"port":          k.Port,
			"dataDirectory": k.DatenVerzeich,
			"publicUrl":     k.OeffentlicheURL,
			"ldapEnabled":   k.LDAPAktiv,
			"ldapServer":    k.LDAPServer,
			"oidcEnabled":   k.OIDCAktiv,
			"oidcIssuer":    k.OIDCAussteller,
		},
		"database": map[string]any{
			"size":    dbGroesse,
			"version": dbVersion,
			"tables":  tabellen,
		},
		"attachmentBytes": anhangBytes,
		"security": map[string]any{
			"admins":            admins,
			"lastSignIn":        letzteAnmeldung,
			"lastFailedAttempt": letzterFehlversuch,
			"failedAttempts24h": fehlversuche24,
			"registrationOpen":  RegistrierungOffen(),
			"allowedDomains":    ErlaubteDomaenen(),
			"sessionHours":      SitzungStunden(),
		},
		"warnings": k.Warnungen(),
		// The services this one talks to. Not the Docker stack itself, which
		// Nexora does not see, see verbund.go.
		"services": s.verbund(ctx),
	})
}

// IndexNeuAufbauen re-derives the search text for every page. Needed after the
// dictionary changed, and useful when the index is suspected of being stale.
func (s *Server) IndexNeuAufbauen(w http.ResponseWriter, r *http.Request) {
	if !s.isAdmin(r.Context(), middleware.UserID(r)) {
		writeErr(w, http.StatusForbidden, "nur für Administratoren")
		return
	}
	// Empty it and pull it again. The refill runs in batches anyway, so this
	// does not hold up a large instance for long.
	if _, err := s.Pool.Exec(r.Context(), `UPDATE pages SET content_text=''`); err != nil {
		writeErr(w, http.StatusInternalServerError, "Index konnte nicht geleert werden")
		return
	}
	s.IndexNachziehen(r.Context())

	var offen int
	_ = s.Pool.QueryRow(r.Context(),
		`SELECT count(*) FROM pages WHERE length(trim(content_text))=0 AND deleted_at IS NULL`).Scan(&offen)

	s.spurAusRequest(r, AktIndexNeu, "system", "suchindex", "", nil)
	writeJSON(w, http.StatusOK, map[string]int{"withoutSearchText": offen})
}
