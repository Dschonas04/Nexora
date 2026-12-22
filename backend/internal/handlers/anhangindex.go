// SPDX-License-Identifier: LicenseRef-Nexora-Enterprise
// Copyright (c) 2026 Jonas Groll. See LICENSE-ENTERPRISE.

package handlers

import (
	"context"
	"io"
	"log"
	"net/http"

	"github.com/jackc/pgx/v5"

	"nexora/internal/middleware"
)

// AnhangIndexNachziehen reads every attachment that has no extracted text yet
// and fills it in.
//
// Needed because attachments uploaded before this existed carry nothing, and a
// search that silently misses every older file looks like an empty result
// rather than a missing index, the same trap as with the page index.
//
// Deliberately an explicit action rather than something that runs at startup:
// it reads every file back out of storage, which over an object store means
// pulling them across the network. That is a decision an administrator should
// take, not a surprise on boot.
func (s *Server) AnhangIndexNachziehen(w http.ResponseWriter, r *http.Request) {
	if !s.isAdmin(r.Context(), middleware.UserID(r)) {
		writeErr(w, http.StatusForbidden, "nur für Administratoren")
		return
	}

	rows, _ := s.Pool.Query(r.Context(),
		`SELECT id, filename, mime FROM attachments
		 WHERE length(trim(inhalt_text)) = 0
		 ORDER BY created_at DESC
		 LIMIT 500`)
	type anhang struct{ id, name, mime string }
	offen, err := pgx.CollectRows(rows, func(z pgx.CollectableRow) (a anhang, err error) {
		err = z.Scan(&a.id, &a.name, &a.mime)
		return a, err
	})
	if err != nil {
		writeErr(w, http.StatusInternalServerError, "query failed")
		return
	}

	gelesen, leer := 0, 0
	for _, a := range offen {
		roh, err := s.lesePlusGrenze(r.Context(), a.id)
		if err != nil {
			log.Printf("Anhang-Volltext nachziehen (%s): %v", a.id, err)
			continue
		}
		txt := textAusAnhang(r.Context(), roh, a.mime, a.name)
		if txt == "" {
			// A space instead of nothing: otherwise the same query would read the
			// file again on the next run although it yields nothing.
			txt = " "
			leer++
		} else {
			gelesen++
		}
		if _, err := s.Pool.Exec(r.Context(),
			`UPDATE attachments SET inhalt_text=$2 WHERE id=$1`, a.id, txt); err != nil {
			log.Printf("Anhang-Volltext schreiben (%s): %v", a.id, err)
		}
	}

	s.spurAusRequest(r, AktAnhangIndex, "system", "anhangindex", "",
		map[string]any{"gelesen": gelesen, "ohneText": leer})
	writeJSON(w, http.StatusOK, map[string]int{
		"checked":     len(offen),
		"read":        gelesen,
		"withoutText": leer,
	})
}

// lesePlusGrenze fetches at most as much as fits into the index. Loading a
// 200 MB file in full to keep 400 KB of it would be a waste.
func (s *Server) lesePlusGrenze(ctx context.Context, key string) ([]byte, error) {
	f, err := s.Ablage.Lesen(ctx, key)
	if err != nil {
		return nil, err
	}
	defer f.Close()
	return io.ReadAll(io.LimitReader(f, maxAnhangText))
}
