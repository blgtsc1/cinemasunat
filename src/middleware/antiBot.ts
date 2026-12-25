import crypto from 'crypto';
import type { Request, Response, NextFunction } from 'express';
import { getClientIp, hashIpAddress } from '../lib/moderation.ts';
import { cacheStore } from '../lib/redis.ts';
import { getAdminSetting } from '../db/queries.ts';
import {
  getActiveBlockedIpByHash,
  incrementBlockedIpHit,
  recordBotEvent,
  upsertBlockedIp,
} from '../lib/analytics-db.ts';

const FORM_TOKEN_SECRET =
  process.env['ADMIN_SESSION_SECRET']?.trim() ||
  process.env['IP_HASH_SALT']?.trim() ||
  crypto.randomBytes(32).toString('hex');

const STRICT_MODE_CACHE_KEY = 'setting:anti_bot_strict_mode';

// Crawlere SEO, motoare de căutare AI & social preview legitime — permise explicit pe GET / HEAD
const LEGITIMATE_SEO_BOT_RE =
  /googlebot|google-extended|google-inspectiontool|googleother|adsbot-google|mediapartners-google|bingbot|bingpreview|msnbot|oai-searchbot|chatgpt-user|gptbot|perplexitybot|perplexity-user|claudebot|claude-web|anthropic-ai|mistralai-user|meta-externalagent|applebot-extended|applebot|duckduckbot|slurp|yandexbot|seznambot|yeti|qwantify|facebookexternalhit|facebot|twitterbot|whatsapp|telegrambot|linkedinbot|discordbot/i;

// Boți agresivi, scrapere și unelte de atac / scanare vulnerabilități
const MALICIOUS_BOT_UA_RE =
  /sqlmap|nikto|nmap|masscan|zgrab|nuclei|acunetix|nessus|openvas|gobuster|dirbuster|ffuf|wfuzz|hydra|burpsuite|scrapy|python-requests|python-urllib|aiohttp|httpx|go-http-client|java\/|libwww-perl|lwp-trivial|headlesschrome|phantomjs|selenium|webdriver|playwright|puppeteer|bytespider|petalbot|semrushbot|ahrefsbot|mj12bot|dotbot|blexbot|dataforseobot|ccbot|amazonbot|barkrowler|megaindex|serpstatbot|sogou|baiduspider|censysinspect|shodan|expanse|internetmeasurement/i;

// Căi-capcană de scanere vulnerabilități (WordPress, .env, phpMyAdmin, .git, RCE probes)
const SCANNER_TRAP_PATH_RE =
  /^\/(wp-login\.php|wp-admin|wp-content|wp-includes|xmlrpc\.php|phpmyadmin|pma|myadmin|adminer|boaform|cgi-bin|vendor\/phpunit|actuator|config\.php|admin\.php|shell\.php|eval-stdin\.php|\.env|\.git|\.svn|\.hg|\.DS_Store)/i;

const SUSPICIOUS_QUERY_RE = /(\.\.%2f|\.\.\/|union\s+select|select\s+.*from|\/etc\/passwd|<script)/i;

const CLI_HTTP_CLIENT_RE = /^(curl|wget|httpie|libcurl|powershell|invoke-webrequest)\b/i;

export function maskIpAddress(ip: string): string {
  const clean = ip.replace(/^::ffff:/, '').trim();
  if (/^\d{1,3}(\.\d{1,3}){3}$/.test(clean)) {
    const parts = clean.split('.');
    return `${parts[0]}.${parts[1]}.${parts[2]}.*`;
  }
  if (clean.includes(':')) {
    const parts = clean.split(':').filter(Boolean);
    return `${parts.slice(0, 3).join(':')}::*`;
  }
  return 'necunoscut';
}

export function isLegitimateSeoBot(ua: string): boolean {
  return LEGITIMATE_SEO_BOT_RE.test(ua);
}

export async function isStrictAntiBotMode(): Promise<boolean> {
  const cached = await cacheStore.getJson<{ enabled: boolean }>(STRICT_MODE_CACHE_KEY);
  if (cached) return cached.enabled;
  try {
    const val = await getAdminSetting('anti_bot_strict_mode');
    const enabled = val === 'true';
    await cacheStore.setJson(STRICT_MODE_CACHE_KEY, { enabled }, 15);
    return enabled;
  } catch {
    return false;
  }
}

export async function invalidateStrictModeCache(): Promise<void> {
  await cacheStore.invalidateKeys(STRICT_MODE_CACHE_KEY);
}

/**
 * Generează un token criptografic semnat (timestamp + nonce + HMAC) pentru formulare.
 */
export function createFormBotToken(purpose: string): string {
  const ts = Math.floor(Date.now() / 1000).toString(36);
  const nonce = crypto.randomBytes(8).toString('hex');
  const payload = `${purpose}.${ts}.${nonce}`;
  const sig = crypto.createHmac('sha256', FORM_TOKEN_SECRET).update(payload).digest('hex').slice(0, 24);
  return `${payload}.${sig}`;
}

