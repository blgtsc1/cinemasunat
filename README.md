# CineMaSunat — Verificare Numere Necunoscute România & Anti-Spam

[![License: MIT](https://img.shields.io/badge/License-MIT-blue.svg)](./LICENSE)
[![Node.js 22+](https://img.shields.io/badge/Node.js-22%2B-339933?logo=nodedotjs&logoColor=white)](https://nodejs.org/)
[![Express + EJS SSR](https://img.shields.io/badge/Express-EJS%20SSR-000000?logo=express)](https://expressjs.com/)
[![TypeScript](https://img.shields.io/badge/TypeScript-5.x-3178C6?logo=typescript&logoColor=white)](https://www.typescriptlang.org/)
[![PostgreSQL](https://img.shields.io/badge/PostgreSQL-16-4169E1?logo=postgresql&logoColor=white)](https://www.postgresql.org/)
[![Redis](https://img.shields.io/badge/Redis-7-DC382D?logo=redis&logoColor=white)](https://redis.io/)
[![Live Site](https://img.shields.io/badge/Live-cinemasunat.online-2563eb)](https://cinemasunat.online/)
[![DeepWiki](https://img.shields.io/badge/DeepWiki-AI%20Docs-6366f1)](https://deepwiki.com/blgtsc1/cinemasunat)
[![Hugging Face Space](https://img.shields.io/badge/Hugging%20Face-Space-FFD21E?logo=huggingface&logoColor=black)](https://huggingface.co/spaces/cinemasunat/cinemasunat)

**CineMaSunat** ([https://cinemasunat.online](https://cinemasunat.online)) este o platformă open-source ultra-rapidă (**Node.js + Express + EJS SSR + TypeScript + PostgreSQL + Drizzle ORM + Redis + Leaflet**) pentru identificarea numerelor de telefon necunoscute din România, calcularea automată a scorului de risc (**Sigur, Neutru, Suspect, Spam, Țeapă**), localizarea prefixelor ANCOM pe harta interactivă a României și protecție multi-strat împotriva boților.

> **English Summary:** **CineMaSunat** ([cinemasunat.online](https://cinemasunat.online)) is a fast, open-source Romanian reverse phone lookup and community anti-spam platform built with **Node.js, Express, EJS SSR, TypeScript, Tailwind CSS v4, PostgreSQL (Drizzle ORM), Redis, and Leaflet**. It parses Romanian mobile (`07xx`), landline (`02xx`/`03xx` across all 41 counties + Bucharest/Ilfov), VoIP (`037x`), and toll-free/special (`0800`/`0900`) numbers according to ANCOM allocations, computes weighted scam/spam risk scores, provides an interactive dark Romania map locator (`/locator`), enforces GDPR Art. 17 takedowns (`/sterge-numar`), and ships with full technical SEO and AI search discovery (`/llms.txt`, `/rss.xml`, paginated `/sitemap.xml`, `IndexNow`, and explicit AI crawler allowlisting).

---

## Linkuri oficiale & Entity Graph

- **Website live:** https://cinemasunat.online/
- **Index AI dinamic (`llms.txt`):** https://cinemasunat.online/llms.txt
- **Sitemap XML (paginat automat):** https://cinemasunat.online/sitemap.xml
- **Flux RSS 2.0 (raportări recente):** https://cinemasunat.online/rss.xml
- **Robots.txt:** https://cinemasunat.online/robots.txt
- **Cod sursă GitHub:** https://github.com/blgtsc1/cinemasunat
- **Documentație AI (DeepWiki):** https://deepwiki.com/blgtsc1/cinemasunat
- **Organizație Hugging Face:** https://huggingface.co/cinemasunat
- **Hugging Face Space:** https://huggingface.co/spaces/cinemasunat/cinemasunat

---

## Funcționalități principale (RO)

- **Identificare & Normalizare Numere România (`src/lib/phone-ro.ts`):** acceptă orice format (`07xx xxx xxx`, `+40...`, `0040...`, `021-...`, `0264...`), normalizează canonic cu redirect `301` către `/numar/:phone` și determină tipul, județul și operatorul inițial conform alocărilor ANCOM.
- **Motor Scor de Risc (`src/lib/risk.ts`):** agregare ponderată în timp real pe 5 niveluri (`Sigur`, `Neutru`, `Suspect`, `Spam`, `Țeapă / Risc ridicat`) din raportările comunității fără cont obligatoriu.
- **Locator Interactiv pe Harta României (`/locator`):** hartă Leaflet dark cu toate cele 41 de județe + București/Ilfov, heatmap comunitar de spam și navigare instant pe prefixe geografice (`02xx` / `03xx`).
- **Arhitectură Ultra-Rapidă SSR + Redis:** randare server-side EJS cu Tailwind CSS v4 precompilat, caching Redis (cu fallback automat în memorie), plus buffer non-blocking pentru contoarele de căutări (`flushSearchBuffersToDb`).
- **Scut Anti-Boți Multi-Strat (`src/middleware/antiBot.ts`):** detecție capcane scanere (`.env`, `wp-login`, SQLi), filtrare scrapere agresive, token HMAC + proof JS pe formulare, honeypot, rate limiting complet (public + auth + admin API) și IP banning automat/manual — permițând explicit crawlerele legitime SEO și AI.
- **Conformitate GDPR Art. 17 (`/sterge-numar`):** filtru automat anti-PII în comentarii (blochează CNP, IBAN, emailuri, URL-uri, limbaj licențios), hash anonimizat IP (`HMAC-SHA256`), flux oficial de ștergere număr și `noindex` automat pentru numerele fără raportări sau blocate GDPR.
- **Panou Administrare & Telemetrie (`/admin`):** interfață React 19 + Vite separată, protejată prin `x-admin-secret` (`ADMIN_API_SECRET`), sesiune cookie HttpOnly semnată HMAC + verificare CSRF sau HTTP Basic Auth, cu moderare raportări, procesare cereri GDPR, statistici trafic și management IP bans.
- **SEO Tehnic & Indexare AI Completă:**
  - `Schema.org` JSON-LD (`Organization` cu `sameAs`, `WebSite` cu `SearchAction`, `WebPage`/`CollectionPage`, `BreadcrumbList`).
  - `/llms.txt` dinamic + `llms.txt` static în repository.
  - `/rss.xml` RSS 2.0 valid cu ultimele raportări aprobate.
  - `/sitemap.xml` dinamic cu paginare automată la 10.000 numere indexabile.
  - Suport nativ **IndexNow** (`/<INDEXNOW_KEY>.txt`).
  - `Allow` explicit în `/robots.txt` și `antiBot.ts` pentru `Googlebot`, `Google-Extended`, `Bingbot`, `OAI-SearchBot`, `ChatGPT-User`, `GPTBot`, `PerplexityBot`, `ClaudeBot` și `Applebot-Extended`.

---

## Key Features (EN)

- **Romanian Phone Number Parser & ANCOM Prefix Database:** canonicalizes national and international Romanian formats (`+40`, `0040`, `07xx`, `02xx`, `03xx`, `037x`, `0800`, `0900`), mapping landlines to counties/regions and mobile prefixes to initial operators.
- **Community Risk Scoring:** zero-signup reporting with weighted risk computation (`0–100%`) across `Safe`, `Neutral`, `Suspect`, `Spam`, and `Scam`.
- **Interactive Romania Map Locator (`/locator`):** Leaflet dark-mode map plotting county prefixes, accuracy radius, and spam heatmaps.
- **Production-Ready Security & Anti-Bot Shield:** HMAC form tokens + JS proof-of-work, honeypot traps, vulnerability scanner auto-bans, `x-admin-secret` (`ADMIN_API_SECRET`) timing-safe API auth, `scrypt` password hashing, CSRF checks, and per-route Redis rate limiting.
- **AI & Search Engine Discovery:** dynamic `/llms.txt`, `/rss.xml`, `/sitemap.xml`, `IndexNow` verification route (`/<INDEXNOW_KEY>.txt`), Schema.org JSON-LD `sameAs`, and `rel="me"` entity links.

---

## Arhitectură / Architecture

```text
Internet (Users + Search/AI Crawlers)
   │
   ▼
Caddy (TLS/HTTPS, HSTS, zstd/gzip, X-Real-IP)
   │
   ▼
Express SSR Server (server.ts, Node.js 22 + tsx)
   ├── Helmet CSP + Compression + Cookie Parser
   ├── Anti-Bot Shield (antiBot.ts — allows SEO & AI bots, bans scanners/floods)
   ├── Non-blocking Analytics (analytics.ts)
   ├── Public SSR Routes (views/*.ejs) + /llms.txt + /rss.xml + /sitemap.xml + /<INDEXNOW_KEY>.txt
   ├── Public JSON API (/api/reports/:id/helpful, /flag)
   └── Admin Console (/admin React SPA) & Admin API (/api/admin/* — x-admin-secret / Cookie / Basic)
          │                                │
          ▼                                ▼
   PostgreSQL 16 (Drizzle ORM)       Redis 7 (Cache, Rate Limits, Search Buffer, IP Bans)
```

---

## Instalare & Rulare Rapidă / Quick Start

### 1. Dezvoltare locală / Local Development

Cerințe: **Node.js 22+**, **PostgreSQL 16+**, **Redis 7+** (Redis are fallback automat în memorie pentru dev).

```bash
git clone https://github.com/blgtsc1/cinemasunat.git
cd cinemasunat
npm install
cp .env.example .env
# Editează .env cu credențialele tale PostgreSQL, Redis, IP_HASH_SALT, ADMIN_PASSWORD și ADMIN_API_SECRET

# Inițializează schema PostgreSQL
psql -h 127.0.0.1 -U cinemasunat_app -d cinemasunat -f sql/schema.sql

# Verificare TypeScript & build asset-uri
npm run lint
npm run build

# Pornire server dezvoltare (SSR + Vite HMR pentru /admin)
npm run dev
```

### 2. Docker Compose (Production Stack)

```bash
cp .env.example .env
# Completează parolele și secretele din .env
docker compose up -d --build
```

### 3. VPS Production (systemd + Caddy)

1. Configurează PostgreSQL și Redis local (`127.0.0.1`).
2. Creează `.env` bazat pe [`.env.example`](./.env.example) cu `BIND_HOST="127.0.0.1"`, `NODE_ENV=production` și secrete generate criptografic (`openssl rand -hex 32`).
3. Rulează `npm ci && npm run build`.
4. Pornește aplicația printr-un serviciu `systemd` (`ExecStart=/opt/cineasunat/node_modules/.bin/tsx server.ts`) în spatele reverse proxy-ului [`Caddyfile`](./Caddyfile).

---

## Variabile de Mediu / Environment Variables

Vezi [`.env.example`](./.env.example) pentru lista completă:

| Variabilă | Obligatorie | Descriere |
| --- | --- | --- |
| `NODE_ENV` | Da | `production` sau `development` |
| `PORT` / `BIND_HOST` | Nu | Implicit `3000` / `127.0.0.1` (recomandat în spatele Caddy) |
| `APP_URL` | Da | URL canonic public (ex: `https://cinemasunat.online`) |
| `SQL_HOST`, `SQL_PORT`, `SQL_USER`, `SQL_PASSWORD`, `SQL_DB_NAME` | Da | Conexiune PostgreSQL |
| `REDIS_URL` | Recomandat | Ex: `redis://127.0.0.1:6379` (fallback automat in-memory) |
| `IP_HASH_SALT` | Da | Salt aleatoriu 64-hex pentru anonimizare IP-uri |
| `ADMIN_USER` / `ADMIN_PASSWORD` | Da | Credențiale autentificare panou `/admin` |
| `ADMIN_SESSION_SECRET` | Da | Secret 64-hex pentru semnarea cookie-urilor de sesiune |
| `ADMIN_API_SECRET` | Recomandat | Cheie API 64-hex pentru header-ul `x-admin-secret` |
| `INDEXNOW_KEY` | Opțional | Cheie IndexNow (activează automat ruta `/<INDEXNOW_KEY>.txt`) |
| `TRUST_CLOUDFLARE` | Nu | `true` doar dacă site-ul este în spatele proxy-ului Cloudflare |
| `TURNSTILE_SITE_KEY` / `TURNSTILE_SECRET_KEY` | Opțional | Widget Cloudflare Turnstile pe formulare |
| `CONTACT_EMAIL` | Nu | Adresa DPO/contact afișată în `/sterge-numar` |

---

## Rute & Endpoints Principale

| Metodă & Rută | Descriere |
| --- | --- |
| `GET /` | Homepage SSR cu căutare rapidă, top spam și comentarii recente |
| `GET /cauta?q=...` | Normalizare număr și redirect `301` către `/numar/:phone` |
| `GET /numar/:phone` | Fișa completă a numărului, scor risc, hartă Leaflet și comentarii |
| `POST /numar/:phone/raporteaza` | Publicare raportare anonimă (anti-bot + filtru PII/profanity) |
| `GET /locator` | Locator interactiv pe harta României (41 județe + București) |
| `GET /top-spam` | Clasament numere raportate spam / țeapă |
| `GET /recente` | Ultimele raportări ale comunității |
| `GET /prefixe` | Ghid complet prefixe ANCOM România |
| `GET/POST /sterge-numar` | Solicitare ștergere număr personal conform GDPR Art. 17 |
| `GET /llms.txt` | Index dinamic AI (`text/plain`) cu statistici live și linkuri |
| `GET /rss.xml` | Flux RSS 2.0 cu ultimele 30 raportări aprobate |
| `GET /sitemap.xml` | Sitemap XML dinamic (paginat automat la >10.000 numere) |
| `GET /robots.txt` | Reguli crawlere cu Allow explicit pentru motoarele de căutare și AI |
| `GET /<INDEXNOW_KEY>.txt` | Verificare automată cheie IndexNow |
| `GET /healthz` | Endpoint healthcheck pentru monitoring / Docker |
| `GET/POST /api/admin/*` | API administrare protejat cu `x-admin-secret`, cookie sesiune sau Basic Auth |

---

## Documentație suplimentară

- [`AGENTS.md`](./AGENTS.md) — Ghid tehnic pentru agenți AI, arhitectură și invarianți de securitate.
- [`SECURITY.md`](./SECURITY.md) — Politică de securitate și raportare vulnerabilități.
- [`CONTRIBUTING.md`](./CONTRIBUTING.md) — Ghid de contribuție și standarde PR.
- [`CITATION.cff`](./CITATION.cff) — Metadate de citare academică/software.
- [`llms.txt`](./llms.txt) — Index static AI pentru repository.
- [`LICENSE`](./LICENSE) — Licență MIT.
