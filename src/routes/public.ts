import { Router, type NextFunction, type Request, type Response } from 'express';
import {
  getTypeLabel,
  normalizeRomanianPhone,
  parseRomanianPhone,
  ROMANIA_COUNTY_PREFIXES,
  ROMANIA_MOBILE_PREFIXES,
  ROMANIA_SPECIAL_PREFIXES,
  type PhoneNumberType,
} from '../lib/phone-ro.ts';
import {
  getRiskPresentation,
  getVerdictLabel,
  getVerdictTextClass,
  REPORT_CATEGORIES,
  VALID_VERDICTS,
  type ReportVerdict,
} from '../lib/risk.ts';
import {
  getClientIp,
  hashIpAddress,
  slugifyRo,
  validateAndFilterComment,
  validateAuthorName,
  validateCommunityText,
} from '../lib/moderation.ts';
import { cacheStore } from '../lib/redis.ts';
import { getTurnstileSiteKey, isTurnstileEnabled, verifyTurnstileToken } from '../lib/turnstile.ts';
import { buildSeoMeta, formatDateRo, formatRelativeRo, getBaseUrl } from '../lib/seo.ts';
import {
  countIndexablePhones,
  createForumReply,
  createForumTopic,
  createPhoneReport,
  createRemovalRequest,
  getActiveSiteAds,
  getApprovedReportsForPhone,
  getDangerousPhonesForVcard,
  getForumTopicById,
  getHomepageData,
  getIndexableForumTopics,
  getIndexablePhonesPage,
  getPendingNumbersList,
  getPhoneRecordByCanonical,
  getPublishedCustomPageBySlug,
  getPublishedCustomPages,
  getRecentChatMessages,
  getRecentDangerousReportsForAlerts,
  getRecentReportsList,
  getTodayIso,
  getTopSpamNumbers,
  getVisibleForumReplies,
  incrementForumTopicViews,
  listForumTopics,
  SITEMAP_PAGE_SIZE,
} from '../db/queries.ts';
import { CHAT_ROOMS, getOnlineChatCount, isValidChatRoom } from '../lib/chat-bus.ts';
import {
  getCityWeatherForecast,
  getQuickBucharestWeather,
  getRomaniaWeatherOverview,
  getWeatherCityBySlug,
  ROMANIA_WEATHER_CITIES,
} from '../lib/weather-ro.ts';
import { buildSparklinePoints, getBnrRates, getQuickBnrSummary } from '../lib/bnr-rates.ts';
import {
  getInternationalPrefixByCode,
  INTERNATIONAL_PREFIXES,
  lookupInternationalPrefix,
} from '../lib/international-prefixes.ts';
import { OFFICIAL_CATEGORIES, OFFICIAL_NUMBERS } from '../lib/official-numbers.ts';
import { SCAM_SCENARIOS } from '../lib/scam-alerts.ts';
import { notifyIndexNow, notifyWebSubRss } from '../lib/indexnow.ts';
import { renderSafeMarkdown } from '../lib/markdown.ts';
import {
  forumPostRateLimiter,
  gdprRateLimiter,
  publicPageRateLimiter,
  reportRateLimiter,
  searchRateLimiter,
} from '../middleware/rateLimit.ts';
import { safeEqual } from '../middleware/auth.ts';
import {
  createFormBotToken,
  maskIpAddress,
  triggerAutoBan,
  verifyFormBotSubmission,
} from '../middleware/antiBot.ts';
import { getCountySpamHeatmap, recordBotEvent } from '../lib/analytics-db.ts';

export const publicRouter = Router();

const HOMEPAGE_CACHE_KEY = 'cache:homepage:v1';
const HOMEPAGE_CACHE_TTL = 45; // 45 secunde cache Redis pentru trafic SEO mare
const LLMS_CACHE_KEY = 'cache:llms:v1';
const RSS_CACHE_KEY = 'cache:rss:v1';
const SITE_CHROME_CACHE_KEY = 'cache:site-chrome:v1';

interface SiteChromeData {
  navCustomPages: Array<{ slug: string; title: string }>;
  footerCustomPages: Array<{ slug: string; title: string }>;
  siteAds: {
    topBanners: Array<Awaited<ReturnType<typeof getActiveSiteAds>>[number]>;
    inlineBanners: Array<Awaited<ReturnType<typeof getActiveSiteAds>>[number]>;
    stickyBottom: Array<Awaited<ReturnType<typeof getActiveSiteAds>>[number]>;
    stickyCorner: Array<Awaited<ReturnType<typeof getActiveSiteAds>>[number]>;
    floatingMovers: Array<Awaited<ReturnType<typeof getActiveSiteAds>>[number]>;
    sidebarRight: Array<Awaited<ReturnType<typeof getActiveSiteAds>>[number]>;
  };
}

async function loadSiteChromeData(): Promise<SiteChromeData> {
  const cached = await cacheStore.getJson<SiteChromeData>(SITE_CHROME_CACHE_KEY);
  if (cached && cached.siteAds && Array.isArray(cached.siteAds.sidebarRight)) return cached;

  const [pages, ads] = await Promise.all([
    getPublishedCustomPages().catch(() => []),
    getActiveSiteAds().catch(() => []),
  ]);

  const data: SiteChromeData = {
    navCustomPages: pages.filter((p) => p.showInNav).slice(0, 4).map((p) => ({ slug: p.slug, title: p.title })),
    footerCustomPages: pages
      .filter((p) => p.showInFooter)
      .slice(0, 12)
      .map((p) => ({ slug: p.slug, title: p.title })),
    siteAds: {
      topBanners: ads.filter((a) => a.placement === 'top_banner').slice(0, 2),
      inlineBanners: ads.filter((a) => a.placement === 'inline_banner').slice(0, 2),
      stickyBottom: ads.filter((a) => a.placement === 'sticky_bottom').slice(0, 1),
      stickyCorner: ads.filter((a) => a.placement === 'sticky_corner').slice(0, 1),
      floatingMovers: ads.filter((a) => a.placement === 'floating_mover').slice(0, 3),
      sidebarRight: ads.filter((a) => a.placement === 'sidebar_right').slice(0, 6),
    },
  };

  await cacheStore.setJson(SITE_CHROME_CACHE_KEY, data, 45);
  return data;
}

// Attach dynamic CMS nav/footer links, active ads (incl. right sidebar) & quick sidebar widgets
publicRouter.use(async (req: Request, res: Response, next: NextFunction) => {
  if (
    req.method === 'GET' &&
    !req.path.endsWith('.xml') &&
    !req.path.endsWith('.txt') &&
    !req.path.endsWith('.vcf') &&
    req.path !== '/cauta'
  ) {
    try {
      const [chrome, quickFx, quickWeather] = await Promise.all([
        loadSiteChromeData(),
        getQuickBnrSummary().catch(() => null),
        getQuickBucharestWeather().catch(() => null),
      ]);
      res.locals.navCustomPages = chrome.navCustomPages;
      res.locals.footerCustomPages = chrome.footerCustomPages;
      res.locals.siteAds = chrome.siteAds;
      res.locals.sidebarQuickFx = quickFx;
      res.locals.sidebarQuickWeather = quickWeather;
    } catch {
      res.locals.navCustomPages = [];
      res.locals.footerCustomPages = [];
      res.locals.siteAds = {
        topBanners: [],
        inlineBanners: [],
        stickyBottom: [],
        stickyCorner: [],
        floatingMovers: [],
        sidebarRight: [],
      };
      res.locals.sidebarQuickFx = null;
      res.locals.sidebarQuickWeather = null;
    }
  }
  next();
});

const HOMEPAGE_FAQS = [
  {
    question: 'Cum pot verifica gratuit cine m-a sunat din România?',
    answer:
      'Introdu numărul în bara de căutare de pe prima pagină în orice format uzual (07xx..., +40..., 021..., 037x...). Vei vedea imediat rețeaua inițială ANCOM, județul pentru numerele fixe geografice, localizarea pe hartă și raportările comunității.',
  },
  {
    question: 'Ce reprezintă numerele de telefon care încep cu 037 (sau +40 37)?',
    answer:
      'Prefixul 037x este alocat în România numerelor fixe independente de locație (VoIP / naționale). Este utilizat frecvent de call-center-uri, companii de telecomunicații, curieri, bănci, dar și de campanii de telemarketing sau sondaje.',
  },
  {
    question: 'Prefixul indică întotdeauna operatorul curent al unui număr mobil?',
    answer:
      'Nu neapărat. Prefixele 072–079 arată operatorul inițial conform alocărilor ANCOM (Vodafone, Orange, Digi, Telekom), însă din cauza portabilității numerelor în România, un abonat poate fi mutat ulterior în altă rețea păstrând același număr.',
  },
  {
    question: 'Cum se calculează scorul de risc (Sigur, Neutru, Suspect, Spam, Țeapă)?',
    answer:
      'Scorul de risc (0–100%) este calculat automat și ponderat exclusiv din verdictele aprobate trimise de utilizatori reali. Numerele fără raportări primesc starea „Fără raportări încă” până când cineva lasă o primă evaluare.',
  },
  {
    question: 'Ce fac dacă un apelant pretinde că este de la bancă, ANAF sau Poliție?',
    answer:
      'Închide imediat apelul și nu divulga date de card, coduri SMS/OTP, CNP sau credențiale de internet banking. Sună tu înapoi pe numărul oficial publicat pe site-ul instituției sau pe spatele cardului, apoi raportează numărul pe CineMaSunat pentru a-i proteja pe ceilalți.',
  },
  {
    question: 'Cum pot cere ștergerea numărului meu personal de pe CineMaSunat (GDPR)?',
    answer:
      'Poți trimite o solicitare gratuită prin formularul dedicat /sterge-numar în temeiul Art. 17 GDPR. După verificare, comentariile sunt șterse permanent, numărul este blocat pentru raportări noi și marcat cu noindex.',
  },
];

function escapeXml(input: string): string {
  return String(input || '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&apos;');
}

async function loadCachedHomepageData() {
  const cached = await cacheStore.getJson<Awaited<ReturnType<typeof getHomepageData>>>(HOMEPAGE_CACHE_KEY);
  if (cached) return cached;
  const fresh = await getHomepageData();
  await cacheStore.setJson(HOMEPAGE_CACHE_KEY, fresh, HOMEPAGE_CACHE_TTL);
  return fresh;
}

// ============================================================
// 0. Favicon redirect (prevents 404 from browsers & Googlebot)
// ============================================================
publicRouter.get('/favicon.ico', (_req: Request, res: Response) => {
  res.redirect(301, '/static/favicon.svg');
});

// ============================================================
// 1. Homepage (SSR + Redis Cache)
// ============================================================
publicRouter.get('/', publicPageRateLimiter, async (req: Request, res: Response) => {
  try {
    const data = await loadCachedHomepageData();
    const errorMsg =
      req.query['eroare'] === 'invalid'
        ? 'Formatul introdus nu pare un număr de telefon valid din România. Exemplu: 0722 123 456, +40 31 229 1234 sau 0264 123 456.'
        : null;

    const seo = buildSeoMeta({
      req,
      path: '/',
      title: 'Cine m-a sunat? – Verificare Numere de Telefon România & Spam',
      description:
        'Află imediat cine te-a sunat din România. Verifică numere necunoscute, vezi scorul de risc (Sigur, Spam, Țeapă) și citește raportările comunității.',
      robots: 'index, follow',
      breadcrumbs: [{ name: 'Acasă', url: '/' }],
      pageType: 'WebPage',
      faq: HOMEPAGE_FAQS,
    });

    res.render('home', {
      seo,
      activeNav: 'home',
      errorMsg,
      topSpam: data.topSpam.map((item) => ({
        ...item,
        risk: getRiskPresentation(item.riskLabel, item.riskScore, item.reportCount),
        relativeDate: formatRelativeRo(item.lastReportedAt),
      })),
      recentComments: data.recentComments.map((c) => ({
        ...c,
        verdictLabel: getVerdictLabel(c.verdict),
        verdictTextClass: getVerdictTextClass(c.verdict),
        relativeDate: formatRelativeRo(c.createdAt),
      })),
      pendingPhones: (data.pendingPhones ?? []).map((p) => ({
        ...p,
        typeLabel: getTypeLabel((p.numberType as PhoneNumberType) || 'fix'),
      })),
      faqs: HOMEPAGE_FAQS,
      stats: data.stats,
    });
  } catch (error) {
    console.error('Homepage render failed:', error);
    res.status(500).render('error', {
      statusCode: 500,
      heading: 'Eroare temporară de server',
      message: 'Nu am putut încărca pagina principală. Te rugăm să reîncerci în câteva momente.',
      seo: buildSeoMeta({
        req,
        path: '/',
        title: 'Eroare server – CineMaSunat',
        description: 'Eroare temporară la încărcarea paginii.',
        robots: 'noindex, nofollow',
        breadcrumbs: [{ name: 'Acasă', url: '/' }],
      }),
      activeNav: '',
    });
  }
});

// ============================================================
// 2. Căutare -> Redirect 301 spre URL canonic /numar/07xxxxxxxx
// ============================================================
publicRouter.get('/cauta', searchRateLimiter, (req: Request, res: Response) => {
  const rawQuery = typeof req.query['q'] === 'string' ? req.query['q'] : '';
  const canonical = normalizeRomanianPhone(rawQuery);
  if (!canonical) {
    res.redirect(302, '/?eroare=invalid');
    return;
  }
  res.redirect(301, `/numar/${canonical}`);
});

