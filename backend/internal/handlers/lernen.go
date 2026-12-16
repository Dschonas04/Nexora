// Learning mode: flashcards made from pages, practised with a Leitner box.
//
// Every account keeps its own deck. A card belongs to the page it came from and
// disappears with it; whether the account may still read that page is checked
// each time the deck is read, so a revoked share also takes the cards out of
// the practice without anybody having to clean up.
//
// Cards come from three places: written by hand, made from the page by fixed
// rules (headings, "term: explanation" lines, tables), or, when an
// administrator has entered a language model, written by that model. The
// rules need nothing and run everywhere; the model is a bonus, not a
// prerequisite.
package handlers

import (
	"bytes"
	"context"
	"encoding/json"
	"errors"
	"fmt"
	"io"
	"net/http"
	"regexp"
	"sort"
	"strings"
	"time"

	"github.com/go-chi/chi/v5"

	"nexora/internal/middleware"
)

// Lernkarte is one card as the interface sees it.
type Lernkarte struct {
	ID          string     `json:"id"`
	SeiteID     string     `json:"pageId"`
	SeitenTitel string     `json:"pageTitle"`
	Frage       string     `json:"question"`
	Antwort     string     `json:"answer"`
	Herkunft    string     `json:"source"` // "hand", "regel", "ki"
	Kasten      int        `json:"box"`
	FaelligAm   time.Time  `json:"dueAt"`
	Richtig     int        `json:"right"`
	Falsch      int        `json:"wrong"`
	GeuebtAm    *time.Time `json:"practisedAt"`
}

const (
	maxFrageLaenge   = 500
	maxAntwortLaenge = 4000
	// maxKartenJeLauf bounds one generation run. A page that yields more than
	// this is a reference table, not something one learns card by card.
	maxKartenJeLauf = 100
	// antwortKuerzen is where an answer made from a section is cut. A card
	// whose back is a whole page is read, not remembered.
	antwortKuerzen = 600
)

// kastenAbstand is how long a card rests after a right answer, by the box it
// lands in. Box 0 is a new card, it never rests.
var kastenAbstand = [6]time.Duration{0, 24 * time.Hour, 3 * 24 * time.Hour,
	7 * 24 * time.Hour, 14 * 24 * time.Hour, 30 * 24 * time.Hour}

// naechsterKasten applies one answer to a card: right moves it a box up and
// lets it rest, wrong puts it back into box 1 and due at once.
func naechsterKasten(kasten int, gewusst bool, jetzt time.Time) (int, time.Time) {
	if !gewusst {
		return 1, jetzt
	}
	k := kasten + 1
	if k > 5 {
		k = 5
	}
	return k, jetzt.Add(kastenAbstand[k])
}

const karteSpalten = `k.id::text, k.page_id::text, p.title, k.frage, k.antwort, k.herkunft,
	k.kasten, k.faellig_am, k.richtig, k.falsch, k.geuebt_am`

func scanKarte(row interface{ Scan(...any) error }) (Lernkarte, error) {
	var k Lernkarte
	err := row.Scan(&k.ID, &k.SeiteID, &k.SeitenTitel, &k.Frage, &k.Antwort, &k.Herkunft,
		&k.Kasten, &k.FaelligAm, &k.Richtig, &k.Falsch, &k.GeuebtAm)
	return k, err
}

// karteDesKontos loads a card of the caller, together with the right to read
// its page. Someone else's card is answered as missing, not as forbidden: its
// existence is nobody else's business.
func (s *Server) karteDesKontos(ctx context.Context, uid, id string) (Lernkarte, bool) {
	k, err := scanKarte(s.Pool.QueryRow(ctx, `SELECT `+karteSpalten+`
		FROM lernkarten k JOIN pages p ON p.id = k.page_id
		WHERE k.id::text = $1 AND k.user_id = $2 AND p.deleted_at IS NULL`, id, uid))
	if err != nil {
		return Lernkarte{}, false
	}
	if lesen, _, _, ok := s.pagePerm(ctx, uid, k.SeiteID); !ok || !lesen {
		return Lernkarte{}, false
	}
	return k, true
}

