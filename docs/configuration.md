# Configuration Reference

Every setting Nexora reads, what it does, its default, and the environment
variable that overrides it.

## How settings are resolved

```
environment variable   →   config.conf   →   built-in default
```

The environment wins so a container can override a single value without a
rebuilt image, and so a secret never has to touch disk.

The file is looked for in this order, first hit wins:

1. `$NEXORA_CONFIG`
2. `./config.conf`
3. `/etc/nexora/config.conf`

**A missing file is not an error.** Every setting has a default that produces a
working server, which is what lets the binary start with no configuration at
all. The startup log says which file was read, or that none was found.

### File format

```ini
schluessel = wert          # one entry per line; # and ; start a comment
[Abschnitt]                # sections are read and discarded, they only group
"  wert mit Rand  "        # quotes preserve leading and trailing spaces
```

Broken lines do not bring anything down: a line without `=` is reported with its
line number and skipped, and a value that should be a number and is not keeps
the default with a note in the log. A typo must not cause an outage.

### Yes/no values

Any of `1 ja true an yes on` is true, any of `0 nein false aus no off` is false.
Anything else keeps the default and is logged.

### Editing it from the browser

**Settings → Wartung** shows and writes exactly the file that was read. It checks
the draft before writing, keeps a timestamped backup of the previous version,
masks credentials on the way to the browser and restores them on the way back,
so saving never overwrites a secret with asterisks.

Because the file is only read at startup, that page also carries a restart
button: the process ends and whatever supervises it brings it back.

For the page to be able to save, the file has to belong to the group the service
runs under in the container:

```bash
sudo chgrp 10001 config.conf && sudo chmod 660 config.conf
```

Without this it is shown read-only.

---

## Server

| Key | Environment | Default | What it does |
|---|---|---|---|
| `port` | `PORT` | `8080` | The port the API listens on. In the compose setup this is the container-internal port, `8443` there, because the service speaks TLS inside the stack; what you publish is `PORT` in `.env`, which maps to the *frontend* container |
| `data_directory` | `NEXORA_DATA_DIR` | `/data/attachments` | The data directory |
| `attachment_directory` | `NEXORA_ATTACHMENT_PATH` | *(empty)* | Where attachment bytes go, if not the data directory. Attachments are the only part that grows without bound, so they often belong on a disk of their own. Empty means the same directory as before, so an upgrade does not move an existing installation's files |
| `public_url` | `NEXORA_PUBLIC_URL` | *(empty)* | The address the browser actually uses. Needed to build the OIDC callback and to name the right host in a public share link. Required as soon as `oidc_enabled` is on |

## Database

| Key | Environment | Default | What it does |
|---|---|---|---|
| `database_url` | `DATABASE_URL` | `postgres://nexora:nexora@localhost:5432/nexora?sslmode=disable` | The connection string. The default password is warned about at every boot. The bundled stack sets `sslmode=verify-full&sslrootcert=/pki/ca.crt` instead: encrypted **and** checked against the stack's own authority |

**PostgreSQL fixes the password at first launch.** It is written into the data
directory at initialisation, so changing it afterwards locks the backend out
unless you also change it inside the running database
(`ALTER USER nexora WITH PASSWORD ...`) or discard the volume.

## Sessions

| Key | Environment | Default | What it does |
|---|---|---|---|
| `jwt_secret` | `JWT_SECRET` | `change-me-in-production` | Signs the session token. On the default, every session is forgeable, warned about at every boot. `openssl rand -hex 32` |
| `session_hours` | `NEXORA_SESSION_HOURS` | `12` | How long a session lasts. One in use renews itself once half its life is gone |
| `session_days` | `NEXORA_SESSION_DAYS` |, | **Deprecated.** The old key in days. Still read and converted (× 24), so an existing file does not silently drop from seven days to twelve hours because the unit changed |

## Licence

| Key | Environment | Default | What it does |
|---|---|---|---|
| `license` | `NEXORA_LICENSE` | *(empty)* | The licence key. A key imported through the admin pages takes precedence over this one, or an import in the browser would revert on the next restart. A missing or invalid key is never fatal |

