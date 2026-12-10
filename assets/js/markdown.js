/**
 * Escape raw text for safe HTML insertion.
 */
function escapeHtml(text) {
  return String(text)
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

/**
 * Validate link targets: permit https://, http://, and safe relative links.
 * Reject javascript:, data:, vbscript:, etc.
 */
function isSafeUrl(url) {
  const trimmed = String(url).trim();
  if (!trimmed) return false;
  if (trimmed.startsWith('#') || trimmed.startsWith('./') || trimmed.startsWith('../')) {
    return true;
  }
  if (/^https?:\/\//i.test(trimmed)) {
    return true;
  }
  // Relative path without scheme (e.g. "1.2.md" or "sections/1-general-security-concepts.html")
  if (!/^[a-zA-Z][a-zA-Z0-9+.-]*:/.test(trimmed) && !trimmed.startsWith('//')) {
    return true;
  }
  return false;
}

/**
 * Render inline Markdown (already HTML-escaped) into safe inline HTML.
 */
function renderInline(escapedLine) {
  const codeTokens = [];
  // Extract inline code first so *, _, or [] inside backticks are preserved verbatim
  let working = escapedLine.replace(/`([^`]+)`/g, (_, code) => {
    const token = `\u0000CODE${codeTokens.length}\u0000`;
    codeTokens.push(`<code>${code}</code>`);
    return token;
  });

  // Links: [label](url)
  working = working.replace(/\[([^\]]+)\]\(([^)\s]+)\)/g, (_, label, rawUrl) => {
    // Unescape &amp; inside URL attribute check only, then re-escape cleanly
    const decodedUrl = rawUrl.replace(/&amp;/g, '&').replace(/&#39;/g, "'").replace(/&quot;/g, '"');
    if (!isSafeUrl(decodedUrl)) {
      return label;
    }
    const safeHref = escapeHtml(decodedUrl);
    const isExternal = /^https?:\/\//i.test(decodedUrl);
    const attrs = isExternal
      ? ' target="_blank" rel="noopener noreferrer"'
      : '';
    return `<a href="${safeHref}"${attrs}>${label}</a>`;
  });

  // Bold (**text**) then italic (*text*)
  working = working.replace(/\*\*([^*]+)\*\*/g, '<strong>$1</strong>');
  working = working.replace(/(^|[^*])\*([^*\n]+)\*(?!\*)/g, '$1<em>$2</em>');

  // Restore inline code tokens
  working = working.replace(/\u0000CODE(\d+)\u0000/g, (_, idx) => codeTokens[Number(idx)] || '');
  return working;
}

/**
 * Safe zero-dependency Markdown renderer for objective study notes.
 */
export function renderMarkdown(mdText) {
  if (!mdText || typeof mdText !== 'string') {
    return '';
  }

  const normalized = mdText.replace(/\r\n?/g, '\n');
  const lines = normalized.split('\n');
  const output = [];

  let inCodeBlock = false;
  let codeLines = [];
  let codeLang = '';
  let paragraphLines = [];
  let blockquoteLines = [];

  // Stack of open lists: { type: 'ul' | 'ol', indent: number, liOpen: boolean }
  const listStack = [];

  function flushParagraph() {
    if (paragraphLines.length === 0) return;
    const joined = paragraphLines.map((l) => renderInline(escapeHtml(l))).join(' ');
    output.push(`<p>${joined}</p>`);
    paragraphLines = [];
  }

  function flushBlockquote() {
    if (blockquoteLines.length === 0) return;
    const inner = blockquoteLines
      .map((l) => renderInline(escapeHtml(l)))
      .join('<br>');
    output.push(`<blockquote><p>${inner}</p></blockquote>`);
    blockquoteLines = [];
  }

  function closeListsTo(targetDepth) {
    while (listStack.length > targetDepth) {
      const top = listStack.pop();
      if (top.liOpen) {
        output.push('</li>');
      }
      output.push(`</${top.type}>`);
    }
  }

  function closeAllLists() {
    closeListsTo(0);
  }

  for (let i = 0; i < lines.length; i += 1) {
    const rawLine = lines[i];

    // Fenced code blocks
    const fenceMatch = rawLine.match(/^\s*```([a-zA-Z0-9_-]*)\s*$/);
    if (fenceMatch) {
      if (inCodeBlock) {
        const langAttr = codeLang
          ? ` class="language-${escapeHtml(codeLang)}"`
          : '';
        output.push(`<pre><code${langAttr}>${escapeHtml(codeLines.join('\n'))}</code></pre>`);
        inCodeBlock = false;
        codeLines = [];
        codeLang = '';
      } else {
        flushParagraph();
        flushBlockquote();
        closeAllLists();
        inCodeBlock = true;
        codeLang = fenceMatch[1] || '';
        codeLines = [];
      }
      continue;
    }

    if (inCodeBlock) {
      codeLines.push(rawLine);
      continue;
    }

    const trimmed = rawLine.trim();

    // Blank line closes current blocks
    if (trimmed === '') {
      flushParagraph();
      flushBlockquote();
      closeAllLists();
      continue;
    }

    // Headings (#, ##, ###)
    const headingMatch = rawLine.match(/^\s*(#{1,3})\s+(.+?)\s*$/);
    if (headingMatch) {
      flushParagraph();
      flushBlockquote();
      closeAllLists();
      const level = headingMatch[1].length;
      const content = renderInline(escapeHtml(headingMatch[2]));
      output.push(`<h${level}>${content}</h${level}>`);
      continue;
    }

    // Blockquotes (>)
    const bqMatch = rawLine.match(/^\s*>\s?(.*)$/);
    if (bqMatch) {
      flushParagraph();
      closeAllLists();
      blockquoteLines.push(bqMatch[1]);
      continue;
    }
    flushBlockquote();

    // Unordered or ordered list items (supports nested indentation)
    const ulMatch = rawLine.match(/^(\s*)[-*]\s+(.+)$/);
    const olMatch = rawLine.match(/^(\s*)\d+\.\s+(.+)$/);
    if (ulMatch || olMatch) {
      flushParagraph();
      const isOrdered = Boolean(olMatch);
      const match = olMatch || ulMatch;
      const indent = match[1].replace(/\t/g, '  ').length;
      const listType = isOrdered ? 'ol' : 'ul';
      const itemContent = renderInline(escapeHtml(match[2].trim()));

      while (
        listStack.length > 0 &&
        indent < listStack[listStack.length - 1].indent
      ) {
        const popped = listStack.pop();
        if (popped.liOpen) output.push('</li>');
        output.push(`</${popped.type}>`);
      }

      const top = listStack[listStack.length - 1];
      if (!top || indent > top.indent) {
        output.push(`<${listType}>`);
        listStack.push({ type: listType, indent, liOpen: false });
      } else if (top.type !== listType) {
        if (top.liOpen) output.push('</li>');
        output.push(`</${top.type}>`);
        listStack.pop();
        output.push(`<${listType}>`);
        listStack.push({ type: listType, indent, liOpen: false });
      } else if (top.liOpen) {
        output.push('</li>');
        top.liOpen = false;
      }

      const current = listStack[listStack.length - 1];
      output.push(`<li>${itemContent}`);
      current.liOpen = true;
      continue;
    }

    // Continuation of a list item if indented, otherwise close lists
    if (listStack.length > 0) {
      if (/^\s{2,}\S/.test(rawLine)) {
        output.push(` ${renderInline(escapeHtml(trimmed))}`);
        continue;
      }
      closeAllLists();
    }

    paragraphLines.push(trimmed);
  }

  // Flush any unclosed blocks
  if (inCodeBlock) {
    const langAttr = codeLang
      ? ` class="language-${escapeHtml(codeLang)}"`
      : '';
    output.push(`<pre><code${langAttr}>${escapeHtml(codeLines.join('\n'))}</code></pre>`);
  }
  flushParagraph();
  flushBlockquote();
  closeAllLists();

  return output.join('\n');
}
