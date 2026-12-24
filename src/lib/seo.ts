import type { Request } from 'express';

export interface BreadcrumbItem {
  name: string;
  url: string;
}

export interface FaqItem {
  question: string;
  answer: string;
}

export interface SeoMeta {
  title: string;
  description: string;
  canonical: string;
  robots: 'index, follow' | 'noindex, follow' | 'noindex, nofollow';
  siteName: string;
  ogType: string;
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

export function buildSeoMeta(params: {
  req?: Request;
  path: string;
  title: string;
  description: string;
  robots: 'index, follow' | 'noindex, follow' | 'noindex, nofollow';
  breadcrumbs: BreadcrumbItem[];
  pageType?: 'WebPage' | 'CollectionPage' | 'SearchResultsPage';
  faq?: FaqItem[];
}): SeoMeta {
  const baseUrl = getBaseUrl(params.req);
  const siteName = getSiteName();
  const normalizedPath = params.path.startsWith('/') ? params.path : `/${params.path}`;
  const canonical = `${baseUrl}${normalizedPath === '/' ? '' : normalizedPath}`;

  const sameAsLinks = [
    'https://github.com/blgtsc1/cinemasunat',
    'https://deepwiki.com/blgtsc1/cinemasunat',
    'https://huggingface.co/blgtsc1',
    'https://huggingface.co/cinemasunat',
    'https://huggingface.co/spaces/cinemasunat/cinemasunat',
  ];

  const graph: Record<string, unknown>[] = [
    {
      '@type': 'Organization',
      '@id': `${baseUrl}/#organization`,
      name: siteName,
      url: baseUrl,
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
    {
      '@type': params.pageType || 'WebPage',
      '@id': `${canonical}#webpage`,
      url: canonical,
      name: params.title,
      description: params.description,
      inLanguage: 'ro-RO',
      isPartOf: { '@id': `${baseUrl}/#website` },
      about: { '@id': `${baseUrl}/#organization` },
    },
    {
      '@type': 'BreadcrumbList',
      '@id': `${canonical}#breadcrumb`,
      itemListElement: params.breadcrumbs.map((item, idx) => ({
        '@type': 'ListItem',
        position: idx + 1,
        name: item.name,
        item: item.url.startsWith('http') ? item.url : `${baseUrl}${item.url === '/' ? '' : item.url}`,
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

  const jsonLd = JSON.stringify({
    '@context': 'https://schema.org',
    '@graph': graph,
  }).replace(/</g, '\\u003c');

  return {
    title: params.title,
    description: params.description,
    canonical,
    robots: params.robots,
    siteName,
    ogType: 'website',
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