// ListLernkarten returns the caller's cards of one page.
func (s *Server) ListLernkarten(w http.ResponseWriter, r *http.Request) {
	uid := middleware.UserID(r)
	id := chi.URLParam(r, "id")
	if lesen, _, _, ok := s.pagePerm(r.Context(), uid, id); !ok || !lesen {
		writeErr(w, http.StatusForbidden, "kein Zugriff auf diese Seite")
		return
	}
	rows, err := s.Pool.Query(r.Context(), `SELECT `+karteSpalten+`
		FROM lernkarten k JOIN pages p ON p.id = k.page_id
		WHERE k.page_id = $1 AND k.user_id = $2
		ORDER BY k.erstellt_am, k.frage`, id, uid)
	if err != nil {
		writeErr(w, http.StatusInternalServerError, "Lernkarten konnten nicht gelesen werden")
		return
	}
	defer rows.Close()
	liste := []Lernkarte{}
	for rows.Next() {
		if k, err := scanKarte(rows); err == nil {
			liste = append(liste, k)
		}
	}
	writeJSON(w, http.StatusOK, liste)
}

type karteReq struct {
	Frage   string `json:"question"`
	Antwort string `json:"answer"`
}

func (q *karteReq) pruefen() string {
	q.Frage = strings.TrimSpace(q.Frage)
	q.Antwort = strings.TrimSpace(q.Antwort)
	switch {
	case q.Frage == "" || q.Antwort == "":
		return "Frage und Antwort dürfen nicht leer sein"
	case len(q.Frage) > maxFrageLaenge:
		return "die Frage ist zu lang"
	case len(q.Antwort) > maxAntwortLaenge:
		return "die Antwort ist zu lang"
	}
	return ""
}

// LernkarteAnlegen adds a card written by hand. Reading the page is enough:
// a card changes nothing on the page, it is the reader's own note.
func (s *Server) LernkarteAnlegen(w http.ResponseWriter, r *http.Request) {
	uid := middleware.UserID(r)
	id := chi.URLParam(r, "id")
	if lesen, _, _, ok := s.pagePerm(r.Context(), uid, id); !ok || !lesen {
		writeErr(w, http.StatusForbidden, "kein Zugriff auf diese Seite")
		return
	}
	var req karteReq
	if err := decode(r, &req); err != nil {
		writeErr(w, http.StatusBadRequest, "invalid body")
		return
	}
	if f := req.pruefen(); f != "" {
		writeErr(w, http.StatusBadRequest, f)
		return
	}
	var neuID string
	err := s.Pool.QueryRow(r.Context(), `
		INSERT INTO lernkarten (user_id, page_id, frage, antwort, herkunft)
		VALUES ($1, $2, $3, $4, 'hand')
		ON CONFLICT (user_id, page_id, frage) DO NOTHING
		RETURNING id::text`, uid, id, req.Frage, req.Antwort).Scan(&neuID)
	if err != nil {
		writeErr(w, http.StatusConflict, "diese Frage gibt es auf der Seite schon")
		return
	}
	k, _ := s.karteDesKontos(r.Context(), uid, neuID)
	writeJSON(w, http.StatusCreated, k)
}

// LernkarteAendern rewrites a card. From then on it counts as written by hand,
// so making cards again from the page does not overwrite the correction.
func (s *Server) LernkarteAendern(w http.ResponseWriter, r *http.Request) {
	uid := middleware.UserID(r)
	id := chi.URLParam(r, "kartenId")
	if _, ok := s.karteDesKontos(r.Context(), uid, id); !ok {
		writeErr(w, http.StatusNotFound, "Lernkarte nicht gefunden")
		return
	}
	var req karteReq
	if err := decode(r, &req); err != nil {
		writeErr(w, http.StatusBadRequest, "invalid body")
		return
	}
	if f := req.pruefen(); f != "" {
		writeErr(w, http.StatusBadRequest, f)
		return
	}
	if _, err := s.Pool.Exec(r.Context(), `
		UPDATE lernkarten SET frage = $1, antwort = $2, herkunft = 'hand'
		WHERE id::text = $3 AND user_id = $4`, req.Frage, req.Antwort, id, uid); err != nil {
		writeErr(w, http.StatusConflict, "diese Frage gibt es auf der Seite schon")
		return
	}
	k, _ := s.karteDesKontos(r.Context(), uid, id)
	writeJSON(w, http.StatusOK, k)
}

