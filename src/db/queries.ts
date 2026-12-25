import { and, count, desc, eq, gt, gte, inArray, or, sql } from 'drizzle-orm';
import { db } from './index.ts';
import {
  adminSettings,
  customPages,
  dailyStats,
  phoneNumbers,
  removalRequests,
  reports,
  reportVotes,
  siteAds,
  users,
} from './schema.ts';
import { parseRomanianPhone } from '../lib/phone-ro.ts';
import { calculateRiskMetrics, type ReportVerdict } from '../lib/risk.ts';

export function getTodayIso(): string {
  return new Date().toISOString().slice(0, 10);
}

export async function getOrCreateUser(uid: string, email: string) {
  try {
    const adminEmail = (process.env['ADMIN_EMAIL'] || '').trim().toLowerCase();
    const isInitialAdmin = Boolean(adminEmail) && email.toLowerCase() === adminEmail;

    const existing = await db
      .select()
      .from(users)
      .where(eq(users.uid, uid))
      .limit(1);

    if (existing[0]) {
      const role = isInitialAdmin ? 'admin' : existing[0].role;
      const updated = await db
        .update(users)
        .set({ email, role })
        .where(eq(users.uid, uid))
        .returning();
      return updated[0];
    }

    const inserted = await db
      .insert(users)
      .values({
        uid,
        email,
        role: isInitialAdmin ? 'admin' : 'user',
      })
      .onConflictDoUpdate({
        target: users.uid,
        set: { email },
      })
      .returning();

    return inserted[0];
  } catch (error) {
    console.error('Database user upsert failed:', error);
    throw new Error('Eroare la autentificarea utilizatorului.', { cause: error });
  }
}

export async function getAdminSetting(key: string): Promise<string | null> {
  try {
    const rows = await db
      .select()
      .from(adminSettings)
      .where(eq(adminSettings.key, key))
      .limit(1);
    return rows[0]?.value ?? null;
  } catch (error) {
    console.error('Failed to read admin setting:', error);
    throw new Error('Eroare la citirea setărilor de administrare.', { cause: error });
  }
}

export async function setAdminSettingIfAbsent(key: string, value: string): Promise<boolean> {
  try {
    const inserted = await db
      .insert(adminSettings)
      .values({ key, value })
      .onConflictDoNothing({ target: adminSettings.key })
      .returning();
    return inserted.length > 0;
  } catch (error) {
    console.error('Failed to persist admin setting:', error);
    throw new Error('Eroare la salvarea setărilor de administrare.', { cause: error });
  }
}

export async function upsertAdminSetting(key: string, value: string): Promise<void> {
  try {
    await db
      .insert(adminSettings)
      .values({ key, value, updatedAt: new Date() })
      .onConflictDoUpdate({
        target: adminSettings.key,
        set: { value, updatedAt: new Date() },
      });
  } catch (error) {
    console.error('Failed to upsert admin setting:', error);
    throw new Error('Eroare la salvarea setărilor de administrare.', { cause: error });
  }
}

export async function getPhoneRecordByCanonical(canonical: string) {
  try {
    const rows = await db
      .select()
      .from(phoneNumbers)
      .where(eq(phoneNumbers.phone, canonical))
      .limit(1);
    return rows[0] ?? null;
  } catch (error) {
    console.error('Failed to fetch phone record:', error);
    throw new Error('Eroare la interogarea bazei de date.', { cause: error });
  }
}

export async function ensurePhoneRecord(canonical: string) {
  const parsed = parseRomanianPhone(canonical);
  if (!parsed) {
    throw new Error('Număr de telefon invalid.');
  }
  try {
    const existing = await getPhoneRecordByCanonical(parsed.canonical);
    if (existing) return existing;

    const inserted = await db
      .insert(phoneNumbers)
      .values({
        phone: parsed.canonical,
        displayPhone: parsed.display,
        numberType: parsed.numberType,
        county: parsed.county,
        operator: parsed.operator,
      })
      .onConflictDoUpdate({
        target: phoneNumbers.phone,
        set: { updatedAt: new Date() },
      })
      .returning();

    return inserted[0];
  } catch (error) {
    console.error('Failed to ensure phone record:', error);
    throw new Error('Eroare la înregistrarea numărului.', { cause: error });
  }
}

export async function getApprovedReportsForPhone(phoneId: number, limit = 50) {
  try {
    return await db
      .select({
        id: reports.id,
        verdict: reports.verdict,
        category: reports.category,
        comment: reports.comment,
        helpfulCount: reports.helpfulCount,
        flagCount: reports.flagCount,
        createdAt: reports.createdAt,
      })
      .from(reports)
      .where(and(eq(reports.phoneId, phoneId), eq(reports.status, 'approved')))
      .orderBy(desc(reports.createdAt))
      .limit(limit);
  } catch (error) {
    console.error('Failed to fetch reports for phone:', error);
    throw new Error('Eroare la încărcarea comentariilor.', { cause: error });
  }
}

