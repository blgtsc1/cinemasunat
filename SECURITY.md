# Security Policy / Politică de Securitate

## Versiuni suportate / Supported Versions

| Versiune | Suport de securitate |
| --- | --- |
| `1.x` (`main`) | Da / Supported |

## Raportarea unei vulnerabilități / Reporting a Vulnerability

Dacă descoperi o vulnerabilitate de securitate în **CineMaSunat**, te rugăm **să nu deschizi un Issue public**.

Raportează responsabil prin una dintre următoarele metode:
1. **GitHub Security Advisories:** [Raportează privat pe GitHub](https://github.com/blgtsc1/cinemasunat/security/advisories/new) (recomandat).
2. **Email securitate / DPO:** `contact@cinemasunat.online` (cu subiectul `[SECURITY] CineMaSunat`).

Include pașii de reproducere, impactul estimat și eventual o propunere de remediere. Confirmăm primirea în maximum 48 de ore.

---

## Arhitectura de securitate / Security Controls

- **Autentificare Panou & API Admin (`src/middleware/auth.ts`):**
  - Header `x-admin-secret` comparat în timp constant (`crypto.timingSafeEqual`) cu `ADMIN_API_SECRET` (minim 16 caractere).
  - Cookie de sesiune `HttpOnly`, `SameSite=Lax`, `Secure` (HTTPS), semnat cu HMAC-SHA256 (`ADMIN_SESSION_SECRET`), plus verificare CSRF (`Origin` / `X-Requested-With`) pe cererile de mutație.
  - Parolele stocate în DB folosesc `crypto.scryptSync` cu salt aleatoriu per parolă.
- **Rate Limiting & Protecție Brute-Force (`src/middleware/rateLimit.ts`):**
  - Limitare strictă pe autentificare admin (`10 cereri / 15 minute / IP`), API admin, căutări, raportări (`5/oră`), voturi (`30/oră`) și cereri GDPR (`3/oră`).
- **Scut Anti-Boți (`src/middleware/antiBot.ts`):**
  - Auto-ban automat (6 ore) pentru scanere de vulnerabilități (`.env`, `.git`, `wp-login`, SQLi).
  - Token HMAC + verificare timp minim + JavaScript proof-of-work + honeypot pe formularele publice.
  - Protecție împotriva spoofing-ului de `CF-Connecting-IP` (`TRUST_CLOUDFLARE="false"` implicit) și `trust proxy` restrâns la rețele locale/interne.
- **Confidențialitate & GDPR (`src/lib/moderation.ts`, `/sterge-numar`):**
  - Adresele IP sunt anonimizate ireversibil prin `HMAC-SHA256` cu `IP_HASH_SALT`.
  - Comentariile sunt filtrate automat pentru a bloca CNP-uri, IBAN-uri, adrese email și linkuri externe.
  - Solicitările GDPR Art. 17 șterg comentariile, exclud pagina din `sitemap.xml` și setează `noindex, follow`.
- **Headere HTTP de securitate:**
  - Helmet CSP strict, `X-Content-Type-Options: nosniff`, `X-Frame-Options: SAMEORIGIN`, `Referrer-Policy`, și HSTS (`max-age=31536000; includeSubDomains; preload`) gestionat de Caddy.
