// Backlinks: which pages point at this one. Two sources are merged here, the
// [[wiki-links]] written into page text and the explicit links from page_links.
package handlers

import (
	"log"
	"net/http"
	"slices"
	"strings"

	"github.com/go-chi/chi/v5"
	"github.com/jackc/pgx/v5"

	"nexora/internal/middleware"
	"nexora/internal/models"
)

// Backlinks returns the pages that reference this one, from both link kinds.
//
// Wiki-links are resolved by title, not by id, so renaming a page quietly breaks
// every [[old title]] pointing at it. That is the price of a link one can type;
// the explicit links handled below survive a rename because they store ids.
//
// Finding wiki-links means loading the content of every visible page and
// scanning it in Go, since the titles live inside the JSON document and cannot
// be indexed. Fine for a personal workspace, the wrong shape for a large one.
//
// Only pages the caller may read are considered, so backlinks never reveal that
// an inaccessible page links here.
func (s *Server) Backlinks(w http.ResponseWriter, r *http.Request) {
	uid := middleware.UserID(r)
	id := chi.URLParam(r, "id")

	if _, _, _, ok := s.pagePerm(r.Context(), uid, id); !ok {
		writeErr(w, http.StatusNotFound, "page not found")
		return
	}

	var title string
	if err := s.Pool.QueryRow(r.Context(),
		`SELECT title FROM pages WHERE id=$1 AND deleted_at IS NULL`, id).Scan(&title); err != nil {
		writeErr(w, http.StatusNotFound, "page not found")
		return
	}
	// Compare lowercased, so [[project notes]] finds a page titled "Project
	// Notes". wikiLinks lowercases its results the same way.
	target := strings.ToLower(strings.TrimSpace(title))
	if target == "" {
		writeJSON(w, http.StatusOK, []models.PageMeta{})
		return
	}

	admin := s.isAdmin(r.Context(), uid)
	type kandidat struct {
		seite    models.PageMeta
		verweist bool
	}
	rows, _ := s.Pool.Query(r.Context(),
		`SELECT p.id, p.parent_id, p.space_id, p.title, p.icon, p.updated_at, p.content::text
		 FROM pages p WHERE p.deleted_at IS NULL AND p.id <> $1 AND `+eigeneSeiteSQL("$2", "$3"), id, uid, admin)
	kandidaten, err := pgx.CollectRows(rows, func(z pgx.CollectableRow) (k kandidat, err error) {
		var inhalt string
		p := &k.seite
		err = z.Scan(&p.ID, &p.ParentID, &p.SpaceID, &p.Title, &p.Icon, &p.UpdatedAt, &inhalt)
		k.verweist = slices.Contains(wikiLinks(inhalt), target)
		return k, err
	})
	if err != nil {
		writeErr(w, http.StatusInternalServerError, "query failed")
		return
	}

	list := []models.PageMeta{}
	seen := map[string]bool{}
	for _, k := range kandidaten {
		if k.verweist {
			list = append(list, k.seite)
			seen[k.seite.ID] = true
		}
	}

	// Explicit links pointing here. A page that both mentions this one in its
	// text and links to it explicitly must appear once, hence the seen map.
	//
	// An error is logged rather than failing the request: the wiki-link results
	// above are already worth showing.
	rows, _ = s.Pool.Query(r.Context(),
		`SELECT p.id, p.parent_id, p.space_id, p.title, p.icon, p.updated_at
		 FROM page_links pl JOIN pages p ON p.id = pl.source_id
		 WHERE pl.target_id=$1 AND p.deleted_at IS NULL AND `+eigeneSeiteSQL("$2", "$3"), id, uid, admin)
	verlinkt, err := pgx.CollectRows(rows, seitenkopf)
	if err != nil {
		log.Printf("Verweise auf %s: %v", id, err)
	}
	for _, p := range verlinkt {
		if !seen[p.ID] {
			list = append(list, p)
			seen[p.ID] = true
		}
	}
	writeJSON(w, http.StatusOK, list)
}
