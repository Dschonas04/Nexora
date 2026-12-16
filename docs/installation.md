# Installation

All ways to run Nexora: the install scripts, the single container, the published images, building from source and where attachments are stored. Upgrades, backups and repairs are in [operations](operations.md), every setting in [configuration](configuration.md).

## Quick Start

Two install folders, each with a script that writes random passwords and
starts everything from the published images:

| Folder | For | |
|---|---|---|
| [`docker/`](docker/README.md) | one machine with Docker | `./docker/install.sh` |
| [`kubernetes/`](kubernetes/README.md) | a cluster (k3s, k8s, …) | `./kubernetes/install.sh wiki.example.org` |

```bash
git clone https://github.com/Dschonas04/Nexora.git && cd Nexora
./docker/install.sh            # or: ./docker/install.sh single
```

Then open `https://localhost:3443` (or `http://localhost:3000`). The first
account that registers becomes the administrator. Running the script again
pulls the newest images and restarts, which is also how an update is done.

### Single container

Everything in one image, database included, for a first try or a small team on
a small machine:

```bash
docker run -d --name nexora -p 3443:443 -p 3000:80 -v nexora_data:/data --restart unless-stopped \
  ghcr.io/dschonas04/nexora-single:latest
```

Then open **https://localhost:3443**. The single container speaks HTTPS only:
port 80 just redirects there, so passwords and the session cookie never cross
the network unencrypted. The certificate is self-signed, so the browser warns
once. Publishing 443 under another port? Set `NEXORA_HTTPS_PORT` to it, or the
redirect points to the wrong place. `NEXORA_HTTPS_ONLY=0` switches plain HTTP
back on.

or with [`docker/docker-compose.single.yml`](docker/docker-compose.single.yml)
(`./docker/install.sh single`). One volume
holds the database, the attachments, the session secret and database password
it generates on the first start, and the self-signed certificate for port 443.

It runs the **Free** scope only and reads no licence key. It is not
built for load: PostgreSQL, the service and nginx share one container, and
there is no splitting them later without a backup and a restore (both are in
the settings, under System). For Pro or Business, or more than a handful of
people writing at once, take the stack with separate containers.

### Where the images are

Every release is published to **two registries**, with identical tags and
identical content. Pull from whichever you prefer, nothing else differs.

| Registry | Images | Page |
|---|---|---|
| **GitHub Container Registry** (default) | `ghcr.io/dschonas04/nexora-backend`<br>`ghcr.io/dschonas04/nexora-frontend`<br>`ghcr.io/dschonas04/nexora-single` | [packages](https://github.com/Dschonas04?tab=packages&repo_name=Nexora) |
| **Docker Hub** | `dschohnas/nexora-backend`<br>`dschohnas/nexora-frontend`<br>`dschohnas/nexora-single` | [hub.docker.com/u/dschohnas](https://hub.docker.com/u/dschohnas) |

| | |
|---|---|
| **Architectures** | `linux/amd64` (x86-64 PCs and servers) and `linux/arm64` (Raspberry Pi 4/5 on a 64-bit system, Apple Silicon, ARM servers). Docker picks the right one by itself |
| **Tags** | `latest` for the newest release · `3.7` stays on a minor line · `3.7.2` is pinned exactly · `edge` is the current state of `main`, for trying, not for running |
| **Built by** | [`.github/workflows/release.yml`](.github/workflows/release.yml) on GitHub's runners, on every tag `v*` |
| **Pull without an account** | yes, on both |

Two settings in the `.env` choose what is pulled:

```bash
NEXORA_VERSION=3.7.2            # which version (default: latest)
NEXORA_REGISTRY=dschohnas       # Docker Hub instead of the default ghcr.io/dschonas04
```

The two images belong together: `nexora-backend` is the Go service (and, as
`nexora pki`, issues the internal certificates once at start-up),
`nexora-frontend` the web interface. Neither is meant to run alone. `nexora-single` is the
exception: all of Nexora Free in one image, see
[Single container](#single-container).

The former `nexora-pki` image is deprecated since 3.2.0 and gets no more
updates (last tag 3.1.2). Its job is done by `nexora-backend` with the command
`pki`: it runs once, ends with exit code 0 and stays stopped.

Templates for the home-server platforms are in
[`templates/`](templates/README.md): CasaOS, Umbrel, and Unraid, either as two
container templates against your own PostgreSQL or as a stack with the Compose
Manager.

One file, nothing else, for Portainer, Coolify, Dokploy or a bare machine.
[`docker/docker-compose.stack.yml`](docker/docker-compose.stack.yml) carries
Nexora and its database together, needs no `.env`, and is meant to be pasted
into a panel:

```bash
curl -O https://raw.githubusercontent.com/Dschonas04/Nexora/main/docker/docker-compose.stack.yml
# change POSTGRES_PASSWORD and JWT_SECRET in it, then
docker compose -f docker-compose.stack.yml up -d
```

Building from source instead, for development or to run a patched version.
Everything for Docker lives in [`docker/`](docker/README.md), and so do the
`.env` and `config.conf` that go with it:

```bash
cd docker
cp .env.example .env
cp ../config.example.conf config.conf
# in .env: COMPOSE_FILE=docker-compose.yml:docker-compose.db.yml
docker compose up -d --build
```

`config.conf` is deliberately not tracked: it holds credentials and is edited
from the maintenance page, so a tracked copy would be overwritten on every
deployment.

With `COMPOSE_FILE=docker-compose.yml:docker-compose.db.yml` the source build
brings its own PostgreSQL (the `.env.example` itself starts with the image
stack, which install.sh uses). The database and the object
store are deliberately kept out of the main file, because most installations already
run one, and tying Nexora to its own copy would mean operating them twice:

```bash
# Nexora only, against a database you already run (set DATABASE_URL)
COMPOSE_FILE=docker-compose.yml

# with the bundled PostgreSQL (default)
COMPOSE_FILE=docker-compose.yml:docker-compose.db.yml

# plus a bundled MinIO for attachments
COMPOSE_FILE=docker-compose.yml:docker-compose.db.yml:docker-compose.minio.yml

# plus Redis as a cache in front of the database
COMPOSE_FILE=docker-compose.yml:docker-compose.db.yml:docker-compose.redis.yml
```

An existing MinIO or S3 is wired up through the `NEXORA_S3_*` settings instead
of the third file. An object store that has been configured and does not answer
at startup stops the boot; `s3_fallback = ja` allows the disk as a stopgap.

### Where the attachments lie

The bytes of an attachment are the one part of Nexora that does not live in the
database. By default they lie in a volume Docker manages, `nexora_files`. Two
settings move them:

```bash
# a directory of the host, a disk of its own, a mount of the file server
NEXORA_ATTACHMENT_DIR=/srv/nexora/anhaenge     # .env: what gets mounted
attachment_directory = /data/attachments     # config.conf: the path inside

# or not on any disk at all: into a bucket
s3_enabled = ja
```

The directory has to belong to uid/gid `10001`, the account the service runs
under in the container. Changing the setting does not move the files that are
already there, so carry them over first, then restart.

The same instance also answers over TLS on **https://localhost:3443** with a
certificate the container issues on first start (825 days, stored in a volume so
a rebuild does not change it). Browsers will warn about the issuer, because
nobody issues a trusted certificate for an address in a private network. Drop a real
certificate into the `nexora_tls` volume as `zertifikat.pem` / `schluessel.pem`
and nothing is generated. The session cookie is marked `Secure` whenever the
request arrived over TLS.

Open **http://localhost:3000** (or whichever `PORT` you set) and create the first
account, which becomes the workspace admin.
