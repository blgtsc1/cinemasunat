import { ROMANIA_COUNTY_PREFIXES } from './phone-ro.ts';
import { cacheStore } from './redis.ts';
import { slugifyRo } from './moderation.ts';

export type WeatherIconKey = 'sun' | 'partly' | 'cloud' | 'fog' | 'drizzle' | 'rain' | 'snow' | 'storm';

export interface WeatherCityMeta {
  slug: string;
  city: string;
  county: string;
  region: string;
  prefixCode: string;
  lat: number;
  lng: number;
  isMajor: boolean;
}

export interface WeatherConditionInfo {
  code: number;
  label: string;
  icon: WeatherIconKey;
  accentClass: string;
}

export interface CityWeatherOverviewItem {
  slug: string;
  city: string;
  county: string;
  region: string;
  prefixCode: string;
  isMajor: boolean;
  temperature: number;
  apparentTemperature: number;
  humidity: number;
  windSpeed: number;
  precipitation: number;
  tempMin: number;
  tempMax: number;
  precipProbability: number;
  isDay: boolean;
  condition: WeatherConditionInfo;
}

export interface RomaniaWeatherOverview {
  updatedAt: string;
  cities: CityWeatherOverviewItem[];
  majorCities: CityWeatherOverviewItem[];
  regions: Array<{ name: string; cities: CityWeatherOverviewItem[] }>;
}

export interface HourlyForecastPoint {
  timeIso: string;
  hourLabel: string;
  temperature: number;
  precipProbability: number;
  windSpeed: number;
  condition: WeatherConditionInfo;
}

export interface DailyForecastPoint {
  dateIso: string;
  dayName: string;
  dateLabel: string;
  tempMin: number;
  tempMax: number;
  precipProbability: number;
  precipSum: number;
  windMax: number;
  uvMax: number;
  sunrise: string;
  sunset: string;
  condition: WeatherConditionInfo;
}

export interface CityWeatherDetail {
  city: WeatherCityMeta;
  updatedAt: string;
  current: {
    temperature: number;
    apparentTemperature: number;
    humidity: number;
    windSpeed: number;
    precipitation: number;
    isDay: boolean;
    condition: WeatherConditionInfo;
  };
  hourly: HourlyForecastPoint[];
  daily: DailyForecastPoint[];
  rangeMin: number;
  rangeMax: number;
  sameRegionCities: WeatherCityMeta[];
}

export interface QuickWeatherSummary {
  city: string;
  slug: string;
  temperature: number;
  tempMin: number;
  tempMax: number;
  condition: WeatherConditionInfo;
  windSpeed: number;
  updatedAt: string;
}

const MAJOR_CITY_NAMES = new Set([
  'București',
  'Cluj-Napoca',
  'Iași',
  'Timișoara',
  'Constanța',
  'Brașov',
  'Craiova',
  'Galați',
  'Ploiești',
  'Oradea',
  'Sibiu',
  'Arad',
  'Pitești',
  'Bacău',
  'Târgu Mureș',
  'Suceava',
]);

export const ROMANIA_WEATHER_CITIES: WeatherCityMeta[] = ROMANIA_COUNTY_PREFIXES.map((entry) => ({
  slug: slugifyRo(entry.city),
  city: entry.city,
  county: entry.county,
  region: entry.region,
  prefixCode: entry.code2,
  lat: entry.lat,
  lng: entry.lng,
  isMajor: MAJOR_CITY_NAMES.has(entry.city),
}));

const CITY_BY_SLUG = new Map<string, WeatherCityMeta>(
  ROMANIA_WEATHER_CITIES.map((c) => [c.slug, c]),
);

export function getWeatherCityBySlug(slug: string): WeatherCityMeta | null {
  return CITY_BY_SLUG.get(slug.toLowerCase()) ?? null;
}

