# Changelog

Notable changes per release, newest first, after
[Keep a Changelog](https://keepachangelog.com/en/1.1.0/). Versions follow
[semantic versioning](https://semver.org/lang/en/): the major number moves when
an upgrade needs a hand, the minor when something is added, the patch when
something is repaired.

Every release ships as images for amd64 and arm64, to two registries with the
same tags: `ghcr.io/dschonas04/nexora-{backend,frontend}` and, since 2.0.1,
`dschohnas/nexora-{backend,frontend}` on Docker Hub. See
[Where the images are](README.md#where-the-images-are).

## [Unreleased]

## [3.12.0]: 2026-12-23

### Changed

- The look of 3.9.0 is back: warm grey tones, rounded corners, round avatars,
  blue as the default accent. The changes to the look in 3.10.0 and 3.11.0 are
  undone; everything else from those releases stays.

## [3.11.0]: 2026-12-23

### Changed

- Black and white instead of blue: neutral tones throughout, black buttons, in
  dark mode white ones. The new default accent "Black and white" follows the base
  tone; accounts that still carried the old blue default move over by themselves.
  Every other accent stays available under My account.
- Drawn line icons in place of typed characters for close, expand, filter,
  rename and permissions.

### Fixed

- Diagrams with a line break in a label (`<br/>`) showed a broken picture instead of the drawing.

## [3.10.0]: 2026-12-22

### Changed

- New look: straight edges, blue-tinted tones instead of warm grey, labels in
  sentence case. The page in hand carries a mark in the accent colour. The three
  base tones keep their names in the API; "Off-white" is now called "Light".

## [3.9.0]: 2026-12-22

### Added

- **Ask the wiki.** A question in one's own words gets an answer from one's own pages, written as one watches, with the number of the page behind every statement. Follow-up questions keep the thread, a space narrows the search, and only pages the account may read are ever looked at. What the pages do not contain is not made up. It needs an OpenAI-compatible server under Administration, Content; a llama.cpp or Ollama at home is enough.
- With an embedding model on the same server (`embeddinggemma` does well for German and English) questions also find pages that use other words. The vectors are kept in the ordinary database, no extension needed, and are left out of backups because they are computed anew.
- **Wiki care.** One page lists what has come loose: links to titles that do not exist, pages without any connection, empty pages, pages with the same title and pages nobody has touched for months. After a page was renamed, one click points all links to the old title at the new one.

### Fixed

- Flashcards by the language model failed after 30 seconds, the general time limit for requests, although three minutes were meant. A model that has to load first now gets them.
- The fields for the language model were missing under Administration, Content; they could only be set in the database.

## [3.8.1]: 2026-12-22

### Security

- **Changing a password now ends the other sessions.** The query behind it compared a `uuid` with a `text` value, PostgreSQL rejected it every time, and the error was reported as "no other session was open". Somebody signed in on another device therefore stayed signed in, both after changing one's own password and after an administrator set a new one. If that fails today, the answer says so. Whoever changed a password because an account was compromised should change it once more after the update.

### Fixed

- Lists cut off without a word. When a row could not be read or the connection broke halfway, the rest of a list was missing and nothing said so. Such a request now answers with an error.
- An export whose attachments could not be listed produced an archive without them. It now fails instead.
- Administration, Content: the figures for pages in the index, pages without search text and attachments always showed 0 since 3.0.
- Administration broke when its state could not be loaded; it now shows the reason.

### Changed

- The administration page, one component of 2,700 lines, is split into one file per topic. Every topic loads only what it shows.

## [3.8.0]: 2026-12-16

### Added

- Learning mode. Every account makes flashcards from a page: headings with the text below them, lines like `term: explanation` and table rows become cards. With an OpenAI-compatible server entered under Administration, Content, a language model can write them instead. New view **Learn** with a Leitner box (1, 3, 7, 14, 30 days), keys for answering and a due count in the sidebar. New table `lernkarten`, new routes under `/flashcards` and `/learn`, settings `lernen_ki_adresse`, `lernen_ki_modell`, `lernen_ki_schluessel`.

## [3.7.2]: 2026-12-09

### Security

- DOMPurify (pulled in by Mermaid) raised to 3.5.1: two `SAFE_FOR_TEMPLATES` bypasses. Nexora does not use that mode, the update closes it anyway.
- Go 1.27.5.

## [3.7.1]: 2026-11-23

### Fixed

- **PDF preview.** Inline attachments were sent with the general API headers (`X-Frame-Options: DENY`, `frame-ancestors 'none'`), so the browser refused to show a PDF inside the attachment viewer. Inline files may now be embedded by the own origin, nobody else.

## [3.7.0]: 2026-11-23

### Added

- **MCP server (beta).** `POST /api/mcp` speaks the Model Context Protocol (Streamable HTTP, JSON answers), so AI assistants such as Claude can use the wiki. Authenticated with a personal API key (`Authorization: Bearer nxr_…`). Tools: `suchen`, `ablagen`, `seiten`, `seite_lesen` (Markdown), `seite_anlegen` and `seite_aendern` (Markdown in, replace or append). Every tool runs as an ordinary API request with the caller's key, so permissions, licence checks, audit trail and webhooks apply unchanged and a read-only key cannot write. The account settings show the address and a ready `claude mcp add` command.
- Text editor in the attachment viewer: scripts (`.sh`, `.bat`, `.cmd`, `.ps1`), Markdown, configuration (`.yml`, `.toml`, `.ini`, `.env`), source code and logs open with line numbers instead of "no preview", whatever type the browser claimed on upload. Whoever may edit the page can change and save the file in place (Ctrl+S, Tab indents, Windows line endings are kept); a new endpoint `PUT /api/pages/{id}/attachments/{attId}/text` writes it back, updates the search index and records the edit in the audit trail. Closing or paging with unsaved changes asks first.
- Such files are now also searchable by their content.
- **More file types in the attachment viewer.** HTML files are shown rendered in a sandboxed frame (no scripts, opaque origin, every external request blocked), Markdown as formatted text, CSV and TSV as a table (separator detected, German Excel semicolons included), spreadsheets (`.xlsx`, `.xlsm`, `.ods`) as a table per sheet with dates and numbers formatted, and audio and video with the browser's player. HTML, Markdown and CSV can be switched to their source to read or edit it. New endpoint `GET /api/pages/{id}/attachments/{attId}/tabelle`.
- **Presentations in the attachment viewer.** `.pptx` files are shown as slides: text boxes with their sizes, colours, bullets and alignment (placeholders take position and size from the layout and master), pictures and tables, laid out on a sheet of the slide's proportions that scales with the window. Animations, charts, SmartArt and shapes other than rectangles are not drawn. New endpoint `GET /api/pages/{id}/attachments/{attId}/folien`.
- **Spaces by read link (Business).** A whole space can be shared under its own address `/web/<token>`: every signed-in account holding the link reads every page with the page tree, pictures and attachments, without a permission on the space. Without a session nothing is reachable; the link leads to the login and back. Links between pages of the space work, pages in the trash and files of other spaces stay hidden, nothing can be written. Switched on and off in the visibility menu of the space; taking it down kills the address, publishing again issues a new one. New license feature `webablage`, part of the Business tier, so existing Business keys include it. Endpoints `PUT /api/spaces/{id}/web`, `GET /api/web/{token}`, `GET /api/web/{token}/pages/{pageId}`, `GET /api/web/{token}/files/{attId}`.

## [3.6.0]: 2026-11-17

### Added

- **Working offline in the app and the installed web app.** The service worker
  keeps a mirror of all pages one can see (in the Android app and when Nexora
  is installed from the browser). When the server does not answer, pages can
  be read, edited, created and deleted; changes wait in an outbox on the
  device. Back in reach, the outbox goes out first, and a page changed on both
  sides is merged block by block; a block changed on both keeps the server's
  version with one's own copy directly below it. A stripe says when one works
  offline, how many changes wait, and what went through after the sync.
- **Without a server.** The desktop app (macOS, Windows) and the Android app
  can run Nexora on the device alone: no server, no account, the pages kept in
  the app's storage for the user signed in to the device.
- **Setup in the apps.** On first start the apps ask for the server address,
  or offer to run without one. The desktop menu has "Change server…";
  without a server, signing out leads back to the setup.
- **Desktop app offline.** The desktop app keeps its own mirror and switches
  to it when the server is gone, syncing on return the same way.

### Security

- The apps keep their windows on the chosen server and the sign-in provider it
  redirects to; everything else opens in the browser. The homelab CA bundled
  with the apps is trusted only for the configured hosts, with hostname,
  validity and CA flags checked along the chain.
- Waiting offline changes are sent only with the account that made them.

## [3.5.0]: 2026-11-17

### Added

- **Tag overview.** "Tags" in the sidebar, right above the inbox, opens a list
  of all tags: create, rename, recolour from a palette, delete, search, and
  sort by name or use. The API has `PATCH /api/tags/{id}` for name and colour;
  a name another tag already carries is refused with 409.

### Changed

- **Tags of a page** moved from under the title into the page menu
  ("Tags…"), with a dialog that suggests existing tags while typing.
- **Sidebar header:** "+" for a new page or space, a menu with import, export
  and collapse all, and an icon to hide the sidebar. The row of words above the
  tree is gone.
- **My account:** entries grouped into "Personal" and "Security", each with an
  icon. Base tones show as small previews with the name below, the custom
  accent is a round swatch like the presets.

### Fixed

- Texts in "My account" that stayed English in German (profile hint, session
  count), a cut-off filter placeholder under devices, and unstyled fields under
  API keys in the dark tone.

## [3.4.2]: 2026-11-17

### Changed

- **Page header with icons.** Subpage, favourite, watch, history, share and
  delete are icon buttons with their name as tooltip; contents, save as
  template, export and width sit in one menu behind three lines. The header
  fits on a laptop screen again.

## [3.4.1]: 2026-11-16

### Changed

- **Go 1.27.4** for backend and single image; the patch releases since 1.27.1
  carry security fixes in the standard library.
- Interface texts without dashes: separators are now colons, commas or
  brackets, empty values show "-". Translations follow the same wording.

## [3.4.0]: 2026-11-16

### Added

- **Diagram templates in the "/" menu.** Flowchart, sequence, pie, bar, line,
  mind map, org chart and state diagram, each a short starting point instead
  of the one flowchart there was.
- **Diagram dialog.** A click on a drawn diagram opens it with the Mermaid
  text beside a live preview; an error shows the spot and keeps the last good
  picture. Pie, bar and line charts with one series can be edited as a table
  (title, axes, label and value per row) and switched between the three kinds;
  the block stays plain Mermaid text. Without write access the dialog shows
  the picture large and the text to copy.
- **SSO set up in the administration.** Under Access → Sign-in through SSO:
  public address, on/off, issuer, client ID, client secret, button label and
  admin group, effective at once without a restart, plus a connection check
  that reads the issuer's discovery document and shows the callback address.
  `config.conf` and the environment remain the fallback. The secret is never
  sent back to the browser or written to the audit trail.
- **Release an existing account for SSO.** The account dialog has a switch
  that lets a sign-in through the provider land on an account that already
  has a password, matched by address. The password keeps working beside it,
  so the account still gets in when the provider is down. Until now such a
  sign-in was refused with "an administrator must release it" and there was
  nowhere to do that. Every change is in the audit trail (`konto.sso`). Such
  an account is taken over only when the provider marks the address as
  verified, and its own second factor is still asked for after SSO.

### Fixed

- **Settings cards were split in two columns.** A rule in the stylesheet had
  lost its body, so every setting, tile and warning box took over the grid of
  the colour tiles: the origin line stood beside the value under a dashed rule
  in every card. Cards are one column again, with the origin as a quiet line
  without a rule.
- **Diagram labels were translated.** Mermaid measures text in the page, and
  the interface translation turned labels such as "Anmelden" into "Sign in"
  before the picture was taken.
- **Bar and line charts were barely visible.** Mermaid's pale default colour
  is replaced by the series colours, and bars edited in the table start at zero.

## [3.3.0]: 2026-11-13

### Added

- **The graph looks and behaves like Obsidian's.** Plain dots, thin pale
  lines, names under the dots that fade out when zooming away; hovering lights
  up a page and its neighbours and lets the rest recede. A settings panel
  (gear, top right) holds filters (search, orphans), display (arrows, colour by
  space, text fade threshold, node size, link thickness, animate) and forces
  (centre, repel, link force, link distance); the browser remembers them.
- **Steadier physics.** Repulsion falls off with distance and has a range,
  springs are weighted by degree, circles never overlap, the layout is
  computed before the first frame and runs at the same speed on every display.

### Security

- **A second-factor code signs in once.** It used to stay valid for about 90
  seconds; now it and every older code of the same account are spent.
- **Sign-in takes the same time for unknown accounts.** A missing account and
  an SSO-only account still run a full bcrypt comparison, so the response time
  no longer reveals which addresses have an account.
- **The visitor's address can no longer be forged.** The audit trail took it
  from `True-Client-IP` or the leftmost `X-Forwarded-For` entry, both set by
  the visitor. It is now read from the right, skipping the own proxies.

### Fixed

- **Search engines may read the sitemap.** With a public address set,
  `robots.txt` names `/sitemap.xml` but also forbade it with `Disallow: /`, so
  Google refused to read it. It is now allowed explicitly.

## [3.2.1]: 2026-11-07

### Fixed

- **The single image is published again.** Its arm64 build ran under QEMU and
  hung in `npm ci` until the 60-minute limit, so 3.2.0 shipped without it. The
  build stages now run natively and Go cross-compiles; only the final image
  layer is assembled per platform.

## [3.2.0]: 2026-11-06

### Changed

- **Internal certificates come from the backend.** `nexora pki` in the backend
  image sets up the authority and the certificates for db, redis, minio and the
  backend, then ends; the compound runs it once as the service `pki`. Existing
  keys in the `nexora_pki` volume stay untouched. The separate `nexora-pki`
  image and the `pki/` folder are gone.
- Plans: Free, with Pro and Business on request. The fixed Pro price is gone, and the
  free scope is now called Free instead of Standard. Key names and features are unchanged.

### Removed

- **Tasks**: the Tasks view, `/api/tasks`, inbox messages for tasks, the
  highlighting of `@username` and `📅` dates and the "/" menu entries for them.
  Checklists stay as ordinary checklists.
- **Gantt charts and timelines** are no longer drawn; such a diagram shows a short
  note instead. Every other Mermaid diagram stays.
- The built-in **project page** template with its timeline: Nexora is a wiki, not a
  project tool. Meeting notes, how-to and saved templates stay.

## [3.1.2]: 2026-10-22

### Fixed

- **Imported tasks show up under Tasks.** Pages from the importer or written
  through the API had blocks without ids, and a checklist item without an id
  never reached "My tasks". Both now give every block an id on the way in, and
  at startup Nexora fills in the ids of checklist items imported before.

## [3.1.1]: 2026-10-22

### Fixed

- **Import keeps code blocks.** A fenced block in Markdown and a `<pre>` in an
  HTML export now arrive as one code block with their language, instead of a
  fixed-width paragraph per line. A ```mermaid fence from Obsidian or a Git
  wiki is therefore drawn as a diagram, and the Markdown export writes it back
  the same way.

## [3.1.0]: 2026-10-22

Templates, tasks with due dates, diagrams, version comparison, API keys and
webhooks, an installable app, and install folders for Docker and Kubernetes.
One thing needs a hand when upgrading a Compose installation: the compose
files moved into `docker/`, see below.

### Added

- **Templates.** An empty page offers to start from a template: three built in
  (meeting notes, how-to, project page, in the reader's language) and every
  template one saved. "Save as template" in a page's ⋯ menu turns its content
  into one; an admin can offer it to the whole instance. Templates are a table
  of their own this time and appear nowhere else -- not in the tree, the search,
  the graph or the export. Applying one copies it; changing a template later
  leaves the pages made from it alone.
- **Comparing versions.** Every entry in the version history has a "Compare"
  button: what changed between that version and the current state, or the next
  version. Line by line as a reader sees the page, and word by word inside a
  changed line, unchanged stretches folded away.
- **Table of contents.** ⋯ → Contents shows the page's headings beside it,
  current while typing; a click jumps to the heading.
- **Watching a page.** "Watch" beside "Favourite": when somebody else changes the
  page, an inbox message (and an e-mail, where switched on). One message until
  it is read, not one per autosave.
- **Diagrams.** A code block in the language `mermaid` gets its picture drawn
  below it -- flowcharts, sequences, Gantt and everything else Mermaid knows.
  `/Diagram` inserts one. Still a code block underneath, so Markdown export and
  import carry it as ```mermaid. Drawn as an image: no script from the source
  text runs in the page.
- **Tasks with due dates.** A checklist item with `@username` is a task for that
  person, `📅 2026-10-30` (or `📅 30.10.2026`) gives it a due date; both are
  highlighted, the date coloured by how close it is. The new **Tasks** view
  gathers them from every readable page: "For me" or "On my pages", ticked off
  right there. Being named in a task lands in the inbox. In the editor "@" now
  offers people as well as pages, and "/" has "Task with due date" and "Due
  date".
- **API keys.** My account → API keys: personal keys for scripts and n8n,
  `Authorization: Bearer nxr_…`, read-only or read and write, with an expiry.
  Only a fingerprint is stored. A key cannot change the password or the second
  factor, end sessions or make another key.
- **Webhooks.** Administration → Integrations: addresses called on
  `page.created`, `page.updated`, `page.deleted`, `page.restored` and
  `comment.created`, signed with HMAC-SHA256 in `X-Nexora-Signature`.
  `page.updated` goes out once a page has been quiet for 30 seconds. A test
  button shows what the receiver answered.
- **App mode and offline reading.** Nexora installs as an app (PWA) on phone and
  desktop. A service worker keeps the pages one opened readable without a
  connection; a stripe says when one is offline and that nothing is saved then.
  Signing out empties that cache.

### Changed

- **Install folders `docker/` and `kubernetes/`.** All compose files, the
  `.env.example` and `postgres-18.sh` moved from the top of the repository into
  `docker/`; `deploy/kubernetes/` is now `kubernetes/`. Each folder has an
  `install.sh` that writes random passwords, starts Nexora from the published
  images and waits until it answers -- `./docker/install.sh` (also `single` or
  `redis`) and `./kubernetes/install.sh wiki.example.org`. Running it again is
  the update. The Kubernetes manifests now bring a PostgreSQL of their own
  (`postgres.yaml`; remove it for an existing database).
  **Upgrading a Compose installation:** move `.env` and `config.conf` into
  `docker/` and run compose from there. The project name stays `nexora`, so the
  containers and volumes are the same ones. Links to the raw stack file change
  to `…/main/docker/docker-compose.stack.yml`.
- **The single container speaks HTTPS only.** Port 80 serves nothing any more
  and redirects every request to HTTPS with a 308, so a POST stays a POST and
  the login form never crosses the network in the clear. Open
  `https://localhost:3443`; `docker-compose.single.yml` now publishes 443 as
  3443 and keeps 3000 only for the redirect. Whoever publishes 443 under another
  port sets `NEXORA_HTTPS_PORT`, and `NEXORA_HTTPS_ONLY=0` brings plain HTTP
  back. The stack is unchanged; it can opt in with the same two variables.

## [3.0.0]: 2026-10-17

The major number moves because scripts talking to the API have to be adjusted:
the JSON field names are English now. Nothing to do for whoever only uses the
interface.

### Changed

- **The API speaks English.** Paths, query parameters, form fields and JSON
  field names are English now: `/api/pruefspur?tage=7` is
  `/api/audit-log?days=7`, `{"inhaber": …}` is `{"holder": …}`, and so on;
  [docs/api.md](docs/api.md) lists all of them. The old German **paths and
  query parameters** keep working, they are translated before routing. The
  **JSON fields** have no fallback: a script that reads or sends German field
  names has to be adjusted. Untouched: the values (`lesen`, `schreiben`, the
  feature names in licence keys), the settings keys and the details stored in
  the audit trail.
- **OIDC callback:** the redirect URI is now `/api/auth/oidc/callback`. The
  old `/api/auth/oidc/zurueck` still arrives, but the provider has to allow the
  new address, since Nexora now sends that one.

## [2.3.0]: 2026-10-17

### Changed

- **PostgreSQL 18.** The stack, the single container and the CasaOS and Umbrel
  templates now ship PostgreSQL 18.6 instead of 16. The single container
  carries existing data over by itself on its first start; a compose stack
  runs `deploy/postgres-18.sh` once, see
  [Upgrading](docs/operations.md#from-22-to-23-postgresql-16-to-18). `pg_dump`
  in the backend image is 18 as well and still backs up older servers.
- **New license: open core.** The core is now free software under the
  **GNU AGPL 3.0**; the paid extras (sharing, real-time editing, export,
  attachment search, groups, audit trail, SSO, LDAP) are under the new
  **Nexora Enterprise License** and are marked in their file headers. Prices
  are in [LICENSING.md](LICENSING.md#prices): Pro 200 € per installation and
  year, Business on request. Releases up to 2.2.1 stay under BUSL 1.1.

## [2.2.1]: 2026-10-09

### Security

- **Single container: the database asks for a password.** 2.2.0 let every
  local connection into PostgreSQL without one, the superuser included, so a
  hole in the service would have opened the whole database. The service now
  signs in with a password of its own, generated on the first start and kept in
  `/data/db_password`; the superuser is only reachable as the system user
  `postgres`. An installation from 2.2.0 is switched over on its next start,
  nothing to do by hand.

## [2.2.0]: 2026-10-09

> The `nexora-single` image of this version has been withdrawn from both
> registries: its database accepted local connections without a password. Use
> 2.2.1 or later. The other three images are unaffected.

### Added

- **Single container.** `nexora-single` holds PostgreSQL, the service and nginx
  in one image with one volume: `docker run -p 3000:80 -v nexora_data:/data
  ghcr.io/dschonas04/nexora-single`. It runs the free Standard scope only,
  generates its session secret and database password on the first start and is meant for a first
  try or a small team, not for load. `docker-compose.single.yml` does the same
  with Compose.
- **Health checks.** The backend and frontend containers report their state:
  the backend asks its own `/healthz`, which pings the database, the frontend
  asks its nginx. `docker compose ps`, Portainer and Coolify show "healthy"
  instead of "running", and the frontend starts once the backend is healthy.
  The backend binary has a `nexora healthcheck` subcommand for that.
- **French.** The interface speaks French as a third language, picked in the
  account settings or taken from the browser. The editor's own menus follow.
  Notification mails for French accounts go out in English. The text probe in
  CI fails on any pair without a French entry.
- **Kubernetes manifests.** `deploy/kubernetes/` brings Nexora up with
  `kubectl apply -k` against an existing PostgreSQL: deployments, services,
  ingress, a volume for the attachments and a secret. See the operations
  document.
- **Unraid templates.** `templates/unraid/` holds container templates for the
  backend and the frontend, for an Unraid server with its own PostgreSQL.
- **Release notes from this file.** Every tag's release on GitHub carries its
  section of this changelog.

### Changed

- The remaining German names of files and environment variables are English
  now (`NEXORA_ATTACHMENT_DIR`, `NEXORA_SERVICE_SCHEME`, `NEXORA_SERVICE_PORT`,
  `PKI_DIR`, `PKI_DAYS`, `PKI_SERVICES`). The old names are still read, so an
  existing `.env` keeps working.

### Fixed

- The frontend started without the stack's certificate authority only in
  theory: with `NEXORA_SERVICE_SCHEME=http` and no `/pki/ca.crt`, nginx
  refused to start over the missing file. It now drops the certificate check
  when there is no certificate to check.
- The frontend's nginx asked Docker's DNS at 127.0.0.11 for the service, fixed
  in the configuration. It now takes the container's own DNS server from
  `/etc/resolv.conf`, and the service's host name from `NEXORA_SERVICE_HOST`
  (default `backend`), so it also runs on Kubernetes.

## [2.1.0]: 2026-09-18

### Changed

- **Standard needs no key, and holds more.** Version history, attachments,
  comments and conflict detection run on every installation now, without a
  licence key, what a wiki needs so that nobody loses text or keeps files
  somewhere else. Keys are only for the two tiers above:
  - **Pro**, sharing and public links, writing on a page together, PDF and Word
    export and space export, search inside attachments.
  - **Business**, groups and space permissions, audit trail, OIDC, LDAP.
- The licence's Additional Use Grant says so: those four features moved from the
  list of paid ones to the list of free ones. The `advanced` tier, which sold
  exactly them, stays readable so that issued keys remain valid, and adds
  nothing any more.
- The interface asks the server what is unlocked rather than assuming that
  "no valid licence" means "nothing unlocked", and names the scope "Standard".

### Fixed

- The documentation claimed in several places that PDF and Word export are
  free. They are not and were not: Markdown export is free, the typeset
  exports belong to Pro.

## [2.0.1]: 2026-09-18

No change to Nexora itself: the images carry the same code as 2.0.0. What is
new is where to get them and how to put them somewhere.

### Added

- **Docker Hub.** The images are now published to
  `docker.io/dschohnas/nexora-backend`, `-frontend` and `-pki` as well as to
  the GitHub registry, with the same tags.
- **[Project page](https://dschonas04.github.io/Nexora/)** with a half-minute
  walkthrough.
- **Templates** for CasaOS and Umbrel, and the way in for Unraid through the
  Compose Manager, in [`templates/`](templates/README.md).
- A walkthrough GIF and English screenshots in the README; the demo carries two
  English spaces next to the German ones.

## [2.0.0]: 2026-09-17

First published release. Nexora ran in production before this, but installing
it meant building it; from here on there are images and a tag.

### Added

- **Published images** for amd64 and arm64, tagged `2.0.0`, `2.0` and `latest`,
  no account needed to pull them. `docker-compose.image.yml` pulls instead of
  building, `docker-compose.stack.yml` carries Nexora and its database in one
  file for Portainer, Coolify, Dokploy or a bare machine.
- **[Comparison](docs/comparison.md)** against Notion, Outline, Docmost,
  Wiki.js, BookStack and AppFlowy, including the cases where one of those is
  the better answer.
- **Screenshots and a live demo** in the README,
  [nexora.jonasgroll.de](https://nexora.jonasgroll.de), reset every night.
- Issue templates, and a handful of small tasks marked as a good first one.

### The scope at this release

Nested pages in a block editor, spaces with per-user roles, `[[wiki links]]`
with automatic backlinks, a knowledge graph, version history, comments,
attachments on local disk or in any S3-compatible bucket, a self-emptying
trash, PostgreSQL full text search (optionally inside attachments), public
share links, inbox notifications by e-mail, two-factor authentication, import
from Obsidian, Notion and Confluence exports, and export as Markdown, PDF and
Word.

Measured on a 12-core host against 2,000 pages: about 4,600 operations per
second, p95 under 40 ms at 100 concurrent requests, no errors up to 3,200
concurrent. Method and caveats are in the [README](README.md#capacity).

### Licence

The core is BUSL 1.1, run it in production, commercially, without paying
anyone. Twelve extras (audit trail, groups, SSO, LDAP and more) needed a key at
this release; see 2.1.0 for what became free since. Markdown import and export
are free regardless, because the way out of a system must never sit behind a
key. On 2030-08-19 the whole thing becomes Apache 2.0.

[Unreleased]: https://github.com/Dschonas04/Nexora/compare/v3.8.1...main
[3.8.1]: https://github.com/Dschonas04/Nexora/releases/tag/v3.8.1
[3.8.0]: https://github.com/Dschonas04/Nexora/releases/tag/v3.8.0
[3.7.2]: https://github.com/Dschonas04/Nexora/releases/tag/v3.7.2
[3.7.1]: https://github.com/Dschonas04/Nexora/releases/tag/v3.7.1
[3.7.0]: https://github.com/Dschonas04/Nexora/releases/tag/v3.7.0
[3.6.0]: https://github.com/Dschonas04/Nexora/releases/tag/v3.6.0
[3.5.0]: https://github.com/Dschonas04/Nexora/releases/tag/v3.5.0
[3.4.2]: https://github.com/Dschonas04/Nexora/releases/tag/v3.4.2
[3.4.1]: https://github.com/Dschonas04/Nexora/releases/tag/v3.4.1
[3.4.0]: https://github.com/Dschonas04/Nexora/releases/tag/v3.4.0
[3.3.0]: https://github.com/Dschonas04/Nexora/releases/tag/v3.3.0
[3.1.2]: https://github.com/Dschonas04/Nexora/releases/tag/v3.1.2
[3.1.1]: https://github.com/Dschonas04/Nexora/releases/tag/v3.1.1
[3.1.0]: https://github.com/Dschonas04/Nexora/releases/tag/v3.1.0
[3.0.0]: https://github.com/Dschonas04/Nexora/releases/tag/v3.0.0
[2.3.0]: https://github.com/Dschonas04/Nexora/releases/tag/v2.3.0
[2.2.1]: https://github.com/Dschonas04/Nexora/releases/tag/v2.2.1
[2.2.0]: https://github.com/Dschonas04/Nexora/releases/tag/v2.2.0
[2.1.0]: https://github.com/Dschonas04/Nexora/releases/tag/v2.1.0
[2.0.1]: https://github.com/Dschonas04/Nexora/releases/tag/v2.0.1
[2.0.0]: https://github.com/Dschonas04/Nexora/releases/tag/v2.0.0