export async function recalculatePhoneAggregates(phoneId: number) {
  try {
    const aggRows = await db
      .select({
        verdict: reports.verdict,
        cnt: count(),
        latest: sql<Date | null>`MAX(${reports.createdAt})`,
      })
      .from(reports)
      .where(and(eq(reports.phoneId, phoneId), eq(reports.status, 'approved')))
      .groupBy(reports.verdict);

    let safeCount = 0;
    let neutralCount = 0;
    let spamCount = 0;
    let scamCount = 0;
    let latestDate: Date | null = null;

    for (const row of aggRows) {
      const n = Number(row.cnt) || 0;
      if (row.verdict === 'sigur') safeCount = n;
      else if (row.verdict === 'neutru') neutralCount = n;
      else if (row.verdict === 'spam') spamCount = n;
      else if (row.verdict === 'teapa') scamCount = n;

      if (row.latest) {
        const dt = new Date(row.latest);
        if (!latestDate || dt > latestDate) {
          latestDate = dt;
        }
      }
    }

    const reportCount = safeCount + neutralCount + spamCount + scamCount;
    const { score, label } = calculateRiskMetrics({
      safeCount,
      neutralCount,
      spamCount,
      scamCount,
    });

    await db
      .update(phoneNumbers)
      .set({
        reportCount,
        safeCount,
        neutralCount,
        spamCount,
        scamCount,
        riskScore: score,
        riskLabel: label,
        lastReportedAt: latestDate,
        updatedAt: new Date(),
      })
      .where(eq(phoneNumbers.id, phoneId));

    return { reportCount, riskScore: score, riskLabel: label };
  } catch (error) {
    console.error('Failed to recalculate phone aggregates:', error);
    throw new Error('Eroare la actualizarea scorului de risc.', { cause: error });
  }
}

export async function createPhoneReport(params: {
  canonicalPhone: string;
  verdict: ReportVerdict;
  category: string;
  comment: string;
  ipHash: string;
}) {
  try {
    const phoneRow = await ensurePhoneRecord(params.canonicalPhone);
    if (phoneRow.isBlocked) {
      throw new Error('Acest număr a fost eliminat la cerere (GDPR) și nu mai acceptă raportări.');
    }

    const [created] = await db
      .insert(reports)
      .values({
        phoneId: phoneRow.id,
        verdict: params.verdict,
        category: params.category,
        comment: params.comment,
        ipHash: params.ipHash,
        status: 'approved',
      })
      .returning();

    await recalculatePhoneAggregates(phoneRow.id);

    const today = getTodayIso();
    const isSpamOrScam = params.verdict === 'spam' || params.verdict === 'teapa' ? 1 : 0;

    await db
      .insert(dailyStats)
      .values({
        statDate: today,
        searchesCount: 0,
        reportsCount: 1,
        spamReportsCount: isSpamOrScam,
        uniqueNumbersCount: 1,
      })
      .onConflictDoUpdate({
        target: dailyStats.statDate,
        set: {
          reportsCount: sql`${dailyStats.reportsCount} + 1`,
          spamReportsCount: sql`${dailyStats.spamReportsCount} + ${isSpamOrScam}`,
          updatedAt: new Date(),
        },
      });

    return { report: created, phone: phoneRow };
  } catch (error) {
    if (error instanceof Error && error.message.includes('GDPR')) {
      throw error;
    }
    console.error('Failed to create report:', error);
    throw new Error('Nu am putut salva raportarea. Te rugăm să încerci din nou.', { cause: error });
  }
}

export async function voteOnReport(params: {
  reportId: number;
  ipHash: string;
  voteType: 'helpful' | 'flag';
}) {
  try {
    const existingReport = await db
      .select()
      .from(reports)
      .where(and(eq(reports.id, params.reportId), eq(reports.status, 'approved')))
      .limit(1);

    if (!existingReport[0]) {
      return { ok: false as const, reason: 'not_found' as const };
    }

    const inserted = await db
      .insert(reportVotes)
      .values({
        reportId: params.reportId,
        ipHash: params.ipHash,
        voteType: params.voteType,
      })
      .onConflictDoNothing({
        target: [reportVotes.reportId, reportVotes.ipHash, reportVotes.voteType],
      })
      .returning();

    if (inserted.length === 0) {
      return {
        ok: false as const,
        reason: 'duplicate' as const,
        helpfulCount: existingReport[0].helpfulCount,
        flagCount: existingReport[0].flagCount,
      };
    }

    if (params.voteType === 'helpful') {
      const [updated] = await db
        .update(reports)
        .set({ helpfulCount: sql`${reports.helpfulCount} + 1` })
        .where(eq(reports.id, params.reportId))
        .returning({ helpfulCount: reports.helpfulCount, flagCount: reports.flagCount });
      return {
        ok: true as const,
        helpfulCount: updated.helpfulCount,
        flagCount: updated.flagCount,
      };
    } else {
      const [updated] = await db
        .update(reports)
        .set({ flagCount: sql`${reports.flagCount} + 1` })
        .where(eq(reports.id, params.reportId))
        .returning({ helpfulCount: reports.helpfulCount, flagCount: reports.flagCount });
      return {
        ok: true as const,
        helpfulCount: updated.helpfulCount,
        flagCount: updated.flagCount,
      };
    }
  } catch (error) {
    console.error('Failed to record report vote:', error);
    throw new Error('Eroare la înregistrarea votului.', { cause: error });
  }
}

