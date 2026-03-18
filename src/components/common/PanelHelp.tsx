// PanelHelp.tsx — "?" help tooltip for each section
import { useState, useRef, useEffect } from 'react';
import { useTranslation } from 'react-i18next';
import { IconHelp, IconClose } from './BrutalIcons';
import './PanelHelp.css';



interface PanelHelpProps {
  section: string;
}

const HELP_ICONS: Record<string, string[]> = {
  buffer: ['📋', '✅', '🔗', '📌', '⭐', '🔍', '🏷️', '📂', '📝'],
  notes: ['📝', '/', '🔤', '📊', '📤', '⏲️', '🖱️'],
  compose: ['🧩', '🔗', '📷', '📐', '📤', '🤖', '🗂️'],
  tools: ['🔑', '🧮', '📅', '🎨', '📝', '🔤', '🔗'],
  collections: ['📁', '🎨', '✏️', '🔍', '➕'],
  settings: ['🎨', '🤖', '🔒', '⌨️', '💾'],
  stats: ['📊', '🔥', '📈', '🏆'],
};

export function PanelHelp({ section }: PanelHelpProps) {
  const { t } = useTranslation();
  const [open, setOpen] = useState(false);
  const ref = useRef<HTMLDivElement>(null);

  // Close on outside click
  useEffect(() => {
    if (!open) return;
    const handler = (e: MouseEvent) => {
      if (ref.current && !ref.current.contains(e.target as Node)) setOpen(false);
    };
    document.addEventListener('mousedown', handler);
    return () => document.removeEventListener('mousedown', handler);
  }, [open]);

  const icons = HELP_ICONS[section];
  const title = t(`help_panel.${section}.title`);
  const items = t(`help_panel.${section}.items`, { returnObjects: true }) as { label: string; shortcut?: string }[];

  if (!items || !icons) return null;

  return (
    <div ref={ref} className="cn-panel-help">
      <button
        className={`cn-panel-help__trigger${open ? ' cn-panel-help__trigger--active' : ''}`}
        onClick={() => setOpen(!open)}
        title={t('tooltips.help', 'Help')}
      >
        <IconHelp size={14} />
      </button>

      {open && (
        <div className="cn-panel-help__popup">
          <div className="cn-panel-help__header">
            <span className="cn-panel-help__title">{title}</span>
            <button className="cn-panel-help__close" onClick={() => setOpen(false)}>
              <IconClose size={12} />
            </button>
          </div>
          <div className="cn-panel-help__items">
            {items.map((item, i) => (
              <div key={i} className="cn-panel-help__item">
                <span className="cn-panel-help__item-icon">{icons[i]}</span>
                <span className="cn-panel-help__item-label">{item.label}</span>
                {item.shortcut && (
                  <span className="cn-panel-help__item-shortcut">{item.shortcut}</span>
                )}
              </div>
            ))}
          </div>
        </div>
      )}
    </div>
  );
}
