import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { invoke } from '@tauri-apps/api/core';
import { useTranslation } from 'react-i18next';
import {
  IconArrowRight,
  IconCalendar,
  IconChevronRight,
  IconClose,
  IconCopy,
  IconLayoutGrid,
  IconLink,
  IconList,
  IconFolder,
} from '../common/BrutalIcons';
import { useAppDialogs } from '../common/AppDialogs';
import type { SourceFileActionProbe, ViewMode } from '../../lib/types';
import {
  buildFallbackSourceFileActions,
  type SourceFileContext,
  probeSourceFileActions,
} from '../../lib/sourceContext';
import { useClipStore } from '../../store/clipStore';
import './BufferHeader.css';

interface BufferHeaderProps {
  clipCount: number;
  viewMode: ViewMode;
  onViewModeChange: (mode: ViewMode) => void;
  onCalendarToggle: () => void;
  isCalendarOpen: boolean;
  sourceFileContext?: SourceFileContext | null;
  onClearSourceFileContext?: () => void;
}

/** File filter toggle — standalone mini-component using store directly */
function FileFilterToggle() {
  const { t } = useTranslation();
  const filterKeys = useClipStore((s) => s.filterKeys);
  const toggleFilterKey = useClipStore((s) => s.toggleFilterKey);
  const isActive = filterKeys.has('files');
  return (
    <button
      className={`cn-buffer-header__mode-btn${isActive ? ' cn-buffer-header__mode-btn--active' : ''}`}
      onClick={() => toggleFilterKey('files')}
      title={t('tooltips.file_history', 'File history')}
    >
      <IconFolder size={14} />
    </button>
  );
}

