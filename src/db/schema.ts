import { relations, sql } from 'drizzle-orm';
import {
  boolean,
  index,
  integer,
  pgTable,
  serial,
  smallint,
  text,
  timestamp,
  uniqueIndex,
  varchar,
} from 'drizzle-orm/pg-core';

export const users = pgTable('users', {
  id: serial('id').primaryKey(),
  uid: text('uid').notNull().unique(),
  email: text('email').notNull(),
  role: varchar('role', { length: 20 }).notNull().default('user'),
  createdAt: timestamp('created_at', { withTimezone: true }).defaultNow().notNull(),
});

export const adminSettings = pgTable('admin_settings', {
  key: varchar('key', { length: 64 }).primaryKey(),
  value: text('value').notNull(),
  updatedAt: timestamp('updated_at', { withTimezone: true }).defaultNow().notNull(),
});

export const phoneNumbers = pgTable(
  'phone_numbers',
  {
    id: serial('id').primaryKey(),
    phone: varchar('phone', { length: 20 }).notNull().unique(),
    displayPhone: varchar('display_phone', { length: 30 }).notNull(),
    numberType: varchar('number_type', { length: 20 }).notNull().default('necunoscut'),
    county: varchar('county', { length: 60 }),
    operator: varchar('operator', { length: 80 }),
    searchCount: integer('search_count').notNull().default(0),
    reportCount: integer('report_count').notNull().default(0),
    safeCount: integer('safe_count').notNull().default(0),
    neutralCount: integer('neutral_count').notNull().default(0),
    spamCount: integer('spam_count').notNull().default(0),
    scamCount: integer('scam_count').notNull().default(0),
    riskScore: smallint('risk_score').notNull().default(0),
    riskLabel: varchar('risk_label', { length: 20 }).notNull().default('neutru'),
    isBlocked: boolean('is_blocked').notNull().default(false),
    blockReason: text('block_reason'),
    lastReportedAt: timestamp('last_reported_at', { withTimezone: true }),
    createdAt: timestamp('created_at', { withTimezone: true }).defaultNow().notNull(),
    updatedAt: timestamp('updated_at', { withTimezone: true }).defaultNow().notNull(),
  },
  (table) => [
    index('idx_phone_numbers_top_spam').on(table.isBlocked, table.reportCount, table.riskScore),
    index('idx_phone_numbers_last_reported').on(table.lastReportedAt),
    index('idx_phone_numbers_indexable')
      .on(table.id)
      .where(sql`${table.reportCount} > 0 AND ${table.isBlocked} = false`),
  ],
);

export const reports = pgTable(
  'reports',
  {
    id: serial('id').primaryKey(),
    phoneId: integer('phone_id')
      .notNull()
      .references(() => phoneNumbers.id, { onDelete: 'cascade' }),
    verdict: varchar('verdict', { length: 16 }).notNull(),
    category: varchar('category', { length: 40 }).notNull(),
    comment: text('comment').notNull(),
    ipHash: varchar('ip_hash', { length: 64 }).notNull(),
    helpfulCount: integer('helpful_count').notNull().default(0),
    flagCount: integer('flag_count').notNull().default(0),
    status: varchar('status', { length: 16 }).notNull().default('approved'),
    createdAt: timestamp('created_at', { withTimezone: true }).defaultNow().notNull(),
  },
  (table) => [
    index('idx_reports_phone_status_created').on(table.phoneId, table.status, table.createdAt),
    index('idx_reports_status_created').on(table.status, table.createdAt),
    index('idx_reports_flag_count').on(table.flagCount),
  ],
);

export const reportVotes = pgTable(
  'report_votes',
  {
    id: serial('id').primaryKey(),
    reportId: integer('report_id')
      .notNull()
      .references(() => reports.id, { onDelete: 'cascade' }),
    ipHash: varchar('ip_hash', { length: 64 }).notNull(),
    voteType: varchar('vote_type', { length: 16 }).notNull(),
    createdAt: timestamp('created_at', { withTimezone: true }).defaultNow().notNull(),
  },
  (table) => [
    uniqueIndex('uq_report_votes_report_ip_type').on(table.reportId, table.ipHash, table.voteType),
  ],
);

export const removalRequests = pgTable(
  'removal_requests',
  {
    id: serial('id').primaryKey(),
    phone: varchar('phone', { length: 20 }).notNull(),
    requesterName: varchar('requester_name', { length: 120 }).notNull(),
    requesterEmail: varchar('requester_email', { length: 160 }).notNull(),
    reason: text('reason').notNull(),
    ipHash: varchar('ip_hash', { length: 64 }).notNull(),
    status: varchar('status', { length: 16 }).notNull().default('pending'),
    adminNote: text('admin_note'),
    processedAt: timestamp('processed_at', { withTimezone: true }),
    createdAt: timestamp('created_at', { withTimezone: true }).defaultNow().notNull(),
  },
  (table) => [
    index('idx_removal_requests_status_created').on(table.status, table.createdAt),
    index('idx_removal_requests_phone').on(table.phone),
  ],
);

