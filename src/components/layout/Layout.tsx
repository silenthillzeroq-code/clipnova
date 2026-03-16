import { useState, useCallback, useEffect } from 'react';

import { Panel, Group, Separator } from 'react-resizable-panels';
import { TopBar } from './TopBar';
import { StatusBar } from './StatusBar';
import { BufferMatrix } from '../clips/BufferMatrix';
import { ClipDetail } from '../clips/ClipDetail';
import { NotesView } from '../notes/NotesView';
import { ComposeView } from '../compose/ComposeView';
import { ToolsView } from '../tools/ToolsView';
import { StatsView } from '../stats/StatsView';
import { SettingsView } from '../settings/SettingsView';
import { useClipStore } from '../../store/clipStore';
import { useClipEvents } from '../../lib/useClipEvents';
import type { Clip, SectionId } from '../../lib/types';
import './Layout.css';

export function Layout() {

  const [activeSection, setActiveSection] = useState<SectionId | null>(null);
  const [panelLeftVisible, setPanelLeftVisible] = useState(true);
  const [focusedPanel, setFocusedPanel] = useState<'left' | 'center' | 'right' | null>(null);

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

  return (
    <div style={{ display: 'flex', flexDirection: 'column', height: '100vh', overflow: 'hidden' }}>
      <TopBar
        activeSection={activeSection}
        onActivateSection={handleActivateSection}
        onCollapseSection={handleCollapseSection}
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
      />
    </div>
  );
}
