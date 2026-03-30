// composeExport.ts - Export utilities for Compose documents
import type { ComposeBlock, ComposePresentationThemeId } from './types';
import { buildComposeListRows } from './composeListLayout';
import {
  buildComposePresentationSlides,
  getComposePresentationBlockWidth,
  type ComposePresentationSlide,
} from './composePresentation';
import { getComposePresentationThemeSpec } from './composePresentationTheme';
import {
  resolveComposeMediaCaption,
  resolveComposeMediaInlineImage,
  stripComposeMediaText,
} from './composeMedia';

function sortBlocks(blocks: ComposeBlock[]): ComposeBlock[] {
  return buildComposeListRows(blocks).flatMap((row) => row.blocks);
}

function getComposeMediaExportParts(block: ComposeBlock): {
  imageSrc: string | null;
  caption: string;
  note: string;
} {
  return {
    imageSrc: resolveComposeMediaInlineImage(block.meta),
    caption: resolveComposeMediaCaption(block.meta),
    note: stripComposeMediaText(block.content),
  };
}

export interface ComposePresentationExportLabels {
  slide: string;
  slideContent: string;
  presenterNotes: string;
  noPresenterNotes: string;
}

export interface ComposePresentationHandoutHtmlOptions {
  themeId?: ComposePresentationThemeId | string | null;
}