export const dailyStats = pgTable('daily_stats', {
  statDate: varchar('stat_date', { length: 10 }).primaryKey(),
  searchesCount: integer('searches_count').notNull().default(0),
  reportsCount: integer('reports_count').notNull().default(0),
  spamReportsCount: integer('spam_reports_count').notNull().default(0),
  uniqueNumbersCount: integer('unique_numbers_count').notNull().default(0),
  updatedAt: timestamp('updated_at', { withTimezone: true }).defaultNow().notNull(),
});

export const pageVisits = pgTable(
  'page_visits',
  {
    id: serial('id').primaryKey(),
    visitorHash: varchar('visitor_hash', { length: 64 }).notNull(),
    ipMasked: varchar('ip_masked', { length: 64 }).notNull(),
    path: varchar('path', { length: 200 }).notNull(),
    referrerHost: varchar('referrer_host', { length: 120 }).notNull().default('Direct'),
    deviceType: varchar('device_type', { length: 16 }).notNull().default('desktop'),
    browser: varchar('browser', { length: 32 }).notNull().default('Altele'),
    os: varchar('os', { length: 32 }).notNull().default('Altele'),
    isSeoBot: boolean('is_seo_bot').notNull().default(false),
    statusCode: smallint('status_code').notNull().default(200),
    createdAt: timestamp('created_at', { withTimezone: true }).defaultNow().notNull(),
  },
  (table) => [
    index('idx_page_visits_created').on(table.createdAt),
    index('idx_page_visits_bot_created').on(table.isSeoBot, table.createdAt),
    index('idx_page_visits_visitor_created').on(table.visitorHash, table.createdAt),
  ],
);

export const blockedIps = pgTable(
  'blocked_ips',
  {
    id: serial('id').primaryKey(),
    ipHash: varchar('ip_hash', { length: 64 }).notNull().unique(),
    ipMasked: varchar('ip_masked', { length: 64 }).notNull(),
    reason: varchar('reason', { length: 120 }).notNull(),
    source: varchar('source', { length: 20 }).notNull().default('auto'),
    hitsBlocked: integer('hits_blocked').notNull().default(1),
    expiresAt: timestamp('expires_at', { withTimezone: true }),
    createdAt: timestamp('created_at', { withTimezone: true }).defaultNow().notNull(),
    updatedAt: timestamp('updated_at', { withTimezone: true }).defaultNow().notNull(),
  },
  (table) => [index('idx_blocked_ips_expires').on(table.expiresAt)],
);

export const botEvents = pgTable(
  'bot_events',
  {
    id: serial('id').primaryKey(),
    ipHash: varchar('ip_hash', { length: 64 }).notNull(),
    ipMasked: varchar('ip_masked', { length: 64 }).notNull(),
    rule: varchar('rule', { length: 40 }).notNull(),
    path: varchar('path', { length: 200 }).notNull(),
    method: varchar('method', { length: 10 }).notNull(),
    userAgent: varchar('user_agent', { length: 255 }).notNull().default(''),
    createdAt: timestamp('created_at', { withTimezone: true }).defaultNow().notNull(),
  },
  (table) => [
    index('idx_bot_events_created').on(table.createdAt),
    index('idx_bot_events_rule').on(table.rule),
  ],
);

export const customPages = pgTable(
  'custom_pages',
  {
    id: serial('id').primaryKey(),
    slug: varchar('slug', { length: 120 }).notNull().unique(),
    title: varchar('title', { length: 180 }).notNull(),
    metaDescription: varchar('meta_description', { length: 320 }).notNull().default(''),
    content: text('content').notNull(),
    showInNav: boolean('show_in_nav').notNull().default(false),
    showInFooter: boolean('show_in_footer').notNull().default(true),
    isPublished: boolean('is_published').notNull().default(true),
    createdAt: timestamp('created_at', { withTimezone: true }).defaultNow().notNull(),
    updatedAt: timestamp('updated_at', { withTimezone: true }).defaultNow().notNull(),
  },
  (table) => [index('idx_custom_pages_published').on(table.isPublished, table.updatedAt)],
);

export const siteAds = pgTable(
  'site_ads',
  {
    id: serial('id').primaryKey(),
    title: varchar('title', { length: 120 }).notNull(),
    bodyText: varchar('body_text', { length: 280 }).notNull().default(''),
    ctaText: varchar('cta_text', { length: 60 }).notNull().default('Vezi detalii'),
    targetUrl: varchar('target_url', { length: 500 }).notNull(),
    imageUrl: varchar('image_url', { length: 500 }),
    placement: varchar('placement', { length: 32 }).notNull().default('floating_mover'),
    speed: varchar('speed', { length: 16 }).notNull().default('normal'),
    accentColor: varchar('accent_color', { length: 24 }).notNull().default('blue'),
    dismissible: boolean('dismissible').notNull().default(true),
    isActive: boolean('is_active').notNull().default(true),
    clicksCount: integer('clicks_count').notNull().default(0),
    createdAt: timestamp('created_at', { withTimezone: true }).defaultNow().notNull(),
    updatedAt: timestamp('updated_at', { withTimezone: true }).defaultNow().notNull(),
  },
  (table) => [index('idx_site_ads_active_placement').on(table.isActive, table.placement)],
);