Issuing keys needs `NEXORA_SIGNIERSCHLUESSEL`, the Ed25519 private key. Without
it the issuing endpoint answers 501 and the section does not appear in the
interface. See [`backend/premium/README.md`](../backend/premium/README.md).

## Registration

| Key | Environment | Default | What it does |
|---|---|---|---|
| `registration_open` | `NEXORA_REGISTRATION_OPEN` | `ja` | Whether anyone may create an account. **The very first account created becomes the administrator**, turning this off before that account exists locks everybody out |
| `allowed_domains` | `NEXORA_ALLOWED_DOMAINS` | *(empty)* | Comma-separated list of email domains that may register. Empty means all |

Both are also editable at runtime from the settings page, and the stored value
then wins over the file; it was set later and on purpose.

## Search

| Key | Environment | Default | What it does |
|---|---|---|---|
| `search_dictionary` | `NEXORA_SEARCH_DICTIONARY` | `german` | The PostgreSQL text search configuration. `german` reaches across word forms in German text and costs a little precision in English; `simple` does neither. Changing it needs a reindex: `POST /api/system/search-index` |
| `seitenbreite` |, | `voll` | How wide a page is set when it says nothing itself. `voll` uses the whole window, `normal` keeps a narrow measure like a book, `breit` sits in between. A page with a width of its own keeps it. Database only, changeable under Settings, and readable by **everybody** through `/design`, without it the browser would not know how to set the text |
| `lernen_ki_adresse` |, | empty | Base address of an OpenAI-compatible server, such as `http://ollama:11434/v1`. It answers questions about the wiki and writes flashcards. Text from the pages is sent there: fitting passages for a question, the whole page for cards, all pages once for the embedding model. Empty: no questions, cards only by rules. Database only |
| `lernen_ki_modell` |, | empty | Model name as that server expects it |
| `lernen_ki_schluessel` |, | empty | Sent as `Authorization: Bearer`. Secret, never shown |
| `fragen_modell` |, | empty | Embedding model on the same server, such as `embeddinggemma`. Lets questions find pages that use other words. A change computes all pages anew. Database only |

## Attachments

| Key | Environment | Default | What it does |
|---|---|---|---|
| `max_attachment_mb` | `NEXORA_MAX_ATTACHMENT_MB` | `25` | Largest upload. The bundled nginx caps the body at 512 MiB (`client_max_body_size`), so this is the effective limit until it exceeds that; measure the real one under Settings, Attachments |

## Collaboration

| Key | Environment | Default | What it does |
|---|---|---|---|
| `echtzeit` |, | `ja` | Whether several accounts may write on one page at the same time. Database only, changeable under Settings, Zusammenarbeit. Off means the old behaviour: the page is written whole and the last save wins. Needs the `echtzeit` extra and a reverse proxy that passes WebSocket upgrades through to `/api/realtime/` |

## Watching other machines

A list of addresses kept under **Settings → System**: a name and an address per
line, either `host:port` or a full `http(s)://` URL. Nexora knocks on them and
reports what it saw itself. There is nothing to install and nothing to wire up,
no monitoring system, no agent on the far side, no key to your machines. A wiki
that may be reachable from outside is the wrong place to keep a general key to
your network.

Surprisingly much falls out of a knock alone. Whoever accepts a connection
usually says who they are in the first breath: an SSH service names its version
before anybody has been asked for a password, a web server names it in the
`Server` header, and an encrypted service shows its certificate along with the
date it expires. That is what the columns hold.

| Column | Where it comes from |
|---|---|
| Zustand | A TCP connection that comes up, or an HTTP response that arrives |
| Antwort | How long that took |
| Fassung | The greeting a service sends on connect (`SSH-2.0-OpenSSH_9.2p1 …`), or the `Server` header. Whoever stays silent leaves the column empty, nothing is guessed |
| Zertifikat | Days left on the certificate of an `https://` target. Under thirty the cell turns red: an expired certificate is the most common reason a service at home suddenly stops answering, and the only one you could have seen coming |

A host without a port is refused rather than guessed, since a guessed port
reports a machine as silent that merely listens elsewhere. On an `https://`
address the certificate is deliberately **not** verified: the question is
whether something answers, nothing is read, and with verification every
Proxmox, NAS and backup server in the house, all of them self-signed, would be
reported as silent while running. Redirects are not followed: a 301 is already
an answer, and where it points is a different question.

