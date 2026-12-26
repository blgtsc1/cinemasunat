import { cacheStore } from './redis.ts';

export interface BnrRateItem {
  code: string;
  nameRo: string;
  flag: string;
  multiplier: number;
  value: number; // Valoarea afișată BNR (ex. per 1 EUR sau per 100 HUF)
  unitRate: number; // Valoarea per 1 unitate valută (folosită la convertor)
  previousValue: number | null;
  delta: number;
  deltaPct: number;
  history: Array<{ date: string; value: number }>;
  min10d: number;
  max10d: number;
  isFeatured: boolean;
}

export interface BnrRatesPayload {
  publishedDate: string;
  previousDate: string | null;
  fetchedAt: string;
  sourceUrl: string;
  rates: BnrRateItem[];
  featured: BnrRateItem[];
}

export interface QuickBnrSummary {
  publishedDate: string;
  items: Array<{
    code: string;
    flag: string;
    value: number;
    delta: number;
    deltaPct: number;
  }>;
}

const CURRENCY_META: Record<string, { nameRo: string; flag: string }> = {
  EUR: { nameRo: 'Euro', flag: 'EU' },
  USD: { nameRo: 'Dolar american', flag: 'US' },
  GBP: { nameRo: 'Liră sterlină', flag: 'GB' },
  CHF: { nameRo: 'Franc elvețian', flag: 'CH' },
  XAU: { nameRo: 'Gramul de aur', flag: 'AU' },
  MDL: { nameRo: 'Leu moldovenesc', flag: 'MD' },
  HUF: { nameRo: 'Forint maghiar', flag: 'HU' },
  BGN: { nameRo: 'Leva bulgărească', flag: 'BG' },
  PLN: { nameRo: 'Zlot polonez', flag: 'PL' },
  CZK: { nameRo: 'Coroană cehă', flag: 'CZ' },
  RSD: { nameRo: 'Dinar sârbesc', flag: 'RS' },
  UAH: { nameRo: 'Grivnă ucraineană', flag: 'UA' },
  TRY: { nameRo: 'Liră turcească', flag: 'TR' },
  CAD: { nameRo: 'Dolar canadian', flag: 'CA' },
  AUD: { nameRo: 'Dolar australian', flag: 'AU' },
  NZD: { nameRo: 'Dolar neozeelandez', flag: 'NZ' },
  SEK: { nameRo: 'Coroană suedeză', flag: 'SE' },
  NOK: { nameRo: 'Coroană norvegiană', flag: 'NO' },
  DKK: { nameRo: 'Coroană daneză', flag: 'DK' },
  JPY: { nameRo: 'Yen japonez', flag: 'JP' },
  CNY: { nameRo: 'Yuan chinezesc', flag: 'CN' },
  KRW: { nameRo: 'Won sud-coreean', flag: 'KR' },
  INR: { nameRo: 'Rupie indiană', flag: 'IN' },
  AED: { nameRo: 'Dirham Emiratele Arabe', flag: 'AE' },
  ILS: { nameRo: 'Shekel israelian', flag: 'IL' },
  EGP: { nameRo: 'Liră egipteană', flag: 'EG' },
  ZAR: { nameRo: 'Rand sud-african', flag: 'ZA' },
  BRL: { nameRo: 'Real brazilian', flag: 'BR' },
  MXN: { nameRo: 'Peso mexican', flag: 'MX' },
  RUB: { nameRo: 'Rublă rusească', flag: 'RU' },
  SGD: { nameRo: 'Dolar singaporez', flag: 'SG' },
  HKD: { nameRo: 'Dolar Hong Kong', flag: 'HK' },
  THB: { nameRo: 'Baht thailandez', flag: 'TH' },
  MYR: { nameRo: 'Ringgit malaezian', flag: 'MY' },
  IDR: { nameRo: 'Rupie indoneziană', flag: 'ID' },
  PHP: { nameRo: 'Peso filipinez', flag: 'PH' },
  ISK: { nameRo: 'Coroană islandeză', flag: 'IS' },
  XDR: { nameRo: 'DST (Drepturi Speciale)', flag: 'IMF' },
  HRK: { nameRo: 'Kuna croată', flag: 'HR' },
};

const FEATURED_CODES = ['EUR', 'USD', 'GBP', 'CHF', 'XAU'];
const PRIORITY_ORDER = [
  'EUR',
  'USD',
  'GBP',
  'CHF',
  'XAU',
  'MDL',
  'HUF',
  'PLN',
  'BGN',
  'CAD',
  'AUD',
  'SEK',
  'NOK',
  'DKK',
  'CZK',
  'TRY',
  'UAH',
  'JPY',
  'CNY',
  'AED',
  'ILS',
];

const BNR_PRIMARY_URL = 'https://curs.bnr.ro/nbrfxrates10days.xml';
const BNR_FALLBACK_URL = 'https://curs.bnr.ro/nbrfxrates.xml';
const BNR_CACHE_KEY = 'cache:bnr:rates:v1';
const BNR_CACHE_TTL_SECONDS = 1800; // 30 minute

let staleBnrRates: BnrRatesPayload | null = null;

