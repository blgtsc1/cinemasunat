import { and, count, desc, eq, gte, isNull, lt, or, sql } from 'drizzle-orm';
import { db } from '../db/index.ts';
import { adminSettings, blockedIps, botEvents, pageVisits, phoneNumbers } from '../db/schema.ts';
import { getCountyCoordinatesByName } from './phone-ro.ts';

export async function setAdminSetting(key: string, value: string): Promise<void> {
  await db
    .insert(adminSettings)
    .values({ key, value, updatedAt: new Date() })
    .onConflictDoUpdate({
      target: adminSettings.key,
      set: { value, updatedAt: new Date() },
    });
}

export async function recordPageVisit(params: {
  visitorHash: string;
  ipMasked: string;
  path: string;
  referrerHost: string;
  deviceType: string;
  browser: string;
  os: string;
  isSeoBot: boolean;
  statusCode: number;
}): Promise<void> {
  try {
    await db.insert(pageVisits).values({
      visitorHash: params.visitorHash.slice(0, 64),
      ipMasked: params.ipMasked.slice(0, 64),
      path: params.path.slice(0, 200),
      referrerHost: params.referrerHost.slice(0, 120),
      deviceType: params.deviceType.slice(0, 16),
      browser: params.browser.slice(0, 32),
      os: params.os.slice(0, 32),
      isSeoBot: params.isSeoBot,
      statusCode: params.statusCode,
    });
  } catch (error) {
    console.error('Failed to record page visit:', error);
  }
}

export async function recordBotEvent(params: {
  ipHash: string;
  ipMasked: string;
  rule: string;
  path: string;
  method: string;
  userAgent: string;
}): Promise<void> {
  try {
    await db.insert(botEvents).values({
      ipHash: params.ipHash.slice(0, 64),
      ipMasked: params.ipMasked.slice(0, 64),
      rule: params.rule.slice(0, 40),
      path: params.path.slice(0, 200),
      method: params.method.slice(0, 10),
      userAgent: params.userAgent.slice(0, 255),
    });
  } catch (error) {
    console.error('Failed to record bot event:', error);
  }
}

export async function upsertBlockedIp(params: {
  ipHash: string;
  ipMasked: string;
  reason: string;
  source: 'auto' | 'manual';
  ttlSeconds: number | null;
}) {
  const expiresAt =
    params.ttlSeconds && params.ttlSeconds > 0
      ? new Date(Date.now() + params.ttlSeconds * 1000)
      : null;

  const rows = await db
    .insert(blockedIps)
    .values({
      ipHash: params.ipHash,
      ipMasked: params.ipMasked.slice(0, 64),
      reason: params.reason.slice(0, 120),
      source: params.source,
      hitsBlocked: 1,
      expiresAt,
      updatedAt: new Date(),
    })
    .onConflictDoUpdate({
      target: blockedIps.ipHash,
      set: {
        reason: params.reason.slice(0, 120),
        source: params.source,
        expiresAt,
        hitsBlocked: sql`${blockedIps.hitsBlocked} + 1`,
        updatedAt: new Date(),
      },
    })
    .returning();

  return rows[0];
}

export async function incrementBlockedIpHit(ipHash: string): Promise<void> {
  try {
    await db
      .update(blockedIps)
      .set({
        hitsBlocked: sql`${blockedIps.hitsBlocked} + 1`,
        updatedAt: new Date(),
      })
      .where(eq(blockedIps.ipHash, ipHash));
  } catch {
    // non-critical
  }
}

export async function getActiveBlockedIpByHash(ipHash: string) {
  try {
    const now = new Date();
    const rows = await db
      .select()
      .from(blockedIps)
      .where(
        and(
          eq(blockedIps.ipHash, ipHash),
          or(isNull(blockedIps.expiresAt), gte(blockedIps.expiresAt, now)),
        ),
      )
      .limit(1);
    return rows[0] ?? null;
  } catch {
    return null;
  }
}

