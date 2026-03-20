import type { Clip } from './types';

export interface SelectionComposeDraftBlock {
  blockType: 'heading' | 'text' | 'code' | 'separator' | 'table';
  content: string;
}

function escapeHtml(value: string): string {
  return value
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;');
}

function escapeHtmlAttr(value: string): string {
  return escapeHtml(value)
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

function sanitizeUrl(value: string): string | null {
  const trimmed = value.trim();
  if (!trimmed || /^(javascript|data|vbscript):/i.test(trimmed)) {
    return null;
  }
  return trimmed;
}

function renderInlineMarkdown(value: string): string {
  let html = escapeHtml(value);

  html = html.replace(/`([^`]+)`/g, '<code>$1</code>');
  html = html.replace(/\*\*(.+?)\*\*/g, '<strong>$1</strong>');
  html = html.replace(/__(.+?)__/g, '<strong>$1</strong>');
  html = html.replace(/~~(.+?)~~/g, '<del>$1</del>');
  html = html.replace(/(?<!\w)\*(?!\s)(.+?)(?<!\s)\*(?!\w)/g, '<em>$1</em>');
  html = html.replace(/(?<!\w)_(?!\s)(.+?)(?<!\s)_(?!\w)/g, '<em>$1</em>');
  html = html.replace(/\[([^\]]+)\]\(([^)]+)\)/g, (_match, label, url) => {
    const safeUrl = sanitizeUrl(url);
    if (!safeUrl) {
      return escapeHtml(label);
    }
    return `<a href="${escapeHtmlAttr(safeUrl)}">${label}</a>`;
  });

  return html;
}

function splitMarkdownBlocks(text: string): string[] {
  const normalized = text.replace(/\r\n?/g, '\n').trim();
  if (!normalized) return [];

  const blocks: string[] = [];
  const lines = normalized.split('\n');
  let current: string[] = [];
  let inCodeFence = false;

  const pushCurrent = () => {
    const block = current.join('\n').trim();
    if (block) {
      blocks.push(block);
    }
    current = [];
  };

  for (const line of lines) {
    if (line.startsWith('```')) {
      current.push(line);
      inCodeFence = !inCodeFence;
      continue;
    }

    if (!inCodeFence && line.trim() === '') {
      pushCurrent();
      continue;
    }

    current.push(line);
  }

  pushCurrent();
  return blocks;
}

function renderParagraphBlock(block: string): string {
  const lines = block
    .split('\n')
    .map((line) => line.trim())
    .filter(Boolean);

  if (lines.length === 0) {
    return '';
  }

  return `<p>${lines.map((line) => renderInlineMarkdown(line)).join('<br />')}</p>`;
}

function renderMarkdownTable(block: string): string | null {
  const rows = block
    .split('\n')
    .map((line) => line.trim())
    .filter(Boolean);

  if (rows.length < 2 || !rows.every((line) => line.includes('|'))) {
    return null;
  }

  const parsedRows = rows
    .filter((line, index) => index !== 1 || !/^[:|\-\s]+$/.test(line.replace(/\|/g, '')))
    .map((line) => line.replace(/^\||\|$/g, '').split('|').map((cell) => cell.trim()));

  if (parsedRows.length < 2 || parsedRows[0].length === 0) {
    return null;
  }

  const [header, ...body] = parsedRows;
  return [
    '<table>',
    `<thead><tr>${header.map((cell) => `<th>${renderInlineMarkdown(cell)}</th>`).join('')}</tr></thead>`,
    `<tbody>${body.map((row) => `<tr>${row.map((cell) => `<td>${renderInlineMarkdown(cell)}</td>`).join('')}</tr>`).join('')}</tbody>`,
    '</table>',
  ].join('');
}

export function buildSelectionSourceText(clips: Clip[]): string {
  return clips.map((clip, index) => {
    const header = [
      `Clip ${index + 1}`,
      `Type: ${clip.content_type.toUpperCase()}`,
      clip.source_app ? `App: ${clip.source_app}` : null,
      clip.source_url ? `URL: ${clip.source_url}` : null,
      clip.source_title ? `Title: ${clip.source_title}` : null,
      clip.ai_category ? `AI Category: ${clip.ai_category}` : null,
      clip.ai_summary ? `AI Summary: ${clip.ai_summary}` : null,
    ].filter(Boolean);

    const body = clip.content_type === 'image'
      ? `[Image clip ${clip.id.slice(0, 8)}]`
      : clip.content.trim() || '[Empty clip]';

    return `${header.join('\n')}\n\n${body}`;
  }).join('\n\n---\n\n');
}

