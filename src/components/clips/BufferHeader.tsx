import { useTranslation } from 'react-i18next';
import { LayoutGrid, List, Calendar } from 'lucide-react';
import type { ViewMode } from '../../lib/types';
import './BufferHeader.css';

interface BufferHeaderProps {
  clipCount: number;
  viewMode: ViewMode;
  onViewModeChange: (mode: ViewMode) => void;
}

export function BufferHeader({ clipCount, viewMode, onViewModeChange }: BufferHeaderProps) {
  const { t } = useTranslation();

  return (
    <div className="cn-buffer-header">
      <div className="cn-buffer-header__left">
        <span className="cn-buffer-header__title">{t('panels.buffer')}</span>
        <span className="cn-buffer-header__count">
          <span className="cn-buffer-header__count-dot" />
          {clipCount}
        </span>
      </div>
      <div className="cn-buffer-header__right">
        <button
          className={`cn-buffer-header__mode-btn${viewMode === 'matrix' ? ' cn-buffer-header__mode-btn--active' : ''}`}
          onClick={() => onViewModeChange('matrix')}
          title="Matrix"
        >
          <LayoutGrid size={14} />
        </button>
        <button
          className={`cn-buffer-header__mode-btn${viewMode === 'list' ? ' cn-buffer-header__mode-btn--active' : ''}`}
          onClick={() => onViewModeChange('list')}
          title="List"
        >
          <List size={14} />
        </button>
        <button
          className={`cn-buffer-header__mode-btn${viewMode === 'calendar' ? ' cn-buffer-header__mode-btn--active' : ''}`}
          onClick={() => onViewModeChange('calendar')}
          title="Calendar"
        >
          <Calendar size={14} />
        </button>
      </div>
    </div>
  );
}
