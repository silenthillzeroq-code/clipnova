import { lazy, Suspense, useState, useCallback, useEffect } from 'react';
import { useTranslation } from 'react-i18next';

import { Panel, Group, Separator } from 'react-resizable-panels';
import { invoke } from '@tauri-apps/api/core';
import { listen } from '@tauri-apps/api/event';
import { TopBar } from './TopBar';
import { StatusBar } from './StatusBar';
import { BufferMatrix } from '../clips/BufferMatrix';
import { ClipDetail } from '../clips/ClipDetail';
import { SpotlightSearch } from '../clips/SpotlightSearch';
import { useAppDialogs } from '../common/AppDialogs';
import { canUseAiTask, getAiTaskStatus } from '../../lib/aiCapabilities';
import { loadAiReadinessSnapshot } from '../../lib/aiReadiness';
import { localAiModeDescriptionKey, localAiPolicyDescriptionKey } from '../../lib/localAi';
import { isFindShortcut, shouldRouteCtrlFToSpotlight } from '../../lib/spotlightHotkey';
import {
  buildPlainSelectionNoteHtml,
  buildSelectionSourceText,
  parseAiDocumentToComposeBlocks,
  renderAiTextToNoteHtml,
} from '../../lib/selectionWorkflow';
import { clipToComposeDraftSpec } from '../../lib/composeClipBlocks';
import { useClipStore } from '../../store/clipStore';
import { useNoteStore } from '../../store/noteStore';
import { useComposeStore } from '../../store/composeStore';
import { useCollectionStore } from '../../store/collectionStore';
import { useClipEvents } from '../../lib/useClipEvents';
import type {
  Clip,
  ComposeDraftBlockSpec,
  SectionId,
  SettingsTabId,
  CollectionInfo,
  SelectionWorkflowMode,
  VaultDetectedPasswordPayload,
} from '../../lib/types';
import './Layout.css';

const LazyNotesView = lazy(() =>
  import('../notes/NotesView').then((module) => ({ default: module.NotesView })),
);
const LazyComposeView = lazy(() =>
  import('../compose/ComposeView').then((module) => ({ default: module.ComposeView })),
);
const LazyToolsView = lazy(() =>
  import('../tools/ToolsView').then((module) => ({ default: module.ToolsView })),
);
const LazyStatsView = lazy(() =>
  import('../stats/StatsView').then((module) => ({ default: module.StatsView })),
);
const LazySettingsView = lazy(() =>
  import('../settings/SettingsView').then((module) => ({ default: module.SettingsView })),
);
const LazyCollectionsView = lazy(() =>
  import('../collections/CollectionsView').then((module) => ({ default: module.CollectionsView })),
);
const LazyVaultView = lazy(() =>
  import('../vault/VaultView').then((module) => ({ default: module.VaultView })),
);
const LazyFileBrowser = lazy(() =>
  import('../filebrowser/FileBrowser').then((module) => ({ default: module.FileBrowser })),
);

const SETTINGS_TAB_TARGETS: SettingsTabId[] = [
  'appearance',
  'language',
  'ai',
  'security',
  'hotkeys',
  'storage',
  'updates',
  'sync',
  'excluded_apps',
  'extension',
  'collections',
];