export async function flushSearchBuffersToDb(payload: {
  phones: Array<{ phone: string; delta: number }>;
  daily: Array<{ date: string; delta: number }>;
}) {
  try {
    for (const item of payload.phones) {
      const parsed = parseRomanianPhone(item.phone);
      if (!parsed) continue;
      await db
        .insert(phoneNumbers)
        .values({
          phone: parsed.canonical,
          displayPhone: parsed.display,
          numberType: parsed.numberType,
          county: parsed.county,
          operator: parsed.operator,
          searchCount: item.delta,
        })
        .onConflictDoUpdate({
          target: phoneNumbers.phone,
          set: {
            searchCount: sql`${phoneNumbers.searchCount} + ${item.delta}`,
            updatedAt: new Date(),
          },
        });
    }

    for (const d of payload.daily) {
      await db
        .insert(dailyStats)
        .values({
          statDate: d.date,
          searchesCount: d.delta,
          reportsCount: 0,
          spamReportsCount: 0,
          uniqueNumbersCount: 0,
        })
        .onConflictDoUpdate({
          target: dailyStats.statDate,
          set: {
            searchesCount: sql`${dailyStats.searchesCount} + ${d.delta}`,
            updatedAt: new Date(),
          },
        });
    }
  } catch (error) {
    console.error('Failed flushing buffered searches to DB:', error);
  }
}

export async function getHomepageData() {
  try {
    const [topSpam, recentComments, pendingPhones, totalsRow, todayRow] = await Promise.all([
      db
        .select({
          phone: phoneNumbers.phone,
          displayPhone: phoneNumbers.displayPhone,
          numberType: phoneNumbers.numberType,
          county: phoneNumbers.county,
          operator: phoneNumbers.operator,
          reportCount: phoneNumbers.reportCount,
          searchCount: phoneNumbers.searchCount,
          riskScore: phoneNumbers.riskScore,
          riskLabel: phoneNumbers.riskLabel,
          lastReportedAt: phoneNumbers.lastReportedAt,
        })
        .from(phoneNumbers)
        .where(and(eq(phoneNumbers.isBlocked, false), gt(phoneNumbers.reportCount, 0)))
        .orderBy(desc(phoneNumbers.riskScore), desc(phoneNumbers.reportCount), desc(phoneNumbers.lastReportedAt))
        .limit(8),

      db
        .select({
          id: reports.id,
          verdict: reports.verdict,
          category: reports.category,
          comment: reports.comment,
          createdAt: reports.createdAt,
          phone: phoneNumbers.phone,
          displayPhone: phoneNumbers.displayPhone,
          county: phoneNumbers.county,
          numberType: phoneNumbers.numberType,
        })
        .from(reports)
        .innerJoin(phoneNumbers, eq(reports.phoneId, phoneNumbers.id))
        .where(and(eq(reports.status, 'approved'), eq(phoneNumbers.isBlocked, false)))
        .orderBy(desc(reports.createdAt))
        .limit(8),

      db
        .select({
          phone: phoneNumbers.phone,
          displayPhone: phoneNumbers.displayPhone,
          numberType: phoneNumbers.numberType,
          county: phoneNumbers.county,
          operator: phoneNumbers.operator,
          searchCount: phoneNumbers.searchCount,
          createdAt: phoneNumbers.createdAt,
        })
        .from(phoneNumbers)
        .where(and(eq(phoneNumbers.isBlocked, false), eq(phoneNumbers.reportCount, 0)))
        .orderBy(desc(phoneNumbers.searchCount), desc(phoneNumbers.createdAt))
        .limit(12),

      db
        .select({
          totalNumbers: sql<number>`COUNT(*)::int`,
          indexableNumbers: sql<number>`COUNT(*) FILTER (WHERE ${phoneNumbers.reportCount} > 0 AND ${phoneNumbers.isBlocked} = false)::int`,
          pendingNumbers: sql<number>`COUNT(*) FILTER (WHERE ${phoneNumbers.reportCount} = 0 AND ${phoneNumbers.isBlocked} = false)::int`,
          totalReports: sql<number>`COALESCE(SUM(${phoneNumbers.reportCount}), 0)::int`,
          totalSearches: sql<number>`COALESCE(SUM(${phoneNumbers.searchCount}), 0)::int`,
          totalSpamScam: sql<number>`COALESCE(SUM(${phoneNumbers.spamCount} + ${phoneNumbers.scamCount}), 0)::int`,
        })
        .from(phoneNumbers),

      db
        .select()
        .from(dailyStats)
        .where(eq(dailyStats.statDate, getTodayIso()))
        .limit(1),
    ]);

    return {
      topSpam,
      recentComments,
      pendingPhones,
      stats: {
        totalNumbers: totalsRow[0]?.totalNumbers ?? 0,
        indexableNumbers: totalsRow[0]?.indexableNumbers ?? 0,
        pendingNumbers: totalsRow[0]?.pendingNumbers ?? 0,
        totalReports: totalsRow[0]?.totalReports ?? 0,
        totalSearches: totalsRow[0]?.totalSearches ?? 0,
        totalSpamScam: totalsRow[0]?.totalSpamScam ?? 0,
        todaySearches: todayRow[0]?.searchesCount ?? 0,
        todayReports: todayRow[0]?.reportsCount ?? 0,
      },
    };
  } catch (error) {
    console.error('Failed to load homepage data:', error);
    throw new Error('Nu am putut încărca datele de pe pagina principală.', { cause: error });
  }
}

