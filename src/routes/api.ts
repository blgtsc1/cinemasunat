import { Router, type Request, type Response } from 'express';
import { getClientIp, hashIpAddress } from '../lib/moderation.ts';
import { incrementSiteAdClick, voteOnReport } from '../db/queries.ts';
import { voteRateLimiter } from '../middleware/rateLimit.ts';

export const apiRouter = Router();

apiRouter.post('/reports/:id/helpful', voteRateLimiter, async (req: Request, res: Response) => {
  const reportId = Number(req.params['id']);
  if (!Number.isInteger(reportId) || reportId <= 0) {
    res.status(400).json({ error: 'ID raport invalid.' });
    return;
  }

  try {
    const ipHash = hashIpAddress(getClientIp(req));
    const result = await voteOnReport({ reportId, ipHash, voteType: 'helpful' });
    if (!result.ok) {
      if (result.reason === 'not_found') {
        res.status(404).json({ error: 'Comentariul nu a fost găsit.' });
        return;
      }
      res.status(409).json({
        error: 'Ai votat deja acest comentariu ca fiind util.',
        helpfulCount: result.helpfulCount,
      });
      return;
    }

    res.json({ ok: true, helpfulCount: result.helpfulCount });
  } catch (error) {
    const message = error instanceof Error ? error.message : 'Eroare la votare.';
    res.status(500).json({ error: message });
  }
});

apiRouter.post('/reports/:id/flag', voteRateLimiter, async (req: Request, res: Response) => {
  const reportId = Number(req.params['id']);
  if (!Number.isInteger(reportId) || reportId <= 0) {
    res.status(400).json({ error: 'ID raport invalid.' });
    return;
  }

  try {
    const ipHash = hashIpAddress(getClientIp(req));
    const result = await voteOnReport({ reportId, ipHash, voteType: 'flag' });
    if (!result.ok) {
      if (result.reason === 'not_found') {
        res.status(404).json({ error: 'Comentariul nu a fost găsit.' });
        return;
      }
      res.status(409).json({
        error: 'Ai raportat deja acest comentariu pentru moderare.',
        flagCount: result.flagCount,
      });
      return;
    }

    res.json({
      ok: true,
      flagCount: result.flagCount,
      message: 'Comentariul a fost semnalat moderatorilor.',
    });
  } catch (error) {
    const message = error instanceof Error ? error.message : 'Eroare la raportare.';
    res.status(500).json({ error: message });
  }
});

apiRouter.post('/ads/:id/click', voteRateLimiter, async (req: Request, res: Response) => {
  const adId = Number(req.params['id']);
  if (!Number.isInteger(adId) || adId <= 0) {
    res.status(400).json({ error: 'ID reclamă invalid.' });
    return;
  }
  try {
    const updated = await incrementSiteAdClick(adId);
    res.json({ ok: Boolean(updated) });
  } catch {
    res.status(200).json({ ok: false });
  }
});
