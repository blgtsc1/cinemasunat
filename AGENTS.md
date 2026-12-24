# AGENTS.md — Ghid Tehnic pentru Agenți AI & Dezvoltatori

Acest document oferă context operațional și invarianții de securitate pentru agenții AI și contribuitorii care lucrează la repository-ul **CineMaSunat** (`https://cinemasunat.online`).

## 1. Stack & Structură

- **Runtime:** Node.js 22+ (ESM, executat cu `tsx server.ts`), Express 4, TypeScript 5.
- **Frontend public (SSR):** EJS (`views/*.ejs`) + Tailwind CSS v4 (`src/styles/app.css` -> `public/css/app.css`) + progressive enhancement JS (`public/js/app.js`) + Leaflet local (`public/vendor/leaflet/`).
- **Panou Admin (`/admin`):** React 19 + Vite (`src/App.tsx`, `index.html`, build în `dist/`).
- **Date & Cache:** PostgreSQL 16 via Drizzle ORM (`src/db/schema.ts`, `src/db/queries.ts`, `sql/schema.sql`) + Redis 7 (`src/lib/redis.ts`, cu fallback automat in-memory).
- **Reverse Proxy:** Caddy (`Caddyfile`), compresie `zstd`/`gzip`, TLS automat și header `X-Real-IP`.

### Hartă fișiere cheie

- `server.ts`: Bootstrap Express, Helmet CSP, proxy trust, mount rute publice/API/admin, flush periodic `searches:buffer`, cleanup telemetrie.
- `src/routes/public.ts`: Toate rutele SSR (`/`, `/cauta`, `/numar/:phone`, `/locator`, `/top-spam`, `/recente`, `/prefixe`, `/sterge-numar`) + rutele SEO/AI (`/robots.txt`, `/llms.txt`, `/rss.xml`, `/sitemap*.xml`, `/<INDEXNOW_KEY>.txt`).
- `src/routes/api.ts`: Voturi `helpful` și `flag` pe raportări (`/api/reports/:id/*`).
- `src/routes/admin.ts`: Autentificare, moderare raportări, procesare GDPR, analytics, anti-bot strict mode și IP banning.
- `src/middleware/auth.ts`: `requireAdmin` (`x-admin-secret` / `ADMIN_API_SECRET`, HTTP Basic Auth, cookie sesiune HttpOnly semnat HMAC + verificare CSRF).
- `src/middleware/antiBot.ts`: Scut anti-boți multi-strat (capcane scanere, UA filtering, HMAC + JS proof formulare, flood burst, IP bans).
- `src/middleware/rateLimit.ts`: Rate limiters dedicați pe Redis (`publicPageRateLimiter`, `searchRateLimiter`, `reportRateLimiter`, `voteRateLimiter`, `gdprRateLimiter`, `adminAuthRateLimiter`, `adminApiRateLimiter`).
- `src/lib/phone-ro.ts`: Parser & baza completă ANCOM România (41 județe + București/Ilfov, operatori mobili, VoIP, TelVerde).
- `src/lib/moderation.ts`: Filtru PII (CNP, IBAN, email, URL) & profanity + `hashIpAddress` + `getClientIp`.
- `src/lib/seo.ts`: Generare metadate SEO, canonical și JSON-LD Schema.org (`Organization` + `sameAs`, `WebSite`, `WebPage`, `BreadcrumbList`).

## 2. Invarianți de Securitate & Igienă (OBLIGATORII)

1. **Zero secrete sau PII în repository:** nu hardcoda niciodată emailuri personale, parole, token-uri, chei private sau IP-ul VPS în cod, `Caddyfile`, fișiere SQL sau documentație.
2. **Fail-closed pe roluri & secrete:**
   - `ADMIN_EMAIL` gol nu acordă niciodată rol de admin.
   - `x-admin-secret` necesită `ADMIN_API_SECRET` configurat cu cel puțin 16 caractere și comparație `crypto.timingSafeEqual` (`safeEqual`).
   - Orice header `x-admin-secret` invalid returnează imediat `401`, fără fallback.
3. **Protecție IP spoofing:** `getClientIp()` nu are voie să aibă încredere în `CF-Connecting-IP` decât când `TRUST_CLOUDFLARE="true"`. `app.set('trust proxy', ...)` trebuie limitat la proxy-uri locale/interne (`loopback, linklocal, uniquelocal`).
4. **Rate limiting complet:** orice rută publică de scriere (`POST`), căutare, autentificare (`/api/admin/login`, `/claim-password`) și API admin trebuie să aibă rate limiter activ.
5. **Regulă SEO anti-thin-content & GDPR:**
   - Numerele cu `0` raportări aprobate sau blocate GDPR (`isBlocked = true`) primesc obligatoriu `<meta name="robots" content="noindex, follow">` și NU intră în `/sitemap.xml`.
   - Moderarea/ștergerea din `/api/admin` trebuie să invalideze cheile cache `cache:homepage:v1`, `cache:llms:v1` și `cache:rss:v1`.
6. **Acces garantat pentru crawlerele legitime SEO & AI:**
   - Păstrează `Allow` explicit atât în `src/routes/public.ts` (`/robots.txt`) cât și în `LEGITIMATE_SEO_BOT_RE` din `src/middleware/antiBot.ts` pentru: `Googlebot`, `Google-Extended`, `Bingbot`, `OAI-SearchBot`, `ChatGPT-User`, `GPTBot`, `PerplexityBot`, `ClaudeBot`, `Applebot-Extended`.

## 3. Comenzi de Verificare

```bash
# Typecheck TypeScript (0 erori obligatoriu)
npm run lint

# Build Tailwind CSS + Vite Admin SPA
npm run build

# Audit dependențe de producție
npm audit --omit=dev
```

Înainte de orice commit sau deploy pe VPS:
- Verifică `git status` și asigură-te că niciun fișier `.env`, cheie sau backup nu este urmărit de Git.
- Rulează `npm run lint` și `npm run build`.