// LernkarteLoeschen removes one of the caller's cards.
func (s *Server) LernkarteLoeschen(w http.ResponseWriter, r *http.Request) {
	uid := middleware.UserID(r)
	tag, err := s.Pool.Exec(r.Context(), `DELETE FROM lernkarten WHERE id::text = $1 AND user_id = $2`,
		chi.URLParam(r, "kartenId"), uid)
	if err != nil || tag.RowsAffected() == 0 {
		writeErr(w, http.StatusNotFound, "Lernkarte nicht gefunden")
		return
	}
	w.WriteHeader(http.StatusNoContent)
}

// LernkartenLeeren removes all of the caller's cards of one page.
func (s *Server) LernkartenLeeren(w http.ResponseWriter, r *http.Request) {
	uid := middleware.UserID(r)
	tag, err := s.Pool.Exec(r.Context(), `DELETE FROM lernkarten WHERE page_id::text = $1 AND user_id = $2`,
		chi.URLParam(r, "id"), uid)
	if err != nil {
		writeErr(w, http.StatusInternalServerError, "Lernkarten konnten nicht gelöscht werden")
		return
	}
	writeJSON(w, http.StatusOK, map[string]int64{"deleted": tag.RowsAffected()})
}

type bewertenReq struct {
	Gewusst bool `json:"known"`
}

// LernkarteBewerten records one answer and moves the card along the boxes.
func (s *Server) LernkarteBewerten(w http.ResponseWriter, r *http.Request) {
	uid := middleware.UserID(r)
	id := chi.URLParam(r, "kartenId")
	k, ok := s.karteDesKontos(r.Context(), uid, id)
	if !ok {
		writeErr(w, http.StatusNotFound, "Lernkarte nicht gefunden")
		return
	}
	var req bewertenReq
	if err := decode(r, &req); err != nil {
		writeErr(w, http.StatusBadRequest, "invalid body")
		return
	}
	jetzt := time.Now()
	kasten, faellig := naechsterKasten(k.Kasten, req.Gewusst, jetzt)
	richtig, falsch := 0, 1
	if req.Gewusst {
		richtig, falsch = 1, 0
	}
	if _, err := s.Pool.Exec(r.Context(), `
		UPDATE lernkarten SET kasten = $1, faellig_am = $2, geuebt_am = $3,
		       richtig = richtig + $4, falsch = falsch + $5
		WHERE id::text = $6 AND user_id = $7`,
		kasten, faellig, jetzt, richtig, falsch, id, uid); err != nil {
		writeErr(w, http.StatusInternalServerError, "Antwort konnte nicht gespeichert werden")
		return
	}
	k, _ = s.karteDesKontos(r.Context(), uid, id)
	writeJSON(w, http.StatusOK, k)
}

// lesbareKarten returns every card of the caller that may still be shown:
// page not in the trash and readable by the caller. Optionally narrowed to a
// space or a page.
func (s *Server) lesbareKarten(ctx context.Context, uid, space, seite string) ([]Lernkarte, error) {
	sql := `SELECT ` + karteSpalten + `
		FROM lernkarten k JOIN pages p ON p.id = k.page_id
		WHERE k.user_id = $1 AND p.deleted_at IS NULL`
	args := []any{uid}
	if space != "" {
		args = append(args, space)
		sql += fmt.Sprintf(" AND p.space_id::text = $%d", len(args))
	}
	if seite != "" {
		args = append(args, seite)
		sql += fmt.Sprintf(" AND k.page_id::text = $%d", len(args))
	}
	rows, err := s.Pool.Query(ctx, sql, args...)
	if err != nil {
		return nil, err
	}
	var alle []Lernkarte
	for rows.Next() {
		if k, err := scanKarte(rows); err == nil {
			alle = append(alle, k)
		}
	}
	rows.Close()

	// One permission check per page, not per card.
	darf := map[string]bool{}
	liste := alle[:0]
	for _, k := range alle {
		d, bekannt := darf[k.SeiteID]
		if !bekannt {
			lesen, _, _, ok := s.pagePerm(ctx, uid, k.SeiteID)
			d = ok && lesen
			darf[k.SeiteID] = d
		}
		if d {
			liste = append(liste, k)
		}
	}
	return liste, nil
}

