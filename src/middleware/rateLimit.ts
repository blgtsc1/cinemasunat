import type { Request, Response, NextFunction } from 'express';
import { cacheStore } from '../lib/redis.ts';
import { getClientIp, hashIpAddress } from '../lib/moderation.ts';
import { isLegitimateSeoBot } from './antiBot.ts';

export function createRateLimiter(options: {
  prefix: string;
  limit: number;
  windowSeconds: number;
  message: string;
  jsonResponse?: boolean;
  skipLegitimateCrawlers?: boolean;
}) {
  return async (req: Request, res: Response, next: NextFunction): Promise<void> => {
    try {
      if (options.skipLegitimateCrawlers) {
        const ua = (req.headers['user-agent'] || '').toString().trim();
        if (ua && isLegitimateSeoBot(ua)) {
          next();
          return;
        }
      }

      const ip = getClientIp(req);
      const ipHash = hashIpAddress(ip).slice(0, 24);
      const key = `rl:${options.prefix}:${ipHash}`;
      const { count, ttlRemaining } = await cacheStore.incrementRateLimit(key, options.windowSeconds);

      res.setHeader('X-RateLimit-Limit', String(options.limit));
      res.setHeader('X-RateLimit-Remaining', String(Math.max(0, options.limit - count)));
      res.setHeader('X-RateLimit-Reset', String(ttlRemaining));

      if (count > options.limit) {
        res.setHeader('Retry-After', String(ttlRemaining));
        if (options.jsonResponse || (req.accepts('json') === 'json' && !req.accepts('html'))) {
          res.status(429).json({ error: options.message, retryAfterSeconds: ttlRemaining });
          return;
        }
        res.status(429).render('error', {
          statusCode: 429,
          heading: 'Prea multe cereri',
          message: options.message,
          seo: {
            title: 'Prea multe cereri – CineMaSunat',
            description: options.message,
            canonical: '',
            robots: 'noindex, nofollow',
            siteName: 'CineMaSunat',
            ogType: 'website',
            jsonLd: '',
          },
          activeNav: '',
        });
        return;
      }

      next();
    } catch {
      next();
    }
  };
}

// Max 120 citiri publice / minut per IP (crawlerele SEO/AI legitime nu sunt limitate)
export const publicPageRateLimiter = createRateLimiter({
  prefix: 'pub',
  limit: 120,
  windowSeconds: 60,
  message: 'Prea multe cereri într-un minut. Te rugăm să aștepți câteva secunde.',
  skipLegitimateCrawlers: true,
});

// Max 60 căutări / minut per IP
export const searchRateLimiter = createRateLimiter({
  prefix: 'search',
  limit: 60,
  windowSeconds: 60,
  message: 'Ai efectuat prea multe căutări într-un minut. Te rugăm să aștepți câteva secunde.',
  skipLegitimateCrawlers: true,
});

// Max 5 comentarii / oră per IP
export const reportRateLimiter = createRateLimiter({
  prefix: 'report',
  limit: 5,
  windowSeconds: 3600,
  message: 'Ai atins limita de 5 raportări pe oră. Îți mulțumim pentru contribuție, revino puțin mai târziu.',
});

// Max 30 voturi / oră per IP
export const voteRateLimiter = createRateLimiter({
  prefix: 'vote',
  limit: 30,
  windowSeconds: 3600,
  message: 'Ai atins limita de voturi pe oră.',
  jsonResponse: true,
});

// Max 3 cereri GDPR / oră per IP
export const gdprRateLimiter = createRateLimiter({
  prefix: 'gdpr',
  limit: 3,
  windowSeconds: 3600,
  message: 'Ai trimis prea multe solicitări GDPR într-o oră. Te rugăm să încerci mai târziu.',
});

// Max 10 tentative de autentificare admin / 15 minute per IP (protecție brute-force)
export const adminAuthRateLimiter = createRateLimiter({
  prefix: 'admin-auth',
  limit: 10,
  windowSeconds: 900,
  message: 'Prea multe încercări de autentificare. Reîncearcă peste 15 minute.',
  jsonResponse: true,
});

// Max 120 cereri / minut per IP pentru API-ul de administrare
export const adminApiRateLimiter = createRateLimiter({
  prefix: 'admin-api',
  limit: 120,
  windowSeconds: 60,
  message: 'Limită de cereri atinsă pentru API-ul de administrare.',
  jsonResponse: true,
});

// Max 15 mesaje chat live / 5 minute per IP
export const chatPostRateLimiter = createRateLimiter({
  prefix: 'chat-post',
  limit: 15,
  windowSeconds: 300,
  message: 'Trimiți mesaje prea rapid. Așteaptă puțin înainte de a scrie din nou în chat.',
  jsonResponse: true,
});

// Max 8 topicuri / răspunsuri forum / oră per IP
export const forumPostRateLimiter = createRateLimiter({
  prefix: 'forum-post',
  limit: 8,
  windowSeconds: 3600,
  message: 'Ai atins limita de 8 postări pe oră în forum. Revino puțin mai târziu.',
});
