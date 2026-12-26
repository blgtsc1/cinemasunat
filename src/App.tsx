import React, { useCallback, useEffect, useState } from 'react';
import {
  ShieldCheck,
  Trash2,
  EyeOff,
  CheckCircle2,
  Ban,
  LogOut,
  RefreshCw,
  Lock,
  Activity,
  ShieldAlert,
  Globe,
  Monitor,
  Smartphone,
  Upload,
  FileText,
  Megaphone,
  KeyRound,
  Plus,
  ExternalLink,
  Pencil,
  MessageSquare,
  Pin,
} from 'lucide-react';

async function adminFetch(input: string, init: RequestInit = {}): Promise<Response> {
  const headers = new Headers(init.headers);
  headers.set('X-Requested-With', 'XMLHttpRequest');
  if (typeof init.body === 'string' && !headers.has('Content-Type')) {
    headers.set('Content-Type', 'application/json');
  }
  return fetch(input, { ...init, headers, credentials: 'include' });
}

interface AdminSummary {
  totalPhones: number;
  indexablePhones: number;
  blockedPhones: number;
  totalReports: number;
}

interface AdminReportRow {
  id: number;
  phoneId: number;
  phone: string;
  displayPhone: string;
  verdict: string;
  category: string;
  comment: string;
  helpfulCount?: number;
  flagCount: number;
  status: string;
  createdAt: string;
}

interface RemovalRequestRow {
  id: number;
  phone: string;
  requesterName: string;
  requesterEmail: string;
  reason: string;
  status: string;
  adminNote: string | null;
  createdAt: string;
}

interface BlockedPhoneRow {
  id: number;
  phone: string;
  displayPhone: string;
  isBlocked: boolean;
  blockReason: string | null;
  reportCount: number;
  updatedAt: string;
}

interface AdminOverviewData {
  identity: { method: string; email?: string; username?: string };
  summary: AdminSummary;
  recentReports: AdminReportRow[];
  flaggedReports: AdminReportRow[];
  removalRequests: RemovalRequestRow[];
  blockedNumbers: BlockedPhoneRow[];
}

interface AuthStatus {
  passwordEnvConfigured: boolean;
  needsFirstRunClaim: boolean;
  adminUser: string;
}

interface CountBucket {
  label: string;
  count: number;
}

interface AnalyticsData {
  summary: {
    onlineNow: number;
    viewsToday: number;
    uniqueToday: number;
    views7d: number;
    unique7d: number;
    seoBotsToday: number;
    botsBlockedToday: number;
    botsBlocked7d: number;
    activeBannedIps: number;
  };
  dailyTrend: Array<{ date: string; views: number; uniques: number; botsBlocked: number }>;
  devices: CountBucket[];
  browsers: CountBucket[];
  operatingSystems: CountBucket[];
  referrers: CountBucket[];
  topPages: Array<{ path: string; views: number; uniques: number }>;
  recentVisits: Array<{
    id: number;
    visitorShort: string;
    ipMasked: string;
    path: string;
    referrerHost: string;
    deviceType: string;
    browser: string;
    os: string;
    statusCode: number;
    createdAt: string;
  }>;
}

interface SecurityData {
  strictMode: boolean;
  summary: {
    blockedToday: number;
    blocked7d: number;
    blockedTotal: number;
    activeBans: number;
  };
  byRule: Array<{ rule: string; count: number }>;
  blockedIps: Array<{
    id: number;
    ipMasked: string;
    reason: string;
    source: string;
    hitsBlocked: number;
    expiresAt: string | null;
    createdAt: string;
  }>;
  recentEvents: Array<{
    id: number;
    ipMasked: string;
    rule: string;
    path: string;
    method: string;
    userAgent: string;
    createdAt: string;
  }>;
}

interface CustomPageRow {
  id: number;
  slug: string;
  title: string;
  metaDescription: string;
  content: string;
  showInNav: boolean;
  showInFooter: boolean;
  isPublished: boolean;
  createdAt: string;
  updatedAt: string;
}

interface SiteAdRow {
  id: number;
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
  clicksCount: number;
  createdAt: string;
  updatedAt: string;
}

interface CommunityData {
  summary: {
    chatMessages: number;
    forumTopics: number;
    forumReplies: number;
  };
  chatMessages: Array<{
    id: number;
    room: string;
    authorName: string;
    message: string;
    isAdmin: boolean;
    status: string;
    createdAt: string;
  }>;
  forumTopics: Array<{
    id: number;
    slug: string;
    category: string;
    title: string;
    authorName: string;
    phoneRef: string | null;
    viewsCount: number;
    repliesCount: number;
    isPinned: boolean;
    isSolved: boolean;
    status: string;
    createdAt: string;
  }>;
  forumReplies: Array<{
    id: number;
    topicId: number;
    topicTitle: string;
    authorName: string;
    body: string;
    helpfulCount: number;
    isAdmin: boolean;
    status: string;
    createdAt: string;
  }>;
}

const REPORT_CATEGORY_OPTIONS = [
  'Curier',
  'Bancă',
  'Telemarketing',
  'Țeapă / Phishing',
  'Apel silențios',
  'Sondaj',
  'Firmă / Servicii',
  'Altele',
];

const AD_PLACEMENT_LABELS: Record<string, string> = {
  sidebar_right: 'Sidebar dreapta (permanent)',
  floating_mover: 'Plimbătoare pe ecran (Floating)',
  top_banner: 'Banner sus (header)',
  sticky_bottom: 'Bară fixă jos',
  sticky_corner: 'Card colț dreapta-jos',
  inline_banner: 'Banner în pagină',
};

const BOT_RULE_LABELS: Record<string, string> = {
  scanner_path: 'Scaner vulnerabilități (wp/env/git)',
  bad_ua: 'Scraper / Bot agresiv (UA)',
  empty_ua: 'User-Agent gol',
  burst_flood: 'Flood / Prea multe cereri',
  honeypot: 'Capcană formular (Honeypot)',
  fast_submit: 'Trimitere prea rapidă (<1.5s)',
  invalid_pow: 'Token / JS anti-bot invalid',
  active_ban: 'IP aflat deja pe ban',
  strict_mode: 'Mod Strict (CLI blocat)',
};

function formatShortTime(iso: string): string {
  try {
    return new Date(iso).toLocaleString('ro-RO', {
      day: '2-digit',
      month: 'short',
      hour: '2-digit',
      minute: '2-digit',
      second: '2-digit',
    });
  } catch {
    return iso;
  }
}