// Lernstand is the answer of GET /learn: the cards to practise now and how the
// deck stands.
type Lernstand struct {
	Karten  []Lernkarte `json:"cards"`
	Gesamt  int         `json:"total"`
	Faellig int         `json:"due"`
	Kaesten [6]int      `json:"boxes"`
	KI      bool        `json:"ai"`
}

// maxKartenJeRunde is how many cards one practice round brings. Twenty is what
// one gets through in a few minutes; more makes the round a chore.
const maxKartenJeRunde = 20

// Lernen returns the due cards, the new ones and the wrong ones first.
// ?space= and ?page= narrow the deck, ?all=1 practises ahead of time.
func (s *Server) Lernen(w http.ResponseWriter, r *http.Request) {
	uid := middleware.UserID(r)
	q := r.URL.Query()
	karten, err := s.lesbareKarten(r.Context(), uid, q.Get("space"), q.Get("page"))
	if err != nil {
		writeErr(w, http.StatusInternalServerError, "Lernkarten konnten nicht gelesen werden")
		return
	}
	jetzt := time.Now()
	st := Lernstand{Karten: []Lernkarte{}, Gesamt: len(karten), KI: kiEingerichtet()}
	var runde []Lernkarte
	for _, k := range karten {
		if k.Kasten >= 0 && k.Kasten <= 5 {
			st.Kaesten[k.Kasten]++
		}
		if !k.FaelligAm.After(jetzt) {
			st.Faellig++
			runde = append(runde, k)
		} else if q.Get("all") == "1" {
			runde = append(runde, k)
		}
	}
	// Low boxes first, within a box the longest due first. Ahead of time the
	// order is the same: what is least known comes first.
	sort.SliceStable(runde, func(i, j int) bool {
		if runde[i].Kasten != runde[j].Kasten {
			return runde[i].Kasten < runde[j].Kasten
		}
		return runde[i].FaelligAm.Before(runde[j].FaelligAm)
	})
	if len(runde) > maxKartenJeRunde {
		runde = runde[:maxKartenJeRunde]
	}
	st.Karten = append(st.Karten, runde...)
	writeJSON(w, http.StatusOK, st)
}

// LernenAnzahl answers how many cards are due, for the number in the sidebar.
func (s *Server) LernenAnzahl(w http.ResponseWriter, r *http.Request) {
	uid := middleware.UserID(r)
	karten, err := s.lesbareKarten(r.Context(), uid, "", "")
	if err != nil {
		writeErr(w, http.StatusInternalServerError, "Lernkarten konnten nicht gelesen werden")
		return
	}
	jetzt := time.Now()
	n := 0
	for _, k := range karten {
		if !k.FaelligAm.After(jetzt) {
			n++
		}
	}
	writeJSON(w, http.StatusOK, map[string]int{"due": n})
}

type erzeugenReq struct {
	KI bool `json:"ai"`
}