// ============================================================
// 3. Pagina dedicată fiecărui număr: /numar/:phone
// ============================================================
async function renderPhonePage(
  req: Request,
  res: Response,
  canonical: string,
  formFeedback?: {
    error?: string;
    success?: string;
    values?: { verdict?: string; category?: string; comment?: string };
  },
) {
  const parsed = parseRomanianPhone(canonical);
  if (!parsed) {
    res.status(404).render('error', {
      statusCode: 404,
      heading: 'Număr de telefon invalid',
      message: 'Formatul numărului din adresă nu este recunoscut ca număr românesc valid.',
      seo: buildSeoMeta({
        req,
        path: req.path,
        title: 'Număr invalid – CineMaSunat',
        description: 'Format de număr necunoscut.',
        robots: 'noindex, nofollow',
        breadcrumbs: [{ name: 'Acasă', url: '/' }],
      }),
      activeNav: '',
    });
    return;
  }

  // Non-blocking search count increment in Redis buffer (on GET requests)
  let pendingSearches = 0;
  if (req.method === 'GET') {
    pendingSearches = await cacheStore.bufferPhoneSearch(parsed.canonical, getTodayIso());
  } else {
    pendingSearches = await cacheStore.getPendingSearchCount(parsed.canonical);
  }

  const record = await getPhoneRecordByCanonical(parsed.canonical);
  const isBlocked = Boolean(record?.isBlocked);
  const dbSearchCount = record?.searchCount ?? 0;
  const totalSearchCount = Math.max(1, dbSearchCount + pendingSearches);
  const reportCount = isBlocked ? 0 : (record?.reportCount ?? 0);
  const riskScore = isBlocked ? 0 : (record?.riskScore ?? 0);
  const riskLabel = isBlocked ? 'neutru' : (record?.riskLabel ?? 'neutru');

  const risk = getRiskPresentation(riskLabel, riskScore, reportCount);
  const reportList =
    record && !isBlocked ? await getApprovedReportsForPhone(record.id, 50) : [];

  // CRITICAL SEO RULE:
  // 0 approved reports (or GDPR blocked) => noindex, follow
  // >= 1 approved report => index, follow
  const robots: 'index, follow' | 'noindex, follow' =
    !isBlocked && reportCount >= 1 ? 'index, follow' : 'noindex, follow';

  const locationContext = parsed.county ? ` (${parsed.county})` : '';
  const latestReportSnippet =
    reportList.length > 0
      ? reportList[0].comment.replace(/\s+/g, ' ').trim().slice(0, 110)
      : '';
  const verdictSnippet =
    reportCount > 0
      ? `Verdict: ${risk.title} (${risk.score}% risc) din ${reportCount} ${reportCount === 1 ? 'raportare' : 'raportări'}.${latestReportSnippet ? ' ' + latestReportSnippet : ''}`
      : 'Momentan fără raportări. Vezi rețeaua, tipul numărului și adaugă primul comentariu.';

  const pageTitle =
    !isBlocked && reportCount >= 1
      ? `${parsed.display} (${parsed.canonical}) – ${risk.title} (${risk.score}%) | Cine m-a sunat?`
      : `${parsed.canonical} – Cine m-a sunat? Verdict și raportări`;

  const phoneFaqs =
    !isBlocked && reportCount >= 1
      ? [
          {
            question: `Cine m-a sunat de pe numărul ${parsed.display} (${parsed.canonical})?`,
            answer: `Numărul ${parsed.display} are evaluarea „${risk.title}” (${risk.score}% risc) pe CineMaSunat, pe baza a ${reportCount} ${reportCount === 1 ? 'raportare aprobată' : 'raportări aprobate'}.${latestReportSnippet ? ' Ultima observație a comunității: ' + latestReportSnippet : ''}`,
          },
          {
            question: `Din ce rețea sau județ este numărul ${parsed.display}?`,
            answer: `Conform alocărilor ANCOM, ${parsed.display} este un număr ${parsed.typeLabel}${parsed.county ? ' din zona ' + parsed.county : ''}${parsed.operator ? ' (' + parsed.operator + ')' : ''}. Numerele pot fi portate ulterior în altă rețea.`,
          },
          {
            question: `Cum pot bloca sau solicita ștergerea numărului ${parsed.display}?`,
            answer: `Poți bloca apelurile nedorite descărcând lista gratuită vCard (.vcf) din secțiunea Blochează Spam, iar dacă numărul îți aparține ca persoană fizică poți solicita ștergerea conform Art. 17 GDPR prin formularul /sterge-numar.`,
          },
        ]
      : undefined;

  const seo = buildSeoMeta({
    req,
    path: `/numar/${parsed.canonical}`,
    title: pageTitle,
    description: `Verifică numărul ${parsed.display}${locationContext}. ${verdictSnippet}`.slice(0, 165),
    robots,
    breadcrumbs: [
      { name: 'Acasă', url: '/' },
      { name: 'Prefixe România', url: '/prefixe' },
      { name: parsed.display, url: `/numar/${parsed.canonical}` },
    ],
    pageType: 'WebPage',
    faq: phoneFaqs,
    dateModified: record?.lastReportedAt || record?.updatedAt || null,
  });

  res.setHeader('Link', `<${seo.canonical}>; rel="canonical"`);

  res.render('phone', {
    seo,
    activeNav: '',
    useLeaflet: true,
    botToken: createFormBotToken('report'),
    phone: parsed,
    isBlocked,
    blockReason: record?.blockReason || null,
    stats: {
      searchCount: totalSearchCount,
      reportCount,
      safeCount: record?.safeCount ?? 0,
      neutralCount: record?.neutralCount ?? 0,
      spamCount: record?.spamCount ?? 0,
      scamCount: record?.scamCount ?? 0,
      lastReportedRelative: formatRelativeRo(record?.lastReportedAt),
      lastReportedFull: formatDateRo(record?.lastReportedAt),
    },
    risk,
    reports: reportList.map((r) => ({
      ...r,
      verdictLabel: getVerdictLabel(r.verdict),
      verdictTextClass: getVerdictTextClass(r.verdict),
      relativeDate: formatRelativeRo(r.createdAt),
      fullDate: formatDateRo(r.createdAt),
    })),
    categories: REPORT_CATEGORIES,
    turnstileEnabled: isTurnstileEnabled(),
    turnstileSiteKey: getTurnstileSiteKey(),
    formError: formFeedback?.error || null,
    formSuccess:
      formFeedback?.success ||
      (req.query['raportat'] === '1'
        ? 'Raportarea ta a fost publicată și scorul de risc a fost actualizat. Îți mulțumim!'
        : null),
    formValues: formFeedback?.values || { verdict: 'spam', category: 'Telemarketing', comment: '' },
  });
}

publicRouter.get('/numar/:phone', searchRateLimiter, async (req: Request, res: Response) => {
  try {
    const rawParam = req.params['phone'] || '';
    const canonical = normalizeRomanianPhone(rawParam);
    if (!canonical) {
      res.status(404).render('error', {
        statusCode: 404,
        heading: 'Număr de telefon invalid',
        message: 'Nu am putut recunoaște formatul acestui număr. Încearcă o căutare din pagina principală.',
        seo: buildSeoMeta({
          req,
          path: req.path,
          title: 'Număr invalid – CineMaSunat',
          description: 'Număr de telefon nerecunoscut.',
          robots: 'noindex, nofollow',
          breadcrumbs: [{ name: 'Acasă', url: '/' }],
        }),
        activeNav: '',
      });
      return;
    }

    // 301 Redirect to canonical format if user visited e.g. /numar/+40722-123-456
    if (rawParam !== canonical) {
      res.redirect(301, `/numar/${canonical}`);
      return;
    }

    await renderPhonePage(req, res, canonical);
  } catch (error) {
    console.error('Phone page render failed:', error);
    res.status(500).render('error', {
      statusCode: 500,
      heading: 'Eroare la încărcarea numărului',
      message: 'A apărut o problemă temporară. Te rugăm să reîncerci.',
      seo: buildSeoMeta({
        req,
        path: req.path,
        title: 'Eroare – CineMaSunat',
        description: 'Eroare temporară.',
        robots: 'noindex, nofollow',
        breadcrumbs: [{ name: 'Acasă', url: '/' }],
      }),
      activeNav: '',
    });
  }
});

// ============================================================
// 4. POST /numar/:phone/raporteaza (fără cont, anti-spam + filtru)
// ============================================================
publicRouter.post('/numar/:phone/raporteaza', reportRateLimiter, async (req: Request, res: Response) => {
  const rawParam = req.params['phone'] || '';
  const canonical = normalizeRomanianPhone(rawParam);
  if (!canonical) {
    res.redirect(302, '/?eroare=invalid');
    return;
  }

  // Honeypot field check (auto-ban bot 2 hours + silent redirect)
  const honeypot = typeof req.body['website_url'] === 'string' ? req.body['website_url'].trim() : '';
  if (honeypot.length > 0) {
    const clientIp = getClientIp(req);
    void triggerAutoBan({
      ip: clientIp,
      rule: 'honeypot',
      reason: 'Bot detectat prin câmp capcană (honeypot) la formularul de raportare',
      path: req.path,
      method: 'POST',
      userAgent: (req.headers['user-agent'] || '').toString(),
      ttlSeconds: 2 * 3600,
    });
    res.redirect(303, `/numar/${canonical}?raportat=1`);
    return;
  }

  const verdictRaw = typeof req.body['verdict'] === 'string' ? req.body['verdict'].trim() : '';
  const categoryRaw = typeof req.body['category'] === 'string' ? req.body['category'].trim() : '';
  const commentRaw = typeof req.body['comment'] === 'string' ? req.body['comment'] : '';
  const botToken = typeof req.body['_bot_sig'] === 'string' ? req.body['_bot_sig'].trim() : '';
  const botJsProof = typeof req.body['_bot_js'] === 'string' ? req.body['_bot_js'].trim() : '';
  const turnstileToken =
    typeof req.body['cf-turnstile-response'] === 'string'
      ? req.body['cf-turnstile-response']
      : undefined;

  const formValues = { verdict: verdictRaw, category: categoryRaw, comment: commentRaw };

  try {
    const clientIp = getClientIp(req);
    const botCheck = verifyFormBotSubmission({
      purpose: 'report',
      token: botToken,
      jsProof: botJsProof,
      minSeconds: 1.5,
    });
    if (!botCheck.ok) {
      void recordBotEvent({
        ipHash: hashIpAddress(clientIp),
        ipMasked: maskIpAddress(clientIp),
        rule: botCheck.rule,
        path: req.path,
        method: 'POST',
        userAgent: (req.headers['user-agent'] || '').toString(),
      });
      await renderPhonePage(req, res, canonical, {
        error: botCheck.message,
        values: formValues,
      });
      return;
    }

    if (!VALID_VERDICTS.includes(verdictRaw as ReportVerdict)) {
      await renderPhonePage(req, res, canonical, {
        error: 'Te rugăm să selectezi un verdict valid (Sigur, Neutru, Spam sau Țeapă).',
        values: formValues,
      });
      return;
    }

    if (!(REPORT_CATEGORIES as readonly string[]).includes(categoryRaw)) {
      await renderPhonePage(req, res, canonical, {
        error: 'Te rugăm să selectezi o categorie din listă.',
        values: formValues,
      });
      return;
    }

    const turnstileOk = await verifyTurnstileToken(turnstileToken, clientIp);
    if (!turnstileOk) {
      await renderPhonePage(req, res, canonical, {
        error: 'Verificarea anti-bot Cloudflare Turnstile a eșuat. Te rugăm să încerci din nou.',
        values: formValues,
      });
      return;
    }

    const filterResult = validateAndFilterComment(commentRaw);
    if (!filterResult.valid) {
      await renderPhonePage(req, res, canonical, {
        error: filterResult.error,
        values: formValues,
      });
      return;
    }

    await createPhoneReport({
      canonicalPhone: canonical,
      verdict: verdictRaw as ReportVerdict,
      category: categoryRaw,
      comment: filterResult.sanitizedComment,
      ipHash: hashIpAddress(clientIp),
    });

    await cacheStore.invalidateKeys(HOMEPAGE_CACHE_KEY, LLMS_CACHE_KEY, RSS_CACHE_KEY);
    void notifyIndexNow([`/numar/${canonical}`, '/recente', '/top-spam', '/']);
    void notifyWebSubRss();
    res.redirect(303, `/numar/${canonical}?raportat=1#comentarii`);
  } catch (error) {
    const message =
      error instanceof Error ? error.message : 'Nu am putut salva raportarea. Încearcă din nou.';
    await renderPhonePage(req, res, canonical, {
      error: message,
      values: formValues,
    });
  }
});

// ============================================================
// 4b. Locator interactiv pe harta României (/locator)
// ============================================================
publicRouter.get('/locator', searchRateLimiter, async (req: Request, res: Response) => {
  try {
    const rawQuery = typeof req.query['q'] === 'string' ? req.query['q'].trim() : '';
    let locatedPhone: ReturnType<typeof parseRomanianPhone> = null;
    let locatedStats: {
      reportCount: number;
      searchCount: number;
      risk: ReturnType<typeof getRiskPresentation>;
    } | null = null;
    let queryError: string | null = null;

    if (rawQuery) {
      const parsed = parseRomanianPhone(rawQuery);
      if (!parsed) {
        queryError =
          'Formatul introdus nu pare un număr românesc valid. Încearcă ex: 0264 123 456 (Cluj), 021 229 0100 (București) sau 0722 123 456.';
      } else {
        locatedPhone = parsed;
        const record = await getPhoneRecordByCanonical(parsed.canonical);
        const reportCount = record?.reportCount ?? 0;
        locatedStats = {
          reportCount,
          searchCount: record?.searchCount ?? 0,
          risk: getRiskPresentation(record?.riskLabel ?? 'neutru', record?.riskScore ?? 0, reportCount),
        };
      }
    }

    let countyHeatmap = await cacheStore.getJson<Awaited<ReturnType<typeof getCountySpamHeatmap>>>(
      'cache:county-heatmap:v1',
    );
    if (!countyHeatmap) {
      countyHeatmap = await getCountySpamHeatmap();
      await cacheStore.setJson('cache:county-heatmap:v1', countyHeatmap, 60);
    }

    const seo = buildSeoMeta({
      req,
      path: '/locator',
      title: locatedPhone
        ? `Locator ${locatedPhone.display} (${locatedPhone.location.label}) – Hartă Numere România`
        : 'Locator Număr de Telefon pe Hartă România – Județ, Rețea și Hartă Spam',
      description:
        'Localizează pe harta României orice număr de telefon fix sau mobil după prefix ANCOM. Vezi județul, orașul, operatorul inițial și harta raportărilor spam.',
      robots: rawQuery ? 'noindex, follow' : 'index, follow',
      breadcrumbs: [
        { name: 'Acasă', url: '/' },
        { name: 'Locator hartă', url: '/locator' },
      ],
      pageType: 'WebPage',
      webApp: {
        name: 'Locator Număr de Telefon pe Harta României – CineMaSunat',
        description:
          'Instrument gratuit de localizare pe hartă a prefixelor telefonice din România (41 județe + București/Ilfov) și heatmap comunitar anti-spam.',
        url: '/locator',
      },
    });

    res.render('locator', {
      seo,
      activeNav: 'locator',
      useLeaflet: true,
      rawQuery,
      queryError,
      locatedPhone,
      locatedStats,
      countyHeatmap,
      allCounties: ROMANIA_COUNTY_PREFIXES,
    });
  } catch (error) {
    console.error('Locator page failed:', error);
    res.status(500).render('error', {
      statusCode: 500,
      heading: 'Eroare la încărcarea locatorului',
      message: 'Nu am putut încărca harta momentan. Încearcă din nou.',
      seo: buildSeoMeta({
        req,
        path: '/locator',
        title: 'Eroare – CineMaSunat',
        description: 'Eroare temporară.',
        robots: 'noindex, nofollow',
        breadcrumbs: [{ name: 'Acasă', url: '/' }],
      }),
      activeNav: 'locator',
    });
  }
});