export async function getTopSpamNumbers(limit = 50, offset = 0) {
  try {
    return await db
      .select({
        phone: phoneNumbers.phone,
        displayPhone: phoneNumbers.displayPhone,
        numberType: phoneNumbers.numberType,
        county: phoneNumbers.county,
        operator: phoneNumbers.operator,
        reportCount: phoneNumbers.reportCount,
        searchCount: phoneNumbers.searchCount,
        spamCount: phoneNumbers.spamCount,
        scamCount: phoneNumbers.scamCount,
        riskScore: phoneNumbers.riskScore,
        riskLabel: phoneNumbers.riskLabel,
        lastReportedAt: phoneNumbers.lastReportedAt,
      })
      .from(phoneNumbers)
      .where(and(eq(phoneNumbers.isBlocked, false), gt(phoneNumbers.reportCount, 0)))
      .orderBy(desc(phoneNumbers.reportCount), desc(phoneNumbers.riskScore), desc(phoneNumbers.lastReportedAt))
      .limit(limit)
      .offset(offset);
  } catch (error) {
    console.error('Failed to fetch top spam numbers:', error);
    throw new Error('Eroare la încărcarea topului de numere raportate.', { cause: error });
  }
}

export async function getRecentReportsList(limit = 40, offset = 0) {
  try {
    return await db
      .select({
        id: reports.id,
        verdict: reports.verdict,
        category: reports.category,
        comment: reports.comment,
        helpfulCount: reports.helpfulCount,
        createdAt: reports.createdAt,
        phone: phoneNumbers.phone,
        displayPhone: phoneNumbers.displayPhone,
        numberType: phoneNumbers.numberType,
        county: phoneNumbers.county,
        riskScore: phoneNumbers.riskScore,
        riskLabel: phoneNumbers.riskLabel,
      })
      .from(reports)
      .innerJoin(phoneNumbers, eq(reports.phoneId, phoneNumbers.id))
      .where(and(eq(reports.status, 'approved'), eq(phoneNumbers.isBlocked, false)))
      .orderBy(desc(reports.createdAt))
      .limit(limit)
      .offset(offset);
  } catch (error) {
    console.error('Failed to fetch recent reports:', error);
    throw new Error('Eroare la încărcarea raportărilor recente.', { cause: error });
  }
}

export async function getPendingNumbersList(limit = 100, offset = 0) {
  try {
    const [items, totalRow] = await Promise.all([
      db
        .select({
          phone: phoneNumbers.phone,
          displayPhone: phoneNumbers.displayPhone,
          numberType: phoneNumbers.numberType,
          county: phoneNumbers.county,
          operator: phoneNumbers.operator,
          searchCount: phoneNumbers.searchCount,
          createdAt: phoneNumbers.createdAt,
        })
        .from(phoneNumbers)
        .where(and(eq(phoneNumbers.isBlocked, false), eq(phoneNumbers.reportCount, 0)))
        .orderBy(desc(phoneNumbers.searchCount), desc(phoneNumbers.createdAt), phoneNumbers.phone)
        .limit(limit)
        .offset(offset),

      db
        .select({ total: count() })
        .from(phoneNumbers)
        .where(and(eq(phoneNumbers.isBlocked, false), eq(phoneNumbers.reportCount, 0))),
    ]);

    return {
      items,
      total: Number(totalRow[0]?.total ?? 0),
    };
  } catch (error) {
    console.error('Failed to fetch pending numbers list:', error);
    throw new Error('Eroare la încărcarea numerelor în așteptarea evaluării.', { cause: error });
  }
}