Measurements are at most 15 seconds old; a poll in between is answered from
memory, so the page can refresh often without turning the overview into a load.

## Trash

| Key | Environment | Default | What it does |
|---|---|---|---|
| `trash_days` | `NEXORA_TRASH_DAYS` | `30` | After how many days a page in the trash disappears for good. `0` disables the sweep and pages stay until somebody empties it. The hourly sweep removes the attachment bytes too |

## TLS inside the stack

Everything between the containers is encrypted, and it takes no setting to get
there: a one-shot service (`pki`) creates a small certificate authority of its
own on the first start and issues one certificate per service into a volume.
Interface → service, service → database, service → object store, service →
cache: all four hops are TLS, and each one **verifies** the certificate against
that authority. Encryption without verification would be a reassurance rather
than a statement, whoever does not check who is on the other end may be
talking to the wrong party, encrypted.

The authority is internal on purpose. The names here are `backend`, `db`,
`minio`, names from the stack's own network that exist nowhere else, and no
public authority issues certificates for those, nor should it: these
connections never leave the machine. The certificate the *browser* sees is a
different one, see `PORT_TLS` below.

| Key | Environment | Default | What it does |
|---|---|---|---|
| `tls_certificate` | `NEXORA_TLS_CERTIFICATE` | *(set by compose)* | Certificate for the service's own HTTPS listener. Empty, together with the key, means plain HTTP |
| `tls_key` | `NEXORA_TLS_KEY` | *(set by compose)* | Its private key. The file has to be readable by uid 10001, the account the service runs under |
| `tls_root` | `NEXORA_TLS_ROOT` | *(set by compose)* | An **additional** authority for everything the service itself calls: database, object store, cache, and any HTTP request it makes. The public authorities stay valid alongside it, so an identity provider behind a Let's Encrypt certificate keeps working |
| `redis_tls` | `NEXORA_REDIS_TLS` | `nein` | Talk to the cache over TLS. On in the bundled stack: session ids live there, and whoever reads one is signed in |

Running the service somewhere else, bare metal, Kubernetes, behind a proxy of
your own, you have two honest choices. Either it sits directly behind
something on the *same* machine that terminates TLS, and then plain HTTP over
those few centimetres costs nothing; or a network lies in between, and then
`tls_certificate` and `tls_key` belong set, because otherwise session
cookies and whole pages travel that network in the clear.

To use your own certificates instead of the generated ones, put them into the
`nexora_pki` volume under the names the services expect
(`backend/backend.crt`, `db/db.key`, `minio/public.crt`, …), anything already
there is left alone, the generator only fills in what is missing.

## Object storage (S3)

| Key | Environment | Default | What it does |
|---|---|---|---|
| `s3_enabled` | `NEXORA_S3_ENABLED` | `nein` | Store attachments in a bucket instead of on disk |
| `s3_endpoint` | `NEXORA_S3_ENDPOINT` | *(empty)* | Host and port of the store, **as seen from this container**. If MinIO runs in another compose project, that is the host's address with the published port, not the container name |
| `s3_bucket` | `NEXORA_S3_BUCKET` | `nexora` | The bucket |
| `s3_access_key` | `NEXORA_S3_ACCESS_KEY` | *(empty)* | Access key |
| `s3_secret_key` | `NEXORA_S3_SECRET_KEY` | *(empty)* | Secret key |
| `s3_region` | `NEXORA_S3_REGION` | `us-east-1` | Region. Self-hosted stores generally do not care |
| `s3_tls` | `NEXORA_S3_TLS` | `nein` | HTTPS to the store. Off means keys and files travel in the clear, warned about |
| `s3_path_style` | `NEXORA_S3_PATH_STYLE` | `ja` | Path-style addressing (`endpoint/bucket/key`). What MinIO, Garage and Ceph want; AWS wants it off |
| `s3_fallback` | `NEXORA_S3_FALLBACK` | `nein` | Whether a store that does not answer at startup may be replaced by the local disk. **Off by default on purpose**: the instance would come up, uploads would work, and weeks later half the attachments would be in a directory nobody backs up |

