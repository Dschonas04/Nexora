# Nexora

A minimal, self-hosted knowledge base: think Notion or Outline, but small and yours.

[![Release](https://img.shields.io/github/v/release/Dschonas04/Nexora?style=flat-square)](https://github.com/Dschonas04/Nexora/releases)
[![Docker Hub](https://img.shields.io/docker/pulls/dschohnas/nexora-backend?style=flat-square&logo=docker&logoColor=white&label=Docker%20Hub%20pulls)](https://hub.docker.com/r/dschohnas/nexora-backend)
[![GitHub Container Registry](https://img.shields.io/badge/ghcr.io-dschonas04%2Fnexora--*-2496ED?style=flat-square&logo=github)](https://github.com/Dschonas04?tab=packages&repo_name=Nexora)
[![License](https://img.shields.io/badge/license-AGPL--3.0%20%2B%20Enterprise-blue?style=flat-square)](LICENSING.md)
[![Platforms](https://img.shields.io/badge/platforms-amd64%20%7C%20arm64-555?style=flat-square)](#where-the-images-are)

**[Project page](https://dschonas04.github.io/Nexora/)** ·
**[Try the live demo](https://nexora.jonasgroll.de)**: sign in as
`gast@nexora.demo` with the password `GastNexora2026`. It is a real instance
with example content and resets itself every night, so nothing you do there
sticks or breaks anything.

![Nexora in half a minute: opening a space, following a wiki link, searching, the backlinks of a page and the graph of the whole instance](docs/images/rundgang.gif)

*Half a minute: open a space, follow a `[[link]]`, search, see which pages link
here, and the graph over everything.*

| A page | Backlinks and the local graph | The whole instance |
| --- | --- | --- |
| [![A page in the editor](docs/images/seite.png)](https://nexora.jonasgroll.de) | [![Search results, backlinks and the local graph of a page](docs/images/suche.png)](https://nexora.jonasgroll.de) | [![The knowledge graph](docs/images/graph.png)](https://nexora.jonasgroll.de) |
| Nested pages, tags, tables, Markdown shortcuts. | Every page says who points at it, with the neighbourhood drawn underneath. | Every page and every link, coloured by space. |

| Diagrams |
| --- |
| [![A Mermaid flowchart drawn under its code block](docs/images/diagramm.png)](https://nexora.jonasgroll.de) |
| A code block in Mermaid is drawn right under itself. |


## Why Nexora exists

I wanted a knowledge base that fits the way I work: pages that link to each other,
a graph that shows how everything connects, a search that actually finds things,
all on my own server. The tools I tried were either too big or did not fit, so on
25 December 2025 I started writing my own in Go and React. A year later my whole
homelab documentation lives in it.

## Features

- Block editor with nested pages, slash menu, Markdown shortcuts and autosave
- `[[Wiki links]]` and `@` mentions, backlinks on every page, a graph of the whole instance
- Full text search in PostgreSQL with ranking and snippets, filtered by space, tag and age
- Version history with a line and word diff, comments, templates, table of contents
- Mermaid diagrams drawn right under their code block
- Attachments on disk or in any S3 bucket, with a viewer for images, PDF, Word, Excel, slides, audio and video
- Import from Obsidian, Notion, Confluence or a folder of Markdown files; export as Markdown, PDF or Word
- Spaces, tags, favourites, a trash that empties itself, an inbox for comments and mentions
- Learning mode: flashcards made from headings, terms and tables of a page (or by a local language model), practised with a Leitner box
- Accounts and roles, sessions you can see and end, API keys and signed webhooks
- Installable as a PWA, pages opened before stay readable offline

The full list is in [docs/features.md](docs/features.md).

**Open core:** the core is free software under the [AGPL 3.0](LICENSE), version
history, attachments, comments and conflict detection included. Eight extras
for larger teams need a [license key](LICENSING.md#plans) (Pro and Business,
on request): sharing and public links, real-time editing, PDF and Word export,
search inside attachments, groups, audit trail, SSO and LDAP.

## Quick start

Everything in one container, database included:

```bash
docker run -d --name nexora -p 3443:443 -p 3000:80 -v nexora_data:/data --restart unless-stopped \
  ghcr.io/dschonas04/nexora-single:latest
```

Open **https://localhost:3443**. The certificate is self-signed, so the browser
warns once. The first account that registers becomes the administrator.

For a team, use the stack with separate containers. The install script writes
random passwords and starts everything from the published images; running it
again is also how you update:

```bash
git clone https://github.com/Dschonas04/Nexora.git && cd Nexora
./docker/install.sh
```

Kubernetes: `./kubernetes/install.sh wiki.example.org`. Images for amd64 and
arm64 are on [GHCR](https://github.com/Dschonas04?tab=packages&repo_name=Nexora)
and [Docker Hub](https://hub.docker.com/u/dschohnas). Everything else, from
Portainer and Unraid to building from source, is in
[docs/installation.md](docs/installation.md).

## Stack

| Layer    | Tech                                                     |
| -------- | -------------------------------------------------------- |
| Backend  | Go 1.27+, chi router, pgx, JWT (httpOnly cookie), bcrypt  |
| Frontend | React 18, Vite, TypeScript, BlockNote editor             |
| Database | PostgreSQL 18                                            |
| Delivery | Docker Compose (nginx serves the SPA and proxies `/api`) |

On one 12-core host it handles about 4,600 operations per second without errors
up to 3,200 concurrent requests, see [docs/capacity.md](docs/capacity.md).

## Documentation

| | |
|---|---|
| [Features](docs/features.md) | everything Nexora does |
| [Installation](docs/installation.md) | install scripts, images, source build, attachment storage |
| [Operations](docs/operations.md) | upgrades, backups, repairs |
| [Configuration](docs/configuration.md) | every setting and its default |
| [API](docs/api.md) | every endpoint |
| [Data model](docs/data-model.md) | every table and column |
| [Architecture](docs/architecture.md) | arc42 with C4 diagrams |
| [Project structure](docs/project-structure.md) and [development](docs/development.md) | working on the code |
| [Capacity](docs/capacity.md) | load test figures |
| [Comparison](docs/comparison.md) | Nexora next to Notion, Outline, Docmost, Wiki.js, AppFlowy |

Desktop and mobile wrappers are in [`packaging/`](packaging/README.md), changes in
[CHANGELOG.md](CHANGELOG.md), third-party components in [THIRD-PARTY.md](THIRD-PARTY.md).

## License

Open core, explained in [LICENSING.md](LICENSING.md): the core under the
[GNU AGPL 3.0](LICENSE), the paid extras under the
[Nexora Enterprise License](LICENSE-ENTERPRISE) (files marked
`LicenseRef-Nexora-Enterprise` and `backend/premium/`). Keys:
[info@jonasgroll.de](mailto:info@jonasgroll.de), checked offline, the
installation never calls home.

Copyright 2026 Jonas Groll.