// LernkartenErzeugen makes cards from the page, by rules or by the language
// model. Existing cards of the same question get the new answer unless they
// were written or corrected by hand; nothing is deleted.
func (s *Server) LernkartenErzeugen(w http.ResponseWriter, r *http.Request) {
	uid := middleware.UserID(r)
	id := chi.URLParam(r, "id")
	if lesen, _, _, ok := s.pagePerm(r.Context(), uid, id); !ok || !lesen {
		writeErr(w, http.StatusForbidden, "kein Zugriff auf diese Seite")
		return
	}
	var req erzeugenReq
	_ = decode(r, &req) // an empty body means: by the rules

	var titel string
	var inhalt json.RawMessage
	if err := s.Pool.QueryRow(r.Context(), `SELECT title, content FROM pages WHERE id = $1`, id).
		Scan(&titel, &inhalt); err != nil {
		writeErr(w, http.StatusNotFound, "Seite nicht gefunden")
		return
	}

	var vorschlaege []kartenVorschlag
	herkunft := "regel"
	if req.KI {
		if !kiEingerichtet() {
			writeErr(w, http.StatusConflict, "kein Sprachmodell eingerichtet")
			return
		}
		var err error
		vorschlaege, err = kiKarten(r.Context(), titel, MarkdownAusInhalt(inhalt))
		if err != nil {
			writeErr(w, http.StatusBadGateway, "Sprachmodell: "+err.Error())
			return
		}
		herkunft = "ki"
	} else {
		vorschlaege = kartenAusInhalt(inhalt)
	}

	neu, erneuert := 0, 0
	for _, v := range vorschlaege {
		q := karteReq{Frage: v.Frage, Antwort: v.Antwort}
		if q.pruefen() != "" {
			continue
		}
		var istNeu bool
		err := s.Pool.QueryRow(r.Context(), `
			INSERT INTO lernkarten (user_id, page_id, frage, antwort, herkunft)
			VALUES ($1, $2, $3, $4, $5)
			ON CONFLICT (user_id, page_id, frage) DO UPDATE
			   SET antwort = EXCLUDED.antwort, herkunft = EXCLUDED.herkunft
			   WHERE lernkarten.herkunft <> 'hand' AND lernkarten.antwort <> EXCLUDED.antwort
			RETURNING (xmax = 0)`, uid, id, q.Frage, q.Antwort, herkunft).Scan(&istNeu)
		if err != nil {
			continue // unchanged, or written by hand: left as it is
		}
		if istNeu {
			neu++
		} else {
			erneuert++
		}
	}
	writeJSON(w, http.StatusOK, map[string]int{"created": neu, "updated": erneuert, "found": len(vorschlaege)})
}

// ---------------------------------------------------------------------------
// Cards by rules.

type kartenVorschlag struct {
	Frage   string `json:"question"`
	Antwort string `json:"answer"`
}

// flachBlock is a block with its depth in the tree, so lists keep their order.
type flachBlock struct {
	block
	tiefe int
}

func flach(bloecke []block, tiefe int, aus *[]flachBlock) {
	for _, b := range bloecke {
		*aus = append(*aus, flachBlock{b, tiefe})
		flach(b.Children, tiefe+1, aus)
	}
}

// begriffZeile matches "term: explanation" and "term - explanation". The term
// is short and does not end in a digit, so "Start: 12:30" still counts but a
// time of day alone does not become a question.
var begriffZeile = regexp.MustCompile(`^([^:\n]{2,60}?[^\s\d:])\s*(?::|\s[-–]\s)\s*(\S.{2,})$`)

// kartenAusInhalt makes cards from a stored document:
//
//   - a heading becomes the question, the text below it up to the next
//     heading the answer; a heading with nothing but subheadings below
//     answers with their names;
//   - a paragraph or list item of the form "term: explanation" becomes a card
//     of its own;
//   - a table with a header row becomes one card per row: the first cell asks,
//     the other cells answer under their column names.
func kartenAusInhalt(roh json.RawMessage) []kartenVorschlag {
	var bloecke []block
	if json.Unmarshal(roh, &bloecke) != nil {
		return nil
	}
	var alle []flachBlock
	flach(bloecke, 0, &alle)

	var aus []kartenVorschlag
	gesehen := map[string]bool{}
	dazu := func(frage, antwort string) {
		frage = strings.TrimSpace(frage)
		antwort = strings.TrimSpace(antwort)
		schluessel := strings.ToLower(frage)
		if frage == "" || antwort == "" || gesehen[schluessel] || len(aus) >= maxKartenJeLauf {
			return
		}
		gesehen[schluessel] = true
		aus = append(aus, kartenVorschlag{Frage: frage, Antwort: kartenKuerzen(antwort, antwortKuerzen)})
	}

	for i, b := range alle {
		switch b.Type {
		case "heading":
			ebene := headingEbene(b.block)
			var text, unter []string
			for _, n := range alle[i+1:] {
				if n.Type == "heading" {
					if headingEbene(n.block) <= ebene {
						break
					}
					unter = append(unter, klartext(n.Content))
					continue
				}
				if len(unter) > 0 {
					continue // the text below a subheading belongs to that one
				}
				if t := blockKlartext(n.block); t != "" {
					text = append(text, t)
				}
			}
			antwort := strings.Join(text, "\n")
			if antwort == "" && len(unter) > 0 {
				antwort = strings.Join(unter, ", ")
			}
			dazu(klartext(b.Content), antwort)
		case "paragraph", "bulletListItem", "numberedListItem", "checkListItem":
			t := klartext(b.Content)
			if m := begriffZeile.FindStringSubmatch(t); m != nil &&
				len(strings.Fields(m[1])) <= 6 && !strings.Contains(m[1], "://") {
				dazu(m[1], m[2])
			}
		case "table":
			for _, k := range tabellenKarten(b.block) {
				dazu(k.Frage, k.Antwort)
			}
		}
	}
	return aus
}