export function describeWmoCode(rawCode: number): WeatherConditionInfo {
  const code = Number.isFinite(rawCode) ? Math.round(rawCode) : 0;
  if (code === 0) {
    return { code, label: 'Senin', icon: 'sun', accentClass: 'text-amber-300' };
  }
  if (code === 1) {
    return { code, label: 'Preponderent senin', icon: 'partly', accentClass: 'text-amber-200' };
  }
  if (code === 2) {
    return { code, label: 'Parțial noros', icon: 'partly', accentClass: 'text-sky-200' };
  }
  if (code === 3) {
    return { code, label: 'Acoperit / Noros', icon: 'cloud', accentClass: 'text-slate-300' };
  }
  if (code === 45 || code === 48) {
    return { code, label: 'Ceață', icon: 'fog', accentClass: 'text-slate-400' };
  }
  if (code >= 51 && code <= 57) {
    return { code, label: 'Burniță', icon: 'drizzle', accentClass: 'text-cyan-300' };
  }
  if (code === 61 || code === 63) {
    return { code, label: 'Ploaie ușoară', icon: 'rain', accentClass: 'text-sky-300' };
  }
  if (code === 65 || code === 66 || code === 67) {
    return { code, label: 'Ploaie puternică', icon: 'rain', accentClass: 'text-blue-400' };
  }
  if (code >= 71 && code <= 77) {
    return { code, label: 'Ninsoare', icon: 'snow', accentClass: 'text-indigo-200' };
  }
  if (code >= 80 && code <= 82) {
    return { code, label: 'Averse de ploaie', icon: 'rain', accentClass: 'text-blue-300' };
  }
  if (code === 85 || code === 86) {
    return { code, label: 'Averse de ninsoare', icon: 'snow', accentClass: 'text-indigo-200' };
  }
  if (code >= 95 && code <= 99) {
    return { code, label: 'Furtună cu descărcări', icon: 'storm', accentClass: 'text-amber-400' };
  }
  return { code, label: 'Vreme variabilă', icon: 'partly', accentClass: 'text-sky-300' };
}

const OVERVIEW_CACHE_KEY = 'cache:weather:overview:v1';
const OVERVIEW_TTL_SECONDS = 1200; // 20 minute
const QUICK_BUC_CACHE_KEY = 'cache:weather:quick-buc:v1';

let staleOverview: RomaniaWeatherOverview | null = null;
const staleCityDetails = new Map<string, CityWeatherDetail>();

interface OpenMeteoBatchItem {
  current?: {
    temperature_2m?: number;
    relative_humidity_2m?: number;
    apparent_temperature?: number;
    precipitation?: number;
    weather_code?: number;
    wind_speed_10m?: number;
    is_day?: number;
  };
  daily?: {
    weather_code?: number[];
    temperature_2m_max?: number[];
    temperature_2m_min?: number[];
    precipitation_probability_max?: number[];
    sunrise?: string[];
    sunset?: string[];
    precipitation_sum?: number[];
    wind_speed_10m_max?: number[];
    uv_index_max?: number[];
    time?: string[];
  };
  hourly?: {
    time?: string[];
    temperature_2m?: number[];
    precipitation_probability?: number[];
    weather_code?: number[];
    wind_speed_10m?: number[];
  };
}

