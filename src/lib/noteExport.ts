function escapeHtml(value: string): string {
  return value
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

export function buildNoteExportHtml(title: string, bodyHtml: string): string {
  const safeTitle = escapeHtml(title || 'Note');

  return `<!DOCTYPE html><html><head><meta charset="utf-8"><title>${safeTitle}</title>
<style>body{font-family:system-ui;max-width:800px;margin:2rem auto;padding:0 1rem;line-height:1.6}</style>
</head><body><h1>${safeTitle}</h1>${bodyHtml}</body></html>`;
}
