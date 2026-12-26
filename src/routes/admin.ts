import { Router, type Response } from 'express';
import {
  changeAdminCredentials,
  claimInitialAdminPassword,
  clearAdminSessionCookie,
  getConfiguredAdminUsername,
  getPasswordAuthState,
  requireAdmin,
  safeEqual,
  setAdminSessionCookie,
  verifyAdminPassword,
  type AdminAuthRequest,
} from '../middleware/auth.ts';
import { adminApiRateLimiter, adminAuthRateLimiter } from '../middleware/rateLimit.ts';
import {
  adminBlockOrUnblockPhone,
  adminBulkImportPhones,
  adminDeleteChatMessage,
  adminDeleteForumReply,
  adminDeleteForumTopic,
  adminDeleteReport,
  adminProcessRemovalRequest,
  adminUpdateForumTopic,
  adminUpdateReportStatus,
  createChatMessage,
  createCustomPage,
  createForumReply,
  createPhoneReport,
  createSiteAd,
  deleteCustomPage,
  deleteSiteAd,
  getAdminCommunityData,
  getAdminOverview,
  getAllCustomPages,
  getAllSiteAds,
  updateCustomPage,
  updateSiteAd,
} from '../db/queries.ts';
import { emitChatDelete, emitChatMessage, isValidChatRoom } from '../lib/chat-bus.ts';
import { normalizeRomanianPhone } from '../lib/phone-ro.ts';
import { cacheStore } from '../lib/redis.ts';
import { hashIpAddress, validateAndFilterComment } from '../lib/moderation.ts';
import { REPORT_CATEGORIES, VALID_VERDICTS, type ReportVerdict } from '../lib/risk.ts';
import { isSafeHttpOrRelativeUrl, normalizePageSlug } from '../lib/markdown.ts';
import { notifyIndexNow, notifyWebSubRss } from '../lib/indexnow.ts';
import { invalidateStrictModeCache, maskIpAddress } from '../middleware/antiBot.ts';
import {
  getAdminBotSecurityData,
  getDetailedAdminAnalytics,
  removeBlockedIpById,
  setAdminSetting,
  upsertBlockedIp,
} from '../lib/analytics-db.ts';

export const adminRouter = Router();

const VALID_AD_PLACEMENTS = new Set([
  'sidebar_right',
  'floating_mover',
  'top_banner',
  'sticky_bottom',
  'sticky_corner',
  'inline_banner',
]);
const VALID_AD_SPEEDS = new Set(['slow', 'normal', 'fast']);
const VALID_AD_COLORS = new Set(['blue', 'emerald', 'amber', 'rose', 'purple']);
const RESERVED_SLUGS = new Set([
  'admin',
  'api',
  'cauta',
  'numar',
  'locator',
  'top-spam',
  'recente',
  'in-asteptare',
  'prefixe',
  'prefixe-internationale',
  'prefix-tara',
  'blocheaza-spam',
  'verifica-sms',
  'numere-oficiale',
  'raporteaza-frauda',
  'alerte-tepe',
  'sterge-numar',
  'chat',
  'forum',
  'vremea',
  'curs-valutar',
  'static',
  'assets',
  'healthz',
]);

// Global rate limit for all /api/admin/* endpoints
adminRouter.use(adminApiRateLimiter);

// Public auth-config status for /admin UI (returns booleans only, never secrets)
adminRouter.get('/auth-status', async (_req, res: Response) => {
  try {
    const state = await getPasswordAuthState();
    res.json({
      passwordEnvConfigured: state.envConfigured,
      needsFirstRunClaim: state.needsFirstRunClaim,
      adminUser: state.adminUser,
    });
  } catch (error) {
    const msg = error instanceof Error ? error.message : 'Eroare la verificarea stării.';
    res.status(500).json({ error: msg });
  }
});

// First-run password claim (only active when ADMIN_PASSWORD is unset and no hash exists yet)
adminRouter.post('/claim-password', adminAuthRateLimiter, async (req, res: Response) => {
  const password = typeof req.body?.password === 'string' ? req.body.password : '';
  try {
    const result = await claimInitialAdminPassword(password);
    if (!result.ok) {
      res.status(400).json({ error: result.error });
      return;
    }
    const adminUser = await getConfiguredAdminUsername();
    setAdminSessionCookie(req, res, adminUser);
    res.json({ ok: true, username: adminUser });
  } catch (error) {
    const msg = error instanceof Error ? error.message : 'Eroare la configurarea parolei.';
    res.status(500).json({ error: msg });
  }
});