function buildOverviewFromItems(items: OpenMeteoBatchItem[]): RomaniaWeatherOverview {
  const cities: CityWeatherOverviewItem[] = ROMANIA_WEATHER_CITIES.map((meta, idx) => {
    const raw = items[idx] || {};
    const cur = raw.current || {};
    const day = raw.daily || {};
    const wmo = Number(cur.weather_code ?? day.weather_code?.[0] ?? 0);
    return {
      slug: meta.slug,
      city: meta.city,
      county: meta.county,
      region: meta.region,
      prefixCode: meta.prefixCode,
      isMajor: meta.isMajor,
      temperature: Math.round(Number(cur.temperature_2m ?? 0)),
      apparentTemperature: Math.round(Number(cur.apparent_temperature ?? cur.temperature_2m ?? 0)),
      humidity: Math.round(Number(cur.relative_humidity_2m ?? 0)),
      windSpeed: Math.round(Number(cur.wind_speed_10m ?? 0)),
      precipitation: Number(Number(cur.precipitation ?? 0).toFixed(1)),
      tempMin: Math.round(Number(day.temperature_2m_min?.[0] ?? cur.temperature_2m ?? 0)),
      tempMax: Math.round(Number(day.temperature_2m_max?.[0] ?? cur.temperature_2m ?? 0)),
      precipProbability: Math.round(Number(day.precipitation_probability_max?.[0] ?? 0)),
      isDay: cur.is_day !== 0,
      condition: describeWmoCode(wmo),
    };
  });

  const majorOrder = Array.from(MAJOR_CITY_NAMES);
  const majorCities = majorOrder
    .map((name) => cities.find((c) => c.city === name))
    .filter((c): c is CityWeatherOverviewItem => Boolean(c));

  const regionOrder = ['Muntenia', 'Transilvania', 'Moldova', 'Dobrogea', 'Banat', 'Oltenia', 'Crișana', 'Maramureș'];
  const regionMap = new Map<string, CityWeatherOverviewItem[]>();
  for (const c of cities) {
    const list = regionMap.get(c.region) ?? [];
    list.push(c);
    regionMap.set(c.region, list);
  }
  const regions = regionOrder
    .filter((r) => regionMap.has(r))
    .map((name) => ({
      name,
      cities: (regionMap.get(name) || []).sort((a, b) => a.city.localeCompare(b.city, 'ro')),
    }));

  return {
    updatedAt: new Date().toISOString(),
    cities,
    majorCities,
    regions,
  };
}

export async function getRomaniaWeatherOverview(): Promise<RomaniaWeatherOverview | null> {
  const cached = await cacheStore.getJson<RomaniaWeatherOverview>(OVERVIEW_CACHE_KEY);
  if (cached && Array.isArray(cached.cities) && cached.cities.length > 0) {
    staleOverview = cached;
    return cached;
  }

  try {
    const lats = ROMANIA_WEATHER_CITIES.map((c) => c.lat.toFixed(4)).join(',');
    const lngs = ROMANIA_WEATHER_CITIES.map((c) => c.lng.toFixed(4)).join(',');
    const url = `https://api.open-meteo.com/v1/forecast?latitude=${lats}&longitude=${lngs}&current=temperature_2m,relative_humidity_2m,apparent_temperature,precipitation,weather_code,wind_speed_10m,is_day&daily=weather_code,temperature_2m_max,temperature_2m_min,precipitation_probability_max&timezone=Europe%2FBucharest&forecast_days=1`;

    const res = await fetch(url, {
      signal: AbortSignal.timeout(7500),
      headers: { Accept: 'application/json' },
    });
    if (!res.ok) {
      throw new Error(`Open-Meteo HTTP ${res.status}`);
    }
    const payload = (await res.json()) as OpenMeteoBatchItem | OpenMeteoBatchItem[];
    const items = Array.isArray(payload) ? payload : [payload];
    if (items.length === 0) {
      throw new Error('Open-Meteo returned empty response');
    }

    const overview = buildOverviewFromItems(items);
    staleOverview = overview;
    await cacheStore.setJson(OVERVIEW_CACHE_KEY, overview, OVERVIEW_TTL_SECONDS);

    const buc = overview.cities.find((c) => c.slug === 'bucuresti');
    if (buc) {
      const quick: QuickWeatherSummary = {
        city: buc.city,
        slug: buc.slug,
        temperature: buc.temperature,
        tempMin: buc.tempMin,
        tempMax: buc.tempMax,
        condition: buc.condition,
        windSpeed: buc.windSpeed,
        updatedAt: overview.updatedAt,
      };
      await cacheStore.setJson(QUICK_BUC_CACHE_KEY, quick, OVERVIEW_TTL_SECONDS);
    }

    return overview;
  } catch (error) {
    console.error('Failed fetching Romania weather overview:', error);
    return staleOverview;
  }
}

