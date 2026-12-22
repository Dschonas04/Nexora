package handlers

import (
	"context"
	"encoding/json"
	"log"

	"github.com/jackc/pgx/v5"
)

// IndexNachziehen fills content_text for pages written before the search index
// existed. Without it the full text search would silently return nothing for
// every older page, the worst kind of failure, because it looks like an empty
// result rather than a broken index.
//
// It runs at startup and is cheap on a warm database: the WHERE clause matches
// nothing once every page has been through it. Work happens in batches so a
// large workspace does not hold one long transaction.
//
// Errors are logged, not fatal. A server that cannot backfill still serves
// pages; refusing to start would turn a degraded search into an outage.
func (s *Server) IndexNachziehen(ctx context.Context) {
	const stapel = 200
	gesamt := 0

	for {
		rows, _ := s.Pool.Query(ctx,
			`SELECT id, content FROM pages
			 WHERE content_text = '' AND content IS NOT NULL
			 LIMIT $1`, stapel)
		type eintrag struct{ id, text string }
		zu, err := pgx.CollectRows(rows, func(z pgx.CollectableRow) (e eintrag, err error) {
			var inhalt []byte
			err = z.Scan(&e.id, &inhalt)
			e.text = textAusInhalt(json.RawMessage(inhalt))
			return e, err
		})
		if err != nil {
			log.Printf("Suchindex nachziehen: %v", err)
			return
		}

		if len(zu) == 0 {
			break
		}

		for _, e := range zu {
			// An empty page yields empty text and would be read again on the next
			// run. A single space breaks that loop and does not disturb the
			// tsvector.
			text := e.text
			if text == "" {
				text = " "
			}
			if _, err := s.Pool.Exec(ctx,
				`UPDATE pages SET content_text=$2 WHERE id=$1`, e.id, text); err != nil {
				log.Printf("Suchindex nachziehen (%s): %v", e.id, err)
			}
		}
		gesamt += len(zu)

		if len(zu) < stapel {
			break
		}
	}

	if gesamt > 0 {
		log.Printf("Suchindex: %d Seiten nachgezogen", gesamt)
	}
}