// Password login (DB scrypt hash or VPS .env ADMIN_PASSWORD)
adminRouter.post('/login', adminAuthRateLimiter, async (req, res: Response) => {
  const username = typeof req.body?.username === 'string' ? req.body.username.trim() : 'admin';
  const password = typeof req.body?.password === 'string' ? req.body.password : '';

  try {
    const expectedUser = await getConfiguredAdminUsername();
    if (!safeEqual(username, expectedUser) || !(await verifyAdminPassword(password))) {
      res.status(401).json({ error: 'Utilizator sau parolă incorectă.' });
      return;
    }
    setAdminSessionCookie(req, res, username);
    res.json({ ok: true, username });
  } catch (error) {
    const msg = error instanceof Error ? error.message : 'Eroare la autentificare.';
    res.status(500).json({ error: msg });
  }
});

adminRouter.post('/logout', (req, res: Response) => {
  clearAdminSessionCookie(req, res);
  res.json({ ok: true });
});

// Change admin username / password from /admin panel
adminRouter.post('/change-password', requireAdmin, adminAuthRateLimiter, async (req: AdminAuthRequest, res: Response) => {
  const currentPassword = typeof req.body?.currentPassword === 'string' ? req.body.currentPassword : '';
  const newPassword = typeof req.body?.newPassword === 'string' ? req.body.newPassword : '';
  const newUsername = typeof req.body?.newUsername === 'string' ? req.body.newUsername : '';

  try {
    const result = await changeAdminCredentials({
      currentPassword,
      newPassword: newPassword || undefined,
      newUsername: newUsername || undefined,
    });
    if (!result.ok) {
      res.status(400).json({ error: result.error || 'Nu am putut actualiza credențialele.' });
      return;
    }
    const finalUsername = result.username || (await getConfiguredAdminUsername());
    setAdminSessionCookie(req, res, finalUsername);
    res.json({ ok: true, username: finalUsername });
  } catch (error) {
    const msg = error instanceof Error ? error.message : 'Eroare la schimbarea parolei.';
    res.status(500).json({ error: msg });
  }
});

// Protected routes below
adminRouter.get('/overview', requireAdmin, async (req: AdminAuthRequest, res: Response) => {
  try {
    const data = await getAdminOverview();
    res.json({
      identity: req.adminIdentity,
      ...data,
    });
  } catch (error) {
    const msg = error instanceof Error ? error.message : 'Eroare la încărcarea datelor.';
    res.status(500).json({ error: msg });
  }
});

adminRouter.patch('/reports/:id', requireAdmin, async (req: AdminAuthRequest, res: Response) => {
  const reportId = Number(req.params['id']);
  const status = req.body?.status;
  if (!Number.isInteger(reportId) || reportId <= 0) {
    res.status(400).json({ error: 'ID raport invalid.' });
    return;
  }
  if (status !== 'approved' && status !== 'hidden' && status !== 'rejected') {
    res.status(400).json({ error: 'Status invalid.' });
    return;
  }

  try {
    const updated = await adminUpdateReportStatus(reportId, status);
    if (!updated) {
      res.status(404).json({ error: 'Raportarea nu există.' });
      return;
    }
    await cacheStore.invalidateKeys('cache:homepage:v1', 'cache:llms:v1', 'cache:rss:v1');
    res.json({ ok: true, report: updated });
  } catch (error) {
    const msg = error instanceof Error ? error.message : 'Eroare la actualizarea raportării.';
    res.status(500).json({ error: msg });
  }
});

adminRouter.delete('/reports/:id', requireAdmin, async (req: AdminAuthRequest, res: Response) => {
  const reportId = Number(req.params['id']);
  if (!Number.isInteger(reportId) || reportId <= 0) {
    res.status(400).json({ error: 'ID raport invalid.' });
    return;
  }

  try {
    const deleted = await adminDeleteReport(reportId);
    if (!deleted) {
      res.status(404).json({ error: 'Raportarea nu există.' });
      return;
    }
    await cacheStore.invalidateKeys('cache:homepage:v1', 'cache:llms:v1', 'cache:rss:v1');
    res.json({ ok: true });
  } catch (error) {
    const msg = error instanceof Error ? error.message : 'Eroare la ștergerea raportării.';
    res.status(500).json({ error: msg });
  }
});

adminRouter.post('/phones/import', requireAdmin, async (req: AdminAuthRequest, res: Response) => {
  const rawPhones = req.body?.phones;
  let items: string[] = [];

  if (typeof rawPhones === 'string') {
    items = rawPhones
      .split(/[\r\n,;]+/)
      .map((s) => s.trim())
      .filter(Boolean);
  } else if (Array.isArray(rawPhones)) {
    items = rawPhones
      .filter((item): item is string => typeof item === 'string')
      .map((s) => s.trim())
      .filter(Boolean);
  } else {
    res.status(400).json({ error: 'Trimite o listă de numere (text pe linii sau array).' });
    return;
  }

  if (items.length === 0) {
    res.status(400).json({ error: 'Lista de numere este goală.' });
    return;
  }

  if (items.length > 500) {
    res.status(400).json({ error: 'Poți importa maximum 500 de numere per cerere.' });
    return;
  }

  try {
    const result = await adminBulkImportPhones(items);
    await cacheStore.invalidateKeys('cache:homepage:v1', 'cache:llms:v1', 'cache:rss:v1');
    res.json({ ok: true, ...result });
  } catch (error) {
    const msg = error instanceof Error ? error.message : 'Eroare la importul numerelor.';
    res.status(500).json({ error: msg });
  }
});

