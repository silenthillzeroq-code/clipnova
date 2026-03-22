import { Fragment, useCallback, useEffect, useMemo, useState } from 'react';
import { useTranslation } from 'react-i18next';
import {
  IconArrowDown,
  IconArrowUp,
  IconCode2,
  IconColumns,
  IconCopy,
  IconHeading1,
  IconLayers,
  IconMinus,
  IconPlus,
  IconTable,
  IconWarning,
} from '../common/BrutalIcons';
import { ComposeBlock } from './ComposeBlock';
import { BlockSearch } from './BlockSearch';
import { useComposeStore } from '../../store/composeStore';
import { useDragClipStore } from '../../store/dragClipStore';
import {
  buildComposeListRows,
  cloneComposeListRows,
  equalizeComposeRowWidths,
  getDefaultComposeBlockWidth,
  moveComposeBlockInRows,
  moveComposeRow,
  reflowComposeListRows,
  type ComposeListDropTarget,
} from '../../lib/composeListLayout';
import type { Clip, ComposeBlock as ComposeBlockType } from '../../lib/types';
import './ComposeBuilder.css';

interface ComposeGeneratedBlockSpec {
  blockType: string;
  content: string | null;
  meta?: string | null;
  sourceClipId?: string | null;
  width?: number;
  height?: number;
  pinnedClipIds?: string | null;
}

function getComposeDefaultContent(
  blockType: string,
  untitledLabel: string,
): string | null {
  switch (blockType) {
    case 'text':
    case 'code':
    case 'table':
    case 'callout':
      return '';
    case 'heading':
      return untitledLabel;
    case 'separator':
      return null;
    case 'equation':
      return 'E = mc^2';
    case 'chart':
      return 'A,10\nB,20\nC,15\nD,25';
    default:
      return '';
  }
}

function isSameTarget(a: ComposeListDropTarget | null, b: ComposeListDropTarget): boolean {
  if (!a) {
    return false;
  }

  return a.kind === b.kind && a.rowIndex === b.rowIndex && a.columnIndex === b.columnIndex;
}

function serializeComposeRowIds(rows: ComposeBlockType[][]): string {
  return JSON.stringify(rows.map((row) => row.map((block) => block.id)));
}

function buildComposePresetSpecs(
  columns: number,
  blockType: string,
  untitledLabel: string,
): ComposeGeneratedBlockSpec[] {
  return Array.from({ length: columns }, () => ({
    blockType,
    content: getComposeDefaultContent(blockType, untitledLabel),
    width:
      columns === 1
        ? getDefaultComposeBlockWidth(blockType)
        : Math.max(240, Math.floor(960 / columns)),
  }));
}