export async function removeBlockedIpById(id: number) {
  const rows = await db.delete(blockedIps).where(eq(blockedIps.id, id)).returning();
  return rows[0] ?? null;
}

export async function getCountySpamHeatmap() {
  const rows = await db
    .select({
      county: phoneNumbers.county,
      numbersCount: count(),
      totalReports: sql<number>`COALESCE(SUM(${phoneNumbers.reportCount}), 0)::int`,
      spamReports: sql<number>`COALESCE(SUM(${phoneNumbers.spamCount} + ${phoneNumbers.scamCount}), 0)::int`,
      avgRisk: sql<number>`COALESCE(ROUND(AVG(${phoneNumbers.riskScore})), 0)::int`,
    })
    .from(phoneNumbers)
    .where(and(eq(phoneNumbers.isBlocked, false), sql`${phoneNumbers.county} IS NOT NULL`))
    .groupBy(phoneNumbers.county)
    .orderBy(desc(sql`COALESCE(SUM(${phoneNumbers.reportCount}), 0)`));

  const points: Array<{
    county: string;
    city: string;
    region: string;
    code2: string;
    code3: string;
    lat: number;
    lng: number;
    numbersCount: number;
    totalReports: number;
    spamReports: number;
    avgRisk: number;
  }> = [];

  for (const row of rows) {
    if (!row.county) continue;
    const geo = getCountyCoordinatesByName(row.county);
    if (!geo) continue;
    points.push({
      county: geo.county,
      city: geo.city,
      region: geo.region,
      code2: geo.code2,
      code3: geo.code3,
      lat: geo.lat,
      lng: geo.lng,
      numbersCount: Number(row.numbersCount ?? 0),
      totalReports: Number(row.totalReports ?? 0),
      spamReports: Number(row.spamReports ?? 0),
      avgRisk: Number(row.avgRisk ?? 0),
    });
  }

  return points;
}

