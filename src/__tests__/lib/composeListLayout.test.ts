import { describe, expect, it } from 'vitest';
import type { ComposeBlock } from '../../lib/types';
import {
  buildComposeListRows,
  cloneComposeListRows,
  COMPOSE_LIST_COLUMN_STEP,
  COMPOSE_LIST_ROW_STEP,
  equalizeComposeRowWidths,
  moveComposeBlockInRows,
  moveComposeRow,
  reflowComposeListRows,
} from '../../lib/composeListLayout';

function makeBlock(overrides: Partial<ComposeBlock> = {}): ComposeBlock {
  return {
    id: 'block-1',
    document_id: 'doc-1',
    block_type: 'text',
    content: 'Hello',
    meta: null,
    x: 0,
    y: 0,
    width: 320,
    height: 120,
    sort_order: 0,
    source_clip_id: null,
    pinned_clip_ids: null,
    created_at: '2026-03-20T00:00:00Z',
    updated_at: '2026-03-20T00:00:00Z',
    ...overrides,
  };
}

describe('composeListLayout', () => {
  it('cloneComposeListRows returns detached row copies', () => {
    const rows = buildComposeListRows([
      makeBlock({ id: 'a', x: 0, y: 0 }),
      makeBlock({ id: 'b', x: COMPOSE_LIST_COLUMN_STEP, y: 0 }),
    ]);

    const cloned = cloneComposeListRows(rows);
    cloned[0][0].content = 'Changed';

    expect(rows[0].blocks[0].content).toBe('Hello');
  });

  it('equalizeComposeRowWidths balances widths across a multi-block row', () => {
    const balanced = equalizeComposeRowWidths([
      makeBlock({ id: 'a', width: 300 }),
      makeBlock({ id: 'b', width: 500 }),
      makeBlock({ id: 'c', width: 400 }),
    ]);

    expect(new Set(balanced.map((block) => block.width))).toEqual(new Set([400]));
  });

  it('reflowComposeListRows rewrites row and column coordinates after balancing', () => {
    const rows = [
      equalizeComposeRowWidths([
        makeBlock({ id: 'a', width: 280 }),
        makeBlock({ id: 'b', width: 360 }),
      ]),
      [makeBlock({ id: 'c', y: COMPOSE_LIST_ROW_STEP, width: 900 })],
    ];

    const reflowed = reflowComposeListRows(rows);

    expect(reflowed.map((block) => [block.id, block.x, block.y, block.sort_order])).toEqual([
      ['a', 0, 0, 0],
      ['b', COMPOSE_LIST_COLUMN_STEP, 0, 1],
      ['c', 0, COMPOSE_LIST_ROW_STEP, 2],
    ]);
  });

  it('moveComposeBlockInRows moves a block horizontally across row boundaries', () => {
    const moved = moveComposeBlockInRows(
      [
        [makeBlock({ id: 'a' }), makeBlock({ id: 'b', x: COMPOSE_LIST_COLUMN_STEP })],
        [makeBlock({ id: 'c', y: COMPOSE_LIST_ROW_STEP })],
      ],
      'c',
      'left',
    );

    expect(moved.map((row) => row.map((block) => block.id))).toEqual([
      ['a', 'b', 'c'],
    ]);
  });

  it('moveComposeBlockInRows moves a block vertically into the closest column slot', () => {
    const moved = moveComposeBlockInRows(
      [
        [makeBlock({ id: 'a' }), makeBlock({ id: 'b', x: COMPOSE_LIST_COLUMN_STEP })],
        [makeBlock({ id: 'c', y: COMPOSE_LIST_ROW_STEP })],
      ],
      'b',
      'down',
    );

    expect(moved.map((row) => row.map((block) => block.id))).toEqual([
      ['a'],
      ['c', 'b'],
    ]);
  });

  it('moveComposeRow swaps rows up and down without mutating the source rows', () => {
    const sourceRows = [
      [makeBlock({ id: 'a' })],
      [makeBlock({ id: 'b', y: COMPOSE_LIST_ROW_STEP })],
      [makeBlock({ id: 'c', y: COMPOSE_LIST_ROW_STEP * 2 })],
    ];

    const movedUp = moveComposeRow(sourceRows, 2, 'up');
    const movedDown = moveComposeRow(sourceRows, 0, 'down');

    expect(movedUp.map((row) => row.map((block) => block.id))).toEqual([
      ['a'],
      ['c'],
      ['b'],
    ]);
    expect(movedDown.map((row) => row.map((block) => block.id))).toEqual([
      ['b'],
      ['a'],
      ['c'],
    ]);
    expect(sourceRows.map((row) => row.map((block) => block.id))).toEqual([
      ['a'],
      ['b'],
      ['c'],
    ]);
  });
});
