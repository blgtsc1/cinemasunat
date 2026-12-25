import { normalizeRomanianPhone } from './phone-ro.ts';

export interface SmsSignal {
  severity: 'critic' | 'ridicat' | 'mediu' | 'info';
  title: string;
  detail: string;
  points: number;
}

export interface AnalyzedUrl {
  raw: string;
  host: string;
  risk: 'critic' | 'ridicat' | 'mediu' | 'scazut';
  reasons: string[];
}

export interface SmsAnalysisResult {
  score: number;
  level: 'scazut' | 'mediu' | 'ridicat' | 'critic';
  verdictTitle: string;
  verdictSummary: string;
  signals: SmsSignal[];
  urls: AnalyzedUrl[];
  extractedPhones: string[];
  nextSteps: string[];
}

const URL_SHORTENERS = new Set([
  'bit.ly',
  'tinyurl.com',
  't.co',
  'rb.gy',
  'cutt.ly',
  'is.gd',
  'v.gd',
  'rebrand.ly',
  'shorturl.at',
  'ow.ly',
  'tiny.cc',
  'soo.gd',
  's.id',
  'clk.sh',
  'clck.ru',
  'u.to',
  'lnkd.in',
  'linktr.ee',
  't.ly',
]);

const SUSPICIOUS_TLDS = new Set([
  'xyz',
  'top',
  'click',
  'shop',
  'vip',
  'icu',
  'buzz',
  'club',
  'cfd',
  'sbs',
  'work',
  'cc',
  'tk',
  'ml',
  'ga',
  'cf',
  'gq',
  'pw',
  'monster',
  'rest',
  'quest',
  'bond',
  'live',
  'store',
  'online',
  'site',
  'website',
  'info',
]);

const OFFICIAL_BRAND_DOMAINS: Array<{ brand: string; tokens: string[]; legitDomains: string[] }> = [
  { brand: 'Poșta Română', tokens: ['posta-romana', 'postaromana', 'posta'], legitDomains: ['posta-romana.ro'] },
  { brand: 'FAN Courier', tokens: ['fancourier', 'fan-courier'], legitDomains: ['fancourier.ro'] },
  { brand: 'Sameday', tokens: ['sameday', 'easybox'], legitDomains: ['sameday.ro', 'sameday.bg', 'sameday.hu'] },
  { brand: 'Cargus', tokens: ['cargus'], legitDomains: ['cargus.ro'] },
  { brand: 'DPD', tokens: ['dpd'], legitDomains: ['dpd.com', 'dpd.ro'] },
  { brand: 'Banca Transilvania', tokens: ['bancatransilvania', 'btpay', 'bt-pay', 'bt24'], legitDomains: ['bancatransilvania.ro', 'btpay.ro'] },
  { brand: 'BCR / George', tokens: ['bcr', 'george'], legitDomains: ['bcr.ro'] },
  { brand: 'ING', tokens: ['ingbank', 'homebank'], legitDomains: ['ing.ro'] },
  { brand: 'Raiffeisen', tokens: ['raiffeisen'], legitDomains: ['raiffeisen.ro'] },
  { brand: 'CEC Bank', tokens: ['cecbank', 'cec-bank'], legitDomains: ['cec.ro'] },
  { brand: 'Revolut', tokens: ['revolut'], legitDomains: ['revolut.com'] },
  { brand: 'ANAF', tokens: ['anaf'], legitDomains: ['anaf.ro'] },
  { brand: 'Ghișeul.ro', tokens: ['ghiseul'], legitDomains: ['ghiseul.ro'] },
  { brand: 'TPARK', tokens: ['tpark'], legitDomains: ['tpark.io', 'tpark.ro'] },
  { brand: 'DNSC', tokens: ['dnsc', 'pnrisc'], legitDomains: ['dnsc.ro'] },
  { brand: 'OLX', tokens: ['olx'], legitDomains: ['olx.ro'] },
  { brand: 'eMAG', tokens: ['emag'], legitDomains: ['emag.ro'] },
  { brand: 'Orange', tokens: ['orange'], legitDomains: ['orange.ro'] },
  { brand: 'Vodafone', tokens: ['vodafone'], legitDomains: ['vodafone.ro'] },
  { brand: 'Digi', tokens: ['digi'], legitDomains: ['digi.ro', 'rcs-rds.ro'] },
  { brand: 'WhatsApp', tokens: ['whatsapp'], legitDomains: ['whatsapp.com', 'wa.me'] },
];

function stripDiacritics(input: string): string {
  return input
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase();
}

function hostMatchesLegit(host: string, legitDomains: string[]): boolean {
  const cleanHost = host.toLowerCase().replace(/^www\./, '');
  return legitDomains.some((d) => cleanHost === d || cleanHost.endsWith(`.${d}`));
}