export async function createRemovalRequest(params: {
  phone: string;
  requesterName: string;
  requesterEmail: string;
  reason: string;
  ipHash: string;
}) {
  try {
    const [created] = await db
      .insert(removalRequests)
      .values({
        phone: params.phone,
        requesterName: params.requesterName,
        requesterEmail: params.requesterEmail,
        reason: params.reason,
        ipHash: params.ipHash,
        status: 'pending',
      })
      .returning();
    return created;
  } catch (error) {
    console.error('Failed to create GDPR removal request:', error);
    throw new Error('Eroare la trimiterea solicitării GDPR.', { cause: error });
  }
}

// ============================================================
// Sitemap (DOAR numere cu >= 1 raportare aprobată și neblocate)
// ============================================================
export const SITEMAP_PAGE_SIZE = 10000;

export async function countIndexablePhones(): Promise<number> {
  try {
    const rows = await db
      .select({ total: count() })
      .from(phoneNumbers)
      .where(and(eq(phoneNumbers.isBlocked, false), gt(phoneNumbers.reportCount, 0)));
    return Number(rows[0]?.total ?? 0);
  } catch (error) {
    console.error('Failed counting indexable phones:', error);
    throw new Error('Eroare la generarea sitemap-ului.', { cause: error });
  }
}

export async function getIndexablePhonesPage(page: number) {
  try {
    const safePage = Math.max(1, page);
    return await db
      .select({
        phone: phoneNumbers.phone,
        updatedAt: phoneNumbers.updatedAt,
        lastReportedAt: phoneNumbers.lastReportedAt,
      })
      .from(phoneNumbers)
      .where(and(eq(phoneNumbers.isBlocked, false), gt(phoneNumbers.reportCount, 0)))
      .orderBy(desc(phoneNumbers.lastReportedAt), desc(phoneNumbers.id))
      .limit(SITEMAP_PAGE_SIZE)
      .offset((safePage - 1) * SITEMAP_PAGE_SIZE);
  } catch (error) {
    console.error('Failed fetching sitemap page:', error);
    throw new Error('Eroare la generarea sitemap-ului.', { cause: error });
  }
}

// ============================================================
// Admin Queries
// ============================================================
export async function getAdminOverview() {
  try {
    const [summaryRow, recentReports, flaggedReports, pendingRemovals, blockedNumbers] =
      await Promise.all([
        db
          .select({
            totalPhones: sql<number>`COUNT(*)::int`,
            indexablePhones: sql<number>`COUNT(*) FILTER (WHERE ${phoneNumbers.reportCount} > 0 AND ${phoneNumbers.isBlocked} = false)::int`,
            blockedPhones: sql<number>`COUNT(*) FILTER (WHERE ${phoneNumbers.isBlocked} = true)::int`,
            totalReports: sql<number>`COALESCE(SUM(${phoneNumbers.reportCount}), 0)::int`,
          })
          .from(phoneNumbers),

        db
          .select({
            id: reports.id,
            phoneId: reports.phoneId,
            phone: phoneNumbers.phone,
            displayPhone: phoneNumbers.displayPhone,
            verdict: reports.verdict,
            category: reports.category,
            comment: reports.comment,
            helpfulCount: reports.helpfulCount,
            flagCount: reports.flagCount,
            status: reports.status,
            createdAt: reports.createdAt,
          })
          .from(reports)
          .innerJoin(phoneNumbers, eq(reports.phoneId, phoneNumbers.id))
          .orderBy(desc(reports.createdAt))
          .limit(60),

        db
          .select({
            id: reports.id,
            phoneId: reports.phoneId,
            phone: phoneNumbers.phone,
            displayPhone: phoneNumbers.displayPhone,
            verdict: reports.verdict,
            category: reports.category,
            comment: reports.comment,
            flagCount: reports.flagCount,
            status: reports.status,
            createdAt: reports.createdAt,
          })
          .from(reports)
          .innerJoin(phoneNumbers, eq(reports.phoneId, phoneNumbers.id))
          .where(gt(reports.flagCount, 0))
          .orderBy(desc(reports.flagCount), desc(reports.createdAt))
          .limit(30),

        db
          .select()
          .from(removalRequests)
          .orderBy(desc(removalRequests.createdAt))
          .limit(50),

        db
          .select({
            id: phoneNumbers.id,
            phone: phoneNumbers.phone,
            displayPhone: phoneNumbers.displayPhone,
            isBlocked: phoneNumbers.isBlocked,
            blockReason: phoneNumbers.blockReason,
            reportCount: phoneNumbers.reportCount,
            updatedAt: phoneNumbers.updatedAt,
          })
          .from(phoneNumbers)
          .where(eq(phoneNumbers.isBlocked, true))
          .orderBy(desc(phoneNumbers.updatedAt))
          .limit(50),
      ]);

    return {
      summary: summaryRow[0] ?? {
        totalPhones: 0,
        indexablePhones: 0,
        blockedPhones: 0,
        totalReports: 0,
      },
      recentReports,
      flaggedReports,
      removalRequests: pendingRemovals,
      blockedNumbers,
    };
  } catch (error) {
    console.error('Failed loading admin overview:', error);
    throw new Error('Eroare la încărcarea datelor de administrare.', { cause: error });
  }
}