// Add single phone + report from /admin
adminRouter.post('/reports', requireAdmin, async (req: AdminAuthRequest, res: Response) => {
  const rawPhone = typeof req.body?.phone === 'string' ? req.body.phone : '';
  const verdict = typeof req.body?.verdict === 'string' ? req.body.verdict.trim().toLowerCase() : '';
  const category = typeof req.body?.category === 'string' ? req.body.category.trim() : 'Altele';
  const comment = typeof req.body?.comment === 'string' ? req.body.comment : '';

  const canonical = normalizeRomanianPhone(rawPhone);
  if (!canonical) {
    res.status(400).json({ error: 'Număr de telefon invalid pentru România.' });
    return;
  }
  if (!VALID_VERDICTS.includes(verdict as ReportVerdict)) {
    res.status(400).json({ error: 'Verdict invalid (sigur, neutru, spam sau teapa).' });
    return;
  }
  const safeCategory = (REPORT_CATEGORIES as readonly string[]).includes(category) ? category : 'Altele';
  const filtered = validateAndFilterComment(comment);
  if (!filtered.valid) {
    res.status(400).json({ error: filtered.error || 'Comentariu invalid.' });
    return;
  }

  try {
    const adminKey = `admin:${req.adminIdentity?.username || 'admin'}:${Date.now()}`;
    const created = await createPhoneReport({
      canonicalPhone: canonical,
      verdict: verdict as ReportVerdict,
      category: safeCategory,
      comment: filtered.sanitizedComment,
      ipHash: hashIpAddress(adminKey),
    });
    await cacheStore.invalidateKeys('cache:homepage:v1', 'cache:llms:v1', 'cache:rss:v1');
    void notifyIndexNow([`/numar/${canonical}`, '/recente', '/top-spam', '/']);
    void notifyWebSubRss();
    res.json({ ok: true, ...created });
  } catch (error) {
    const msg = error instanceof Error ? error.message : 'Eroare la salvarea raportării.';
    res.status(400).json({ error: msg });
  }
});

// Bulk add phone + report entries from /admin (lines: numar | verdict | categorie | comentariu)
adminRouter.post('/reports/bulk', requireAdmin, async (req: AdminAuthRequest, res: Response) => {
  const rawLines: string = typeof req.body?.lines === 'string' ? req.body.lines : '';
  const entries = rawLines
    .split(/\r?\n/)
    .map((l: string) => l.trim())
    .filter(Boolean);

  if (entries.length === 0) {
    res.status(400).json({ error: 'Introdu cel puțin o linie în format: numar | verdict | categorie | comentariu.' });
    return;
  }
  if (entries.length > 100) {
    res.status(400).json({ error: 'Poți adăuga maximum 100 de raportări per lot.' });
    return;
  }

  let createdCount = 0;
  const createdPhones: string[] = [];
  const errors: string[] = [];

  for (let i = 0; i < entries.length; i++) {
    const parts = entries[i].split('|').map((p: string) => p.trim());
    if (parts.length < 4) {
      errors.push(`Linia ${i + 1}: format invalid (necesită 4 câmpuri separate prin |).`);
      continue;
    }
    const [rawPhone, rawVerdict, rawCategory, ...commentParts] = parts;
    const canonical = normalizeRomanianPhone(rawPhone);
    if (!canonical) {
      errors.push(`Linia ${i + 1}: număr invalid (${rawPhone}).`);
      continue;
    }
    const verdict = rawVerdict.toLowerCase();
    if (!VALID_VERDICTS.includes(verdict as ReportVerdict)) {
      errors.push(`Linia ${i + 1}: verdict invalid (${rawVerdict}; folosește sigur, neutru, spam sau teapa).`);
      continue;
    }
    const safeCategory = (REPORT_CATEGORIES as readonly string[]).includes(rawCategory) ? rawCategory : 'Altele';
    const filtered = validateAndFilterComment(commentParts.join(' | '));
    if (!filtered.valid) {
      errors.push(`Linia ${i + 1}: ${filtered.error}`);
      continue;
    }

    try {
      await createPhoneReport({
        canonicalPhone: canonical,
        verdict: verdict as ReportVerdict,
        category: safeCategory,
        comment: filtered.sanitizedComment,
        ipHash: hashIpAddress(`admin-bulk:${req.adminIdentity?.username || 'admin'}:${Date.now()}:${i}`),
      });
      createdCount += 1;
      createdPhones.push(`/numar/${canonical}`);
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'eroare la salvare';
      errors.push(`Linia ${i + 1} (${canonical}): ${msg}`);
    }
  }

  if (createdCount > 0) {
    await cacheStore.invalidateKeys('cache:homepage:v1', 'cache:llms:v1', 'cache:rss:v1');
    void notifyIndexNow([...createdPhones, '/recente', '/top-spam', '/']);
    void notifyWebSubRss();
  }

  res.json({
    ok: true,
    created: createdCount,
    failed: errors.length,
    errors: errors.slice(0, 20),
  });
});

