import { describe, expect, it } from 'vitest';

import { buildComposeRowTemplateSpecs } from '../../lib/composeRowTemplates';

const labels = {
  pros: 'PROS',
  cons: 'CONS',
  checklist: 'CHECKLIST',
  notes: 'NOTES',
  actions: 'ACTIONS',
  followUp: 'FOLLOW-UP',
};

describe('buildComposeRowTemplateSpecs', () => {
  it('builds a comparison row with two callout columns', () => {
    const specs = buildComposeRowTemplateSpecs('comparison', labels);

    expect(specs).toHaveLength(2);
    expect(specs.map((entry) => entry.blockType)).toEqual(['callout', 'callout']);
    expect(specs.map((entry) => entry.width)).toEqual([460, 460]);
    expect(specs[0].content).toContain('PROS');
    expect(specs[0].content).toContain('- ');
    expect(specs[1].content).toContain('CONS');
  });

  it('builds a checklist row as a single full-width text block', () => {
    const specs = buildComposeRowTemplateSpecs('checklist', labels);

    expect(specs).toHaveLength(1);
    expect(specs[0]).toMatchObject({
      blockType: 'text',
      width: 860,
    });
    expect(specs[0].content).toContain('[ ]');
    expect(specs[0].content).toContain('CHECKLIST');
  });

  it('builds a notes grid row with three text columns', () => {
    const specs = buildComposeRowTemplateSpecs('notes_grid', labels);

    expect(specs).toHaveLength(3);
    expect(specs.map((entry) => entry.blockType)).toEqual(['text', 'text', 'text']);
    expect(specs.map((entry) => entry.width)).toEqual([300, 300, 300]);
    expect(specs[0].content).toContain('NOTES');
    expect(specs[1].content).toContain('ACTIONS');
    expect(specs[1].content).toContain('- ');
    expect(specs[2].content).toContain('FOLLOW-UP');
  });
});