export async function adminUpdateReportStatus(
  reportId: number,
  status: 'approved' | 'hidden' | 'rejected',
) {
  try {
    const [updated] = await db
      .update(reports)
      .set({ status })
      .where(eq(reports.id, reportId))
      .returning();

    if (!updated) return null;
    await recalculatePhoneAggregates(updated.phoneId);
    return updated;
  } catch (error) {
    console.error('Admin failed updating report status:', error);
    throw new Error('Eroare la actualizarea comentariului.', { cause: error });
  }
}

export async function adminDeleteReport(reportId: number) {
  try {
    const [deleted] = await db
      .delete(reports)
      .where(eq(reports.id, reportId))
      .returning();

    if (!deleted) return null;
    await recalculatePhoneAggregates(deleted.phoneId);
    return deleted;
  } catch (error) {
    console.error('Admin failed deleting report:', error);
    throw new Error('Eroare la ștergerea comentariului.', { cause: error });
  }
}

export async function adminBlockOrUnblockPhone(params: {
  canonicalPhone: string;
  block: boolean;
  reason?: string;
  deleteReports?: boolean;
}) {
  try {
    const record = await ensurePhoneRecord(params.canonicalPhone);
    if (params.block && params.deleteReports) {
      await db.delete(reports).where(eq(reports.phoneId, record.id));
    }

    const [updated] = await db
      .update(phoneNumbers)
      .set({
        isBlocked: params.block,
        blockReason: params.block ? params.reason || 'Eliminat conform solicitării GDPR' : null,
        updatedAt: new Date(),
      })
      .where(eq(phoneNumbers.id, record.id))
      .returning();

    await recalculatePhoneAggregates(record.id);
    return updated;
  } catch (error) {
    console.error('Admin failed toggling phone block:', error);
    throw new Error('Eroare la modificarea stării numărului.', { cause: error });
  }
}

export async function adminProcessRemovalRequest(params: {
  requestId: number;
  decision: 'approved' | 'rejected';
  adminNote?: string;
}) {
  try {
    const [reqRow] = await db
      .update(removalRequests)
      .set({
        status: params.decision,
        adminNote: params.adminNote || null,
        processedAt: new Date(),
      })
      .where(eq(removalRequests.id, params.requestId))
      .returning();

    if (!reqRow) return null;

    if (params.decision === 'approved') {
      await adminBlockOrUnblockPhone({
        canonicalPhone: reqRow.phone,
        block: true,
        reason: params.adminNote || 'Solicitare GDPR aprobată',
        deleteReports: true,
      });
    }

    return reqRow;
  } catch (error) {
    console.error('Admin failed processing GDPR request:', error);
    throw new Error('Eroare la procesarea cererii GDPR.', { cause: error });
  }
}

export async function adminBulkImportPhones(rawInputs: string[]) {
  const uniqueParsed = new Map<string, ReturnType<typeof parseRomanianPhone>>();
  const invalid: string[] = [];

  for (const raw of rawInputs) {
    const trimmed = raw.trim();
    if (!trimmed) continue;
    const parsed = parseRomanianPhone(trimmed);
    if (!parsed) {
      if (invalid.length < 50) invalid.push(trimmed);
      continue;
    }
    if (!uniqueParsed.has(parsed.canonical)) {
      uniqueParsed.set(parsed.canonical, parsed);
    }
  }

  const values = Array.from(uniqueParsed.values())
    .filter((p): p is NonNullable<typeof p> => Boolean(p))
    .map((p) => ({
      phone: p.canonical,
      displayPhone: p.display,
      numberType: p.numberType,
      county: p.county,
      operator: p.operator,
    }));

  if (values.length === 0) {
    return {
      totalValid: 0,
      inserted: 0,
      existing: 0,
      invalidCount: invalid.length,
      invalidSamples: invalid.slice(0, 10),
    };
  }

  try {
    const insertedRows = await db
      .insert(phoneNumbers)
      .values(values)
      .onConflictDoNothing({ target: phoneNumbers.phone })
      .returning({ phone: phoneNumbers.phone });

    return {
      totalValid: values.length,
      inserted: insertedRows.length,
      existing: values.length - insertedRows.length,
      invalidCount: invalid.length,
      invalidSamples: invalid.slice(0, 10),
    };
  } catch (error) {
    console.error('Admin bulk phone import failed:', error);
    throw new Error('Eroare la importul numerelor de telefon.', { cause: error });
  }
}

// ============================================================
// Custom Pages CMS (Admin + Public)
// ============================================================
export async function getAllCustomPages() {
  try {
    return await db.select().from(customPages).orderBy(desc(customPages.updatedAt));
  } catch (error) {
    console.error('Failed to list custom pages:', error);
    throw new Error('Eroare la încărcarea paginilor personalizate.', { cause: error });
  }
}