func headingEbene(b block) int {
	switch v := b.Props["level"].(type) {
	case float64:
		return int(v)
	case string:
		if v == "2" {
			return 2
		}
		if v == "3" {
			return 3
		}
	}
	return 1
}

// blockKlartext is the text of one block for the back of a card. List items
// keep a bullet so the answer still reads as a list.
func blockKlartext(b block) string {
	switch b.Type {
	case "image", "video", "audio", "file", "table":
		return ""
	case "bulletListItem", "numberedListItem", "checkListItem":
		if t := klartext(b.Content); t != "" {
			return "• " + t
		}
		return ""
	}
	return klartext(b.Content)
}

func tabellenKarten(b block) []kartenVorschlag {
	var inhalt struct {
		Rows []struct {
			Cells []json.RawMessage `json:"cells"`
		} `json:"rows"`
	}
	if json.Unmarshal(b.Content, &inhalt) != nil || len(inhalt.Rows) < 2 {
		return nil
	}
	kopf := make([]string, len(inhalt.Rows[0].Cells))
	for j, c := range inhalt.Rows[0].Cells {
		kopf[j] = klartext(c)
	}
	if len(kopf) < 2 {
		return nil
	}
	var aus []kartenVorschlag
	for _, z := range inhalt.Rows[1:] {
		if len(z.Cells) < 2 {
			continue
		}
		frage := klartext(z.Cells[0])
		var teile []string
		for j, c := range z.Cells[1:] {
			t := klartext(c)
			if t == "" {
				continue
			}
			if j+1 < len(kopf) && kopf[j+1] != "" {
				t = kopf[j+1] + ": " + t
			}
			teile = append(teile, t)
		}
		aus = append(aus, kartenVorschlag{Frage: frage, Antwort: strings.Join(teile, "\n")})
	}
	return aus
}

// klartext is a block's text without any formatting: links become their text,
// mentions their name. Cards are read, not rendered.
func klartext(roh json.RawMessage) string {
	if len(roh) == 0 {
		return ""
	}
	var teile []inline
	if err := json.Unmarshal(roh, &teile); err != nil {
		var s string
		if json.Unmarshal(roh, &s) == nil {
			return strings.TrimSpace(s)
		}
		var huelle struct {
			Content json.RawMessage `json:"content"`
		}
		if json.Unmarshal(roh, &huelle) == nil && len(huelle.Content) > 0 {
			return klartext(huelle.Content)
		}
		return ""
	}
	var b strings.Builder
	for _, t := range teile {
		switch t.Type {
		case "link":
			b.WriteString(klartext(t.Content))
		case "mention":
			name, _ := t.Props["title"].(string)
			if name == "" {
				name, _ = t.Props["name"].(string)
			}
			if name == "" {
				name = t.Text
			}
			b.WriteString(name)
		default:
			b.WriteString(t.Text)
		}
	}
	return strings.TrimSpace(b.String())
}

// kartenKuerzen cuts at a word boundary and says so with an ellipsis.
func kartenKuerzen(s string, n int) string {
	r := []rune(s)
	if len(r) <= n {
		return s
	}
	t := string(r[:n])
	if i := strings.LastIndexAny(t, " \n"); i > n/2 {
		t = t[:i]
	}
	return strings.TrimSpace(t) + " …"
}

