# API Reference

Every endpoint, complete. Everything lives under `/api`; `/healthz` is the one
exception and sits outside on purpose.

## Conventions

**Authentication** is an httpOnly cookie `nexora_token`, set by register, login,
the OIDC callback or the LDAP sign-in. There is no header form and no API token.
Two stages run before any handler: the cookie's JWT must parse, and the session
it names must still be valid, signing out revokes it, so a copied token stops
working.

**Unauthenticated endpoints** are exactly these:

```
POST /api/auth/register · POST /api/auth/login
GET  /api/auth/sso · GET /api/auth/oidc/start · GET /api/auth/oidc/callback
POST /api/auth/ldap
GET  /api/public/{token} · GET /api/public/{token}/files/{attId}
GET  /healthz
```

**Status codes**

| Code | Means |
|---|---|
| 400 | Malformed body or missing field |
| 401 | No session, or an invalid or revoked token. Identical for all three, so nothing is learned from the difference |
| 402 | The feature is not unlocked. Body: `{error, feature, reason}` |
| 403 | May read, may not write, or an admin-only route |
| 404 | Does not exist, **or** exists and may not be read. The two are not told apart |
| 409 | Concurrent edit. Body: `{error, conflict: true, state, changed}` |
| 501 | Issuing a licence key on an installation without a private signing key |

