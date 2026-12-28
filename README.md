# LeadMap

A map of local businesses that have no website, for a freelance web developer looking for clients. Enter a city or
move the map, get a list with contacts and an explanation of why each business looks like it has no site, then keep
track of the ones you contact.

The interface is in Russian and English. Author: **Igor Cibotaru**.

![Map, list and business card](docs/screenshots/map.jpg)

| Clients board | Website draft | Phone, dark theme |
|---|---|---|
| ![Clients board](docs/screenshots/clients.jpg) | ![Website draft preview](docs/screenshots/site-draft.jpg) | <img src="docs/screenshots/mobile.jpg" width="200" alt="List on a phone"> |

Every business, phone number and client in the screenshots and in the demo is invented.

## Кратко по-русски

LeadMap показывает на карте бизнесы без найденного сайта, чтобы фрилансер мог предложить им сайт. Есть личный режим
(на своём компьютере, с паролем и настоящими открытыми данными) и демо на выдуманных бизнесах. Как запустить:
раздел [Run it](#run-it), команды те же. Инструкция для пользователя: [docs/guide.md](docs/guide.md). Как выложить демо: [docs/deploy.md](docs/deploy.md). Ключ Gemini
(необязательно): [docs/gemini.md](docs/gemini.md).

## Purpose, and why there is a demo

LeadMap helps someone who wants to earn money by building websites find local businesses that may need one. It has two
builds:

- **Private** (your own computer, password, real open data, your client list). This is the one used for real work,
  and it needs no deployment at all.
- **Demo** (every business invented, no password, no keys). Deploying it is only for a portfolio: a link that opens
  on a phone without installing anything.

The private build is not meant for the internet: it holds other people's contacts, a password and possibly a paid API
key, and it is designed for a single user with the database in one file.

A step-by-step user guide in Russian: [docs/guide.md](docs/guide.md).

## What it does

- Finds businesses in a city, district, address or visible map area (Overture Maps, cross-checked with OpenStreetMap).
- Gives each a website status with the evidence behind it, and a score. You can check a site or correct the status.
- Keeps clients: stages, notes, next step, a "Today" screen, "do not contact", CSV export, backup and restore.
- Writes offer texts and a one-page website draft from templates, or with Gemini if you add your own key.
- Sends nothing by itself. It opens your mail or messenger and reminds you about consent first.

## How it works

```mermaid
flowchart LR
  B[Browser<br>list, MapLibre map, CRM]
  B -- private mode --> S[Next.js server<br>on your computer]
  S --> N[Nominatim<br>place search]
  S --> O[Overture Maps<br>via DuckDB]
  S --> P[OpenStreetMap<br>via Overpass]
  S --> W[Business websites<br>availability check]
  S --> G[Gemini<br>optional]
  S --> DB[(SQLite file in data/)]
  B -- demo --> D[Demo routes<br>invented data only]
  B --> L[(localStorage<br>demo changes)]
  B --> T[OpenFreeMap tiles]
```

One Next.js project, two builds. The demo build contains only the files named `*.demo.ts(x)` plus shared client code;
`npm run build:demo` then scans the output and fails if it finds SQLite, DuckDB, the Gemini SDK, API keys or the
addresses of live data sources. On Vercel the app can only be the demo.

## Run it

You need [Node.js](https://nodejs.org/) 24 or newer and [Git](https://git-scm.com/). Developed and tested on macOS;
Windows and Linux have not been tried. In a terminal, inside the project folder:

```sh
npm install              # downloads the libraries, a few minutes the first time
npm run build
npm start                # open http://127.0.0.1:3000 and choose a password
```

Stop with `Ctrl+C`. Your data is stored in `data/` next to the code. Forgot the password? Stop the app and run
`npm run reset-password`: clients and settings stay. To try the demo instead:

```sh
npm run build:demo
npm run demo             # http://127.0.0.1:3000
```

Settings are optional: copy `.env.example` to `.env.local` and edit it.

## Tests

```sh
npm run check            # types, lint, unit tests
npm run e2e              # builds both versions and runs browser tests
```

Browser tests use an installed Google Chrome and ports 3101-3105. They do not go to the internet: map tiles are
replaced, external services point to a closed port or are faked, and Gemini is never called.

## Data sources and licences

| Source | Used for | Licence and attribution |
|---|---|---|
| [Overture Maps](https://docs.overturemaps.org/attribution/) Places | businesses | CDLA Permissive 2.0, Apache 2.0, CC0 |
| [OpenStreetMap](https://www.openstreetmap.org/copyright) | cross-check, place search | ODbL, © OpenStreetMap contributors |
| [OpenFreeMap](https://openfreemap.org/), [OpenMapTiles](https://openmaptiles.org/) | map tiles | OpenMapTiles schema, OSM data |

Public services have usage rules ([Nominatim](https://operations.osmfoundation.org/policies/nominatim/) allows at most
one request per second and no autocomplete). The app follows them; if you change it, keep it that way.

The code is MIT (see `LICENSE`). Main libraries: Next.js, React, zod, TanStack Virtual, qrcode-generator, DuckDB (MIT),
MapLibre GL (BSD-3-Clause), Google Gen AI SDK (Apache-2.0).

## Limitations

- "No website found" is not proof that there is none. Open data is incomplete and partly out of date, and it contains
  duplicates.
- Overpass is often busy; the OpenStreetMap cross-check is then partial, and it is skipped for areas over 700 km².
- A whole city takes about a minute the first time.
- Legal hints about consent and data protection are not legal advice. Only the Russian rule was checked against the
  text of the law.
- The Gemini integration was tested only against a fake server, never with a real key.
- One user, one computer. No sync.
- Google Places data is not used; there is only a link to check a business in Google Maps by hand.
- Demo business names are Russian or Romanian in both interface languages: they are data, not interface.
