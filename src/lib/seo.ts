import type { Request } from 'express';

export interface BreadcrumbItem {
  name: string;
  url: string;
}

export interface FaqItem {
  question: string;
  answer: string;
}

export interface WebAppSchema {
  name: string;
  description: string;
  url: string;
  category?: string;
}

export interface HowToSchema {
  name: string;
  description: string;
  steps: Array<{ name: string; text: string }>;
}

export interface ItemListSchema {
  name: string;
  items: Array<{ name: string; url: string }>;
}

export interface QaPageSchema {
  questionTitle: string;
  questionText: string;
  questionAuthor: string;
  dateCreated: string;
  answerCount: number;
  answers: Array<{
    text: string;
    author: string;
    dateCreated: string;
    upvoteCount: number;
  }>;
}

export interface SeoMeta {
  title: string;
  description: string;
  canonical: string;
  robots: string;
  siteName: string;
  ogType: string;
  ogImage: string;
  ogImageAlt: string;
  jsonLd: string;
}

export function getBaseUrl(req?: Request): string {
  const configured = process.env['APP_URL']?.trim();
  if (configured && /^https?:\/\//i.test(configured)) {
    return configured.replace(/\/+$/, '');
  }
  if (req) {
    const proto = (req.headers['x-forwarded-proto'] as string)?.split(',')[0]?.trim() || req.protocol || 'https';
    const host = (req.headers['x-forwarded-host'] as string)?.split(',')[0]?.trim() || req.get('host') || 'localhost:3000';
    return `${proto}://${host}`;
  }
  return 'https://cinemasunat.online';
}

export function getSiteName(): string {
  return process.env['SITE_NAME']?.trim() || 'CineMaSunat';
}

