import { Router, type Response } from 'express';
import {
  claimInitialAdminPassword,
  clearAdminSessionCookie,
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
  adminDeleteReport,
  adminProcessRemovalRequest,
  adminUpdateReportStatus,
  getAdminOverview,
} from '../db/queries.ts';
import { normalizeRomanianPhone } from '../lib/phone-ro.ts';
import { cacheStore } from '../lib/redis.ts';
import { hashIpAddress } from '../lib/moderation.ts';
import { invalidateStrictModeCache, maskIpAddress } from '../middleware/antiBot.ts';
import {
  getAdminBotSecurityData,
  getDetailedAdminAnalytics,
  removeBlockedIpById,
  setAdminSetting,
  upsertBlockedIp,
} from '../lib/analytics-db.ts';

export const adminRouter = Router();

// Global rate limit for all /api/admin/* endpoints
adminRouter.use(adminApiRateLimiter);

// Public auth-config status for /admin UI (returns booleans only, never secrets)
adminRouter.get('/auth-status', async (_req, res: Response) => {
  try {
    const state = await getPasswordAuthState();
    res.json({
      passwordEnvConfigured: state.envConfigured,
      needsFirstRunClaim: state.needsFirstRunClaim,
      adminUser: process.env['ADMIN_USER']?.trim() || 'admin',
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
    const adminUser = process.env['ADMIN_USER']?.trim() || 'admin';
    setAdminSessionCookie(req, res, adminUser);
    res.json({ ok: true, username: adminUser });
  } catch (error) {
    const msg = error instanceof Error ? error.message : 'Eroare la configurarea parolei.';
    res.status(500).json({ error: msg });
  }
});

// Password login (VPS / .env ADMIN_PASSWORD or claimed hash)
adminRouter.post('/login', adminAuthRateLimiter, async (req, res: Response) => {
  const username = typeof req.body?.username === 'string' ? req.body.username.trim() : 'admin';
  const password = typeof req.body?.password === 'string' ? req.body.password : '';
  const expectedUser = process.env['ADMIN_USER']?.trim() || 'admin';

  try {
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