export async function getDetailedAdminAnalytics(onlineNow: number) {
  const now = new Date();
  const startOfToday = new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), now.getUTCDate()));
  const last7d = new Date(now.getTime() - 7 * 24 * 60 * 60 * 1000);
  const last14d = new Date(now.getTime() - 13 * 24 * 60 * 60 * 1000);

  const [
    todayHuman,
    todaySeoBots,
    weekHuman,
    botsToday,
    bots7d,
    activeBansCount,
    dailyVisitsRes,
    dailyBotsRes,
    devicesRes,
    browsersRes,
    osRes,
    referrersRes,
    topPagesRes,
    recentVisits,
  ] = await Promise.all([
    db
      .select({
        views: count(),
        uniques: sql<number>`COUNT(DISTINCT ${pageVisits.visitorHash})::int`,
      })
      .from(pageVisits)
      .where(and(eq(pageVisits.isSeoBot, false), gte(pageVisits.createdAt, startOfToday))),
    db
      .select({ views: count() })
      .from(pageVisits)
      .where(and(eq(pageVisits.isSeoBot, true), gte(pageVisits.createdAt, startOfToday))),
    db
      .select({
        views: count(),
        uniques: sql<number>`COUNT(DISTINCT ${pageVisits.visitorHash})::int`,
      })
      .from(pageVisits)
      .where(and(eq(pageVisits.isSeoBot, false), gte(pageVisits.createdAt, last7d))),
    db.select({ total: count() }).from(botEvents).where(gte(botEvents.createdAt, startOfToday)),
    db.select({ total: count() }).from(botEvents).where(gte(botEvents.createdAt, last7d)),
    db
      .select({ total: count() })
      .from(blockedIps)
      .where(or(isNull(blockedIps.expiresAt), gte(blockedIps.expiresAt, now))),
    db.execute(sql`
      SELECT TO_CHAR(created_at AT TIME ZONE 'UTC', 'YYYY-MM-DD') AS day,
             COUNT(*)::int AS views,
             COUNT(DISTINCT visitor_hash)::int AS uniques
      FROM page_visits
      WHERE is_seo_bot = FALSE AND created_at >= ${last14d}
      GROUP BY 1
      ORDER BY 1 ASC
    `),
    db.execute(sql`
      SELECT TO_CHAR(created_at AT TIME ZONE 'UTC', 'YYYY-MM-DD') AS day,
             COUNT(*)::int AS blocked
      FROM bot_events
      WHERE created_at >= ${last14d}
      GROUP BY 1
      ORDER BY 1 ASC
    `),
    db
      .select({ label: pageVisits.deviceType, total: count() })
      .from(pageVisits)
      .where(and(eq(pageVisits.isSeoBot, false), gte(pageVisits.createdAt, last7d)))
      .groupBy(pageVisits.deviceType)
      .orderBy(desc(count())),
    db
      .select({ label: pageVisits.browser, total: count() })
      .from(pageVisits)
      .where(and(eq(pageVisits.isSeoBot, false), gte(pageVisits.createdAt, last7d)))
      .groupBy(pageVisits.browser)
      .orderBy(desc(count()))
      .limit(8),
    db
      .select({ label: pageVisits.os, total: count() })
      .from(pageVisits)
      .where(and(eq(pageVisits.isSeoBot, false), gte(pageVisits.createdAt, last7d)))
      .groupBy(pageVisits.os)
      .orderBy(desc(count()))
      .limit(8),
    db
      .select({ label: pageVisits.referrerHost, total: count() })
      .from(pageVisits)
      .where(and(eq(pageVisits.isSeoBot, false), gte(pageVisits.createdAt, last7d)))
      .groupBy(pageVisits.referrerHost)
      .orderBy(desc(count()))
      .limit(10),
    db
      .select({
        path: pageVisits.path,
        views: count(),
        uniques: sql<number>`COUNT(DISTINCT ${pageVisits.visitorHash})::int`,
      })
      .from(pageVisits)
      .where(and(eq(pageVisits.isSeoBot, false), gte(pageVisits.createdAt, last7d)))
      .groupBy(pageVisits.path)
      .orderBy(desc(count()))
      .limit(12),
    db
      .select({
        id: pageVisits.id,
        visitorHash: pageVisits.visitorHash,
        ipMasked: pageVisits.ipMasked,
        path: pageVisits.path,
        referrerHost: pageVisits.referrerHost,
        deviceType: pageVisits.deviceType,
        browser: pageVisits.browser,
        os: pageVisits.os,
        statusCode: pageVisits.statusCode,
        createdAt: pageVisits.createdAt,
      })
      .from(pageVisits)
      .where(eq(pageVisits.isSeoBot, false))
      .orderBy(desc(pageVisits.createdAt))
      .limit(40),
  ]);

  // Build dense 14-day timeline
  const visitMap = new Map<string, { views: number; uniques: number }>();
  for (const r of dailyVisitsRes.rows as Array<{ day: string; views: number; uniques: number }>) {
    visitMap.set(r.day, { views: Number(r.views || 0), uniques: Number(r.uniques || 0) });
  }
  const botMap = new Map<string, number>();
  for (const r of dailyBotsRes.rows as Array<{ day: string; blocked: number }>) {
    botMap.set(r.day, Number(r.blocked || 0));
  }

  const dailyTrend: Array<{ date: string; views: number; uniques: number; botsBlocked: number }> = [];
  for (let i = 13; i >= 0; i--) {
    const d = new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), now.getUTCDate() - i));
    const iso = d.toISOString().slice(0, 10);
    const v = visitMap.get(iso);
    dailyTrend.push({
      date: iso,
      views: v?.views ?? 0,
      uniques: v?.uniques ?? 0,
      botsBlocked: botMap.get(iso) ?? 0,
    });
  }

  return {
    summary: {
      onlineNow,
      viewsToday: Number(todayHuman[0]?.views ?? 0),
      uniqueToday: Number(todayHuman[0]?.uniques ?? 0),
      views7d: Number(weekHuman[0]?.views ?? 0),
      unique7d: Number(weekHuman[0]?.uniques ?? 0),
      seoBotsToday: Number(todaySeoBots[0]?.views ?? 0),
      botsBlockedToday: Number(botsToday[0]?.total ?? 0),
      botsBlocked7d: Number(bots7d[0]?.total ?? 0),
      activeBannedIps: Number(activeBansCount[0]?.total ?? 0),
    },
    dailyTrend,
    devices: devicesRes.map((r) => ({ label: r.label, count: Number(r.total) })),
    browsers: browsersRes.map((r) => ({ label: r.label, count: Number(r.total) })),
    operatingSystems: osRes.map((r) => ({ label: r.label, count: Number(r.total) })),
    referrers: referrersRes.map((r) => ({ label: r.label, count: Number(r.total) })),
    topPages: topPagesRes.map((r) => ({
      path: r.path,
      views: Number(r.views),
      uniques: Number(r.uniques),
    })),
    recentVisits: recentVisits.map((v) => ({
      id: v.id,
      visitorShort: v.visitorHash.slice(0, 8),
      ipMasked: v.ipMasked,
      path: v.path,
      referrerHost: v.referrerHost,
      deviceType: v.deviceType,
      browser: v.browser,
      os: v.os,
      statusCode: v.statusCode,
      createdAt: v.createdAt,
    })),
  };
}

