// Wiki care: what has quietly come loose in the pages.
//
// A wiki decays without anyone breaking it. A page is renamed and every
// [[old title]] leads nowhere, a page is written and never linked, another has
// not been touched since the server it describes was switched off. Nothing of
// that raises an error, so it needs a place that shows it.
package handlers

import (
	"encoding/json"
	"net/http"
	"slices"
	"strconv"
	"strings"
	"time"

	"github.com/jackc/pgx/v5"

	"nexora/internal/middleware"
	"nexora/internal/models"
)

type toterVerweis struct {
	Seite models.PageMeta `json:"page"`
	Ziel  string          `json:"target"`
	// Vorschlag is an existing title that looks like the one meant.
	Vorschlag string `json:"suggestion"`
}

type gleicherTitel struct {
	Titel  string            `json:"title"`
	Seiten []models.PageMeta `json:"pages"`
}

type pflegeStand struct {
	Tot           []toterVerweis    `json:"broken"`
	Unverbunden   []models.PageMeta `json:"unlinked"`
	Alt           []models.PageMeta `json:"old"`
	Leer          []models.PageMeta `json:"empty"`
	GleicheTitel  []gleicherTitel   `json:"sameTitle"`
	Seiten        int               `json:"pages"`
	AeltereAlsTag int               `json:"days"`
}

// verweiseImText returns the titles referenced via [[...]] as written, without
// those inside code: there the brackets are an example, not a link.
func verweiseImText(inhalt json.RawMessage) []string {
	var wurzel any
	if json.Unmarshal(inhalt, &wurzel) != nil {
		return nil
	}
	var aus []string
	verweisTexte(wurzel, func(text string) string {
		for _, m := range wikiLinkRe.FindAllStringSubmatch(text, -1) {
			if t := strings.TrimSpace(m[1]); t != "" && !slices.Contains(aus, t) {
				aus = append(aus, t)
			}
		}
		return text
	})
	return aus
}

// verweisTexte passes every piece of visible text outside code through f and
// stores what comes back. It reports whether anything changed.
func verweisTexte(v any, f func(string) string) (geaendert bool) {
	switch x := v.(type) {
	case []any:
		for _, e := range x {
			geaendert = verweisTexte(e, f) || geaendert
		}
	case map[string]any:
		if x["type"] == "codeBlock" {
			return false
		}
		if stile, ok := x["styles"].(map[string]any); ok && stile["code"] == true {
			return false
		}
		if t, ok := x["text"].(string); ok {
			if neu := f(t); neu != t {
				x["text"] = neu
				geaendert = true
			}
		}
		// Content may also be a bare string, the shorthand of the API.
		if t, ok := x["content"].(string); ok {
			if neu := f(t); neu != t {
				x["content"] = neu
				geaendert = true
			}
		}
		for k, e := range x {
			if k != "text" && k != "styles" && k != "props" {
				geaendert = verweisTexte(e, f) || geaendert
			}
		}
	}
	return geaendert
}