export async function getPublishedCustomPages() {
  try {
    return await db
      .select({
        id: customPages.id,
        slug: customPages.slug,
        title: customPages.title,
        showInNav: customPages.showInNav,
        showInFooter: customPages.showInFooter,
        updatedAt: customPages.updatedAt,
      })
      .from(customPages)
      .where(eq(customPages.isPublished, true))
      .orderBy(customPages.title);
  } catch (error) {
    console.error('Failed to list published custom pages:', error);
    return [];
  }
}

export async function getPublishedCustomPageBySlug(slug: string) {
  try {
    const rows = await db
      .select()
      .from(customPages)
      .where(and(eq(customPages.slug, slug), eq(customPages.isPublished, true)))
      .limit(1);
    return rows[0] ?? null;
  } catch (error) {
    console.error('Failed to fetch custom page by slug:', error);
    throw new Error('Eroare la încărcarea paginii.', { cause: error });
  }
}

export async function createCustomPage(params: {
  slug: string;
  title: string;
  metaDescription: string;
  content: string;
  showInNav: boolean;
  showInFooter: boolean;
  isPublished: boolean;
}) {
  try {
    const [created] = await db
      .insert(customPages)
      .values({
        slug: params.slug,
        title: params.title,
        metaDescription: params.metaDescription,
        content: params.content,
        showInNav: params.showInNav,
        showInFooter: params.showInFooter,
        isPublished: params.isPublished,
      })
      .returning();
    return created;
  } catch (error) {
    const pgErr = error as { code?: string; cause?: { code?: string } };
    if (pgErr?.code === '23505' || pgErr?.cause?.code === '23505') {
      throw new Error('Există deja o pagină cu acest slug URL.');
    }
    console.error('Failed to create custom page:', error);
    throw new Error('Eroare la crearea paginii.', { cause: error });
  }
}

export async function updateCustomPage(
  id: number,
  params: {
    slug?: string;
    title?: string;
    metaDescription?: string;
    content?: string;
    showInNav?: boolean;
    showInFooter?: boolean;
    isPublished?: boolean;
  },
) {
  try {
    const [updated] = await db
      .update(customPages)
      .set({
        ...(params.slug !== undefined ? { slug: params.slug } : {}),
        ...(params.title !== undefined ? { title: params.title } : {}),
        ...(params.metaDescription !== undefined ? { metaDescription: params.metaDescription } : {}),
        ...(params.content !== undefined ? { content: params.content } : {}),
        ...(params.showInNav !== undefined ? { showInNav: params.showInNav } : {}),
        ...(params.showInFooter !== undefined ? { showInFooter: params.showInFooter } : {}),
        ...(params.isPublished !== undefined ? { isPublished: params.isPublished } : {}),
        updatedAt: new Date(),
      })
      .where(eq(customPages.id, id))
      .returning();
    return updated ?? null;
  } catch (error) {
    const pgErr = error as { code?: string; cause?: { code?: string } };
    if (pgErr?.code === '23505' || pgErr?.cause?.code === '23505') {
      throw new Error('Există deja o pagină cu acest slug URL.');
    }
    console.error('Failed to update custom page:', error);
    throw new Error('Eroare la actualizarea paginii.', { cause: error });
  }
}

export async function deleteCustomPage(id: number) {
  try {
    const [deleted] = await db.delete(customPages).where(eq(customPages.id, id)).returning();
    return deleted ?? null;
  } catch (error) {
    console.error('Failed to delete custom page:', error);
    throw new Error('Eroare la ștergerea paginii.', { cause: error });
  }
}

// ============================================================
// Site Ads (Admin + Public, including moving/floating ads)
// ============================================================
export async function getAllSiteAds() {
  try {
    return await db.select().from(siteAds).orderBy(desc(siteAds.updatedAt));
  } catch (error) {
    console.error('Failed to list site ads:', error);
    throw new Error('Eroare la încărcarea reclamelor.', { cause: error });
  }
}

export async function getActiveSiteAds() {
  try {
    return await db
      .select()
      .from(siteAds)
      .where(eq(siteAds.isActive, true))
      .orderBy(desc(siteAds.updatedAt));
  } catch (error) {
    console.error('Failed to fetch active site ads:', error);
    return [];
  }
}

export async function createSiteAd(params: {
  title: string;
  bodyText: string;
  ctaText: string;
  targetUrl: string;
  imageUrl: string | null;
  placement: string;
  speed: string;
  accentColor: string;
  dismissible: boolean;
  isActive: boolean;
}) {
  try {
    const [created] = await db.insert(siteAds).values(params).returning();
    return created;
  } catch (error) {
    console.error('Failed to create site ad:', error);
    throw new Error('Eroare la crearea reclamei.', { cause: error });
  }
}

