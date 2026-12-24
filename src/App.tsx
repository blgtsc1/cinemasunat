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
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);

  const [activeTab, setActiveTab] = useState<
    'analytics' | 'security' | 'reports' | 'flagged' | 'gdpr' | 'blocked' | 'import'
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

      const [anaRes, secRes] = await Promise.all([
        adminFetch('/api/admin/analytics'),
        adminFetch('/api/admin/security'),
      ]);
      if (anaRes.ok) {
        setAnalytics((await anaRes.json()) as AnalyticsData);
      }
      if (secRes.ok) {
        setSecurity((await secRes.json()) as SecurityData);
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
                Import numere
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

            {/* Tab: Bulk Import Phone Numbers (without reviews) */}
            {activeTab === 'import' && (
              <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
                <form
                  onSubmit={handleBulkImportPhones}
                  className="lg:col-span-7 bg-[#111827] border border-slate-800 rounded-xl p-6 space-y-4"
                >
                  <div>
                    <h2 className="text-base font-bold text-white">Import rapid numere (fără recenzii)</h2>
                    <p className="mt-1 text-xs text-slate-400 leading-relaxed">
                      Lipește până la 500 de numere din România (câte unul pe linie sau separate prin virgulă, în orice format: <code className="font-mono text-slate-200">07xx...</code>, <code className="font-mono text-slate-200">+40...</code>, <code className="font-mono text-slate-200">021...</code>). Numerele sunt normalizate automat ANCOM și înregistrate cu <code className="font-mono text-slate-200">0</code> raportări.
                    </p>
                  </div>
                  <div>
                    <label htmlFor="import-phones-textarea" className="block text-xs font-semibold text-slate-300">
                      Listă numere de telefon
                    </label>
                    <textarea
                      id="import-phones-textarea"
                      rows={10}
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
                    className="w-full h-10 rounded-lg bg-blue-600 hover:bg-blue-500 text-white text-sm font-semibold inline-flex items-center justify-center gap-2 cursor-pointer disabled:opacity-60"
                  >
                    <Upload className="w-4 h-4" />
                    {importingPhones ? 'Se importă...' : 'Importă numerele (fără recenzii)'}
                  </button>
                </form>

                <div className="lg:col-span-5 space-y-4">
                  <div className="bg-[#111827] border border-slate-800 rounded-xl p-5 space-y-2.5 text-xs text-slate-300 leading-relaxed">
                    <h3 className="text-sm font-bold text-white">Reguli SEO & GDPR aplicate automat</h3>
                    <p>
                      • Duplicatele sunt ignorate automat (<code className="font-mono text-slate-200">ON CONFLICT DO NOTHING</code>), fără a afecta numerele blocate GDPR sau raportările existente.
                    </p>
                    <p>
                      • Numerele importate fără recenzii apar în secțiunea <strong>„Numere în așteptarea primei evaluări”</strong> pentru a primi raportări reale de la vizitatori.
                    </p>
                    <p>
                      • Pentru protecție anti-thin-content Google, paginile lor păstrează <code className="font-mono text-slate-200">noindex, follow</code> și intră automat în <code className="font-mono text-slate-200">/sitemap.xml</code> abia după prima raportare aprobată.
                    </p>
                  </div>

                  {importSummary && (
                    <div className="bg-[#111827] border border-emerald-800/70 rounded-xl p-5 space-y-2 text-xs">
                      <h3 className="text-sm font-bold text-emerald-300">Rezultat ultimul import</h3>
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
            )}
          </div>
        )}
      </main>
    </div>
  );
}