/**
 * Calculează același mini-checksum ca scriptul JS din browser (public/js/app.js)
 * pentru a dovedi că un browser real cu JavaScript a randat pagina.
 */
export function computeExpectedJsProof(token: string): string {
  let hash = 2166136261;
  const input = `cms:${token}:ro`;
  for (let i = 0; i < input.length; i++) {
    hash ^= input.charCodeAt(i);
    hash = Math.imul(hash, 16777619) >>> 0;
  }
  return hash.toString(36);
}

export function verifyFormBotSubmission(params: {
  purpose: string;
  token: string;
  jsProof: string;
  minSeconds?: number;
}): { ok: true } | { ok: false; rule: 'fast_submit' | 'invalid_pow'; message: string } {
  const minSeconds = params.minSeconds ?? 1.5;
  const parts = params.token.split('.');
  if (parts.length !== 4) {
    return {
      ok: false,
      rule: 'invalid_pow',
      message: 'Tokenul anti-bot lipsește sau este invalid. Reîncarcă pagina și încearcă din nou.',
    };
  }
  const [purpose, ts36, nonce, sig] = parts;
  if (purpose !== params.purpose) {
    return {
      ok: false,
      rule: 'invalid_pow',
      message: 'Sesiunea formularului nu corespunde. Reîncarcă pagina.',
    };
  }
  const payload = `${purpose}.${ts36}.${nonce}`;
  const expectedSig = crypto
    .createHmac('sha256', FORM_TOKEN_SECRET)
    .update(payload)
    .digest('hex')
    .slice(0, 24);

  const bufA = Buffer.from(sig);
  const bufB = Buffer.from(expectedSig);
  if (bufA.length !== bufB.length || !crypto.timingSafeEqual(bufA, bufB)) {
    return {
      ok: false,
      rule: 'invalid_pow',
      message: 'Verificarea anti-bot a eșuat. Reîncarcă pagina și încearcă din nou.',
    };
  }

  const issuedSec = parseInt(ts36, 36);
  const nowSec = Math.floor(Date.now() / 1000);
  if (!Number.isFinite(issuedSec) || nowSec - issuedSec > 7200) {
    return {
      ok: false,
      rule: 'invalid_pow',
      message: 'Formularul a expirat. Reîncarcă pagina și trimite din nou.',
    };
  }
  if (nowSec - issuedSec < minSeconds) {
    return {
      ok: false,
      rule: 'fast_submit',
      message: 'Formularul a fost trimis prea rapid (protecție anti-bot). Așteaptă 2 secunde și încearcă din nou.',
    };
  }

  const expectedProof = computeExpectedJsProof(params.token);
  if (params.jsProof !== expectedProof) {
    return {
      ok: false,
      rule: 'invalid_pow',
      message: 'Verificarea browserului (JavaScript anti-bot) nu a trecut. Activează JavaScript și reîncarcă pagina.',
    };
  }

  return { ok: true };
}

export async function triggerAutoBan(params: {
  ip: string;
  rule: string;
  reason: string;
  path: string;
  method: string;
  userAgent: string;
  ttlSeconds: number;
}): Promise<void> {
  const ipHash = hashIpAddress(params.ip);
  const ipMasked = maskIpAddress(params.ip);
  await Promise.all([
    cacheStore.setIpBan(ipHash, params.reason, params.ttlSeconds),
    upsertBlockedIp({
      ipHash,
      ipMasked,
      reason: params.reason,
      source: 'auto',
      ttlSeconds: params.ttlSeconds,
    }),
    recordBotEvent({
      ipHash,
      ipMasked,
      rule: params.rule,
      path: params.path,
      method: params.method,
      userAgent: params.userAgent,
    }),
  ]);
}

function sendBlockedResponse(req: Request, res: Response, statusCode: number, reasonText: string) {
  if (req.path.startsWith('/api/') || (req.accepts('json') === 'json' && !req.accepts('html'))) {
    res.status(statusCode).json({ error: reasonText });
    return;
  }
  res.status(statusCode).render('error', {
    statusCode,
    heading: 'Acces blocat de protecția anti-boți',
    message: reasonText,
    seo: {
      title: 'Acces blocat – CineMaSunat',
      description: reasonText,
      canonical: '',
      robots: 'noindex, nofollow',
      siteName: 'CineMaSunat',
      ogType: 'website',
      jsonLd: '',
    },
    activeNav: '',
  });
}