export function buildPlainSelectionNoteHtml(
  clips: Clip[],
  options?: { imagePlaceholder?: (clip: Clip) => string },
): string {
  return clips.map((clip) => {
    if (clip.content_type === 'code') {
      return `<pre><code>${escapeHtml(clip.content)}</code></pre>`;
    }

    if (clip.content_type === 'link') {
      const safeHref = sanitizeUrl(clip.content);
      const label = escapeHtml(clip.content);
      return safeHref
        ? `<p><a href="${escapeHtmlAttr(safeHref)}">${label}</a></p>`
        : `<p>${label}</p>`;
    }

    if (clip.content_type === 'image') {
      const placeholder = options?.imagePlaceholder?.(clip) ?? `Image clip ${clip.id.slice(0, 8)}`;
      return `<p>${escapeHtml(placeholder)}</p>`;
    }

    return clip.content
      .split('\n')
      .map((line) => (line ? `<p>${escapeHtml(line)}</p>` : '<p><br /></p>'))
      .join('');
  }).join('<hr />');
}

export function renderAiTextToNoteHtml(text: string): string {
  const blocks = splitMarkdownBlocks(text);
  if (blocks.length === 0) {
    return '<p><br /></p>';
  }

  return blocks.map((block) => {
    if (/^```/.test(block)) {
      const lines = block.split('\n');
      const code = lines.slice(1, lines[lines.length - 1].startsWith('```') ? -1 : lines.length).join('\n');
      return `<pre><code>${escapeHtml(code)}</code></pre>`;
    }

    if (/^---+$/.test(block.trim())) {
      return '<hr />';
    }

    const headingMatch = block.match(/^(#{1,6})\s+(.+)$/);
    if (headingMatch && !block.includes('\n')) {
      const level = Math.min(headingMatch[1].length, 6);
      return `<h${level}>${renderInlineMarkdown(headingMatch[2].trim())}</h${level}>`;
    }

    const quoteLines = block.split('\n').map((line) => line.trim());
    if (quoteLines.every((line) => line.startsWith('> '))) {
      return `<blockquote>${quoteLines.map((line) => `<p>${renderInlineMarkdown(line.slice(2))}</p>`).join('')}</blockquote>`;
    }

    const bulletLines = block.split('\n').map((line) => line.trim());
    if (bulletLines.every((line) => /^[-*]\s+/.test(line))) {
      return `<ul>${bulletLines.map((line) => `<li>${renderInlineMarkdown(line.replace(/^[-*]\s+/, ''))}</li>`).join('')}</ul>`;
    }

    const orderedLines = block.split('\n').map((line) => line.trim());
    if (orderedLines.every((line) => /^\d+\.\s+/.test(line))) {
      return `<ol>${orderedLines.map((line) => `<li>${renderInlineMarkdown(line.replace(/^\d+\.\s+/, ''))}</li>`).join('')}</ol>`;
    }

    const tableHtml = renderMarkdownTable(block);
    if (tableHtml) {
      return tableHtml;
    }

    return renderParagraphBlock(block);
  }).join('');
}

export function parseAiDocumentToComposeBlocks(text: string): SelectionComposeDraftBlock[] {
  const blocks = splitMarkdownBlocks(text);
  if (blocks.length === 0) {
    return [];
  }

  const drafts: SelectionComposeDraftBlock[] = [];

  for (const block of blocks) {
    if (/^```/.test(block)) {
      const lines = block.split('\n');
      const code = lines.slice(1, lines[lines.length - 1].startsWith('```') ? -1 : lines.length).join('\n').trim();
      if (code) {
        drafts.push({ blockType: 'code', content: code });
      }
      continue;
    }

    if (/^---+$/.test(block.trim())) {
      drafts.push({ blockType: 'separator', content: '' });
      continue;
    }

    const headingMatch = block.match(/^(#{1,6})\s+(.+)$/);
    if (headingMatch && !block.includes('\n')) {
      drafts.push({ blockType: 'heading', content: block.trim() });
      continue;
    }

    const rows = block
      .split('\n')
      .map((line) => line.trim())
      .filter(Boolean);

    if (rows.length >= 2 && rows.every((line) => line.includes('|'))) {
      const parsedRows = rows
        .filter((line, index) => index !== 1 || !/^[:|\-\s]+$/.test(line.replace(/\|/g, '')))
        .map((line) => line.replace(/^\||\|$/g, '').split('|').map((cell) => cell.trim()).join('\t'))
        .filter(Boolean);

      if (parsedRows.length >= 2) {
        drafts.push({ blockType: 'table', content: parsedRows.join('\n') });
        continue;
      }
    }

    drafts.push({ blockType: 'text', content: block.trim() });
  }

  return drafts;
}