function analyzeUrl(rawUrl: string): AnalyzedUrl {
  const cleaned = rawUrl.replace(/[.,;:!?)\]}'"]+$/, '');
  const withProto = /^https?:\/\//i.test(cleaned) ? cleaned : `https://${cleaned}`;
  let host = '';
  let fullPath = '';
  try {
    const parsed = new URL(withProto);
    host = parsed.hostname.toLowerCase();
    fullPath = `${parsed.hostname}${parsed.pathname}${parsed.search}`.toLowerCase();
  } catch {
    host = cleaned.replace(/^https?:\/\//i, '').split('/')[0].toLowerCase();
    fullPath = cleaned.toLowerCase();
  }

  const reasons: string[] = [];
  let riskScore = 0;

  // Raw IP URL
  if (/^\d{1,3}(\.\d{1,3}){3}$/.test(host)) {
    reasons.push('Link direct către o adresă IP (fără domeniu oficial — tehnică tipică de phishing).');
    riskScore += 50;
  }

  // Punycode homograph
  if (host.includes('xn--')) {
    reasons.push('Domeniu cu caractere ascunse (Punycode / posibil atac de imitare vizuală).');
    riskScore += 45;
  }

  // @ trick in URL
  if (cleaned.includes('@')) {
    reasons.push('URL-ul conține simbolul „@” folosit pentru a masca destinația reală.');
    riskScore += 45;
  }

  // URL shortener
  const bareHost = host.replace(/^www\./, '');
  if (URL_SHORTENERS.has(bareHost)) {
    reasons.push(`Link scurtat (${bareHost}) care ascunde site-ul real de destinație.`);
    riskScore += 30;
  }

  // Suspicious TLD
  const parts = bareHost.split('.');
  const tld = parts.length >= 2 ? parts[parts.length - 1] : '';
  if (SUSPICIOUS_TLDS.has(tld)) {
    reasons.push(`Extensie de domeniu (.${tld}) folosită extrem de des în campanii SMS de phishing.`);
    riskScore += 30;
  }

  // Brand impersonation check
  for (const entry of OFFICIAL_BRAND_DOMAINS) {
    const mentionsBrand = entry.tokens.some((tok) => fullPath.includes(tok));
    if (mentionsBrand && !hostMatchesLegit(bareHost, entry.legitDomains)) {
      reasons.push(
        `Imită brandul ${entry.brand}, dar NU aparține domeniului oficial (${entry.legitDomains.join(' / ')})!`,
      );
      riskScore += 55;
      break;
    }
  }

  // Many hyphens or subdomains
  if (parts.length >= 4 || (bareHost.match(/-/g) || []).length >= 3) {
    reasons.push('Structură neobișnuită de subdomenii sau multe cratime în adresă.');
    riskScore += 15;
  }

  if (reasons.length === 0) {
    const isKnownLegit = OFFICIAL_BRAND_DOMAINS.some((b) => hostMatchesLegit(bareHost, b.legitDomains));
    if (isKnownLegit) {
      reasons.push('Domeniul aparține unui brand oficial cunoscut (verifică totuși contextul mesajului).');
    } else {
      reasons.push('Link extern necunoscut — nu introduce date de card sau parole fără verificare.');
      riskScore += 10;
    }
  }

  let risk: AnalyzedUrl['risk'] = 'scazut';
  if (riskScore >= 55) risk = 'critic';
  else if (riskScore >= 30) risk = 'ridicat';
  else if (riskScore >= 15) risk = 'mediu';

  return { raw: cleaned, host: bareHost || cleaned, risk, reasons };
}

export function extractPhonesFromText(text: string): string[] {
  const found = new Set<string>();
  const matches = text.match(/(?:\+40|0040|0)\s*[23789](?:[\s\-().]*\d){6,8}/g) || [];
  for (const raw of matches) {
    const canonical = normalizeRomanianPhone(raw);
    if (canonical && canonical.length >= 7) {
      found.add(canonical);
      if (found.size >= 10) break;
    }
  }
  return Array.from(found);
}

