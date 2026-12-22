// Pages cut into passages, the ground "Ask the wiki" stands on.
//
// The full text search finds pages that contain a word. A question rarely does:
// "How do I switch a computer on remotely?" shares no word with the page about
// Intel AMT. So every page is cut at its headings into passages, and an
// embedding model turns each into a vector; passages of similar meaning lie
// close together. The vectors sit in an ordinary column and are compared in Go.
// That is a few milliseconds for thousands of passages and needs no extension
// that a plain PostgreSQL image does not have.
//
// All of this only runs once an administrator has entered a language model.
package handlers

import (
	"bytes"
	"context"
	"encoding/binary"
	"encoding/json"
	"errors"
	"fmt"
	"io"
	"log"
	"math"
	"net/http"
	"strings"
	"time"

	"github.com/jackc/pgx/v5"
)

// maxAbschnitt is the length of a passage in characters: long enough for one
// thought, short enough that its vector is about one thing.
const maxAbschnitt = 1400

type abschnitt struct {
	Ueberschrift, Text string
}

// abschnitteAus cuts a page at its headings and long parts at the end of a line
// or sentence.
func abschnitteAus(inhalt json.RawMessage) []abschnitt {
	var bloecke []block
	if json.Unmarshal(inhalt, &bloecke) != nil {
		return nil
	}
	var aus []abschnitt
	kopf := ""
	var zeilen []string
	abschliessen := func() {
		text := []rune(strings.TrimSpace(strings.Join(zeilen, "\n")))
		zeilen = nil
		for len(text) > 0 {
			ende := len(text)
			if ende > maxAbschnitt {
				ende = maxAbschnitt
				for i := maxAbschnitt - 1; i > maxAbschnitt/3; i-- {
					if text[i] == '\n' || (text[i] == ' ' && text[i-1] == '.') {
						ende = i + 1
						break
					}
				}
			}
			if t := strings.TrimSpace(string(text[:ende])); t != "" {
				aus = append(aus, abschnitt{kopf, t})
			}
			text = text[ende:]
		}
	}
	var gehen func([]block)
	gehen = func(liste []block) {
		for _, b := range liste {
			switch {
			case b.Type == "heading" && klartext(b.Content) != "":
				abschliessen()
				kopf = klartext(b.Content)
			case b.Type == "table":
				zeilen = append(zeilen, tabellenZeilen(b)...)
			default:
				if t := klartext(b.Content); t != "" {
					zeilen = append(zeilen, t)
				}
			}
			gehen(b.Children)
		}
	}
	gehen(bloecke)
	abschliessen()
	return aus
}

func tabellenZeilen(b block) []string {
	var inhalt struct {
		Rows []struct {
			Cells []json.RawMessage `json:"cells"`
		} `json:"rows"`
	}
	if json.Unmarshal(b.Content, &inhalt) != nil {
		return nil
	}
	var aus []string
	for _, z := range inhalt.Rows {
		var zellen []string
		for _, c := range z.Cells {
			zellen = append(zellen, klartext(c))
		}
		aus = append(aus, strings.Join(zellen, " | "))
	}
	return aus
}

// einbettungsVorsatz are the words a model was trained to see in front of a
// question and of a passage. Without them the hits get noticeably worse, and no
// server adds them by itself.
func einbettungsVorsatz(modell string) (frage, text string) {
	m := strings.ToLower(modell)
	switch {
	case strings.Contains(m, "embeddinggemma"), strings.Contains(m, "embedding-gemma"):
		return "task: search result | query: ", "title: none | text: "
	case strings.Contains(m, "nomic"):
		return "search_query: ", "search_document: "
	case strings.Contains(m, "e5"):
		return "query: ", "passage: "
	case strings.Contains(m, "qwen") && strings.Contains(m, "embed"):
		return "Instruct: Given a question, retrieve wiki passages that answer it\nQuery:", ""
	}
	return "", ""
}

func einbettungAn() bool { return kiEingerichtet() && wert("fragen_modell") != "" }

// kiRuf sends a request to the language model server and hands back the open
// answer. The caller closes it.
func kiRuf(ctx context.Context, weg string, koerper any) (*http.Response, error) {
	roh, err := json.Marshal(koerper)
	if err != nil {
		return nil, err
	}
	anfrage, err := http.NewRequestWithContext(ctx, http.MethodPost, strings.TrimRight(wert("lernen_ki_adresse"), "/")+weg, bytes.NewReader(roh))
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
	if antwort.StatusCode != http.StatusOK {
		antwort.Body.Close()
		return nil, fmt.Errorf("Antwort %d", antwort.StatusCode)
	}
	return antwort, nil
}

