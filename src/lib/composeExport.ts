// composeExport.ts - Export utilities for Compose documents
import type { ComposeBlock } from './types';
import { buildComposeListRows } from './composeListLayout';

function sortBlocks(blocks: ComposeBlock[]): ComposeBlock[] {
  return buildComposeListRows(blocks).flatMap((row) => row.blocks);
}

export function blocksToMarkdown(blocks: ComposeBlock[], title?: string): string {
  const sorted = sortBlocks(blocks);
  const lines: string[] = [];
  if (title) lines.push(`# ${title}`, '', '');

  for (const block of sorted) {
    switch (block.block_type) {
      case 'heading':
        lines.push(`## ${block.content || ''}`, '');
        break;
      case 'code':
        lines.push('```', block.content || '', '```', '');
        break;
      case 'separator':
        lines.push('---', '');
        break;
      case 'link':
        lines.push(`[${block.content}](${block.content})`, '');
        break;
      case 'image':
        lines.push(`![image](${block.content || ''})`, '');
        break;
      case 'callout':
        lines.push(`> **Note:** ${block.content || ''}`, '');
        break;
      case 'table':
        lines.push(block.content || '', '');
        break;
      default:
        lines.push(block.content || '', '');
        break;
    }
  }

  return lines.join('\n');
}

export function blocksToPlainText(blocks: ComposeBlock[], title?: string): string {
  const sorted = sortBlocks(blocks);
  const lines: string[] = [];
  if (title) lines.push(title.toUpperCase(), '='.repeat(title.length), '');

  for (const block of sorted) {
    if (block.block_type === 'separator') {
      lines.push('----------------', '');
      continue;
    }

    lines.push(block.content || '', '');
  }

  return lines.join('\n');
}

export function blocksToHtml(blocks: ComposeBlock[], title?: string): string {
  const sorted = sortBlocks(blocks);
  const parts: string[] = [
    '<!DOCTYPE html>',
    '<html><head><meta charset="utf-8">',
    `<title>${escapeHtml(title || 'Document')}</title>`,
    '<style>body{font-family:system-ui,-apple-system,sans-serif;max-width:800px;margin:2rem auto;padding:0 1rem;color:#222;line-height:1.6}',
    'pre{background:#f5f5f5;padding:1rem;overflow-x:auto;border:1px solid #ddd}',
    'blockquote{border-left:3px solid #666;padding-left:1rem;margin-left:0;color:#555}',
    'hr{border:none;border-top:2px solid #ddd;margin:1.5rem 0}</style>',
    '</head><body>',
  ];

  if (title) parts.push(`<h1>${escapeHtml(title)}</h1>`);

  for (const block of sorted) {
    const content = escapeHtml(block.content || '');
    switch (block.block_type) {
      case 'heading':
        parts.push(`<h2>${content}</h2>`);
        break;
      case 'code':
        parts.push(`<pre><code>${content}</code></pre>`);
        break;
      case 'separator':
        parts.push('<hr>');
        break;
      case 'link':
        parts.push(
          `<p><a href="${escapeHtmlAttr(sanitizeHref(block.content || ''))}">${content}</a></p>`,
        );
        break;
      case 'image':
        parts.push(
          `<figure><img src="${escapeHtmlAttr(sanitizeImageSrc(block.content || ''))}" alt="image" style="max-width:100%"></figure>`,
        );
        break;
      case 'callout':
        parts.push(`<blockquote><strong>Note:</strong> ${content}</blockquote>`);
        break;
      default:
        parts.push(`<p>${content.replace(/\n/g, '<br>')}</p>`);
        break;
    }
  }

  parts.push('</body></html>');
  return parts.join('\n');
}

export function downloadString(content: string, filename: string, mimeType: string): void {
  const blob = new Blob([content], { type: mimeType });
  const url = URL.createObjectURL(blob);
  const anchor = document.createElement('a');
  anchor.href = url;
  anchor.download = filename;
  anchor.click();
  URL.revokeObjectURL(url);
}

export async function copyRichText(blocks: ComposeBlock[], _title?: string): Promise<void> {
  const sorted = sortBlocks(blocks);
  const html = sorted
    .map((block) => {
      const content = escapeHtml(block.content || '');
      switch (block.block_type) {
        case 'heading':
          return `<h2>${content}</h2>`;
        case 'code':
          return `<pre><code>${content}</code></pre>`;
        case 'callout':
          return `<blockquote><strong>[NOTE]</strong> ${content}</blockquote>`;
        case 'link':
          return `<p><a href="${escapeHtmlAttr(sanitizeHref(block.content || ''))}">${content}</a></p>`;
        case 'separator':
          return '<hr/>';
        default:
          return `<p>${content.replace(/\n/g, '<br/>')}</p>`;
      }
    })
    .join('\n');

  const plainText = sorted.map((block) => block.content || '').join('\n\n');
  const htmlBlob = new Blob([html], { type: 'text/html' });
  const textBlob = new Blob([plainText], { type: 'text/plain' });
  await navigator.clipboard.write([
    new ClipboardItem({ 'text/html': htmlBlob, 'text/plain': textBlob }),
  ]);
}

function escapeHtml(str: string): string {
  return str.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
}

function escapeHtmlAttr(str: string): string {
  return escapeHtml(str).replace(/"/g, '&quot;').replace(/'/g, '&#39;');
}

function sanitizeHref(value: string): string {
  const trimmed = value.trim();
  if (!trimmed || /^(javascript|data|vbscript):/i.test(trimmed)) {
    return '#';
  }
  return trimmed;
}

function sanitizeImageSrc(value: string): string {
  const trimmed = value.trim();
  if (!trimmed) return '';
  if (/^data:image\//i.test(trimmed) || /^https?:\/\//i.test(trimmed) || /^blob:/i.test(trimmed)) {
    return trimmed;
  }
  return '';
}
