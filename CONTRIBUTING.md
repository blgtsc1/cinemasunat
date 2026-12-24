# Contributing to CineMaSunat / Ghid de Contribuție

Mulțumim pentru interesul de a contribui la **CineMaSunat**! Orice îmbunătățire adusă bazei de prefixe ANCOM, detecției anti-spam, performanței SSR sau securității este binevenită.

## Pași pentru contribuție / How to Contribute

1. Fă un **Fork** al repository-ului [`blgtsc1/cinemasunat`](https://github.com/blgtsc1/cinemasunat).
2. Creează un branch dedicat dintr-un `main` actualizat:
   ```bash
   git checkout -b feat/descriere-scurta
   ```
3. Instalează dependențele și configurează mediul local din `.env.example`:
   ```bash
   npm install
   cp .env.example .env
   ```
4. Implementează modificările respectând convențiile din [`AGENTS.md`](./AGENTS.md).
5. Verifică local înainte de Pull Request:
   ```bash
   npm run lint
   npm run build
   npm audit --omit=dev
   ```
6. Deschide un **Pull Request** clar (în română sau engleză), explicând ce problemă rezolvă și cum a fost testat.

## Checklist pre-PR

- [ ] Nicio cheie API, parolă, adresă IP de server sau email personal în diff.
- [ ] Orice variabilă nouă de mediu este documentată în `.env.example` (cu valoare placeholder).
- [ ] `npm run lint` (`tsc --noEmit`) și `npm run build` trec fără erori.
- [ ] Rutele de scriere și administrare păstrează autentificarea (`requireAdmin`) și rate limiting-ul.
- [ ] Regula SEO `noindex` pentru numere fără raportări / GDPR-blocate și allowlist-ul crawlerelor SEO/AI rămân intacte.

## Cod de conduită

Păstrăm o comunitate civilizată și orientată spre protejarea utilizatorilor împotriva spam-ului și fraudelor telefonice. Nu acceptăm cod sau date care expun informații personale (PII) ale persoanelor fizice.
