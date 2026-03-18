import { useState, useCallback, useEffect } from 'react';

import { Panel, Group, Separator } from 'react-resizable-panels';
import { invoke } from '@tauri-apps/api/core';
import { TopBar } from './TopBar';
import { StatusBar } from './StatusBar';
import { BufferMatrix } from '../clips/BufferMatrix';
import { ClipDetail } from '../clips/ClipDetail';
import { NotesView } from '../notes/NotesView';
import { ComposeView } from '../compose/ComposeView';
import { ToolsView } from '../tools/ToolsView';
import { StatsView } from '../stats/StatsView';
import { SettingsView } from '../settings/SettingsView';
import { CollectionsView } from '../collections/CollectionsView';
import { SpotlightSearch } from '../clips/SpotlightSearch';
import { useClipStore } from '../../store/clipStore';
import { useNoteStore } from '../../store/noteStore';
import { useComposeStore } from '../../store/composeStore';
import { useClipEvents } from '../../lib/useClipEvents';
import type { Clip, SectionId, ComposeDocument } from '../../lib/types';
import './Layout.css';

export function Layout() {

  const [activeSection, setActiveSection] = useState<SectionId | null>(null);
  const [panelLeftVisible, setPanelLeftVisible] = useState(true);
  const [focusedPanel, setFocusedPanel] = useState<'left' | 'center' | 'right' | null>(null);
  const [isSpotlightOpen, setIsSpotlightOpen] = useState(false);

  const clips = useClipStore((s) => s.clips);
  const activeClip = useClipStore((s) => s.activeClip);
  const viewMode = useClipStore((s) => s.viewMode);
  const loadClips = useClipStore((s) => s.loadClips);
  const setActiveClip = useClipStore((s) => s.setActiveClip);
  const setViewMode = useClipStore((s) => s.setViewMode);

  useClipEvents();

  useEffect(() => {
    loadClips();
  }, [loadClips]);

  const showRightPanel = activeSection === 'settings';

  const handleActivateSection = useCallback((id: SectionId) => {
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

  // ── Create Note from selected clips ────────
  const createNote = useNoteStore((s) => s.createNote);
  const selectNote = useNoteStore((s) => s.selectNote);
  const allClips = useClipStore((s) => s.clips);

  const handleCreateNoteFromClips = useCallback(async (clipIds: string[]) => {
    const selected = clipIds.map((id) => allClips.find((c) => c.id === id)).filter(Boolean) as Clip[];
    if (selected.length === 0) return;

    // Build HTML content from clips
    const htmlParts = selected.map((clip) => {
      if (clip.content_type === 'code') {
        return `<pre><code>${clip.content.replace(/</g, '&lt;').replace(/>/g, '&gt;')}</code></pre>`;
      }
      if (clip.content_type === 'link') {
        return `<p><a href="${clip.content}">${clip.content}</a></p>`;
      }
      if (clip.content_type === 'image') {
        return `<p>[Image clip: ${clip.id.slice(0, 8)}]</p>`;
      }
      // text/file — wrap in paragraphs
      return clip.content
        .split('\n')
        .map((line) => `<p>${line || '<br>'}</p>`)
        .join('');
    });

    const content = htmlParts.join('<hr>');
    const defaultTitle = `Note from ${selected.length} clips`;

    try {
      // Create note via store (sets activeNote)
      await createNote(defaultTitle);
      // Get the newly created note
      const newNote = useNoteStore.getState().activeNote;
      if (newNote) {
        // Update content
        await invoke('update_note', {
          id: newNote.id,
          title: defaultTitle,
          content,
          tags: null,
        });
        // Refresh note in store
        await selectNote(newNote.id);
      }
      // Switch to notes section
      setActiveSection('notes');
    } catch (e) {
      console.error('[Layout] createNoteFromClips failed:', e);
    }
  }, [allClips, createNote, selectNote]);

  // ── Create Compose from selected clips ─────
  const loadDocuments = useComposeStore((s) => s.loadDocuments);
  const addBlock = useComposeStore((s) => s.addBlock);

  const handleCreateComposeFromClips = useCallback(async (clipIds: string[]) => {
    const selected = clipIds.map((id) => allClips.find((c) => c.id === id)).filter(Boolean) as Clip[];
    if (selected.length === 0) return;

    try {
      const doc = await invoke<ComposeDocument>('create_compose_document', {
        title: `Compose from ${selected.length} clips`,
        template: null,
      });

      // Add blocks for each clip
      let offsetY = 60;
      for (const clip of selected) {
        await invoke('add_compose_block', {
          documentId: doc.id,
          blockType: clip.content_type ?? 'text',
          content: clip.content ?? '',
          x: 60,
          y: offsetY,
          width: 400,
          height: 120,
          sortOrder: offsetY,
          sourceClipId: clip.id,
        });
        offsetY += 150;
      }

      // Reload documents and set active
      await loadDocuments();
      useComposeStore.getState().selectDocument(doc.id);

      // Switch to compose section
      setActiveSection('compose');
    } catch (e) {
      console.error('[Layout] createComposeFromClips failed:', e);
    }
  }, [allClips, loadDocuments, addBlock]);

  // ── Add clips to collection (placeholder until Collections UI is built) ──
  const handleAddClipsToCollection = useCallback(async (clipIds: string[]) => {
    // Will be implemented in Feature 2 (Collections UI)
    // For now, show a simple prompt
    const name = prompt(`Add ${clipIds.length} clips to collection. Enter collection name:`);
    if (!name) return;
    try {
      await invoke('create_collection', { name });
      // Get the new collection
      const collections = await invoke<{ id: string; name: string }[]>('list_collections', {});
      const created = collections.find((c) => c.name === name);
      if (created) {
        for (const clipId of clipIds) {
          await invoke('add_clip_to_collection', { collectionId: created.id, clipId });
        }
      }
    } catch (e) {
      console.error('[Layout] addClipsToCollection failed:', e);
    }
  }, []);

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
          {/* ── PANEL LEFT — Buffer Matrix ──────── */}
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

          {/* ── PANEL CENTER — Focus Area ──────── */}
          <Panel
            id="panel-center"
            defaultSize={showRightPanel ? '40%' : '60%'}
            minSize="15%"
          >
            <div
              className={`cn-panel cn-panel-center${focusedPanel === 'center' ? ' cn-panel--focused' : ''}`}
              onClick={() => handlePanelClick('center')}
              style={{ height: '100%' }}
            >
              {activeSection === 'notes' ? (
                <NotesView />
              ) : activeSection === 'compose' ? (
                <ComposeView />
              ) : activeSection === 'tools' ? (
                <ToolsView />
              ) : activeSection === 'stats' ? (
                <StatsView />
              ) : activeSection === 'collections' ? (
                <CollectionsView />
              ) : (
                <ClipDetail clip={activeClip} />
              )}
            </div>
          </Panel>

          {/* ── PANEL RIGHT — Settings / Context ── */}
          {showRightPanel && (
            <>
              <Separator className="cn-resizer" />
              <Panel
                id="panel-right"
                defaultSize="20%"
                minSize="15%"
              >
                <div
                  className={`cn-panel cn-panel-right${focusedPanel === 'right' ? ' cn-panel--focused' : ''}`}
                  onClick={() => handlePanelClick('right')}
                  style={{ height: '100%' }}
                >
                  <SettingsView />
                </div>
              </Panel>
            </>
          )}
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

      {/* ── Spotlight Search Overlay ── */}
      <SpotlightSearch
        isOpen={isSpotlightOpen}
        onClose={() => setIsSpotlightOpen(false)}
        onSelectClip={handleClipClick}
        onCreateNote={handleCreateNoteFromClips}
        onAddToCollection={handleAddClipsToCollection}
      />
    </div>
  );
}