function formatDayNameRo(dateIso: string, idx: number): { dayName: string; dateLabel: string } {
  const parts = dateIso.split('-').map(Number);
  const dt = new Date(Date.UTC(parts[0] || 2026, (parts[1] || 1) - 1, parts[2] || 1, 12));
  const dateLabel = dt.toLocaleDateString('ro-RO', {
    day: '2-digit',
    month: 'short',
    timeZone: 'UTC',
  });
  if (idx === 0) return { dayName: 'Azi', dateLabel };
  if (idx === 1) return { dayName: 'Mâine', dateLabel };
  const raw = dt.toLocaleDateString('ro-RO', { weekday: 'long', timeZone: 'UTC' });
  return {
    dayName: raw.charAt(0).toUpperCase() + raw.slice(1),
    dateLabel,
  };
}

function formatTimeHHMM(iso: string | undefined): string {
  if (!iso) return '—';
  const match = iso.match(/T(\d{2}:\d{2})/);
  return match ? match[1] : iso.slice(-5);
}

export async function getCityWeatherForecast(slug: string): Promise<CityWeatherDetail | null> {
  const city = getWeatherCityBySlug(slug);
  if (!city) return null;

  const cacheKey = `cache:weather:city:${city.slug}:v1`;
  const cached = await cacheStore.getJson<CityWeatherDetail>(cacheKey);
  if (cached) {
    staleCityDetails.set(city.slug, cached);
    return cached;
  }

  try {
    const url = `https://api.open-meteo.com/v1/forecast?latitude=${city.lat.toFixed(4)}&longitude=${city.lng.toFixed(4)}&current=temperature_2m,relative_humidity_2m,apparent_temperature,precipitation,weather_code,wind_speed_10m,is_day&hourly=temperature_2m,precipitation_probability,weather_code,wind_speed_10m&daily=weather_code,temperature_2m_max,temperature_2m_min,sunrise,sunset,precipitation_sum,precipitation_probability_max,wind_speed_10m_max,uv_index_max&timezone=Europe%2FBucharest&forecast_hours=24&forecast_days=7`;

    const res = await fetch(url, {
      signal: AbortSignal.timeout(7000),
      headers: { Accept: 'application/json' },
    });
    if (!res.ok) {
      throw new Error(`Open-Meteo city HTTP ${res.status}`);
    }
    const raw = (await res.json()) as OpenMeteoBatchItem;
    const cur = raw.current || {};
    const h = raw.hourly || {};
    const d = raw.daily || {};

    const hourly: HourlyForecastPoint[] = (h.time || []).slice(0, 24).map((t, i) => ({
      timeIso: t,
      hourLabel: formatTimeHHMM(t),
      temperature: Math.round(Number(h.temperature_2m?.[i] ?? 0)),
      precipProbability: Math.round(Number(h.precipitation_probability?.[i] ?? 0)),
      windSpeed: Math.round(Number(h.wind_speed_10m?.[i] ?? 0)),
      condition: describeWmoCode(Number(h.weather_code?.[i] ?? 0)),
    }));

    const daily: DailyForecastPoint[] = (d.time || []).slice(0, 7).map((dateIso, i) => {
      const { dayName, dateLabel } = formatDayNameRo(dateIso, i);
      return {
        dateIso,
        dayName,
        dateLabel,
        tempMin: Math.round(Number(d.temperature_2m_min?.[i] ?? 0)),
        tempMax: Math.round(Number(d.temperature_2m_max?.[i] ?? 0)),
        precipProbability: Math.round(Number(d.precipitation_probability_max?.[i] ?? 0)),
        precipSum: Number(Number(d.precipitation_sum?.[i] ?? 0).toFixed(1)),
        windMax: Math.round(Number(d.wind_speed_10m_max?.[i] ?? 0)),
        uvMax: Number(Number(d.uv_index_max?.[i] ?? 0).toFixed(1)),
        sunrise: formatTimeHHMM(d.sunrise?.[i]),
        sunset: formatTimeHHMM(d.sunset?.[i]),
        condition: describeWmoCode(Number(d.weather_code?.[i] ?? 0)),
      };
    });

    const mins = daily.map((x) => x.tempMin);
    const maxs = daily.map((x) => x.tempMax);
    const rangeMin = mins.length > 0 ? Math.min(...mins) : 0;
    const rangeMax = maxs.length > 0 ? Math.max(...maxs) : 1;

    const detail: CityWeatherDetail = {
      city,
      updatedAt: new Date().toISOString(),
      current: {
        temperature: Math.round(Number(cur.temperature_2m ?? 0)),
        apparentTemperature: Math.round(Number(cur.apparent_temperature ?? cur.temperature_2m ?? 0)),
        humidity: Math.round(Number(cur.relative_humidity_2m ?? 0)),
        windSpeed: Math.round(Number(cur.wind_speed_10m ?? 0)),
        precipitation: Number(Number(cur.precipitation ?? 0).toFixed(1)),
        isDay: cur.is_day !== 0,
        condition: describeWmoCode(Number(cur.weather_code ?? 0)),
      },
      hourly,
      daily,
      rangeMin,
      rangeMax,
      sameRegionCities: ROMANIA_WEATHER_CITIES.filter(
        (c) => c.region === city.region && c.slug !== city.slug,
      ),
    };

    staleCityDetails.set(city.slug, detail);
    await cacheStore.setJson(cacheKey, detail, OVERVIEW_TTL_SECONDS);
    return detail;
  } catch (error) {
    console.error(`Failed fetching weather for ${city.slug}:`, error);
    return staleCityDetails.get(city.slug) ?? null;
  }
}