export async function updateSiteAd(
  id: number,
  params: Partial<{
    title: string;
    bodyText: string;
    ctaText: string;
    targetUrl: string;
    imageUrl: string | null;
    placement: string;
    speed: string;
    accentColor: string;
    dismissible: boolean;
    isActive: boolean;
  }>,
) {
  try {
    const [updated] = await db
      .update(siteAds)
      .set({
        ...params,
        updatedAt: new Date(),
      })
      .where(eq(siteAds.id, id))
      .returning();
    return updated ?? null;
  } catch (error) {
    console.error('Failed to update site ad:', error);
    throw new Error('Eroare la actualizarea reclamei.', { cause: error });
  }
}

export async function deleteSiteAd(id: number) {
  try {
    const [deleted] = await db.delete(siteAds).where(eq(siteAds.id, id)).returning();
    return deleted ?? null;
  } catch (error) {
    console.error('Failed to delete site ad:', error);
    throw new Error('Eroare la ștergerea reclamei.', { cause: error });
  }
}

export async function incrementSiteAdClick(id: number) {
  try {
    const [updated] = await db
      .update(siteAds)
      .set({ clicksCount: sql`${siteAds.clicksCount} + 1` })
      .where(and(eq(siteAds.id, id), eq(siteAds.isActive, true)))
      .returning({ id: siteAds.id, targetUrl: siteAds.targetUrl, clicksCount: siteAds.clicksCount });
    return updated ?? null;
  } catch (error) {
    console.error('Failed to increment ad click:', error);
    return null;
  }
}

// ============================================================
// Utilities Queries (vCard Blocklist, SMS Phone Lookup, Scam Alerts Hub)
// ============================================================
export async function getDangerousPhonesForVcard(filter: 'all' | 'teapa' = 'all', limit = 100) {
  try {
    const riskCondition =
      filter === 'teapa'
        ? or(eq(phoneNumbers.riskLabel, 'teapa'), gte(phoneNumbers.riskScore, 85))
        : or(
            eq(phoneNumbers.riskLabel, 'teapa'),
            eq(phoneNumbers.riskLabel, 'spam'),
            gte(phoneNumbers.riskScore, 65),
          );

    return await db
      .select({
        phone: phoneNumbers.phone,
        displayPhone: phoneNumbers.displayPhone,
        numberType: phoneNumbers.numberType,
        county: phoneNumbers.county,
        operator: phoneNumbers.operator,
        reportCount: phoneNumbers.reportCount,
        riskScore: phoneNumbers.riskScore,
        riskLabel: phoneNumbers.riskLabel,
        lastReportedAt: phoneNumbers.lastReportedAt,
      })
      .from(phoneNumbers)
      .where(and(eq(phoneNumbers.isBlocked, false), gt(phoneNumbers.reportCount, 0), riskCondition))
      .orderBy(desc(phoneNumbers.riskScore), desc(phoneNumbers.reportCount), desc(phoneNumbers.lastReportedAt))
      .limit(limit);
  } catch (error) {
    console.error('Failed fetching dangerous phones for vCard:', error);
    return [];
  }
}

export async function getPhoneRecordsByCanonicals(canonicals: string[]) {
  const unique = Array.from(new Set(canonicals.filter(Boolean))).slice(0, 10);
  if (unique.length === 0) return [];
  try {
    return await db
      .select({
        phone: phoneNumbers.phone,
        displayPhone: phoneNumbers.displayPhone,
        reportCount: phoneNumbers.reportCount,
        riskScore: phoneNumbers.riskScore,
        riskLabel: phoneNumbers.riskLabel,
        isBlocked: phoneNumbers.isBlocked,
      })
      .from(phoneNumbers)
      .where(inArray(phoneNumbers.phone, unique));
  } catch (error) {
    console.error('Failed looking up extracted phones:', error);
    return [];
  }
}

export async function getRecentDangerousReportsForAlerts(limit = 80) {
  try {
    return await db
      .select({
        phone: phoneNumbers.phone,
        displayPhone: phoneNumbers.displayPhone,
        riskScore: phoneNumbers.riskScore,
        riskLabel: phoneNumbers.riskLabel,
        reportCount: phoneNumbers.reportCount,
        verdict: reports.verdict,
        category: reports.category,
        comment: reports.comment,
        createdAt: reports.createdAt,
      })
      .from(reports)
      .innerJoin(phoneNumbers, eq(reports.phoneId, phoneNumbers.id))
      .where(
        and(
          eq(reports.status, 'approved'),
          eq(phoneNumbers.isBlocked, false),
          or(eq(reports.verdict, 'teapa'), eq(reports.verdict, 'spam')),
        ),
      )
      .orderBy(desc(phoneNumbers.riskScore), desc(reports.createdAt))
      .limit(limit);
  } catch (error) {
    console.error('Failed fetching dangerous reports for alerts hub:', error);
    return [];
  }
}
