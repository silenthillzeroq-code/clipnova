import type { ComposeBlock } from './types';

export interface ComposeListRow {
  key: number;
  blocks: ComposeBlock[];
}

export interface ComposeListDropTarget {
  kind: 'row' | 'cell';
  rowIndex: number;
  columnIndex?: number;
}

export const COMPOSE_LIST_ROW_STEP = 1000;
export const COMPOSE_LIST_COLUMN_STEP = 1000;
export const COMPOSE_LIST_GROUP_THRESHOLD = 80;

export function getDefaultComposeBlockWidth(blockType: string): number {
  switch (blockType) {
    case 'heading':
    case 'separator':
      return 860;
    case 'table':
      return 540;
    case 'code':
      return 460;
    case 'media':
      return 440;
    case 'image':
    case 'chart':
      return 360;
    case 'callout':
      return 340;
    case 'link':
      return 300;
    case 'equation':
      return 320;
    default:
      return 320;
  }
}

export function buildComposeListRows(
  blocks: ComposeBlock[],
  threshold = COMPOSE_LIST_GROUP_THRESHOLD,
): ComposeListRow[] {
  if (blocks.length === 0) {
    return [];
  }

  const sorted = [...blocks].sort((a, b) => {
    const rowA = Math.round(a.y / COMPOSE_LIST_ROW_STEP);
    const rowB = Math.round(b.y / COMPOSE_LIST_ROW_STEP);

    if (rowA !== rowB) {
      return rowA - rowB;
    }

    if (Math.abs(a.y - b.y) > threshold) {
      return a.y - b.y;
    }

    if (a.x !== b.x) {
      return a.x - b.x;
    }

    return a.sort_order - b.sort_order;
  });

  const rows: ComposeListRow[] = [];
  let currentRowBlocks: ComposeBlock[] = [sorted[0]];
  let currentRowY = sorted[0].y;

  for (let index = 1; index < sorted.length; index += 1) {
    const block = sorted[index];
    if (Math.abs(block.y - currentRowY) <= threshold) {
      currentRowBlocks.push(block);
      continue;
    }

    rows.push({
      key: currentRowY,
      blocks: currentRowBlocks.sort((a, b) => a.x - b.x || a.sort_order - b.sort_order),
    });
    currentRowBlocks = [block];
    currentRowY = block.y;
  }

  rows.push({
    key: currentRowY,
    blocks: currentRowBlocks.sort((a, b) => a.x - b.x || a.sort_order - b.sort_order),
  });

  return rows;
}

export function reflowComposeListRows(rows: ComposeBlock[][]): ComposeBlock[] {
  let sortOrder = 0;

  return rows
    .filter((row) => row.length > 0)
    .flatMap((row, rowIndex) =>
      row.map((block, columnIndex) => ({
        ...block,
        x: columnIndex * COMPOSE_LIST_COLUMN_STEP,
        y: rowIndex * COMPOSE_LIST_ROW_STEP,
        width: block.width || getDefaultComposeBlockWidth(block.block_type),
        sort_order: sortOrder++,
      })),
    );
}

export function normalizeComposeBlocks(blocks: ComposeBlock[]): ComposeBlock[] {
  return reflowComposeListRows(cloneComposeListRows(buildComposeListRows(blocks)));
}

export function cloneComposeListRows(rows: ComposeListRow[]): ComposeBlock[][] {
  return rows.map((row) => row.blocks.map((block) => ({ ...block })));
}

export function insertComposeBlocksIntoRows(
  rows: ComposeBlock[][],
  target: ComposeListDropTarget,
  insertBlocks: ComposeBlock[],
): ComposeBlock[][] {
  const nextRows = rows.map((row) => row.map((block) => ({ ...block })));

  if (insertBlocks.length === 0) {
    return nextRows;
  }

  if (target.kind === 'row') {
    nextRows.splice(target.rowIndex, 0, insertBlocks.map((block) => ({ ...block })));
    return nextRows;
  }

  const rowIndex = Math.max(0, Math.min(target.rowIndex, nextRows.length - 1));
  if (!nextRows[rowIndex]) {
    nextRows[rowIndex] = [];
  }

  const insertIndex = Math.max(
    0,
    Math.min(target.columnIndex ?? nextRows[rowIndex].length, nextRows[rowIndex].length),
  );
  nextRows[rowIndex].splice(insertIndex, 0, ...insertBlocks.map((block) => ({ ...block })));
  return nextRows;
}