function appendComposeMarkdownBlock(lines: string[], block: ComposeBlock): void {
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
    case 'media': {
      const media = getComposeMediaExportParts(block);
      if (media.imageSrc) {
        lines.push(`![image](${media.imageSrc})`);
      }
      if (media.caption) {
        lines.push(`_${media.caption}_`);
      }
      if (media.note) {
        lines.push(media.note);
      }
      lines.push('');
      break;
    }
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

function appendComposePlainTextBlock(lines: string[], block: ComposeBlock): void {
  if (block.block_type === 'separator') {
    lines.push('----------------', '');
    return;
  }

  if (block.block_type === 'media') {
    const media = getComposeMediaExportParts(block);
    if (media.imageSrc) {
      lines.push('[IMAGE]');
    }
    if (media.caption) {
      lines.push(media.caption);
    }
    if (media.note) {
      lines.push(media.note);
    }
    lines.push('');
    return;
  }

  lines.push(block.content || '', '');
}

function buildComposeHtmlBaseStyles(): string {
  return [
    'body{font-family:system-ui,-apple-system,sans-serif;max-width:800px;margin:2rem auto;padding:0 1rem;color:#222;line-height:1.6}',
    'pre{background:#f5f5f5;padding:1rem;overflow-x:auto;border:1px solid #ddd}',
    'blockquote{border-left:3px solid #666;padding-left:1rem;margin-left:0;color:#555}',
    'hr{border:none;border-top:2px solid #ddd;margin:1.5rem 0}',
  ].join('');
}

function renderComposeHtmlDocument(
  contentParts: string[],
  title?: string,
  options?: {
    bodyClassName?: string;
    extraStyles?: string;
  },
): string {
  const bodyClass = options?.bodyClassName ? ` class="${escapeHtmlAttr(options.bodyClassName)}"` : '';
  const styles = [buildComposeHtmlBaseStyles(), options?.extraStyles].filter(Boolean).join('\n');
  const parts: string[] = [
    '<!DOCTYPE html>',
    '<html><head><meta charset="utf-8">',
    `<title>${escapeHtml(title || 'Document')}</title>`,
    `<style>${styles}</style>`,
    `</head><body${bodyClass}>`,
  ];

  if (title) parts.push(`<h1>${escapeHtml(title)}</h1>`);

  parts.push(...contentParts);

  parts.push('</body></html>');
  return parts.join('\n');
}

function getComposePresentationHandoutCellBasis(
  slide: ComposePresentationSlide,
  block: ComposeBlock,
): string {
  return `${((getComposePresentationBlockWidth(block) / Math.max(slide.totalWidth, 1)) * 100).toFixed(2)}%`;
}

function buildComposePresentationHandoutStyles(
  themeId?: ComposePresentationThemeId | string | null,
): string {
  const theme = getComposePresentationThemeSpec(themeId);
  const colorScheme = theme.id === 'light' || theme.id === 'sepia' ? 'light' : 'dark';

  return [
    `:root{color-scheme:${colorScheme};}`,
    'body.compose-handout{max-width:1040px;margin:0 auto;padding:32px 28px;background:#'
      + `${theme.background};color:#${theme.text};font-family:"IBM Plex Sans",system-ui,-apple-system,sans-serif;line-height:1.5;}`,
    'body.compose-handout h1{margin:0 0 28px;font-size:30px;letter-spacing:0.06em;text-transform:uppercase;}',
    '.compose-handout-slide{margin:0 0 28px;padding:18px 20px;border:4px solid #'
      + `${theme.border};background:#${theme.surface};box-shadow:12px 12px 0 0 #${theme.border};break-inside:avoid-page;page-break-inside:avoid;}`,
    '.compose-handout-slide__meta{display:flex;justify-content:space-between;align-items:flex-end;gap:18px;margin-bottom:14px;padding-bottom:10px;border-bottom:4px solid #'
      + `${theme.border};}`,
    '.compose-handout-slide__eyebrow{display:block;font-size:11px;font-weight:700;letter-spacing:0.12em;text-transform:uppercase;color:#'
      + `${theme.muted};}`,
    `.compose-handout-slide__title{display:block;font-size:24px;font-weight:800;line-height:1.2;color:#${theme.text};}`,
    '.compose-handout-slide__summary{max-width:320px;font-size:12px;line-height:1.45;text-align:right;color:#'
      + `${theme.muted};}`,
    '.compose-handout-slide__frame{padding:16px;border:4px solid #'
      + `${theme.border};background:#${theme.background};}`,
    '.compose-handout-slide__grid{display:flex;gap:16px;align-items:stretch;}',
    '.compose-handout-slide__cell{min-width:0;display:flex;flex-direction:column;gap:12px;}',
    '.compose-handout-slide__cell > *{width:100%;}',
    '.compose-handout-slide__cell h2,.compose-handout-slide__cell h3,.compose-handout-slide__cell p{margin-top:0;}',
    `.compose-handout-slide__cell p,.compose-handout-slide__cell li,.compose-handout-slide__cell td,.compose-handout-slide__cell th{color:#${theme.text};}`,
    `.compose-handout-slide__cell a{color:#${theme.link};}`,
    `.compose-handout-slide__cell figure{margin:0;display:flex;flex-direction:column;gap:8px;}`,
    '.compose-handout-slide__cell img{display:block;width:100%;height:auto;max-height:340px;object-fit:cover;border:4px solid #'
      + `${theme.border};background:#${theme.surface};}`,
    `.compose-handout-slide__cell figcaption{font-size:12px;font-weight:700;color:#${theme.muted};}`,
    '.compose-handout-slide__cell pre{margin:0;padding:14px;border:4px solid #'
      + `${theme.border};background:#${theme.codeBackground};color:#${theme.text};white-space:pre-wrap;overflow:auto;}`,
    '.compose-handout-slide__cell blockquote{margin:0;padding-left:12px;border-left:4px solid #'
      + `${theme.accent};color:#${theme.text};}`,
    '.compose-handout-slide__cell hr{border:none;border-top:4px solid #'
      + `${theme.border};margin:10px 0;}`,
    '.compose-handout-slide__cell table{width:100%;border-collapse:collapse;}',
    '.compose-handout-slide__cell th,.compose-handout-slide__cell td{padding:8px 10px;border:2px solid #'
      + `${theme.border};text-align:left;vertical-align:top;}`,
    '.compose-handout-slide__notes{margin-top:16px;padding-top:12px;border-top:4px solid #'
      + `${theme.border};}`,
    `.compose-handout-slide__notes h3{margin:0 0 10px;font-size:12px;letter-spacing:0.12em;text-transform:uppercase;color:#${theme.muted};}`,
    `.compose-handout-slide__notes p{margin:0;color:#${theme.text};}`,
    `.compose-handout-slide__notes-empty{font-style:italic;color:#${theme.muted};}`,
    '@media (max-width: 960px){body.compose-handout{padding:20px;}',
    '.compose-handout-slide__meta{flex-direction:column;align-items:flex-start;}',
    '.compose-handout-slide__summary{text-align:left;max-width:none;}',
    '.compose-handout-slide__grid{flex-direction:column;}',
    '.compose-handout-slide__cell{flex-basis:auto !important;}}',
    '@media print{@page{size:A4 portrait;margin:14mm;}',
    'body.compose-handout{max-width:none;padding:0;background:#'
      + `${theme.background};-webkit-print-color-adjust:exact;print-color-adjust:exact;}`,
    '.compose-handout-slide{margin:0 0 12mm;box-shadow:none;}',
    '.compose-handout-slide:last-child{margin-bottom:0;}}',
  ].join('\n');
}

function renderComposeHtmlBlock(block: ComposeBlock): string {
  const content = escapeHtml(block.content || '');

  switch (block.block_type) {
    case 'heading':
      return `<h2>${content}</h2>`;
    case 'code':
      return `<pre><code>${content}</code></pre>`;
    case 'separator':
      return '<hr>';
    case 'link':
      return `<p><a href="${escapeHtmlAttr(sanitizeHref(block.content || ''))}">${content}</a></p>`;
    case 'image':
      return `<figure><img src="${escapeHtmlAttr(sanitizeImageSrc(block.content || ''))}" alt="image" style="max-width:100%"></figure>`;
    case 'media': {
      const media = getComposeMediaExportParts(block);
      const figureParts: string[] = [];
      const blockParts: string[] = [];
      if (media.imageSrc) {
        figureParts.push(
          `<img src="${escapeHtmlAttr(sanitizeImageSrc(media.imageSrc))}" alt="image" style="max-width:100%">`,
        );
      }
      if (media.caption) {
        figureParts.push(`<figcaption>${escapeHtml(media.caption)}</figcaption>`);
      }
      if (figureParts.length > 0) {
        blockParts.push(`<figure>${figureParts.join('')}</figure>`);
      }
      if (media.note) {
        blockParts.push(`<p>${escapeHtml(media.note).replace(/\n/g, '<br>')}</p>`);
      }
      return blockParts.join('');
    }
    case 'callout':
      return `<blockquote><strong>Note:</strong> ${content}</blockquote>`;
    default:
      return `<p>${content.replace(/\n/g, '<br>')}</p>`;
  }
}

export function blocksToMarkdown(blocks: ComposeBlock[], title?: string): string {
  const sorted = sortBlocks(blocks);
  const lines: string[] = [];
  if (title) lines.push(`# ${title}`, '', '');

  for (const block of sorted) {
    appendComposeMarkdownBlock(lines, block);
  }

  return lines.join('\n');
}

export function blocksToPlainText(blocks: ComposeBlock[], title?: string): string {
  const sorted = sortBlocks(blocks);
  const lines: string[] = [];
  if (title) lines.push(title.toUpperCase(), '='.repeat(title.length), '');

  for (const block of sorted) {
    appendComposePlainTextBlock(lines, block);
  }

  return lines.join('\n');
}

export function blocksToHtml(blocks: ComposeBlock[], title?: string): string {
  const sorted = sortBlocks(blocks);
  return renderComposeHtmlDocument(
    sorted.map((block) => renderComposeHtmlBlock(block)),
    title,
  );
}

export function presentationSlidesToPlainTextNotes(
  blocks: ComposeBlock[],
  title?: string,
  labels?: Partial<ComposePresentationExportLabels>,
): string {
  const slides = buildComposePresentationSlides(blocks);
  const mergedLabels: ComposePresentationExportLabels = {
    slide: labels?.slide || 'SLIDE',
    slideContent: labels?.slideContent || 'SLIDE CONTENT',
    presenterNotes: labels?.presenterNotes || 'PRESENTER NOTES',
    noPresenterNotes: labels?.noPresenterNotes || 'No presenter notes.',
  };
  const lines: string[] = [];

  if (title) {
    lines.push(title.toUpperCase(), '='.repeat(title.length), '');
  }

  slides.forEach((slide, index) => {
    lines.push(`${mergedLabels.slide} ${index + 1} — ${slide.label}`, '-'.repeat(32));
    if (slide.presenterNotes) {
      lines.push(slide.presenterNotes, '');
    } else {
      lines.push(mergedLabels.noPresenterNotes, '');
    }
  });

  return lines.join('\n');
}

export function presentationSlidesToMarkdownHandout(
  blocks: ComposeBlock[],
  title?: string,
  labels?: Partial<ComposePresentationExportLabels>,
): string {
  const slides = buildComposePresentationSlides(blocks);
  const mergedLabels: ComposePresentationExportLabels = {
    slide: labels?.slide || 'Slide',
    slideContent: labels?.slideContent || 'Slide Content',
    presenterNotes: labels?.presenterNotes || 'Presenter Notes',
    noPresenterNotes: labels?.noPresenterNotes || 'No presenter notes.',
  };
  const lines: string[] = [];

  if (title) {
    lines.push(`# ${title}`, '', '');
  }

  slides.forEach((slide, index) => {
    lines.push(`## ${mergedLabels.slide} ${index + 1} — ${slide.label}`, '');
    lines.push(`### ${mergedLabels.slideContent}`, '');
    slide.blocks.forEach((block) => appendComposeMarkdownBlock(lines, block));
    lines.push(`### ${mergedLabels.presenterNotes}`, '');
    lines.push(slide.presenterNotes || `_${mergedLabels.noPresenterNotes}_`, '');
  });

  return lines.join('\n');
}

export function presentationSlidesToHtmlHandout(
  blocks: ComposeBlock[],
  title?: string,
  labels?: Partial<ComposePresentationExportLabels>,
  options?: ComposePresentationHandoutHtmlOptions,
): string {
  const slides = buildComposePresentationSlides(blocks);
  const mergedLabels: ComposePresentationExportLabels = {
    slide: labels?.slide || 'Slide',
    slideContent: labels?.slideContent || 'Slide Content',
    presenterNotes: labels?.presenterNotes || 'Presenter Notes',
    noPresenterNotes: labels?.noPresenterNotes || 'No presenter notes.',
  };

  const contentParts = slides.map((slide, index) => {
    const slideContent = slide.blocks.map((block) => {
      const blockTypeClass = `compose-handout-slide__cell--${escapeHtmlAttr(block.block_type)}`;
      return [
        `<div class="compose-handout-slide__cell ${blockTypeClass}" style="flex-basis:${getComposePresentationHandoutCellBasis(slide, block)}">`,
        renderComposeHtmlBlock(block),
        '</div>',
      ].join('\n');
    }).join('\n');
    const notesHtml = slide.presenterNotes
      ? `<p>${escapeHtml(slide.presenterNotes).replace(/\n/g, '<br>')}</p>`
      : `<p class="compose-handout-slide__notes-empty">${escapeHtml(mergedLabels.noPresenterNotes)}</p>`;

    return [
      `<section class="compose-handout-slide">`,
      '<div class="compose-handout-slide__meta">',
      '<div>',
      `<span class="compose-handout-slide__eyebrow">${escapeHtml(mergedLabels.slide)} ${index + 1}</span>`,
      `<span class="compose-handout-slide__title">${escapeHtml(slide.label)}</span>`,
      '</div>',
      slide.summary
        ? `<div class="compose-handout-slide__summary">${escapeHtml(slide.summary)}</div>`
        : '',
      '</div>',
      `<h3>${escapeHtml(mergedLabels.slideContent)}</h3>`,
      `<div class="compose-handout-slide__frame"><div class="compose-handout-slide__grid">${slideContent}</div></div>`,
      `<div class="compose-handout-slide__notes"><h3>${escapeHtml(mergedLabels.presenterNotes)}</h3>${notesHtml}</div>`,
      `</section>`,
    ].join('\n');
  });

  return renderComposeHtmlDocument(contentParts, title, {
    bodyClassName: 'compose-handout',
    extraStyles: buildComposePresentationHandoutStyles(options?.themeId),
  });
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

export async function printHtmlDocument(content: string): Promise<void> {
  const iframe = document.createElement('iframe');
  iframe.setAttribute('aria-hidden', 'true');
  iframe.style.position = 'fixed';
  iframe.style.right = '0';
  iframe.style.bottom = '0';
  iframe.style.width = '1px';
  iframe.style.height = '1px';
  iframe.style.border = '0';
  iframe.style.visibility = 'hidden';
  document.body.appendChild(iframe);

  await new Promise<void>((resolve, reject) => {
    let settled = false;

    const cleanup = () => {
      window.setTimeout(() => {
        iframe.remove();
      }, 1500);
    };

    const finish = () => {
      if (settled) {
        return;
      }
      settled = true;
      cleanup();
      resolve();
    };

    const fail = (error: unknown) => {
      if (settled) {
        return;
      }
      settled = true;
      cleanup();
      reject(error instanceof Error ? error : new Error('Unable to print HTML document.'));
    };

    iframe.onload = () => {
      const printWindow = iframe.contentWindow;
      if (!printWindow) {
        fail(new Error('Print frame is unavailable.'));
        return;
      }

      try {
        printWindow.addEventListener('afterprint', finish, { once: true });
        printWindow.focus();
        window.setTimeout(() => {
          try {
            printWindow.print();
            window.setTimeout(finish, 1200);
          } catch (error) {
            fail(error);
          }
        }, 180);
      } catch (error) {
        fail(error);
      }
    };

    iframe.srcdoc = content;
  });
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
        case 'media': {
          const media = getComposeMediaExportParts(block);
          const pieces: string[] = [];
          if (media.imageSrc || media.caption) {
            const figureParts: string[] = [];
            if (media.imageSrc) {
              figureParts.push(
                `<img src="${escapeHtmlAttr(sanitizeImageSrc(media.imageSrc))}" alt="image" style="max-width:100%">`,
              );
            }
            if (media.caption) {
              figureParts.push(`<figcaption>${escapeHtml(media.caption)}</figcaption>`);
            }
            pieces.push(`<figure>${figureParts.join('')}</figure>`);
          }
          if (media.note) {
            pieces.push(`<p>${escapeHtml(media.note).replace(/\n/g, '<br/>')}</p>`);
          }
          return pieces.join('');
        }
        case 'separator':
          return '<hr/>';
        default:
          return `<p>${content.replace(/\n/g, '<br/>')}</p>`;
      }
    })
    .join('\n');

  const plainText = sorted.map((block) => {
    if (block.block_type !== 'media') {
      return block.content || '';
    }

    const media = getComposeMediaExportParts(block);
    return [
      media.imageSrc ? '[IMAGE]' : '',
      media.caption,
      media.note,
    ].filter(Boolean).join('\n');
  }).join('\n\n');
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
