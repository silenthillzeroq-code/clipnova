import { describe, expect, it } from 'vitest';

import { buildNoteExportHtml } from '../../lib/noteExport';

describe('noteExport', () => {
  it('escapes the title in both <title> and <h1>', () => {
    const html = buildNoteExportHtml('<script>alert("x")</script>', '<p>Body</p>');

    expect(html).toContain('<title>&lt;script&gt;alert(&quot;x&quot;)&lt;/script&gt;</title>');
    expect(html).toContain('<h1>&lt;script&gt;alert(&quot;x&quot;)&lt;/script&gt;</h1>');
    expect(html).not.toContain('<h1><script>');
  });
});
