# Features

Everything Nexora does, grouped the way the interface groups it. The short version is in the [README](../README.md).

### Writing

- **Nested pages**: infinite hierarchy in a collapsible sidebar, drag to reorder
- **Block editor**: slash menu and markdown shortcuts via BlockNote
- **Autosave**: title and content persist as you type
- **Markdown export**: download the current page as `.md`. Always free, because
  getting your own content out must never sit behind a licence
- **Markdown and HTML import**: drop in single `.md`/`.html` files or a whole
  `.zip`: an Obsidian vault, a Notion export (the id in every filename is
  stripped), a Confluence HTML export, a git wiki, a folder of notes. A preview
  shows the page tree that would result before anything is created. The archive
  keeps its shape: a folder becomes a page, the files inside become its subpages, and an
  `index.md`, `README.md` or `INHALT.md` becomes the folder's own content. Links
  between imported files are rewritten to `[[Page title]]`, so they still lead
  somewhere and feed backlinks and the graph; images and other files become
  attachments of the page that uses them, and anything nothing referenced is
  attached to its folder's page, nothing is dropped. An archive can bring its
  own space instead of merging into an existing one, which is what makes an
  exported space importable again as a whole. Front matter supplies title,
  tags and icon. Free, like the export, because the way in must not sit behind
  a licence either
- **PDF and Word export**: a typeset document for a page, or a whole space as one
  file. Written without a third-party library; the PDF uses the base fonts and
  WinAnsi encoding, so umlauts survive
- **Version history**: a snapshot is written before every content change; browse
  and restore any earlier revision, and **compare** any of them with the current
  state or the next version, line by line and word by word
- **Templates**: an empty page offers meeting notes, a how-to and
  every template saved with "Save as template"; an admin can offer one to the
  whole instance. Templates stay out of the tree, search, graph and export