export function analyzeSuspiciousMessage(rawText: string): SmsAnalysisResult {
  const trimmed = String(rawText || '').trim().slice(0, 2000);
  const plain = stripDiacritics(trimmed);

  const signals: SmsSignal[] = [];

  // 1. Extract and analyze URLs
  const urlMatches =
    trimmed.match(
      /(?:https?:\/\/[^\s<>"']+|www\.[^\s<>"']+|\b[a-z0-9](?:[a-z0-9-]{0,40}[a-z0-9])?\.(?:ro|com|net|org|eu|xyz|top|click|shop|vip|icu|buzz|club|cfd|sbs|work|cc|tk|ml|ga|cf|info|online|site|ly|co|gy|gd|at|ru|me|to)(?:\/[^\s<>"']*)?)/gi,
    ) || [];

  const uniqueUrls = Array.from(new Set(urlMatches.map((u) => u.trim()))).slice(0, 8);
  const urls = uniqueUrls.map(analyzeUrl);

  for (const u of urls) {
    if (u.risk === 'critic') {
      signals.push({
        severity: 'critic',
        title: `Link periculos / imitare brand (${u.host})`,
        detail: u.reasons.join(' '),
        points: 50,
      });
    } else if (u.risk === 'ridicat') {
      signals.push({
        severity: 'ridicat',
        title: `Link suspect (${u.host})`,
        detail: u.reasons.join(' '),
        points: 30,
      });
    } else if (u.risk === 'mediu') {
      signals.push({
        severity: 'mediu',
        title: `Link extern de verificat (${u.host})`,
        detail: u.reasons.join(' '),
        points: 15,
      });
    }
  }

  // 2. Scam pattern detection (Romanian-focused)
  const rules: Array<{
    test: () => boolean;
    severity: SmsSignal['severity'];
    title: string;
    detail: string;
    points: number;
  }> = [
    {
      test: () =>
        /(colet|livrare|pachet|curier|posta|fancourier|sameday|cargus|dpd|awb)/.test(plain) &&
        /(adresa|incomplet|blocat|vama|taxa|actualiz|reprogram|returnat|depozit|platest|confirm)/.test(plain),
      severity: 'critic',
      title: 'Tipar clasic „Colet blocat / Adresă incompletă” (Phishing curier)',
      detail:
        'Mesajul combină mențiuni de curierat cu solicitarea de actualizare a adresei sau plată a unei taxe. Curierii reali din România nu cer date de card prin SMS.',
      points: 45,
    },
    {
      test: () =>
        /(contul|cardul|banca|revolut|bt pay|bt24|ing|bcr|raiffeisen|cec|tranzactie|plata)/.test(plain) &&
        /(blocat|suspendat|restrictionat|neautorizat|actualiz|verific|expir|securit|confirm|anula)/.test(plain),
      severity: 'critic',
      title: 'Tipar „Cont bancar blocat / Verificare urgentă” (Phishing bancar)',
      detail:
        'Atacatorii creează panică despre blocarea contului sau o plată falsă pentru a obține credențiale de internet banking, date de card sau coduri SMS/OTP.',
      points: 45,
    },
    {
      test: () =>
        /(voteaza|vot|concurs|fiica|nepoata|copil|dans|desen|bursa)/.test(plain) &&
        /(link|whatsapp|cod|ajuta|te rog|2 voturi|castig|inscrie)/.test(plain),
      severity: 'critic',
      title: 'Tipar WhatsApp „Votează-mi copilul în concurs” (Preluare cont)',
      detail:
        'Scenariu viral în România prin care atacatorii îți fură contul de WhatsApp cerând introducerea unui cod de asociere dispozitiv.',
      points: 50,
    },
    {
      test: () =>
        /(anydesk|teamviewer|rustdesk|quicksupport|supremo|ultraviewer)/.test(plain),
      severity: 'critic',
      title: 'Mențiune aplicație de acces la distanță (AnyDesk / TeamViewer)',
      detail:
        'Nicio bancă, firmă de curierat sau instituție nu îți va cere vreodată să instalezi aplicații de control la distanță pe telefon sau PC.',
      points: 60,
    },
    {
      test: () =>
        /(cod sms|codul sms|cod otp|cod de 6 cifre|codul de confirmare|cvv|pin-ul|pin card|poza buletin|poza card)/.test(plain),
      severity: 'critic',
      title: 'Solicitare de coduri secrete (OTP / SMS / CVV / PIN)',
      detail:
        'Codurile primite prin SMS și datele cardului sunt strict confidențiale — transmiterea lor permite golirea imediată a contului.',
      points: 55,
    },
    {
      test: () =>
        /(anaf|ghiseul|tpark|politia|antifrauda|procura|dosar penal|citatie|bnr|banca nationala|europol|interpol|dnsc)/.test(plain) &&
        /(urgent|amenda|parcare|viteza|rambursare|taxe|impozit|poprire|credit|cont|plata|ancheta|verific|date|legitimatie|semnatura)/.test(plain),
      severity: 'critic',
      title: 'Imitare instituție publică (ANAF / Ghișeul / Poliție / DNSC)',
      detail:
        'Instituțiile statului nu cer plăți de amenzi/parcări prin link-uri SMS dubioase, nu virează „rambursări pe card” și nu cer date bancare ori poze CI prin telefon.',
      points: 45,
    },
    {
      test: () =>
        /\b(mi-am schimbat numarul|telefon nou|am spart telefonul|mama|tata)\b/.test(plain) &&
        /\b(bani|urgent|transfer|iban|revolut|imprumut|plata)\b/.test(plain),
      severity: 'critic',
      title: 'Tipar „Mi-am schimbat numărul / Am nevoie urgentă de bani”',
      detail:
        'Escrocherie frecventă pe WhatsApp/SMS: cineva pretinde că este o rudă apropiată și cere transfer urgent. Sună întotdeauna persoana pe numărul vechi.',
      points: 50,
    },
    {
      test: () =>
        /(castig zilnic|venit zilnic|profit garantat|hidroelectrica|romgaz|actiuni|crypto|usdt|telegram|like-uri|recenzii platite|sarcini zilnice|part-time online)/.test(
          plain,
        ),
      severity: 'ridicat',
      title: 'Tipar „Investiții false / Job remote cu câștiguri zilnice” (Task Scam)',
      detail:
        'Mesajele nesolicitate cu „câștig 300–1000 lei/zi din like-uri” sau investiții garantate în companii românești sunt fraude financiare.',
      points: 40,
    },
    {
      test: () =>
        /(urgent|imediat|in 24 de ore|in 12 ore|ultima notificare|ultimul avertisment|expira astazi|va fi sters|va fi returnat|va fi suspendat)/.test(
          plain,
        ),
      severity: 'mediu',
      title: 'Presiune artificială de timp („Urgență”)',
      detail:
        'Escrocii folosesc termene limită scurte („în 24h”, „ultimul avertisment”) ca să acționezi impulsiv fără să verifici sursa.',
      points: 18,
    },
  ];

  for (const rule of rules) {
    if (rule.test()) {
      signals.push({
        severity: rule.severity,
        title: rule.title,
        detail: rule.detail,
        points: rule.points,
      });
    }
  }

  const extractedPhones = extractPhonesFromText(trimmed);

  // Calculate capped risk score 0-100
  const totalPoints = signals.reduce((acc, s) => acc + s.points, 0);
  const score = Math.min(100, totalPoints);

  let level: SmsAnalysisResult['level'] = 'scazut';
  let verdictTitle = 'Risc scăzut (fără semnale evidente de phishing)';
  let verdictSummary =
    'Nu am detectat tipare clasice de fraudă în textul analizat. Rămâi totuși precaut și nu oferi date bancare sau coduri SMS dacă nu cunoști expeditorul.';

  if (score >= 70) {
    level = 'critic';
    verdictTitle = 'PERICOL CRITIC – Probabilitate foarte mare de Țeapă / Phishing!';
    verdictSummary =
      'Mesajul conține multiple semnale grave de fraudă utilizate activ în România. NU da click pe link-uri, NU răspunde și NU introduce date personale sau bancare.';
  } else if (score >= 40) {
    level = 'ridicat';
    verdictTitle = 'Risc ridicat – Mesaj foarte suspect';
    verdictSummary =
      'Am detectat semnale clare asociate tentativelor de înșelăciune sau link-uri dubioase. Verifică informația doar pe site-ul/aplicația oficială a instituției sau firmei.';
  } else if (score >= 18) {
    level = 'mediu';
    verdictTitle = 'Atenție – Conține elemente care necesită verificare';
    verdictSummary =
      'Mesajul conține link-uri externe sau elemente de urgență. Confirmă identitatea expeditorului printr-un canal oficial separat înainte de a acționa.';
  }

  const nextSteps: string[] =
    level === 'critic' || level === 'ridicat'
      ? [
          'NU accesa link-ul și șterge mesajul (blochează expeditorul pe telefon/WhatsApp).',
          'Dacă ai dat deja click și ai introdus date de card: blochează cardul IMEDIAT din aplicația băncii și sună la bancă.',
          'Dacă ai introdus un cod WhatsApp: intră în WhatsApp → Dispozitive conectate și deconectează sesiunile necunoscute.',
          'Raportează tentativa la DNSC (1911) sau folosește generatorul nostru de sesizare (/raporteaza-frauda).',
        ]
      : [
          'Nu divulga coduri SMS/OTP, PIN, CVV sau date din cartea de identitate prin mesaje.',
          'Dacă mesajul menționează o bancă sau un curier, verifică direct în aplicația oficială, nu din link-uri primite.',
          'Dacă mesajul a venit de pe un număr necunoscut din România, verifică-l în căutarea CineMaSunat.',
        ];

  return {
    score,
    level,
    verdictTitle,
    verdictSummary,
    signals,
    urls,
    extractedPhones,
    nextSteps,
  };
}