// ============================================================
// Pagini personalizate CMS (/api/admin/pages)
// ============================================================
adminRouter.get('/pages', requireAdmin, async (_req: AdminAuthRequest, res: Response) => {
  try {
    const pages = await getAllCustomPages();
    res.json({ pages });
  } catch (error) {
    const msg = error instanceof Error ? error.message : 'Eroare la încărcarea paginilor.';
    res.status(500).json({ error: msg });
  }
});

adminRouter.post('/pages', requireAdmin, async (req: AdminAuthRequest, res: Response) => {
  const title = typeof req.body?.title === 'string' ? req.body.title.trim() : '';
  const rawSlug = typeof req.body?.slug === 'string' && req.body.slug.trim() ? req.body.slug : title;
  const slug = normalizePageSlug(rawSlug);
  const metaDescription = typeof req.body?.metaDescription === 'string' ? req.body.metaDescription.trim().slice(0, 320) : '';
  const content = typeof req.body?.content === 'string' ? req.body.content.trim() : '';
  const showInNav = Boolean(req.body?.showInNav);
  const showInFooter = req.body?.showInFooter !== false;
  const isPublished = req.body?.isPublished !== false;

  if (title.length < 2 || title.length > 180) {
    res.status(400).json({ error: 'Titlul paginii trebuie să aibă între 2 și 180 de caractere.' });
    return;
  }
  if (slug.length < 2 || RESERVED_SLUGS.has(slug)) {
    res.status(400).json({ error: 'Slug URL invalid sau rezervat de sistem.' });
    return;
  }
  if (content.length < 5) {
    res.status(400).json({ error: 'Conținutul paginii trebuie să aibă cel puțin 5 caractere.' });
    return;
  }

  try {
    const page = await createCustomPage({
      slug,
      title,
      metaDescription,
      content,
      showInNav,
      showInFooter,
      isPublished,
    });
    await cacheStore.invalidateKeys('cache:site-chrome:v1');
    if (isPublished) {
      void notifyIndexNow([`/pagina/${page.slug}`, '/']);
    }
    res.json({ ok: true, page });
  } catch (error) {
    const msg = error instanceof Error ? error.message : 'Eroare la crearea paginii.';
    res.status(400).json({ error: msg });
  }
});

adminRouter.patch('/pages/:id', requireAdmin, async (req: AdminAuthRequest, res: Response) => {
  const id = Number(req.params['id']);
  if (!Number.isInteger(id) || id <= 0) {
    res.status(400).json({ error: 'ID pagină invalid.' });
    return;
  }

  const updates: Parameters<typeof updateCustomPage>[1] = {};
  if (typeof req.body?.title === 'string') {
    const t = req.body.title.trim();
    if (t.length < 2 || t.length > 180) {
      res.status(400).json({ error: 'Titlul trebuie să aibă între 2 și 180 de caractere.' });
      return;
    }
    updates.title = t;
  }
  if (typeof req.body?.slug === 'string') {
    const s = normalizePageSlug(req.body.slug);
    if (s.length < 2 || RESERVED_SLUGS.has(s)) {
      res.status(400).json({ error: 'Slug URL invalid sau rezervat.' });
      return;
    }
    updates.slug = s;
  }
  if (typeof req.body?.metaDescription === 'string') {
    updates.metaDescription = req.body.metaDescription.trim().slice(0, 320);
  }
  if (typeof req.body?.content === 'string') {
    const c = req.body.content.trim();
    if (c.length < 5) {
      res.status(400).json({ error: 'Conținutul trebuie să aibă cel puțin 5 caractere.' });
      return;
    }
    updates.content = c;
  }
  if (typeof req.body?.showInNav === 'boolean') updates.showInNav = req.body.showInNav;
  if (typeof req.body?.showInFooter === 'boolean') updates.showInFooter = req.body.showInFooter;
  if (typeof req.body?.isPublished === 'boolean') updates.isPublished = req.body.isPublished;

  try {
    const updated = await updateCustomPage(id, updates);
    if (!updated) {
      res.status(404).json({ error: 'Pagina nu există.' });
      return;
    }
    await cacheStore.invalidateKeys('cache:site-chrome:v1');
    res.json({ ok: true, page: updated });
  } catch (error) {
    const msg = error instanceof Error ? error.message : 'Eroare la actualizarea paginii.';
    res.status(400).json({ error: msg });
  }
});