- **Table of contents**: the headings of a page beside it, current while typing
- **Diagrams**: a ```mermaid code block is drawn as a diagram below it
  (flowchart, sequence, pie, bar, line, mind map, state …; no Gantt charts or
  timelines), and stays plain Mermaid text in every export. The "/" menu
  offers a template per kind; a click on the picture opens it with the text
  beside a live preview, and pie, bar and line charts as a table
- **Attachments**: stored on local disk or in any S3-compatible bucket (MinIO,
  Garage, Ceph, AWS), and the handlers never learn which. Upload files per page,
  with a quick viewer for images, PDFs
  and plain text: browse between files with `←` `→`, zoom with `+` `−`, rotate
  with `R`, `0` resets, `Esc` closes
- **Comments**: threads under every page, one reply level deep, mark a thread as
  settled. Deleting empties the text and keeps the shell, so replies hanging off
  it do not lose their place
- **Conflict detection**: the editor sends the state it started from. If the page
  moved on in between, the save is refused instead of overwriting a colleague

### Organising

- **Spaces**: group pages into separate areas; a page may belong to one space. A
  space can be opened to every signed-in account of the instance, for reading or
  for writing, which means the instance and not the internet; anonymous access
  still runs solely through a page's share link
- **Collapsible sidebar sections**: every section folds away and stays folded
  across reloads; spaces and tags show the first four and reveal the rest on
  demand
- **Tags**: colored, per-user, attach any number to a page
- **Favorites**: quick access section in the sidebar
- **Trash**: deleting moves a page to the trash; restore it or purge permanently.
  It empties itself after `trash_days` (30 by default, 0 disables it), and
  every row says how long it has left. The hourly sweep removes the attachment
  bytes too, so an object store does not silently fill up with files no page
  points at any more
- **Search**: real full text search (PostgreSQL `tsvector`, GIN index) with
  relevance ranking and snippets. Narrowed by space, tag, age and authorship
  from dropdowns, no query syntax to remember. Title matches outrank body matches. Results
  are limited to pages the caller may read, using the same rule that governs
  opening a single page: owner, admin, or an explicit share
- **Backlinks and links**: link pages explicitly or with `@` mentions in the text,
  and see what points back at the current page
- **Knowledge graph**: a global graph of all pages plus a local view around one page
- **Watching**: watch a page and get an inbox message when somebody else changes it
- **Learning mode**: every account makes its own flashcards from a page. A
  heading becomes a question with the text below it as the answer, a line like
  `term: explanation` becomes a card, and a table becomes one card per row. If
  an administrator enters an OpenAI-compatible server (llama.cpp, Ollama, vLLM
  or a hosted one), the model can write the cards instead. Cards are practised
  under **Learn** in a Leitner box with five steps (1, 3, 7, 14 and 30 days); a
  card answered wrong comes back in the same round. The sidebar shows how many
  are due. Cards of a page in the trash or of a page one can no longer read are
  left out
- **Ask the wiki**: with an OpenAI-compatible server entered under
  Administration, Content, the sidebar offers a page for questions. Every page
  is cut into passages at its headings; for a question the closest ones by
  meaning (needs an embedding model) and by words go to the language model,
  which answers from them and names its sources. Rights are checked before
  anything is looked up, by the same rule as the search
- **Wiki care**: broken `[[links]]` with a suggested target and a repair for all
  of them at once, pages without a connection, empty pages, equal titles, and
  pages untouched for 3, 6 or 12 months. Links inside code are examples and do
  not count
- **API keys and webhooks**: personal `Bearer` keys (read-only or read-write)
  for scripts, and signed webhooks on page and comment events, for n8n and
  friends
- **App mode**: installable as a PWA; pages opened before stay readable offline

### Access

- **Multi-user**: email and password, JWT session cookie, bcrypt-hashed passwords
- **Roles**: the very first account created becomes `admin`; every later account is
  `user`. Admins manage accounts under the admin view
- **Per-user sharing**: share a page with named accounts, each as `read` or `write`
- **Public links**: publish a single page read-only behind a random token
- **Inbox**: comments on your pages, replies to your comments, `@Name` mentions
  and pages somebody shared with you. Three kinds and no more, because an inbox
  that carries noise is one people stop opening
- **Sessions you can see and end**: every sign-in is a row in the database, so a
  lost device can be locked out without logging everyone else out. Sessions
  renew themselves while they are in use and expire when they are not; logging
  out revokes the token on the server, it does not just clear the browser
- **Sign in with a username**: an account has a login name next to its address
  and either of the two gets you in; the `@` decides which one was typed. It is
  handed out on registration, derived from the address when nobody picks one, so
  the second way is there without anybody having to switch it on
- **Sign in through Keycloak or a directory**: OIDC against any provider that
  publishes a discovery document, or a direct bind against LDAP / Active
  Directory. Both link by verified email address and never take over an account
  that has its own password
- **Word files**: a `.docx` attachment opens in the viewer and, with write
  access, can be edited and written back. Text, headings, lists and tables
  survive, headers, styles, comments and images do not, and the interface says
  so before you start
- **Marking up a PDF**: a PDF attachment can be highlighted in colour and given
  notes right in the viewer. The marks are drawn into the file itself, so they
  survive every other reader and every printout, and notes become real PDF
  annotations carrying their author. The marked-up file **replaces** the old
  one under the same id, so every link to it keeps working. The unmarked
  version is gone afterwards; the interface says so before you save
- **Your own profile**: a display name and a picture, set by the account itself,
  no administrator needed. The picture is cropped and scaled to 256 × 256
  in the browser before it goes up, and the server accepts it only after
  decoding it as an actual image; the claimed content type decides nothing
- **Audit trail**: who did what and when, from sign-ins including the failed ones to
  accounts, pages, trash, permanent deletion, shares and public links. Entries
  survive the deletion of the page or account they refer to, because deleting is
  exactly what an auditor comes looking for
