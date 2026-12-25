import { getBaseUrl } from './seo.ts';

const INDEXNOW_ENDPOINT = 'https://api.indexnow.org/indexnow';
const WEBSUB_HUB_ENDPOINT = 'https://pubsubhubbub.appspot.com/';

/**
 * Trimite non-blocking URL-urile noi/actualizate către IndexNow
 * (indexare rapidă în Bing, DuckDuckGo, Yahoo, Copilot/ChatGPT Search, Yandex, Seznam, Naver).
 */
export async function notifyIndexNow(relativePaths: string[]): Promise<void> {
  const key = process.env['INDEXNOW_KEY']?.trim();
  if (!key || relativePaths.length === 0) return;

  const baseUrl = getBaseUrl();
  let host: string;
  try {
    host = new URL(baseUrl).hostname;
  } catch {
    return;
  }

  // Nu trimite ping-uri de pe localhost/IP intern
  if (host === 'localhost' || host === '127.0.0.1' || host.endsWith('.local')) {
    return;
  }

  const urlList = Array.from(
    new Set(
      relativePaths
        .map((p) => (p.startsWith('http') ? p : `${baseUrl}${p.startsWith('/') ? p : `/${p}`}`))
        .filter(Boolean),
    ),
  ).slice(0, 200);

  if (urlList.length === 0) return;

  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), 5000);

  try {
    await fetch(INDEXNOW_ENDPOINT, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json; charset=utf-8' },
      body: JSON.stringify({
        host,
        key,
        keyLocation: `${baseUrl}/${key}.txt`,
        urlList,
      }),
      signal: controller.signal,
    });
  } catch {
    // Non-blocking: erorile de rețea externe nu trebuie să afecteze răspunsul utilizatorului
  } finally {
    clearTimeout(timeout);
  }
}

/**
 * Notifică hub-ul WebSub (PubSubHubbub) când fluxul /rss.xml are raportări noi.
 */
export async function notifyWebSubRss(): Promise<void> {
  const baseUrl = getBaseUrl();
  try {
    const host = new URL(baseUrl).hostname;
    if (host === 'localhost' || host === '127.0.0.1' || host.endsWith('.local')) {
      return;
    }
  } catch {
    return;
  }

  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), 5000);

  try {
    const params = new URLSearchParams({
      'hub.mode': 'publish',
      'hub.url': `${baseUrl}/rss.xml`,
    });
    await fetch(WEBSUB_HUB_ENDPOINT, {
      method: 'POST',
      headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
      body: params.toString(),
      signal: controller.signal,
    });
  } catch {
    // Non-blocking
  } finally {
    clearTimeout(timeout);
  }
}
