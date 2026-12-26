-- ============================================================
-- CineMaSunat (cinemasunat.online) – Schema PostgreSQL Completă (Optimizată SEO)
-- Tabele: phone_numbers, reports, report_votes, removal_requests,
--         daily_stats, users, admin_settings
-- ============================================================

CREATE TABLE IF NOT EXISTS users (
  id SERIAL PRIMARY KEY,
  uid TEXT NOT NULL UNIQUE,
  email TEXT NOT NULL,
  role VARCHAR(20) NOT NULL DEFAULT 'user',
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS admin_settings (
  key VARCHAR(64) PRIMARY KEY,
  value TEXT NOT NULL,
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS phone_numbers (
  id SERIAL PRIMARY KEY,
  phone VARCHAR(20) NOT NULL UNIQUE,
  display_phone VARCHAR(30) NOT NULL,
  number_type VARCHAR(20) NOT NULL DEFAULT 'necunoscut',
  county VARCHAR(60),
  operator VARCHAR(80),
  search_count INTEGER NOT NULL DEFAULT 0,
  report_count INTEGER NOT NULL DEFAULT 0,
  safe_count INTEGER NOT NULL DEFAULT 0,
  neutral_count INTEGER NOT NULL DEFAULT 0,
  spam_count INTEGER NOT NULL DEFAULT 0,
  scam_count INTEGER NOT NULL DEFAULT 0,
  risk_score SMALLINT NOT NULL DEFAULT 0,
  risk_label VARCHAR(20) NOT NULL DEFAULT 'neutru',
  is_blocked BOOLEAN NOT NULL DEFAULT FALSE,
  block_reason TEXT,
  last_reported_at TIMESTAMPTZ,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- Index pentru /top-spam și homepage (doar numere neblocate, ordonate după raportări și scor)
CREATE INDEX IF NOT EXISTS idx_phone_numbers_top_spam
  ON phone_numbers (is_blocked, report_count DESC, risk_score DESC);

-- Index pentru sortare după ultima raportare
CREATE INDEX IF NOT EXISTS idx_phone_numbers_last_reported
  ON phone_numbers (last_reported_at DESC);

-- Index parțial ultra-rapid pentru generarea /sitemap.xml (DOAR numere indexabile cu >= 1 raportare)
CREATE INDEX IF NOT EXISTS idx_phone_numbers_indexable
  ON phone_numbers (id)
  WHERE report_count > 0 AND is_blocked = FALSE;

CREATE TABLE IF NOT EXISTS reports (
  id SERIAL PRIMARY KEY,
  phone_id INTEGER NOT NULL REFERENCES phone_numbers(id) ON DELETE CASCADE,
  verdict VARCHAR(16) NOT NULL CHECK (verdict IN ('sigur', 'neutru', 'spam', 'teapa')),
  category VARCHAR(40) NOT NULL,
  comment TEXT NOT NULL,
  ip_hash VARCHAR(64) NOT NULL,
  helpful_count INTEGER NOT NULL DEFAULT 0,
  flag_count INTEGER NOT NULL DEFAULT 0,
  status VARCHAR(16) NOT NULL DEFAULT 'approved' CHECK (status IN ('approved', 'pending', 'rejected', 'hidden')),
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- Index pentru pagina /numar/:phone (comentarii aprobate în ordine invers cronologică)
CREATE INDEX IF NOT EXISTS idx_reports_phone_status_created
  ON reports (phone_id, status, created_at DESC);

-- Index pentru /recente și homepage „Ultimele comentarii”
CREATE INDEX IF NOT EXISTS idx_reports_status_created
  ON reports (status, created_at DESC);

-- Index pentru coada de moderare din /admin
CREATE INDEX IF NOT EXISTS idx_reports_flag_count
  ON reports (flag_count DESC);

CREATE TABLE IF NOT EXISTS report_votes (
  id SERIAL PRIMARY KEY,
  report_id INTEGER NOT NULL REFERENCES reports(id) ON DELETE CASCADE,
  ip_hash VARCHAR(64) NOT NULL,
  vote_type VARCHAR(16) NOT NULL CHECK (vote_type IN ('helpful', 'flag')),
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- Previne voturile / raportările duplicate per IP-hash
CREATE UNIQUE INDEX IF NOT EXISTS uq_report_votes_report_ip_type
  ON report_votes (report_id, ip_hash, vote_type);

CREATE TABLE IF NOT EXISTS removal_requests (
  id SERIAL PRIMARY KEY,
  phone VARCHAR(20) NOT NULL,
  requester_name VARCHAR(120) NOT NULL,
  requester_email VARCHAR(160) NOT NULL,
  reason TEXT NOT NULL,
  ip_hash VARCHAR(64) NOT NULL,
  status VARCHAR(16) NOT NULL DEFAULT 'pending' CHECK (status IN ('pending', 'approved', 'rejected')),
  admin_note TEXT,
  processed_at TIMESTAMPTZ,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_removal_requests_status_created
  ON removal_requests (status, created_at DESC);

CREATE INDEX IF NOT EXISTS idx_removal_requests_phone
  ON removal_requests (phone);

CREATE TABLE IF NOT EXISTS daily_stats (
  stat_date VARCHAR(10) PRIMARY KEY,
  searches_count INTEGER NOT NULL DEFAULT 0,
  reports_count INTEGER NOT NULL DEFAULT 0,
  spam_reports_count INTEGER NOT NULL DEFAULT 0,
  unique_numbers_count INTEGER NOT NULL DEFAULT 0,
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- ============================================================
-- Statistici vizitatori (GDPR-friendly, anonimizate prin hash)
-- ============================================================
CREATE TABLE IF NOT EXISTS page_visits (
  id SERIAL PRIMARY KEY,
  visitor_hash VARCHAR(64) NOT NULL,
  ip_masked VARCHAR(64) NOT NULL,
  path VARCHAR(200) NOT NULL,
  referrer_host VARCHAR(120) NOT NULL DEFAULT 'Direct',
  device_type VARCHAR(16) NOT NULL DEFAULT 'desktop',
  browser VARCHAR(32) NOT NULL DEFAULT 'Altele',
  os VARCHAR(32) NOT NULL DEFAULT 'Altele',
  is_seo_bot BOOLEAN NOT NULL DEFAULT FALSE,
  status_code SMALLINT NOT NULL DEFAULT 200,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_page_visits_created
  ON page_visits (created_at DESC);

CREATE INDEX IF NOT EXISTS idx_page_visits_bot_created
  ON page_visits (is_seo_bot, created_at DESC);

CREATE INDEX IF NOT EXISTS idx_page_visits_visitor_created
  ON page_visits (visitor_hash, created_at DESC);

-- ============================================================
-- Protecție Anti-Boți (evenimente blocate + IP-uri banate)
-- ============================================================
CREATE TABLE IF NOT EXISTS blocked_ips (
  id SERIAL PRIMARY KEY,
  ip_hash VARCHAR(64) NOT NULL UNIQUE,
  ip_masked VARCHAR(64) NOT NULL,
  reason VARCHAR(120) NOT NULL,
  source VARCHAR(20) NOT NULL DEFAULT 'auto',
  hits_blocked INTEGER NOT NULL DEFAULT 1,
  expires_at TIMESTAMPTZ,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_blocked_ips_expires
  ON blocked_ips (expires_at);

CREATE TABLE IF NOT EXISTS bot_events (
  id SERIAL PRIMARY KEY,
  ip_hash VARCHAR(64) NOT NULL,
  ip_masked VARCHAR(64) NOT NULL,
  rule VARCHAR(40) NOT NULL,
  path VARCHAR(200) NOT NULL,
  method VARCHAR(10) NOT NULL,
  user_agent VARCHAR(255) NOT NULL DEFAULT '',
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_bot_events_created
  ON bot_events (created_at DESC);

CREATE INDEX IF NOT EXISTS idx_bot_events_rule
  ON bot_events (rule);

-- ============================================================
-- Pagini personalizate CMS (/pagina/:slug)
-- ============================================================
CREATE TABLE IF NOT EXISTS custom_pages (
  id SERIAL PRIMARY KEY,
  slug VARCHAR(120) NOT NULL UNIQUE,
  title VARCHAR(180) NOT NULL,
  meta_description VARCHAR(320) NOT NULL DEFAULT '',
  content TEXT NOT NULL,
  show_in_nav BOOLEAN NOT NULL DEFAULT FALSE,
  show_in_footer BOOLEAN NOT NULL DEFAULT TRUE,
  is_published BOOLEAN NOT NULL DEFAULT TRUE,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_custom_pages_published
  ON custom_pages (is_published, updated_at DESC);

-- ============================================================
-- Reclame gestionabile din /admin (inclusiv reclame plimbătoare)
-- ============================================================
CREATE TABLE IF NOT EXISTS site_ads (
  id SERIAL PRIMARY KEY,
  title VARCHAR(120) NOT NULL,
  body_text VARCHAR(280) NOT NULL DEFAULT '',
  cta_text VARCHAR(60) NOT NULL DEFAULT 'Vezi detalii',
  target_url VARCHAR(500) NOT NULL,
  image_url VARCHAR(500),
  placement VARCHAR(32) NOT NULL DEFAULT 'floating_mover',
  speed VARCHAR(16) NOT NULL DEFAULT 'normal',
  accent_color VARCHAR(24) NOT NULL DEFAULT 'blue',
  dismissible BOOLEAN NOT NULL DEFAULT TRUE,
  is_active BOOLEAN NOT NULL DEFAULT TRUE,
  clicks_count INTEGER NOT NULL DEFAULT 0,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_site_ads_active_placement
  ON site_ads (is_active, placement);

-- ============================================================
-- Chat Live Comunitate (/chat)
-- ============================================================
CREATE TABLE IF NOT EXISTS chat_messages (
  id SERIAL PRIMARY KEY,
  room VARCHAR(32) NOT NULL DEFAULT 'general',
  author_name VARCHAR(40) NOT NULL,
  message TEXT NOT NULL,
  ip_hash VARCHAR(64) NOT NULL,
  is_admin BOOLEAN NOT NULL DEFAULT FALSE,
  status VARCHAR(16) NOT NULL DEFAULT 'visible' CHECK (status IN ('visible', 'hidden')),
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_chat_messages_room_status_id
  ON chat_messages (room, status, id DESC);

-- ============================================================
-- Forum Întrebări & Răspunsuri (/forum)
-- ============================================================
CREATE TABLE IF NOT EXISTS forum_topics (
  id SERIAL PRIMARY KEY,
  slug VARCHAR(140) NOT NULL,
  category VARCHAR(40) NOT NULL DEFAULT 'discutii',
  title VARCHAR(180) NOT NULL,
  body TEXT NOT NULL,
  author_name VARCHAR(40) NOT NULL,
  phone_ref VARCHAR(20),
  ip_hash VARCHAR(64) NOT NULL,
  views_count INTEGER NOT NULL DEFAULT 0,
  replies_count INTEGER NOT NULL DEFAULT 0,
  is_pinned BOOLEAN NOT NULL DEFAULT FALSE,
  is_solved BOOLEAN NOT NULL DEFAULT FALSE,
  status VARCHAR(16) NOT NULL DEFAULT 'visible' CHECK (status IN ('visible', 'hidden')),
  last_reply_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_forum_topics_list
  ON forum_topics (status, is_pinned DESC, last_reply_at DESC);

CREATE INDEX IF NOT EXISTS idx_forum_topics_category
  ON forum_topics (category, status, last_reply_at DESC);

CREATE TABLE IF NOT EXISTS forum_replies (
  id SERIAL PRIMARY KEY,
  topic_id INTEGER NOT NULL REFERENCES forum_topics(id) ON DELETE CASCADE,
  author_name VARCHAR(40) NOT NULL,
  body TEXT NOT NULL,
  ip_hash VARCHAR(64) NOT NULL,
  helpful_count INTEGER NOT NULL DEFAULT 0,
  is_admin BOOLEAN NOT NULL DEFAULT FALSE,
  status VARCHAR(16) NOT NULL DEFAULT 'visible' CHECK (status IN ('visible', 'hidden')),
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_forum_replies_topic_status
  ON forum_replies (topic_id, status, created_at ASC);

CREATE TABLE IF NOT EXISTS forum_reply_votes (
  id SERIAL PRIMARY KEY,
  reply_id INTEGER NOT NULL REFERENCES forum_replies(id) ON DELETE CASCADE,
  ip_hash VARCHAR(64) NOT NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE UNIQUE INDEX IF NOT EXISTS uq_forum_reply_votes_reply_ip
  ON forum_reply_votes (reply_id, ip_hash);