// ============================================================
// 5b. Pagini personalizate CMS (/pagina/:slug)
// ============================================================
publicRouter.get('/pagina/:slug', publicPageRateLimiter, async (req: Request, res: Response) => {
  const slug = (req.params['slug'] || '').trim().toLowerCase();
  if (!slug || !/^[a-z0-9-]+$/.test(slug)) {
    res.status(404).render('error', {
      statusCode: 404,
      heading: 'Pagina nu a fost găsită',
      message: 'Pagina solicitată nu există.',
      seo: buildSeoMeta({
        req,
        path: req.path,
        title: 'Pagină inexistentă – CineMaSunat',
        description: 'Pagina solicitată nu a fost găsită.',
        robots: 'noindex, nofollow',
        breadcrumbs: [{ name: 'Acasă', url: '/' }],
      }),
      activeNav: '',
    });
    return;
  }

  try {
    const page = await getPublishedCustomPageBySlug(slug);
    if (!page) {
      res.status(404).render('error', {
        statusCode: 404,
        heading: 'Pagina nu a fost găsită',
        message: 'Această pagină nu există sau nu este publicată momentan.',
        seo: buildSeoMeta({
          req,
          path: req.path,
          title: 'Pagină inexistentă – CineMaSunat',
          description: 'Pagina solicitată nu a fost găsită.',
          robots: 'noindex, nofollow',
          breadcrumbs: [{ name: 'Acasă', url: '/' }],
        }),
        activeNav: '',
      });
      return;
    }

    const renderedHtml = renderSafeMarkdown(page.content);
    const description =
      page.metaDescription ||
      page.content
        .replace(/[#*_`>\[\]()-]+/g, ' ')
        .replace(/\s+/g, ' ')
        .trim()
        .slice(0, 160);

    const seo = buildSeoMeta({
      req,
      path: `/pagina/${page.slug}`,
      title: `${page.title} – CineMaSunat`,
      description,
      robots: 'index, follow',
      breadcrumbs: [
        { name: 'Acasă', url: '/' },
        { name: page.title, url: `/pagina/${page.slug}` },
      ],
      pageType: 'WebPage',
    });

    res.render('custom-page', {
      seo,
      activeNav: `page:${page.slug}`,
      page,
      renderedHtml,
      updatedDateRo: formatDateRo(page.updatedAt),
    });
  } catch (error) {
    console.error('Custom page render failed:', error);
    res.status(500).render('error', {
      statusCode: 500,
      heading: 'Eroare temporară',
      message: 'Nu am putut încărca pagina solicitată.',
      seo: buildSeoMeta({
        req,
        path: req.path,
        title: 'Eroare – CineMaSunat',
        description: 'Eroare temporară.',
        robots: 'noindex, nofollow',
        breadcrumbs: [{ name: 'Acasă', url: '/' }],
      }),
      activeNav: '',
    });
  }
});

// ============================================================
// 5. Pagini secundare SEO: /top-spam, /recente, /prefixe, /sterge-numar
// ============================================================
publicRouter.get('/top-spam', publicPageRateLimiter, async (req: Request, res: Response) => {
  try {
    const items = await getTopSpamNumbers(50, 0);
    const seo = buildSeoMeta({
      req,
      path: '/top-spam',
      title: 'Top Numere Spam și Țeapă România – Cele mai raportate numere',
      description:
        'Lista actualizată a celor mai raportate numere de telefon spam, telemarketing și tentative de țeapă din România, ordonate după numărul de semnalări.',
      robots: 'index, follow',
      breadcrumbs: [
        { name: 'Acasă', url: '/' },
        { name: 'Top spam', url: '/top-spam' },
      ],
      pageType: 'CollectionPage',
      itemList: {
        name: 'Top Numere Spam și Țeapă România',
        items: items.slice(0, 20).map((it) => ({
          name: `${it.displayPhone} (${it.riskScore}% risc · ${it.reportCount} raportări)`,
          url: `/numar/${it.phone}`,
        })),
      },
    });

    res.render('top-spam', {
      seo,
      activeNav: 'top-spam',
      items: items.map((item, index) => ({
        ...item,
        rank: index + 1,
        risk: getRiskPresentation(item.riskLabel, item.riskScore, item.reportCount),
        relativeDate: formatRelativeRo(item.lastReportedAt),
      })),
    });
  } catch (error) {
    console.error('Top spam page failed:', error);
    res.status(500).render('error', {
      statusCode: 500,
      heading: 'Eroare temporară',
      message: 'Nu am putut încărca lista top spam.',
      seo: buildSeoMeta({
        req,
        path: '/top-spam',
        title: 'Eroare – CineMaSunat',
        description: 'Eroare temporară.',
        robots: 'noindex, nofollow',
        breadcrumbs: [{ name: 'Acasă', url: '/' }],
      }),
      activeNav: 'top-spam',
    });
  }
});

publicRouter.get('/in-asteptare', publicPageRateLimiter, async (req: Request, res: Response) => {
  try {
    const pageRaw = Number(req.query['pagina']);
    const page = Number.isInteger(pageRaw) && pageRaw > 0 ? pageRaw : 1;
    const perPage = 100;
    const { items, total } = await getPendingNumbersList(perPage, (page - 1) * perPage);
    const totalPages = Math.max(1, Math.ceil(total / perPage));

    const seo = buildSeoMeta({
      req,
      path: '/in-asteptare',
      title: 'Numere în așteptarea primei evaluări – CineMaSunat',
      description:
        'Listă de numere de telefon din România care încă nu au comentarii aprobate. Alege un număr de la care ai primit apel și lasă prima evaluare.',
      robots: 'noindex, follow',
      breadcrumbs: [
        { name: 'Acasă', url: '/' },
        { name: 'În așteptarea evaluării', url: '/in-asteptare' },
      ],
      pageType: 'CollectionPage',
    });

    res.render('pending', {
      seo,
      activeNav: '',
      total,
      page,
      totalPages,
      items: items.map((p, idx) => ({
        ...p,
        rank: (page - 1) * perPage + idx + 1,
        typeLabel: getTypeLabel((p.numberType as PhoneNumberType) || 'fix'),
      })),
    });
  } catch (error) {
    console.error('Pending numbers page failed:', error);
    res.status(500).render('error', {
      statusCode: 500,
      heading: 'Eroare temporară',
      message: 'Nu am putut încărca lista de numere.',
      seo: buildSeoMeta({
        req,
        path: '/in-asteptare',
        title: 'Eroare – CineMaSunat',
        description: 'Eroare temporară.',
        robots: 'noindex, nofollow',
        breadcrumbs: [{ name: 'Acasă', url: '/' }],
      }),
      activeNav: '',
    });
  }
});

publicRouter.get('/recente', publicPageRateLimiter, async (req: Request, res: Response) => {
  try {
    const items = await getRecentReportsList(40, 0);
    const seo = buildSeoMeta({
      req,
      path: '/recente',
      title: 'Ultimele Raportări de Numere Necunoscute – CineMaSunat',
      description:
        'Vezi cele mai recente comentarii și avertismente adăugate de utilizatori din România despre apeluri necunoscute, curieri, bănci și tentative de phishing.',
      robots: 'index, follow',
      breadcrumbs: [
        { name: 'Acasă', url: '/' },
        { name: 'Recente', url: '/recente' },
      ],
      pageType: 'CollectionPage',
    });

    res.render('recent', {
      seo,
      activeNav: 'recente',
      items: items.map((item) => ({
        ...item,
        verdictLabel: getVerdictLabel(item.verdict),
        verdictTextClass: getVerdictTextClass(item.verdict),
        relativeDate: formatRelativeRo(item.createdAt),
        fullDate: formatDateRo(item.createdAt),
      })),
    });
  } catch (error) {
    console.error('Recent page failed:', error);
    res.status(500).render('error', {
      statusCode: 500,
      heading: 'Eroare temporară',
      message: 'Nu am putut încărca raportările recente.',
      seo: buildSeoMeta({
        req,
        path: '/recente',
        title: 'Eroare – CineMaSunat',
        description: 'Eroare temporară.',
        robots: 'noindex, nofollow',
        breadcrumbs: [{ name: 'Acasă', url: '/' }],
      }),
      activeNav: 'recente',
    });
  }
});

publicRouter.get('/prefixe', publicPageRateLimiter, (req: Request, res: Response) => {
  const seo = buildSeoMeta({
    req,
    path: '/prefixe',
    title: 'Prefixe Telefonice România – Județe (02xx / 03xx) și Operatori Mobili',
    description:
      'Ghid complet al prefixelor telefonice din România: toate cele 41 de județe și București (021, 031, 0264 Cluj etc.), rețele mobile (07xx), VoIP (037x) și TelVerde (0800).',
    robots: 'index, follow',
    breadcrumbs: [
      { name: 'Acasă', url: '/' },
      { name: 'Prefixe România', url: '/prefixe' },
    ],
    pageType: 'WebPage',
  });

  res.render('prefixes', {
    seo,
    activeNav: 'prefixe',
    counties: ROMANIA_COUNTY_PREFIXES,
    mobiles: ROMANIA_MOBILE_PREFIXES,
    specials: ROMANIA_SPECIAL_PREFIXES,
  });
});

// ============================================================
// 5c. Utilitare Anti-Spam & SEO:
//     /blocheaza-spam (+ /lista.vcf), /verifica-sms,
//     /prefixe-internationale (+ /prefix-tara/:code),
//     /numere-oficiale, /raporteaza-frauda, /alerte-tepe
// ============================================================
publicRouter.get('/blocheaza-spam', publicPageRateLimiter, async (req: Request, res: Response) => {
  try {
    const [allDangerous, onlyScam] = await Promise.all([
      getDangerousPhonesForVcard('all', 100),
      getDangerousPhonesForVcard('teapa', 100),
    ]);

    const faqs = [
      {
        question: 'Cum blochez toate numerele de spam din România fără să instalez Truecaller?',
        answer:
          'Descarci fișierul gratuit vCard (.vcf) de pe această pagină, îl imporți ca un singur contact în agenda telefonului („⛔ Spam & Țepe România – CineMaSunat”), apoi deschizi contactul și apeși „Blochează contactul”. Nu îți cerem acces la agendă și nu instalăm nicio aplicație.',
      },
      {
        question: 'Funcționează lista de blocare .vcf atât pe Android, cât și pe iPhone (iOS)?',
        answer:
          'Da. Formatul standard vCard 3.0 cu numere în format internațional (+40...) este nativ recunoscut atât de Android (Google Contacts / Samsung Contacts), cât și de iPhone (iOS Contacts).',
      },
      {
        question: 'Cât de des se actualizează lista de numere spam și țeapă?',
        answer:
          'Fișierul .vcf este generat dinamic din baza de date live CineMaSunat pe baza celor mai raportate numere confirmate ca Spam sau Țeapă. Poți reveni lunar pentru a actualiza contactul.',
      },
    ];

    const seo = buildSeoMeta({
      req,
      path: '/blocheaza-spam',
      title: 'Blochează Spam & Țepe România (Listă .vcf Gratuită) – Fără Truecaller',
      description:
        'Descarcă gratuit fișierul vCard (.vcf) cu cele mai raportate numere spam și țeapă din România și blochează-le în 10 secunde pe Android sau iPhone, fără aplicații care îți accesează agenda.',
      robots: 'index, follow',
      breadcrumbs: [
        { name: 'Acasă', url: '/' },
        { name: 'Blochează spam (.vcf)', url: '/blocheaza-spam' },
      ],
      pageType: 'WebPage',
      faq: faqs,
      webApp: {
        name: 'Generator Listă Blocare Spam & Țepe România (.vcf)',
        description:
          'Generează și descarcă gratuit un fișier vCard (.vcf) cu cele mai raportate numere spam și țeapă din România pentru blocare nativă pe Android și iPhone.',
        url: '/blocheaza-spam',
      },
      howTo: {
        name: 'Cum blochezi numerele de spam și țeapă din România în 10 secunde (Android & iPhone)',
        description: 'Ghid în 3 pași pentru importul și blocarea contactului anti-spam .vcf fără aplicații externe.',
        steps: [
          {
            name: 'Descarcă lista gratuită vCard (.vcf)',
            text: 'Apasă butonul „Descarcă Lista Completă Spam & Țepe” pentru a salva fișierul CineMaSunat-Lista-Spam-Romania.vcf pe telefon.',
          },
          {
            name: 'Importă contactul în agenda telefonului',
            text: 'Deschide fișierul .vcf descărcat pe Android (Google Contacts / Samsung) sau iPhone (Safari → Salvați contact nou) pentru a crea un singur contact cu toate numerele.',
          },
          {
            name: 'Blochează contactul',
            text: 'Deschide contactul „⛔ Spam & Țepe România (CineMaSunat)” și apasă opțiunea „Blochează numerele / Blocați acest apelant”.',
          },
        ],
      },
    });

    res.render('block-spam', {
      seo,
      activeNav: 'block-spam',
      allCount: allDangerous.length,
      scamCount: onlyScam.length,
      previewItems: allDangerous.slice(0, 20).map((item) => ({
        ...item,
        risk: getRiskPresentation(item.riskLabel, item.riskScore, item.reportCount),
      })),
      faqs,
    });
  } catch (error) {
    console.error('Block spam page failed:', error);
    res.status(500).render('error', {
      statusCode: 500,
      heading: 'Eroare temporară',
      message: 'Nu am putut încărca pagina de blocare spam.',
      seo: buildSeoMeta({
        req,
        path: '/blocheaza-spam',
        title: 'Eroare – CineMaSunat',
        description: 'Eroare temporară.',
        robots: 'noindex, nofollow',
        breadcrumbs: [{ name: 'Acasă', url: '/' }],
      }),
      activeNav: 'utilitare',
    });
  }
});

publicRouter.get('/blocheaza-spam/lista.vcf', searchRateLimiter, async (req: Request, res: Response) => {
  try {
    const filterParam = req.query['filtru'] === 'teapa' ? 'teapa' : 'all';
    const items = await getDangerousPhonesForVcard(filterParam, 100);
    const contactName =
      filterParam === 'teapa'
        ? '⛔ Țepe România (CineMaSunat)'
        : '⛔ Spam & Țepe România (CineMaSunat)';
    const fileName =
      filterParam === 'teapa'
        ? 'CineMaSunat-Tepe-Romania.vcf'
        : 'CineMaSunat-Lista-Spam-Romania.vcf';
    const baseUrl = getBaseUrl(req);
    const todayStr = new Date().toISOString().slice(0, 10);

    const lines: string[] = [
      'BEGIN:VCARD',
      'VERSION:3.0',
      `FN:${contactName}`,
      `N:CineMaSunat;${filterParam === 'teapa' ? 'Tepe Romania' : 'Spam & Tepe Romania'};;;`,
      'ORG:CineMaSunat.online Anti-Spam',
      `NOTE:Lista automata cu ${items.length} numere raportate (${todayStr}) generata de ${baseUrl}/blocheaza-spam. Deschide acest contact si apasa Blocheaza pentru a respinge apelurile.`,
    ];

    for (const item of items) {
      const digits = item.phone.replace(/\D+/g, '');
      const intl = digits.startsWith('0') && (digits.length === 10 || digits.length === 7)
        ? `+40${digits.slice(1)}`
        : digits;
      if (intl) {
        lines.push(`TEL;TYPE=CELL:${intl}`);
      }
    }

    lines.push(`URL:${baseUrl}/blocheaza-spam`, `REV:${new Date().toISOString()}`, 'END:VCARD', '');

    res.setHeader('Content-Type', 'text/vcard; charset=utf-8');
    res.setHeader('Content-Disposition', `attachment; filename="${fileName}"`);
    res.setHeader('Cache-Control', 'public, max-age=300');
    res.send(lines.join('\r\n'));
  } catch (error) {
    console.error('vCard generation failed:', error);
    res.status(500).setHeader('Content-Type', 'text/plain; charset=utf-8').send('Eroare la generarea listei vCard.');
  }
});

publicRouter.get('/verifica-sms', publicPageRateLimiter, (req: Request, res: Response) => {
  const faqs = [
    {
      question: 'Se salvează mesajul meu SMS sau WhatsApp pe serverele CineMaSunat?',
      answer:
        'Nu. Analiza este realizată instant în memorie, fără a salva sau loga textul introdus de tine. Verificăm doar tiparele de phishing, structura link-urilor și eventualele numere de telefon românești prezente în baza publică CineMaSunat.',
    },
    {
      question: 'Cum recunosc un SMS fals de la Poșta Română, FAN Courier sau Sameday?',
      answer:
        'Curierii reali din România nu trimit mesaje de pe numere mobile necunoscute cerând „plata unei taxe de 9–12 lei pentru adresă incompletă” pe domenii dubioase (.xyz, .top, .shop, .click) sau link-uri scurtate.',
    },
    {
      question: 'Ce fac dacă am dat deja click pe un link de phishing?',
      answer:
        'Dacă doar ai deschis pagina fără să introduci date, închide-o imediat. Dacă ai introdus date de card, blochează cardul din aplicația băncii și sună imediat la bancă + DNSC (1911). Dacă ai introdus un cod WhatsApp, deconectează imediat dispozitivele necunoscute din Setări.',
    },
  ];

  const seo = buildSeoMeta({
    req,
    path: '/verifica-sms',
    title: 'Verificator SMS & Link-uri Țeapă România – Detector Phishing Gratuit',
    description:
      'Verifică gratuit dacă un SMS, mesaj WhatsApp sau link primit este o tentativă de țeapă / phishing (fals curier, falsă bancă, ANAF, „votează copilul”). 100% privat, fără stocare.',
    robots: 'index, follow',
    breadcrumbs: [
      { name: 'Acasă', url: '/' },
      { name: 'Verificator SMS & Link-uri', url: '/verifica-sms' },
    ],
    pageType: 'WebPage',
    faq: faqs,
    webApp: {
      name: 'Verificator SMS, WhatsApp & Link-uri Țeapă România',
      description:
        'Analizor gratuit și privat pentru detectarea mesajelor phishing (fals curier, falsă bancă, Ghișeul.ro, ANAF, WhatsApp „votează copilul”) și verificarea numerelor din text.',
      url: '/verifica-sms',
    },
  });

  res.render('verify-sms', {
    seo,
    activeNav: 'verify-sms',
    faqs,
  });
});

publicRouter.get('/prefixe-internationale', publicPageRateLimiter, (req: Request, res: Response) => {
  const rawQuery = typeof req.query['q'] === 'string' ? req.query['q'].trim() : '';
  const lookup = rawQuery ? lookupInternationalPrefix(rawQuery) : null;

  const faqs = [
    {
      question: 'Ce este un apel de tip Wangiri („ping call”) din străinătate?',
      answer:
        'Wangiri este o fraudă telefonică în care telefonul sună 1–2 secunde de pe un număr străin (+216, +234, +252, +375 etc.) și se închide imediat, ca să te determine să suni înapoi la un tarif internațional foarte mare.',
    },
    {
      question: 'De ce primesc apeluri sau mesaje WhatsApp cu +44, +31, +62 sau +91?',
      answer:
        'Aceste prefixe (Marea Britanie, Olanda, Indonezia, India) sunt frecvent folosite în campanii automate de spam, oferte false de joburi remote („task scam”) sau investiții crypto. Nu răspunde și blochează numărul.',
    },
  ];

  const seo = buildSeoMeta({
    req,
    path: '/prefixe-internationale',
    title: 'Prefixe Internaționale – Ce țară m-a sunat? (+44, +49, +31, +216) & Risc Wangiri',
    description:
      'Află imediat ce țară are prefixul internațional care te-a sunat (+44, +49, +31, +39, +34, +216, +373 etc.) și verifică nivelul de risc pentru apeluri Wangiri / spam din străinătate.',
    robots: rawQuery ? 'noindex, follow' : 'index, follow',
    breadcrumbs: [
      { name: 'Acasă', url: '/' },
      { name: 'Prefixe România', url: '/prefixe' },
      { name: 'Prefixe internaționale', url: '/prefixe-internationale' },
    ],
    pageType: 'WebPage',
    faq: faqs,
    webApp: {
      name: 'Verificator Prefixe Internaționale & Risc Wangiri',
      description:
        'Identifică instant țara de origine pentru orice prefix internațional (+44, +49, +31, +216, +62 etc.) și verifică riscul de apeluri Wangiri sau spam WhatsApp.',
      url: '/prefixe-internationale',
    },
  });

  res.render('international-prefixes', {
    seo,
    activeNav: 'intl-prefixes',
    rawQuery,
    lookup,
    prefixes: INTERNATIONAL_PREFIXES,
    faqs,
  });
});

publicRouter.get('/prefix-tara/:code', publicPageRateLimiter, (req: Request, res: Response) => {
  const rawCode = (req.params['code'] || '').replace(/^\+/, '').replace(/^00/, '').replace(/\D+/g, '');
  const entry = getInternationalPrefixByCode(rawCode);
  if (!entry) {
    res.status(404).render('error', {
      statusCode: 404,
      heading: 'Prefix internațional necunoscut',
      message: 'Nu am găsit acest prefix de țară în catalog. Încearcă căutarea din lista completă de prefixe internaționale.',
      seo: buildSeoMeta({
        req,
        path: req.path,
        title: 'Prefix internațional necunoscut – CineMaSunat',
        description: 'Prefix internațional necunoscut.',
        robots: 'noindex, nofollow',
        breadcrumbs: [
          { name: 'Acasă', url: '/' },
          { name: 'Prefixe internaționale', url: '/prefixe-internationale' },
        ],
      }),
      activeNav: 'utilitare',
    });
    return;
  }

  const related = INTERNATIONAL_PREFIXES.filter((p) => p.code !== entry.code && p.region === entry.region).slice(0, 6);
  const faqs = [
    {
      question: `Ce țară are prefixul telefonic ${entry.displayCode} (00${entry.code})?`,
      answer: `Prefixul internațional ${entry.displayCode} (sau 00${entry.code}) aparține țării ${entry.countryRo} (${entry.region}, fus orar ${entry.utcOffset}).`,
    },
    {
      question: `Este sigur să sun înapoi un număr necunoscut cu ${entry.displayCode}?`,
      answer:
        entry.wangiriRisk === 'ridicat'
          ? `Nu este recomandat. Prefixul ${entry.displayCode} are risc ridicat de apeluri nesolicitate, spam sau Wangiri (costuri mari la apelare inversă). Sună înapoi doar dacă recunoști persoana sau compania.`
          : `Dacă nu aștepți un apel din ${entry.countryRo} și numărul nu îți este cunoscut, evită să suni înapoi pentru a preveni costurile internaționale inutile sau apelurile spam.`,
    },
  ];

  const seo = buildSeoMeta({
    req,
    path: `/prefix-tara/${entry.code}`,
    title: `Prefix ${entry.displayCode} (00${entry.code}) – Ce țară este? ${entry.countryRo} & Risc Apeluri`,
    description: `Prefixul ${entry.displayCode} (00${entry.code}) aparține de ${entry.countryRo} (${entry.region}). Vezi nivelul de risc Wangiri/spam, fusul orar și recomandările de siguranță.`,
    robots: 'index, follow',
    breadcrumbs: [
      { name: 'Acasă', url: '/' },
      { name: 'Prefixe internaționale', url: '/prefixe-internationale' },
      { name: `${entry.displayCode} ${entry.countryRo}`, url: `/prefix-tara/${entry.code}` },
    ],
    pageType: 'WebPage',
    faq: faqs,
  });

  res.render('international-prefix-detail', {
    seo,
    activeNav: 'intl-prefixes',
    entry,
    related,
    faqs,
  });
});

publicRouter.get('/numere-oficiale', publicPageRateLimiter, (req: Request, res: Response) => {
  const seo = buildSeoMeta({
    req,
    path: '/numere-oficiale',
    title: 'Numere Oficiale Verificate România – Bănci, Curieri, Telecom, Urgențe (DNSC 1911)',
    description:
      'Director complet cu numerele oficiale de relații clienți din România: bănci (BT, BCR, ING, Raiffeisen, CEC, Salt Bank), curieri (FAN, Sameday, Cargus, DPD, Poșta), telecom, energie și urgențe.',
    robots: 'index, follow',
    breadcrumbs: [
      { name: 'Acasă', url: '/' },
      { name: 'Numere oficiale România', url: '/numere-oficiale' },
    ],
    pageType: 'CollectionPage',
    itemList: {
      name: 'Numere Oficiale Verificate România (Bănci, Curieri, Telecom, Urgențe, Sănătate)',
      items: OFFICIAL_NUMBERS.map((o) => ({
        name: `${o.name} – ${o.displayPhone}`,
        url: `/numar/${o.canonicalPhone}`,
      })),
    },
  });

  res.render('official-numbers', {
    seo,
    activeNav: 'official-numbers',
    categories: OFFICIAL_CATEGORIES,
    entries: OFFICIAL_NUMBERS,
  });
});

publicRouter.get('/raporteaza-frauda', publicPageRateLimiter, (req: Request, res: Response) => {
  const prefillPhone = typeof req.query['numar'] === 'string' ? req.query['numar'].trim().slice(0, 30) : '';
  const faqs = [
    {
      question: 'Unde reclam o tentativă de fraudă telefonică sau SMS phishing în România?',
      answer:
        'Incidentele cibernetice și tentativele de phishing se raportează la DNSC (telefon 1911 sau formularul oficial al Directoratului). Dacă ai suferit un prejudiciu financiar, depune plângere și la Poliția Română și contactează imediat banca.',
    },
    {
      question: 'Unde reclam apelurile comerciale (telemarketing) insistente fără acordul meu?',
      answer:
        'Apelurile comerciale nesolicitate fără consimțământ pot fi reclamate la operatorul tău telecom și la ANSPDCP (Autoritatea Națională de Supraveghere a Prelucrării Datelor cu Caracter Personal) în baza GDPR.',
    },
    {
      question: 'Se salvează datele completate în generatorul de sesizare?',
      answer:
        'Nu. Textul sesizării este generat 100% local în browserul tău și nu este trimis sau salvat pe serverele CineMaSunat.',
    },
  ];

  const seo = buildSeoMeta({
    req,
    path: '/raporteaza-frauda',
    title: 'Generator Sesizare Fraudă Telefonică & Spam GDPR (DNSC 1911, Poliție, ANSPDCP)',
    description:
      'Generează rapid în browser un model complet de sesizare pentru DNSC (1911), Poliția Română, ANSPDCP (telemarketing ilegal) sau operatorul telecom + checklist de urgență în primele 5 minute.',
    robots: 'index, follow',
    breadcrumbs: [
      { name: 'Acasă', url: '/' },
      { name: 'Raportează fraudă (Generator)', url: '/raporteaza-frauda' },
    ],
    pageType: 'WebPage',
    faq: faqs,
    webApp: {
      name: 'Generator Sesizare Fraudă Telefonică & GDPR (DNSC 1911 / Poliție / ANSPDCP)',
      description:
        'Creează gratuit și 100% local în browser modele de sesizare pentru DNSC (1911), Poliția Română, ANSPDCP (telemarketing ilegal GDPR) sau operatorul telecom.',
      url: '/raporteaza-frauda',
    },
  });

  res.render('report-fraud', {
    seo,
    activeNav: 'report-fraud',
    prefillPhone,
    faqs,
  });
});

publicRouter.get('/alerte-tepe', publicPageRateLimiter, async (req: Request, res: Response) => {
  try {
    const recentDangerous = await getRecentDangerousReportsForAlerts(100);

    // Match real reported numbers from DB to each active Romanian scam scenario
    const enrichedScenarios = SCAM_SCENARIOS.map((sc) => {
      const matchedMap = new Map<
        string,
        { phone: string; displayPhone: string; riskScore: number; reportCount: number }
      >();

      for (const rep of recentDangerous) {
        if (matchedMap.has(rep.phone)) continue;
        const haystack = `${rep.comment} ${rep.category}`.toLowerCase();
        const hits = sc.matchKeywords.some((kw) => haystack.includes(kw.toLowerCase()));
        if (hits) {
          matchedMap.set(rep.phone, {
            phone: rep.phone,
            displayPhone: rep.displayPhone,
            riskScore: rep.riskScore,
            reportCount: rep.reportCount,
          });
        }
        if (matchedMap.size >= 6) break;
      }

      return {
        ...sc,
        matchedPhones: Array.from(matchedMap.values()),
      };
    });

    const seo = buildSeoMeta({
      req,
      path: '/alerte-tepe',
      title: 'Alerte Țepe Telefonice Active în România – Metode de Fraudă & Numere Raportate',
      description:
        'Cele mai active scenarii de fraudă telefonică și SMS în România: metoda Polițistul, fals ANAF, fals BT Pay / Revolut, fals curier, WhatsApp „votează copilul” — cu numere reale raportate.',
      robots: 'index, follow',
      breadcrumbs: [
        { name: 'Acasă', url: '/' },
        { name: 'Alerte țepe active', url: '/alerte-tepe' },
      ],
      pageType: 'CollectionPage',
      itemList: {
        name: 'Alerte Țepe Telefonice și SMS Active în România',
        items: SCAM_SCENARIOS.map((sc) => ({
          name: sc.title,
          url: `/alerte-tepe#${sc.slug}`,
        })),
      },
    });

    res.render('scam-alerts', {
      seo,
      activeNav: 'scam-alerts',
      scenarios: enrichedScenarios,
    });
  } catch (error) {
    console.error('Scam alerts hub failed:', error);
    res.status(500).render('error', {
      statusCode: 500,
      heading: 'Eroare temporară',
      message: 'Nu am putut încărca alertele de fraudă.',
      seo: buildSeoMeta({
        req,
        path: '/alerte-tepe',
        title: 'Eroare – CineMaSunat',
        description: 'Eroare temporară.',
        robots: 'noindex, nofollow',
        breadcrumbs: [{ name: 'Acasă', url: '/' }],
      }),
      activeNav: 'utilitare',
    });
  }
});

publicRouter.get('/sterge-numar', publicPageRateLimiter, (req: Request, res: Response) => {
  const prefillPhone = typeof req.query['numar'] === 'string' ? req.query['numar'].trim() : '';
  const seo = buildSeoMeta({
    req,
    path: '/sterge-numar',
    title: 'Solicitare Ștergere Număr Personal (GDPR) – CineMaSunat',
    description:
      'Formular oficial GDPR (Art. 17 – Dreptul la ștergere) pentru solicitarea eliminării unui număr de telefon personal din platforma CineMaSunat.',
    robots: 'index, follow',
    breadcrumbs: [
      { name: 'Acasă', url: '/' },
      { name: 'Șterge număr (GDPR)', url: '/sterge-numar' },
    ],
    pageType: 'WebPage',
  });

  res.render('remove-number', {
    seo,
    activeNav: 'sterge-numar',
    botToken: createFormBotToken('gdpr'),
    contactEmail: process.env['CONTACT_EMAIL']?.trim() || 'contact@cinemasunat.online',
    turnstileEnabled: isTurnstileEnabled(),
    turnstileSiteKey: getTurnstileSiteKey(),
    formError: null,
    formSuccess:
      req.query['trimis'] === '1'
        ? 'Solicitarea ta GDPR a fost înregistrată. O vom analiza și procesa în cel mai scurt timp posibil (de regulă în 24–72 de ore).'
        : null,
    formValues: {
      phone: prefillPhone,
      requesterName: '',
      requesterEmail: '',
      reason: '',
    },
  });
});

publicRouter.post('/sterge-numar', gdprRateLimiter, async (req: Request, res: Response) => {
  const honeypot = typeof req.body['company_fax'] === 'string' ? req.body['company_fax'].trim() : '';
  if (honeypot.length > 0) {
    const clientIp = getClientIp(req);
    void triggerAutoBan({
      ip: clientIp,
      rule: 'honeypot',
      reason: 'Bot detectat prin honeypot la formularul GDPR',
      path: req.path,
      method: 'POST',
      userAgent: (req.headers['user-agent'] || '').toString(),
      ttlSeconds: 2 * 3600,
    });
    res.redirect(303, '/sterge-numar?trimis=1');
    return;
  }

  const phoneRaw = typeof req.body['phone'] === 'string' ? req.body['phone'].trim() : '';
  const requesterName =
    typeof req.body['requesterName'] === 'string' ? req.body['requesterName'].trim() : '';
  const requesterEmail =
    typeof req.body['requesterEmail'] === 'string' ? req.body['requesterEmail'].trim() : '';
  const reason = typeof req.body['reason'] === 'string' ? req.body['reason'].trim() : '';
  const botToken = typeof req.body['_bot_sig'] === 'string' ? req.body['_bot_sig'].trim() : '';
  const botJsProof = typeof req.body['_bot_js'] === 'string' ? req.body['_bot_js'].trim() : '';
  const turnstileToken =
    typeof req.body['cf-turnstile-response'] === 'string'
      ? req.body['cf-turnstile-response']
      : undefined;

  const renderFormError = (errorText: string) => {
    const seo = buildSeoMeta({
      req,
      path: '/sterge-numar',
      title: 'Solicitare Ștergere Număr Personal (GDPR) – CineMaSunat',
      description: 'Formular oficial GDPR pentru ștergerea unui număr personal.',
      robots: 'index, follow',
      breadcrumbs: [
        { name: 'Acasă', url: '/' },
        { name: 'Șterge număr (GDPR)', url: '/sterge-numar' },
      ],
    });
    res.status(400).render('remove-number', {
      seo,
      activeNav: 'sterge-numar',
      botToken: createFormBotToken('gdpr'),
      contactEmail: process.env['CONTACT_EMAIL']?.trim() || 'contact@cinemasunat.online',
      turnstileEnabled: isTurnstileEnabled(),
      turnstileSiteKey: getTurnstileSiteKey(),
      formError: errorText,
      formSuccess: null,
      formValues: { phone: phoneRaw, requesterName, requesterEmail, reason },
    });
  };

  const clientIp = getClientIp(req);
  const botCheck = verifyFormBotSubmission({
    purpose: 'gdpr',
    token: botToken,
    jsProof: botJsProof,
    minSeconds: 1.5,
  });
  if (!botCheck.ok) {
    void recordBotEvent({
      ipHash: hashIpAddress(clientIp),
      ipMasked: maskIpAddress(clientIp),
      rule: botCheck.rule,
      path: req.path,
      method: 'POST',
      userAgent: (req.headers['user-agent'] || '').toString(),
    });
    renderFormError(botCheck.message);
    return;
  }

  const canonical = normalizeRomanianPhone(phoneRaw);
  if (!canonical) {
    renderFormError('Te rugăm să introduci un număr de telefon românesc valid (ex: 07xx xxx xxx).');
    return;
  }
  if (requesterName.length < 3 || requesterName.length > 120) {
    renderFormError('Te rugăm să introduci numele complet (între 3 și 120 de caractere).');
    return;
  }
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(requesterEmail) || requesterEmail.length > 160) {
    renderFormError('Te rugăm să introduci o adresă de email validă pentru confirmare.');
    return;
  }
  if (reason.length < 15 || reason.length > 1000) {
    renderFormError('Te rugăm să descrii motivul solicitării (între 15 și 1000 de caractere).');
    return;
  }

  const turnstileOk = await verifyTurnstileToken(turnstileToken, clientIp);
  if (!turnstileOk) {
    renderFormError('Verificarea anti-bot a eșuat. Te rugăm să încerci din nou.');
    return;
  }

  try {
    await createRemovalRequest({
      phone: canonical,
      requesterName,
      requesterEmail,
      reason,
      ipHash: hashIpAddress(clientIp),
    });
    res.redirect(303, '/sterge-numar?trimis=1');
  } catch (error) {
    console.error('GDPR submit failed:', error);
    renderFormError('Nu am putut înregistra solicitarea. Te rugăm să încerci din nou.');
  }
});

// ============================================================
// 5d. Comunitate & Utilitare Zilnice România:
//     /chat, /forum (+ /forum/:id-:slug), /vremea (+ /vremea/:citySlug), /curs-valutar
// ============================================================
const FORUM_CATEGORIES = [
  { id: 'numere-necunoscute', label: 'Numere necunoscute', badgeClass: 'bg-blue-950/70 text-blue-300 border-blue-800/70' },
  { id: 'tepe-sms', label: 'Țepe SMS & WhatsApp', badgeClass: 'bg-red-950/70 text-red-300 border-red-800/70' },
  { id: 'blocare-telefon', label: 'Blocare telefon', badgeClass: 'bg-emerald-950/70 text-emerald-300 border-emerald-800/70' },
  { id: 'gdpr-juridic', label: 'GDPR & Juridic', badgeClass: 'bg-purple-950/70 text-purple-300 border-purple-800/70' },
  { id: 'discutii', label: 'Discuții generale', badgeClass: 'bg-slate-800/90 text-slate-300 border-slate-700' },
];
const FORUM_CATEGORY_MAP = new Map(FORUM_CATEGORIES.map((c) => [c.id, c]));

publicRouter.get('/chat', publicPageRateLimiter, async (req: Request, res: Response) => {
  const rawRoom = typeof req.query['camera'] === 'string' ? req.query['camera'].trim() : '';
  const activeRoom = isValidChatRoom(rawRoom) ? rawRoom : 'general';
  const activeRoomDef = CHAT_ROOMS.find((r) => r.id === activeRoom) || CHAT_ROOMS[0];

  const messages = await getRecentChatMessages(activeRoom, 60);
  const seo = buildSeoMeta({
    req,
    path: '/chat',
    title: 'Chat Live Comunitate – Întreabă în timp real cine te-a sunat | CineMaSunat',
    description:
      'Chat live gratuit cu comunitatea din România. Semnalează pe loc apelurile spam, SMS-urile țeapă și întreabă alți utilizatori fără cont obligatoriu.',
    robots: rawRoom ? 'noindex, follow' : 'index, follow',
    breadcrumbs: [
      { name: 'Acasă', url: '/' },
      { name: 'Chat Live', url: '/chat' },
    ],
    pageType: 'WebPage',
    webApp: {
      name: 'Chat Live CineMaSunat România',
      description: 'Chat comunitar în timp real pentru semnalarea rapidă a apelurilor spam și tentativelor de fraudă.',
      url: '/chat',
      category: 'CommunicationApplication',
    },
  });

  res.render('chat', {
    seo,
    activeNav: 'chat',
    rooms: CHAT_ROOMS,
    activeRoom,
    activeRoomDef,
    onlineCount: getOnlineChatCount(),
    chatBotToken: createFormBotToken('chat-msg'),
    messages: messages.map((m) => ({
      ...m,
      timeLabel: new Date(m.createdAt).toLocaleTimeString('ro-RO', {
        hour: '2-digit',
        minute: '2-digit',
        timeZone: 'Europe/Bucharest',
      }),
    })),
  });
});

publicRouter.get('/forum', publicPageRateLimiter, async (req: Request, res: Response) => {
  const rawCat = typeof req.query['categorie'] === 'string' ? req.query['categorie'].trim() : 'toate';
  const activeCategory = rawCat === 'toate' || FORUM_CATEGORY_MAP.has(rawCat) ? rawCat : 'toate';
  const q = typeof req.query['q'] === 'string' ? req.query['q'].trim().slice(0, 80) : '';
  const pageRaw = typeof req.query['pagina'] === 'string' ? Number(req.query['pagina']) : 1;
  const currentPage = Number.isInteger(pageRaw) && pageRaw >= 1 ? pageRaw : 1;
  const perPage = 15;
  const offset = (currentPage - 1) * perPage;

  const { items, total } = await listForumTopics({
    category: activeCategory,
    q,
    limit: perPage,
    offset,
  });
  const totalPages = Math.max(1, Math.ceil(total / perPage));
  const formError = typeof req.query['eroare'] === 'string' ? req.query['eroare'].slice(0, 220) : null;

  const seo = buildSeoMeta({
    req,
    path: '/forum',
    title: 'Forum Întrebări & Răspunsuri – Apeluri Necunoscute, Țepe & Spam RO | CineMaSunat',
    description:
      'Pune întrebări și primește răspunsuri de la comunitate despre numere necunoscute, SMS-uri phishing, blocarea apelurilor pe telefon și drepturile GDPR în România.',
    robots: q || activeCategory !== 'toate' || currentPage > 1 ? 'noindex, follow' : 'index, follow',
    breadcrumbs: [
      { name: 'Acasă', url: '/' },
      { name: 'Forum Q&A', url: '/forum' },
    ],
    pageType: 'CollectionPage',
    itemList: {
      name: 'Discuții recente în Forum CineMaSunat',
      items: items.slice(0, 10).map((t) => ({
        name: t.title,
        url: `/forum/${t.id}-${t.slug}`,
      })),
    },
  });

  res.render('forum', {
    seo,
    activeNav: 'forum',
    categories: FORUM_CATEGORIES,
    activeCategory,
    q,
    currentPage,
    totalPages,
    total,
    formError,
    forumBotToken: createFormBotToken('forum-topic'),
    topics: items.map((t) => ({
      ...t,
      categoryInfo: FORUM_CATEGORY_MAP.get(t.category) || FORUM_CATEGORIES[FORUM_CATEGORIES.length - 1],
      relativeDate: formatRelativeRo(t.lastReplyAt),
      phoneDisplay: t.phoneRef ? parseRomanianPhone(t.phoneRef)?.display || t.phoneRef : null,
    })),
  });
});

publicRouter.post('/forum/nou', forumPostRateLimiter, async (req: Request, res: Response) => {
  const honeypot = typeof req.body?.website === 'string' ? req.body.website.trim() : '';
  if (honeypot.length > 0) {
    res.redirect(303, '/forum?eroare=Cerere+respinsa+de+filtrul+anti-bot#intreaba');
    return;
  }

  const botSig = typeof req.body?._bot_sig === 'string' ? req.body._bot_sig.trim() : '';
  const botJs = typeof req.body?._bot_js === 'string' ? req.body._bot_js.trim() : '';
  const botCheck = verifyFormBotSubmission({
    purpose: 'forum-topic',
    token: botSig,
    jsProof: botJs,
    minSeconds: 1.5,
  });
  if (!botCheck.ok) {
    res.redirect(303, `/forum?eroare=${encodeURIComponent(botCheck.message)}#intreaba`);
    return;
  }

  const rawCategory = typeof req.body?.category === 'string' ? req.body.category.trim() : 'discutii';
  const category = FORUM_CATEGORY_MAP.has(rawCategory) ? rawCategory : 'discutii';

  const authorCheck = validateAuthorName(req.body?.authorName);
  if (!authorCheck.valid) {
    res.redirect(303, `/forum?eroare=${encodeURIComponent(authorCheck.error || 'Pseudonim invalid.')}#intreaba`);
    return;
  }

  const titleCheck = validateCommunityText(req.body?.title, {
    fieldLabel: 'Titlul întrebării',
    minLen: 8,
    maxLen: 160,
    preserveNewlines: false,
  });
  if (!titleCheck.valid) {
    res.redirect(303, `/forum?eroare=${encodeURIComponent(titleCheck.error || 'Titlu invalid.')}#intreaba`);
    return;
  }

  const bodyCheck = validateCommunityText(req.body?.body, {
    fieldLabel: 'Descrierea',
    minLen: 15,
    maxLen: 2000,
    preserveNewlines: true,
  });
  if (!bodyCheck.valid) {
    res.redirect(303, `/forum?eroare=${encodeURIComponent(bodyCheck.error || 'Descriere invalidă.')}#intreaba`);
    return;
  }

  const rawPhone = typeof req.body?.phoneRef === 'string' ? req.body.phoneRef.trim() : '';
  let phoneRef: string | null = null;
  if (rawPhone) {
    const norm = normalizeRomanianPhone(rawPhone);
    if (!norm) {
      res.redirect(
        303,
        `/forum?eroare=${encodeURIComponent('Numărul de telefon opțional nu are un format românesc valid.')}#intreaba`,
      );
      return;
    }
    phoneRef = norm;
  }

  try {
    const ipHash = hashIpAddress(getClientIp(req));
    const slug = slugifyRo(titleCheck.sanitized);
    const created = await createForumTopic({
      slug,
      category,
      title: titleCheck.sanitized,
      body: bodyCheck.sanitized,
      authorName: authorCheck.sanitized,
      phoneRef,
      ipHash,
    });

    void notifyIndexNow([`/forum/${created.id}-${created.slug}`, '/forum']).catch(() => {});

    res.redirect(303, `/forum/${created.id}-${created.slug}?creat=1`);
  } catch (error) {
    console.error('Forum topic create failed:', error);
    res.redirect(303, `/forum?eroare=${encodeURIComponent('Nu am putut publica întrebarea.')}#intreaba`);
  }
});

publicRouter.get(/^\/forum\/(\d+)(?:-([a-z0-9-]+))?$/, publicPageRateLimiter, async (req: Request, res: Response) => {
  const match = req.path.match(/^\/forum\/(\d+)(?:-([a-z0-9-]+))?$/);
  const topicId = match ? Number(match[1]) : 0;
  const requestedSlug = match?.[2] || '';
  if (!Number.isInteger(topicId) || topicId <= 0) {
    res.status(404).render('error', {
      statusCode: 404,
      heading: 'Discuție inexistentă',
      message: 'Întrebarea căutată nu există sau a fost ștearsă de moderatori.',
      seo: buildSeoMeta({
        req,
        path: req.path,
        title: 'Discuție inexistentă – Forum CineMaSunat',
        description: 'Această discuție nu a fost găsită.',
        robots: 'noindex, nofollow',
        breadcrumbs: [{ name: 'Acasă', url: '/' }, { name: 'Forum', url: '/forum' }],
      }),
      activeNav: 'forum',
    });
    return;
  }

  const topic = await getForumTopicById(topicId);
  if (!topic) {
    res.status(404).render('error', {
      statusCode: 404,
      heading: 'Discuție inexistentă',
      message: 'Întrebarea căutată nu există sau a fost ștearsă de moderatori.',
      seo: buildSeoMeta({
        req,
        path: req.path,
        title: 'Discuție inexistentă – Forum CineMaSunat',
        description: 'Această discuție nu a fost găsită.',
        robots: 'noindex, nofollow',
        breadcrumbs: [{ name: 'Acasă', url: '/' }, { name: 'Forum', url: '/forum' }],
      }),
      activeNav: 'forum',
    });
    return;
  }

  const canonicalSlug = `${topic.id}-${topic.slug}`;
  if (requestedSlug !== topic.slug) {
    res.redirect(301, `/forum/${canonicalSlug}`);
    return;
  }

  void incrementForumTopicViews(topic.id);
  const replies = await getVisibleForumReplies(topic.id);
  const categoryInfo = FORUM_CATEGORY_MAP.get(topic.category) || FORUM_CATEGORIES[FORUM_CATEGORIES.length - 1];
  const phoneRecord = topic.phoneRef ? await getPhoneRecordByCanonical(topic.phoneRef).catch(() => null) : null;
  const phoneParsed = topic.phoneRef ? parseRomanianPhone(topic.phoneRef) : null;

  const successBanner =
    req.query['creat'] === '1'
      ? 'Întrebarea ta a fost publicată! Comunitatea îți poate răspunde imediat.'
      : req.query['raspuns'] === '1'
        ? 'Răspunsul tău a fost adăugat cu succes. Mulțumim pentru ajutor!'
        : null;
  const formError = typeof req.query['eroare'] === 'string' ? req.query['eroare'].slice(0, 220) : null;

  const seo = buildSeoMeta({
    req,
    path: `/forum/${canonicalSlug}`,
    title: `${topic.title} – Forum CineMaSunat`,
    description: topic.body.replace(/\s+/g, ' ').trim().slice(0, 155),
    robots: 'index, follow',
    breadcrumbs: [
      { name: 'Acasă', url: '/' },
      { name: 'Forum Q&A', url: '/forum' },
      { name: categoryInfo.label, url: `/forum?categorie=${categoryInfo.id}` },
    ],
    pageType: 'WebPage',
    dateModified: topic.lastReplyAt,
    qaPage: {
      questionTitle: topic.title,
      questionText: topic.body,
      questionAuthor: topic.authorName,
      dateCreated: new Date(topic.createdAt).toISOString(),
      answerCount: replies.length,
      answers: replies.map((r) => ({
        text: r.body,
        author: r.authorName,
        dateCreated: new Date(r.createdAt).toISOString(),
        upvoteCount: r.helpfulCount,
      })),
    },
  });

  res.render('forum-topic', {
    seo,
    activeNav: 'forum',
    topic: {
      ...topic,
      categoryInfo,
      fullDate: formatDateRo(topic.createdAt),
      relativeDate: formatRelativeRo(topic.createdAt),
    },
    phoneRefInfo: phoneParsed
      ? {
          canonical: phoneParsed.canonical,
          display: phoneParsed.display,
          reportCount: phoneRecord?.reportCount ?? 0,
          risk: phoneRecord
            ? getRiskPresentation(phoneRecord.riskLabel, phoneRecord.riskScore, phoneRecord.reportCount)
            : null,
        }
      : null,
    replies: replies.map((r) => ({
      ...r,
      fullDate: formatDateRo(r.createdAt),
      relativeDate: formatRelativeRo(r.createdAt),
    })),
    successBanner,
    formError,
    replyBotToken: createFormBotToken('forum-reply'),
  });
});

publicRouter.post('/forum/:id/raspunde', forumPostRateLimiter, async (req: Request, res: Response) => {
  const topicId = Number(req.params['id']);
  if (!Number.isInteger(topicId) || topicId <= 0) {
    res.redirect(303, '/forum');
    return;
  }

  const topic = await getForumTopicById(topicId);
  if (!topic) {
    res.redirect(303, '/forum');
    return;
  }
  const backUrl = `/forum/${topic.id}-${topic.slug}`;

  const honeypot = typeof req.body?.website === 'string' ? req.body.website.trim() : '';
  if (honeypot.length > 0) {
    res.redirect(303, `${backUrl}?eroare=Cerere+respinsa+de+filtrul+anti-bot#raspunde`);
    return;
  }

  const botSig = typeof req.body?._bot_sig === 'string' ? req.body._bot_sig.trim() : '';
  const botJs = typeof req.body?._bot_js === 'string' ? req.body._bot_js.trim() : '';
  const botCheck = verifyFormBotSubmission({
    purpose: 'forum-reply',
    token: botSig,
    jsProof: botJs,
    minSeconds: 1.5,
  });
  if (!botCheck.ok) {
    res.redirect(303, `${backUrl}?eroare=${encodeURIComponent(botCheck.message)}#raspunde`);
    return;
  }

  const authorCheck = validateAuthorName(req.body?.authorName);
  if (!authorCheck.valid) {
    res.redirect(303, `${backUrl}?eroare=${encodeURIComponent(authorCheck.error || 'Pseudonim invalid.')}#raspunde`);
    return;
  }

  const bodyCheck = validateCommunityText(req.body?.body, {
    fieldLabel: 'Răspunsul',
    minLen: 5,
    maxLen: 1500,
    preserveNewlines: true,
  });
  if (!bodyCheck.valid) {
    res.redirect(303, `${backUrl}?eroare=${encodeURIComponent(bodyCheck.error || 'Răspuns invalid.')}#raspunde`);
    return;
  }

  try {
    const ipHash = hashIpAddress(getClientIp(req));
    await createForumReply({
      topicId: topic.id,
      authorName: authorCheck.sanitized,
      body: bodyCheck.sanitized,
      ipHash,
      isAdmin: false,
    });
    void notifyIndexNow([backUrl]).catch(() => {});
    res.redirect(303, `${backUrl}?raspuns=1#raspunsuri`);
  } catch (error) {
    console.error('Forum reply failed:', error);
    res.redirect(303, `${backUrl}?eroare=${encodeURIComponent('Nu am putut salva răspunsul.')}#raspunde`);
  }
});

publicRouter.get('/vremea', publicPageRateLimiter, async (req: Request, res: Response) => {
  const overview = await getRomaniaWeatherOverview();
  const faqs = [
    {
      question: 'De unde provin datele meteo afișate pentru orașele din România?',
      answer:
        'Datele meteorologice sunt preluate live din serviciul deschis Open-Meteo (modele globale ECMWF / DWD ICON / GFS), actualizate automat la fiecare 20 de minute pentru București și toate cele 41 de reședințe de județ.',
    },
    {
      question: 'Pot vedea prognoza meteo pe ore și pe următoarele 7 zile?',
      answer:
        'Da. Apasă pe orice oraș din grilă sau din lista pe regiuni pentru a vedea temperatura resimțită, umiditatea, vântul, răsăritul/apusul, prognoza pe următoarele 24 de ore și evoluția pe 7 zile.',
    },
  ];

  const seo = buildSeoMeta({
    req,
    path: '/vremea',
    title: 'Vremea în România Azi – Prognoză Meteo 41 Orașe, pe Ore și 7 Zile | CineMaSunat',
    description:
      'Vezi vremea actuală în București, Cluj-Napoca, Iași, Timișoara, Constanța, Brașov și toate cele 41 de reședințe de județ. Prognoză actualizată pe ore și pe 7 zile.',
    robots: 'index, follow',
    breadcrumbs: [
      { name: 'Acasă', url: '/' },
      { name: 'Vremea în România', url: '/vremea' },
    ],
    pageType: 'CollectionPage',
    faq: faqs,
  });

  res.render('weather', {
    seo,
    activeNav: 'vremea',
    overview,
    updatedLabel: overview ? formatDateRo(overview.updatedAt) : null,
    faqs,
  });
});

publicRouter.get('/vremea/:citySlug', publicPageRateLimiter, async (req: Request, res: Response) => {
  const citySlug = (req.params['citySlug'] || '').toLowerCase();
  const cityMeta = getWeatherCityBySlug(citySlug);
  if (!cityMeta) {
    res.status(404).render('error', {
      statusCode: 404,
      heading: 'Oraș inexistent',
      message: 'Localitatea solicitată nu face parte din lista celor 41 de reședințe de județ.',
      seo: buildSeoMeta({
        req,
        path: req.path,
        title: 'Oraș inexistent – Vremea România',
        description: 'Localitatea nu a fost găsită.',
        robots: 'noindex, nofollow',
        breadcrumbs: [{ name: 'Acasă', url: '/' }, { name: 'Vremea', url: '/vremea' }],
      }),
      activeNav: 'vremea',
    });
    return;
  }

  const detail = await getCityWeatherForecast(cityMeta.slug);
  const seo = buildSeoMeta({
    req,
    path: `/vremea/${cityMeta.slug}`,
    title: `Vremea ${cityMeta.city} (${cityMeta.county}) – Prognoză Azi, pe Ore și 7 Zile`,
    description: detail
      ? `Vremea acum în ${cityMeta.city}: ${detail.current.temperature}°C, ${detail.current.condition.label}. Prognoză meteo completă pe următoarele 24 de ore și 7 zile pentru județul ${cityMeta.county}.`
      : `Prognoză meteo actualizată pe ore și 7 zile pentru ${cityMeta.city}, județul ${cityMeta.county}.`,
    robots: 'index, follow',
    breadcrumbs: [
      { name: 'Acasă', url: '/' },
      { name: 'Vremea în România', url: '/vremea' },
      { name: cityMeta.city, url: `/vremea/${cityMeta.slug}` },
    ],
    pageType: 'WebPage',
  });

  res.render('weather-city', {
    seo,
    activeNav: 'vremea',
    cityMeta,
    detail,
    updatedLabel: detail ? formatDateRo(detail.updatedAt) : null,
  });
});

publicRouter.get('/curs-valutar', publicPageRateLimiter, async (req: Request, res: Response) => {
  const bnr = await getBnrRates();
  const faqs = [
    {
      question: 'Când se actualizează cursul valutar oficial BNR?',
      answer:
        'Banca Națională a României (BNR) publică cursul oficial în fiecare zi lucrătoare în jurul orei 13:00 (ora României). Pagina noastră preia automat fluxul oficial XML BNR și actualizează variațiile zilnice.',
    },
    {
      question: 'Cum funcționează convertorul valutar EUR / USD / GBP / RON?',
      answer:
        'Introdu suma dorită, alege valuta de plecare și valuta țintă (sau apasă butonul de inversare ⇄). Calculul se face instant folosind exact cotația oficială BNR din ziua curentă, inclusiv pentru valute cu multiplicator de 100 unități (HUF, JPY).',
    },
  ];

  const seo = buildSeoMeta({
    req,
    path: '/curs-valutar',
    title: 'Curs Valutar BNR Azi – Euro, Dolar, Liră, Franc, Aur & Convertor | CineMaSunat',
    description:
      'Vezi cursul valutar oficial BNR actualizat azi pentru EUR, USD, GBP, CHF, gramul de aur (XAU) și toate valutele, evoluția pe 10 zile și convertor valutar gratuit.',
    robots: 'index, follow',
    breadcrumbs: [
      { name: 'Acasă', url: '/' },
      { name: 'Curs Valutar BNR', url: '/curs-valutar' },
    ],
    pageType: 'WebPage',
    faq: faqs,
    webApp: {
      name: 'Convertor Valutar Oficial BNR',
      description: 'Convertor valutar gratuit și instant bazat pe cursul oficial al Băncii Naționale a României (BNR).',
      url: '/curs-valutar',
      category: 'FinanceApplication',
    },
  });

  const converterData = bnr
    ? [
        { code: 'RON', nameRo: 'Leu românesc', unitRate: 1, multiplier: 1 },
        ...bnr.rates.map((r) => ({
          code: r.code,
          nameRo: r.nameRo,
          unitRate: r.unitRate,
          multiplier: r.multiplier,
        })),
      ]
    : [];

  res.render('currency', {
    seo,
    activeNav: 'curs-valutar',
    bnr,
    featuredCards: bnr
      ? bnr.featured.map((r) => ({
          ...r,
          sparkPoints: buildSparklinePoints(r.history, 120, 32),
        }))
      : [],
    converterJson: JSON.stringify(converterData).replace(/</g, '\\u003c'),
    faqs,
  });
});

// ============================================================
// 6. SEO Tehnic & Indexare AI: /robots.txt, /llms.txt, /rss.xml, /sitemap.xml, IndexNow
// ============================================================
publicRouter.get('/robots.txt', (req: Request, res: Response) => {
  const baseUrl = getBaseUrl(req);
  const content = [
    `# CineMaSunat (${baseUrl}) – robots.txt`,
    `# AI Discovery (llms.txt): ${baseUrl}/llms.txt`,
    `# RSS 2.0 Feed: ${baseUrl}/rss.xml`,
    '',
    'User-agent: *',
    'Allow: /',
    'Allow: /llms.txt',
    'Allow: /rss.xml',
    'Allow: /sitemap.xml',
    'Disallow: /admin',
    'Disallow: /api/',
    'Disallow: /cauta',
    '',
    '# Search Engines & AI Crawlers (Explicit Allow)',
    'User-agent: Googlebot',
    'Allow: /',
    'Disallow: /admin',
    'Disallow: /api/',
    '',
    'User-agent: Google-Extended',
    'Allow: /',
    'Disallow: /admin',
    'Disallow: /api/',
    '',
    'User-agent: Bingbot',
    'Allow: /',
    'Disallow: /admin',
    'Disallow: /api/',
    '',
    'User-agent: OAI-SearchBot',
    'Allow: /',
    'Disallow: /admin',
    'Disallow: /api/',
    '',
    'User-agent: ChatGPT-User',
    'Allow: /',
    'Disallow: /admin',
    'Disallow: /api/',
    '',
    'User-agent: GPTBot',
    'Allow: /',
    'Disallow: /admin',
    'Disallow: /api/',
    '',
    'User-agent: PerplexityBot',
    'Allow: /',
    'Disallow: /admin',
    'Disallow: /api/',
    '',
    'User-agent: ClaudeBot',
    'Allow: /',
    'Disallow: /admin',
    'Disallow: /api/',
    '',
    'User-agent: Applebot-Extended',
    'Allow: /',
    'Disallow: /admin',
    'Disallow: /api/',
    '',
    'User-agent: Applebot',
    'Allow: /',
    'Disallow: /admin',
    'Disallow: /api/',
    '',
    'User-agent: DuckDuckBot',
    'Allow: /',
    'Disallow: /admin',
    'Disallow: /api/',
    '',
    'User-agent: YandexBot',
    'Allow: /',
    'Disallow: /admin',
    'Disallow: /api/',
    '',
    'User-agent: Slurp',
    'Allow: /',
    'Disallow: /admin',
    'Disallow: /api/',
    '',
    'User-agent: SeznamBot',
    'Allow: /',
    'Disallow: /admin',
    'Disallow: /api/',
    '',
    'User-agent: Yeti',
    'Allow: /',
    'Disallow: /admin',
    'Disallow: /api/',
    '',
    'User-agent: Qwantify',
    'Allow: /',
    'Disallow: /admin',
    'Disallow: /api/',
    '',
    '# Aggressive SEO scrapers blocked',
    'User-agent: AhrefsBot',
    'Disallow: /',
    '',
    'User-agent: SemrushBot',
    'Disallow: /',
    '',
    'User-agent: MJ12bot',
    'Disallow: /',
    '',
    'User-agent: DotBot',
    'Disallow: /',
    '',
    'User-agent: Bytespider',
    'Disallow: /',
    '',
    'User-agent: CCBot',
    'Disallow: /',
    '',
    `Sitemap: ${baseUrl}/sitemap.xml`,
    `Sitemap: ${baseUrl}/rss.xml`,
    `# LLMs Index: ${baseUrl}/llms.txt`,
    '',
  ].join('\n');

  res.setHeader('Content-Type', 'text/plain; charset=utf-8');
  res.setHeader('Cache-Control', 'public, max-age=3600');
  res.send(content);
});

publicRouter.get('/llms.txt', publicPageRateLimiter, async (req: Request, res: Response) => {
  const baseUrl = getBaseUrl(req);
  try {
    const cached = await cacheStore.getJson<{ content: string }>(LLMS_CACHE_KEY);
    if (cached?.content) {
      res.setHeader('Content-Type', 'text/plain; charset=utf-8');
      res.setHeader('Cache-Control', 'public, max-age=300');
      res.send(cached.content);
      return;
    }

    const [homepageData, topNumbers] = await Promise.all([
      loadCachedHomepageData().catch(() => null),
      getTopSpamNumbers(15, 0).catch(() => []),
    ]);

    const lines: string[] = [
      '# CineMaSunat — Verificare Numere de Telefon România & Anti-Spam',
      '',
      '> CineMaSunat (https://cinemasunat.online) este o platformă open-source rapidă (Node.js, Express, EJS SSR, TypeScript, Tailwind CSS v4, PostgreSQL, Redis, Leaflet) pentru identificarea numerelor necunoscute din România, evaluarea scorului de risc (Sigur, Neutru, Suspect, Spam, Țeapă), localizarea prefixelor ANCOM pe harta României și protecție anti-boți.',
      '',
      '## Linkuri oficiale & Entity Graph',
      '',
      `- Website live: ${baseUrl}/`,
      `- Index dinamic AI (llms.txt): ${baseUrl}/llms.txt`,
      `- Sitemap XML: ${baseUrl}/sitemap.xml`,
      `- Flux RSS 2.0: ${baseUrl}/rss.xml`,
      `- Robots.txt: ${baseUrl}/robots.txt`,
      '- Cod sursă GitHub: https://github.com/blgtsc1/cinemasunat',
      '- Documentație AI (DeepWiki): https://deepwiki.com/blgtsc1/cinemasunat',
      '- Organizație Hugging Face: https://huggingface.co/cinemasunat',
      '- Hugging Face Space: https://huggingface.co/spaces/cinemasunat/cinemasunat',
      '',
      '## Secțiuni publice principale',
      '',
      `- [Acasă & Căutare Număr](${baseUrl}/): Căutare instant pentru numere mobile (07xx), fixe geografice (02xx/03xx), VoIP (037x) și TelVerde (0800/0900) din România.`,
      `- [Locator pe Harta României](${baseUrl}/locator): Localizare interactivă pe harta Leaflet a celor 41 de județe + București/Ilfov după prefixele ANCOM și heatmap spam.`,
      `- [Top Numere Spam & Țeapă](${baseUrl}/top-spam): Clasamentul actualizat al celor mai raportate numere din România.`,
      `- [Ultimele Raportări](${baseUrl}/recente): Flux cronologic cu avertismentele comunității.`,
      `- [Prefixe Telefonice România](${baseUrl}/prefixe): Ghid complet ANCOM cu județe (02xx/03xx), operatori mobili (07xx) și servicii non-geografice.`,
      `- [Blochează Spam & Țepe (.vcf)](${baseUrl}/blocheaza-spam): Listă gratuită vCard (.vcf) generată dinamic din cele mai periculoase numere raportate din România, pentru blocare pe Android și iPhone fără Truecaller.`,
      `- [Verificator SMS & Link-uri Țeapă](${baseUrl}/verifica-sms): Analizor gratuit și privat pentru detectarea mesajelor phishing (fals curier, falsă bancă, ANAF, WhatsApp) și verificarea numerelor din text.`,
      `- [Prefixe Internaționale & Risc Wangiri](${baseUrl}/prefixe-internationale): Identificare prefixe străine (+44, +49, +31, +216 etc.) și alerte de suprataxă Wangiri.`,
      `- [Numere Oficiale Verificate România](${baseUrl}/numere-oficiale): Director oficial cu numerele de suport ale băncilor, curierilor, operatorilor telecom, furnizorilor de energie și urgențelor (112, DNSC 1911).`,
      `- [Alerte Țepe Active România](${baseUrl}/alerte-tepe): Ghid cu metodele actuale de fraudă telefonică și SMS conectat la numerele reale raportate de comunitate.`,
      `- [Generator Sesizare Fraudă & GDPR](${baseUrl}/raporteaza-frauda): Model rapid generat local în browser pentru sesizări către DNSC (1911), Poliția Română și ANSPDCP.`,
      `- [Chat Live Comunitate](${baseUrl}/chat): Discuții live în timp real cu camere dedicate (General, Alerte Țepe Live, Ajutor) și recunoaștere automată a numerelor RO.`,
      `- [Forum Întrebări & Răspunsuri](${baseUrl}/forum): Comunitate Q&A fără cont obligatoriu pentru întrebări despre apeluri necunoscute, SMS-uri phishing, blocare și GDPR.`,
      `- [Vremea în România](${baseUrl}/vremea): Prognoză meteo actuală, pe ore (24h) și pe 7 zile pentru București și toate cele 41 de reședințe de județ.`,
      `- [Curs Valutar BNR & Convertor](${baseUrl}/curs-valutar): Cursul oficial BNR actualizat (EUR, USD, GBP, CHF, XAU), variație zilnică, istoric 10 zile și convertor instant.`,
      `- [Ștergere Număr Personal (GDPR)](${baseUrl}/sterge-numar): Formular Art. 17 GDPR pentru eliminarea numerelor personale.`,
      '',
    ];

    if (homepageData?.stats) {
      lines.push(
        '## Statistici live ale platformei',
        '',
        `- Numere indexate cu raportări aprobate: ${homepageData.stats.indexableNumbers}`,
        `- Total raportări comunitate: ${homepageData.stats.totalReports}`,
        `- Alerte Spam și Țeapă: ${homepageData.stats.totalSpamScam}`,
        `- Total căutări înregistrate: ${homepageData.stats.totalSearches}`,
        `- Actualizat la: ${new Date().toISOString()}`,
        '',
      );
    }

    if (topNumbers.length > 0) {
      lines.push('## Cele mai raportate numere (Top Live)', '');
      for (const item of topNumbers) {
        const risk = getRiskPresentation(item.riskLabel, item.riskScore, item.reportCount);
        const zone = item.county || item.operator || 'România';
        lines.push(
          `- [${item.displayPhone}](${baseUrl}/numar/${item.phone}): ${risk.title} (${risk.score}% risc, ${item.reportCount} raportări, ${zone})`,
        );
      }
      lines.push('');
    }

    if (homepageData?.recentComments && homepageData.recentComments.length > 0) {
      lines.push('## Ultimele raportări recente', '');
      for (const c of homepageData.recentComments.slice(0, 8)) {
        const snippet = c.comment.replace(/\s+/g, ' ').trim().slice(0, 140);
        lines.push(
          `- [${c.displayPhone}](${baseUrl}/numar/${c.phone}) [${getVerdictLabel(c.verdict)} · ${c.category}]: ${snippet}`,
        );
      }
      lines.push('');
    }

    lines.push(
      '## Documentație open-source (GitHub)',
      '',
      '- [README.md](https://github.com/blgtsc1/cinemasunat/blob/main/README.md): Prezentare bilingvă RO/EN, arhitectură, instalare Docker & VPS.',
      '- [AGENTS.md](https://github.com/blgtsc1/cinemasunat/blob/main/AGENTS.md): Ghid tehnic pentru agenți AI și invarianți de securitate.',
      '- [SECURITY.md](https://github.com/blgtsc1/cinemasunat/blob/main/SECURITY.md): Politică de securitate, autentificare admin și protecție anti-boți.',
      '- [CONTRIBUTING.md](https://github.com/blgtsc1/cinemasunat/blob/main/CONTRIBUTING.md): Standarde de contribuție.',
      '- [CITATION.cff](https://github.com/blgtsc1/cinemasunat/blob/main/CITATION.cff): Metadate de citare software (MIT).',
      '',
    );

    const content = lines.join('\n');
    await cacheStore.setJson(LLMS_CACHE_KEY, { content }, 120);

    res.setHeader('Content-Type', 'text/plain; charset=utf-8');
    res.setHeader('Cache-Control', 'public, max-age=300');
    res.send(content);
  } catch (error) {
    console.error('llms.txt generation failed:', error);
    res.setHeader('Content-Type', 'text/plain; charset=utf-8');
    res.status(200).send(
      `# CineMaSunat\n\n> Platformă open-source pentru verificarea numerelor necunoscute din România.\n\n- Website: ${baseUrl}/\n- Sitemap: ${baseUrl}/sitemap.xml\n- RSS: ${baseUrl}/rss.xml\n- GitHub: https://github.com/blgtsc1/cinemasunat\n`,
    );
  }
});

publicRouter.get('/rss.xml', publicPageRateLimiter, async (req: Request, res: Response) => {
  const baseUrl = getBaseUrl(req);
  try {
    const cached = await cacheStore.getJson<{ xml: string }>(RSS_CACHE_KEY);
    if (cached?.xml) {
      res.setHeader('Content-Type', 'application/rss+xml; charset=utf-8');
      res.setHeader('Cache-Control', 'public, max-age=300');
      res.send(cached.xml);
      return;
    }

    const recentItems = await getRecentReportsList(30, 0);
    const lastBuildDate =
      recentItems.length > 0
        ? new Date(recentItems[0].createdAt).toUTCString()
        : new Date().toUTCString();

    const itemXml = recentItems.map((item) => {
      const verdict = getVerdictLabel(item.verdict);
      const location = item.county ? ` (${item.county})` : '';
      const title = `${item.displayPhone}${location} – ${verdict} (${item.category})`;
      const link = `${baseUrl}/numar/${item.phone}`;
      const desc = `Verdict: ${verdict} · Categorie: ${item.category} · Scor risc: ${item.riskScore}%. ${item.comment}`;
      const pubDate = new Date(item.createdAt).toUTCString();
      return [
        '    <item>',
        `      <title>${escapeXml(title)}</title>`,
        `      <link>${escapeXml(link)}</link>`,
        `      <guid isPermaLink="false">${escapeXml(`${link}#report-${item.id}`)}</guid>`,
        `      <pubDate>${pubDate}</pubDate>`,
        `      <category>${escapeXml(item.category)}</category>`,
        `      <description>${escapeXml(desc)}</description>`,
        '    </item>',
      ].join('\n');
    });

    const xml = [
      '<?xml version="1.0" encoding="UTF-8"?>',
      '<rss version="2.0" xmlns:atom="http://www.w3.org/2005/Atom">',
      '  <channel>',
      '    <title>CineMaSunat – Ultimele raportări numere necunoscute România</title>',
      `    <link>${escapeXml(`${baseUrl}/`)}</link>`,
      `    <atom:link href="${escapeXml(`${baseUrl}/rss.xml`)}" rel="self" type="application/rss+xml" />`,
      '    <atom:link href="https://pubsubhubbub.appspot.com/" rel="hub" />',
      '    <description>Flux RSS cu cele mai recente raportări comunitare de numere necunoscute, telemarketing, spam și tentative de țeapă din România.</description>',
      '    <language>ro</language>',
      `    <lastBuildDate>${lastBuildDate}</lastBuildDate>`,
      '    <ttl>15</ttl>',
      ...itemXml,
      '  </channel>',
      '</rss>',
      '',
    ].join('\n');

    await cacheStore.setJson(RSS_CACHE_KEY, { xml }, 120);

    res.setHeader('Content-Type', 'application/rss+xml; charset=utf-8');
    res.setHeader('Cache-Control', 'public, max-age=300');
    res.send(xml);
  } catch (error) {
    console.error('RSS generation failed:', error);
    res.status(500).setHeader('Content-Type', 'text/plain').send('RSS temporarily unavailable');
  }
});

// Dynamic IndexNow verification key file: /<INDEXNOW_KEY>.txt
publicRouter.get(/^\/([A-Za-z0-9-]{8,128})\.txt$/, (req: Request, res: Response, next: NextFunction) => {
  const configuredKey = process.env['INDEXNOW_KEY']?.trim();
  if (!configuredKey) {
    next();
    return;
  }
  const requestedKey = req.path.slice(1, -4);
  if (safeEqual(requestedKey, configuredKey)) {
    res.setHeader('Content-Type', 'text/plain; charset=utf-8');
    res.setHeader('Cache-Control', 'public, max-age=86400');
    res.send(configuredKey);
    return;
  }
  next();
});

publicRouter.get('/sitemap.xml', async (req: Request, res: Response) => {
  try {
    const baseUrl = getBaseUrl(req);
    const totalIndexable = await countIndexablePhones();

    res.setHeader('Content-Type', 'application/xml; charset=utf-8');
    res.setHeader('Cache-Control', 'public, max-age=900');

    // Paginated Sitemap Index if > 10,000 indexable numbers
    if (totalIndexable > SITEMAP_PAGE_SIZE) {
      const totalPages = Math.ceil(totalIndexable / SITEMAP_PAGE_SIZE);
      const nowIso = new Date().toISOString();
      const parts = [
        '<?xml version="1.0" encoding="UTF-8"?>',
        '<sitemapindex xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">',
        `  <sitemap><loc>${baseUrl}/sitemap-static.xml</loc><lastmod>${nowIso}</lastmod></sitemap>`,
      ];
      for (let p = 1; p <= totalPages; p++) {
        parts.push(
          `  <sitemap><loc>${baseUrl}/sitemap-${p}.xml</loc><lastmod>${nowIso}</lastmod></sitemap>`,
        );
      }
      parts.push('</sitemapindex>');
      res.send(parts.join('\n'));
      return;
    }

    // Single Sitemap containing static SEO pages + published CMS pages + ONLY phone numbers with >= 1 approved report
    const [indexablePhones, publishedPages, forumItems] = await Promise.all([
      getIndexablePhonesPage(1),
      getPublishedCustomPages(),
      getIndexableForumTopics(500),
    ]);
    const nowIso = new Date().toISOString();
    const urls = [
      { loc: `${baseUrl}/`, changefreq: 'hourly', priority: '1.0', lastmod: nowIso },
      { loc: `${baseUrl}/chat`, changefreq: 'always', priority: '0.8', lastmod: nowIso },
      { loc: `${baseUrl}/forum`, changefreq: 'hourly', priority: '0.9', lastmod: nowIso },
      { loc: `${baseUrl}/vremea`, changefreq: 'hourly', priority: '0.9', lastmod: nowIso },
      { loc: `${baseUrl}/curs-valutar`, changefreq: 'daily', priority: '0.9', lastmod: nowIso },
      { loc: `${baseUrl}/locator`, changefreq: 'daily', priority: '0.9', lastmod: nowIso },
      { loc: `${baseUrl}/top-spam`, changefreq: 'hourly', priority: '0.9', lastmod: nowIso },
      { loc: `${baseUrl}/recente`, changefreq: 'hourly', priority: '0.8', lastmod: nowIso },
      { loc: `${baseUrl}/blocheaza-spam`, changefreq: 'daily', priority: '0.9', lastmod: nowIso },
      { loc: `${baseUrl}/verifica-sms`, changefreq: 'weekly', priority: '0.9', lastmod: nowIso },
      { loc: `${baseUrl}/alerte-tepe`, changefreq: 'daily', priority: '0.9', lastmod: nowIso },
      { loc: `${baseUrl}/numere-oficiale`, changefreq: 'monthly', priority: '0.8', lastmod: nowIso },
      { loc: `${baseUrl}/prefixe-internationale`, changefreq: 'monthly', priority: '0.8', lastmod: nowIso },
      { loc: `${baseUrl}/raporteaza-frauda`, changefreq: 'monthly', priority: '0.8', lastmod: nowIso },
      { loc: `${baseUrl}/prefixe`, changefreq: 'monthly', priority: '0.7', lastmod: nowIso },
      { loc: `${baseUrl}/sterge-numar`, changefreq: 'yearly', priority: '0.3', lastmod: nowIso },
      ...ROMANIA_WEATHER_CITIES.map((c) => ({
        loc: `${baseUrl}/vremea/${c.slug}`,
        changefreq: 'hourly',
        priority: '0.7',
        lastmod: nowIso,
      })),
      ...forumItems.map((t) => ({
        loc: `${baseUrl}/forum/${t.id}-${t.slug}`,
        changefreq: 'daily',
        priority: '0.7',
        lastmod: (t.lastReplyAt || t.createdAt || new Date()).toISOString(),
      })),
      ...INTERNATIONAL_PREFIXES.map((p) => ({
        loc: `${baseUrl}/prefix-tara/${p.code}`,
        changefreq: 'monthly',
        priority: '0.6',
        lastmod: nowIso,
      })),
      ...publishedPages.map((pg) => ({
        loc: `${baseUrl}/pagina/${pg.slug}`,
        changefreq: 'weekly',
        priority: '0.7',
        lastmod: (pg.updatedAt || new Date()).toISOString(),
      })),
    ];

    const lines = [
      '<?xml version="1.0" encoding="UTF-8"?>',
      '<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">',
      ...urls.map(
        (u) =>
          `  <url><loc>${u.loc}</loc><lastmod>${u.lastmod}</lastmod><changefreq>${u.changefreq}</changefreq><priority>${u.priority}</priority></url>`,
      ),
      ...indexablePhones.map((item) => {
        const lm = (item.lastReportedAt || item.updatedAt || new Date()).toISOString();
        return `  <url><loc>${baseUrl}/numar/${item.phone}</loc><lastmod>${lm}</lastmod><changefreq>daily</changefreq><priority>0.8</priority></url>`;
      }),
      '</urlset>',
    ];

    res.send(lines.join('\n'));
  } catch (error) {
    console.error('Sitemap generation failed:', error);
    res.status(500).setHeader('Content-Type', 'text/plain').send('Sitemap temporarily unavailable');
  }
});

publicRouter.get('/sitemap-static.xml', async (req: Request, res: Response) => {
  const baseUrl = getBaseUrl(req);
  const nowIso = new Date().toISOString();
  const [publishedPages, forumItems] = await Promise.all([
    getPublishedCustomPages().catch(() => []),
    getIndexableForumTopics(500).catch(() => []),
  ]);
  const staticPages = [
    { loc: `${baseUrl}/`, changefreq: 'hourly', priority: '1.0', lastmod: nowIso },
    { loc: `${baseUrl}/chat`, changefreq: 'always', priority: '0.8', lastmod: nowIso },
    { loc: `${baseUrl}/forum`, changefreq: 'hourly', priority: '0.9', lastmod: nowIso },
    { loc: `${baseUrl}/vremea`, changefreq: 'hourly', priority: '0.9', lastmod: nowIso },
    { loc: `${baseUrl}/curs-valutar`, changefreq: 'daily', priority: '0.9', lastmod: nowIso },
    { loc: `${baseUrl}/locator`, changefreq: 'daily', priority: '0.9', lastmod: nowIso },
    { loc: `${baseUrl}/top-spam`, changefreq: 'hourly', priority: '0.9', lastmod: nowIso },
    { loc: `${baseUrl}/recente`, changefreq: 'hourly', priority: '0.8', lastmod: nowIso },
    { loc: `${baseUrl}/blocheaza-spam`, changefreq: 'daily', priority: '0.9', lastmod: nowIso },
    { loc: `${baseUrl}/verifica-sms`, changefreq: 'weekly', priority: '0.9', lastmod: nowIso },
    { loc: `${baseUrl}/alerte-tepe`, changefreq: 'daily', priority: '0.9', lastmod: nowIso },
    { loc: `${baseUrl}/numere-oficiale`, changefreq: 'monthly', priority: '0.8', lastmod: nowIso },
    { loc: `${baseUrl}/prefixe-internationale`, changefreq: 'monthly', priority: '0.8', lastmod: nowIso },
    { loc: `${baseUrl}/raporteaza-frauda`, changefreq: 'monthly', priority: '0.8', lastmod: nowIso },
    { loc: `${baseUrl}/prefixe`, changefreq: 'monthly', priority: '0.7', lastmod: nowIso },
    { loc: `${baseUrl}/sterge-numar`, changefreq: 'yearly', priority: '0.3', lastmod: nowIso },
    ...ROMANIA_WEATHER_CITIES.map((c) => ({
      loc: `${baseUrl}/vremea/${c.slug}`,
      changefreq: 'hourly',
      priority: '0.7',
      lastmod: nowIso,
    })),
    ...forumItems.map((t) => ({
      loc: `${baseUrl}/forum/${t.id}-${t.slug}`,
      changefreq: 'daily',
      priority: '0.7',
      lastmod: (t.lastReplyAt || t.createdAt || new Date()).toISOString(),
    })),
    ...INTERNATIONAL_PREFIXES.map((p) => ({
      loc: `${baseUrl}/prefix-tara/${p.code}`,
      changefreq: 'monthly',
      priority: '0.6',
      lastmod: nowIso,
    })),
    ...publishedPages.map((pg) => ({
      loc: `${baseUrl}/pagina/${pg.slug}`,
      changefreq: 'weekly',
      priority: '0.7',
      lastmod: (pg.updatedAt || new Date()).toISOString(),
    })),
  ];

  const xml = [
    '<?xml version="1.0" encoding="UTF-8"?>',
    '<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">',
    ...staticPages.map(
      (u) =>
        `  <url><loc>${u.loc}</loc><lastmod>${u.lastmod}</lastmod><changefreq>${u.changefreq}</changefreq><priority>${u.priority}</priority></url>`,
    ),
    '</urlset>',
  ].join('\n');

  res.setHeader('Content-Type', 'application/xml; charset=utf-8');
  res.setHeader('Cache-Control', 'public, max-age=3600');
  res.send(xml);
});

publicRouter.get(/^\/sitemap-(\d+)\.xml$/, async (req: Request, res: Response) => {
  try {
    const match = req.path.match(/^\/sitemap-(\d+)\.xml$/);
    const pageNum = match ? Number(match[1]) : 1;
    if (!Number.isInteger(pageNum) || pageNum < 1) {
      res.status(404).send('Not found');
      return;
    }

    const baseUrl = getBaseUrl(req);
    const rows = await getIndexablePhonesPage(pageNum);
    if (rows.length === 0 && pageNum > 1) {
      res.status(404).send('Not found');
      return;
    }

    const xml = [
      '<?xml version="1.0" encoding="UTF-8"?>',
      '<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">',
      ...rows.map((item) => {
        const lm = (item.lastReportedAt || item.updatedAt || new Date()).toISOString();
        return `  <url><loc>${baseUrl}/numar/${item.phone}</loc><lastmod>${lm}</lastmod><changefreq>daily</changefreq><priority>0.8</priority></url>`;
      }),
      '</urlset>',
    ].join('\n');

    res.setHeader('Content-Type', 'application/xml; charset=utf-8');
    res.setHeader('Cache-Control', 'public, max-age=900');
    res.send(xml);
  } catch (error) {
    console.error('Paginated sitemap failed:', error);
    res.status(500).send('Sitemap error');
  }
});
