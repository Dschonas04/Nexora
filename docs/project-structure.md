# Project structure

Where things live in the repository. How to work on them is in the [development guide](development.md).

## Files

```
config.conf                    every setting, documented in place
LICENSING.md                   what is free and what needs a key
docs/                          architecture (arc42 + C4), API, configuration,
                               data model, operations, development

backend/                       Go API
  main.go                      router, route table, server bootstrap
  premium/                     the license check; see premium/README.md
    README.md                  how keys are issued
    lizenz/pruefer.go          verifies a key against the built-in public key
    cmd/schluessel/            issues keys; the only place the private key is used
  internal/config              config.conf plus environment, with defaults
  internal/db                  connection pool, schema creation and migration
  internal/auth                JWT issuing and password hashing
  internal/vertrauen           whom the service believes on the way out: the
                               stack's own authority, added to the public ones
  internal/lizenz              the gate: asks whoever registered as verifier
  internal/middleware          cookie auth
  internal/einlesen            Markdown and HTML to editor blocks: the import side
  internal/dok                 typesetting: PDF and .docx written by hand
  internal/ablage              where attachments are stored: disk or S3
  internal/handlers
    auth.go                    register, login, logout, me
    benutzername.go            the login name: rules, derivation, changing it
    passwort.go                changing your own password, and an admin resetting one
    pages.go                   CRUD, tree, trash, restore, purge, conflicts
    versions.go                snapshots and rollback
    attachments.go             upload, download, delete
    einfuhr.go                 import: archive, page tree, link rewriting
    sitzungen.go               stored sessions: list, revoke, renew, sweep
    sso.go / ldap.go           sign-in through OIDC or a directory
    word.go                    .docx attachments: read as blocks, write back
    redis.go                   optional shared cache in front of the database
    lizenzverwaltung.go        import and issue license keys
    postfach.go                the inbox and what fills it
    papierkorb.go              the trash and its expiry sweep
    kommentare.go              comment threads
    pruefspur.go               audit trail: writing and reading
    volltext.go                plain text extraction for the search index
    lizenz.go                  the 402 gate and the license status endpoint
    sharing.go                 public links
    access.go                  per-user shares and permission checks
    links.go, backlinks.go     explicit page links
    erwaehnungen.go            who may be named with @ in a comment
    graph.go                   graph nodes and edges
    export.go, exportdateien.go  a whole space as ZIP, PDF or Word
    oeffentlich.go             what a public link is allowed to show
    dateiausgabe.go            the headers an attachment is handed out with
    verbund.go                 the state of database, cache and file store
    rechner.go                 the machine watch list: knock, and read what comes back
    spaces.go, tags.go         organisation and full text search
    users.go                   admin account management
frontend/                      React SPA (Vite + TypeScript)
  src/api                      typed API client
  src/lizenz.tsx               which extras are unlocked, asked once
  src/design.tsx               the three colour schemes
  src/klappen.ts               closing a menu on a click outside it
  src/components               Sidebar, PageTree, Editor, Attachments,
                               QuickView, Kommentare, VersionPanel, ShareDialog,
                               Grafbild, LocalGraph, SpaceRechte, Einfuhr,
                               Rueckfrage, PasswortDialog, Fehlergrenze
  src/pages                    Login, Register, Workspace, PageView, PostfachView,
                               PublicPage, TrashView, TagView, GraphView, AdminView,
                               GruppenView, EinstellungenView (parts in einstellungen/),
                               PruefspurView (shown as "Protokoll")
docker/                        installing with Docker
  install.sh                  writes .env with random passwords, pulls, starts
  docker-compose.stack.yml    the published images: db + backend (+ its pki step) + frontend
  docker-compose.single.yml   everything in one container
  docker-compose.yml          backend (+ its pki step) + frontend, built from this checkout
  docker-compose.db.yml       optional: bundled PostgreSQL
  docker-compose.image.yml    optional: published images instead of building
  docker-compose.minio.yml    optional: bundled MinIO for attachments
  docker-compose.redis.yml    optional: Redis as a cache (never the source of truth)
  postgres-18.sh              moves a PostgreSQL 16 volume to 18
kubernetes/                    installing on a cluster
  install.sh                  writes secret.env, applies, waits for the rollout
  kustomization.yaml          namespace, postgres, backend, frontend, ingress
```



## Local Development

```bash
# backend: needs a local PostgreSQL, or point DATABASE_URL at the compose db
cd backend && go run .

# frontend: proxies /api to localhost:8080
cd frontend && npm install && npm run dev
```