// Pflege lists what needs attention among the pages of one's own network, the
// same ones the graph shows. Whether a title exists is checked against the whole
// instance: a link to a page one may not read is not broken.
func (s *Server) Pflege(w http.ResponseWriter, r *http.Request) {
	uid := middleware.UserID(r)
	tage, err := strconv.Atoi(r.URL.Query().Get("days"))
	if err != nil || tage < 1 || tage > 3650 {
		tage = 180
	}

	alleTitel := map[string]bool{}
	var titel string
	rows, _ := s.Pool.Query(r.Context(), `SELECT title FROM pages WHERE deleted_at IS NULL`)
	if _, err := pgx.ForEachRow(rows, []any{&titel}, func() error {
		alleTitel[strings.ToLower(strings.TrimSpace(titel))] = true
		return nil
	}); err != nil {
		writeErr(w, http.StatusInternalServerError, "query failed")
		return
	}

	type seite struct {
		kopf     models.PageMeta
		text     string
		verweise []string
	}
	rows, _ = s.Pool.Query(r.Context(), `SELECT p.id, p.parent_id, p.space_id, p.title, p.icon, p.updated_at, p.content, p.content_text
		FROM pages p WHERE p.deleted_at IS NULL AND `+eigeneSeiteSQL("$1", "$2")+` ORDER BY lower(p.title)`, uid, s.isAdmin(r.Context(), uid))
	seiten, err := pgx.CollectRows(rows, func(z pgx.CollectableRow) (e seite, err error) {
		var inhalt []byte
		p := &e.kopf
		err = z.Scan(&p.ID, &p.ParentID, &p.SpaceID, &p.Title, &p.Icon, &p.UpdatedAt, &inhalt, &e.text)
		e.verweise = verweiseImText(inhalt)
		return e, err
	})
	if err != nil {
		writeErr(w, http.StatusInternalServerError, "query failed")
		return
	}

	st := pflegeStand{Tot: []toterVerweis{}, Unverbunden: []models.PageMeta{}, Alt: []models.PageMeta{}, Leer: []models.PageMeta{},
		GleicheTitel: []gleicherTitel{}, Seiten: len(seiten), AeltereAlsTag: tage}
	nachTitel := map[string][]models.PageMeta{}
	verbunden := map[string]bool{}
	var eigene []string
	for _, p := range seiten {
		if t := strings.ToLower(strings.TrimSpace(p.kopf.Title)); t != "" {
			nachTitel[t] = append(nachTitel[t], p.kopf)
			eigene = append(eigene, p.kopf.Title)
		}
		// Hanging below another page is a connection too: one finds it there.
		if p.kopf.ParentID != nil {
			verbunden[p.kopf.ID] = true
			verbunden[*p.kopf.ParentID] = true
		}
	}
	grenze := time.Now().AddDate(0, 0, -tage)
	for _, p := range seiten {
		for _, v := range p.verweise {
			ziel := strings.ToLower(v)
			for _, q := range nachTitel[ziel] {
				if q.ID != p.kopf.ID {
					verbunden[p.kopf.ID], verbunden[q.ID] = true, true
				}
			}
			if !alleTitel[ziel] {
				st.Tot = append(st.Tot, toterVerweis{Seite: p.kopf, Ziel: v, Vorschlag: aehnlicherTitel(v, eigene)})
			}
		}
		if strings.TrimSpace(p.text) == "" {
			st.Leer = append(st.Leer, p.kopf)
		}
		if p.kopf.UpdatedAt.Before(grenze) {
			st.Alt = append(st.Alt, p.kopf)
		}
	}
	var von, nach string
	rows, _ = s.Pool.Query(r.Context(), `SELECT source_id::text, target_id::text FROM page_links`)
	if _, err := pgx.ForEachRow(rows, []any{&von, &nach}, func() error {
		verbunden[von], verbunden[nach] = true, true
		return nil
	}); err != nil {
		writeErr(w, http.StatusInternalServerError, "query failed")
		return
	}
	for _, p := range seiten {
		if !verbunden[p.kopf.ID] {
			st.Unverbunden = append(st.Unverbunden, p.kopf)
		}
		t := strings.ToLower(strings.TrimSpace(p.kopf.Title))
		if l := nachTitel[t]; len(l) > 1 && l[0].ID == p.kopf.ID {
			st.GleicheTitel = append(st.GleicheTitel, gleicherTitel{Titel: p.kopf.Title, Seiten: l})
		}
	}
	slices.SortFunc(st.Alt, func(a, b models.PageMeta) int { return a.UpdatedAt.Compare(b.UpdatedAt) })
	writeJSON(w, http.StatusOK, st)
}

// aehnlicherTitel finds the title that was probably meant: one that contains the
// other, or one a few letters away. Nothing rather than something far off.
func aehnlicherTitel(gesucht string, titel []string) string {
	g := strings.ToLower(gesucht)
	n := len([]rune(g))
	bester, abstand := "", min(max(2, n/4)+1, max(1, (n+1)/2))
	for _, t := range titel {
		k := strings.ToLower(strings.TrimSpace(t))
		d := buchstabenAbstand(g, k)
		if min(len(g), len(k)) >= 4 && (strings.Contains(k, g) || strings.Contains(g, k)) {
			d = min(d, 2)
		}
		if d < abstand {
			bester, abstand = t, d
		}
	}
	return bester
}