function toAbsoluteUrl(baseUrl: string, rawUrl: string): string {
  if (/^https?:\/\//i.test(rawUrl)) return rawUrl;
  const normalized = rawUrl.startsWith('/') ? rawUrl : `/${rawUrl}`;
  return `${baseUrl}${normalized === '/' ? '' : normalized}`;
}

export function buildSeoMeta(params: {
  req?: Request;
  path: string;
  title: string;
  description: string;
  robots: 'index, follow' | 'noindex, follow' | 'noindex, nofollow';
  breadcrumbs: BreadcrumbItem[];
  pageType?: 'WebPage' | 'CollectionPage' | 'SearchResultsPage';
  faq?: FaqItem[];
  webApp?: WebAppSchema;
  howTo?: HowToSchema;
  itemList?: ItemListSchema;
  qaPage?: QaPageSchema;
  dateModified?: Date | string | null;
}): SeoMeta {
  const baseUrl = getBaseUrl(params.req);
  const siteName = getSiteName();
  const normalizedPath = params.path.startsWith('/') ? params.path : `/${params.path}`;
  const canonical = `${baseUrl}${normalizedPath === '/' ? '' : normalizedPath}`;
  const ogImage = `${baseUrl}/static/img/og-cover.png`;
  const logoUrl = `${baseUrl}/static/favicon.svg`;

  const robotsMeta =
    params.robots === 'index, follow'
      ? 'index, follow, max-image-preview:large, max-snippet:-1, max-video-preview:-1'
      : params.robots;

  const sameAsLinks = [
    'https://github.com/blgtsc1/cinemasunat',
    'https://deepwiki.com/blgtsc1/cinemasunat',
    'https://huggingface.co/blgtsc1',
    'https://huggingface.co/cinemasunat',
    'https://huggingface.co/spaces/cinemasunat/cinemasunat',
  ];

  const modifiedIso = params.dateModified
    ? new Date(params.dateModified).toISOString()
    : undefined;

  const webPageNode: Record<string, unknown> = {
    '@type': params.pageType || 'WebPage',
    '@id': `${canonical}#webpage`,
    url: canonical,
    name: params.title,
    description: params.description,
    inLanguage: 'ro-RO',
    isPartOf: { '@id': `${baseUrl}/#website` },
    about: { '@id': `${baseUrl}/#organization` },
    primaryImageOfPage: {
      '@type': 'ImageObject',
      url: ogImage,
      width: 1200,
      height: 630,
    },
  };
  if (modifiedIso && !Number.isNaN(Date.parse(modifiedIso))) {
    webPageNode['dateModified'] = modifiedIso;
  }

  const graph: Record<string, unknown>[] = [
    {
      '@type': 'Organization',
      '@id': `${baseUrl}/#organization`,
      name: siteName,
      url: baseUrl,
      logo: {
        '@type': 'ImageObject',
        url: logoUrl,
      },
      image: ogImage,
      sameAs: sameAsLinks,
    },
    {
      '@type': 'WebSite',
      '@id': `${baseUrl}/#website`,
      url: baseUrl,
      name: siteName,
      inLanguage: 'ro-RO',
      publisher: { '@id': `${baseUrl}/#organization` },
      potentialAction: {
        '@type': 'SearchAction',
        target: `${baseUrl}/cauta?q={search_term_string}`,
        'query-input': 'required name=search_term_string',
      },
    },
    webPageNode,
    {
      '@type': 'BreadcrumbList',
      '@id': `${canonical}#breadcrumb`,
      itemListElement: params.breadcrumbs.map((item, idx) => ({
        '@type': 'ListItem',
        position: idx + 1,
        name: item.name,
        item: toAbsoluteUrl(baseUrl, item.url),
      })),
    },
  ];

  if (params.faq && params.faq.length > 0) {
    graph.push({
      '@type': 'FAQPage',
      '@id': `${canonical}#faq`,
      mainEntity: params.faq.map((item) => ({
        '@type': 'Question',
        name: item.question,
        acceptedAnswer: {
          '@type': 'Answer',
          text: item.answer,
        },
      })),
    });
  }

  if (params.webApp) {
    graph.push({
      '@type': 'WebApplication',
      '@id': `${canonical}#webapp`,
      name: params.webApp.name,
      description: params.webApp.description,
      url: toAbsoluteUrl(baseUrl, params.webApp.url),
      applicationCategory: params.webApp.category || 'SecurityApplication',
      operatingSystem: 'Web, Android, iOS',
      inLanguage: 'ro-RO',
      isAccessibleForFree: true,
      offers: {
        '@type': 'Offer',
        price: '0',
        priceCurrency: 'RON',
      },
      publisher: { '@id': `${baseUrl}/#organization` },
    });
  }

  if (params.howTo && params.howTo.steps.length > 0) {
    graph.push({
      '@type': 'HowTo',
      '@id': `${canonical}#howto`,
      name: params.howTo.name,
      description: params.howTo.description,
      inLanguage: 'ro-RO',
      step: params.howTo.steps.map((s, idx) => ({
        '@type': 'HowToStep',
        position: idx + 1,
        name: s.name,
        text: s.text,
      })),
    });
  }

  if (params.itemList && params.itemList.items.length > 0) {
    graph.push({
      '@type': 'ItemList',
      '@id': `${canonical}#itemlist`,
      name: params.itemList.name,
      numberOfItems: params.itemList.items.length,
      itemListElement: params.itemList.items.map((it, idx) => ({
        '@type': 'ListItem',
        position: idx + 1,
        name: it.name,
        url: toAbsoluteUrl(baseUrl, it.url),
      })),
    });
  }

  if (params.qaPage) {
    const mainQuestion: Record<string, unknown> = {
      '@type': 'Question',
      name: params.qaPage.questionTitle,
      text: params.qaPage.questionText,
      answerCount: params.qaPage.answerCount,
      dateCreated: params.qaPage.dateCreated,
      author: {
        '@type': 'Person',
        name: params.qaPage.questionAuthor,
      },
    };
    if (params.qaPage.answers.length > 0) {
      const sorted = [...params.qaPage.answers].sort((a, b) => b.upvoteCount - a.upvoteCount);
      mainQuestion['acceptedAnswer'] = {
        '@type': 'Answer',
        text: sorted[0].text,
        dateCreated: sorted[0].dateCreated,
        upvoteCount: sorted[0].upvoteCount,
        author: { '@type': 'Person', name: sorted[0].author },
      };
      if (sorted.length > 1) {
        mainQuestion['suggestedAnswer'] = sorted.slice(1, 10).map((ans) => ({
          '@type': 'Answer',
          text: ans.text,
          dateCreated: ans.dateCreated,
          upvoteCount: ans.upvoteCount,
          author: { '@type': 'Person', name: ans.author },
        }));
      }
    }
    graph.push({
      '@type': 'QAPage',
      '@id': `${canonical}#qapage`,
      mainEntity: mainQuestion,
    });
  }

  const jsonLd = JSON.stringify({
    '@context': 'https://schema.org',
    '@graph': graph,
  }).replace(/</g, '\\u003c');

  return {
    title: params.title,
    description: params.description,
    canonical,
    robots: robotsMeta,
    siteName,
    ogType: 'website',
    ogImage,
    ogImageAlt: `${siteName} – Verificare Numere de Telefon România & Anti-Spam`,
    jsonLd,
  };
}

export function formatRelativeRo(dateInput: Date | string | null | undefined): string {
  if (!dateInput) return 'Nicio raportare';
  const date = typeof dateInput === 'string' ? new Date(dateInput) : dateInput;
  if (Number.isNaN(date.getTime())) return 'Recent';

  const diffSeconds = Math.max(0, Math.floor((Date.now() - date.getTime()) / 1000));
  if (diffSeconds < 60) return 'acum câteva secunde';
  const diffMinutes = Math.floor(diffSeconds / 60);
  if (diffMinutes < 60) return diffMinutes === 1 ? 'acum 1 minut' : `acum ${diffMinutes} minute`;
  const diffHours = Math.floor(diffMinutes / 60);
  if (diffHours < 24) return diffHours === 1 ? 'acum 1 oră' : `acum ${diffHours} ore`;
  const diffDays = Math.floor(diffHours / 24);
  if (diffDays < 30) return diffDays === 1 ? 'ieri' : `acum ${diffDays} zile`;

  return date.toLocaleDateString('ro-RO', {
    day: '2-digit',
    month: 'short',
    year: 'numeric',
  });
}

export function formatDateRo(dateInput: Date | string | null | undefined): string {
  if (!dateInput) return '—';
  const date = typeof dateInput === 'string' ? new Date(dateInput) : dateInput;
  if (Number.isNaN(date.getTime())) return '—';
  return date.toLocaleDateString('ro-RO', {
    day: '2-digit',
    month: 'short',
    year: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
  });
}