function BreakdownCard({ title, items }: { title: string; items: CountBucket[] }) {
  const total = items.reduce((acc, i) => acc + i.count, 0) || 1;
  return (
    <div className="bg-[#111827] border border-slate-800 rounded-xl p-5">
      <h3 className="text-sm font-bold text-white">{title}</h3>
      {items.length === 0 ? (
        <p className="mt-4 text-xs text-slate-400">Încă nu există date.</p>
      ) : (
        <div className="mt-4 space-y-3">
          {items.map((item) => {
            const pct = Math.round((item.count / total) * 100);
            return (
              <div key={item.label}>
                <div className="flex items-center justify-between text-xs">
                  <span className="text-slate-200 font-medium capitalize truncate">{item.label}</span>
                  <span className="font-mono text-slate-400 tabular-nums">
                    {item.count} ({pct}%)
                  </span>
                </div>
                <div className="mt-1 h-1.5 w-full rounded-full bg-slate-800 overflow-hidden">
                  <div className="h-full rounded-full bg-blue-500" style={{ width: `${Math.max(4, pct)}%` }} />
                </div>
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
}

export default function App() {
  const [authStatus, setAuthStatus] = useState<AuthStatus | null>(null);

  const [data, setData] = useState<AdminOverviewData | null>(null);
  const [analytics, setAnalytics] = useState<AnalyticsData | null>(null);
  const [security, setSecurity] = useState<SecurityData | null>(null);
  const [pages, setPages] = useState<CustomPageRow[]>([]);
  const [ads, setAds] = useState<SiteAdRow[]>([]);
  const [community, setCommunity] = useState<CommunityData | null>(null);
  const [adminChatRoom, setAdminChatRoom] = useState<'general' | 'alerte-live' | 'ajutor'>('general');
  const [adminChatMsg, setAdminChatMsg] = useState('');
  const [replyingTopicId, setReplyingTopicId] = useState<number | null>(null);
  const [adminReplyText, setAdminReplyText] = useState('');
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);

  const [activeTab, setActiveTab] = useState<
    | 'analytics'
    | 'security'
    | 'reports'
    | 'flagged'
    | 'gdpr'
    | 'blocked'
    | 'import'
    | 'pages'
    | 'ads'
    | 'community'
    | 'account'
  >('analytics');

  // Password login / first-run claim state
  const [username, setUsername] = useState('admin');
  const [password, setPassword] = useState('');
  const [claimPassword, setClaimPassword] = useState('');
  const [submittingAuth, setSubmittingAuth] = useState(false);

  // Manual phone block form
  const [blockPhoneInput, setBlockPhoneInput] = useState('');
  const [blockReasonInput, setBlockReasonInput] = useState('');
  const [deleteReportsOnBlock, setDeleteReportsOnBlock] = useState(true);

  // Bulk phone import form (numbers only, without reviews)
  const [importText, setImportText] = useState('');
  const [importingPhones, setImportingPhones] = useState(false);
  const [importSummary, setImportSummary] = useState<{
    totalValid: number;
    inserted: number;
    existing: number;
    invalidCount: number;
    invalidSamples: string[];
  } | null>(null);

  // Manual IP ban form
  const [banIpInput, setBanIpInput] = useState('');
  const [banReasonInput, setBanReasonInput] = useState('');
  const [banHoursInput, setBanHoursInput] = useState('24');

  // Admin add single report form
  const [newReportPhone, setNewReportPhone] = useState('');
  const [newReportVerdict, setNewReportVerdict] = useState<'sigur' | 'neutru' | 'spam' | 'teapa'>('spam');
  const [newReportCategory, setNewReportCategory] = useState('Telemarketing');
  const [newReportComment, setNewReportComment] = useState('');
  const [savingReport, setSavingReport] = useState(false);

  // Admin bulk reports form (numar | verdict | categorie | comentariu)
  const [bulkReportsText, setBulkReportsText] = useState('');
  const [savingBulkReports, setSavingBulkReports] = useState(false);
  const [bulkReportErrors, setBulkReportErrors] = useState<string[]>([]);

  // Custom Pages CMS form
  const [editingPageId, setEditingPageId] = useState<number | null>(null);
  const [pageTitle, setPageTitle] = useState('');
  const [pageSlug, setPageSlug] = useState('');
  const [pageMetaDesc, setPageMetaDesc] = useState('');
  const [pageContent, setPageContent] = useState('');
  const [pageShowInNav, setPageShowInNav] = useState(false);
  const [pageShowInFooter, setPageShowInFooter] = useState(true);
  const [pagePublished, setPagePublished] = useState(true);
  const [savingPage, setSavingPage] = useState(false);

  // Site Ads Manager form
  const [editingAdId, setEditingAdId] = useState<number | null>(null);
  const [adTitle, setAdTitle] = useState('');
  const [adBody, setAdBody] = useState('');
  const [adCta, setAdCta] = useState('Vezi oferta');
  const [adTargetUrl, setAdTargetUrl] = useState('');
  const [adImageUrl, setAdImageUrl] = useState('');
  const [adPlacement, setAdPlacement] = useState('floating_mover');
  const [adSpeed, setAdSpeed] = useState('normal');
  const [adColor, setAdColor] = useState('blue');
  const [adDismissible, setAdDismissible] = useState(true);
  const [adActive, setAdActive] = useState(true);
  const [savingAd, setSavingAd] = useState(false);

  // Account password/username change form
  const [currentPassInput, setCurrentPassInput] = useState('');
  const [newUserInput, setNewUserInput] = useState('');
  const [newPassInput, setNewPassInput] = useState('');
  const [confirmPassInput, setConfirmPassInput] = useState('');
  const [savingAccount, setSavingAccount] = useState(false);

  const loadOverview = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const res = await adminFetch('/api/admin/overview');
      if (res.status === 401 || res.status === 403) {
        const body = (await res.json().catch(() => ({}))) as { error?: string };
        setData(null);
        setAnalytics(null);
        setSecurity(null);
        if (res.status === 403 && body.error) {
          setError(body.error);
        }
        return;
      }
      if (!res.ok) {
        throw new Error('Nu am putut încărca datele panoului de administrare.');
      }
      const json = (await res.json()) as AdminOverviewData;
      setData(json);

      const [anaRes, secRes, pagesRes, adsRes, comRes] = await Promise.all([
        adminFetch('/api/admin/analytics'),
        adminFetch('/api/admin/security'),
        adminFetch('/api/admin/pages'),
        adminFetch('/api/admin/ads'),
        adminFetch('/api/admin/community'),
      ]);
      if (anaRes.ok) {
        setAnalytics((await anaRes.json()) as AnalyticsData);
      }
      if (secRes.ok) {
        setSecurity((await secRes.json()) as SecurityData);
      }
      if (pagesRes.ok) {
        const pJson = (await pagesRes.json()) as { pages?: CustomPageRow[] };
        setPages(pJson.pages ?? []);
      }
      if (adsRes.ok) {
        const aJson = (await adsRes.json()) as { ads?: SiteAdRow[] };
        setAds(aJson.ads ?? []);
      }
      if (comRes.ok) {
        setCommunity((await comRes.json()) as CommunityData);
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Eroare de conexiune.');
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    fetch('/api/admin/auth-status')
      .then((r) => r.json())
      .then((s: AuthStatus) => {
        setAuthStatus(s);
        if (s.adminUser) setUsername(s.adminUser);
      })
      .catch(() => undefined);

    void loadOverview();
  }, [loadOverview]);

  const handlePasswordLogin = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    setSubmittingAuth(true);
    try {
      const res = await fetch('/api/admin/login', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'X-Requested-With': 'XMLHttpRequest',
        },
        credentials: 'include',
        body: JSON.stringify({ username, password }),
      });
      const json = (await res.json()) as { error?: string };
      if (!res.ok) {
        setError(json.error || 'Autentificare eșuată.');
        return;
      }
      setPassword('');
      await loadOverview();
    } catch {
      setError('Eroare de rețea la autentificare.');
    } finally {
      setSubmittingAuth(false);
    }
  };

  const handleClaimPassword = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    setSubmittingAuth(true);
    try {
      const res = await fetch('/api/admin/claim-password', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'X-Requested-With': 'XMLHttpRequest',
        },
        credentials: 'include',
        body: JSON.stringify({ password: claimPassword }),
      });
      const json = (await res.json()) as { error?: string };
      if (!res.ok) {
        setError(json.error || 'Nu am putut salva parola.');
        return;
      }
      setClaimPassword('');
      setAuthStatus((prev) => (prev ? { ...prev, needsFirstRunClaim: false } : prev));
      await loadOverview();
    } catch {
      setError('Eroare la configurarea parolei.');
    } finally {
      setSubmittingAuth(false);
    }
  };

  const handleLogout = async () => {
    await fetch('/api/admin/logout', {
      method: 'POST',
      headers: { 'X-Requested-With': 'XMLHttpRequest' },
      credentials: 'include',
    });
    setData(null);
  };

  const handleReportStatus = async (reportId: number, status: 'approved' | 'hidden') => {
    setNotice(null);
    const res = await adminFetch(`/api/admin/reports/${reportId}`, {
      method: 'PATCH',
      body: JSON.stringify({ status }),
    });
    if (res.ok) {
      setNotice(`Raportarea #${reportId} a fost actualizată (${status}).`);
      await loadOverview();
    } else {
      const json = (await res.json().catch(() => ({}))) as { error?: string };
      setError(json.error || 'Nu am putut actualiza raportarea.');
    }
  };

  const handleDeleteReport = async (reportId: number) => {
    setNotice(null);
    const res = await adminFetch(`/api/admin/reports/${reportId}`, {
      method: 'DELETE',
    });
    if (res.ok) {
      setNotice(`Raportarea #${reportId} a fost ștearsă permanent.`);
      await loadOverview();
    } else {
      const json = (await res.json().catch(() => ({}))) as { error?: string };
      setError(json.error || 'Nu am putut șterge raportarea.');
    }
  };

  const handleBlockSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    setNotice(null);
    const res = await adminFetch('/api/admin/phones/block', {
      method: 'POST',
      body: JSON.stringify({
        phone: blockPhoneInput,
        block: true,
        deleteReports: deleteReportsOnBlock,
        reason: blockReasonInput || 'Blocat de administrator',
      }),
    });
    const json = (await res.json().catch(() => ({}))) as { error?: string };
    if (!res.ok) {
      setError(json.error || 'Nu am putut bloca numărul.');
      return;
    }
    setBlockPhoneInput('');
    setBlockReasonInput('');
    setNotice('Numărul a fost blocat și trecut pe noindex.');
    await loadOverview();
  };

  const handleBulkImportPhones = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    setNotice(null);
    setImportSummary(null);
    setImportingPhones(true);
    try {
      const res = await adminFetch('/api/admin/phones/import', {
        method: 'POST',
        body: JSON.stringify({ phones: importText }),
      });
      const json = (await res.json().catch(() => ({}))) as {
        error?: string;
        totalValid?: number;
        inserted?: number;
        existing?: number;
        invalidCount?: number;
        invalidSamples?: string[];
      };
      if (!res.ok) {
        setError(json.error || 'Nu am putut importa numerele.');
        return;
      }
      const summary = {
        totalValid: json.totalValid ?? 0,
        inserted: json.inserted ?? 0,
        existing: json.existing ?? 0,
        invalidCount: json.invalidCount ?? 0,
        invalidSamples: json.invalidSamples ?? [],
      };
      setImportSummary(summary);
      setImportText('');
      setNotice(
        `Import finalizat: ${summary.inserted} numere noi adăugate, ${summary.existing} existau deja${
          summary.invalidCount > 0 ? `, ${summary.invalidCount} invalide` : ''
        }.`,
      );
      await loadOverview();
    } catch {
      setError('Eroare de rețea la importul numerelor.');
    } finally {
      setImportingPhones(false);
    }
  };

  const handleUnblockPhone = async (phone: string) => {
    const res = await adminFetch('/api/admin/phones/block', {
      method: 'POST',
      body: JSON.stringify({ phone, block: false }),
    });
    if (res.ok) {
      setNotice(`Numărul ${phone} a fost deblocat.`);
      await loadOverview();
    }
  };

  const handleSendAdminChat = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    setNotice(null);
    const res = await adminFetch('/api/admin/chat', {
      method: 'POST',
      body: JSON.stringify({ room: adminChatRoom, message: adminChatMsg }),
    });
    const json = (await res.json().catch(() => ({}))) as { error?: string };
    if (!res.ok) {
      setError(json.error || 'Nu am putut trimite anunțul în chat.');
      return;
    }
    setAdminChatMsg('');
    setNotice('Anunțul oficial a fost publicat instant în chat.');
    await loadOverview();
  };

  const handleDeleteChatMessage = async (id: number) => {
    const res = await adminFetch(`/api/admin/chat/${id}`, { method: 'DELETE' });
    if (res.ok) {
      setNotice('Mesajul din chat a fost șters.');
      await loadOverview();
    }
  };

  const handleToggleForumFlag = async (
    id: number,
    patch: { isPinned?: boolean; isSolved?: boolean; status?: 'visible' | 'hidden' },
  ) => {
    const res = await adminFetch(`/api/admin/forum/topics/${id}`, {
      method: 'PATCH',
      body: JSON.stringify(patch),
    });
    if (res.ok) {
      setNotice('Discuția a fost actualizată.');
      await loadOverview();
    }
  };

  const handleDeleteForumTopic = async (id: number) => {
    const res = await adminFetch(`/api/admin/forum/topics/${id}`, { method: 'DELETE' });
    if (res.ok) {
      setNotice('Discuția a fost ștearsă din forum.');
      await loadOverview();
    }
  };

  const handleDeleteForumReply = async (id: number) => {
    const res = await adminFetch(`/api/admin/forum/replies/${id}`, { method: 'DELETE' });
    if (res.ok) {
      setNotice('Răspunsul a fost șters.');
      await loadOverview();
    }
  };

  const handleSendAdminForumReply = async (topicId: number) => {
    setError(null);
    setNotice(null);
    const res = await adminFetch(`/api/admin/forum/topics/${topicId}/reply`, {
      method: 'POST',
      body: JSON.stringify({ body: adminReplyText }),
    });
    const json = (await res.json().catch(() => ({}))) as { error?: string };
    if (!res.ok) {
      setError(json.error || 'Nu am putut trimite răspunsul.');
      return;
    }
    setAdminReplyText('');
    setReplyingTopicId(null);
    setNotice('Răspunsul oficial a fost publicat pe forum.');
    await loadOverview();
  };

  const handleGdprDecision = async (requestId: number, decision: 'approved' | 'rejected') => {
    setNotice(null);
    const res = await adminFetch(`/api/admin/removal-requests/${requestId}`, {
      method: 'POST',
      body: JSON.stringify({
        decision,
        adminNote:
          decision === 'approved'
            ? 'Solicitare GDPR aprobată; date șterse și număr blocat.'
            : 'Solicitare respinsă după verificare.',
      }),
    });
    if (res.ok) {
      setNotice(
        decision === 'approved'
          ? 'Cererea GDPR a fost aprobată, comentariile au fost șterse și numărul a fost blocat.'
          : 'Cererea GDPR a fost marcată ca respinsă.',
      );
      await loadOverview();
    } else {
      const json = (await res.json().catch(() => ({}))) as { error?: string };
      setError(json.error || 'Eroare la procesarea cererii GDPR.');
    }
  };

  const handleToggleStrictMode = async () => {
    if (!security) return;
    setError(null);
    setNotice(null);
    const nextEnabled = !security.strictMode;
    const res = await adminFetch('/api/admin/security/strict-mode', {
      method: 'POST',
      body: JSON.stringify({ enabled: nextEnabled }),
    });
    if (res.ok) {
      setNotice(
        nextEnabled
          ? 'Mod Strict Anti-Boți ACTIVAT (50 cereri/min + blocare clienți CLI pe GET; Googlebot rămâne permis).'
          : 'Mod Strict Anti-Boți DEZACTIVAT (protecția standard rămâne activă).',
      );
      await loadOverview();
    } else {
      setError('Nu am putut schimba modul strict.');
    }
  };

  const handleManualBanIp = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    setNotice(null);
    const hoursNum = banHoursInput === 'permanent' ? null : Number(banHoursInput);
    const res = await adminFetch('/api/admin/security/ban-ip', {
      method: 'POST',
      body: JSON.stringify({
        ip: banIpInput,
        reason: banReasonInput || 'Blocat manual de administrator',
        hours: hoursNum,
      }),
    });
    const json = (await res.json().catch(() => ({}))) as { error?: string };
    if (!res.ok) {
      setError(json.error || 'Nu am putut bloca IP-ul.');
      return;
    }
    setBanIpInput('');
    setBanReasonInput('');
    setNotice('IP-ul a fost adăugat imediat în lista de blocare Redis + DB.');
    await loadOverview();
  };

  const handleUnbanIp = async (banId: number) => {
    setError(null);
    setNotice(null);
    const res = await adminFetch(`/api/admin/security/ban-ip/${banId}`, {
      method: 'DELETE',
    });
    if (res.ok) {
      setNotice('IP-ul a fost deblocat.');
      await loadOverview();
    } else {
      setError('Nu am putut debloca IP-ul.');
    }
  };

  const handleAddSingleReport = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    setNotice(null);
    setSavingReport(true);
    try {
      const res = await adminFetch('/api/admin/reports', {
        method: 'POST',
        body: JSON.stringify({
          phone: newReportPhone,
          verdict: newReportVerdict,
          category: newReportCategory,
          comment: newReportComment,
        }),
      });
      const json = (await res.json().catch(() => ({}))) as { error?: string };
      if (!res.ok) {
        setError(json.error || 'Nu am putut adăuga raportarea.');
        return;
      }
      setNewReportPhone('');
      setNewReportComment('');
      setNotice('Numărul și raportarea au fost publicate și scorul de risc a fost actualizat.');
      await loadOverview();
    } catch {
      setError('Eroare de rețea la salvarea raportării.');
    } finally {
      setSavingReport(false);
    }
  };

  const handleAddBulkReports = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    setNotice(null);
    setBulkReportErrors([]);
    setSavingBulkReports(true);
    try {
      const res = await adminFetch('/api/admin/reports/bulk', {
        method: 'POST',
        body: JSON.stringify({ lines: bulkReportsText }),
      });
      const json = (await res.json().catch(() => ({}))) as {
        error?: string;
        created?: number;
        failed?: number;
        errors?: string[];
      };
      if (!res.ok) {
        setError(json.error || 'Nu am putut importa raportările.');
        return;
      }
      setBulkReportErrors(json.errors ?? []);
      if ((json.created ?? 0) > 0) {
        setBulkReportsText('');
      }
      setNotice(
        `Procesare finalizată: ${json.created ?? 0} raportări adăugate${
          (json.failed ?? 0) > 0 ? `, ${json.failed} linii respinse` : ''
        }.`,
      );
      await loadOverview();
    } catch {
      setError('Eroare de rețea la importul raportărilor.');
    } finally {
      setSavingBulkReports(false);
    }
  };

  const resetPageForm = () => {
    setEditingPageId(null);
    setPageTitle('');
    setPageSlug('');
    setPageMetaDesc('');
    setPageContent('');
    setPageShowInNav(false);
    setPageShowInFooter(true);
    setPagePublished(true);
  };

  const handleSavePage = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    setNotice(null);
    setSavingPage(true);
    try {
      const endpoint = editingPageId ? `/api/admin/pages/${editingPageId}` : '/api/admin/pages';
      const method = editingPageId ? 'PATCH' : 'POST';
      const res = await adminFetch(endpoint, {
        method,
        body: JSON.stringify({
          title: pageTitle,
          slug: pageSlug,
          metaDescription: pageMetaDesc,
          content: pageContent,
          showInNav: pageShowInNav,
          showInFooter: pageShowInFooter,
          isPublished: pagePublished,
        }),
      });
      const json = (await res.json().catch(() => ({}))) as { error?: string; page?: CustomPageRow };
      if (!res.ok) {
        setError(json.error || 'Nu am putut salva pagina.');
        return;
      }
      setNotice(
        editingPageId
          ? `Pagina „${json.page?.title || pageTitle}” a fost actualizată.`
          : `Pagina „${json.page?.title || pageTitle}” a fost creată (/pagina/${json.page?.slug}).`,
      );
      resetPageForm();
      await loadOverview();
    } catch {
      setError('Eroare de rețea la salvarea paginii.');
    } finally {
      setSavingPage(false);
    }
  };

  const handleStartEditPage = (pg: CustomPageRow) => {
    setEditingPageId(pg.id);
    setPageTitle(pg.title);
    setPageSlug(pg.slug);
    setPageMetaDesc(pg.metaDescription);
    setPageContent(pg.content);
    setPageShowInNav(pg.showInNav);
    setPageShowInFooter(pg.showInFooter);
    setPagePublished(pg.isPublished);
  };

  const handleTogglePagePublish = async (pg: CustomPageRow) => {
    setError(null);
    setNotice(null);
    const res = await adminFetch(`/api/admin/pages/${pg.id}`, {
      method: 'PATCH',
      body: JSON.stringify({ isPublished: !pg.isPublished }),
    });
    if (res.ok) {
      setNotice(`Pagina „${pg.title}” a fost ${pg.isPublished ? 'trecută în ciornă' : 'publicată'}.`);
      await loadOverview();
    } else {
      setError('Nu am putut schimba starea paginii.');
    }
  };

  const handleDeletePage = async (id: number) => {
    setError(null);
    setNotice(null);
    const res = await adminFetch(`/api/admin/pages/${id}`, { method: 'DELETE' });
    if (res.ok) {
      if (editingPageId === id) resetPageForm();
      setNotice('Pagina a fost ștearsă.');
      await loadOverview();
    } else {
      setError('Nu am putut șterge pagina.');
    }
  };

  const resetAdForm = () => {
    setEditingAdId(null);
    setAdTitle('');
    setAdBody('');
    setAdCta('Vezi oferta');
    setAdTargetUrl('');
    setAdImageUrl('');
    setAdPlacement('floating_mover');
    setAdSpeed('normal');
    setAdColor('blue');
    setAdDismissible(true);
    setAdActive(true);
  };

  const handleSaveAd = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    setNotice(null);
    setSavingAd(true);
    try {
      const endpoint = editingAdId ? `/api/admin/ads/${editingAdId}` : '/api/admin/ads';
      const method = editingAdId ? 'PATCH' : 'POST';
      const res = await adminFetch(endpoint, {
        method,
        body: JSON.stringify({
          title: adTitle,
          bodyText: adBody,
          ctaText: adCta,
          targetUrl: adTargetUrl,
          imageUrl: adImageUrl,
          placement: adPlacement,
          speed: adSpeed,
          accentColor: adColor,
          dismissible: adDismissible,
          isActive: adActive,
        }),
      });
      const json = (await res.json().catch(() => ({}))) as { error?: string };
      if (!res.ok) {
        setError(json.error || 'Nu am putut salva reclama.');
        return;
      }
      setNotice(editingAdId ? 'Reclama a fost actualizată.' : 'Reclama a fost adăugată și activată pe site.');
      resetAdForm();
      await loadOverview();
    } catch {
      setError('Eroare de rețea la salvarea reclamei.');
    } finally {
      setSavingAd(false);
    }
  };

  const handleStartEditAd = (ad: SiteAdRow) => {
    setEditingAdId(ad.id);
    setAdTitle(ad.title);
    setAdBody(ad.bodyText);
    setAdCta(ad.ctaText);
    setAdTargetUrl(ad.targetUrl);
    setAdImageUrl(ad.imageUrl || '');
    setAdPlacement(ad.placement);
    setAdSpeed(ad.speed);
    setAdColor(ad.accentColor);
    setAdDismissible(ad.dismissible);
    setAdActive(ad.isActive);
  };

  const handleToggleAdActive = async (ad: SiteAdRow) => {
    setError(null);
    setNotice(null);
    const res = await adminFetch(`/api/admin/ads/${ad.id}`, {
      method: 'PATCH',
      body: JSON.stringify({ isActive: !ad.isActive }),
    });
    if (res.ok) {
      setNotice(`Reclama „${ad.title}” a fost ${ad.isActive ? 'dezactivată' : 'activată'}.`);
      await loadOverview();
    } else {
      setError('Nu am putut actualiza starea reclamei.');
    }
  };

  const handleDeleteAd = async (id: number) => {
    setError(null);
    setNotice(null);
    const res = await adminFetch(`/api/admin/ads/${id}`, { method: 'DELETE' });
    if (res.ok) {
      if (editingAdId === id) resetAdForm();
      setNotice('Reclama a fost ștearsă.');
      await loadOverview();
    } else {
      setError('Nu am putut șterge reclama.');
    }
  };

  const handleChangeCredentials = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    setNotice(null);
    if (newPassInput && newPassInput !== confirmPassInput) {
      setError('Parola nouă și confirmarea nu coincid.');
      return;
    }
    setSavingAccount(true);
    try {
      const res = await adminFetch('/api/admin/change-password', {
        method: 'POST',
        body: JSON.stringify({
          currentPassword: currentPassInput,
          newUsername: newUserInput.trim() || undefined,
          newPassword: newPassInput || undefined,
        }),
      });
      const json = (await res.json().catch(() => ({}))) as { error?: string; username?: string };
      if (!res.ok) {
        setError(json.error || 'Nu am putut schimba credențialele.');
        return;
      }
      setCurrentPassInput('');
      setNewUserInput('');
      setNewPassInput('');
      setConfirmPassInput('');
      if (json.username) setUsername(json.username);
      setNotice(`Credențialele de administrator au fost actualizate (utilizator curent: ${json.username || username}).`);
      await loadOverview();
    } catch {
      setError('Eroare de rețea la actualizarea parolei.');
    } finally {
      setSavingAccount(false);
    }
  };

  return (
    <div className="min-h-screen bg-[#090d16] text-slate-100 flex flex-col">
      <header className="bg-[#0d1321]/95 backdrop-blur border-b border-slate-800/90 sticky top-0 z-20">
        <div className="max-w-6xl mx-auto px-4 sm:px-6 h-16 flex items-center justify-between gap-8">
          <a
            href="/"
            className="text-lg font-extrabold tracking-tight text-white hover:text-blue-400 whitespace-nowrap shrink-0 flex items-center gap-2"
          >
            <span className="inline-block w-2.5 h-2.5 rounded-full bg-blue-500 shadow-[0_0_10px_rgba(59,130,246,0.8)]" aria-hidden="true" />
            CineMaSunat
          </a>

          <nav className="hidden md:flex items-center gap-6 text-sm font-medium text-slate-400">
            <a href="/" className="hover:text-white whitespace-nowrap shrink-0">Înapoi la site</a>
            <a href="/locator" className="hover:text-white whitespace-nowrap shrink-0">Locator hartă</a>
            <a href="/top-spam" className="hover:text-white whitespace-nowrap shrink-0">Top spam</a>
            <a href="/recente" className="hover:text-white whitespace-nowrap shrink-0">Recente</a>
            <a href="/sterge-numar" className="hover:text-white whitespace-nowrap shrink-0">Formular GDPR</a>
          </nav>

          <div className="flex items-center gap-3 shrink-0">
            {data ? (
              <button
                type="button"
                onClick={handleLogout}
                className="inline-flex items-center gap-2 px-4 py-2 rounded-lg border border-slate-700 bg-slate-900 text-xs font-semibold text-slate-200 hover:bg-slate-800 whitespace-nowrap shrink-0 cursor-pointer"
              >
                <LogOut className="w-3.5 h-3.5" />
                Deconectare
              </button>
            ) : (
              <a
                href="/"
                className="inline-flex items-center px-4 py-2 rounded-lg bg-blue-600 text-white text-xs font-semibold hover:bg-blue-500 whitespace-nowrap shrink-0"
              >
                Pagina publică
              </a>
            )}
          </div>
        </div>
      </header>

      <main className="flex-1 max-w-6xl w-full mx-auto px-4 sm:px-6 py-10">
        {loading && !data ? (
          <div className="bg-[#111827] border border-slate-800 rounded-xl p-10 text-center text-sm text-slate-400">
            Se verifică sesiunea de administrare...
          </div>
        ) : !data ? (
          <div className="max-w-lg mx-auto bg-[#111827] border border-slate-800 rounded-xl p-6 sm:p-8">
            <div className="flex items-center gap-3">
              <div className="w-10 h-10 rounded-lg bg-blue-950/80 border border-blue-800/60 text-blue-400 flex items-center justify-center">
                <Lock className="w-5 h-5" />
              </div>
              <div>
                <h1 className="text-xl font-bold text-white">Panou moderare /admin</h1>
                <p className="text-xs text-slate-400">Acces restricționat pentru moderare comentarii și cereri GDPR</p>
              </div>
            </div>

            {error && (
              <div className="mt-5 rounded-lg border border-red-800/80 bg-red-950/60 px-4 py-3 text-sm text-red-200">
                {error}
              </div>
            )}

            <div className="mt-6">
              {authStatus?.needsFirstRunClaim ? (
                <form onSubmit={handleClaimPassword} className="space-y-4">
                  <div>
                    <h2 className="text-sm font-bold text-white">Configurare parolă inițială</h2>
                    <p className="mt-1 text-xs text-slate-400">
                      Variabila <code className="font-mono text-slate-200">ADMIN_PASSWORD</code> nu este setată. Poți seta acum o parolă locală (stocată criptografic cu scrypt).
                    </p>
                  </div>
                  <div>
                    <label htmlFor="claim-pass" className="block text-xs font-semibold text-slate-300">
                      Parolă nouă administrator (minim 8 caractere)
                    </label>
                    <input
                      id="claim-pass"
                      type="password"
                      required
                      minLength={8}
                      value={claimPassword}
                      onChange={(e) => setClaimPassword(e.target.value)}
                      className="mt-1 w-full h-10 px-3 rounded-lg border border-slate-700 bg-[#090d16] text-white text-sm focus:outline-none focus:ring-2 focus:ring-blue-500"
                    />
                  </div>
                  <button
                    type="submit"
                    disabled={submittingAuth}
                    className="w-full h-11 rounded-lg bg-blue-600 hover:bg-blue-500 text-white text-sm font-semibold cursor-pointer disabled:opacity-60"
                  >
                    Salvează parola și intră în panou
                  </button>
                </form>
              ) : (
                <form onSubmit={handlePasswordLogin} className="space-y-4">
                  <h2 className="text-sm font-bold text-white">Autentificare administrator</h2>
                  <div>
                    <label htmlFor="admin-user" className="block text-xs font-semibold text-slate-300">Utilizator</label>
                    <input
                      id="admin-user"
                      type="text"
                      required
                      value={username}
                      onChange={(e) => setUsername(e.target.value)}
                      className="mt-1 w-full h-10 px-3 rounded-lg border border-slate-700 bg-[#090d16] text-white text-sm focus:outline-none focus:ring-2 focus:ring-blue-500"
                    />
                  </div>
                  <div>
                    <label htmlFor="admin-pass" className="block text-xs font-semibold text-slate-300">Parolă</label>
                    <input
                      id="admin-pass"
                      type="password"
                      required
                      value={password}
                      onChange={(e) => setPassword(e.target.value)}
                      className="mt-1 w-full h-10 px-3 rounded-lg border border-slate-700 bg-[#090d16] text-white text-sm focus:outline-none focus:ring-2 focus:ring-blue-500"
                    />
                  </div>
                  <button
                    type="submit"
                    disabled={submittingAuth}
                    className="w-full h-11 rounded-lg bg-blue-600 hover:bg-blue-500 text-white text-sm font-semibold cursor-pointer disabled:opacity-60"
                  >
                    Intră în panou
                  </button>
                </form>
              )}
            </div>
          </div>
        ) : (
          <div className="space-y-8">
            <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4">
              <div>
                <h1 className="text-2xl font-extrabold text-white">Panou administrare și moderare</h1>
                <p className="mt-1 text-sm text-slate-400">
                  Conectat ca <strong className="text-white">{data.identity.email || data.identity.username}</strong>
                </p>
              </div>
              <button
                type="button"
                onClick={() => void loadOverview()}
                className="inline-flex items-center gap-2 px-4 py-2 rounded-lg border border-slate-700 bg-slate-900 text-sm font-semibold text-slate-200 hover:bg-slate-800 self-start cursor-pointer"
              >
                <RefreshCw className="w-4 h-4" />
                Reîmprospătează
              </button>
            </div>

            {notice && (
              <div className="rounded-lg border border-emerald-800/80 bg-emerald-950/60 px-4 py-3 text-sm text-emerald-200">
                {notice}
              </div>
            )}
            {error && (
              <div className="rounded-lg border border-red-800/80 bg-red-950/60 px-4 py-3 text-sm text-red-200">
                {error}
              </div>
            )}

            {/* KPI Strip */}
            <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
              <div className="bg-[#111827] border border-slate-800 rounded-xl p-5">
                <p className="text-xs text-slate-400">Total numere în DB</p>
                <p className="mt-1 font-mono text-2xl font-bold tabular-nums text-white">
                  {data.summary.totalPhones}
                </p>
              </div>
              <div className="bg-[#111827] border border-slate-800 rounded-xl p-5">
                <p className="text-xs text-slate-400">Numere indexabile SEO</p>
                <p className="mt-1 font-mono text-2xl font-bold tabular-nums text-emerald-400">
                  {data.summary.indexablePhones}
                </p>
              </div>
              <div className="bg-[#111827] border border-slate-800 rounded-xl p-5">
                <p className="text-xs text-slate-400">Total raportări aprobate</p>
                <p className="mt-1 font-mono text-2xl font-bold tabular-nums text-white">
                  {data.summary.totalReports}
                </p>
              </div>
              <div className="bg-[#111827] border border-slate-800 rounded-xl p-5">
                <p className="text-xs text-slate-400">Numere blocate (GDPR)</p>
                <p className="mt-1 font-mono text-2xl font-bold tabular-nums text-red-400">
                  {data.summary.blockedPhones}
                </p>
              </div>
            </div>

            {/* Tabs */}
            <div className="flex flex-wrap items-center gap-1 p-1 bg-[#111827] border border-slate-800 rounded-lg w-fit">
              <button
                type="button"
                onClick={() => setActiveTab('analytics')}
                className={`inline-flex items-center gap-1.5 px-4 py-2 text-xs font-semibold rounded-md transition-colors cursor-pointer ${
                  activeTab === 'analytics' ? 'bg-blue-600 text-white shadow-sm' : 'text-slate-400 hover:text-white'
                }`}
              >
                <Activity className="w-3.5 h-3.5" />
                Statistici trafic
              </button>
              <button
                type="button"
                onClick={() => setActiveTab('security')}
                className={`inline-flex items-center gap-1.5 px-4 py-2 text-xs font-semibold rounded-md transition-colors cursor-pointer ${
                  activeTab === 'security' ? 'bg-blue-600 text-white shadow-sm' : 'text-slate-400 hover:text-white'
                }`}
              >
                <ShieldAlert className="w-3.5 h-3.5" />
                Protecție boți ({security?.summary.blockedToday ?? 0} azi)
              </button>
              <button
                type="button"
                onClick={() => setActiveTab('reports')}
                className={`px-4 py-2 text-xs font-semibold rounded-md transition-colors cursor-pointer ${
                  activeTab === 'reports' ? 'bg-blue-600 text-white shadow-sm' : 'text-slate-400 hover:text-white'
                }`}
              >
                Raportări ({data.recentReports.length})
              </button>
              <button
                type="button"
                onClick={() => setActiveTab('flagged')}
                className={`px-4 py-2 text-xs font-semibold rounded-md transition-colors cursor-pointer ${
                  activeTab === 'flagged' ? 'bg-blue-600 text-white shadow-sm' : 'text-slate-400 hover:text-white'
                }`}
              >
                Semnalate ({data.flaggedReports.length})
              </button>
              <button
                type="button"
                onClick={() => setActiveTab('gdpr')}
                className={`px-4 py-2 text-xs font-semibold rounded-md transition-colors cursor-pointer ${
                  activeTab === 'gdpr' ? 'bg-blue-600 text-white shadow-sm' : 'text-slate-400 hover:text-white'
                }`}
              >
                Cereri GDPR ({data.removalRequests.filter((r) => r.status === 'pending').length})
              </button>
              <button
                type="button"
                onClick={() => setActiveTab('blocked')}
                className={`px-4 py-2 text-xs font-semibold rounded-md transition-colors cursor-pointer ${
                  activeTab === 'blocked' ? 'bg-blue-600 text-white shadow-sm' : 'text-slate-400 hover:text-white'
                }`}
              >
                Numere blocate ({data.blockedNumbers.length})
              </button>
              <button
                type="button"
                onClick={() => setActiveTab('import')}
                className={`inline-flex items-center gap-1.5 px-4 py-2 text-xs font-semibold rounded-md transition-colors cursor-pointer ${
                  activeTab === 'import' ? 'bg-blue-600 text-white shadow-sm' : 'text-slate-400 hover:text-white'
                }`}
              >
                <Upload className="w-3.5 h-3.5" />
                Numere & Recenzii
              </button>
              <button
                type="button"
                onClick={() => setActiveTab('pages')}
                className={`inline-flex items-center gap-1.5 px-4 py-2 text-xs font-semibold rounded-md transition-colors cursor-pointer ${
                  activeTab === 'pages' ? 'bg-blue-600 text-white shadow-sm' : 'text-slate-400 hover:text-white'
                }`}
              >
                <FileText className="w-3.5 h-3.5" />
                Pagini ({pages.length})
              </button>
              <button
                type="button"
                onClick={() => setActiveTab('ads')}
                className={`inline-flex items-center gap-1.5 px-4 py-2 text-xs font-semibold rounded-md transition-colors cursor-pointer ${
                  activeTab === 'ads' ? 'bg-blue-600 text-white shadow-sm' : 'text-slate-400 hover:text-white'
                }`}
              >
                <Megaphone className="w-3.5 h-3.5" />
                Reclame ({ads.filter((a) => a.isActive).length})
              </button>
              <button
                type="button"
                onClick={() => setActiveTab('community')}
                className={`inline-flex items-center gap-1.5 px-4 py-2 text-xs font-semibold rounded-md transition-colors cursor-pointer ${
                  activeTab === 'community' ? 'bg-blue-600 text-white shadow-sm' : 'text-slate-400 hover:text-white'
                }`}
              >
                <MessageSquare className="w-3.5 h-3.5" />
                Comunitate ({(community?.summary.chatMessages ?? 0) + (community?.summary.forumTopics ?? 0)})
              </button>
              <button
                type="button"
                onClick={() => setActiveTab('account')}
                className={`inline-flex items-center gap-1.5 px-4 py-2 text-xs font-semibold rounded-md transition-colors cursor-pointer ${
                  activeTab === 'account' ? 'bg-blue-600 text-white shadow-sm' : 'text-slate-400 hover:text-white'
                }`}
              >
                <KeyRound className="w-3.5 h-3.5" />
                Cont & Parolă
              </button>
            </div>

            {/* Tab: Detailed User & Traffic Analytics */}
            {activeTab === 'analytics' && analytics && (
              <div className="space-y-6">
                {/* Live Traffic KPIs */}
                <div className="grid grid-cols-2 md:grid-cols-3 lg:grid-cols-6 gap-4">
                  <div className="bg-[#111827] border border-emerald-800/60 rounded-xl p-4">
                    <p className="text-xs text-slate-400 flex items-center gap-1.5">
                      <span className="inline-block w-2 h-2 rounded-full bg-emerald-400 animate-pulse" />
                      Online acum (5m)
                    </p>
                    <p className="mt-1 font-mono text-2xl font-bold text-emerald-400 tabular-nums">
                      {analytics.summary.onlineNow}
                    </p>
                  </div>
                  <div className="bg-[#111827] border border-slate-800 rounded-xl p-4">
                    <p className="text-xs text-slate-400">Vizitatori unici azi</p>
                    <p className="mt-1 font-mono text-2xl font-bold text-white tabular-nums">
                      {analytics.summary.uniqueToday}
                    </p>
                  </div>
                  <div className="bg-[#111827] border border-slate-800 rounded-xl p-4">
                    <p className="text-xs text-slate-400">Afișări pagini azi</p>
                    <p className="mt-1 font-mono text-2xl font-bold text-blue-400 tabular-nums">
                      {analytics.summary.viewsToday}
                    </p>
                  </div>
                  <div className="bg-[#111827] border border-slate-800 rounded-xl p-4">
                    <p className="text-xs text-slate-400">Unici (ultimele 7z)</p>
                    <p className="mt-1 font-mono text-2xl font-bold text-white tabular-nums">
                      {analytics.summary.unique7d}
                    </p>
                  </div>
                  <div className="bg-[#111827] border border-slate-800 rounded-xl p-4">
                    <p className="text-xs text-slate-400">Afișări (7 zile)</p>
                    <p className="mt-1 font-mono text-2xl font-bold text-slate-200 tabular-nums">
                      {analytics.summary.views7d}
                    </p>
                  </div>
                  <div className="bg-[#111827] border border-slate-800 rounded-xl p-4">
                    <p className="text-xs text-slate-400">Googlebot / SEO azi</p>
                    <p className="mt-1 font-mono text-2xl font-bold text-amber-400 tabular-nums">
                      {analytics.summary.seoBotsToday}
                    </p>
                  </div>
                </div>

                {/* 14-day Trend Bar Chart */}
                <div className="bg-[#111827] border border-slate-800 rounded-xl p-6">
                  <div className="flex flex-wrap items-center justify-between gap-3">
                    <div>
                      <h2 className="text-base font-bold text-white">Evoluție trafic zilnic (ultimele 14 zile)</h2>
                      <p className="text-xs text-slate-400">Afișări umane vs. boți blocați pe zi</p>
                    </div>
                    <div className="flex items-center gap-4 text-xs text-slate-400">
                      <span className="inline-flex items-center gap-1.5">
                        <span className="w-2.5 h-2.5 rounded-sm bg-blue-500" /> Afișări umane
                      </span>
                      <span className="inline-flex items-center gap-1.5">
                        <span className="w-2.5 h-2.5 rounded-sm bg-red-500/80" /> Boți blocați
                      </span>
                    </div>
                  </div>

                  {(() => {
                    const maxVal = Math.max(
                      1,
                      ...analytics.dailyTrend.map((d) => Math.max(d.views, d.botsBlocked)),
                    );
                    return (
                      <div className="mt-6 grid grid-cols-14 gap-1.5 sm:gap-2 items-end h-40">
                        {analytics.dailyTrend.map((d) => {
                          const vPct = Math.round((d.views / maxVal) * 100);
                          const bPct = Math.round((d.botsBlocked / maxVal) * 100);
                          return (
                            <div
                              key={d.date}
                              title={`${d.date}: ${d.views} afișări (${d.uniques} unici), ${d.botsBlocked} boți blocați`}
                              className="flex flex-col items-center gap-1.5 h-full justify-end"
                            >
                              <div className="w-full flex items-end justify-center gap-0.5 h-32">
                                <div
                                  className="w-1/2 rounded-t bg-blue-500/90 hover:bg-blue-400 transition-all"
                                  style={{ height: `${d.views > 0 ? Math.max(6, vPct) : 2}%` }}
                                />
                                <div
                                  className="w-1/2 rounded-t bg-red-500/80 hover:bg-red-400 transition-all"
                                  style={{ height: `${d.botsBlocked > 0 ? Math.max(6, bPct) : 2}%` }}
                                />
                              </div>
                              <span className="text-[10px] font-mono text-slate-500">{d.date.slice(5)}</span>
                            </div>
                          );
                        })}
                      </div>
                    );
                  })()}
                </div>

                {/* Device / Browser / OS / Referrer Breakdown */}
                <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-4 gap-5">
                  <BreakdownCard title="Dispozitive (7 zile)" items={analytics.devices} />
                  <BreakdownCard title="Browsere (7 zile)" items={analytics.browsers} />
                  <BreakdownCard title="Sisteme operare (7 zile)" items={analytics.operatingSystems} />
                  <BreakdownCard title="Surse trafic (7 zile)" items={analytics.referrers} />
                </div>

                {/* Top Pages */}
                <div className="bg-[#111827] border border-slate-800 rounded-xl overflow-hidden">
                  <div className="px-5 py-4 border-b border-slate-800 flex items-center justify-between">
                    <h2 className="text-sm font-bold text-white flex items-center gap-2">
                      <Globe className="w-4 h-4 text-blue-400" />
                      Top pagini accesate (ultimele 7 zile)
                    </h2>
                  </div>
                  {analytics.topPages.length === 0 ? (
                    <p className="p-6 text-sm text-slate-400 text-center">Nu există încă vizite înregistrate.</p>
                  ) : (
                    <div className="overflow-x-auto">
                      <table className="w-full text-left border-collapse text-sm">
                        <thead>
                          <tr className="border-b border-slate-800 bg-[#0d1321] text-xs text-slate-400">
                            <th className="py-3 px-4">Pagină</th>
                            <th className="py-3 px-4 text-right">Afișări</th>
                            <th className="py-3 px-4 text-right">Vizitatori unici</th>
                          </tr>
                        </thead>
                        <tbody className="divide-y divide-slate-800/80">
                          {analytics.topPages.map((pg) => (
                            <tr key={pg.path} className="hover:bg-slate-800/40">
                              <td className="py-2.5 px-4 font-mono text-xs text-blue-400">
                                <a href={pg.path} className="hover:underline">
                                  {pg.path}
                                </a>
                              </td>
                              <td className="py-2.5 px-4 text-right font-mono font-semibold text-white">
                                {pg.views}
                              </td>
                              <td className="py-2.5 px-4 text-right font-mono text-slate-300">{pg.uniques}</td>
                            </tr>
                          ))}
                        </tbody>
                      </table>
                    </div>
                  )}
                </div>

                {/* Detailed Recent Human Visits */}
                <div className="bg-[#111827] border border-slate-800 rounded-xl overflow-hidden">
                  <div className="px-5 py-4 border-b border-slate-800">
                    <h2 className="text-sm font-bold text-white">Ultimele vizite detaliate (anonimizate GDPR)</h2>
                  </div>
                  {analytics.recentVisits.length === 0 ? (
                    <p className="p-6 text-sm text-slate-400 text-center">Încă nu există vizite înregistrate.</p>
                  ) : (
                    <div className="overflow-x-auto">
                      <table className="w-full text-left border-collapse text-xs">
                        <thead>
                          <tr className="border-b border-slate-800 bg-[#0d1321] text-slate-400">
                            <th className="py-3 px-4">Oră</th>
                            <th className="py-3 px-4">Pagină</th>
                            <th className="py-3 px-4">Dispozitiv</th>
                            <th className="py-3 px-4">Browser / OS</th>
                            <th className="py-3 px-4">Sursă</th>
                            <th className="py-3 px-4">IP mascat</th>
                            <th className="py-3 px-4">ID Vizitator</th>
                          </tr>
                        </thead>
                        <tbody className="divide-y divide-slate-800/80">
                          {analytics.recentVisits.map((v) => (
                            <tr key={v.id} className="hover:bg-slate-800/40">
                              <td className="py-2.5 px-4 text-slate-400 whitespace-nowrap">
                                {formatShortTime(v.createdAt)}
                              </td>
                              <td className="py-2.5 px-4 font-mono text-blue-400 max-w-xs truncate">{v.path}</td>
                              <td className="py-2.5 px-4 text-slate-200 whitespace-nowrap">
                                <span className="inline-flex items-center gap-1 capitalize">
                                  {v.deviceType === 'mobile' ? (
                                    <Smartphone className="w-3.5 h-3.5 text-emerald-400" />
                                  ) : (
                                    <Monitor className="w-3.5 h-3.5 text-blue-400" />
                                  )}
                                  {v.deviceType}
                                </span>
                              </td>
                              <td className="py-2.5 px-4 text-slate-300 whitespace-nowrap">
                                {v.browser} · {v.os}
                              </td>
                              <td className="py-2.5 px-4 text-slate-400">{v.referrerHost}</td>
                              <td className="py-2.5 px-4 font-mono text-slate-300">{v.ipMasked}</td>
                              <td className="py-2.5 px-4 font-mono text-slate-500">#{v.visitorShort}</td>
                            </tr>
                          ))}
                        </tbody>
                      </table>
                    </div>
                  )}
                </div>
              </div>
            )}

            {/* Tab: Anti-Bot Protection & IP Blocking */}
            {activeTab === 'security' && security && (
              <div className="space-y-6">
                {/* Strict Mode Toggle Banner */}
                <div className="bg-[#111827] border border-slate-800 rounded-xl p-6 flex flex-col md:flex-row md:items-center justify-between gap-4">
                  <div>
                    <div className="flex items-center gap-2.5">
                      <ShieldAlert className="w-5 h-5 text-blue-400" />
                      <h2 className="text-base font-bold text-white">Scut Anti-Boți & Anti-Scraper</h2>
                      <span
                        className={`px-2 py-0.5 rounded text-xs font-semibold border ${
                          security.strictMode
                            ? 'bg-red-950/70 text-red-300 border-red-800/70'
                            : 'bg-emerald-950/70 text-emerald-300 border-emerald-800/70'
                        }`}
                      >
                        {security.strictMode ? 'MOD STRICT ACTIV' : 'Protecție Standard Activă'}
                      </span>
                    </div>
                    <p className="mt-1.5 text-xs text-slate-400 max-w-2xl leading-relaxed">
                      Blochează automat scanerele de vulnerabilități (auto-ban 6h), scraperele/boții agresivi, flood-ul pe IP, câmpurile honeypot și trimiterile fără JS. Crawlerele SEO legitime (Googlebot, Bingbot) rămân permise pentru indexare maximă.
                    </p>
                  </div>
                  <button
                    type="button"
                    onClick={() => void handleToggleStrictMode()}
                    className={`px-4 py-2.5 rounded-lg text-xs font-semibold whitespace-nowrap shrink-0 cursor-pointer transition-colors ${
                      security.strictMode
                        ? 'border border-slate-700 bg-slate-900 hover:bg-slate-800 text-slate-200'
                        : 'bg-red-600 hover:bg-red-500 text-white'
                    }`}
                  >
                    {security.strictMode ? 'Dezactivează Mod Strict' : 'Activează Mod Strict'}
                  </button>
                </div>

                {/* Security KPIs */}
                <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
                  <div className="bg-[#111827] border border-slate-800 rounded-xl p-5">
                    <p className="text-xs text-slate-400">Boți blocați azi</p>
                    <p className="mt-1 font-mono text-2xl font-bold text-red-400 tabular-nums">
                      {security.summary.blockedToday}
                    </p>
                  </div>
                  <div className="bg-[#111827] border border-slate-800 rounded-xl p-5">
                    <p className="text-xs text-slate-400">Boți blocați (7 zile)</p>
                    <p className="mt-1 font-mono text-2xl font-bold text-orange-400 tabular-nums">
                      {security.summary.blocked7d}
                    </p>
                  </div>
                  <div className="bg-[#111827] border border-slate-800 rounded-xl p-5">
                    <p className="text-xs text-slate-400">Total blocări logate</p>
                    <p className="mt-1 font-mono text-2xl font-bold text-white tabular-nums">
                      {security.summary.blockedTotal}
                    </p>
                  </div>
                  <div className="bg-[#111827] border border-slate-800 rounded-xl p-5">
                    <p className="text-xs text-slate-400">IP-uri banate activ</p>
                    <p className="mt-1 font-mono text-2xl font-bold text-amber-400 tabular-nums">
                      {security.summary.activeBans}
                    </p>
                  </div>
                </div>

                {/* Rules Breakdown + Manual IP Ban */}
                <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
                  <form
                    onSubmit={handleManualBanIp}
                    className="lg:col-span-5 bg-[#111827] border border-slate-800 rounded-xl p-6 space-y-4"
                  >
                    <h3 className="text-sm font-bold text-white">Blochează adresă IP manual</h3>
                    <div>
                      <label htmlFor="ban-ip-input" className="block text-xs font-semibold text-slate-300">
                        Adresă IP (IPv4 / IPv6)
                      </label>
                      <input
                        id="ban-ip-input"
                        type="text"
                        required
                        placeholder="Ex: 185.220.101.4"
                        value={banIpInput}
                        onChange={(e) => setBanIpInput(e.target.value)}
                        className="mt-1 w-full h-10 px-3 rounded-lg border border-slate-700 bg-[#090d16] text-white font-mono text-sm focus:outline-none focus:ring-2 focus:ring-blue-500"
                      />
                    </div>
                    <div>
                      <label htmlFor="ban-reason-input" className="block text-xs font-semibold text-slate-300">
                        Motiv
                      </label>
                      <input
                        id="ban-reason-input"
                        type="text"
                        placeholder="Spam / scraping abuziv"
                        value={banReasonInput}
                        onChange={(e) => setBanReasonInput(e.target.value)}
                        className="mt-1 w-full h-10 px-3 rounded-lg border border-slate-700 bg-[#090d16] text-white text-sm focus:outline-none focus:ring-2 focus:ring-blue-500"
                      />
                    </div>
                    <div>
                      <label htmlFor="ban-hours-select" className="block text-xs font-semibold text-slate-300">
                        Durată blocare
                      </label>
                      <select
                        id="ban-hours-select"
                        value={banHoursInput}
                        onChange={(e) => setBanHoursInput(e.target.value)}
                        className="mt-1 w-full h-10 px-3 rounded-lg border border-slate-700 bg-[#090d16] text-white text-sm focus:outline-none focus:ring-2 focus:ring-blue-500"
                      >
                        <option value="1">1 oră</option>
                        <option value="24">24 ore</option>
                        <option value="168">7 zile</option>
                        <option value="permanent">Permanent</option>
                      </select>
                    </div>
                    <button
                      type="submit"
                      className="w-full h-10 rounded-lg bg-red-600 hover:bg-red-500 text-white text-sm font-semibold inline-flex items-center justify-center gap-2 cursor-pointer"
                    >
                      <Ban className="w-4 h-4" />
                      Blochează IP
                    </button>
                  </form>

                  <div className="lg:col-span-7 space-y-5">
                    <BreakdownCard
                      title="Blocări pe tip de regulă (ultimele 7 zile)"
                      items={security.byRule.map((r) => ({
                        label: BOT_RULE_LABELS[r.rule] || r.rule,
                        count: r.count,
                      }))}
                    />

                    {/* Active Banned IPs */}
                    <div className="bg-[#111827] border border-slate-800 rounded-xl divide-y divide-slate-800/80">
                      <div className="px-5 py-3.5">
                        <h3 className="text-sm font-bold text-white">
                          IP-uri blocate activ ({security.blockedIps.length})
                        </h3>
                      </div>
                      {security.blockedIps.length === 0 ? (
                        <p className="p-6 text-xs text-slate-400 text-center">Nu există IP-uri banate activ.</p>
                      ) : (
                        security.blockedIps.map((b) => (
                          <div key={b.id} className="p-4 flex items-center justify-between gap-4">
                            <div className="min-w-0">
                              <p className="font-mono text-sm font-bold text-white">
                                {b.ipMasked}{' '}
                                <span className="ml-1.5 text-[11px] font-sans font-semibold px-2 py-0.5 rounded bg-slate-800 text-slate-300">
                                  {b.source}
                                </span>
                              </p>
                              <p className="mt-0.5 text-xs text-slate-400 truncate">
                                {b.reason} · {b.hitsBlocked} blocări ·{' '}
                                {b.expiresAt ? `expiră ${formatShortTime(b.expiresAt)}` : 'permanent'}
                              </p>
                            </div>
                            <button
                              type="button"
                              onClick={() => void handleUnbanIp(b.id)}
                              className="px-3 py-1.5 rounded-lg border border-slate-700 bg-slate-900 text-xs font-semibold text-slate-200 hover:bg-slate-800 shrink-0 cursor-pointer"
                            >
                              Deblochează
                            </button>
                          </div>
                        ))
                      )}
                    </div>
                  </div>
                </div>

                {/* Live Blocked Bot Events Log */}
                <div className="bg-[#111827] border border-slate-800 rounded-xl overflow-hidden">
                  <div className="px-5 py-4 border-b border-slate-800">
                    <h3 className="text-sm font-bold text-white">Ultimele 50 încercări blocate (log boți)</h3>
                  </div>
                  {security.recentEvents.length === 0 ? (
                    <p className="p-6 text-sm text-slate-400 text-center">
                      Nicio încercare suspectă blocată încă.
                    </p>
                  ) : (
                    <div className="overflow-x-auto">
                      <table className="w-full text-left border-collapse text-xs">
                        <thead>
                          <tr className="border-b border-slate-800 bg-[#0d1321] text-slate-400">
                            <th className="py-3 px-4">Oră</th>
                            <th className="py-3 px-4">Regulă</th>
                            <th className="py-3 px-4">IP mascat</th>
                            <th className="py-3 px-4">Cerere</th>
                            <th className="py-3 px-4">User-Agent</th>
                          </tr>
                        </thead>
                        <tbody className="divide-y divide-slate-800/80">
                          {security.recentEvents.map((ev) => (
                            <tr key={ev.id} className="hover:bg-slate-800/40">
                              <td className="py-2.5 px-4 text-slate-400 whitespace-nowrap">
                                {formatShortTime(ev.createdAt)}
                              </td>
                              <td className="py-2.5 px-4 whitespace-nowrap">
                                <span className="px-2 py-0.5 rounded bg-red-950/70 border border-red-800/70 text-red-300 font-semibold">
                                  {ev.rule}
                                </span>
                              </td>
                              <td className="py-2.5 px-4 font-mono text-slate-300">{ev.ipMasked}</td>
                              <td className="py-2.5 px-4 font-mono text-amber-300 max-w-xs truncate">
                                {ev.method} {ev.path}
                              </td>
                              <td className="py-2.5 px-4 text-slate-400 max-w-xs truncate">{ev.userAgent}</td>
                            </tr>
                          ))}
                        </tbody>
                      </table>
                    </div>
                  )}
                </div>
              </div>
            )}

            {/* Tab: Reports & Flagged */}
            {(activeTab === 'reports' || activeTab === 'flagged') && (
              <div className="bg-[#111827] border border-slate-800 rounded-xl divide-y divide-slate-800/80">
                {(activeTab === 'reports' ? data.recentReports : data.flaggedReports).length === 0 ? (
                  <p className="p-8 text-sm text-slate-400 text-center">Nu există comentarii în această listă.</p>
                ) : (
                  (activeTab === 'reports' ? data.recentReports : data.flaggedReports).map((r) => (
                    <div key={r.id} className="p-5 flex flex-col md:flex-row md:items-start justify-between gap-4">
                      <div className="min-w-0 flex-1">
                        <div className="flex flex-wrap items-center gap-2 text-xs text-slate-400">
                          <a
                            href={`/numar/${r.phone}`}
                            className="font-mono text-sm font-bold text-blue-400 hover:text-blue-300 hover:underline"
                          >
                            {r.displayPhone}
                          </a>
                          <span>·</span>
                          <span className="font-semibold text-slate-200">{r.verdict}</span>
                          <span>·</span>
                          <span>{r.category}</span>
                          <span>·</span>
                          <span>Status: <strong className="text-white">{r.status}</strong></span>
                          {r.flagCount > 0 && (
                            <>
                              <span>·</span>
                              <span className="font-semibold text-red-400">{r.flagCount} semnalări</span>
                            </>
                          )}
                        </div>
                        <p className="mt-2 text-sm text-slate-300 leading-relaxed">{r.comment}</p>
                      </div>

                      <div className="flex items-center gap-2 shrink-0">
                        {r.status !== 'approved' && (
                          <button
                            type="button"
                            onClick={() => void handleReportStatus(r.id, 'approved')}
                            className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-emerald-800/80 bg-emerald-950/60 text-xs font-semibold text-emerald-300 hover:bg-emerald-900/60 cursor-pointer"
                          >
                            <CheckCircle2 className="w-3.5 h-3.5" />
                            Aprobă
                          </button>
                        )}
                        {r.status === 'approved' && (
                          <button
                            type="button"
                            onClick={() => void handleReportStatus(r.id, 'hidden')}
                            className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-slate-700 bg-slate-900 text-xs font-semibold text-slate-200 hover:bg-slate-800 cursor-pointer"
                          >
                            <EyeOff className="w-3.5 h-3.5" />
                            Ascunde
                          </button>
                        )}
                        <button
                          type="button"
                          onClick={() => void handleDeleteReport(r.id)}
                          className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-red-800/80 bg-red-950/60 text-xs font-semibold text-red-300 hover:bg-red-900/60 cursor-pointer"
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                          Șterge
                        </button>
                      </div>
                    </div>
                  ))
                )}
              </div>
            )}

            {/* Tab: GDPR Removal Requests */}
            {activeTab === 'gdpr' && (
              <div className="bg-[#111827] border border-slate-800 rounded-xl divide-y divide-slate-800/80">
                {data.removalRequests.length === 0 ? (
                  <p className="p-8 text-sm text-slate-400 text-center">Nu există cereri GDPR înregistrate.</p>
                ) : (
                  data.removalRequests.map((reqRow) => (
                    <div key={reqRow.id} className="p-5 flex flex-col md:flex-row md:items-start justify-between gap-4">
                      <div className="space-y-1">
                        <div className="flex flex-wrap items-center gap-2 text-xs text-slate-400">
                          <span className="font-mono text-sm font-bold text-white">{reqRow.phone}</span>
                          <span>·</span>
                          <span>{reqRow.requesterName}</span>
                          <span>·</span>
                          <span>{reqRow.requesterEmail}</span>
                          <span>·</span>
                          <strong className="text-white">{reqRow.status}</strong>
                        </div>
                        <p className="text-sm text-slate-300 leading-relaxed">{reqRow.reason}</p>
                      </div>
                      {reqRow.status === 'pending' && (
                        <div className="flex items-center gap-2 shrink-0">
                          <button
                            type="button"
                            onClick={() => void handleGdprDecision(reqRow.id, 'approved')}
                            className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-blue-600 text-white text-xs font-semibold hover:bg-blue-500 cursor-pointer"
                          >
                            <ShieldCheck className="w-3.5 h-3.5" />
                            Aprobă și șterge
                          </button>
                          <button
                            type="button"
                            onClick={() => void handleGdprDecision(reqRow.id, 'rejected')}
                            className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-slate-700 bg-slate-900 text-slate-200 text-xs font-semibold hover:bg-slate-800 cursor-pointer"
                          >
                            Respinge
                          </button>
                        </div>
                      )}
                    </div>
                  ))
                )}
              </div>
            )}

            {/* Tab: Manual Block / Unblock Phone */}
            {activeTab === 'blocked' && (
              <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
                <form
                  onSubmit={handleBlockSubmit}
                  className="lg:col-span-5 bg-[#111827] border border-slate-800 rounded-xl p-6 space-y-4"
                >
                  <h2 className="text-base font-bold text-white">Blochează / elimină număr</h2>
                  <div>
                    <label htmlFor="block-phone" className="block text-xs font-semibold text-slate-300">
                      Număr de telefon
                    </label>
                    <input
                      id="block-phone"
                      type="text"
                      required
                      placeholder="Ex: 0722 123 456"
                      value={blockPhoneInput}
                      onChange={(e) => setBlockPhoneInput(e.target.value)}
                      className="mt-1 w-full h-10 px-3 rounded-lg border border-slate-700 bg-[#090d16] text-white placeholder:text-slate-500 font-mono text-sm focus:outline-none focus:ring-2 focus:ring-blue-500"
                    />
                  </div>
                  <div>
                    <label htmlFor="block-reason" className="block text-xs font-semibold text-slate-300">
                      Motiv (intern / GDPR)
                    </label>
                    <input
                      id="block-reason"
                      type="text"
                      placeholder="Solicitare GDPR titular"
                      value={blockReasonInput}
                      onChange={(e) => setBlockReasonInput(e.target.value)}
                      className="mt-1 w-full h-10 px-3 rounded-lg border border-slate-700 bg-[#090d16] text-white placeholder:text-slate-500 text-sm focus:outline-none focus:ring-2 focus:ring-blue-500"
                    />
                  </div>
                  <label className="flex items-center gap-2 text-xs text-slate-300 cursor-pointer">
                    <input
                      type="checkbox"
                      checked={deleteReportsOnBlock}
                      onChange={(e) => setDeleteReportsOnBlock(e.target.checked)}
                      className="accent-blue-500"
                    />
                    Șterge permanent toate raportările existente pentru acest număr
                  </label>
                  <button
                    type="submit"
                    className="w-full h-10 rounded-lg bg-red-600 hover:bg-red-500 text-white text-sm font-semibold inline-flex items-center justify-center gap-2 cursor-pointer"
                  >
                    <Ban className="w-4 h-4" />
                    Blochează numărul
                  </button>
                </form>

                <div className="lg:col-span-7 bg-[#111827] border border-slate-800 rounded-xl divide-y divide-slate-800/80">
                  {data.blockedNumbers.length === 0 ? (
                    <p className="p-8 text-sm text-slate-400 text-center">Nu există numere blocate momentan.</p>
                  ) : (
                    data.blockedNumbers.map((b) => (
                      <div key={b.id} className="p-4 flex items-center justify-between gap-4">
                        <div>
                          <p className="font-mono text-sm font-bold text-white">{b.displayPhone}</p>
                          <p className="text-xs text-slate-400">{b.blockReason || 'Blocat GDPR'}</p>
                        </div>
                        <button
                          type="button"
                          onClick={() => void handleUnblockPhone(b.phone)}
                          className="px-3 py-1.5 rounded-lg border border-slate-700 bg-slate-900 text-xs font-semibold text-slate-200 hover:bg-slate-800 cursor-pointer"
                        >
                          Deblochează
                        </button>
                      </div>
                    ))
                  )}
                </div>
              </div>
            )}

            {/* Tab: Add Phone Numbers & Reviews (Single + Bulk + Numbers-only) */}
            {activeTab === 'import' && (
              <div className="space-y-6">
                <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
                  {/* Single Number + Review Form */}
                  <form
                    onSubmit={handleAddSingleReport}
                    className="lg:col-span-5 bg-[#111827] border border-slate-800 rounded-xl p-6 space-y-4"
                  >
                    <div>
                      <h2 className="text-base font-bold text-white flex items-center gap-2">
                        <Plus className="w-4 h-4 text-blue-400" />
                        Adaugă număr + recenzie
                      </h2>
                      <p className="mt-1 text-xs text-slate-400">
                        Publică instant un număr cu verdict, categorie și comentariu din panoul de administrare.
                      </p>
                    </div>
                    <div>
                      <label htmlFor="adm-rep-phone" className="block text-xs font-semibold text-slate-300">
                        Număr de telefon (RO)
                      </label>
                      <input
                        id="adm-rep-phone"
                        type="text"
                        required
                        placeholder="Ex: 0722 123 456 sau +40 374 ..."
                        value={newReportPhone}
                        onChange={(e) => setNewReportPhone(e.target.value)}
                        className="mt-1 w-full h-10 px-3 rounded-lg border border-slate-700 bg-[#090d16] text-white font-mono text-sm focus:outline-none focus:ring-2 focus:ring-blue-500"
                      />
                    </div>
                    <div className="grid grid-cols-2 gap-3">
                      <div>
                        <label htmlFor="adm-rep-verdict" className="block text-xs font-semibold text-slate-300">
                          Verdict
                        </label>
                        <select
                          id="adm-rep-verdict"
                          value={newReportVerdict}
                          onChange={(e) =>
                            setNewReportVerdict(e.target.value as 'sigur' | 'neutru' | 'spam' | 'teapa')
                          }
                          className="mt-1 w-full h-10 px-3 rounded-lg border border-slate-700 bg-[#090d16] text-white text-sm focus:outline-none focus:ring-2 focus:ring-blue-500"
                        >
                          <option value="sigur">Sigur</option>
                          <option value="neutru">Neutru</option>
                          <option value="spam">Spam</option>
                          <option value="teapa">Țeapă / Fraudă</option>
                        </select>
                      </div>
                      <div>
                        <label htmlFor="adm-rep-cat" className="block text-xs font-semibold text-slate-300">
                          Categorie
                        </label>
                        <select
                          id="adm-rep-cat"
                          value={newReportCategory}
                          onChange={(e) => setNewReportCategory(e.target.value)}
                          className="mt-1 w-full h-10 px-3 rounded-lg border border-slate-700 bg-[#090d16] text-white text-sm focus:outline-none focus:ring-2 focus:ring-blue-500"
                        >
                          {REPORT_CATEGORY_OPTIONS.map((c) => (
                            <option key={c} value={c}>
                              {c}
                            </option>
                          ))}
                        </select>
                      </div>
                    </div>
                    <div>
                      <label htmlFor="adm-rep-comment" className="block text-xs font-semibold text-slate-300">
                        Descriere / Recenzie (10–500 caractere)
                      </label>
                      <textarea
                        id="adm-rep-comment"
                        rows={3}
                        required
                        minLength={10}
                        maxLength={500}
                        placeholder="Ex: Apel telefonic nesolicitat cu ofertă comercială insistentă."
                        value={newReportComment}
                        onChange={(e) => setNewReportComment(e.target.value)}
                        className="mt-1 w-full rounded-lg border border-slate-700 bg-[#090d16] p-3 text-white text-xs leading-relaxed focus:outline-none focus:ring-2 focus:ring-blue-500"
                      />
                    </div>
                    <button
                      type="submit"
                      disabled={savingReport}
                      className="w-full h-10 rounded-lg bg-blue-600 hover:bg-blue-500 text-white text-sm font-semibold cursor-pointer disabled:opacity-60"
                    >
                      {savingReport ? 'Se publică...' : 'Publică numărul și recenzia'}
                    </button>
                  </form>

                  {/* Bulk Automated Numbers + Reviews Form */}
                  <form
                    onSubmit={handleAddBulkReports}
                    className="lg:col-span-7 bg-[#111827] border border-slate-800 rounded-xl p-6 space-y-4"
                  >
                    <div>
                      <h2 className="text-base font-bold text-white">
                        Adăugare automată în masă (numere + recenzii)
                      </h2>
                      <p className="mt-1 text-xs text-slate-400 leading-relaxed">
                        Introdu până la 100 de linii pe lot în format:{' '}
                        <code className="font-mono text-slate-200">numar | verdict | categorie | comentariu</code>{' '}
                        (verdict: <code className="font-mono text-slate-200">sigur</code>,{' '}
                        <code className="font-mono text-slate-200">neutru</code>,{' '}
                        <code className="font-mono text-slate-200">spam</code>,{' '}
                        <code className="font-mono text-slate-200">teapa</code>).
                      </p>
                    </div>
                    <div>
                      <label htmlFor="bulk-reports-textarea" className="block text-xs font-semibold text-slate-300">
                        Linii de importat
                      </label>
                      <textarea
                        id="bulk-reports-textarea"
                        rows={7}
                        required
                        placeholder={
                          '0722123456 | spam | Telemarketing | Apel insistent cu oferte de abonament.\n0374000111 | teapa | Țeapă / Phishing | Apel suspect care pretinde a fi de la bancă.'
                        }
                        value={bulkReportsText}
                        onChange={(e) => setBulkReportsText(e.target.value)}
                        className="mt-1.5 w-full rounded-lg border border-slate-700 bg-[#090d16] p-3 text-white placeholder:text-slate-500 font-mono text-xs leading-relaxed focus:outline-none focus:ring-2 focus:ring-blue-500"
                      />
                    </div>
                    <button
                      type="submit"
                      disabled={savingBulkReports}
                      className="w-full h-10 rounded-lg bg-emerald-600 hover:bg-emerald-500 text-white text-sm font-semibold inline-flex items-center justify-center gap-2 cursor-pointer disabled:opacity-60"
                    >
                      <Upload className="w-4 h-4" />
                      {savingBulkReports ? 'Se procesează lotul...' : 'Adaugă automat toate liniile'}
                    </button>
                    {bulkReportErrors.length > 0 && (
                      <div className="rounded-lg border border-amber-800/70 bg-amber-950/40 p-3 text-xs text-amber-200 space-y-1">
                        <p className="font-semibold text-amber-300">Linii respinse:</p>
                        {bulkReportErrors.map((errLine, idx) => (
                          <p key={idx} className="font-mono">
                            • {errLine}
                          </p>
                        ))}
                      </div>
                    )}
                  </form>
                </div>

                {/* Bulk Numbers-Only Import */}
                <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
                  <form
                    onSubmit={handleBulkImportPhones}
                    className="lg:col-span-7 bg-[#111827] border border-slate-800 rounded-xl p-6 space-y-4"
                  >
                    <div>
                      <h2 className="text-base font-bold text-white">Import rapid doar numere (fără recenzii)</h2>
                      <p className="mt-1 text-xs text-slate-400 leading-relaxed">
                        Lipește până la 500 de numere din România (câte unul pe linie sau separate prin virgulă). Sunt normalizate automat ANCOM și afișate în secțiunea <em>„Numere în așteptarea primei evaluări”</em>.
                      </p>
                    </div>
                    <div>
                      <label htmlFor="import-phones-textarea" className="block text-xs font-semibold text-slate-300">
                        Listă numere de telefon
                      </label>
                      <textarea
                        id="import-phones-textarea"
                        rows={7}
                        required
                        placeholder={'0778223697\n+40 738 103 066\n0374 496 100'}
                        value={importText}
                        onChange={(e) => setImportText(e.target.value)}
                        className="mt-1.5 w-full rounded-lg border border-slate-700 bg-[#090d16] p-3 text-white placeholder:text-slate-500 font-mono text-xs leading-relaxed focus:outline-none focus:ring-2 focus:ring-blue-500"
                      />
                    </div>
                    <button
                      type="submit"
                      disabled={importingPhones}
                      className="w-full h-10 rounded-lg bg-slate-800 hover:bg-slate-700 border border-slate-700 text-white text-sm font-semibold inline-flex items-center justify-center gap-2 cursor-pointer disabled:opacity-60"
                    >
                      <Upload className="w-4 h-4" />
                      {importingPhones ? 'Se importă...' : 'Importă doar numerele (fără recenzii)'}
                    </button>
                  </form>

                  <div className="lg:col-span-5 space-y-4">
                    <div className="bg-[#111827] border border-slate-800 rounded-xl p-5 space-y-2.5 text-xs text-slate-300 leading-relaxed">
                      <h3 className="text-sm font-bold text-white">Reguli SEO & GDPR aplicate automat</h3>
                      <p>
                        • Toate comentariile trec prin filtrul anti-PII (blochează CNP, IBAN, emailuri, URL-uri și limbaj vulgar) și actualizează automat scorul de risc și cache-ul.
                      </p>
                      <p>
                        • Numerele fără recenzii rămân <code className="font-mono text-slate-200">noindex, follow</code> și intră în <code className="font-mono text-slate-200">/sitemap.xml</code> imediat după prima raportare aprobată.
                      </p>
                    </div>

                    {importSummary && (
                      <div className="bg-[#111827] border border-emerald-800/70 rounded-xl p-5 space-y-2 text-xs">
                        <h3 className="text-sm font-bold text-emerald-300">Rezultat ultimul import numere</h3>
                        <div className="grid grid-cols-3 gap-2 pt-1">
                          <div className="rounded-lg bg-[#090d16] p-3 border border-slate-800">
                            <p className="text-slate-400">Adăugate</p>
                            <p className="mt-0.5 font-mono text-lg font-bold text-emerald-400">
                              {importSummary.inserted}
                            </p>
                          </div>
                          <div className="rounded-lg bg-[#090d16] p-3 border border-slate-800">
                            <p className="text-slate-400">Existente</p>
                            <p className="mt-0.5 font-mono text-lg font-bold text-slate-200">
                              {importSummary.existing}
                            </p>
                          </div>
                          <div className="rounded-lg bg-[#090d16] p-3 border border-slate-800">
                            <p className="text-slate-400">Invalide</p>
                            <p className="mt-0.5 font-mono text-lg font-bold text-amber-400">
                              {importSummary.invalidCount}
                            </p>
                          </div>
                        </div>
                        {importSummary.invalidSamples.length > 0 && (
                          <p className="pt-2 text-amber-300 font-mono break-all">
                            Respinse: {importSummary.invalidSamples.join(', ')}
                          </p>
                        )}
                      </div>
                    )}
                  </div>
                </div>
              </div>
            )}

            {/* Tab: Custom Pages CMS */}
            {activeTab === 'pages' && (
              <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
                <form
                  onSubmit={handleSavePage}
                  className="lg:col-span-6 bg-[#111827] border border-slate-800 rounded-xl p-6 space-y-4"
                >
                  <div className="flex items-center justify-between gap-2">
                    <h2 className="text-base font-bold text-white">
                      {editingPageId ? 'Editează pagina' : 'Adaugă pagină nouă'}
                    </h2>
                    {editingPageId && (
                      <button
                        type="button"
                        onClick={resetPageForm}
                        className="text-xs text-slate-400 hover:text-white underline cursor-pointer"
                      >
                        Anulează editarea
                      </button>
                    )}
                  </div>
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                    <div>
                      <label htmlFor="pg-title" className="block text-xs font-semibold text-slate-300">
                        Titlu pagină
                      </label>
                      <input
                        id="pg-title"
                        type="text"
                        required
                        placeholder="Ex: Ghid anti-țeapă 2026"
                        value={pageTitle}
                        onChange={(e) => setPageTitle(e.target.value)}
                        className="mt-1 w-full h-10 px-3 rounded-lg border border-slate-700 bg-[#090d16] text-white text-sm focus:outline-none focus:ring-2 focus:ring-blue-500"
                      />
                    </div>
                    <div>
                      <label htmlFor="pg-slug" className="block text-xs font-semibold text-slate-300">
                        Slug URL (opțional)
                      </label>
                      <input
                        id="pg-slug"
                        type="text"
                        placeholder="ex: ghid-anti-teapa"
                        value={pageSlug}
                        onChange={(e) => setPageSlug(e.target.value)}
                        className="mt-1 w-full h-10 px-3 rounded-lg border border-slate-700 bg-[#090d16] text-white font-mono text-xs focus:outline-none focus:ring-2 focus:ring-blue-500"
                      />
                    </div>
                  </div>
                  <div>
                    <label htmlFor="pg-desc" className="block text-xs font-semibold text-slate-300">
                      Meta descriere SEO (opțional)
                    </label>
                    <input
                      id="pg-desc"
                      type="text"
                      maxLength={320}
                      placeholder="Rezumat scurt pentru Google..."
                      value={pageMetaDesc}
                      onChange={(e) => setPageMetaDesc(e.target.value)}
                      className="mt-1 w-full h-10 px-3 rounded-lg border border-slate-700 bg-[#090d16] text-white text-xs focus:outline-none focus:ring-2 focus:ring-blue-500"
                    />
                  </div>
                  <div>
                    <label htmlFor="pg-content" className="block text-xs font-semibold text-slate-300">
                      Conținut (suportă Markdown: ## Titlu, **bold**, - listă, [link](https://...))
                    </label>
                    <textarea
                      id="pg-content"
                      rows={9}
                      required
                      placeholder={'## Cum recunoști apelurile false\n\nScrie aici conținutul paginii...'}
                      value={pageContent}
                      onChange={(e) => setPageContent(e.target.value)}
                      className="mt-1.5 w-full rounded-lg border border-slate-700 bg-[#090d16] p-3 text-white font-mono text-xs leading-relaxed focus:outline-none focus:ring-2 focus:ring-blue-500"
                    />
                  </div>
                  <div className="flex flex-wrap gap-4 text-xs text-slate-300">
                    <label className="flex items-center gap-2 cursor-pointer">
                      <input
                        type="checkbox"
                        checked={pagePublished}
                        onChange={(e) => setPagePublished(e.target.checked)}
                        className="accent-blue-500"
                      />
                      Publicată (vizibilă pe site & sitemap)
                    </label>
                    <label className="flex items-center gap-2 cursor-pointer">
                      <input
                        type="checkbox"
                        checked={pageShowInNav}
                        onChange={(e) => setPageShowInNav(e.target.checked)}
                        className="accent-blue-500"
                      />
                      Link în meniul de sus
                    </label>
                    <label className="flex items-center gap-2 cursor-pointer">
                      <input
                        type="checkbox"
                        checked={pageShowInFooter}
                        onChange={(e) => setPageShowInFooter(e.target.checked)}
                        className="accent-blue-500"
                      />
                      Link în footer
                    </label>
                  </div>
                  <button
                    type="submit"
                    disabled={savingPage}
                    className="w-full h-10 rounded-lg bg-blue-600 hover:bg-blue-500 text-white text-sm font-semibold cursor-pointer disabled:opacity-60"
                  >
                    {savingPage ? 'Se salvează...' : editingPageId ? 'Salvează modificările' : 'Creează pagina'}
                  </button>
                </form>

                <div className="lg:col-span-6 bg-[#111827] border border-slate-800 rounded-xl divide-y divide-slate-800/80">
                  <div className="px-5 py-4">
                    <h3 className="text-sm font-bold text-white">Pagini create ({pages.length})</h3>
                  </div>
                  {pages.length === 0 ? (
                    <p className="p-8 text-sm text-slate-400 text-center">
                      Încă nu ai creat pagini personalizate. Adaugă prima pagină din formularul alăturat.
                    </p>
                  ) : (
                    pages.map((pg) => (
                      <div key={pg.id} className="p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                        <div className="min-w-0">
                          <div className="flex flex-wrap items-center gap-2">
                            <p className="text-sm font-bold text-white truncate">{pg.title}</p>
                            <span
                              className={`px-2 py-0.5 rounded text-[10px] font-semibold ${
                                pg.isPublished
                                  ? 'bg-emerald-950/70 text-emerald-300 border border-emerald-800/70'
                                  : 'bg-slate-800 text-slate-400'
                              }`}
                            >
                              {pg.isPublished ? 'Publicată' : 'Ciornă'}
                            </span>
                            {pg.showInNav && (
                              <span className="px-1.5 py-0.5 rounded text-[10px] bg-blue-950/70 text-blue-300 border border-blue-800/60">
                                Meniu
                              </span>
                            )}
                            {pg.showInFooter && (
                              <span className="px-1.5 py-0.5 rounded text-[10px] bg-slate-800 text-slate-300">
                                Footer
                              </span>
                            )}
                          </div>
                          <a
                            href={`/pagina/${pg.slug}`}
                            target="_blank"
                            rel="noreferrer"
                            className="mt-1 inline-flex items-center gap-1 font-mono text-xs text-blue-400 hover:underline"
                          >
                            /pagina/{pg.slug}
                            <ExternalLink className="w-3 h-3" />
                          </a>
                        </div>
                        <div className="flex items-center gap-1.5 shrink-0">
                          <button
                            type="button"
                            onClick={() => handleStartEditPage(pg)}
                            className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg border border-slate-700 bg-slate-900 text-xs font-semibold text-slate-200 hover:bg-slate-800 cursor-pointer"
                          >
                            <Pencil className="w-3 h-3" />
                            Editează
                          </button>
                          <button
                            type="button"
                            onClick={() => void handleTogglePagePublish(pg)}
                            className="px-2.5 py-1.5 rounded-lg border border-slate-700 bg-slate-900 text-xs font-semibold text-slate-200 hover:bg-slate-800 cursor-pointer"
                          >
                            {pg.isPublished ? 'Ascunde' : 'Publică'}
                          </button>
                          <button
                            type="button"
                            onClick={() => void handleDeletePage(pg.id)}
                            className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg border border-red-800/80 bg-red-950/60 text-xs font-semibold text-red-300 hover:bg-red-900/60 cursor-pointer"
                          >
                            <Trash2 className="w-3 h-3" />
                          </button>
                        </div>
                      </div>
                    ))
                  )}
                </div>
              </div>
            )}

            {/* Tab: Ads Manager (including moving/floating ads) */}
            {activeTab === 'ads' && (
              <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
                <form
                  onSubmit={handleSaveAd}
                  className="lg:col-span-6 bg-[#111827] border border-slate-800 rounded-xl p-6 space-y-4"
                >
                  <div className="flex items-center justify-between gap-2">
                    <h2 className="text-base font-bold text-white flex items-center gap-2">
                      <Megaphone className="w-4 h-4 text-blue-400" />
                      {editingAdId ? 'Editează reclama' : 'Adaugă reclamă nouă'}
                    </h2>
                    {editingAdId && (
                      <button
                        type="button"
                        onClick={resetAdForm}
                        className="text-xs text-slate-400 hover:text-white underline cursor-pointer"
                      >
                        Anulează
                      </button>
                    )}
                  </div>
                  <p className="text-xs text-slate-400">
                    Poți crea reclame în <strong>sidebar-ul din dreapta</strong> (vizibil permanent pe pagini), bannere clasice sau <strong>reclame plimbătoare pe ecran</strong>.
                  </p>
                  <div>
                    <label htmlFor="ad-title" className="block text-xs font-semibold text-slate-300">
                      Titlu reclamă
                    </label>
                    <input
                      id="ad-title"
                      type="text"
                      required
                      maxLength={120}
                      placeholder="Ex: Ofertă specială / Sponsor"
                      value={adTitle}
                      onChange={(e) => setAdTitle(e.target.value)}
                      className="mt-1 w-full h-10 px-3 rounded-lg border border-slate-700 bg-[#090d16] text-white text-sm focus:outline-none focus:ring-2 focus:ring-blue-500"
                    />
                  </div>
                  <div>
                    <label htmlFor="ad-body" className="block text-xs font-semibold text-slate-300">
                      Text descriptiv (opțional)
                    </label>
                    <textarea
                      id="ad-body"
                      rows={2}
                      maxLength={280}
                      placeholder="Mesaj scurt promoțional..."
                      value={adBody}
                      onChange={(e) => setAdBody(e.target.value)}
                      className="mt-1 w-full rounded-lg border border-slate-700 bg-[#090d16] p-2.5 text-white text-xs focus:outline-none focus:ring-2 focus:ring-blue-500"
                    />
                  </div>
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                    <div>
                      <label htmlFor="ad-url" className="block text-xs font-semibold text-slate-300">
                        Link destinație (https://... sau /...)
                      </label>
                      <input
                        id="ad-url"
                        type="text"
                        required
                        placeholder="https://exemplu.ro"
                        value={adTargetUrl}
                        onChange={(e) => setAdTargetUrl(e.target.value)}
                        className="mt-1 w-full h-10 px-3 rounded-lg border border-slate-700 bg-[#090d16] text-white font-mono text-xs focus:outline-none focus:ring-2 focus:ring-blue-500"
                      />
                    </div>
                    <div>
                      <label htmlFor="ad-cta" className="block text-xs font-semibold text-slate-300">
                        Text buton CTA
                      </label>
                      <input
                        id="ad-cta"
                        type="text"
                        maxLength={60}
                        value={adCta}
                        onChange={(e) => setAdCta(e.target.value)}
                        className="mt-1 w-full h-10 px-3 rounded-lg border border-slate-700 bg-[#090d16] text-white text-sm focus:outline-none focus:ring-2 focus:ring-blue-500"
                      />
                    </div>
                  </div>
                  <div>
                    <label htmlFor="ad-img" className="block text-xs font-semibold text-slate-300">
                      URL Imagine / Banner (opțional, https://...)
                    </label>
                    <input
                      id="ad-img"
                      type="text"
                      placeholder="https://.../banner.png"
                      value={adImageUrl}
                      onChange={(e) => setAdImageUrl(e.target.value)}
                      className="mt-1 w-full h-10 px-3 rounded-lg border border-slate-700 bg-[#090d16] text-white font-mono text-xs focus:outline-none focus:ring-2 focus:ring-blue-500"
                    />
                  </div>
                  <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                    <div>
                      <label htmlFor="ad-placement" className="block text-xs font-semibold text-slate-300">
                        Poziție / Stil
                      </label>
                      <select
                        id="ad-placement"
                        value={adPlacement}
                        onChange={(e) => setAdPlacement(e.target.value)}
                        className="mt-1 w-full h-10 px-2.5 rounded-lg border border-slate-700 bg-[#090d16] text-white text-xs focus:outline-none focus:ring-2 focus:ring-blue-500"
                      >
                        <option value="sidebar_right">Sidebar dreapta (permanent)</option>
                        <option value="floating_mover">Plimbătoare pe ecran</option>
                        <option value="top_banner">Banner sus</option>
                        <option value="inline_banner">Banner în pagină</option>
                        <option value="sticky_corner">Colț dreapta-jos</option>
                        <option value="sticky_bottom">Bară fixă jos</option>
                      </select>
                    </div>
                    <div>
                      <label htmlFor="ad-speed" className="block text-xs font-semibold text-slate-300">
                        Viteză mișcare
                      </label>
                      <select
                        id="ad-speed"
                        value={adSpeed}
                        onChange={(e) => setAdSpeed(e.target.value)}
                        className="mt-1 w-full h-10 px-2.5 rounded-lg border border-slate-700 bg-[#090d16] text-white text-xs focus:outline-none focus:ring-2 focus:ring-blue-500"
                      >
                        <option value="slow">Lent</option>
                        <option value="normal">Normal</option>
                        <option value="fast">Rapid</option>
                      </select>
                    </div>
                    <div>
                      <label htmlFor="ad-color" className="block text-xs font-semibold text-slate-300">
                        Culoare temă
                      </label>
                      <select
                        id="ad-color"
                        value={adColor}
                        onChange={(e) => setAdColor(e.target.value)}
                        className="mt-1 w-full h-10 px-2.5 rounded-lg border border-slate-700 bg-[#090d16] text-white text-xs focus:outline-none focus:ring-2 focus:ring-blue-500"
                      >
                        <option value="blue">Albastru</option>
                        <option value="emerald">Verde</option>
                        <option value="amber">Galben / Auriu</option>
                        <option value="rose">Roșu / Roz</option>
                        <option value="purple">Mov</option>
                      </select>
                    </div>
                  </div>
                  <div className="flex flex-wrap gap-4 text-xs text-slate-300">
                    <label className="flex items-center gap-2 cursor-pointer">
                      <input
                        type="checkbox"
                        checked={adActive}
                        onChange={(e) => setAdActive(e.target.checked)}
                        className="accent-blue-500"
                      />
                      Activă acum pe site
                    </label>
                    <label className="flex items-center gap-2 cursor-pointer">
                      <input
                        type="checkbox"
                        checked={adDismissible}
                        onChange={(e) => setAdDismissible(e.target.checked)}
                        className="accent-blue-500"
                      />
                      Permite închiderea (buton ×)
                    </label>
                  </div>
                  <button
                    type="submit"
                    disabled={savingAd}
                    className="w-full h-10 rounded-lg bg-blue-600 hover:bg-blue-500 text-white text-sm font-semibold cursor-pointer disabled:opacity-60"
                  >
                    {savingAd ? 'Se salvează...' : editingAdId ? 'Salvează reclama' : 'Adaugă reclama'}
                  </button>
                </form>

                <div className="lg:col-span-6 bg-[#111827] border border-slate-800 rounded-xl divide-y divide-slate-800/80">
                  <div className="px-5 py-4">
                    <h3 className="text-sm font-bold text-white">Reclame configurate ({ads.length})</h3>
                  </div>
                  {ads.length === 0 ? (
                    <p className="p-8 text-sm text-slate-400 text-center">
                      Nu există reclame încă. Creează prima reclamă (ex: „Plimbătoare pe ecran”) din formularul alăturat.
                    </p>
                  ) : (
                    ads.map((ad) => (
                      <div key={ad.id} className="p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                        <div className="min-w-0">
                          <div className="flex flex-wrap items-center gap-2">
                            <p className="text-sm font-bold text-white truncate">{ad.title}</p>
                            <span
                              className={`px-2 py-0.5 rounded text-[10px] font-semibold ${
                                ad.isActive
                                  ? 'bg-emerald-950/70 text-emerald-300 border border-emerald-800/70'
                                  : 'bg-slate-800 text-slate-400'
                              }`}
                            >
                              {ad.isActive ? 'Activă' : 'Oprită'}
                            </span>
                            <span className="px-2 py-0.5 rounded text-[10px] bg-blue-950/70 text-blue-300 border border-blue-800/60">
                              {AD_PLACEMENT_LABELS[ad.placement] || ad.placement}
                            </span>
                          </div>
                          <p className="mt-1 text-xs text-slate-400 truncate">
                            {ad.targetUrl} · <strong className="text-slate-200">{ad.clicksCount}</strong> click-uri
                            {ad.placement === 'floating_mover' ? ` · viteză: ${ad.speed}` : ''}
                          </p>
                        </div>
                        <div className="flex items-center gap-1.5 shrink-0">
                          <button
                            type="button"
                            onClick={() => handleStartEditAd(ad)}
                            className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg border border-slate-700 bg-slate-900 text-xs font-semibold text-slate-200 hover:bg-slate-800 cursor-pointer"
                          >
                            <Pencil className="w-3 h-3" />
                            Editează
                          </button>
                          <button
                            type="button"
                            onClick={() => void handleToggleAdActive(ad)}
                            className="px-2.5 py-1.5 rounded-lg border border-slate-700 bg-slate-900 text-xs font-semibold text-slate-200 hover:bg-slate-800 cursor-pointer"
                          >
                            {ad.isActive ? 'Oprește' : 'Pornește'}
                          </button>
                          <button
                            type="button"
                            onClick={() => void handleDeleteAd(ad.id)}
                            className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg border border-red-800/80 bg-red-950/60 text-xs font-semibold text-red-300 hover:bg-red-900/60 cursor-pointer"
                          >
                            <Trash2 className="w-3 h-3" />
                          </button>
                        </div>
                      </div>
                    ))
                  )}
                </div>
              </div>
            )}

            {/* Tab: Community Moderation (Chat Live + Forum Q&A) */}
            {activeTab === 'community' && (
              <div className="space-y-6">
                <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
                  <div className="bg-[#111827] border border-slate-800 rounded-xl p-4">
                    <p className="text-xs text-slate-400">Mesaje Chat Live</p>
                    <p className="mt-1 font-mono text-2xl font-bold text-white tabular-nums">
                      {community?.summary.chatMessages ?? 0}
                    </p>
                  </div>
                  <div className="bg-[#111827] border border-slate-800 rounded-xl p-4">
                    <p className="text-xs text-slate-400">Întrebări Forum</p>
                    <p className="mt-1 font-mono text-2xl font-bold text-cyan-400 tabular-nums">
                      {community?.summary.forumTopics ?? 0}
                    </p>
                  </div>
                  <div className="bg-[#111827] border border-slate-800 rounded-xl p-4">
                    <p className="text-xs text-slate-400">Răspunsuri Forum</p>
                    <p className="mt-1 font-mono text-2xl font-bold text-emerald-400 tabular-nums">
                      {community?.summary.forumReplies ?? 0}
                    </p>
                  </div>
                </div>

                {/* Live Chat moderation */}
                <div className="bg-[#111827] border border-slate-800 rounded-xl p-5 space-y-4">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <h2 className="text-base font-bold text-white flex items-center gap-2">
                      <MessageSquare className="w-4 h-4 text-emerald-400" />
                      Moderare Chat Live
                    </h2>
                    <a
                      href="/chat"
                      target="_blank"
                      rel="noreferrer"
                      className="inline-flex items-center gap-1 text-xs text-blue-400 hover:underline"
                    >
                      Deschide /chat <ExternalLink className="w-3 h-3" />
                    </a>
                  </div>

                  <form onSubmit={handleSendAdminChat} className="flex flex-col sm:flex-row gap-2">
                    <select
                      value={adminChatRoom}
                      onChange={(e) => setAdminChatRoom(e.target.value as 'general' | 'alerte-live' | 'ajutor')}
                      className="h-9 px-2.5 rounded-lg border border-slate-700 bg-[#090d16] text-white text-xs"
                    >
                      <option value="general">General</option>
                      <option value="alerte-live">Alerte Live</option>
                      <option value="ajutor">Ajutor</option>
                    </select>
                    <input
                      type="text"
                      required
                      maxLength={500}
                      placeholder="Trimite un anunț oficial ca Echipa CineMaSunat..."
                      value={adminChatMsg}
                      onChange={(e) => setAdminChatMsg(e.target.value)}
                      className="flex-1 h-9 px-3 rounded-lg border border-slate-700 bg-[#090d16] text-white text-xs"
                    />
                    <button
                      type="submit"
                      className="h-9 px-4 rounded-lg bg-blue-600 hover:bg-blue-500 text-white text-xs font-semibold cursor-pointer"
                    >
                      Trimite oficial
                    </button>
                  </form>

                  <div className="divide-y divide-slate-800/80 max-h-96 overflow-y-auto">
                    {(community?.chatMessages ?? []).length === 0 ? (
                      <p className="py-6 text-center text-xs text-slate-400">Niciun mesaj în chat.</p>
                    ) : (
                      (community?.chatMessages ?? []).map((msg) => (
                        <div key={msg.id} className="py-3 flex items-start justify-between gap-3">
                          <div className="min-w-0">
                            <div className="flex flex-wrap items-center gap-2 text-xs">
                              <span className="px-1.5 py-0.5 rounded bg-slate-800 text-slate-300 font-mono">
                                #{msg.room}
                              </span>
                              <strong className={msg.isAdmin ? 'text-cyan-300' : 'text-white'}>
                                {msg.authorName}
                              </strong>
                              {msg.isAdmin && (
                                <span className="px-1.5 py-0.5 rounded bg-cyan-950 text-cyan-300 border border-cyan-800 text-[10px] font-bold">
                                  ADMIN
                                </span>
                              )}
                              <span className="text-slate-500">{formatShortTime(msg.createdAt)}</span>
                            </div>
                            <p className="mt-1 text-xs text-slate-300 break-words">{msg.message}</p>
                          </div>
                          <button
                            type="button"
                            onClick={() => void handleDeleteChatMessage(msg.id)}
                            className="shrink-0 p-1.5 rounded-lg border border-red-900/70 bg-red-950/40 text-red-300 hover:bg-red-900/60 cursor-pointer"
                            title="Șterge mesajul"
                          >
                            <Trash2 className="w-3.5 h-3.5" />
                          </button>
                        </div>
                      ))
                    )}
                  </div>
                </div>

                {/* Forum topics moderation */}
                <div className="bg-[#111827] border border-slate-800 rounded-xl p-5 space-y-4">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <h2 className="text-base font-bold text-white">Moderare Forum (Întrebări & Răspunsuri)</h2>
                    <a
                      href="/forum"
                      target="_blank"
                      rel="noreferrer"
                      className="inline-flex items-center gap-1 text-xs text-blue-400 hover:underline"
                    >
                      Deschide /forum <ExternalLink className="w-3 h-3" />
                    </a>
                  </div>

                  <div className="divide-y divide-slate-800/80">
                    {(community?.forumTopics ?? []).length === 0 ? (
                      <p className="py-6 text-center text-xs text-slate-400">Nicio întrebare în forum.</p>
                    ) : (
                      (community?.forumTopics ?? []).map((t) => (
                        <div key={t.id} className="py-3 space-y-2">
                          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
                            <div className="min-w-0">
                              <div className="flex flex-wrap items-center gap-1.5 text-[11px]">
                                <span className="px-1.5 py-0.5 rounded bg-slate-800 text-slate-300">{t.category}</span>
                                {t.isPinned && (
                                  <span className="px-1.5 py-0.5 rounded bg-amber-950 text-amber-300 border border-amber-800">
                                    Fixat
                                  </span>
                                )}
                                {t.isSolved && (
                                  <span className="px-1.5 py-0.5 rounded bg-emerald-950 text-emerald-300 border border-emerald-800">
                                    Rezolvat
                                  </span>
                                )}
                                {t.status === 'hidden' && (
                                  <span className="px-1.5 py-0.5 rounded bg-red-950 text-red-300 border border-red-800">
                                    Ascuns
                                  </span>
                                )}
                              </div>
                              <a
                                href={`/forum/${t.id}-${t.slug}`}
                                target="_blank"
                                rel="noreferrer"
                                className="mt-1 block text-sm font-semibold text-white hover:text-cyan-300"
                              >
                                {t.title}
                              </a>
                              <p className="text-[11px] text-slate-400">
                                de {t.authorName} · {t.repliesCount} răspunsuri · {t.viewsCount} vizualizări
                              </p>
                            </div>
                            <div className="flex flex-wrap items-center gap-1.5 shrink-0">
                              <button
                                type="button"
                                onClick={() => void handleToggleForumFlag(t.id, { isPinned: !t.isPinned })}
                                className="inline-flex items-center gap-1 px-2 py-1 rounded border border-slate-700 bg-slate-900 text-[11px] text-slate-200 hover:bg-slate-800 cursor-pointer"
                              >
                                <Pin className="w-3 h-3" /> {t.isPinned ? 'Unpin' : 'Fixează'}
                              </button>
                              <button
                                type="button"
                                onClick={() => void handleToggleForumFlag(t.id, { isSolved: !t.isSolved })}
                                className="inline-flex items-center gap-1 px-2 py-1 rounded border border-slate-700 bg-slate-900 text-[11px] text-emerald-300 hover:bg-slate-800 cursor-pointer"
                              >
                                <CheckCircle2 className="w-3 h-3" /> {t.isSolved ? 'Deschide' : 'Rezolvat'}
                              </button>
                              <button
                                type="button"
                                onClick={() => {
                                  setReplyingTopicId(replyingTopicId === t.id ? null : t.id);
                                  setAdminReplyText('');
                                }}
                                className="px-2 py-1 rounded border border-blue-800 bg-blue-950/60 text-[11px] text-blue-300 hover:bg-blue-900/60 cursor-pointer"
                              >
                                Răspunde
                              </button>
                              <button
                                type="button"
                                onClick={() => void handleDeleteForumTopic(t.id)}
                                className="p-1 rounded border border-red-900/70 bg-red-950/40 text-red-300 hover:bg-red-900/60 cursor-pointer"
                                title="Șterge discuția"
                              >
                                <Trash2 className="w-3.5 h-3.5" />
                              </button>
                            </div>
                          </div>
                          {replyingTopicId === t.id && (
                            <div className="flex gap-2 pt-1">
                              <input
                                type="text"
                                placeholder="Răspuns oficial ca Echipa CineMaSunat..."
                                value={adminReplyText}
                                onChange={(e) => setAdminReplyText(e.target.value)}
                                className="flex-1 h-9 px-3 rounded-lg border border-slate-700 bg-[#090d16] text-white text-xs"
                              />
                              <button
                                type="button"
                                onClick={() => void handleSendAdminForumReply(t.id)}
                                className="h-9 px-3 rounded-lg bg-emerald-600 hover:bg-emerald-500 text-white text-xs font-semibold cursor-pointer"
                              >
                                Publică
                              </button>
                            </div>
                          )}
                        </div>
                      ))
                    )}
                  </div>
                </div>

                {/* Recent forum replies moderation */}
                <div className="bg-[#111827] border border-slate-800 rounded-xl p-5 space-y-3">
                  <h3 className="text-sm font-bold text-white">Ultimele răspunsuri pe forum</h3>
                  <div className="divide-y divide-slate-800/80 max-h-80 overflow-y-auto">
                    {(community?.forumReplies ?? []).map((r) => (
                      <div key={r.id} className="py-2.5 flex items-start justify-between gap-3">
                        <div className="min-w-0">
                          <p className="text-[11px] text-slate-400 truncate">
                            <strong className={r.isAdmin ? 'text-cyan-300' : 'text-white'}>{r.authorName}</strong> · în{' '}
                            <span className="text-slate-300">{r.topicTitle}</span> · {formatShortTime(r.createdAt)}
                          </p>
                          <p className="mt-1 text-xs text-slate-300 line-clamp-2">{r.body}</p>
                        </div>
                        <button
                          type="button"
                          onClick={() => void handleDeleteForumReply(r.id)}
                          className="shrink-0 p-1.5 rounded-lg border border-red-900/70 bg-red-950/40 text-red-300 hover:bg-red-900/60 cursor-pointer"
                          title="Șterge răspunsul"
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                        </button>
                      </div>
                    ))}
                  </div>
                </div>
              </div>
            )}

            {/* Tab: Account & Password Change */}
            {activeTab === 'account' && (
              <div className="max-w-xl bg-[#111827] border border-slate-800 rounded-xl p-6 space-y-5">
                <div>
                  <h2 className="text-base font-bold text-white flex items-center gap-2">
                    <KeyRound className="w-4 h-4 text-blue-400" />
                    Schimbă utilizatorul sau parola de administrator
                  </h2>
                  <p className="mt-1 text-xs text-slate-400 leading-relaxed">
                    Utilizator curent: <strong className="text-white">{data.identity.username || username}</strong>. Parola nouă este stocată criptografic (scrypt) în baza de date și se aplică imediat, fără restart.
                  </p>
                </div>

                <form onSubmit={handleChangeCredentials} className="space-y-4">
                  <div>
                    <label htmlFor="acc-current-pass" className="block text-xs font-semibold text-slate-300">
                      Parola curentă (obligatoriu)
                    </label>
                    <input
                      id="acc-current-pass"
                      type="password"
                      required
                      value={currentPassInput}
                      onChange={(e) => setCurrentPassInput(e.target.value)}
                      className="mt-1 w-full h-10 px-3 rounded-lg border border-slate-700 bg-[#090d16] text-white text-sm focus:outline-none focus:ring-2 focus:ring-blue-500"
                    />
                  </div>
                  <div>
                    <label htmlFor="acc-new-user" className="block text-xs font-semibold text-slate-300">
                      Utilizator nou (lasă gol dacă nu îl schimbi)
                    </label>
                    <input
                      id="acc-new-user"
                      type="text"
                      placeholder={data.identity.username || username}
                      value={newUserInput}
                      onChange={(e) => setNewUserInput(e.target.value)}
                      className="mt-1 w-full h-10 px-3 rounded-lg border border-slate-700 bg-[#090d16] text-white text-sm focus:outline-none focus:ring-2 focus:ring-blue-500"
                    />
                  </div>
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                    <div>
                      <label htmlFor="acc-new-pass" className="block text-xs font-semibold text-slate-300">
                        Parolă nouă (minim 8 caractere)
                      </label>
                      <input
                        id="acc-new-pass"
                        type="password"
                        minLength={8}
                        value={newPassInput}
                        onChange={(e) => setNewPassInput(e.target.value)}
                        className="mt-1 w-full h-10 px-3 rounded-lg border border-slate-700 bg-[#090d16] text-white text-sm focus:outline-none focus:ring-2 focus:ring-blue-500"
                      />
                    </div>
                    <div>
                      <label htmlFor="acc-confirm-pass" className="block text-xs font-semibold text-slate-300">
                        Confirmă parola nouă
                      </label>
                      <input
                        id="acc-confirm-pass"
                        type="password"
                        minLength={8}
                        value={confirmPassInput}
                        onChange={(e) => setConfirmPassInput(e.target.value)}
                        className="mt-1 w-full h-10 px-3 rounded-lg border border-slate-700 bg-[#090d16] text-white text-sm focus:outline-none focus:ring-2 focus:ring-blue-500"
                      />
                    </div>
                  </div>
                  <button
                    type="submit"
                    disabled={savingAccount}
                    className="w-full h-10 rounded-lg bg-blue-600 hover:bg-blue-500 text-white text-sm font-semibold cursor-pointer disabled:opacity-60"
                  >
                    {savingAccount ? 'Se actualizează...' : 'Salvează noile credențiale'}
                  </button>
                </form>
              </div>
            )}
          </div>
        )}
      </main>
    </div>
  );
}