// buchstabenAbstand is the Levenshtein distance.
func buchstabenAbstand(a, b string) int {
	x, y := []rune(a), []rune(b)
	zeile := make([]int, len(y)+1)
	for j := range zeile {
		zeile[j] = j
	}
	for i := range x {
		schraeg := zeile[0]
		zeile[0] = i + 1
		for j := range y {
			kosten := schraeg
			if x[i] != y[j] {
				kosten++
			}
			schraeg = zeile[j+1]
			zeile[j+1] = min(kosten, zeile[j]+1, zeile[j+1]+1)
		}
	}
	return zeile[len(y)]
}

// VerweisUmbiegen points every [[from]] of a page at another title.
func (s *Server) VerweisUmbiegen(w http.ResponseWriter, r *http.Request) {
	uid := middleware.UserID(r)
	var req struct {
		Seite string `json:"pageId"`
		Von   string `json:"from"`
		Nach  string `json:"to"`
	}
	if decode(r, &req) != nil || !istKennung(req.Seite) {
		writeErr(w, http.StatusBadRequest, "invalid body")
		return
	}
	req.Von, req.Nach = strings.TrimSpace(req.Von), strings.TrimSpace(req.Nach)
	if req.Von == "" || req.Nach == "" || strings.ContainsAny(req.Nach, "[]") {
		writeErr(w, http.StatusBadRequest, "Auf eine Seite mit eckigen Klammern im Titel lässt sich nicht verweisen.")
		return
	}
	_, darf, _, ok := s.pagePerm(r.Context(), uid, req.Seite)
	if !ok {
		writeErr(w, http.StatusNotFound, "page not found")
		return
	}
	if !darf {
		writeErr(w, http.StatusForbidden, "read-only access")
		return
	}
	// An open editor holds its own copy and would write the old text back.
	if ImRaum(req.Seite) > 0 {
		writeErr(w, http.StatusConflict, "Die Seite ist gerade zum Bearbeiten offen.")
		return
	}
	cur, err := s.loadPage(r.Context(), uid, req.Seite)
	if err != nil {
		writeErr(w, http.StatusNotFound, "page not found")
		return
	}
	var wurzel any
	if json.Unmarshal(cur.Content, &wurzel) != nil {
		writeErr(w, http.StatusInternalServerError, "load failed")
		return
	}
	if !verweisTexte(wurzel, func(text string) string {
		return wikiLinkRe.ReplaceAllStringFunc(text, func(m string) string {
			if strings.EqualFold(strings.TrimSpace(m[2:len(m)-2]), req.Von) {
				return "[[" + req.Nach + "]]"
			}
			return m
		})
	}) {
		writeErr(w, http.StatusNotFound, "Der Verweis steht nicht mehr auf der Seite.")
		return
	}
	neu, err := json.Marshal(wurzel)
	if err != nil {
		writeErr(w, http.StatusInternalServerError, "update failed")
		return
	}
	s.snapshotVersion(r.Context(), cur, uid)
	// Only over the state that was read: whoever saved in between wins.
	erg, err := s.Pool.Exec(r.Context(), `UPDATE pages SET content=$2::jsonb, content_text=$3, updated_at=now()
		WHERE id=$1 AND updated_at=$4`, req.Seite, string(neu), textAusInhalt(neu), cur.UpdatedAt)
	if err != nil {
		writeErr(w, http.StatusInternalServerError, "update failed")
		return
	}
	if erg.RowsAffected() == 0 {
		writeErr(w, http.StatusConflict, "Die Seite wurde inzwischen geändert.")
		return
	}
	s.spurAusRequest(r, AktSeiteGeaendert, "seite", req.Seite, cur.Title, nil)
	s.webhookSeite(EreignisSeiteGeaendert, req.Seite, uid)
	w.WriteHeader(http.StatusNoContent)
}