export function moveComposeBlockInRows(
  rows: ComposeBlock[][],
  blockId: string,
  direction: 'left' | 'right' | 'up' | 'down',
): ComposeBlock[][] {
  const nextRows = rows.map((row) => row.map((block) => ({ ...block })));
  let sourceRowIndex = -1;
  let sourceColumnIndex = -1;

  for (let rowIndex = 0; rowIndex < nextRows.length; rowIndex += 1) {
    const columnIndex = nextRows[rowIndex].findIndex((block) => block.id === blockId);
    if (columnIndex >= 0) {
      sourceRowIndex = rowIndex;
      sourceColumnIndex = columnIndex;
      break;
    }
  }

  if (sourceRowIndex < 0 || sourceColumnIndex < 0) {
    return nextRows;
  }

  const sourceRow = nextRows[sourceRowIndex];
  const sourceRowLength = sourceRow.length;
  const [movingBlock] = sourceRow.splice(sourceColumnIndex, 1);

  if (!movingBlock) {
    return nextRows;
  }

  switch (direction) {
    case 'left':
      if (sourceColumnIndex > 0) {
        sourceRow.splice(sourceColumnIndex - 1, 0, movingBlock);
      } else if (sourceRowIndex > 0) {
        nextRows[sourceRowIndex - 1].push(movingBlock);
      } else {
        sourceRow.unshift(movingBlock);
      }
      break;
    case 'right':
      if (sourceColumnIndex < sourceRowLength - 1) {
        sourceRow.splice(sourceColumnIndex + 1, 0, movingBlock);
      } else if (sourceRowIndex < nextRows.length - 1) {
        nextRows[sourceRowIndex + 1].unshift(movingBlock);
      } else {
        sourceRow.push(movingBlock);
      }
      break;
    case 'up':
      if (sourceRowIndex > 0) {
        const targetRow = nextRows[sourceRowIndex - 1];
        targetRow.splice(Math.min(sourceColumnIndex, targetRow.length), 0, movingBlock);
      } else {
        sourceRow.splice(sourceColumnIndex, 0, movingBlock);
      }
      break;
    case 'down':
      if (sourceRowIndex < nextRows.length - 1) {
        const targetRow = nextRows[sourceRowIndex + 1];
        targetRow.splice(Math.min(sourceColumnIndex, targetRow.length), 0, movingBlock);
      } else {
        sourceRow.push(movingBlock);
      }
      break;
  }

  return nextRows.filter((row) => row.length > 0);
}

export function moveComposeRow(
  rows: ComposeBlock[][],
  rowIndex: number,
  direction: 'up' | 'down',
): ComposeBlock[][] {
  if (rowIndex < 0 || rowIndex >= rows.length) {
    return rows.map((row) => row.map((block) => ({ ...block })));
  }

  const targetIndex = direction === 'up' ? rowIndex - 1 : rowIndex + 1;
  if (targetIndex < 0 || targetIndex >= rows.length) {
    return rows.map((row) => row.map((block) => ({ ...block })));
  }

  const nextRows = rows.map((row) => row.map((block) => ({ ...block })));
  const [row] = nextRows.splice(rowIndex, 1);
  nextRows.splice(targetIndex, 0, row);
  return nextRows;
}

export function equalizeComposeRowWidths(
  row: ComposeBlock[],
  minWidth = 240,
): ComposeBlock[] {
  if (row.length <= 1) {
    return row.map((block) => ({ ...block }));
  }

  const totalWidth = row.reduce((sum, block) => {
    const blockWidth = block.width || getDefaultComposeBlockWidth(block.block_type);
    return sum + Math.max(minWidth, blockWidth);
  }, 0);

  const balancedWidth = Math.max(minWidth, Math.floor(totalWidth / row.length));

  return row.map((block) => ({
    ...block,
    width: balancedWidth,
  }));
}