export function parseBnrXml(xml: string, sourceUrl: string): BnrRatesPayload | null {
  const cubes: Array<{
    date: string;
    rates: Map<string, { value: number; multiplier: number }>;
  }> = [];

  const cubeRegex = /<Cube\s+date="(\d{4}-\d{2}-\d{2})"[^>]*>([\s\S]*?)<\/Cube>/gi;
  let cubeMatch: RegExpExecArray | null;
  while ((cubeMatch = cubeRegex.exec(xml)) !== null) {
    const date = cubeMatch[1];
    const body = cubeMatch[2];
    const map = new Map<string, { value: number; multiplier: number }>();

    const rateRegex =
      /<Rate\s+currency="([A-Z]{3})"(?:\s+multiplier="(\d+)")?[^>]*>\s*([0-9]+(?:\.[0-9]+)?)\s*<\/Rate>/gi;
    let rateMatch: RegExpExecArray | null;
    while ((rateMatch = rateRegex.exec(body)) !== null) {
      const code = rateMatch[1].toUpperCase();
      const multiplier = rateMatch[2] ? Math.max(1, Number(rateMatch[2])) : 1;
      const value = Number(rateMatch[3]);
      if (Number.isFinite(value) && value > 0) {
        map.set(code, { value, multiplier });
      }
    }

    if (map.size > 0) {
      cubes.push({ date, rates: map });
    }
  }

  if (cubes.length === 0) return null;

  // Sort ascending by ISO date so last cube is latest official BNR date
  cubes.sort((a, b) => a.date.localeCompare(b.date));
  const latestCube = cubes[cubes.length - 1];
  const prevCube = cubes.length >= 2 ? cubes[cubes.length - 2] : null;

  const priorityIndex = new Map(PRIORITY_ORDER.map((c, idx) => [c, idx]));

  const rates: BnrRateItem[] = [];
  for (const [code, current] of latestCube.rates.entries()) {
    const prev = prevCube?.rates.get(code) ?? null;
    const history: Array<{ date: string; value: number }> = [];
    for (const c of cubes) {
      const entry = c.rates.get(code);
      if (entry) {
        history.push({ date: c.date, value: entry.value });
      }
    }
    const vals = history.map((h) => h.value);
    const min10d = vals.length > 0 ? Math.min(...vals) : current.value;
    const max10d = vals.length > 0 ? Math.max(...vals) : current.value;

    const delta = prev ? Number((current.value - prev.value).toFixed(4)) : 0;
    const deltaPct = prev && prev.value > 0 ? Number((((current.value - prev.value) / prev.value) * 100).toFixed(2)) : 0;
    const meta = CURRENCY_META[code] ?? { nameRo: code, flag: code.slice(0, 2) };

    rates.push({
      code,
      nameRo: meta.nameRo,
      flag: meta.flag,
      multiplier: current.multiplier,
      value: current.value,
      unitRate: current.value / current.multiplier,
      previousValue: prev ? prev.value : null,
      delta,
      deltaPct,
      history,
      min10d,
      max10d,
      isFeatured: FEATURED_CODES.includes(code),
    });
  }

  rates.sort((a, b) => {
    const pa = priorityIndex.has(a.code) ? priorityIndex.get(a.code)! : 999;
    const pb = priorityIndex.has(b.code) ? priorityIndex.get(b.code)! : 999;
    if (pa !== pb) return pa - pb;
    return a.code.localeCompare(b.code);
  });

  const featured = FEATURED_CODES.map((c) => rates.find((r) => r.code === c)).filter(
    (r): r is BnrRateItem => Boolean(r),
  );

  return {
    publishedDate: latestCube.date,
    previousDate: prevCube ? prevCube.date : null,
    fetchedAt: new Date().toISOString(),
    sourceUrl,
    rates,
    featured,
  };
}

export async function getBnrRates(timeoutMs = 7000): Promise<BnrRatesPayload | null> {
  const cached = await cacheStore.getJson<BnrRatesPayload>(BNR_CACHE_KEY);
  if (cached && Array.isArray(cached.rates) && cached.rates.length > 0) {
    staleBnrRates = cached;
    return cached;
  }

  for (const url of [BNR_PRIMARY_URL, BNR_FALLBACK_URL]) {
    try {
      const res = await fetch(url, {
        signal: AbortSignal.timeout(timeoutMs),
        headers: {
          Accept: 'application/xml, text/xml;q=0.9, */*;q=0.8',
        },
      });
      if (!res.ok) continue;
      const xml = await res.text();
      if (!xml.includes('<Cube')) continue;
      const parsed = parseBnrXml(xml, url);
      if (parsed && parsed.rates.length > 0) {
        staleBnrRates = parsed;
        await cacheStore.setJson(BNR_CACHE_KEY, parsed, BNR_CACHE_TTL_SECONDS);
        return parsed;
      }
    } catch (error) {
      console.error(`Failed fetching BNR feed (${url}):`, error);
    }
  }

  return staleBnrRates;
}

export async function getQuickBnrSummary(): Promise<QuickBnrSummary | null> {
  const cached = await cacheStore.getJson<BnrRatesPayload>(BNR_CACHE_KEY);
  const source = cached || staleBnrRates || (await getBnrRates(2500));
  if (!source) return null;

  const codes = ['EUR', 'USD', 'GBP', 'XAU'];
  return {
    publishedDate: source.publishedDate,
    items: codes
      .map((code) => source.rates.find((r) => r.code === code))
      .filter((r): r is BnrRateItem => Boolean(r))
      .map((r) => ({
        code: r.code,
        flag: r.flag,
        value: r.value,
        delta: r.delta,
        deltaPct: r.deltaPct,
      })),
  };
}

export function buildSparklinePoints(history: Array<{ date: string; value: number }>, width = 120, height = 34): string {
  if (!history || history.length < 2) {
    return `0,${height / 2} ${width},${height / 2}`;
  }
  const vals = history.map((h) => h.value);
  const min = Math.min(...vals);
  const max = Math.max(...vals);
  const span = max - min || 1;
  const padY = 4;
  return history
    .map((h, i) => {
      const x = (i / (history.length - 1)) * width;
      const y = height - padY - ((h.value - min) / span) * (height - padY * 2);
      return `${x.toFixed(1)},${y.toFixed(1)}`;
    })
    .join(' ');
}
