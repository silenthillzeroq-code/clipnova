import { useTranslation } from 'react-i18next';
import './ToolGrid.css';

const TOOL_IDS = [
  'uuid', 'password', 'calc', 'date',
  'lorem', 'color', 'base64', 'hash',
  'timestamp', 'counter', 'case', 'url_encode',
  'units', 'date_calc', 'translit', 'json_fmt',
] as const;

export type ToolId = (typeof TOOL_IDS)[number];

interface ToolGridProps {
  activeTool: ToolId | null;
  onSelectTool: (toolId: ToolId) => void;
}

export function ToolGrid({ activeTool, onSelectTool }: ToolGridProps) {
  const { t } = useTranslation();

  return (
    <div className="cn-tools-grid">
      {TOOL_IDS.map((id) => (
        <button
          key={id}
          className={`cn-tools-grid__btn${activeTool === id ? ' cn-tools-grid__btn--active' : ''}`}
          onClick={() => onSelectTool(id)}
        >
          {t(`tools.${id}`)}
        </button>
      ))}
    </div>
  );
}