adminRouter.delete('/pages/:id', requireAdmin, async (req: AdminAuthRequest, res: Response) => {
  const id = Number(req.params['id']);
  if (!Number.isInteger(id) || id <= 0) {
    res.status(400).json({ error: 'ID pagină invalid.' });
    return;
  }

  try {
    const deleted = await deleteCustomPage(id);
    if (!deleted) {
      res.status(404).json({ error: 'Pagina nu există.' });
      return;
    }
    await cacheStore.invalidateKeys('cache:site-chrome:v1');
    res.json({ ok: true });
  } catch (error) {
    const msg = error instanceof Error ? error.message : 'Eroare la ștergerea paginii.';
    res.status(500).json({ error: msg });
  }
});

// ============================================================
// Reclame & Bannere (/api/admin/ads — inclusiv reclame plimbătoare)
// ============================================================
adminRouter.get('/ads', requireAdmin, async (_req: AdminAuthRequest, res: Response) => {
  try {
    const ads = await getAllSiteAds();
    res.json({ ads });
  } catch (error) {
    const msg = error instanceof Error ? error.message : 'Eroare la încărcarea reclamelor.';
    res.status(500).json({ error: msg });
  }
});

adminRouter.post('/ads', requireAdmin, async (req: AdminAuthRequest, res: Response) => {
  const title = typeof req.body?.title === 'string' ? req.body.title.trim() : '';
  const bodyText = typeof req.body?.bodyText === 'string' ? req.body.bodyText.trim().slice(0, 280) : '';
  const ctaText =
    typeof req.body?.ctaText === 'string' && req.body.ctaText.trim()
      ? req.body.ctaText.trim().slice(0, 60)
      : 'Vezi oferta';
  const targetUrl = typeof req.body?.targetUrl === 'string' ? req.body.targetUrl.trim() : '';
  const rawImage = typeof req.body?.imageUrl === 'string' ? req.body.imageUrl.trim() : '';
  const placement = typeof req.body?.placement === 'string' ? req.body.placement.trim() : 'floating_mover';
  const speed = typeof req.body?.speed === 'string' ? req.body.speed.trim() : 'normal';
  const accentColor = typeof req.body?.accentColor === 'string' ? req.body.accentColor.trim() : 'blue';
  const dismissible = req.body?.dismissible !== false;
  const isActive = req.body?.isActive !== false;

  if (title.length < 2 || title.length > 120) {
    res.status(400).json({ error: 'Titlul reclamei trebuie să aibă între 2 și 120 de caractere.' });
    return;
  }
  if (!isSafeHttpOrRelativeUrl(targetUrl)) {
    res.status(400).json({ error: 'Link-ul destinație trebuie să înceapă cu https://, http:// sau /.' });
    return;
  }
  if (rawImage && !isSafeHttpOrRelativeUrl(rawImage)) {
    res.status(400).json({ error: 'URL-ul imaginii trebuie să înceapă cu https://, http:// sau /.' });
    return;
  }
  if (!VALID_AD_PLACEMENTS.has(placement)) {
    res.status(400).json({ error: 'Tip de poziționare invalid.' });
    return;
  }

  try {
    const ad = await createSiteAd({
      title,
      bodyText,
      ctaText,
      targetUrl,
      imageUrl: rawImage || null,
      placement,
      speed: VALID_AD_SPEEDS.has(speed) ? speed : 'normal',
      accentColor: VALID_AD_COLORS.has(accentColor) ? accentColor : 'blue',
      dismissible,
      isActive,
    });
    await cacheStore.invalidateKeys('cache:site-chrome:v1');
    res.json({ ok: true, ad });
  } catch (error) {
    const msg = error instanceof Error ? error.message : 'Eroare la crearea reclamei.';
    res.status(500).json({ error: msg });
  }
});