export const chatMessages = pgTable(
  'chat_messages',
  {
    id: serial('id').primaryKey(),
    room: varchar('room', { length: 32 }).notNull().default('general'),
    authorName: varchar('author_name', { length: 40 }).notNull(),
    message: text('message').notNull(),
    ipHash: varchar('ip_hash', { length: 64 }).notNull(),
    isAdmin: boolean('is_admin').notNull().default(false),
    status: varchar('status', { length: 16 }).notNull().default('visible'),
    createdAt: timestamp('created_at', { withTimezone: true }).defaultNow().notNull(),
  },
  (table) => [index('idx_chat_messages_room_status_id').on(table.room, table.status, table.id)],
);

export const forumTopics = pgTable(
  'forum_topics',
  {
    id: serial('id').primaryKey(),
    slug: varchar('slug', { length: 140 }).notNull(),
    category: varchar('category', { length: 40 }).notNull().default('discutii'),
    title: varchar('title', { length: 180 }).notNull(),
    body: text('body').notNull(),
    authorName: varchar('author_name', { length: 40 }).notNull(),
    phoneRef: varchar('phone_ref', { length: 20 }),
    ipHash: varchar('ip_hash', { length: 64 }).notNull(),
    viewsCount: integer('views_count').notNull().default(0),
    repliesCount: integer('replies_count').notNull().default(0),
    isPinned: boolean('is_pinned').notNull().default(false),
    isSolved: boolean('is_solved').notNull().default(false),
    status: varchar('status', { length: 16 }).notNull().default('visible'),
    lastReplyAt: timestamp('last_reply_at', { withTimezone: true }).defaultNow().notNull(),
    createdAt: timestamp('created_at', { withTimezone: true }).defaultNow().notNull(),
  },
  (table) => [
    index('idx_forum_topics_list').on(table.status, table.isPinned, table.lastReplyAt),
    index('idx_forum_topics_category').on(table.category, table.status, table.lastReplyAt),
  ],
);

export const forumReplies = pgTable(
  'forum_replies',
  {
    id: serial('id').primaryKey(),
    topicId: integer('topic_id')
      .notNull()
      .references(() => forumTopics.id, { onDelete: 'cascade' }),
    authorName: varchar('author_name', { length: 40 }).notNull(),
    body: text('body').notNull(),
    ipHash: varchar('ip_hash', { length: 64 }).notNull(),
    helpfulCount: integer('helpful_count').notNull().default(0),
    isAdmin: boolean('is_admin').notNull().default(false),
    status: varchar('status', { length: 16 }).notNull().default('visible'),
    createdAt: timestamp('created_at', { withTimezone: true }).defaultNow().notNull(),
  },
  (table) => [index('idx_forum_replies_topic_status').on(table.topicId, table.status, table.createdAt)],
);

export const forumReplyVotes = pgTable(
  'forum_reply_votes',
  {
    id: serial('id').primaryKey(),
    replyId: integer('reply_id')
      .notNull()
      .references(() => forumReplies.id, { onDelete: 'cascade' }),
    ipHash: varchar('ip_hash', { length: 64 }).notNull(),
    createdAt: timestamp('created_at', { withTimezone: true }).defaultNow().notNull(),
  },
  (table) => [uniqueIndex('uq_forum_reply_votes_reply_ip').on(table.replyId, table.ipHash)],
);

export const phoneNumbersRelations = relations(phoneNumbers, ({ many }) => ({
  reports: many(reports),
}));

export const reportsRelations = relations(reports, ({ one, many }) => ({
  phoneNumber: one(phoneNumbers, {
    fields: [reports.phoneId],
    references: [phoneNumbers.id],
  }),
  votes: many(reportVotes),
}));

export const reportVotesRelations = relations(reportVotes, ({ one }) => ({
  report: one(reports, {
    fields: [reportVotes.reportId],
    references: [reports.id],
  }),
}));

export const forumTopicsRelations = relations(forumTopics, ({ many }) => ({
  replies: many(forumReplies),
}));

export const forumRepliesRelations = relations(forumReplies, ({ one, many }) => ({
  topic: one(forumTopics, {
    fields: [forumReplies.topicId],
    references: [forumTopics.id],
  }),
  votes: many(forumReplyVotes),
}));

export const forumReplyVotesRelations = relations(forumReplyVotes, ({ one }) => ({
  reply: one(forumReplies, {
    fields: [forumReplyVotes.replyId],
    references: [forumReplies.id],
  }),
}));