// ---------------------------------------------------------------------------
// Cards by a language model.
//
// Any server that speaks the OpenAI chat interface will do: llama.cpp, Ollama,
// vLLM, LocalAI or a hosted one. The page text leaves the instance only towards
// the address an administrator entered.

func kiEingerichtet() bool {
	return wert("lernen_ki_adresse") != "" && wert("lernen_ki_modell") != ""
}

// kiClient waits long: a local model on a small card needs a while for a
// long page, and the person clicked a button knowing that.
var kiClient = &http.Client{Timeout: 3 * time.Minute}

// maxKITextLaenge bounds what is sent. Beyond that the context of a small model
// is full and the cards come from the first half of the page anyway.
const maxKITextLaenge = 24_000

const kiAnweisung = `You write flashcards for spaced repetition from a wiki page.
Rules:
- Write questions and answers in the language of the page.
- One fact per card. The question must be answerable without seeing the page.
- Answers are short: one sentence or a short list, at most 300 characters.
- Prefer definitions, reasons, differences, sequences and numbers that matter.
- Between 3 and 15 cards, fewer for a short page. Never invent facts.
Answer with a JSON array only, no other text:
[{"question": "...", "answer": "..."}]`

func kiKarten(ctx context.Context, titel, text string) ([]kartenVorschlag, error) {
	text = strings.TrimSpace(text)
	if text == "" {
		return nil, errors.New("die Seite ist leer")
	}
	if r := []rune(text); len(r) > maxKITextLaenge {
		text = string(r[:maxKITextLaenge])
	}
	koerper, _ := json.Marshal(map[string]any{
		"model":       wert("lernen_ki_modell"),
		"temperature": 0.2,
		"messages": []map[string]string{
			{"role": "system", "content": kiAnweisung},
			{"role": "user", "content": "# " + titel + "\n\n" + text},
		},
	})
	adresse := strings.TrimRight(wert("lernen_ki_adresse"), "/") + "/chat/completions"
	anfrage, err := http.NewRequestWithContext(ctx, http.MethodPost, adresse, bytes.NewReader(koerper))
	if err != nil {
		return nil, err
	}
	anfrage.Header.Set("Content-Type", "application/json")
	if sch := wert("lernen_ki_schluessel"); sch != "" {
		anfrage.Header.Set("Authorization", "Bearer "+sch)
	}
	antwort, err := kiClient.Do(anfrage)
	if err != nil {
		return nil, errors.New("nicht erreichbar")
	}
	defer antwort.Body.Close()
	roh, _ := io.ReadAll(io.LimitReader(antwort.Body, 4<<20))
	if antwort.StatusCode != http.StatusOK {
		return nil, fmt.Errorf("Antwort %d", antwort.StatusCode)
	}
	var ergebnis struct {
		Choices []struct {
			Message struct {
				Content string `json:"content"`
			} `json:"message"`
		} `json:"choices"`
	}
	if json.Unmarshal(roh, &ergebnis) != nil || len(ergebnis.Choices) == 0 {
		return nil, errors.New("unerwartete Antwort")
	}
	return kiKartenLesen(ergebnis.Choices[0].Message.Content)
}

// kiKartenLesen takes the JSON array out of the model's answer. Models like to
// wrap it in a code fence or put a sentence in front, so the array is cut out
// between the first [ and the last ].
func kiKartenLesen(inhalt string) ([]kartenVorschlag, error) {
	a, e := strings.Index(inhalt, "["), strings.LastIndex(inhalt, "]")
	if a < 0 || e <= a {
		return nil, errors.New("keine Karten in der Antwort")
	}
	var liste []kartenVorschlag
	if err := json.Unmarshal([]byte(inhalt[a:e+1]), &liste); err != nil {
		return nil, errors.New("die Antwort ist kein gültiges JSON")
	}
	var aus []kartenVorschlag
	for _, k := range liste {
		k.Frage, k.Antwort = strings.TrimSpace(k.Frage), strings.TrimSpace(k.Antwort)
		if k.Frage != "" && k.Antwort != "" && len(aus) < maxKartenJeLauf {
			aus = append(aus, k)
		}
	}
	if len(aus) == 0 {
		return nil, errors.New("keine Karten in der Antwort")
	}
	return aus, nil
}