The settings page can bind a store interactively and test it
(`POST /api/system/storage/test`). Credentials are deliberately *not* kept in the
settings table: a secret access key does not belong in a row that a database
dump carries off.

## Redis (optional cache)

| Key | Environment | Default | What it does |
|---|---|---|---|
| `redis_address` | `NEXORA_REDIS_ADDRESS` | *(empty)* | `host:port`. Empty means no Redis, and everything works without it |
| `redis_password` | `NEXORA_REDIS_PASSWORD` | *(empty)* | |
| `redis_database` | `NEXORA_REDIS_DATABASE` | `0` | |
| `redis_prefix` | `NEXORA_REDIS_PREFIX` | `nexora` | Prefix in front of every key, so two instances can share one Redis |

Redis is a cache, never the source of truth. A failure to connect is logged, not
fatal.

## LDAP / Active Directory · paid extra `ldap`

| Key | Environment | Default | What it does |
|---|---|---|---|
| `ldap_enabled` | `NEXORA_LDAP_ENABLED` | `nein` | |
| `ldap_server` | `NEXORA_LDAP_SERVER` | *(empty)* | `ldap://host:389` or `ldaps://host:636` |
| `ldap_starttls` | `NEXORA_LDAP_STARTTLS` | `ja` | Upgrade a plain connection to TLS. Off, without `ldaps://`, means credentials cross the network in the clear, warned about |
| `ldap_tls_verify` | `NEXORA_LDAP_TLS_VERIFY` | `ja` | Verify the server certificate. Off is warned about |
| `ldap_bind_dn` | `NEXORA_LDAP_BIND_DN` | *(empty)* | The account used to search for users |
| `ldap_bind_password` | `NEXORA_LDAP_BIND_PASSWORD` | *(empty)* | |
| `ldap_base_dn` | `NEXORA_LDAP_BASE_DN` | *(empty)* | Where the search starts |
| `ldap_user_filter` | `NEXORA_LDAP_USER_FILTER` | `(&(objectClass=person)(\|(uid=%s)(sAMAccountName=%s)(mail=%s)))` | `%s` is what was typed at sign-in |
| `ldap_field_name` | `NEXORA_LDAP_FIELD_NAME` | `cn` | Attribute holding the display name |
| `ldap_field_email` | `NEXORA_LDAP_FIELD_EMAIL` | `mail` | Attribute holding the address. Accounts are linked by **verified email** |
| `ldap_admin_group` | `NEXORA_LDAP_ADMIN_GROUP` | *(empty)* | Membership in this group grants the admin role |

## OIDC / Keycloak · paid extra `sso`

Easier than the file: **Administration → Access → Sign-in through SSO**. There
`public_url`, `oidc_enabled`, `oidc_issuer`, `oidc_client_id`, `oidc_secret`,
`oidc_button_text` and `oidc_admin_group` can be set and apply at once, without
a restart; "Check connection" fetches the issuer's discovery document and shows
the callback address to register. A value set there wins over this file and
the environment, "reset" hands it back to them. The secret is never shown
again, only replaced. Scopes and claim names stay file-only.

| Key | Environment | Default | What it does |
|---|---|---|---|
| `oidc_enabled` | `NEXORA_OIDC_ENABLED` | `nein` | Requires `public_url`, or the callback cannot be built, warned about |
| `oidc_issuer` | `NEXORA_OIDC_ISSUER` | *(empty)* | Issuer URL. Anything publishing a discovery document works |
| `oidc_client_id` | `NEXORA_OIDC_CLIENT_ID` | *(empty)* | |
| `oidc_secret` | `NEXORA_OIDC_SECRET` | *(empty)* | Client secret |
| `oidc_scopes` | `NEXORA_OIDC_SCOPES` | `openid email profile` | Scopes |
| `oidc_field_name` | `NEXORA_OIDC_FIELD_NAME` | `name` | Claim holding the display name |
| `oidc_field_email` | `NEXORA_OIDC_FIELD_EMAIL` | `email` | Claim holding the address |
| `oidc_admin_group` | `NEXORA_OIDC_ADMIN_GROUP` | *(empty)* | Membership in this group grants the admin role |
| `oidc_button_text` | `NEXORA_OIDC_BUTTON_TEXT` | `Mit SSO anmelden` | Label of the button on the sign-in page |

