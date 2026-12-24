/**
 * Minimal, XSS-safe Markdown-to-HTML renderer for admin-authored custom pages.
 * Escapes all raw HTML first so script injection / inline event handlers are impossible.
 */

function escapeHtml(str: string): string {
  return String(str || '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

export function isSafeHttpOrRelativeUrl(raw: string): boolean {
  const trimmed = raw.trim();
  if (!trimmed) return false;
  if (trimmed.startsWith('/') && !trimmed.startsWith('//')) return true;
  try {
    const parsed = new URL(trimmed);
    return parsed.protocol === 'https:' || parsed.protocol === 'http:';
  } catch {
    return false;
  }
}

function renderInline(rawLine: string): string {
  let text = escapeHtml(rawLine);

  // Markdown links: [label](url)
  text = text.replace(/\[([^\]]+)\]\(([^)]+)\)/g, (_match, label: string, url: string) => {
    const unescapedUrl = url.replace(/&amp;/g, '&').trim();
    if (!isSafeHttpOrRelativeUrl(unescapedUrl)) {
      return label;
    }
    const isExternal = /^https?:\/\//i.test(unescapedUrl);
    const extra = isExternal ? ' target="_blank" rel="noopener noreferrer"' : '';
    return `<a href="${escapeHtml(unescapedUrl)}"${extra} class="text-blue-400 hover:text-blue-300 underline">${label}</a>`;
  });

  // Inline code
  text = text.replace(
    /`([^`]+)`/g,
    '<code class="px-1.5 py-0.5 rounded bg-slate-800 font-mono-num text-xs text-slate-200">$1</code>',
  );

  // Bold **text**
  text = text.replace(/\*\*([^*]+)\*\*/g, '<strong class="font-semibold text-white">$1</strong>');

  // Italic *text*
  text = text.replace(/\*([^*]+)\*/g, '<em class="italic text-slate-200">$1</em>');

  return text;
}

export function renderSafeMarkdown(markdown: string): string {
  const lines = String(markdown || '').replace(/\r\n/g, '\n').split('\n');
  const htmlParts: string[] = [];
  let inList = false;
  let paragraphLines: string[] = [];

  const flushParagraph = () => {
    if (paragraphLines.length === 0) return;
    htmlParts.push(
      `<p class="text-slate-300 leading-relaxed">${paragraphLines.map(renderInline).join('<br />')}</p>`,
    );
    paragraphLines = [];
  };

  const closeList = () => {
    if (inList) {
      htmlParts.push('</ul>');
      inList = false;
    }
  };

  for (const rawLine of lines) {
    const line = rawLine.trim();

    if (!line) {
      flushParagraph();
      closeList();
      continue;
    }

    if (line.startsWith('### ')) {
      flushParagraph();
      closeList();
      htmlParts.push(
        `<h3 class="font-display text-lg font-bold text-white pt-3">${renderInline(line.slice(4))}</h3>`,
      );
      continue;
    }

    if (line.startsWith('## ')) {
      flushParagraph();
      closeList();
      htmlParts.push(
        `<h2 class="font-display text-xl font-bold text-white pt-4">${renderInline(line.slice(3))}</h2>`,
      );
      continue;
    }

    if (line.startsWith('# ')) {
      flushParagraph();
      closeList();
      htmlParts.push(
        `<h2 class="font-display text-2xl font-extrabold text-white pt-4">${renderInline(line.slice(2))}</h2>`,
      );
      continue;
    }

    if (line.startsWith('> ')) {
      flushParagraph();
      closeList();
      htmlParts.push(
        `<blockquote class="border-l-2 border-blue-500 pl-4 py-1 text-slate-300 italic bg-slate-900/50 rounded-r-lg">${renderInline(line.slice(2))}</blockquote>`,
      );
      continue;
    }

    if (line.startsWith('- ') || line.startsWith('* ')) {
      flushParagraph();
      if (!inList) {
        htmlParts.push('<ul class="list-disc pl-5 space-y-1.5 text-slate-300">');
        inList = true;
      }
      htmlParts.push(`<li>${renderInline(line.slice(2))}</li>`);
      continue;
    }

    if (line === '---') {
      flushParagraph();
      closeList();
      htmlParts.push('<hr class="border-slate-800 my-4" />');
      continue;
    }

    closeList();
    paragraphLines.push(line);
  }

  flushParagraph();
  closeList();

  return htmlParts.join('\n');
}

export function normalizePageSlug(raw: string): string {
  return String(raw || '')
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .replace(/[^a-z0-9-]+/g, '-')
    .replace(/-+/g, '-')
    .replace(/^-|-$/g, '')
    .slice(0, 100);
}
