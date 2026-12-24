import type { Request, Response, NextFunction } from 'express';
import { getClientIp, hashIpAddress } from '../lib/moderation.ts';
import { cacheStore } from '../lib/redis.ts';
import { isLegitimateSeoBot, maskIpAddress } from './antiBot.ts';
import { recordPageVisit } from '../lib/analytics-db.ts';
import { getTodayIso } from '../db/queries.ts';

export function parseUserAgent(ua: string): {
  deviceType: 'desktop' | 'mobile' | 'tablet' | 'bot';
  browser: string;
  os: string;
  isSeoBot: boolean;
} {
  if (!ua) {
    return { deviceType: 'desktop', browser: 'Altele', os: 'Altele', isSeoBot: false };
  }

  if (isLegitimateSeoBot(ua)) {
    let botName = 'Crawler SEO/AI';
    if (/google-extended/i.test(ua)) botName = 'Google-Extended';
    else if (/googlebot|google-inspectiontool/i.test(ua)) botName = 'Googlebot';
    else if (/bingbot|msnbot/i.test(ua)) botName = 'Bingbot';
    else if (/oai-searchbot/i.test(ua)) botName = 'OAI-SearchBot';
    else if (/chatgpt-user/i.test(ua)) botName = 'ChatGPT-User';
    else if (/gptbot/i.test(ua)) botName = 'GPTBot';
    else if (/perplexitybot|perplexity-user/i.test(ua)) botName = 'PerplexityBot';
    else if (/claudebot|claude-web|anthropic-ai/i.test(ua)) botName = 'ClaudeBot';
    else if (/applebot-extended/i.test(ua)) botName = 'Applebot-Extended';
    else if (/applebot/i.test(ua)) botName = 'Applebot';
    else if (/duckduckbot/i.test(ua)) botName = 'DuckDuckBot';
    else if (/facebookexternalhit|facebot/i.test(ua)) botName = 'Facebook';
    else if (/whatsapp/i.test(ua)) botName = 'WhatsApp';
    else if (/telegrambot/i.test(ua)) botName = 'Telegram';
    return { deviceType: 'bot', browser: botName, os: 'Bot', isSeoBot: true };
  }

  let deviceType: 'desktop' | 'mobile' | 'tablet' = 'desktop';
  if (/ipad|tablet|playbook|silk|(android(?!.*mobile))/i.test(ua)) {
    deviceType = 'tablet';
  } else if (/mobile|iphone|ipod|android|blackberry|iemobile|opera mini/i.test(ua)) {
    deviceType = 'mobile';
  }

  let os = 'Altele';
  if (/windows/i.test(ua)) os = 'Windows';
  else if (/android/i.test(ua)) os = 'Android';
  else if (/iphone|ipad|ipod/i.test(ua)) os = 'iOS';
  else if (/mac os x|macintosh/i.test(ua)) os = 'macOS';
  else if (/cros/i.test(ua)) os = 'ChromeOS';
  else if (/linux/i.test(ua)) os = 'Linux';

  let browser = 'Altele';
  if (/edg\//i.test(ua)) browser = 'Edge';
  else if (/opr\/|opera/i.test(ua)) browser = 'Opera';
  else if (/samsungbrowser/i.test(ua)) browser = 'Samsung';
  else if (/firefox|fxios/i.test(ua)) browser = 'Firefox';
  else if (/chrome|crios/i.test(ua)) browser = 'Chrome';
  else if (/safari/i.test(ua)) browser = 'Safari';

  return { deviceType, browser, os, isSeoBot: false };
}

function parseReferrerHost(req: Request): string {
  const ref = req.headers['referer'];
  if (!ref || typeof ref !== 'string') return 'Direct';
  try {
    const parsed = new URL(ref);
    const currentHost = ((req.headers['x-forwarded-host'] as string)?.split(',')[0]?.trim() || req.get('host') || '')
      .toLowerCase()
      .replace(/:\d+$/, '');
    const refHost = parsed.hostname.toLowerCase().replace(/^www\./, '');
    if (!refHost || refHost === currentHost.replace(/^www\./, '')) {
      return 'Intern';
    }
    return refHost;
  } catch {
    return 'Direct';
  }
}

export function analyticsMiddleware(req: Request, res: Response, next: NextFunction): void {
  if (req.method !== 'GET') {
    next();
    return;
  }

  const p = req.path;
  // Înregistrăm doar paginile reale publice (fără assets, API, admin, sitemap/robots/favicon)
  if (
    p.startsWith('/static/') ||
    p.startsWith('/assets/') ||
    p.startsWith('/api/') ||
    p.startsWith('/admin') ||
    p === '/healthz' ||
    p === '/favicon.ico' ||
    p === '/robots.txt' ||
    p === '/llms.txt' ||
    p === '/rss.xml' ||
    p.startsWith('/sitemap')
  ) {
    next();
    return;
  }

  res.on('finish', () => {
    if (res.statusCode === 403 || res.statusCode === 429) return;
    const ip = getClientIp(req);
    const ua = (req.headers['user-agent'] || '').toString();
    const parsedUa = parseUserAgent(ua);
    const day = getTodayIso();
    // Hash zilnic anonimizat (GDPR safe, nu permite urmărirea pe termen lung a persoanei)
    const visitorHash = hashIpAddress(`${ip}|${ua.slice(0, 80)}|${day}`);
    const ipMasked = maskIpAddress(ip);
    const referrerHost = parseReferrerHost(req);

    if (!parsedUa.isSeoBot) {
      void cacheStore.trackOnlineVisitor(visitorHash.slice(0, 24));
    }

    void recordPageVisit({
      visitorHash,
      ipMasked,
      path: p,
      referrerHost,
      deviceType: parsedUa.deviceType,
      browser: parsedUa.browser,
      os: parsedUa.os,
      isSeoBot: parsedUa.isSeoBot,
      statusCode: res.statusCode,
    });
  });

  next();
}