adminRouter.patch('/ads/:id', requireAdmin, async (req: AdminAuthRequest, res: Response) => {
  const id = Number(req.params['id']);
  if (!Number.isInteger(id) || id <= 0) {
    res.status(400).json({ error: 'ID reclamă invalid.' });
    return;
  }

  const updates: Parameters<typeof updateSiteAd>[1] = {};
  if (typeof req.body?.title === 'string') {
    const t = req.body.title.trim();
    if (t.length < 2 || t.length > 120) {
      res.status(400).json({ error: 'Titlul trebuie să aibă între 2 și 120 de caractere.' });
      return;
    }
    updates.title = t;
  }
  if (typeof req.body?.bodyText === 'string') updates.bodyText = req.body.bodyText.trim().slice(0, 280);
  if (typeof req.body?.ctaText === 'string' && req.body.ctaText.trim()) {
    updates.ctaText = req.body.ctaText.trim().slice(0, 60);
  }
  if (typeof req.body?.targetUrl === 'string') {
    const u = req.body.targetUrl.trim();
    if (!isSafeHttpOrRelativeUrl(u)) {
      res.status(400).json({ error: 'URL destinație invalid.' });
      return;
    }
    updates.targetUrl = u;
  }
  if (typeof req.body?.imageUrl === 'string') {
    const img = req.body.imageUrl.trim();
    if (img && !isSafeHttpOrRelativeUrl(img)) {
      res.status(400).json({ error: 'URL imagine invalid.' });
      return;
    }
    updates.imageUrl = img || null;
  }
  if (typeof req.body?.placement === 'string' && VALID_AD_PLACEMENTS.has(req.body.placement)) {
    updates.placement = req.body.placement;
  }
  if (typeof req.body?.speed === 'string' && VALID_AD_SPEEDS.has(req.body.speed)) {
    updates.speed = req.body.speed;
  }
  if (typeof req.body?.accentColor === 'string' && VALID_AD_COLORS.has(req.body.accentColor)) {
    updates.accentColor = req.body.accentColor;
  }
  if (typeof req.body?.dismissible === 'boolean') updates.dismissible = req.body.dismissible;
  if (typeof req.body?.isActive === 'boolean') updates.isActive = req.body.isActive;

  try {
    const updated = await updateSiteAd(id, updates);
    if (!updated) {
      res.status(404).json({ error: 'Reclama nu există.' });
      return;
    }
    await cacheStore.invalidateKeys('cache:site-chrome:v1');
    res.json({ ok: true, ad: updated });
  } catch (error) {
    const msg = error instanceof Error ? error.message : 'Eroare la actualizarea reclamei.';
    res.status(500).json({ error: msg });
  }
});

adminRouter.delete('/ads/:id', requireAdmin, async (req: AdminAuthRequest, res: Response) => {
  const id = Number(req.params['id']);
  if (!Number.isInteger(id) || id <= 0) {
    res.status(400).json({ error: 'ID reclamă invalid.' });
    return;
  }

  try {
    const deleted = await deleteSiteAd(id);
    if (!deleted) {
      res.status(404).json({ error: 'Reclama nu există.' });
      return;
    }
    await cacheStore.invalidateKeys('cache:site-chrome:v1');
    res.json({ ok: true });
  } catch (error) {
    const msg = error instanceof Error ? error.message : 'Eroare la ștergerea reclamei.';
    res.status(500).json({ error: msg });
  }
});

adminRouter.post('/phones/block', requireAdmin, async (req: AdminAuthRequest, res: Response) => {
  const rawPhone = typeof req.body?.phone === 'string' ? req.body.phone : '';
  const block = Boolean(req.body?.block);
  const deleteReports = Boolean(req.body?.deleteReports);
  const reason = typeof req.body?.reason === 'string' ? req.body.reason.trim() : undefined;

  const canonical = normalizeRomanianPhone(rawPhone);
  if (!canonical) {
    res.status(400).json({ error: 'Număr de telefon invalid.' });
    return;
  }

  try {
    const updated = await adminBlockOrUnblockPhone({
      canonicalPhone: canonical,
      block,
      reason,
      deleteReports,
    });
    await cacheStore.invalidateKeys('cache:homepage:v1', 'cache:llms:v1', 'cache:rss:v1');
    res.json({ ok: true, phone: updated });
  } catch (error) {
    const msg = error instanceof Error ? error.message : 'Eroare la actualizarea numărului.';
    res.status(500).json({ error: msg });
  }
});

adminRouter.post('/removal-requests/:id', requireAdmin, async (req: AdminAuthRequest, res: Response) => {
  const requestId = Number(req.params['id']);
  const decision = req.body?.decision;
  const adminNote = typeof req.body?.adminNote === 'string' ? req.body.adminNote.trim() : undefined;

  if (!Number.isInteger(requestId) || requestId <= 0) {
    res.status(400).json({ error: 'ID cerere invalid.' });
    return;
  }
  if (decision !== 'approved' && decision !== 'rejected') {
    res.status(400).json({ error: 'Decizie invalidă (approved sau rejected).' });
    return;
  }

  try {
    const processed = await adminProcessRemovalRequest({ requestId, decision, adminNote });
    if (!processed) {
      res.status(404).json({ error: 'Cererea GDPR nu a fost găsită.' });
      return;
    }
    await cacheStore.invalidateKeys('cache:homepage:v1', 'cache:llms:v1', 'cache:rss:v1');
    res.json({ ok: true, request: processed });
  } catch (error) {
    const msg = error instanceof Error ? error.message : 'Eroare la procesarea cererii GDPR.';
    res.status(500).json({ error: msg });
  }
});