// einbetten turns texts into unit vectors, so that the scalar product of two is
// their similarity.
func einbetten(ctx context.Context, texte []string) ([][]float32, error) {
	antwort, err := kiRuf(ctx, "/embeddings", map[string]any{"model": wert("fragen_modell"), "input": texte})
	if err != nil {
		return nil, err
	}
	defer antwort.Body.Close()
	var j struct {
		Data []struct {
			Index     int       `json:"index"`
			Embedding []float32 `json:"embedding"`
		} `json:"data"`
	}
	if err := json.NewDecoder(io.LimitReader(antwort.Body, 64<<20)).Decode(&j); err != nil || len(j.Data) != len(texte) {
		return nil, errors.New("unerwartete Antwort")
	}
	aus := make([][]float32, len(texte))
	for _, d := range j.Data {
		if d.Index < 0 || d.Index >= len(aus) || len(d.Embedding) == 0 {
			return nil, errors.New("unerwartete Antwort")
		}
		var summe float64
		for _, x := range d.Embedding {
			summe += float64(x) * float64(x)
		}
		if summe > 0 {
			for i := range d.Embedding {
				d.Embedding[i] = float32(float64(d.Embedding[i]) / math.Sqrt(summe))
			}
		}
		aus[d.Index] = d.Embedding
	}
	return aus, nil
}

func vektorPacken(v []float32) []byte {
	b := make([]byte, 0, 4*len(v))
	for _, x := range v {
		b = binary.LittleEndian.AppendUint32(b, math.Float32bits(x))
	}
	return b
}

// aehnlichkeit is the scalar product with a packed vector, -1 when the lengths
// differ because the passage was computed with another model.
func aehnlichkeit(frage []float32, b []byte) float32 {
	if len(b) != 4*len(frage) {
		return -1
	}
	var s float32
	for i, x := range frage {
		s += x * math.Float32frombits(binary.LittleEndian.Uint32(b[4*i:]))
	}
	return s
}

// AbschnitteUhr keeps the passages in step with the pages. A page is taken once
// it has been quiet for a minute: the editor saves every few seconds, and
// computing vectors for half a sentence helps nobody.
func (s *Server) AbschnitteUhr(ctx context.Context) {
	pause := 20 * time.Second
	for {
		select {
		case <-ctx.Done():
			return
		case <-time.After(pause):
		}
		pause = 20 * time.Second
		if !kiEingerichtet() {
			continue
		}
		n, err := s.abschnitteNachziehen(ctx, 10)
		switch {
		case err != nil:
			log.Printf("Fragen ans Wiki, Abschnitte: %v", err)
			pause = 5 * time.Minute
		case n > 0:
			pause = time.Second
		}
	}
}

// aktuellSQL is true for a page p whose passages match its text and the model $1.
const aktuellSQL = `EXISTS (SELECT 1 FROM seiten_abschnitte_stand st
	WHERE st.page_id = p.id AND st.von = p.updated_at AND st.modell = $1)`

func (s *Server) abschnitteNachziehen(ctx context.Context, anzahl int) (int, error) {
	modell := wert("fragen_modell")
	type seite struct {
		ID      string
		Titel   string
		Inhalt  []byte
		Stand   time.Time
	}
	rows, _ := s.Pool.Query(ctx, `SELECT p.id::text, p.title, p.content, p.updated_at FROM pages p
		WHERE p.deleted_at IS NULL AND p.updated_at < now() - interval '1 minute' AND NOT `+aktuellSQL+`
		ORDER BY p.updated_at DESC LIMIT $2`, modell, anzahl)
	seiten, err := pgx.CollectRows(rows, pgx.RowToStructByPos[seite])
	if err != nil {
		return 0, err
	}
	_, vorsatz := einbettungsVorsatz(modell)
	for _, p := range seiten {
		liste := abschnitteAus(p.Inhalt)
		vektoren := make([][]float32, len(liste))
		if modell != "" {
			for i := 0; i < len(liste); i += 16 {
				var texte []string
				for _, a := range liste[i:min(i+16, len(liste))] {
					texte = append(texte, vorsatz+abschnittKopf(p.Titel, a.Ueberschrift)+"\n"+a.Text)
				}
				v, err := einbetten(ctx, texte)
				if err != nil {
					return 0, fmt.Errorf("Modell %s: %w", modell, err)
				}
				copy(vektoren[i:], v)
			}
		}
		err := pgx.BeginFunc(ctx, s.Pool, func(tx pgx.Tx) error {
			if _, err := tx.Exec(ctx, `DELETE FROM seiten_abschnitte WHERE page_id=$1`, p.ID); err != nil {
				return err
			}
			for i, a := range liste {
				if _, err := tx.Exec(ctx, `INSERT INTO seiten_abschnitte (page_id, nr, ueberschrift, inhalt, vektor, such_tsv)
					VALUES ($1,$2,$3,$4,$5, to_tsvector('german', $6::text || ' ' || $3::text || ' ' || $4::text))`,
					p.ID, i, a.Ueberschrift, a.Text, vektorPacken(vektoren[i]), p.Titel); err != nil {
					return err
				}
			}
			_, err := tx.Exec(ctx, `INSERT INTO seiten_abschnitte_stand (page_id, von, modell) VALUES ($1,$2,$3)
				ON CONFLICT (page_id) DO UPDATE SET von=EXCLUDED.von, modell=EXCLUDED.modell`, p.ID, p.Stand, modell)
			return err
		})
		if err != nil {
			return 0, err
		}
	}
	return len(seiten), nil
}

func abschnittKopf(titel, ueberschrift string) string {
	if ueberschrift == "" {
		return titel
	}
	return titel + " > " + ueberschrift
}