export function BufferHeader({
  clipCount,
  viewMode,
  onViewModeChange,
  onCalendarToggle,
  isCalendarOpen,
  sourceFileContext = null,
  onClearSourceFileContext,
}: BufferHeaderProps) {
  const { t } = useTranslation();
  const { showAlert } = useAppDialogs();
  const [scopeMenuOpen, setScopeMenuOpen] = useState(false);
  const [sourceFileActions, setSourceFileActions] = useState<SourceFileActionProbe | null>(null);
  const scopeRef = useRef<HTMLDivElement>(null);
  const fallbackSourceFileActions = useMemo<SourceFileActionProbe>(
    () => buildFallbackSourceFileActions(sourceFileContext),
    [sourceFileContext],
  );
  const effectiveSourceFileActions = sourceFileActions ?? fallbackSourceFileActions;
  const canShowScopeMenu = Boolean(sourceFileContext?.filePath);

  useEffect(() => {
    if (!sourceFileContext) {
      setScopeMenuOpen(false);
      setSourceFileActions(null);
    }
  }, [sourceFileContext]);

  useEffect(() => {
    if (!scopeMenuOpen || !sourceFileContext) {
      setSourceFileActions(null);
      return;
    }

    let cancelled = false;

    probeSourceFileActions(sourceFileContext)
      .then((probe) => {
        if (!cancelled) {
          setSourceFileActions(probe);
        }
      })
      .catch((error) => {
        console.error('[BufferHeader] probe_source_file_actions failed:', error);
        if (!cancelled) {
          setSourceFileActions(null);
        }
      });

    return () => {
      cancelled = true;
    };
  }, [scopeMenuOpen, sourceFileContext]);

  useEffect(() => {
    if (!scopeMenuOpen) {
      return;
    }

    const handlePointerDown = (event: MouseEvent) => {
      if (!scopeRef.current?.contains(event.target as Node)) {
        setScopeMenuOpen(false);
      }
    };

    const handleEscape = (event: KeyboardEvent) => {
      if (event.key === 'Escape') {
        setScopeMenuOpen(false);
      }
    };

    window.addEventListener('mousedown', handlePointerDown);
    window.addEventListener('keydown', handleEscape);

    return () => {
      window.removeEventListener('mousedown', handlePointerDown);
      window.removeEventListener('keydown', handleEscape);
    };
  }, [scopeMenuOpen]);

  const handleSourceFileAction = useCallback(async (
    command: 'copy_source_file_path' | 'reveal_in_explorer' | 'open_source_file',
    failureKey: 'source_file_copy_failed' | 'source_file_reveal_failed' | 'source_file_open_failed',
  ) => {
    if (!sourceFileContext?.filePath) {
      return;
    }

    try {
      await invoke(command, { filePath: sourceFileContext.filePath });
      setScopeMenuOpen(false);
    } catch (error) {
      console.error(`[BufferHeader] ${command} failed: `, error);
      await showAlert({
        title: t('labels.source', 'SOURCE'),
        message: t(`messages.${failureKey} `, 'Could not complete this source file action.'),
      });
    }
  }, [showAlert, sourceFileContext?.filePath, t]);

  return (
    <div className="cn-buffer-header">
      <div className="cn-buffer-header__left">
        <span className="cn-buffer-header__title">{t('panels.buffer')}</span>
        <span className="cn-buffer-header__count">
          <span className="cn-buffer-header__count-dot" />
          {clipCount}
        </span>
        {sourceFileContext && (
          <div
            ref={scopeRef}
            className="cn-buffer-header__scope"
            title={sourceFileContext.filePath || sourceFileContext.fileName}
          >
            <button
              className={`cn - buffer - header__scope - trigger${scopeMenuOpen ? ' cn-buffer-header__scope-trigger--open' : ''} `}
              onClick={() => {
                if (!canShowScopeMenu) {
                  return;
                }
                setScopeMenuOpen((open) => !open);
              }}
              title={canShowScopeMenu
                ? sourceFileContext.filePath || sourceFileContext.fileName
                : undefined}
              type="button"
            >
              <span className="cn-buffer-header__scope-label">
                {t('labels.file_scope', 'FILE SCOPE')}
              </span>
              <span className="cn-buffer-header__scope-name">{sourceFileContext.fileName}</span>
              {canShowScopeMenu && (
                <span className="cn-buffer-header__scope-chevron" aria-hidden="true">
                  <IconChevronRight size={12} />
                </span>
              )}
            </button>
            <button
              className="cn-buffer-header__scope-clear"
              onClick={onClearSourceFileContext}
              title={t('tooltips.clear_source_scope', 'Clear file scope')}
              type="button"
            >
              X
            </button>
            {scopeMenuOpen && canShowScopeMenu && (
              <div className="cn-buffer-header__scope-menu">
                {effectiveSourceFileActions.can_copy_path && (
                  <button
                    className="cn-buffer-header__scope-menu-btn"
                    onClick={() => {
                      void handleSourceFileAction('copy_source_file_path', 'source_file_copy_failed');
                    }}
                    type="button"
                  >
                    <IconCopy size={14} />
                    <span>{t('actions.copy_path', 'COPY PATH')}</span>
                  </button>
                )}
                {effectiveSourceFileActions.can_reveal_in_explorer && (
                  <button
                    className="cn-buffer-header__scope-menu-btn"
                    onClick={() => {
                      void handleSourceFileAction('reveal_in_explorer', 'source_file_reveal_failed');
                    }}
                    type="button"
                  >
                    <IconLink size={14} />
                    <span>{t('actions.reveal', 'REVEAL')}</span>
                  </button>
                )}
                {effectiveSourceFileActions.can_open_file && (
                  <button
                    className="cn-buffer-header__scope-menu-btn"
                    onClick={() => {
                      void handleSourceFileAction('open_source_file', 'source_file_open_failed');
                    }}
                    type="button"
                  >
                    <IconArrowRight size={14} />
                    <span>{t('actions.open', 'OPEN')}</span>
                  </button>
                )}
                {sourceFileActions?.has_path && !sourceFileActions.exists && (
                  <div className="cn-buffer-header__scope-menu-state">
                    {t('labels.not_found', 'NOT FOUND')}
                  </div>
                )}
                <div className="cn-buffer-header__scope-menu-sep" />
                <button
                  className="cn-buffer-header__scope-menu-btn"
                  onClick={() => {
                    setScopeMenuOpen(false);
                    onClearSourceFileContext?.();
                  }}
                  type="button"
                >
                  <IconClose size={14} />
                  <span>{t('actions.clear', 'CLEAR')}</span>
                </button>
              </div>
            )}
          </div>
        )}
      </div>
      <div className="cn-buffer-header__right">
        <button
          className={`cn - buffer - header__mode - btn${viewMode === 'matrix' ? ' cn-buffer-header__mode-btn--active' : ''} `}
          onClick={() => onViewModeChange('matrix')}
          title={t('tooltips.matrix_view')}
        >
          <IconLayoutGrid size={14} />
        </button>
        <button
          className={`cn - buffer - header__mode - btn${viewMode === 'list' ? ' cn-buffer-header__mode-btn--active' : ''} `}
          onClick={() => onViewModeChange('list')}
          title={t('tooltips.list_view')}
        >
          <IconList size={14} />
        </button>
        <button
          className={`cn - buffer - header__mode - btn${isCalendarOpen ? ' cn-buffer-header__mode-btn--active' : ''} `}
          onClick={onCalendarToggle}
          title={t('tooltips.calendar_view')}
        >
          <IconCalendar size={14} />
        </button>
        <span className="cn-buffer-header__separator" />
        <FileFilterToggle />
      </div>
    </div>
  );
}