export async function getAdminBotSecurityData() {
  const now = new Date();
  const startOfToday = new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), now.getUTCDate()));
  const last7d = new Date(now.getTime() - 7 * 24 * 60 * 60 * 1000);

  const [strictRow, todayCount, weekCount, totalCount, byRule, activeBans, recentEvents] = await Promise.all([
    db.select().from(adminSettings).where(eq(adminSettings.key, 'anti_bot_strict_mode')).limit(1),
    db.select({ total: count() }).from(botEvents).where(gte(botEvents.createdAt, startOfToday)),
    db.select({ total: count() }).from(botEvents).where(gte(botEvents.createdAt, last7d)),
    db.select({ total: count() }).from(botEvents),
    db
      .select({ rule: botEvents.rule, total: count() })
      .from(botEvents)
      .where(gte(botEvents.createdAt, last7d))
      .groupBy(botEvents.rule)
      .orderBy(desc(count())),
    db
      .select()
      .from(blockedIps)
      .where(or(isNull(blockedIps.expiresAt), gte(blockedIps.expiresAt, now)))
      .orderBy(desc(blockedIps.updatedAt))
      .limit(100),
    db
      .select()
      .from(botEvents)
      .orderBy(desc(botEvents.createdAt))
      .limit(50),
  ]);

  return {
    strictMode: strictRow[0]?.value === 'true',
    summary: {
      blockedToday: Number(todayCount[0]?.total ?? 0),
      blocked7d: Number(weekCount[0]?.total ?? 0),
      blockedTotal: Number(totalCount[0]?.total ?? 0),
      activeBans: activeBans.length,
    },
    byRule: byRule.map((r) => ({ rule: r.rule, count: Number(r.total) })),
    blockedIps: activeBans,
    recentEvents,
  };
}

export async function cleanupOldTelemetry(): Promise<void> {
  try {
    const cutoff = new Date(Date.now() - 30 * 24 * 60 * 60 * 1000);
    const now = new Date();
    await Promise.all([
      db.delete(pageVisits).where(lt(pageVisits.createdAt, cutoff)),
      db.delete(botEvents).where(lt(botEvents.createdAt, cutoff)),
      db.delete(blockedIps).where(and(sql`${blockedIps.expiresAt} IS NOT NULL`, lt(blockedIps.expiresAt, now))),
    ]);
  } catch (error) {
    console.error('Telemetry cleanup error:', error);
  }
}