export async function antiBotMiddleware(req: Request, res: Response, next: NextFunction): Promise<void> {
  const path = req.path;

  // Nu interceptăm healthcheck, asset-uri statice sau panoul admin (protejat separat prin auth)
  if (
    path === '/healthz' ||
    path.startsWith('/static/') ||
    path.startsWith('/assets/') ||
    path.startsWith('/api/admin') ||
    path.startsWith('/admin')
  ) {
    next();
    return;
  }

  try {
    const ip = getClientIp(req);
    const ipHash = hashIpAddress(ip);
    const ipMasked = maskIpAddress(ip);
    const ua = (req.headers['user-agent'] || '').toString().trim();
    const method = req.method.toUpperCase();
    const isSeoBot = isLegitimateSeoBot(ua);

    // 1. Verificare ban activ (Redis rapid -> DB fallback)
    let banReason = await cacheStore.getIpBan(ipHash);
    if (!banReason) {
      const dbBan = await getActiveBlockedIpByHash(ipHash);
      if (dbBan) {
        banReason = dbBan.reason;
        const remainingSec = dbBan.expiresAt
          ? Math.max(60, Math.floor((new Date(dbBan.expiresAt).getTime() - Date.now()) / 1000))
          : 86400;
        await cacheStore.setIpBan(ipHash, banReason, remainingSec);
      }
    }
    if (banReason) {
      void incrementBlockedIpHit(ipHash);
      void recordBotEvent({
        ipHash,
        ipMasked,
        rule: 'active_ban',
        path,
        method,
        userAgent: ua,
      });
      sendBlockedResponse(
        req,
        res,
        403,
        'Cererea ta a fost blocată temporar de sistemul automat anti-boți din cauza activității suspecte.',
      );
      return;
    }

    // 2. Capcane scanere de vulnerabilități (.env, wp-login, phpmyadmin, SQLi) -> auto-ban 6 ore
    if (SCANNER_TRAP_PATH_RE.test(path) || SUSPICIOUS_QUERY_RE.test(req.originalUrl || '')) {
      void triggerAutoBan({
        ip,
        rule: 'scanner_path',
        reason: `Scaner vulnerabilități detectat (${path.slice(0, 60)})`,
        path,
        method,
        userAgent: ua,
        ttlSeconds: 6 * 3600,
      });
      res.status(403).type('text/plain').send('Forbidden');
      return;
    }

    // Permitem crawlerele SEO legitime pe GET / HEAD după ce am trecut de capcanele de securitate
    if (isSeoBot && (method === 'GET' || method === 'HEAD')) {
      next();
      return;
    }

    // 3. User-Agent gol pe cereri publice -> blochează
    if (!ua) {
      void recordBotEvent({ ipHash, ipMasked, rule: 'empty_ua', path, method, userAgent: '(gol)' });
      sendBlockedResponse(req, res, 403, 'Client neidentificat (User-Agent lipsă).');
      return;
    }

    // 4. Boți rău-intenționați / scrapere agresive
    if (MALICIOUS_BOT_UA_RE.test(ua)) {
      const strikes = await cacheStore.incrementRateLimit(`bot:strike:${ipHash}`, 3600);
      if (strikes.count >= 3) {
        void triggerAutoBan({
          ip,
          rule: 'bad_ua',
          reason: `Scraper / bot blocat automat (${ua.slice(0, 60)})`,
          path,
          method,
          userAgent: ua,
          ttlSeconds: 2 * 3600,
        });
      } else {
        void recordBotEvent({ ipHash, ipMasked, rule: 'bad_ua', path, method, userAgent: ua });
      }
      sendBlockedResponse(req, res, 403, 'Acces automatizat (scraper/bot) nepermis pe acest server.');
      return;
    }

    const strictMode = await isStrictAntiBotMode();

    // 5. Blochează clienți CLI (curl/wget) pe POST (și pe GET dacă Mod Strict e activ)
    if (CLI_HTTP_CLIENT_RE.test(ua) && (method === 'POST' || strictMode)) {
      void recordBotEvent({
        ipHash,
        ipMasked,
        rule: strictMode ? 'strict_mode' : 'bad_ua',
        path,
        method,
        userAgent: ua,
      });
      sendBlockedResponse(req, res, 403, 'Cererile automatizate din linia de comandă sunt blocate.');
      return;
    }

    // 6. Detecție flood / burst rate pe IP (120 req/min normal, 50 req/min în Mod Strict)
    const burstLimit = strictMode ? 50 : 120;
    const burst = await cacheStore.incrementRateLimit(`rl:global:${ipHash}`, 60);
    if (burst.count > burstLimit) {
      void triggerAutoBan({
        ip,
        rule: 'burst_flood',
        reason: `Flood detectat (${burst.count} cereri/minut)`,
        path,
        method,
        userAgent: ua,
        ttlSeconds: 30 * 60,
      });
      res.setHeader('Retry-After', '1800');
      sendBlockedResponse(
        req,
        res,
        429,
        'Prea multe cereri detectate într-un timp foarte scurt. IP-ul a fost restricționat automat 30 de minute.',
      );
      return;
    }

    next();
  } catch (error) {
    console.error('Anti-bot middleware error:', error);
    next();
  }
}
