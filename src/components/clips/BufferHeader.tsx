import { useTranslation } from 'react-i18next';
import { IconLayoutGrid, IconList, IconCalendar } from '../common/BrutalIcons';
import type { ViewMode } from '../../lib/types';
import './BufferHeader.css';

interface BufferHeaderProps {
  clipCount: number;
  viewMode: ViewMode;
  onViewModeChange: (mode: ViewMode) => void;
  onCalendarToggle: () => void;
  isCalendarOpen: boolean;
}

export function BufferHeader({ clipCount, viewMode, onViewModeChange, onCalendarToggle, isCalendarOpen }: BufferHeaderProps) {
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
          title={t('tooltips.matrix_view')}
        >
          <IconLayoutGrid size={14} />
        </button>
        <button
          className={`cn-buffer-header__mode-btn${viewMode === 'list' ? ' cn-buffer-header__mode-btn--active' : ''}`}
          onClick={() => onViewModeChange('list')}
          title={t('tooltips.list_view')}
        >
          <IconList size={14} />
        </button>
        <button
          className={`cn-buffer-header__mode-btn${isCalendarOpen ? ' cn-buffer-header__mode-btn--active' : ''}`}
          onClick={onCalendarToggle}
          title={t('tooltips.calendar_view')}
        >
          <IconCalendar size={14} />
        </button>
      </div>
    </div>
  );
}