export function Layout() {
  const { t } = useTranslation();
  const { showAlert, showConfirm } = useAppDialogs();

  const [activeSection, setActiveSection] = useState<SectionId | null>(null);
  const [panelLeftVisible, setPanelLeftVisible] = useState(true);
  const [focusedPanel, setFocusedPanel] = useState<'left' | 'center' | 'right' | null>(null);
  const [isSpotlightOpen, setIsSpotlightOpen] = useState(false);
  const [isCollectionPickerOpen, setIsCollectionPickerOpen] = useState(false);
  const [pendingCollectionClipIds, setPendingCollectionClipIds] = useState<string[]>([]);
  const [newCollectionName, setNewCollectionName] = useState('');
  const [pendingVaultPrompt, setPendingVaultPrompt] = useState<VaultDetectedPasswordPayload | null>(null);
  const [pendingVaultCapture, setPendingVaultCapture] = useState<VaultDetectedPasswordPayload | null>(null);
  const [settingsTabTarget, setSettingsTabTarget] = useState<SettingsTabId | null>(null);
  const [fileBrowserTarget, setFileBrowserTarget] = useState<string | null>(null);


  const clips = useClipStore((s) => s.clips);
  const activeClip = useClipStore((s) => s.activeClip);
  const viewMode = useClipStore((s) => s.viewMode);
  const loadClips = useClipStore((s) => s.loadClips);
  const setActiveClip = useClipStore((s) => s.setActiveClip);
  const setViewMode = useClipStore((s) => s.setViewMode);
  const collections = useCollectionStore((s) => s.collections);
  const collectionLoadCollections = useCollectionStore((s) => s.loadCollections);
  const createCollectionEntry = useCollectionStore((s) => s.createCollection);
  const addClipsToCollection = useCollectionStore((s) => s.addClips);

  useClipEvents();

  useEffect(() => {
    loadClips();
  }, [loadClips]);

  useEffect(() => {
    const cleanups: Array<() => void> = [];

    (async () => {
      try {
        cleanups.push(
          await listen<string>('app:open-target', (event) => {
            const target = `${event.payload ?? ''}`.trim();
            if (!target) return;

            if (target.startsWith('settings:')) {
              const requestedTab = target.slice('settings:'.length) as SettingsTabId;
              if (SETTINGS_TAB_TARGETS.includes(requestedTab)) {
                setIsSpotlightOpen(false);
                setSettingsTabTarget(requestedTab);
                setActiveSection('settings');
                return;
              }
            }

            if (target === 'spotlight') {
              setActiveSection(null);
              setIsSpotlightOpen(true);
              setSettingsTabTarget(null);
              return;
            }

            if (target === 'buffer' || target === 'home') {
              setActiveSection(null);
              setIsSpotlightOpen(false);
              setSettingsTabTarget(null);
              return;
            }

            if (target.startsWith('files:')) {
              const filePath = target.slice('files:'.length);
              setFileBrowserTarget(filePath);
              setActiveSection('files');
              return;
            }

            if (target.startsWith('webviewer:')) {
              const url = target.slice('webviewer:'.length);
              invoke('open_url_in_browser', { url }).catch((e: unknown) =>
                console.error('open_url_in_browser:', e)
              );
              return;
            }

            if (target === 'settings' || target === 'notes' || target === 'compose' || target === 'tools' || target === 'stats' || target === 'collections' || target === 'vault' || target === 'files') {
              setIsSpotlightOpen(false);
              setSettingsTabTarget(null);
              setActiveSection(target);
            }
          }),
        );

        cleanups.push(

          await listen('clips-cleared', () => {
            setActiveClip(null);
            void loadClips();
          }),
        );

        cleanups.push(
          await listen<VaultDetectedPasswordPayload>('vault:password-detected', (event) => {
            setPendingVaultPrompt(event.payload);
          }),
        );

        // Rust-side AcceleratorKeyPressed handler emits this when
        // Ctrl+F is intercepted at the WebView2 level.
        cleanups.push(
          await listen('spotlight:open', () => {
            setIsSpotlightOpen(true);
          }),
        );
      } catch (error) {
        console.error('[Layout] failed to register app event listeners:', error);
      }
    })();

    return () => {
      cleanups.forEach((cleanup) => cleanup());
    };
  }, [loadClips, setActiveClip]);

  // In-app navigation from actionable AI badges (§7.4)
  useEffect(() => {
    const handleNavigate = (e: Event) => {
      const detail = (e as CustomEvent).detail as { section?: string; tab?: string } | undefined;
      if (detail?.section === 'settings') {
        setIsSpotlightOpen(false);
        if (detail.tab && SETTINGS_TAB_TARGETS.includes(detail.tab as SettingsTabId)) {
          setSettingsTabTarget(detail.tab as SettingsTabId);
        }
        setActiveSection('settings');
      }
    };
    window.addEventListener('clipnova:navigate', handleNavigate);
    return () => window.removeEventListener('clipnova:navigate', handleNavigate);
  }, []);

  useEffect(() => {
    if (!pendingVaultPrompt) {
      return;
    }

    let cancelled = false;
    const sourceLabel = pendingVaultPrompt.source_title
      || pendingVaultPrompt.source_url
      || pendingVaultPrompt.source_app
      || t('vault.detected_password_unknown_source', 'the current app');

    (async () => {
      const shouldSave = await showConfirm({
        title: t('sections.vault', 'VAULT'),
        message: t(
          'vault.detected_password_prompt',
          'Detected password-like clipboard content from {{source}}. Save it to Vault?',
          { source: sourceLabel },
        ),
        confirmLabel: t('vault.detected_password_confirm', 'SAVE TO VAULT'),
        cancelLabel: t('actions.cancel', 'CANCEL'),
      });

      if (cancelled) {
        return;
      }

      if (shouldSave) {
        setPendingVaultCapture(pendingVaultPrompt);
        setIsSpotlightOpen(false);
        setActiveSection('vault');
      }

      setPendingVaultPrompt(null);
    })();

    return () => {
      cancelled = true;
    };
  }, [pendingVaultPrompt, showConfirm, t]);

  const handleActivateSection = useCallback((id: SectionId) => {
    setSettingsTabTarget(null);
    setActiveSection((prev) => (prev === id ? null : id));
  }, []);

  const handleCollapseSection = useCallback(() => {
    setActiveSection(null);
  }, []);

  const handleTogglePanelLeft = useCallback(() => {
    setPanelLeftVisible((prev) => !prev);
  }, []);

  const handlePanelClick = useCallback((panel: 'left' | 'center' | 'right') => {
    setFocusedPanel(panel);
  }, []);

  const handleClipClick = useCallback((clip: Clip) => {
    setActiveClip(clip);
  }, [setActiveClip]);

  useEffect(() => {
    const handler = (event: KeyboardEvent) => {
      if (event.defaultPrevented) {
        return;
      }
      if (!isFindShortcut(event) || !shouldRouteCtrlFToSpotlight(activeSection)) {
        return;
      }

      event.preventDefault();
      event.stopPropagation();
      event.stopImmediatePropagation?.();
      setIsSpotlightOpen(true);
    };

    window.addEventListener('keydown', handler, true);
    document.addEventListener('keydown', handler, true);
    return () => {
      window.removeEventListener('keydown', handler, true);
      document.removeEventListener('keydown', handler, true);
    };
  }, [activeSection]);

  // тФАтФА Create Note from selected clips тФАтФАтФАтФАтФАтФАтФАтФА
  const createNote = useNoteStore((s) => s.createNote);
  const selectNote = useNoteStore((s) => s.selectNote);
  const allClips = useClipStore((s) => s.clips);
  const createComposeDocument = useComposeStore((s) => s.createDocument);
  const appendComposeRowFromSpecs = useComposeStore((s) => s.appendRowFromSpecs);
  const loadDocuments = useComposeStore((s) => s.loadDocuments);

  const getSelectedClips = useCallback((clipIds: string[]) => (
    clipIds
      .map((id) => allClips.find((clip) => clip.id === id))
      .filter(Boolean) as Clip[]
  ), [allClips]);

  const ensureSelectionAiReady = useCallback(async (selected: Clip[]) => {
    try {
      const snapshot = await loadAiReadinessSnapshot('full');
      const sensitive = selected.some((clip) => clip.privacy_flag);
      const status = getAiTaskStatus(snapshot.readiness, 'compose', { sensitive });
      if (!canUseAiTask(snapshot.readiness, 'compose', { sensitive })) {
        const message = status === 'blocked_mode'
          ? t(localAiModeDescriptionKey(snapshot.readiness.mode))
          : status === 'blocked_privacy'
            ? t(localAiPolicyDescriptionKey(snapshot.readiness.sensitivePolicy))
            : t('selection.workflow.ai_requires_setup', 'Configure AI in Settings to unlock the AI workflows.');
        await showAlert({
          title: t('settings.tabs.ai', 'AI'),
          message,
        });
        return null;
      }
      return snapshot.readiness;
    } catch (error) {
      console.error('[Layout] loadAiReadinessSnapshot failed:', error);
      await showAlert({
        title: t('settings.tabs.ai', 'AI'),
        message: t('messages.ai_action_failed', 'AI action failed. Check provider settings and try again.'),
      });
      return null;
    }
  }, [showAlert, t]);

  const createSelectionNote = useCallback(async (
    title: string,
    content: string,
    options?: {
      tags?: string[] | null;
      privacyFlag?: boolean;
      sourceClipIds?: string[] | null;
    },
  ) => {
    await createNote(title);
    const newNote = useNoteStore.getState().activeNote;
    if (!newNote) {
      return false;
    }

    await invoke('update_note', {
      id: newNote.id,
      title,
      content,
      tags: options?.tags ?? null,
      privacyFlag: options?.privacyFlag ?? null,
      sourceClipIds: options?.sourceClipIds ?? null,
    });
    await selectNote(newNote.id);
    setActiveSection('notes');
    return true;
  }, [createNote, selectNote]);

  const createSelectionComposeDocument = useCallback(async (
    title: string,
    drafts: ComposeDraftBlockSpec[],
  ) => {
    const doc = await createComposeDocument(title);
    if (!doc) {
      return false;
    }

    for (const draft of drafts) {
      await appendComposeRowFromSpecs([
        {
          blockType: draft.blockType,
          content: draft.content,
          meta: draft.meta ?? null,
          width: draft.width,
          height: draft.height,
          sourceClipId: draft.sourceClipId ?? null,
          pinnedClipIds: draft.pinnedClipIds ?? null,
        },
      ]);
    }

    await loadDocuments();
    setActiveSection('compose');
    return true;
  }, [appendComposeRowFromSpecs, createComposeDocument, loadDocuments]);

  const handleCreateNoteFromClips = useCallback(async (
    clipIds: string[],
    mode: SelectionWorkflowMode = 'plain',
  ) => {
    const selected = getSelectedClips(clipIds);
    if (selected.length === 0) return false;

    const title = mode === 'plain'
      ? t('notes.from_clips_title', {
        count: selected.length,
        defaultValue: `Note from ${selected.length} clips`,
      })
      : mode === 'summary'
        ? t('notes.from_clips_summary_title', {
          count: selected.length,
          defaultValue: `AI summary from ${selected.length} clips`,
        })
        : mode === 'structure'
          ? t('notes.from_clips_structure_title', {
            count: selected.length,
            defaultValue: `Structured note from ${selected.length} clips`,
          })
          : t('notes.from_clips_report_title', {
            count: selected.length,
            defaultValue: `Report from ${selected.length} clips`,
          });

    try {
      if (mode === 'plain') {
        const content = buildPlainSelectionNoteHtml(selected, {
          imagePlaceholder: (clip) => t('notes.image_clip_placeholder', { id: clip.id.slice(0, 8) }),
        });
        return await createSelectionNote(title, content, {
          privacyFlag: selected.some((clip) => clip.privacy_flag),
          sourceClipIds: selected.map((clip) => clip.id),
        });
      }

      const readiness = await ensureSelectionAiReady(selected);
      if (!readiness) {
        return false;
      }

      const transformed = await invoke<string>('compose_ai_transform', {
        action: mode,
        content: buildSelectionSourceText(selected),
        privacySensitive: selected.some((clip) => clip.privacy_flag),
      });
      if (!transformed.trim()) {
        await showAlert({
          title: t('settings.tabs.ai', 'AI'),
          message: t('selection.workflow.ai_empty_result', 'AI returned no content for this selection.'),
        });
        return false;
      }
      return await createSelectionNote(title, renderAiTextToNoteHtml(transformed), {
        privacyFlag: selected.some((clip) => clip.privacy_flag),
        sourceClipIds: selected.map((clip) => clip.id),
      });
    } catch (error) {
      console.error('[Layout] createNoteFromClips failed:', error);
      await showAlert({
        title: t('sections.notes', 'NOTES'),
        message: t('messages.ai_action_failed', 'AI action failed. Check provider settings and try again.'),
      });
      return false;
    }
  }, [createSelectionNote, ensureSelectionAiReady, getSelectedClips, showAlert, t]);

  // Create Compose from selected clips
  const handleCreateComposeFromClips = useCallback(async (
    clipIds: string[],
    mode: SelectionWorkflowMode = 'plain',
  ) => {
    const selected = getSelectedClips(clipIds);
    if (selected.length === 0) return false;

    const title = mode === 'plain'
      ? t('compose.from_clips_title', {
        count: selected.length,
        defaultValue: `Compose from ${selected.length} clips`,
      })
      : mode === 'summary'
        ? t('compose.from_clips_summary_title', {
          count: selected.length,
          defaultValue: `AI summary from ${selected.length} clips`,
        })
        : mode === 'structure'
          ? t('compose.from_clips_structure_title', {
            count: selected.length,
            defaultValue: `Structured compose from ${selected.length} clips`,
          })
          : t('compose.from_clips_report_title', {
            count: selected.length,
            defaultValue: `Report from ${selected.length} clips`,
          });

    try {
      if (mode === 'plain') {
        const drafts = selected.map((clip) => clipToComposeDraftSpec(clip));
        return await createSelectionComposeDocument(title, drafts);
      }

      const readiness = await ensureSelectionAiReady(selected);
      if (!readiness) {
        return false;
      }

      const transformed = await invoke<string>('compose_ai_transform', {
        action: mode,
        content: buildSelectionSourceText(selected),
        privacySensitive: selected.some((clip) => clip.privacy_flag),
      });
      if (!transformed.trim()) {
        await showAlert({
          title: t('settings.tabs.ai', 'AI'),
          message: t('selection.workflow.ai_empty_result', 'AI returned no content for this selection.'),
        });
        return false;
      }
      const drafts = parseAiDocumentToComposeBlocks(transformed);
      const normalizedDrafts = drafts.length > 0
        ? drafts
        : [{ blockType: 'text', content: transformed.trim() }];
      const selectionPinnedIds = JSON.stringify(selected.map((clip) => clip.id));

      const provenanceDrafts = normalizedDrafts.map((draft) => ({
        ...draft,
        sourceClipId: selected.length === 1 ? selected[0].id : null,
        pinnedClipIds: selectionPinnedIds,
      }));

      if (provenanceDrafts[0].blockType !== 'heading') {
        provenanceDrafts.unshift({
          blockType: 'heading',
          content: `# ${title}`,
          sourceClipId: selected.length === 1 ? selected[0].id : null,
          pinnedClipIds: selectionPinnedIds,
        });
      }

      return await createSelectionComposeDocument(title, provenanceDrafts);
    } catch (error) {
      console.error('[Layout] createComposeFromClips failed:', error);
      await showAlert({
        title: t('sections.compose', 'COMPOSE'),
        message: t('messages.ai_action_failed', 'AI action failed. Check provider settings and try again.'),
      });
      return false;
    }
  }, [createSelectionComposeDocument, ensureSelectionAiReady, getSelectedClips, showAlert, t]);

  const closeCollectionPicker = useCallback(() => {
    setIsCollectionPickerOpen(false);
    setPendingCollectionClipIds([]);
    setNewCollectionName('');
  }, []);

  const handleAddClipsToCollection = useCallback(async (clipIds: string[]) => {
    setPendingCollectionClipIds(clipIds);
    setNewCollectionName('');
    setIsCollectionPickerOpen(true);
    await collectionLoadCollections();
  }, [collectionLoadCollections]);

  const handleAssignToExistingCollection = useCallback(async (collectionId: string) => {
    try {
      await addClipsToCollection(collectionId, pendingCollectionClipIds);
      closeCollectionPicker();
    } catch (e) {
      console.error('[Layout] assignToCollection failed:', e);
    }
  }, [addClipsToCollection, closeCollectionPicker, pendingCollectionClipIds]);

  const handleCreateCollectionForSelection = useCallback(async () => {
    const trimmedName = newCollectionName.trim();
    if (!trimmedName || pendingCollectionClipIds.length === 0) return;

    const existingIds = new Set(collections.map((collection) => collection.id));

    try {
      await createCollectionEntry(trimmedName);
      const refreshedCollections: CollectionInfo[] = useCollectionStore.getState().collections;
      const created = refreshedCollections.find((collection) => !existingIds.has(collection.id));

      if (created) {
        await addClipsToCollection(created.id, pendingCollectionClipIds);
        closeCollectionPicker();
      }
    } catch (e) {
      console.error('[Layout] createCollectionForSelection failed:', e);
    }
  }, [addClipsToCollection, closeCollectionPicker, collections, createCollectionEntry, newCollectionName, pendingCollectionClipIds]);

  const loadingLabel = t('status.loading', 'LOADING...');

  const renderCenterContent = () => {
    if (activeSection === 'notes') {
      return <LazyNotesView />;
    }
    if (activeSection === 'compose') {
      return <LazyComposeView />;
    }
    if (activeSection === 'settings') {
      return <LazySettingsView requestedTab={settingsTabTarget} />;
    }
    if (activeSection === 'tools') {
      return <LazyToolsView />;
    }
    if (activeSection === 'stats') {
      return <LazyStatsView />;
    }
    if (activeSection === 'collections') {
      return <LazyCollectionsView />;
    }
    if (activeSection === 'vault') {
      return (
        <LazyVaultView
          pendingCapture={pendingVaultCapture}
          onPendingCaptureHandled={() => setPendingVaultCapture(null)}
        />
      );
    }
    if (activeSection === 'files') {
      return (
        <LazyFileBrowser
          navigateToPath={fileBrowserTarget}
          onNavigateHandled={() => setFileBrowserTarget(null)}
        />
      );
    }

    return <ClipDetail clip={activeClip} />;
  };

  return (
    <div style={{ display: 'flex', flexDirection: 'column', height: '100vh', overflow: 'hidden' }}>
      <TopBar
        activeSection={activeSection}
        onActivateSection={handleActivateSection}
        onCollapseSection={handleCollapseSection}
        onOpenSpotlight={() => setIsSpotlightOpen(true)}
      />

      <div className="cn-layout">
        <Group orientation="horizontal" id="clipnova-panels">
          {/* тФАтФА PANEL LEFT тАФ Buffer Matrix тФАтФАтФАтФАтФАтФАтФАтФА */}
          {panelLeftVisible && (
            <>
              <Panel
                id="panel-left"
                defaultSize="40%"
                minSize="15%"
              >
                <div
                  className={`cn-panel cn-panel-left${focusedPanel === 'left' ? ' cn-panel--focused' : ''}`}
                  onClick={() => handlePanelClick('left')}
                  style={{ height: '100%' }}
                >
                  <BufferMatrix
                    clips={clips}
                    activeClipId={activeClip?.id ?? null}
                    onClipClick={handleClipClick}
                    viewMode={viewMode}
                    onViewModeChange={setViewMode}
                    isComposeActive={activeSection === 'compose'}
                    isNotesActive={activeSection === 'notes'}
                    onCreateNoteFromClips={handleCreateNoteFromClips}
                    onCreateComposeFromClips={handleCreateComposeFromClips}
                    onAddClipsToCollection={handleAddClipsToCollection}
                  />
                </div>
              </Panel>
              <Separator className="cn-resizer" />
            </>
          )}

          {/* тФАтФА PANEL CENTER тАФ Focus Area тФАтФАтФАтФАтФАтФАтФАтФА */}
          <Panel
            id="panel-center"
            defaultSize="60%"
            minSize="15%"
          >
            <div
              className={`cn-panel cn-panel-center${focusedPanel === 'center' ? ' cn-panel--focused' : ''}`}
              onClick={() => handlePanelClick('center')}
              style={{ height: '100%' }}
            >
              <Suspense fallback={<div className="cn-panel__loading">{loadingLabel}</div>}>
                {renderCenterContent()}
              </Suspense>
            </div>
          </Panel>
        </Group>
      </div>

      <StatusBar
        activeSection={activeSection}
        onActivateSection={handleActivateSection}
        panelLeftVisible={panelLeftVisible}
        onTogglePanelLeft={handleTogglePanelLeft}
        clipCount={clips.length}
        activeClip={activeClip}
      />

      {/* тФАтФА Spotlight Search Overlay тФАтФА */}
      {isSpotlightOpen && (
        <SpotlightSearch
          isOpen={isSpotlightOpen}
          onClose={() => setIsSpotlightOpen(false)}
          onSelectClip={handleClipClick}
          onCreateNote={handleCreateNoteFromClips}
          onAddToCollection={handleAddClipsToCollection}
        />
      )}

      {isCollectionPickerOpen && (
        <div className="cn-layout__picker-backdrop" onClick={closeCollectionPicker}>
          <div className="cn-layout__picker" onClick={(event) => event.stopPropagation()}>
            <div className="cn-layout__picker-header">
              <span className="cn-layout__picker-title">{t('selection.add_to_collection')}</span>
              <span className="cn-layout__picker-count">{pendingCollectionClipIds.length}</span>
            </div>

            <div className="cn-layout__picker-list">
              {collections.length === 0 ? (
                <div className="cn-layout__picker-empty">
                  {t('collections.no_collections', 'NO COLLECTIONS YET')}
                </div>
              ) : (
                collections.map((collection) => (
                  <button
                    key={collection.id}
                    className="cn-layout__picker-item"
                    onClick={() => void handleAssignToExistingCollection(collection.id)}
                  >
                    <span className="cn-layout__picker-item-name">{collection.name}</span>
                    <span className="cn-layout__picker-item-count">{collection.clip_count}</span>
                  </button>
                ))
              )}
            </div>

            <div className="cn-layout__picker-create">
              <input
                className="cn-layout__picker-input"
                value={newCollectionName}
                onChange={(event) => setNewCollectionName(event.target.value)}
                placeholder={t('collections.name_placeholder', 'Collection name...')}
                onKeyDown={(event) => {
                  if (event.key === 'Enter') {
                    void handleCreateCollectionForSelection();
                  }
                  if (event.key === 'Escape') {
                    closeCollectionPicker();
                  }
                }}
                autoFocus
              />
              <div className="cn-layout__picker-actions">
                <button className="cn-layout__picker-action" onClick={closeCollectionPicker}>
                  {t('actions.cancel')}
                </button>
                <button
                  className="cn-layout__picker-action cn-layout__picker-action--primary"
                  onClick={() => void handleCreateCollectionForSelection()}
                  disabled={!newCollectionName.trim()}
                >
                  {t('actions.create_collection')}
                </button>
              </div>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