// ============================================================
// Statistici detaliate vizitatori & trafic (/api/admin/analytics)
// ============================================================
adminRouter.get('/analytics', requireAdmin, async (_req: AdminAuthRequest, res: Response) => {
  try {
    const onlineNow = await cacheStore.getOnlineVisitorCount();
    const analytics = await getDetailedAdminAnalytics(onlineNow);
    res.json(analytics);
  } catch (error) {
    const msg = error instanceof Error ? error.message : 'Eroare la încărcarea statisticilor.';
    res.status(500).json({ error: msg });
  }
});

// ============================================================
// Protecție Anti-Boți & IP Banning (/api/admin/security)
// ============================================================
adminRouter.get('/security', requireAdmin, async (_req: AdminAuthRequest, res: Response) => {
  try {
    const security = await getAdminBotSecurityData();
    res.json(security);
  } catch (error) {
    const msg = error instanceof Error ? error.message : 'Eroare la încărcarea datelor anti-bot.';
    res.status(500).json({ error: msg });
  }
});

adminRouter.post('/security/strict-mode', requireAdmin, async (req: AdminAuthRequest, res: Response) => {
  const enabled = Boolean(req.body?.enabled);
  try {
    await setAdminSetting('anti_bot_strict_mode', enabled ? 'true' : 'false');
    await invalidateStrictModeCache();
    res.json({ ok: true, strictMode: enabled });
  } catch (error) {
    const msg = error instanceof Error ? error.message : 'Eroare la actualizarea modului strict.';
    res.status(500).json({ error: msg });
  }
});

adminRouter.post('/security/ban-ip', requireAdmin, async (req: AdminAuthRequest, res: Response) => {
  const ipRaw = typeof req.body?.ip === 'string' ? req.body.ip.trim() : '';
  const reason =
    typeof req.body?.reason === 'string' && req.body.reason.trim().length > 0
      ? req.body.reason.trim()
      : 'Blocat manual de administrator';
  const hoursRaw = req.body?.hours;
  const hours = typeof hoursRaw === 'number' && Number.isFinite(hoursRaw) && hoursRaw > 0 ? hoursRaw : null;

  if (!ipRaw || ipRaw.length < 4 || ipRaw.length > 64 || /\s/.test(ipRaw)) {
    res.status(400).json({ error: 'Introdu o adresă IP validă (ex: 185.220.101.4).' });
    return;
  }

  try {
    const ipHash = hashIpAddress(ipRaw);
    const ipMasked = maskIpAddress(ipRaw);
    const ttlSeconds = hours ? Math.round(hours * 3600) : null;
    await cacheStore.setIpBan(ipHash, reason, ttlSeconds);
    const saved = await upsertBlockedIp({
      ipHash,
      ipMasked,
      reason,
      source: 'manual',
      ttlSeconds,
    });
    res.json({ ok: true, ban: saved });
  } catch (error) {
    const msg = error instanceof Error ? error.message : 'Nu am putut bloca IP-ul.';
    res.status(500).json({ error: msg });
  }
});

adminRouter.delete('/security/ban-ip/:id', requireAdmin, async (req: AdminAuthRequest, res: Response) => {
  const id = Number(req.params['id']);
  if (!Number.isInteger(id) || id <= 0) {
    res.status(400).json({ error: 'ID ban invalid.' });
    return;
  }

  try {
    const removed = await removeBlockedIpById(id);
    if (!removed) {
      res.status(404).json({ error: 'Înregistrarea nu a fost găsită.' });
      return;
    }
    await cacheStore.clearIpBan(removed.ipHash);
    res.json({ ok: true });
  } catch (error) {
    const msg = error instanceof Error ? error.message : 'Nu am putut debloca IP-ul.';
    res.status(500).json({ error: msg });
  }
});

// ============================================================
// Moderare Comunitate: Chat Live & Forum Q&A (/api/admin/community)
// ============================================================
adminRouter.get('/community', requireAdmin, async (_req: AdminAuthRequest, res: Response) => {
  try {
    const data = await getAdminCommunityData();
    res.json(data);
  } catch (error) {
    const msg = error instanceof Error ? error.message : 'Eroare la încărcarea comunității.';
    res.status(500).json({ error: msg });
  }
});

adminRouter.post('/chat', requireAdmin, async (req: AdminAuthRequest, res: Response) => {
  const rawRoom = typeof req.body?.room === 'string' ? req.body.room.trim() : 'general';
  const room = isValidChatRoom(rawRoom) ? rawRoom : 'general';
  const rawMessage = typeof req.body?.message === 'string' ? req.body.message.trim() : '';
  const authorName =
    typeof req.body?.authorName === 'string' && req.body.authorName.trim().length >= 2
      ? req.body.authorName.trim().slice(0, 35)
      : 'Echipa CineMaSunat';

  if (rawMessage.length < 2 || rawMessage.length > 500) {
    res.status(400).json({ error: 'Mesajul oficial trebuie să aibă între 2 și 500 de caractere.' });
    return;
  }

  try {
    const saved = await createChatMessage({
      room,
      authorName,
      message: rawMessage,
      ipHash: 'admin-official',
      isAdmin: true,
    });
    emitChatMessage(saved);
    res.status(201).json({ ok: true, message: saved });
  } catch (error) {
    const msg = error instanceof Error ? error.message : 'Eroare la trimiterea anunțului.';
    res.status(500).json({ error: msg });
  }
});