export async function getQuickBucharestWeather(): Promise<QuickWeatherSummary | null> {
  const cached = await cacheStore.getJson<QuickWeatherSummary>(QUICK_BUC_CACHE_KEY);
  if (cached) return cached;

  const overview = await cacheStore.getJson<RomaniaWeatherOverview>(OVERVIEW_CACHE_KEY);
  const bucFromOverview = overview?.cities?.find((c) => c.slug === 'bucuresti');
  if (bucFromOverview) {
    const quick: QuickWeatherSummary = {
      city: bucFromOverview.city,
      slug: bucFromOverview.slug,
      temperature: bucFromOverview.temperature,
      tempMin: bucFromOverview.tempMin,
      tempMax: bucFromOverview.tempMax,
      condition: bucFromOverview.condition,
      windSpeed: bucFromOverview.windSpeed,
      updatedAt: overview!.updatedAt,
    };
    await cacheStore.setJson(QUICK_BUC_CACHE_KEY, quick, OVERVIEW_TTL_SECONDS);
    return quick;
  }

  try {
    const url =
      'https://api.open-meteo.com/v1/forecast?latitude=44.4268&longitude=26.1025&current=temperature_2m,weather_code,wind_speed_10m&daily=temperature_2m_max,temperature_2m_min&timezone=Europe%2FBucharest&forecast_days=1';
    const res = await fetch(url, {
      signal: AbortSignal.timeout(2500),
      headers: { Accept: 'application/json' },
    });
    if (!res.ok) return null;
    const raw = (await res.json()) as OpenMeteoBatchItem;
    const quick: QuickWeatherSummary = {
      city: 'București',
      slug: 'bucuresti',
      temperature: Math.round(Number(raw.current?.temperature_2m ?? 0)),
      tempMin: Math.round(Number(raw.daily?.temperature_2m_min?.[0] ?? raw.current?.temperature_2m ?? 0)),
      tempMax: Math.round(Number(raw.daily?.temperature_2m_max?.[0] ?? raw.current?.temperature_2m ?? 0)),
      condition: describeWmoCode(Number(raw.current?.weather_code ?? 0)),
      windSpeed: Math.round(Number(raw.current?.wind_speed_10m ?? 0)),
      updatedAt: new Date().toISOString(),
    };
    await cacheStore.setJson(QUICK_BUC_CACHE_KEY, quick, OVERVIEW_TTL_SECONDS);
    return quick;
  } catch {
    return null;
  }
}
