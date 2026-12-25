import { Router, type Request, type Response } from 'express';
import { getClientIp, hashIpAddress } from '../lib/moderation.ts';
import { getPhoneRecordsByCanonicals, incrementSiteAdClick, voteOnReport } from '../db/queries.ts';
import { searchRateLimiter, voteRateLimiter } from '../middleware/rateLimit.ts';
import { analyzeSuspiciousMessage } from '../lib/sms-analyzer.ts';
import { formatRomanianPhone } from '../lib/phone-ro.ts';
import { getRiskPresentation } from '../lib/risk.ts';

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

// Privacy-first SMS / WhatsApp / Link scam analyzer (zero storage of user message)
apiRouter.post('/analyze-sms', searchRateLimiter, async (req: Request, res: Response) => {
  const rawText = typeof req.body?.text === 'string' ? req.body.text.trim() : '';
  if (rawText.length < 5) {
    res.status(400).json({ error: 'Introdu cel puțin 5 caractere (un SMS, mesaj sau link de verificat).' });
    return;
  }
  if (rawText.length > 2000) {
    res.status(400).json({ error: 'Textul poate avea maximum 2000 de caractere.' });
    return;
  }

  try {
    const analysis = analyzeSuspiciousMessage(rawText);
    const dbRecords = await getPhoneRecordsByCanonicals(analysis.extractedPhones);
    const recordMap = new Map(dbRecords.map((r) => [r.phone, r]));

    const enrichedPhones = analysis.extractedPhones.map((canon) => {
      const rec = recordMap.get(canon);
      if (!rec || rec.isBlocked || rec.reportCount === 0) {
        return {
          phone: canon,
          displayPhone: formatRomanianPhone(canon),
          reportCount: 0,
          riskScore: 0,
          riskLabel: 'neutru',
          riskTitle: 'Fără raportări încă',
        };
      }
      const pres = getRiskPresentation(rec.riskLabel, rec.riskScore, rec.reportCount);
      return {
        phone: canon,
        displayPhone: rec.displayPhone,
        reportCount: rec.reportCount,
        riskScore: rec.riskScore,
        riskLabel: rec.riskLabel,
        riskTitle: pres.title,
      };
    });

    // Boost score if any extracted phone is already flagged as spam/teapa in CineMaSunat DB
    let adjustedScore = analysis.score;
    const signals = [...analysis.signals];
    for (const ph of enrichedPhones) {
      if (ph.reportCount > 0 && (ph.riskLabel === 'teapa' || ph.riskLabel === 'spam')) {
        const pts = ph.riskLabel === 'teapa' ? 50 : 30;
        adjustedScore = Math.min(100, adjustedScore + pts);
        signals.unshift({
          severity: ph.riskLabel === 'teapa' ? 'critic' : 'ridicat',
          title: `Numărul ${ph.displayPhone} este deja raportat pe CineMaSunat (${ph.riskTitle})`,
          detail: `Acest număr are deja ${ph.reportCount} ${ph.reportCount === 1 ? 'raportare' : 'raportări'} și un scor de risc de ${ph.riskScore}% în baza comunității.`,
          points: pts,
        });
      }
    }

    let level = analysis.level;
    let verdictTitle = analysis.verdictTitle;
    let verdictSummary = analysis.verdictSummary;
    if (adjustedScore >= 70 && level !== 'critic') {
      level = 'critic';
      verdictTitle = 'PERICOL CRITIC – Probabilitate foarte mare de Țeapă / Phishing!';
      verdictSummary =
        'Mesajul conține semnale grave de fraudă sau un număr deja raportat ca periculos. NU da click și NU oferi date personale sau bancare.';
    } else if (adjustedScore >= 40 && level === 'scazut') {
      level = 'ridicat';
      verdictTitle = 'Risc ridicat – Mesaj foarte suspect';
      verdictSummary =
        'Am detectat semnale clare asociate tentativelor de înșelăciune sau un număr raportat ca spam.';
    }

    res.json({
      ok: true,
      score: adjustedScore,
      level,
      verdictTitle,
      verdictSummary,
      signals,
      urls: analysis.urls,
      phones: enrichedPhones,
      nextSteps: analysis.nextSteps,
    });
  } catch (error) {
    console.error('SMS analysis failed:', error);
    res.status(500).json({ error: 'Nu am putut analiza mesajul momentan. Încearcă din nou.' });
  }
});