**Paid** endpoints are marked with the feature name that unlocks them. Which
tier contains which feature is in [architecture chapter 8.5](architecture.md#85-the-licence-gate).

---

## Authentication and session

| Method | Path | Notes |
|---|---|---|
| `POST` | `/auth/register` | `{email, name, password}`. The **first account ever created becomes admin**. Subject to `registration_open` and `allowed_domains` |
| `POST` | `/auth/login` | `{login, password}`, `login` is an email address *or* a login name; the `@` decides which. `{email, password}` is still accepted. One error message for both failure cases |
| `POST` | `/auth/logout` | Revokes the session row, not just the cookie |
| `GET` | `/auth/me` | The signed-in account |
| `POST` | `/auth/password` | `{old, new}`, change your own password. The current one is required even though the session already proves who is asking: the case guarded against is an unattended browser. Every **other** session of the account is revoked, this one survives. Answers `{ok, ended}` with the number of sessions ended. **409** on an account that signs in through SSO |
| `GET` | `/auth/sso` | Which sign-in methods this instance offers. Read before the login form is drawn |
| `GET` | `/auth/oidc/start` | 302 to the provider · paid: `sso` |
| `GET` | `/auth/oidc/callback` | The provider's callback · paid: `sso` |
| `POST` | `/auth/ldap` | `{login, password}`, bound against the directory · paid: `ldap` |
| `PUT` | `/profile` | `{name}`, the display name of your own account. Free, and not an admin matter: what somebody is called is their own business. The email address is *not* changeable here, it is the identity every share and every sign-in hangs on |
| `PUT` | `/profile/image` | The raw bytes of a profile picture, at most 512 KB. What kind of image it is, is decided by **decoding it**, not by the `Content-Type`, PNG, JPEG and GIF are accepted, anything else gets 415. The browser crops and scales to 256 × 256 before sending |
| `DELETE` | `/profile/image` | Remove it; the interface falls back to initials |
| `GET` | `/users/{id}/image` | The picture of any account, for every signed-in caller: a face beside a comment is only useful if it also appears for somebody you share no space with. 404 when there is none, which placeholder stands for an account without a picture is the interface's decision, not the server's |
| `GET` | `/sessions` | Every stored session of this account, with IP, browser, ages, and `current: true` for the current one |
| `DELETE` | `/sessions` | End every session except the current one |
| `DELETE` | `/sessions/{id}` | End one, effective on its next request |

---

## Pages

| Method | Path | Notes |
|---|---|---|
| `GET` | `/pages` | Flat list for the sidebar tree |
| `GET` | `/pages/shared` | Pages other accounts shared with you · paid: `freigeben` |
| `GET` | `/pages/trash` | Deleted pages, each with how long it has left |
| `POST` | `/pages` | `{title?, parentId?, spaceId?}` |
| `GET` | `/pages/{id}` | The page including tags, favourite flag and the caller's permission |
| `PUT` | `/pages/{id}` | `{title?, content?, icon?, parentId?, spaceId?, baseVersion?}`. `baseVersion` is the `updatedAt` the editor last saw, send it and a concurrent edit answers 409 instead of being overwritten (free since 2.1). Only the **owner** may change `parentId` / `spaceId`: re-parenting is a structural change to the owner's workspace |
| `DELETE` | `/pages/{id}` | Move to the trash |
| `POST` | `/pages/{id}/restore` | Back out of the trash |
| `DELETE` | `/pages/{id}/purge` | Permanent. Cascades to versions, attachments, shares, links and **subpages** |
| `PUT` | `/pages/{id}/order` | Move and order in one call, a drag in the sidebar is one gesture, and two requests could half-fail |
| `PUT` | `/pages/{id}/width` | Page width. Free, like the page itself |
| `POST` · `DELETE` | `/pages/{id}/favorite` | |
| `POST` · `DELETE` | `/pages/{id}/watch` | Watch the page: an inbox message when somebody else changes it, one until it is read. `watching` in `GET /pages/{id}` says whether one does |
| `POST` | `/pages/{id}/tags` | Attach a tag |
| `DELETE` | `/pages/{id}/tags/{tagId}` | Detach it |

### Versions

Snapshots are written on every installation, and since 2.1 viewing and
restoring them needs no licence either, version history is part of the
Free scope.

| Method | Path | Notes |
|---|---|---|
| `GET` | `/pages/{id}/versions` | Newest first |
| `GET` | `/pages/{id}/versions/{versionId}` | One snapshot |
| `POST` | `/pages/{id}/versions/{versionId}/restore` | Roll the page back |

### Attachments

| Method | Path | Notes |
|---|---|---|
| `GET` | `/pages/{id}/attachments` | |
| `POST` | `/pages/{id}/attachments` | multipart, field `file`. Capped by `max_attachment_mb` (25 by default) and by nginx's `client_max_body_size`. Executables are refused with **415**: a file starting with the ELF magic (a Linux binary or shared object) is rejected whatever it is named, since the first four bytes are what the kernel reads and the extension is only a claim |
| `GET` | `/pages/{id}/attachments/{attId}` | The bytes. Headers are decided by the server, not by the MIME type the uploader claimed |
| `DELETE` | `/pages/{id}/attachments/{attId}` | Removes the row and the bytes |

### Word attachments

| Method | Path | Notes |
|---|---|---|
| `GET` | `/pages/{id}/attachments/{attId}/word` | A `.docx` as editor blocks. Whoever may read the page may read the file |
| `PUT` | `/pages/{id}/attachments/{attId}/word` | Write the blocks back as `.docx`. Needs write access; no licence since 2.1. Text, headings, lists and tables survive; headers, styles, comments and images do not |

### PDF attachments

| Method | Path | Notes |
|---|---|---|
| `PUT` | `/pages/{id}/attachments/{attId}/pdf` | The raw bytes of a marked-up PDF, `Content-Type: application/pdf`. Needs write access **and** the `anhaenge` licence. The body must start with `%PDF-` and is capped by `max_attachment_mb` |

The marking itself happens in the browser: pdf.js draws the pages, the reader
drags rectangles over them, and pdf-lib writes the highlights into the file
before it is sent. The server only checks and stores.

**It replaces, it does not add a version.** The bytes are written under the same
attachment id, so every link to that attachment keeps pointing at what was
meant -- and the unmarked version is gone afterwards. That is deliberate and
recorded in the audit trail as `anhang.bearbeitet` with `"art": "pdf-markiert"`.
Whoever wants to keep the original downloads it first.

---

## Sharing · paid: `freigeben`

| Method | Path | Notes |
|---|---|---|
| `POST` | `/pages/{id}/share` | Publish read-only, returns a random token |
| `DELETE` | `/pages/{id}/share` | Revoke the public link |
| `GET` | `/pages/{id}/shares` | Who this page is shared with |
| `POST` | `/pages/{id}/shares` | `{userId, permission}`, `"read"` or `"edit"` |
| `DELETE` | `/pages/{id}/shares/{userId}` | |
| `GET` | `/public/{token}` | The page, no session needed |
| `GET` | `/public/{token}/files/{attId}` | Images and attachments of a shared page. Without this route a shared page with pictures would show a visitor nothing but broken images, because the ordinary attachment path demands a session |

A public link is the only anonymous access there is, and it is read-only. Opening
a **space** (`/spaces/{id}/public-access`) opens it to signed-in accounts of the
| `PUT` | `/spaces/{id}/color` | `{color}` as `#rrggbb`, or empty to reset. The colour the space wears **in the sidebar and in the graph**, a dot before its name, and every page of that space in the graph. It sits on the space and not in the browser, so everybody sees the same picture. Without a chosen colour one is derived from the space id, which keeps it stable when spaces are added or the graph is filtered · owner or admin |
instance, never to the internet.

---

## Writing together · paid: `echtzeit`

| Method | Path | Notes |
|---|---|---|
| `GET` | `/realtime/{id}` | WebSocket. The session for one page: everything a browser sends goes to every browser in the room, the sender included. **Edit rights required**, a read-only viewer could otherwise send text that another browser would then save |
| `GET` | `/pages/{id}/collaborators` | How many sit at this page right now, and whether the feature is switched on at all. The share dialog shows it |
| `GET` | `/system/collab` | Which pages are open and who is in them · admin. Not gated on the licence: the switch in the admin pages should show something even when the extra is locked |

The server keeps no document of its own. It passes packets on, and the browsers
work out the text between them (Yjs, a CRDT); `GET /pages/{id}` says in
`collaborative` whether a page is one where that happens at all. Two consequences
worth knowing: a restart of the service costs nothing, the browsers reconnect and
reconcile, and a room exists only while somebody is in it, so the text lives in
the database, written there by exactly one of the participants.

Whatever sits in front has to pass the upgrade through. Without
`proxy_set_header Upgrade` and `Connection "upgrade"` on `/api/realtime/`, nginx
answers 400 and the interface reconnects for ever; the bundled configuration
already does it.

---

## Links, backlinks and the graph

| Method | Path | Notes |
|---|---|---|
| `GET` | `/pages/{id}/links` | Outgoing links |
| `POST` | `/pages/{id}/links` | |
| `DELETE` | `/pages/{id}/links/{targetId}` | |
| `GET` | `/pages/{id}/backlinks` | Pages pointing here, whether through `[[wiki links]]`, `@` mentions or manual links |
| `GET` | `/graph` | Nodes and edges of the whole workspace |
| `GET` | `/care` | `{broken, unlinked, old, empty, sameTitle, pages, days}`. `?days=` sets when a page counts as old (180) |
| `POST` | `/care/link` | `{pageId, from, to}`. Points every `[[from]]` of the page at another title. 409 while somebody edits the page |
| `GET` | `/ask` | `{available, byMeaning, pages, ready}` |
| `POST` | `/ask` | `{question, space?, history?: [{question, answer}]}`. Answers with one JSON object per line (`application/x-ndjson`): `sources`, then `text` pieces, then `done` or `error`. 409 without a language model |

---

## Spaces

| Method | Path | Notes |
|---|---|---|
| `GET` | `/spaces` | |
| `POST` | `/spaces` | |
| `PUT` | `/spaces/order` | Order in the sidebar. Registered before `/spaces/{id}`, or chi would read `order` as a space id |
| `PUT` | `/spaces/{id}` | Rename |
| `DELETE` | `/spaces/{id}` | The pages keep existing; their `space_id` is nulled |
| `PUT` | `/spaces/{id}/public-access` | `nein` \| `lesen` \| `schreiben`, for every signed-in account of the instance. An unrecognised value becomes `nein`, so a typo can open nothing |
| `GET` | `/spaces/{id}/permissions` | Space permissions · paid: `gruppen` |
| `PUT` | `/spaces/{id}/permissions` | Grant to an account or a group: `lesen` \| `schreiben` \| `verwalten` · paid: `gruppen` |
| `GET` | `/spaces/{id}/export` | ZIP of Markdown; `?format=pdf` or `?format=word` returns the whole space as one typeset document · paid: `export` |

## Groups · paid: `gruppen`

| Method | Path |
|---|---|
| `GET` · `POST` | `/groups` |
| `DELETE` | `/groups/{id}` |
| `GET` | `/groups/{id}/members` |
| `PUT` | `/groups/{id}/members` |

The extra gates **managing** them. Whether existing permissions still apply is
decided by the permission check itself: without a licence they do not take
effect, and neither are they deleted; everything comes back unchanged once the
extra is unlocked again.

---

## Search and tags

| Method | Path | Notes |
|---|---|---|
| `GET` | `/search` | Query parameters below |
| `GET` | `/tags` | |
| `POST` | `/tags` | |
| `GET` | `/tags/{id}/pages` | |
| `DELETE` | `/tags/{id}` | |
| `GET` | `/favorites` | |

### `/search` parameters

| Parameter | Values | Effect |
|---|---|---|
| `q` | text | The query. Full text over title (weight A) and prose (weight B), ranked, with snippets |
| `space` | a space id | Narrow to one space |
| `tag` | a tag id | Narrow to one tag |
| `days` | a positive number | Only pages changed within that many days |
| `who` | `me` | Only pages you authored |

Results are limited to what the caller may read, by the same rule that governs
opening a single page. Attachments are searched too where `anhangsuche` is
licensed.

---

## Comments

| Method | Path | Notes |
|---|---|---|
| `GET` | `/pages/{id}/comments` | The whole thread, oldest first |
| `POST` | `/pages/{id}/comments` | `{text, parentId?}`. Replies are one level deep only |
| `GET` | `/pages/{id}/mentionable` | Who may be named with `@` on this page |
| `PUT` | `/comments/{id}` | Edit your own |
| `DELETE` | `/comments/{id}` | Empties the text and keeps the shell, so replies hanging off it keep their place |
| `POST` | `/comments/{id}/resolved` | Mark the thread settled, or reopen it |

## Flashcards

Free. Every card belongs to the account that made it; another account's card
is answered with 404. Reading the page is enough to make cards from it.

| Method | Path | Notes |
|---|---|---|
| `GET` | `/pages/{id}/flashcards` | Your cards of this page |
| `POST` | `/pages/{id}/flashcards` | `{question, answer}`. 409 if the question already exists on the page |
| `DELETE` | `/pages/{id}/flashcards` | Remove all your cards of this page, answers `{deleted}` |
| `POST` | `/pages/{id}/flashcards/generate` | `{ai?}`. Without `ai` by rules (headings, `term: explanation`, tables); with `ai: true` by the language model from the settings (409 if none is set up, 502 if it fails). Answers `{created, updated, found}`. Cards edited by hand are never overwritten |
| `PUT` | `/flashcards/{id}` | `{question, answer}`. The card then counts as written by hand |
| `DELETE` | `/flashcards/{id}` | |
| `POST` | `/flashcards/{id}/review` | `{known}`. Right moves the card one box up (rest 1, 3, 7, 14, 30 days), wrong puts it into box 1, due at once |
| `GET` | `/learn` | `{cards, total, due, boxes, ai}`: up to 20 due cards, lowest box first. `?space=`, `?page=` narrow it, `?all=1` practises ahead |
| `GET` | `/learn/count` | `{due}`, for the sidebar badge |

## Templates

Kept apart from the pages: a template appears in no tree, search, graph or
export. The built-in ones live in the interface.

| Method | Path | Notes |
|---|---|---|
| `GET` | `/templates` | Your own templates and those offered to everyone, content included |
| `POST` | `/templates` | `{title, icon?, content, forAll?}`. `content` is a BlockNote document (an array). `forAll` needs the admin role |
| `DELETE` | `/templates/{id}` | Your own; an admin also those offered to everyone |

## API keys

Personal keys for scripts: send `Authorization: Bearer nxr_…` instead of the
cookie. A key acts as the account that made it; one with `scope: "lesen"` may
only send `GET`/`HEAD` (403 otherwise). Only the SHA-256 is stored. The routes
below, and password, second factor, sessions and the licence import, refuse a
key (403): a leaked key must not mint the next one. The same holds for the
real-time wire and the webhooks.

| Method | Path | Notes |
|---|---|---|
| `GET` | `/api-keys` | Your keys, without the keys |
| `POST` | `/api-keys` | `{name, scope: "lesen"|"schreiben", days}`; `days: 0` never expires. The answer carries `key` -- the only time it is shown |
| `DELETE` | `/api-keys/{id}` | Revoke; effective on the next request |

## Webhooks · admin only

| Method | Path | Notes |
|---|---|---|
| `GET` | `/system/webhooks` | `{hooks, events}` |
| `POST` | `/system/webhooks` | `{name, url, events}`; an empty `events` means all. The answer carries `secret`, shown only here |
| `PUT` | `/system/webhooks/{id}` | `{name?, url?, events?, active?}` |
| `DELETE` | `/system/webhooks/{id}` | |
| `POST` | `/system/webhooks/{id}/test` | Sends `ping` now, answers `{status, error}` |

Events: `page.created`, `page.updated` (once the page was quiet for 30 seconds),
`page.deleted`, `page.restored`, `comment.created`. A delivery is a `POST` with
`{event, timestamp, instance?, page: {id, title, spaceId, url?}, actor: {id, name}, comment?}`
and the headers `X-Nexora-Event`, `X-Nexora-Delivery` and
`X-Nexora-Signature: sha256=<hex HMAC-SHA256 of the body with the secret>`.
A failed delivery is retried once after a minute.

## Inbox

Free, like the sidebar it sits in: it only shows what happened elsewhere anyway,
and on an instance without comments and shares it simply stays empty.

| Method | Path | Notes |
|---|---|---|
| `GET` | `/inbox` | Newest first. `?unread=1` for unread only |
| `GET` | `/inbox/count` | Unread count, for the sidebar badge |
| `POST` | `/inbox/read` | Mark all read |
| `POST` | `/inbox/{id}/read` | Mark one read |
| `DELETE` | `/inbox` | Drop the read ones |

What lands here: comments on your pages, replies to your comments, `@`
mentions, pages somebody shared with you and
changes to pages you watch (`aenderung`, one until it is read). Nothing else --
an inbox that carries noise is one people stop opening.

## Audit trail · paid: `pruefspur` · admin only

| Method | Path | Notes |
|---|---|---|
| `GET` | `/audit-log` | Newest first. Filters: `action`, `actor` (an account id), `object` (an object id), `limit` (default 200, max 1000) |
| `GET` | `/audit-log/actions` | Which action names actually occur, for the filter dropdown |

Recording runs on every installation regardless of licence. Only reading is
paid: a trail with a hole over exactly the unlicensed period would not be one.

---

## Sign-in attempts · admin only

| Method | Path | Notes |
|---|---|---|
| `GET` | `/system/sign-ins` | Every attempt, successful or not, newest first, plus a summary and a per-address roll-up |

Free of charge, unlike the rest of the audit trail: who is knocking at the door
belongs to running an instance, not to reporting on it. Admin only all the same,
because put together the entries are a map of who works here and when.

| Parameter | Effect |
|---|---|
| `only` | `failed` for failures only, `success` for successes only |
| `ip` | Only attempts from this address |
| `days` | How far back, default 30, max 365, `0` for everything |
| `limit` | Default 200, max 1000 |

The answer carries three parts:

- `attempts`: one row per attempt, with `timestamp`, `success` and `login` (what was
  typed; `typed → account` where the two differ, which is how signing in by user
  name is told apart from signing in by address), `ip`, `weg`
  (`password` | `ldap` | `sso`), `reason` on failures, and the user agent.
- `summary`, successes and failures over 24 hours and 7 days, plus how
  many distinct addresses were seen.
- `sources`: the last week grouped by address, most failures first, with how
  many distinct accounts each address tried. Many failures from one address
  against many accounts is the pattern this table exists for.

`reason` is more precise than the response the caller got: the sign-in endpoint
answers `invalid credentials` whether the account is unknown or the password was
wrong, so it cannot be used to enumerate accounts, while the trail distinguishes
`Kennung unbekannt` from `Passwort falsch`. A hundred attempts against one real
account and a hundred against a hundred invented ones are different events.

Attempts are stored as ordinary audit trail rows, so nothing here is a second
record that could disagree with `/audit-log`. Passwords are never recorded, on
success or failure.

---

## Import and export

| Method | Path | Notes |
|---|---|---|
| `GET` | `/pages/{id}/markdown` | The page as Markdown. **Free forever**, getting your own content out must never depend on a licence |
| `GET` | `/pages/{id}/pdf` | Typeset PDF. Bold, italic, underline, strikethrough, **text colour and highlight** all travel · paid: `export` |
| `GET` | `/pages/{id}/word` | `.docx` · paid: `export` |
| `POST` | `/import` | Free, for the same reason the export is |

### `POST /import`

multipart, with the files under `file`. Accepts single `.md` / `.html` files or a
whole `.zip`: an Obsidian vault, a Notion export (the id in every filename is
stripped), a Confluence HTML export, a git wiki, a folder of notes.

| Field | Effect |
|---|---|
| `parentId` | Hang the result under this page |
| `spaceId` | Put it in this space |
| `neueAblage` | Create a space of this name for it instead (max 120 characters). What makes an exported space importable again as a whole |
| `vorschau` | Anything non-empty: report the page tree that *would* be created and change nothing |

The archive keeps its shape: a folder becomes a page and the files inside become
its subpages; an `index.md`, `README.md` or `INHALT.md` becomes the folder's own
content. Links between imported files are rewritten to `[[Page title]]` so they
still lead somewhere and feed backlinks and the graph. Images and other files
become attachments of the page that uses them, and anything nothing referenced is
attached to its folder's page rather than dropped. Front matter supplies title,
tags and icon.

---

## Administration

Admin-only routes are enforced inside the handler, not by a separate gate.

| Method | Path | Notes |
|---|---|---|
| `GET` | `/users` | admin |
| `POST` | `/users` | admin |
| `DELETE` | `/users/{id}` | admin, and not yourself |
| `PUT` | `/users/{id}/role` | admin |
| `PUT` | `/users/{id}/username` | The account itself, or an admin |
| `PUT` | `/users/{id}/password` | `{new}`, an admin sets a password for a forgotten one. **Every** session of that account is revoked, including one somebody is sitting at. **400** on your own account, which goes through `/auth/password` instead; **409** on an SSO account, where a password would take its sign-in away |
| `GET` | `/license` | What is unlocked, plus the tier table so the interface can show what a higher tier would bring. Readable by everyone; it contains no secret, and hiding it would only make the interface lie |
| `PUT` | `/system/license` | Import a key, effective at once · admin |
| `POST` | `/system/license/issue` | Issue a key. **501** where no private signing key is present, which is every ordinary installation |

### Settings and system state

| Method | Path | Notes |
|---|---|---|
| `GET` | `/settings` | The runtime settings with their type, title, explanation and default · admin |
| `PUT` | `/settings` | Set one · admin |
| `DELETE` | `/settings` | Reset one to its default · admin |
| `GET` | `/design` | The colour scheme and the default page width (`pageWidth`). Readable by **everyone**, or an ordinary user would never see the configured colours, since the settings page itself is closed to them |
| `GET` | `/system` | The state of the stack: which surrounding services answer, how fast, which version they run, how much they hold. Nexora has no Docker socket on purpose, so this is what can be established over the network |
| `GET` | `/system/storage` | Where attachments currently live |
| `POST` | `/system/storage/test` | Try an object store's credentials before saving them |
| `POST` | `/system/search-index` | Rebuild the full text index, needed after changing `search_dictionary` |
| `POST` | `/system/attachment-index` | Extract attachment text for files uploaded before the attachment index existed |
| `GET` | `/system/sign-ins` | Sign-in attempts, see above · admin |
| `GET` | `/system/collab` | Which pages are being written on together right now, and who is in them · admin |
| `GET` | `/system/pulse` | Live state, polled every two seconds by the system view: the last minute in one-second buckets, the connection pool, the process, the database · admin |
| `POST` | `/system/size-probe` | Reads a body and discards it, answering with the byte count. The interface uses it to *measure* how large a transfer may really be: nginx in front has its own `client_max_body_size`, which Nexora cannot read and should not have to · admin |
| `GET` | `/system/backup/scope` | What a backup would contain, and whether it can be made at all · admin |
| `GET` | `/system/backup` | The whole instance as a streamed ZIP: `pg_dump` plus every attachment · admin |
| `GET` | `/system/hosts` | The machines this instance keeps an eye on, each with a fresh probe: `zustand` is `antwortet`, `still` or `unbekannt`, plus the round trip time, the version the service names itself (`fassung`, from its greeting or the `Server` header) and, on TLS targets, how long the certificate still has (`certificate`, `daysUntilExpiry`). Nothing outside is asked, no monitoring system, no credentials. Measurements are at most 15 seconds old; a poll in between is answered from memory · admin |
| `POST` | `/system/hosts` | `{name, target, comment?}`. `target` is `host:port` or a full `http(s)://` address; a host without a port is refused rather than guessed · admin |
| `PUT` | `/system/hosts/{id}` | Change one · admin |
| `DELETE` | `/system/hosts/{id}` | Remove one from the list · admin |
| `GET` | `/system/ldap` | How the directory is configured, read from `config.conf`. The service account's password is never in the answer, only whether one is set · admin |
| `POST` | `/system/ldap/test` | Ask the directory about one account · admin · paid: `ldap` |

#### `POST /system/ldap/test`

`{user, password}`. Without a password the directory is only searched, which
is the ordinary case: it checks the connection, the service account, the filter
and the field names without anybody typing their password into someone else's
form, and those four are where an LDAP setup actually fails. With a password
the bind is attempted as well, which checks the whole chain. No account is
created in Nexora either way; that happens only on a real sign-in.

A failed probe answers **200** with `{ok: false, errors}`, not a 4xx: the request
was fine, only the result is negative, and a status code would force the
interface to guess whether the test failed or could not be run. `ok` is also
false when the entry was found but carries nothing in the configured mail field,
because no account can be made from it, `hinweis` says so.

#### `GET /system/pulse`

Three sources the system view shows together, because none of them says much
alone.

`requests` is the last minute in **one-second buckets**, oldest first, count,
mean and longest duration, 4xx and 5xx counted apart. Buckets rather than a
running average: an average over the whole uptime dilutes every spike out of
sight, and a minute in which nothing worked disappears into eight hours of
normal service. The **current** second is left out, being only partly elapsed;
it would read as a dip. The endpoint does not count itself, or it would be the
background noise in every measurement it displays.

`pool` is the pgx connection pool. Read `avgWaitMs`, not `waitCount`: the
latter counts every acquire that found no idle connection, which includes the
first acquires after start when the pool is still empty, so it stands above zero
on an instance that has never been under load. The mean wait has no such
problem. This is the place an instance runs out first, and it does so
deceptively: with every connection busy, each further request waits, which from
outside looks like a slow database while the database is idle.

`process` is heap, goroutines and cores. `database` is size, cache hit ratio
and total backends: the hit ratio being the number that says whether more
`shared_buffers` would buy anything.

#### `GET /system/backup`

Database **and** attachments in one archive, because the database is not the
whole holding: attachments are files beside it, and a dump alone leaves rows in
`attachments` pointing at nothing. Whoever finds that out while restoring finds
it out too late. Attachments are read through the storage interface, so the same
backup works whether they sit on disk or in an object store.

```
nexora-sicherung-2026-08-31_1120/
  LIESMICH.md        what this is and how to restore it
  datenbank.sql      pg_dump --no-owner --no-privileges --clean --if-exists
  anhaenge/<id>      one file per row in attachments, named by its id
  FERTIG             written last
```

**Check for `FERTIG` before trusting the archive.** A backup that broke off
mid-stream is still a *valid* ZIP and opens fine, half a backup would otherwise
be indistinguishable from a whole one. The marker is the last entry written, so
its presence means everything before it got through.

The **search index is not in it and does not need to be**: `such_tsv` is a
`GENERATED` column, so `pg_dump` writes its definition rather than its data and
PostgreSQL recomputes it on restore. The same goes for the GIN index over it.

The response is streamed rather than assembled, or the whole holding would sit in
memory twice at exactly the size where a backup starts to matter. It is also
detached from the router's 30-second timeout, watching `r.Context()` would be
wrong here, since a client going away and that timeout are indistinguishable
there, and the backup would break off after thirty seconds every time. A client
that does go away still ends it: writing to a closed connection fails and
`pg_dump` gets a broken pipe.

`config.conf` is **not** included; it lives on the host and holds its own
secrets. Everything else is: password hashes, sessions, share tokens. This is
the most sensitive file the instance will ever hand out.

**Two ways in, and only two.** A signed-in admin (the button in the settings), or
`Authorization: Bearer <sicherung_token>`: a script has no cookie, and that is
the whole point of automating it. This route therefore sits *outside* the session
group; inside it, a token-authenticated call would be rejected by the sign-in
check before ever reaching the handler.

The backup token is **separate from the metrics token** on purpose. That one
hands out a summary; this one hands out the entire holding without a sign-in.
Whoever sets up a metrics scraper should not be handing out a key to the whole
database as a side effect. Every fetch by token is written to the audit trail
with the address it came from, for a script that is the only trace it leaves,
having no account to read back later.

| Method | Path | Notes |
|---|---|---|
| `POST` | `/system/restore` | Upload an archive and restore it. multipart: `datei`, plus `bestaetigung=wiederherstellen` · admin |
| `POST` | `/system/backup/token` | Generate the token, switching the script path on · admin |
| `DELETE` | `/system/backup/token` | Clear it; only the signed-in route remains · admin |

`/system/backup/scope` returns a ready-made shell script with the token and
address filled in. It checks for `FERTIG` before accepting an archive and prunes
copies older than fourteen days.

#### `POST /system/restore`

The most destructive route there is: it replaces the whole holding. Everything
about it is built so that a mistake stays survivable.

**It backs up first.** Before anything is overwritten, a dump of the current
state is written into the data directory as `vor-wiederherstellung-<stamp>.sql`,
and the response names it. If that dump fails, nothing is restored: no restore
without a way back. Mistakes happen exactly here, because two archives look
alike and differ only in a timestamp.

**No `FERTIG`, no restore.** An archive that broke off mid-stream is a valid ZIP
and opens fine; restoring it would lay half a holding over a whole one. Answered
with 400, as is a missing `confirmation`.

**`psql -v ON_ERROR_STOP=1`.** A restore that stumbles halfway and carries on
leaves a database that is neither the old state nor the new one. Better to stop
at the first error while the way back is still fresh beside it.

**Attachments are written, never deleted.** Existing ones are overwritten; ones
in storage that the archive does not mention stay. One file too many costs space,
one too few costs content.

**The process restarts afterwards.** The connection pool holds prepared
statements against tables that no longer exist in that form, and the settings
cache still has the old values. Both could be refreshed individually; a restart
does it completely, and at this point nobody minds.

Sessions come from the archive, so whoever restores an older backup is signed out
by it. There is deliberately **no token path** here, unlike the backup: what
replaces the holding should not be triggerable from a script.

### Maintenance

| Method | Path | Notes |
|---|---|---|
| `GET` | `/system/config` | `config.conf` as read, credentials masked · admin |
| `PUT` | `/system/config` | Check or write it. Keeps a timestamped backup; masked credentials are restored, never saved as asterisks · admin |
| `POST` | `/system/restart` | Ends the process so its supervisor restarts it. The only way a config change takes effect, since the file is read at startup · admin |
| `POST` | `/system/trash` | Purge the whole instance's trash · admin |

---

## Health

| Method | Path | Notes |
|---|---|---|
| `GET` | `/healthz` | Outside `/api`, needs no session. Pings the database, a backend without one cannot serve anything useful, so an answer that ignored it would be a lie |
