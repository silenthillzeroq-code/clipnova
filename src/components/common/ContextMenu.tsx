// ContextMenu.tsx — Reusable custom right-click menu
import { useEffect, useRef, useCallback } from 'react';
import type { CSSProperties } from 'react';
import './ContextMenu.css';

export interface ContextMenuItem {
  id: string;
  label: string;
  icon?: (props: { size?: number; className?: string; style?: CSSProperties }) => React.JSX.Element;
  danger?: boolean;
  disabled?: boolean;
}

export interface ContextMenuSeparator {
  type: 'separator';
}

export interface ContextMenuLabel {
  type: 'label';
  text: string;
}

export type ContextMenuEntry = ContextMenuItem | ContextMenuSeparator | ContextMenuLabel;

interface ContextMenuProps {
  x: number;
  y: number;
  items: ContextMenuEntry[];
  onSelect: (id: string) => void;
  onClose: () => void;
}

export function ContextMenu({ x, y, items, onSelect, onClose }: ContextMenuProps) {
  const menuRef = useRef<HTMLDivElement>(null);

  // Adjust position to keep within viewport
  useEffect(() => {
    const menu = menuRef.current;
    if (!menu) return;
    const rect = menu.getBoundingClientRect();
    const vw = window.innerWidth;
    const vh = window.innerHeight;

    let adjustedX = x;
    let adjustedY = y;

    if (x + rect.width > vw) adjustedX = vw - rect.width - 4;
    if (y + rect.height > vh) adjustedY = vh - rect.height - 4;
    if (adjustedX < 0) adjustedX = 4;
    if (adjustedY < 0) adjustedY = 4;

    menu.style.left = `${adjustedX}px`;
    menu.style.top = `${adjustedY}px`;
  }, [x, y]);

  // Close on Escape
  useEffect(() => {
    const handler = (e: KeyboardEvent) => {
      if (e.key === 'Escape') { e.preventDefault(); onClose(); }
    };
    window.addEventListener('keydown', handler);
    return () => window.removeEventListener('keydown', handler);
  }, [onClose]);

  const handleClick = useCallback(
    (item: ContextMenuItem) => {
      if (item.disabled) return;
      onSelect(item.id);
      onClose();
    },
    [onSelect, onClose],
  );

  return (
    <>
      <div className="cn-ctx-overlay" onClick={onClose} onContextMenu={(e) => { e.preventDefault(); onClose(); }} />
      <div
        ref={menuRef}
        className="cn-ctx"
        style={{ left: x, top: y }}
      >
        {items.map((entry, i) => {
          if ('type' in entry && entry.type === 'separator') {
            return <div key={`sep-${i}`} className="cn-ctx__sep" />;
          }
          if ('type' in entry && entry.type === 'label') {
            return <div key={`lbl-${i}`} className="cn-ctx__label">{entry.text}</div>;
          }
          const item = entry as ContextMenuItem;
          const Icon = item.icon;
          return (
            <button
              key={item.id}
              className={`cn-ctx__item${item.danger ? ' cn-ctx__item--danger' : ''}${item.disabled ? ' cn-ctx__item--disabled' : ''}`}
              onClick={() => handleClick(item)}
              disabled={item.disabled}
            >
              {Icon && <Icon size={14} />}
              <span>{item.label}</span>
            </button>
          );
        })}
      </div>
    </>
  );
}