The callback to register with the provider is
`<public_url>/api/auth/oidc/callback`.

Neither OIDC nor LDAP ever takes over an account that has its own password. Both
link by verified email address.

---

## Settings that live in the database, not the file

These are changed at runtime from **Settings**, are stored in the
`einstellungen` table, and override what the file says; they were set later and
on purpose:

`registration_open` · `allowed_domains` · `max_attachment_mb` ·
`session_hours` · `trash_days` · `search_dictionary` · `echtzeit` ·
`seitenbreite` · `design_grundton` (`weiss` | `grau` | `dunkel`) · `design_akzent` (a colour)

The database URL, the port and the JWT secret deliberately do **not** live here:
they are needed before the database is open.

---

## `.env`: what Docker Compose reads

Compose reads `.env` for the values it needs before the backend starts.

| Variable | Purpose |
|---|---|
| `COMPOSE_FILE` | Which compose files make up the stack. Default brings PostgreSQL along |
| `PORT` | Host port for the interface (3000) |
| `PORT_TLS` | Host port for HTTPS (3443) |
| `POSTGRES_PASSWORD` | Used by both the database and the backend's `DATABASE_URL` |
| `DATABASE_URL` | Set this instead when you run your own database |
| `JWT_SECRET` | Overrides `jwt_secret` |
| `NEXORA_LICENSE` | Overrides `license` |
| `NEXORA_ATTACHMENT_DIR` | **What gets mounted** onto the attachment path, a named volume by default, or a host directory / share |
| `NEXORA_ATTACHMENT_PATH` | The path **inside** the container. Moving attachments changes the *Ort*, not this |
| `NEXORA_TLS_NAME` | Name in the self-signed certificate. Without it the container's hostname is used, which produces a second browser warning |
| `NEXORA_TLS_IP` | An IP for the certificate's SAN |
| `NEXORA_HTTPS_ONLY` | `1`: port 80 serves nothing and redirects every request to HTTPS (308). On by default in the single container, off in the stack |
| `NEXORA_HTTPS_PORT` | The host port 443 is published under, for that redirect. `3443` in the single container, `443` otherwise |
| `NEXORA_SERVICE_SCHEME` | How the interface addresses the service behind it, `https` by default. Only needed when running the service without a certificate, then `http` |
| `NEXORA_SERVICE_PORT` | The port it listens on, `8443` by default (`8080` unencrypted) |
| `NEXORA_SERVICE_HOST` | The service's host name, `backend` by default. On Kubernetes the full name, e.g. `backend.nexora.svc.cluster.local`: nginx knows no search domains |
| `NEXORA_RESOLVER` | The DNS server nginx asks for that name. Default: the first `nameserver` in the container's `/etc/resolv.conf` |
| `NEXORA_S3_*` | Wire up an existing object store without the MinIO side file |

A directory given as `NEXORA_ATTACHMENT_DIR` has to belong to **uid/gid 10001**, the
account the service runs under in the container. Changing the setting does not
move files that are already there, carry them over first, then restart.

---

## Startup warnings

Named at every boot, none of them fatal:

```
ACHTUNG: jwt_secret steht auf der Vorgabe, jede Sitzung ist fälschbar
ACHTUNG: database_url benutzt das Vorgabepasswort
ACHTUNG: oidc_enabled ohne public_url, die Rücksprungadresse lässt sich nicht bilden
ACHTUNG: s3_enabled ohne s3_endpoint, Anhänge landen weiter auf der Platte
ACHTUNG: s3_fallback=ja, bei einer Störung des Objektspeichers landen neue Anhänge doch auf der Platte
ACHTUNG: S3 ohne TLS, Zugangsschlüssel und Dateien gehen unverschlüsselt über das Netz
ACHTUNG: ldap_enabled ohne ldap_server, die Anmeldung fällt auf Passwörter zurück
ACHTUNG: LDAP ohne TLS, Zugangsdaten gehen im Klartext über das Netz
ACHTUNG: ldap_tls_verify=nein, das Serverzertifikat wird nicht geprüft
```

A home-lab install on default settings should still run. It should just be
impossible to miss that it did.
