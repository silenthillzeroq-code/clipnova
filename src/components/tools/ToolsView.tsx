import { useTranslation } from 'react-i18next';
import { useState, useCallback } from 'react';
import { ToolSidebar } from './ToolSidebar';
import type { ToolId } from './ToolSidebar';
import { ToolRunner } from './ToolRunner';
import './ToolsView.css';

export function ToolsView() {
  const { t } = useTranslation();
  const [activeTool, setActiveTool] = useState<ToolId | null>(null);
  const [history, setHistory] = useState<{ tool: string; value: string; time: number }[]>([]);

  const handleSelectTool = useCallback((toolId: ToolId) => {
    setActiveTool(toolId);
  }, []);

  const pushHistory = useCallback((tool: string, value: string) => {
    setHistory((prev) => [{ tool, value, time: Date.now() }, ...prev].slice(0, 10));
  }, []);

  const handleCopyHistory = useCallback((value: string) => {
    navigator.clipboard.writeText(value);
  }, []);

  return (
    <div className="cn-tools-view">
      <div className="cn-tools-view__main">
        <ToolSidebar activeTool={activeTool} onSelectTool={handleSelectTool} />
        <ToolRunner toolId={activeTool} onResult={pushHistory} />
      </div>
      {/* History strip */}
      {history.length > 0 && (
        <div className="cn-tools-view__history">
          <span className="cn-tools-view__history-label">{t('tools.history', 'HISTORY')}</span>
          <div className="cn-tools-view__history-items">
            {history.map((h, i) => (
              <button
                key={i}
                className="cn-tools-view__history-item"
                onClick={() => handleCopyHistory(h.value)}
                title={`${h.tool}: ${h.value.slice(0, 80)} — click to copy`}
              >
                <span className="cn-tools-view__history-tool">{h.tool}</span>
                <span className="cn-tools-view__history-val">{h.value.slice(0, 40)}{h.value.length > 40 ? '…' : ''}</span>
              </button>
            ))}
          </div>
        </div>
      )}
    </div>
  );
}