export function ComposeBuilder() {
  const { t } = useTranslation();

  const activeDocument = useComposeStore((s) => s.activeDocument);
  const blocks = useComposeStore((s) => s.blocks);
  const selectedBlockId = useComposeStore((s) => s.selectedBlockId);
  const applyListLayout = useComposeStore((s) => s.applyListLayout);
  const insertBlocksAtTarget = useComposeStore((s) => s.insertBlocksAtTarget);
  const deleteBlock = useComposeStore((s) => s.deleteBlock);
  const selectBlock = useComposeStore((s) => s.selectBlock);
  const setExpandBlockId = useComposeStore((s) => s.setExpandBlockId);
  const pushUndo = useComposeStore((s) => s.pushUndo);
  const undo = useComposeStore((s) => s.undo);
  const redo = useComposeStore((s) => s.redo);

  const isClipDragActive = useDragClipStore((s) => s.isDragging);

  const [showSearch, setShowSearch] = useState(false);
  const [showSearchReplace, setShowSearchReplace] = useState(false);
  const [draggingBlockId, setDraggingBlockId] = useState<string | null>(null);
  const [dropTarget, setDropTarget] = useState<ComposeListDropTarget | null>(null);

  const rows = useMemo(() => buildComposeListRows(blocks), [blocks]);
  const orderedBlocks = useMemo(() => rows.flatMap((row) => row.blocks), [rows]);

  const scrollSelectedBlockIntoView = useCallback((blockId: string) => {
    window.requestAnimationFrame(() => {
      document.getElementById(`compose-block-${blockId}`)?.scrollIntoView({
        behavior: 'smooth',
        block: 'center',
        inline: 'nearest',
      });
    });
  }, []);

  const createBlocksAtTarget = useCallback(
    async (
      target: ComposeListDropTarget,
      specs: ComposeGeneratedBlockSpec[],
      selectedId?: string | null,
    ) => {
      if (specs.length === 0) {
        return [];
      }

      return insertBlocksAtTarget(
        target,
        specs.map((spec) => ({
          blockType: spec.blockType,
          content: spec.content,
          meta: spec.meta,
          sourceClipId: spec.sourceClipId ?? null,
          width: spec.width ?? getDefaultComposeBlockWidth(spec.blockType),
          height: spec.height,
          pinnedClipIds: spec.pinnedClipIds ?? null,
        })),
        selectedId,
      );
    },
    [insertBlocksAtTarget],
  );

  const moveBlockToTarget = useCallback(
    async (blockId: string, target: ComposeListDropTarget) => {
      const nextRows = cloneComposeListRows(rows);
      let sourceRowIndex = -1;
      let sourceColumnIndex = -1;
      let movingBlock: ComposeBlockType | null = null;

      for (let rowIndex = 0; rowIndex < nextRows.length; rowIndex += 1) {
        const columnIndex = nextRows[rowIndex].findIndex((block) => block.id === blockId);
        if (columnIndex >= 0) {
          movingBlock = nextRows[rowIndex][columnIndex];
          sourceRowIndex = rowIndex;
          sourceColumnIndex = columnIndex;
          nextRows[rowIndex].splice(columnIndex, 1);
          break;
        }
      }

      if (!movingBlock) {
        return;
      }

      const adjustedTarget = { ...target };
      if (nextRows[sourceRowIndex]?.length === 0) {
        nextRows.splice(sourceRowIndex, 1);
        if (sourceRowIndex < adjustedTarget.rowIndex) {
          adjustedTarget.rowIndex -= 1;
        }
      }

      if (adjustedTarget.kind === 'row') {
        nextRows.splice(adjustedTarget.rowIndex, 0, [movingBlock]);
      } else {
        const rowIndex = Math.max(0, Math.min(adjustedTarget.rowIndex, nextRows.length - 1));
        if (!nextRows[rowIndex]) {
          nextRows[rowIndex] = [];
        }

        let insertIndex = adjustedTarget.columnIndex ?? nextRows[rowIndex].length;
        if (sourceRowIndex === adjustedTarget.rowIndex && sourceColumnIndex < insertIndex) {
          insertIndex -= 1;
        }

        insertIndex = Math.max(0, Math.min(insertIndex, nextRows[rowIndex].length));
        nextRows[rowIndex].splice(insertIndex, 0, movingBlock);
      }

      pushUndo();
      await applyListLayout(reflowComposeListRows(nextRows), blockId);
    },
    [applyListLayout, pushUndo, rows],
  );

  const insertClipsAtTarget = useCallback(
    async (target: ComposeListDropTarget, clips: Clip[]) => {
      if (clips.length === 0) {
        return;
      }

      pushUndo();
      await createBlocksAtTarget(
        target,
        clips.map((clip) => ({
          blockType: clip.content_type ?? 'text',
          content: clip.content ?? '',
          sourceClipId: clip.id,
        })),
      );
    },
    [createBlocksAtTarget, pushUndo],
  );

  const duplicateSelectedBlock = useCallback(async () => {
    if (!selectedBlockId) {
      return;
    }

    const sourceBlock = orderedBlocks.find((block) => block.id === selectedBlockId);
    if (!sourceBlock) {
      return;
    }

    pushUndo();
    const rowIndex = rows.findIndex((row) => row.blocks.some((block) => block.id === sourceBlock.id));
    if (rowIndex < 0) {
      return;
    }

    const columnIndex = rows[rowIndex].blocks.findIndex((block) => block.id === sourceBlock.id);
    await insertBlocksAtTarget(
      { kind: 'cell', rowIndex, columnIndex: columnIndex + 1 },
      [
        {
          blockType: sourceBlock.block_type,
          content: sourceBlock.content,
          meta: sourceBlock.meta,
          sourceClipId: sourceBlock.source_clip_id ?? null,
          width: sourceBlock.width ?? getDefaultComposeBlockWidth(sourceBlock.block_type),
          height: sourceBlock.height,
          pinnedClipIds: sourceBlock.pinned_clip_ids ?? null,
        },
      ],
    );
  }, [insertBlocksAtTarget, orderedBlocks, pushUndo, rows, selectedBlockId]);

  const appendBlockToRow = useCallback(
    async (rowIndex: number, blockType: string) => {
      const row = rows[rowIndex];
      if (!row) {
        return;
      }

      pushUndo();
      await createBlocksAtTarget(
        {
          kind: 'cell',
          rowIndex,
          columnIndex: row.blocks.length,
        },
        [
          {
            blockType,
            content: getComposeDefaultContent(blockType, t('compose.untitled')),
          },
        ],
      );
    },
    [createBlocksAtTarget, pushUndo, rows, t],
  );

  const insertPresetRow = useCallback(
    async (
      rowIndex: number,
      position: 'above' | 'below',
      columns = 1,
      blockType = 'text',
    ) => {
      pushUndo();
      await createBlocksAtTarget(
        {
          kind: 'row',
          rowIndex: position === 'above' ? rowIndex : rowIndex + 1,
        },
        buildComposePresetSpecs(columns, blockType, t('compose.untitled')),
      );
    },
    [createBlocksAtTarget, pushUndo, t],
  );

  const insertSeparatorBelowRow = useCallback(
    async (rowIndex: number) => {
      pushUndo();
      await createBlocksAtTarget(
        { kind: 'row', rowIndex: rowIndex + 1 },
        [
          {
            blockType: 'separator',
            content: null,
            width: getDefaultComposeBlockWidth('separator'),
          },
        ],
      );
    },
    [createBlocksAtTarget, pushUndo],
  );

  const duplicateRow = useCallback(
    async (rowIndex: number) => {
      const row = rows[rowIndex];
      if (!row || row.blocks.length === 0) {
        return;
      }

      pushUndo();
      await createBlocksAtTarget(
        { kind: 'row', rowIndex: rowIndex + 1 },
        row.blocks.map((entry) => ({
          blockType: entry.block_type,
          content: entry.content,
          meta: entry.meta,
          sourceClipId: entry.source_clip_id,
          width: entry.width,
          height: entry.height,
          pinnedClipIds: entry.pinned_clip_ids,
        })),
      );
    },
    [createBlocksAtTarget, pushUndo, rows],
  );

  const equalizeRow = useCallback(
    async (rowIndex: number) => {
      const nextRows = cloneComposeListRows(rows);
      const row = nextRows[rowIndex];
      if (!row || row.length <= 1) {
        return;
      }

      nextRows[rowIndex] = equalizeComposeRowWidths(row);
      pushUndo();
      await applyListLayout(reflowComposeListRows(nextRows), selectedBlockId);
    },
    [applyListLayout, pushUndo, rows, selectedBlockId],
  );

  const moveSelectedBlockByDirection = useCallback(
    async (direction: 'left' | 'right' | 'up' | 'down') => {
      if (!selectedBlockId) {
        return;
      }

      const sourceRows = cloneComposeListRows(rows);
      const nextRows = moveComposeBlockInRows(sourceRows, selectedBlockId, direction);

      if (serializeComposeRowIds(sourceRows) === serializeComposeRowIds(nextRows)) {
        return;
      }

      pushUndo();
      await applyListLayout(reflowComposeListRows(nextRows), selectedBlockId);
      scrollSelectedBlockIntoView(selectedBlockId);
    },
    [applyListLayout, pushUndo, rows, scrollSelectedBlockIntoView, selectedBlockId],
  );

  const moveSelectedRowByDirection = useCallback(
    async (direction: 'up' | 'down') => {
      if (!selectedBlockId) {
        return;
      }

      const selectedRowIndex = rows.findIndex((row) =>
        row.blocks.some((block) => block.id === selectedBlockId),
      );
      if (selectedRowIndex < 0) {
        return;
      }

      const sourceRows = cloneComposeListRows(rows);
      const nextRows = moveComposeRow(sourceRows, selectedRowIndex, direction);
      if (serializeComposeRowIds(sourceRows) === serializeComposeRowIds(nextRows)) {
        return;
      }

      pushUndo();
      await applyListLayout(reflowComposeListRows(nextRows), selectedBlockId);
      scrollSelectedBlockIntoView(selectedBlockId);
    },
    [applyListLayout, pushUndo, rows, scrollSelectedBlockIntoView, selectedBlockId],
  );

  const moveRowByIndex = useCallback(
    async (rowIndex: number, direction: 'up' | 'down') => {
      const row = rows[rowIndex];
      if (!row || row.blocks.length === 0) {
        return;
      }

      const selectedRowId = row.blocks[0]?.id ?? null;
      if (!selectedRowId) {
        return;
      }

      const sourceRows = cloneComposeListRows(rows);
      const nextRows = moveComposeRow(sourceRows, rowIndex, direction);
      if (serializeComposeRowIds(sourceRows) === serializeComposeRowIds(nextRows)) {
        return;
      }

      pushUndo();
      await applyListLayout(reflowComposeListRows(nextRows), selectedRowId);
      scrollSelectedBlockIntoView(selectedRowId);
    },
    [applyListLayout, pushUndo, rows, scrollSelectedBlockIntoView],
  );

  useEffect(() => {
    if (!isClipDragActive && !draggingBlockId) {
      setDropTarget(null);
    }
  }, [draggingBlockId, isClipDragActive]);

  useEffect(() => {
    const handleMouseUp = () => {
      const dragStore = useDragClipStore.getState();
      if (!dragStore.isDragging) {
        return;
      }

      if (!dropTarget || !activeDocument) {
        dragStore.cancelDrag();
        setDropTarget(null);
        return;
      }

      const clips = dragStore.endDrag() as Clip[];
      void insertClipsAtTarget(dropTarget, clips).finally(() => {
        setDropTarget(null);
      });
    };

    window.addEventListener('mouseup', handleMouseUp);
    return () => window.removeEventListener('mouseup', handleMouseUp);
  }, [activeDocument, dropTarget, insertClipsAtTarget]);

  useEffect(() => {
    const handleKeyDown = (event: KeyboardEvent) => {
      const target = event.target as HTMLElement;
      if (target?.tagName === 'INPUT' || target?.tagName === 'TEXTAREA' || target?.isContentEditable) {
        return;
      }

      if ((event.key === 'Delete' || event.key === 'Backspace') && selectedBlockId) {
        void deleteBlock(selectedBlockId);
        return;
      }

      if (event.key === 'Escape') {
        if (showSearch) {
          setShowSearch(false);
          setShowSearchReplace(false);
        } else {
          selectBlock(null);
        }
        return;
      }

      if ((event.ctrlKey || event.metaKey) && event.key.toLowerCase() === 'f') {
        event.preventDefault();
        setShowSearch(true);
        setShowSearchReplace(false);
        return;
      }

      if ((event.ctrlKey || event.metaKey) && event.key.toLowerCase() === 'h') {
        event.preventDefault();
        setShowSearch(true);
        setShowSearchReplace(true);
        return;
      }

      if ((event.ctrlKey || event.metaKey) && event.key.toLowerCase() === 'd') {
        event.preventDefault();
        void duplicateSelectedBlock();
        return;
      }

      if ((event.ctrlKey || event.metaKey) && !event.shiftKey && event.key.toLowerCase() === 'z') {
        event.preventDefault();
        undo();
        return;
      }

      if ((event.ctrlKey || event.metaKey) && event.key.toLowerCase() === 'y') {
        event.preventDefault();
        redo();
        return;
      }

      if (event.key === 'Tab') {
        event.preventDefault();
        if (orderedBlocks.length === 0) {
          return;
        }

        const currentIndex = orderedBlocks.findIndex((block) => block.id === selectedBlockId);
        const nextIndex = event.shiftKey
          ? (currentIndex > 0 ? currentIndex - 1 : orderedBlocks.length - 1)
          : (currentIndex < orderedBlocks.length - 1 ? currentIndex + 1 : 0);
        const nextBlock = orderedBlocks[nextIndex];
        selectBlock(nextBlock?.id ?? null);
        if (nextBlock) {
          document.getElementById(`compose-block-${nextBlock.id}`)?.scrollIntoView({
            behavior: 'smooth',
            block: 'center',
            inline: 'nearest',
          });
        }
        return;
      }

      if (
        event.key === 'Enter' &&
        !event.ctrlKey &&
        !event.metaKey &&
        !event.shiftKey &&
        !event.altKey &&
        selectedBlockId
      ) {
        event.preventDefault();
        setExpandBlockId(selectedBlockId);
        return;
      }

      if (event.altKey && selectedBlockId) {
        if (event.shiftKey && event.key === 'ArrowUp') {
          event.preventDefault();
          void moveSelectedRowByDirection('up');
          return;
        }

        if (event.shiftKey && event.key === 'ArrowDown') {
          event.preventDefault();
          void moveSelectedRowByDirection('down');
          return;
        }

        if (event.key === 'ArrowLeft') {
          event.preventDefault();
          void moveSelectedBlockByDirection('left');
          return;
        }

        if (event.key === 'ArrowRight') {
          event.preventDefault();
          void moveSelectedBlockByDirection('right');
          return;
        }

        if (event.key === 'ArrowUp') {
          event.preventDefault();
          void moveSelectedBlockByDirection('up');
          return;
        }

        if (event.key === 'ArrowDown') {
          event.preventDefault();
          void moveSelectedBlockByDirection('down');
          return;
        }
      }
    };

    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [
    deleteBlock,
    duplicateSelectedBlock,
    orderedBlocks,
    redo,
    selectBlock,
    selectedBlockId,
    setExpandBlockId,
    showSearch,
    undo,
    moveSelectedBlockByDirection,
    moveSelectedRowByDirection,
  ]);

  const handleInternalDrop = useCallback(
    (target: ComposeListDropTarget) => async (event: React.DragEvent<HTMLDivElement>) => {
      event.preventDefault();
      const blockId =
        event.dataTransfer.getData('application/x-compose-block') ||
        event.dataTransfer.getData('text/plain');

      if (!blockId || !activeDocument) {
        return;
      }

      await moveBlockToTarget(blockId, target);
      setDraggingBlockId(null);
      setDropTarget(null);
    },
    [activeDocument, moveBlockToTarget],
  );

  const setTargetIfDragging = useCallback((target: ComposeListDropTarget) => {
    if (!isClipDragActive && !draggingBlockId) {
      return;
    }
    setDropTarget(target);
  }, [draggingBlockId, isClipDragActive]);

  const renderDropZone = useCallback(
    (target: ComposeListDropTarget, axis: 'row' | 'cell') => {
      const active = isSameTarget(dropTarget, target);

      return (
        <div
          key={`${target.kind}-${target.rowIndex}-${target.columnIndex ?? 'tail'}-${axis}`}
          className={`cn-compose-builder__drop-zone cn-compose-builder__drop-zone--${axis}${active ? ' cn-compose-builder__drop-zone--active' : ''}`}
          onMouseEnter={() => setTargetIfDragging(target)}
          onDragOver={(event) => {
            event.preventDefault();
            setTargetIfDragging(target);
          }}
          onDrop={handleInternalDrop(target)}
        />
      );
    },
    [dropTarget, handleInternalDrop, setTargetIfDragging],
  );

  if (!activeDocument) {
    return null;
  }

  if (rows.length === 0) {
    const emptyTarget: ComposeListDropTarget = { kind: 'row', rowIndex: 0 };

    return (
      <div className="cn-compose-builder cn-compose-builder--list">
        {showSearch && (
          <BlockSearch
            onClose={() => {
              setShowSearch(false);
              setShowSearchReplace(false);
            }}
            replaceMode={showSearchReplace}
          />
        )}
        <div
          className="cn-compose-builder__empty-drop"
          onMouseEnter={() => setTargetIfDragging(emptyTarget)}
          onDragOver={(event) => {
            event.preventDefault();
            setTargetIfDragging(emptyTarget);
          }}
          onDrop={handleInternalDrop(emptyTarget)}
        >
          <div className="cn-compose-builder__empty">
            <IconLayers size={32} />
            <span>{t('compose.no_blocks')}</span>
            <button
              className="cn-compose-builder__empty-add"
              onClick={() => {
                document.dispatchEvent(new CustomEvent('compose:add-block'));
              }}
            >
              <IconPlus size={14} />
              <span>{t('compose.add_block')}</span>
            </button>
          </div>
        </div>
      </div>
    );
  }

  return (
    <div className="cn-compose-builder cn-compose-builder--list">
      {showSearch && (
        <BlockSearch
          onClose={() => {
            setShowSearch(false);
            setShowSearchReplace(false);
          }}
          replaceMode={showSearchReplace}
        />
      )}

      <div className="cn-compose-builder__list-shell">
        {renderDropZone({ kind: 'row', rowIndex: 0 }, 'row')}

        {rows.map((row, rowIndex) => (
          <Fragment key={row.key}>
            <div
              className={`cn-compose-builder__row-stack${
                row.blocks.some((block) => block.id === selectedBlockId)
                  ? ' cn-compose-builder__row-stack--selected'
                  : ''
              }`}
            >
              <div className="cn-compose-builder__row-tools">
                <button
                  className="cn-compose-builder__row-label"
                  onClick={() => {
                    const leadBlockId = row.blocks[0]?.id;
                    if (!leadBlockId) {
                      return;
                    }
                    selectBlock(leadBlockId);
                    scrollSelectedBlockIntoView(leadBlockId);
                  }}
                  type="button"
                >
                  {t('compose.row_label', { count: rowIndex + 1, defaultValue: `ROW ${rowIndex + 1}` })}
                </button>
                <div className="cn-compose-builder__row-tool-group">
                  <button
                    className="cn-compose-builder__row-tool"
                    onClick={() => {
                      void appendBlockToRow(rowIndex, 'text');
                    }}
                    title={t('compose.row_actions.add_text')}
                    type="button"
                  >
                    <IconPlus size={12} />
                    <span>{t('compose.block_types.text')}</span>
                  </button>
                  <button
                    className="cn-compose-builder__row-tool"
                    onClick={() => {
                      void appendBlockToRow(rowIndex, 'code');
                    }}
                    title={t('compose.row_actions.add_code')}
                    type="button"
                  >
                    <IconCode2 size={12} />
                    <span>{t('compose.block_types.code')}</span>
                  </button>
                  <button
                    className="cn-compose-builder__row-tool"
                    onClick={() => {
                      void appendBlockToRow(rowIndex, 'table');
                    }}
                    title={t('compose.row_actions.add_table')}
                    type="button"
                  >
                    <IconTable size={12} />
                    <span>{t('compose.block_types.table')}</span>
                  </button>
                  <button
                    className="cn-compose-builder__row-tool"
                    onClick={() => {
                      void appendBlockToRow(rowIndex, 'heading');
                    }}
                    title={t('compose.row_actions.add_heading')}
                    type="button"
                  >
                    <IconHeading1 size={12} />
                    <span>{t('compose.block_types.heading')}</span>
                  </button>
                  <button
                    className="cn-compose-builder__row-tool"
                    onClick={() => {
                      void appendBlockToRow(rowIndex, 'callout');
                    }}
                    title={t('compose.row_actions.add_callout')}
                    type="button"
                  >
                    <IconWarning size={12} />
                    <span>{t('compose.block_types.callout')}</span>
                  </button>
                </div>

                <div className="cn-compose-builder__row-tool-group">
                  <button
                    className="cn-compose-builder__row-tool"
                    onClick={() => {
                      void insertPresetRow(rowIndex, 'above');
                    }}
                    title={t('compose.row_actions.insert_above')}
                    type="button"
                  >
                    <IconArrowUp size={12} />
                    <span>{t('compose.row_actions.insert_above')}</span>
                  </button>
                  <button
                    className="cn-compose-builder__row-tool"
                    onClick={() => {
                      void insertPresetRow(rowIndex, 'below');
                    }}
                    title={t('compose.row_actions.insert_below')}
                    type="button"
                  >
                    <IconArrowDown size={12} />
                    <span>{t('compose.row_actions.insert_below')}</span>
                  </button>
                  <button
                    className="cn-compose-builder__row-tool"
                    onClick={() => {
                      void insertPresetRow(rowIndex, 'below', 2);
                    }}
                    title={t('compose.quick_two_columns')}
                    type="button"
                  >
                    <IconColumns size={12} />
                    <span>{t('compose.quick_two_columns')}</span>
                  </button>
                  <button
                    className="cn-compose-builder__row-tool"
                    onClick={() => {
                      void insertPresetRow(rowIndex, 'below', 3);
                    }}
                    title={t('compose.quick_three_columns')}
                    type="button"
                  >
                    <IconColumns size={12} />
                    <span>{t('compose.quick_three_columns')}</span>
                  </button>
                  <button
                    className="cn-compose-builder__row-tool"
                    onClick={() => {
                      void insertPresetRow(rowIndex, 'below', 4);
                    }}
                    title={t('compose.quick_four_columns')}
                    type="button"
                  >
                    <IconColumns size={12} />
                    <span>{t('compose.quick_four_columns')}</span>
                  </button>
                </div>

                <div className="cn-compose-builder__row-tool-group">
                  <button
                    className="cn-compose-builder__row-tool"
                    onClick={() => {
                      void equalizeRow(rowIndex);
                    }}
                    title={t('compose.row_actions.equalize')}
                    disabled={row.blocks.length <= 1}
                    type="button"
                  >
                    <IconColumns size={12} />
                    <span>{t('compose.row_actions.equalize')}</span>
                  </button>
                  <button
                    className="cn-compose-builder__row-tool"
                    onClick={() => {
                      void duplicateRow(rowIndex);
                    }}
                    title={t('compose.row_actions.duplicate_row')}
                    type="button"
                  >
                    <IconCopy size={12} />
                    <span>{t('compose.row_actions.duplicate_row')}</span>
                  </button>
                  <button
                    className="cn-compose-builder__row-tool"
                    onClick={() => {
                      void insertSeparatorBelowRow(rowIndex);
                    }}
                    title={t('compose.row_actions.insert_divider')}
                    type="button"
                  >
                    <IconMinus size={12} />
                    <span>{t('compose.block_types.separator')}</span>
                  </button>
                  <button
                    className="cn-compose-builder__row-tool cn-compose-builder__row-tool--icon"
                    onClick={() => {
                      void moveRowByIndex(rowIndex, 'up');
                    }}
                    title={t('compose.row_actions.move_row_up')}
                    disabled={rowIndex === 0}
                    type="button"
                  >
                    <IconArrowUp size={12} />
                  </button>
                  <button
                    className="cn-compose-builder__row-tool cn-compose-builder__row-tool--icon"
                    onClick={() => {
                      void moveRowByIndex(rowIndex, 'down');
                    }}
                    title={t('compose.row_actions.move_row_down')}
                    disabled={rowIndex === rows.length - 1}
                    type="button"
                  >
                    <IconArrowDown size={12} />
                  </button>
                </div>
              </div>
              <div className="cn-compose-builder__list-row">
                {renderDropZone({ kind: 'cell', rowIndex, columnIndex: 0 }, 'cell')}

                {row.blocks.map((block, columnIndex) => {
                  const isSingleBlockRow = row.blocks.length === 1;

                  return (
                    <Fragment key={block.id}>
                      <div
                        className={`cn-compose-builder__list-row-cell${isSingleBlockRow ? ' cn-compose-builder__list-row-cell--wide' : ''}`}
                        style={isSingleBlockRow ? undefined : { flex: `0 0 ${block.width || getDefaultComposeBlockWidth(block.block_type)}px` }}
                      >
                        <div
                          className={`cn-compose-builder__block-slot${draggingBlockId === block.id ? ' cn-compose-builder__block-slot--dragging' : ''}`}
                          draggable
                          onDragStart={(event) => {
                            event.dataTransfer.effectAllowed = 'move';
                            event.dataTransfer.setData('application/x-compose-block', block.id);
                            event.dataTransfer.setData('text/plain', block.id);
                            setDraggingBlockId(block.id);
                            selectBlock(block.id);
                          }}
                          onDragEnd={() => {
                            setDraggingBlockId(null);
                            setDropTarget(null);
                          }}
                        >
                          <ComposeBlock block={block} />
                        </div>
                      </div>

                      {renderDropZone({ kind: 'cell', rowIndex, columnIndex: columnIndex + 1 }, 'cell')}
                    </Fragment>
                  );
                })}
              </div>
            </div>

            {renderDropZone({ kind: 'row', rowIndex: rowIndex + 1 }, 'row')}
          </Fragment>
        ))}
      </div>
    </div>
  );
}