adminRouter.delete('/chat/:id', requireAdmin, async (req: AdminAuthRequest, res: Response) => {
  const id = Number(req.params['id']);
  if (!Number.isInteger(id) || id <= 0) {
    res.status(400).json({ error: 'ID mesaj invalid.' });
    return;
  }

  try {
    const deleted = await adminDeleteChatMessage(id);
    if (!deleted) {
      res.status(404).json({ error: 'Mesajul nu a fost găsit.' });
      return;
    }
    emitChatDelete(deleted.id, deleted.room);
    res.json({ ok: true });
  } catch (error) {
    const msg = error instanceof Error ? error.message : 'Eroare la ștergerea mesajului.';
    res.status(500).json({ error: msg });
  }
});

adminRouter.patch('/forum/topics/:id', requireAdmin, async (req: AdminAuthRequest, res: Response) => {
  const id = Number(req.params['id']);
  if (!Number.isInteger(id) || id <= 0) {
    res.status(400).json({ error: 'ID discuție invalid.' });
    return;
  }

  const updates: { isPinned?: boolean; isSolved?: boolean; status?: 'visible' | 'hidden' } = {};
  if (typeof req.body?.isPinned === 'boolean') updates.isPinned = req.body.isPinned;
  if (typeof req.body?.isSolved === 'boolean') updates.isSolved = req.body.isSolved;
  if (req.body?.status === 'visible' || req.body?.status === 'hidden') updates.status = req.body.status;

  try {
    const updated = await adminUpdateForumTopic(id, updates);
    if (!updated) {
      res.status(404).json({ error: 'Discuția nu a fost găsită.' });
      return;
    }
    res.json({ ok: true, topic: updated });
  } catch (error) {
    const msg = error instanceof Error ? error.message : 'Eroare la actualizarea discuției.';
    res.status(500).json({ error: msg });
  }
});

adminRouter.delete('/forum/topics/:id', requireAdmin, async (req: AdminAuthRequest, res: Response) => {
  const id = Number(req.params['id']);
  if (!Number.isInteger(id) || id <= 0) {
    res.status(400).json({ error: 'ID discuție invalid.' });
    return;
  }

  try {
    const deleted = await adminDeleteForumTopic(id);
    if (!deleted) {
      res.status(404).json({ error: 'Discuția nu a fost găsită.' });
      return;
    }
    res.json({ ok: true });
  } catch (error) {
    const msg = error instanceof Error ? error.message : 'Eroare la ștergerea discuției.';
    res.status(500).json({ error: msg });
  }
});

adminRouter.post('/forum/topics/:id/reply', requireAdmin, async (req: AdminAuthRequest, res: Response) => {
  const topicId = Number(req.params['id']);
  if (!Number.isInteger(topicId) || topicId <= 0) {
    res.status(400).json({ error: 'ID discuție invalid.' });
    return;
  }
  const body = typeof req.body?.body === 'string' ? req.body.body.trim() : '';
  if (body.length < 3 || body.length > 2000) {
    res.status(400).json({ error: 'Răspunsul oficial trebuie să aibă între 3 și 2000 de caractere.' });
    return;
  }

  try {
    const result = await createForumReply({
      topicId,
      authorName: 'Echipa CineMaSunat',
      body,
      ipHash: 'admin-official',
      isAdmin: true,
    });
    if (!result) {
      res.status(404).json({ error: 'Discuția nu există sau este ascunsă.' });
      return;
    }
    res.status(201).json({ ok: true, reply: result.reply });
  } catch (error) {
    const msg = error instanceof Error ? error.message : 'Eroare la trimiterea răspunsului.';
    res.status(500).json({ error: msg });
  }
});

adminRouter.delete('/forum/replies/:id', requireAdmin, async (req: AdminAuthRequest, res: Response) => {
  const id = Number(req.params['id']);
  if (!Number.isInteger(id) || id <= 0) {
    res.status(400).json({ error: 'ID răspuns invalid.' });
    return;
  }

  try {
    const deleted = await adminDeleteForumReply(id);
    if (!deleted) {
      res.status(404).json({ error: 'Răspunsul nu a fost găsit.' });
      return;
    }
    res.json({ ok: true });
  } catch (error) {
    const msg = error instanceof Error ? error.message : 'Eroare la ștergerea răspunsului.';
    res.status(500).json({ error: msg });
  }
});
