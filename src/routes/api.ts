import { Router, type Request, type Response } from 'express';
import {
  getClientIp,
  hashIpAddress,
  validateAuthorName,
  validateCommunityText,
} from '../lib/moderation.ts';
import {
  createChatMessage,
  getPhoneRecordsByCanonicals,
  getRecentChatMessages,
  incrementSiteAdClick,
  upvoteForumReply,
  voteOnReport,
} from '../db/queries.ts';
import {
  chatPostRateLimiter,
  publicPageRateLimiter,
  searchRateLimiter,
  voteRateLimiter,
} from '../middleware/rateLimit.ts';
import { analyzeSuspiciousMessage } from '../lib/sms-analyzer.ts';
import { formatRomanianPhone } from '../lib/phone-ro.ts';
import { getRiskPresentation } from '../lib/risk.ts';
import { verifyFormBotSubmission } from '../middleware/antiBot.ts';
import {
  decrementOnlineChat,
  emitChatMessage,
  getOnlineChatCount,
  incrementOnlineChat,
  isValidChatRoom,
  subscribeChat,
} from '../lib/chat-bus.ts';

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

// ============================================================
// Live Chat API (SSE + Polling Fallback + Moderated POST)
// ============================================================
apiRouter.get('/chat/messages', publicPageRateLimiter, async (req: Request, res: Response) => {
  const rawRoom = typeof req.query['room'] === 'string' ? req.query['room'].trim() : 'general';
  const room = isValidChatRoom(rawRoom) ? rawRoom : 'general';
  const afterIdRaw = typeof req.query['afterId'] === 'string' ? Number(req.query['afterId']) : 0;
  const afterId = Number.isInteger(afterIdRaw) && afterIdRaw > 0 ? afterIdRaw : undefined;

  const messages = await getRecentChatMessages(room, 60, afterId);
  res.setHeader('Cache-Control', 'no-store');
  res.json({
    ok: true,
    room,
    onlineCount: getOnlineChatCount(),
    messages,
  });
});

apiRouter.get('/chat/stream', (req: Request, res: Response) => {
  const rawRoom = typeof req.query['room'] === 'string' ? req.query['room'].trim() : 'general';
  const room = isValidChatRoom(rawRoom) ? rawRoom : 'general';

  res.status(200);
  res.setHeader('Content-Type', 'text/event-stream; charset=utf-8');
  res.setHeader('Cache-Control', 'no-cache, no-transform');
  res.setHeader('Connection', 'keep-alive');
  res.setHeader('X-Accel-Buffering', 'no');
  res.flushHeaders?.();

  const onlineCount = incrementOnlineChat();
  res.write(`event: hello\ndata: ${JSON.stringify({ room, onlineCount })}\n\n`);

  const unsubscribe = subscribeChat((event) => {
    try {
      if (event.type === 'message' && event.data.room === room) {
        res.write(`event: message\ndata: ${JSON.stringify(event.data)}\n\n`);
      } else if (event.type === 'delete') {
        if (!event.room || event.room === room) {
          res.write(`event: delete\ndata: ${JSON.stringify({ id: event.id })}\n\n`);
        }
      }
    } catch {
      // Socket likely closed
    }
  });

  const heartbeat = setInterval(() => {
    try {
      res.write(`: ping ${Date.now()}\n\n`);
    } catch {
      clearInterval(heartbeat);
    }
  }, 25000);
  heartbeat.unref?.();

  let closed = false;
  const cleanup = () => {
    if (closed) return;
    closed = true;
    clearInterval(heartbeat);
    unsubscribe();
    decrementOnlineChat();
  };

  req.on('close', cleanup);
  req.on('error', cleanup);
});

apiRouter.post('/chat/messages', chatPostRateLimiter, async (req: Request, res: Response) => {
  const honeypot = typeof req.body?.website === 'string' ? req.body.website.trim() : '';
  if (honeypot.length > 0) {
    res.status(400).json({ error: 'Cerere respinsă de filtrul anti-bot.' });
    return;
  }

  const botSig = typeof req.body?._bot_sig === 'string' ? req.body._bot_sig.trim() : '';
  const botJs = typeof req.body?._bot_js === 'string' ? req.body._bot_js.trim() : '';
  const check = verifyFormBotSubmission({
    purpose: 'chat-msg',
    token: botSig,
    jsProof: botJs,
    minSeconds: 1,
  });
  if (!check.ok) {
    res.status(403).json({ error: check.message });
    return;
  }

  const rawRoom = typeof req.body?.room === 'string' ? req.body.room.trim() : 'general';
  if (!isValidChatRoom(rawRoom)) {
    res.status(400).json({ error: 'Cameră de chat invalidă.' });
    return;
  }

  const authorCheck = validateAuthorName(req.body?.authorName);
  if (!authorCheck.valid) {
    res.status(400).json({ error: authorCheck.error });
    return;
  }

  const msgCheck = validateCommunityText(req.body?.message, {
    fieldLabel: 'Mesajul',
    minLen: 2,
    maxLen: 320,
    preserveNewlines: false,
  });
  if (!msgCheck.valid) {
    res.status(400).json({ error: msgCheck.error });
    return;
  }

  try {
    const ipHash = hashIpAddress(getClientIp(req));
    const saved = await createChatMessage({
      room: rawRoom,
      authorName: authorCheck.sanitized,
      message: msgCheck.sanitized,
      ipHash,
      isAdmin: false,
    });

    emitChatMessage(saved);
    res.status(201).json({ ok: true, message: saved });
  } catch (error) {
    const message = error instanceof Error ? error.message : 'Eroare la trimiterea mesajului.';
    res.status(500).json({ error: message });
  }
});

// ============================================================
// Forum Reply Helpful Upvote
// ============================================================
apiRouter.post('/forum/replies/:id/helpful', voteRateLimiter, async (req: Request, res: Response) => {
  const replyId = Number(req.params['id']);
  if (!Number.isInteger(replyId) || replyId <= 0) {
    res.status(400).json({ error: 'ID răspuns invalid.' });
    return;
  }

  try {
    const ipHash = hashIpAddress(getClientIp(req));
    const result = await upvoteForumReply({ replyId, ipHash });
    if (!result.ok) {
      if (result.reason === 'not_found') {
        res.status(404).json({ error: 'Răspunsul nu a fost găsit.' });
        return;
      }
      res.status(409).json({
        error: 'Ai apreciat deja acest răspuns.',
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
