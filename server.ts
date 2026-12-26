import 'dotenv/config';
import path from 'path';
import fs from 'fs';
import { fileURLToPath } from 'url';
import express, { type Request, type Response, type NextFunction } from 'express';
import helmet from 'helmet';
import compression from 'compression';
import cookieParser from 'cookie-parser';
import { publicRouter } from './src/routes/public.ts';
import { apiRouter } from './src/routes/api.ts';
import { adminRouter } from './src/routes/admin.ts';
import { cacheStore } from './src/lib/redis.ts';
import { flushSearchBuffersToDb, seedInitialChatIfEmpty, seedInitialForumTopicsIfEmpty } from './src/db/queries.ts';
import { buildSeoMeta } from './src/lib/seo.ts';
import { antiBotMiddleware } from './src/middleware/antiBot.ts';
import { analyticsMiddleware } from './src/middleware/analytics.ts';
import { cleanupOldTelemetry } from './src/lib/analytics-db.ts';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

async function startServer() {
  const app = express();
  const isProd = process.env['NODE_ENV'] === 'production';
  const PORT = Number(process.env['PORT'] || 3000);

  // Trust local / internal reverse proxy hops (Caddy / Docker / Nginx) without trusting arbitrary public headers
  app.set('trust proxy', 'loopback, linklocal, uniquelocal');
  app.disable('x-powered-by');

  // View engine: EJS SSR
  app.set('view engine', 'ejs');
  app.set('views', path.resolve(__dirname, 'views'));

  // Security headers (HSTS & TLS managed by Caddy on HTTPS; keeps HTTP IP fallback working)
  app.use(
    helmet({
      frameguard: { action: 'sameorigin' },
      hsts: false,
      crossOriginEmbedderPolicy: false,
      crossOriginOpenerPolicy: false,
      contentSecurityPolicy: {
        directives: {
          defaultSrc: ["'self'"],
          scriptSrc: ["'self'", "'unsafe-inline'", 'https://challenges.cloudflare.com'],
          styleSrc: ["'self'", "'unsafe-inline'", 'https://fonts.googleapis.com'],
          fontSrc: ["'self'", 'https://fonts.gstatic.com', 'data:'],
          imgSrc: ["'self'", 'data:', 'https:'],
          connectSrc: ["'self'", 'https://challenges.cloudflare.com'],
          frameSrc: ["'self'", 'https://challenges.cloudflare.com'],
          frameAncestors: ["'self'"],
          upgradeInsecureRequests: null,
        },
      },
    }),
  );

  // Gzip/Deflate compression (skip SSE stream so live chat events flush immediately)
  app.use(
    compression({
      filter: (req, res) => {
        if (
          req.path === '/api/chat/stream' ||
          (req.headers['accept'] || '').toString().includes('text/event-stream')
        ) {
          return false;
        }
        return compression.filter(req, res);
      },
    }),
  );

  // Body & Cookie parsers
  app.use(express.urlencoded({ extended: false, limit: '32kb' }));
  app.use(express.json({ limit: '256kb' }));
  app.use(cookieParser());

  // Static public assets (precompiled Tailwind CSS & tiny progressive enhancement JS)
  app.use(
    '/static',
    express.static(path.resolve(__dirname, 'public'), {
      maxAge: isProd ? '7d' : 0,
      etag: true,
    }),
  );

  // Healthcheck for Docker & VPS monitoring (no DB probe on startup)
  app.get('/healthz', (_req: Request, res: Response) => {
    res.status(200).json({ status: 'ok' });
  });

  // Anti-bot shield & non-blocking visitor analytics
  app.use(antiBotMiddleware);
  app.use(analyticsMiddleware);

  // Public interactive JSON endpoints & Admin API
  app.use('/api/admin', adminRouter);
  app.use('/api', apiRouter);

  // Pure SSR Public Routes (/, /cauta, /numar/:phone, /top-spam, /recente, /prefixe, /sterge-numar, /robots.txt, /sitemap.xml)
  app.use('/', publicRouter);

  // Admin Console (/admin) powered by Vite React app (Password & Session Cookie login)
  if (!isProd) {
    const { createServer: createViteServer } = await import('vite');
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'custom',
    });

    app.use(vite.middlewares);

    app.get(/^\/admin(\/.*)?$/, async (req: Request, res: Response, next: NextFunction) => {
      try {
        const indexPath = path.resolve(__dirname, 'index.html');
        let html = fs.readFileSync(indexPath, 'utf-8');
        html = await vite.transformIndexHtml(req.originalUrl, html);
        res.status(200).set({ 'Content-Type': 'text/html; charset=utf-8' }).end(html);
      } catch (err) {
        next(err);
      }
    });
  } else {
    const distDir = path.resolve(__dirname, 'dist');
    app.use('/assets', express.static(path.join(distDir, 'assets'), { maxAge: '30d', immutable: true }));
    app.get(/^\/admin(\/.*)?$/, (_req: Request, res: Response) => {
      res.sendFile(path.join(distDir, 'index.html'));
    });
  }

  // 404 fallback
  app.use((req: Request, res: Response) => {
    if (req.path.startsWith('/api/')) {
      res.status(404).json({ error: 'Endpoint inexistent.' });
      return;
    }
    res.status(404).render('error', {
      statusCode: 404,
      heading: 'Pagina nu a fost găsită',
      message: 'Adresa accesată nu există sau a fost mutată. Poți căuta orice număr românesc din pagina principală.',
      seo: buildSeoMeta({
        req,
        path: req.path,
        title: 'Pagină inexistentă (404) – CineMaSunat',
        description: 'Pagina solicitată nu a fost găsită.',
        robots: 'noindex, nofollow',
        breadcrumbs: [{ name: 'Acasă', url: '/' }],
      }),
      activeNav: '',
    });
  });

  // Central error handler
  app.use((err: unknown, req: Request, res: Response, _next: NextFunction) => {
    console.error('Unhandled Express error:', err);
    if (req.path.startsWith('/api/')) {
      res.status(500).json({ error: 'Eroare internă de server.' });
      return;
    }
    res.status(500).render('error', {
      statusCode: 500,
      heading: 'Eroare internă de server',
      message: 'A apărut o eroare neașteptată. Te rugăm să reîncerci peste câteva secunde.',
      seo: buildSeoMeta({
        req,
        path: req.path,
        title: 'Eroare server (500) – CineMaSunat',
        description: 'Eroare temporară de server.',
        robots: 'noindex, nofollow',
        breadcrumbs: [{ name: 'Acasă', url: '/' }],
      }),
      activeNav: '',
    });
  });

  // Periodic non-blocking search buffer flush (only hits DB when search traffic exists)
  const flushInterval = setInterval(async () => {
    try {
      const drained = await cacheStore.drainSearchBuffers();
      if (drained.phones.length > 0 || drained.daily.length > 0) {
        await flushSearchBuffersToDb(drained);
      }
    } catch (error) {
      console.error('Search buffer flush error:', error);
    }
  }, 15000);
  flushInterval.unref();

  // Periodic telemetry retention cleanup (30 days)
  const cleanupInterval = setInterval(() => {
    void cleanupOldTelemetry();
  }, 6 * 60 * 60 * 1000);
  cleanupInterval.unref();

  const BIND_HOST = process.env['BIND_HOST']?.trim() || '0.0.0.0';
  app.listen(PORT, BIND_HOST, () => {
    console.log(`CineMaSunat SSR server listening on http://${BIND_HOST}:${PORT}`);
    // Non-blocking initial seed for live chat rooms & forum guides if empty
    void seedInitialChatIfEmpty().catch(() => {});
    void seedInitialForumTopicsIfEmpty().catch(() => {});
  });
}

startServer().catch((err) => {
  console.error('Failed to start server:', err);
  process.exit(1);
});
