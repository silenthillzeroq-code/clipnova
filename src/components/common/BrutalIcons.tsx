// BrutalIcons.tsx — Custom geometric SVG icons for ClipNova
// Design: Spatial Brutalism — sharp 90° angles, heavy strokes, no curves
// All icons use currentColor for theme adaptivity, --accent-1 for highlights

import type { CSSProperties } from 'react';

interface IconProps {
  size?: number;
  className?: string;
  style?: CSSProperties;
  strokeWidth?: number;
}

/* ── Helper: SVG shell ────────────────────── */
function Svg({ size = 24, className, style, children }: IconProps & { children: React.ReactNode }) {
  return (
    <svg
      xmlns="http://www.w3.org/2000/svg"
      viewBox="0 0 24 24"
      width={size}
      height={size}
      fill="none"
      stroke="currentColor"
      strokeWidth="2"
      strokeLinecap="square"
      strokeLinejoin="miter"
      className={className}
      style={style}
    >
      {children}
    </svg>
  );
}

/* ════════════════════════════════════════════
   SECTION ICONS (Nav menu, TopBar, Welcome)
   ════════════════════════════════════════════ */

/** Clipboard / Buffer — stacked pages with bracket accent */
export function IconBuffer({ size, className, style }: IconProps) {
  return (
    <Svg size={size} className={className} style={style}>
      {/* Back page */}
      <rect x="6" y="2" width="14" height="18" strokeWidth="2" />
      {/* Front page */}
      <rect x="4" y="4" width="14" height="18" fill="var(--bg-panel, #1a1a2e)" strokeWidth="2" />
      {/* Content lines */}
      <line x1="7" y1="10" x2="15" y2="10" strokeWidth="1.5" />
      <line x1="7" y1="13" x2="13" y2="13" strokeWidth="1.5" />
      <line x1="7" y1="16" x2="11" y2="16" strokeWidth="1.5" />
    </Svg>
  );
}

/** Search — angular magnifying glass with crosshair */
export function IconSearch({ size, className, style }: IconProps) {
  return (
    <Svg size={size} className={className} style={style}>
      {/* Angular lens (diamond/square rotated) */}
      <rect x="4" y="4" width="12" height="12" strokeWidth="2" />
      {/* Handle */}
      <line x1="16" y1="16" x2="21" y2="21" strokeWidth="2.5" />
      {/* Crosshair center */}
      <line x1="10" y1="7" x2="10" y2="13" strokeWidth="1.5" />
      <line x1="7" y1="10" x2="13" y2="10" strokeWidth="1.5" />
    </Svg>
  );
}

/** Collection — brutal crate/box with dividers */
export function IconCollection({ size, className, style }: IconProps) {
  return (
    <Svg size={size} className={className} style={style}>
      {/* Outer box */}
      <rect x="2" y="3" width="20" height="18" strokeWidth="2" />
      {/* Top shelf divider */}
      <line x1="2" y1="8" x2="22" y2="8" strokeWidth="2" />
      {/* Vertical divider */}
      <line x1="12" y1="8" x2="12" y2="21" strokeWidth="1.5" />
      {/* Top label / tab */}
      <rect x="5" y="4.5" width="6" height="2" fill="var(--accent-1)" stroke="none" />
    </Svg>
  );
}

/** Notes — document with angular fold and lines */
export function IconNotes({ size, className, style }: IconProps) {
  return (
    <Svg size={size} className={className} style={style}>
      {/* Page body */}
      <path d="M4 2 L16 2 L20 6 L20 22 L4 22 Z" strokeWidth="2" />
      {/* Corner fold */}
      <path d="M16 2 L16 6 L20 6" strokeWidth="2" />
      {/* Text lines */}
      <line x1="7" y1="10" x2="17" y2="10" strokeWidth="1.5" />
      <line x1="7" y1="13" x2="15" y2="13" strokeWidth="1.5" />
      <line x1="7" y1="16" x2="13" y2="16" strokeWidth="1.5" />
      {/* Accent mark */}
      <rect x="7" y="6.5" width="4" height="1.5" fill="var(--accent-1)" stroke="none" />
    </Svg>
  );
}

/** Compose — canvas grid with connected blocks */
export function IconCompose({ size, className, style }: IconProps) {
  return (
    <Svg size={size} className={className} style={style}>
      {/* Row 1 */}
      <rect x="2" y="3" width="8" height="4" strokeWidth="2" />
      <rect x="12" y="3" width="10" height="4" strokeWidth="2" />
      {/* Divider */}
      <line x1="2" y1="10" x2="22" y2="10" strokeWidth="1.5" strokeDasharray="2 2" />
      {/* Row 2 */}
      <rect x="2" y="13" width="6" height="4" strokeWidth="2" />
      <rect x="10" y="13" width="6" height="4" strokeWidth="2" />
      <rect x="18" y="13" width="4" height="4" strokeWidth="2" />
      {/* Row 3 */}
      <rect x="2" y="19" width="20" height="3" strokeWidth="2" />
      {/* Accent tab */}
      <rect x="4" y="4.5" width="4" height="1.5" fill="var(--accent-1)" stroke="none" />
    </Svg>
  );
}

/** Tools — angular wrench / spanner */
export function IconTools({ size, className, style }: IconProps) {
  return (
    <Svg size={size} className={className} style={style}>
      {/* Wrench head (angular U shape) */}
      <path d="M6 2 L6 8 L10 8 L10 2" strokeWidth="2" />
      {/* Wrench shaft */}
      <rect x="6" y="8" width="4" height="10" strokeWidth="2" />
      {/* Bottom */}
      <line x1="4" y1="18" x2="12" y2="18" strokeWidth="2" />
      {/* Gear accent (right side) */}
      <rect x="15" y="3" width="6" height="6" strokeWidth="2" />
      <line x1="18" y1="3" x2="18" y2="0" strokeWidth="1.5" />
      <line x1="18" y1="9" x2="18" y2="12" strokeWidth="1.5" />
      <line x1="15" y1="6" x2="12" y2="6" strokeWidth="1.5" />
      <line x1="21" y1="6" x2="24" y2="6" strokeWidth="1.5" />
      {/* Gear center */}
      <rect x="16.5" y="4.5" width="3" height="3" fill="var(--accent-1)" stroke="none" />
    </Svg>
  );
}

/** Stats — angular bar chart with upward trend */
export function IconStats({ size, className, style }: IconProps) {
  return (
    <Svg size={size} className={className} style={style}>
      {/* Axes */}
      <path d="M3 3 L3 21 L21 21" strokeWidth="2" />
      {/* Bar 1 */}
      <rect x="5" y="14" width="3" height="7" strokeWidth="1.5" fill="currentColor" opacity="0.3" />
      {/* Bar 2 */}
      <rect x="10" y="10" width="3" height="11" strokeWidth="1.5" fill="currentColor" opacity="0.5" />
      {/* Bar 3 */}
      <rect x="15" y="5" width="3" height="16" strokeWidth="1.5" fill="var(--accent-1)" stroke="var(--accent-1)" />
      {/* Trend line */}
      <path d="M6 13 L11 9 L17 4" strokeWidth="1.5" strokeDasharray="2 2" />
    </Svg>
  );
}

/** Settings — angular gear / machine */
export function IconSettings({ size, className, style }: IconProps) {
  return (
    <Svg size={size} className={className} style={style}>
      {/* Center square */}
      <rect x="8" y="8" width="8" height="8" strokeWidth="2" />
      {/* Gear teeth — top/bottom/left/right */}
      <line x1="10" y1="8" x2="10" y2="4" strokeWidth="2" />
      <line x1="14" y1="8" x2="14" y2="4" strokeWidth="2" />
      <line x1="10" y1="16" x2="10" y2="20" strokeWidth="2" />
      <line x1="14" y1="16" x2="14" y2="20" strokeWidth="2" />
      <line x1="8" y1="10" x2="4" y2="10" strokeWidth="2" />
      <line x1="8" y1="14" x2="4" y2="14" strokeWidth="2" />
      <line x1="16" y1="10" x2="20" y2="10" strokeWidth="2" />
      <line x1="16" y1="14" x2="20" y2="14" strokeWidth="2" />
      {/* Center accent */}
      <rect x="10" y="10" width="4" height="4" fill="var(--accent-1)" stroke="none" />
    </Svg>
  );
}

/** Themes / Palette — angular paint bucket/palette */
export function IconThemes({ size, className, style }: IconProps) {
  return (
    <Svg size={size} className={className} style={style}>
      {/* Palette body (angular) */}
      <path d="M4 4 L20 4 L20 18 L14 18 L12 22 L10 18 L4 18 Z" strokeWidth="2" />
      {/* Color slots */}
      <rect x="6" y="7" width="3" height="3" fill="var(--accent-1)" stroke="none" />
      <rect x="11" y="7" width="3" height="3" fill="currentColor" opacity="0.4" stroke="none" />
      <rect x="16" y="7" width="3" height="3" fill="currentColor" opacity="0.2" stroke="none" />
      {/* Bottom row */}
      <rect x="6" y="12" width="3" height="3" fill="currentColor" opacity="0.6" stroke="none" />
      <rect x="11" y="12" width="3" height="3" fill="currentColor" opacity="0.15" stroke="none" />
      <rect x="16" y="12" width="3" height="3" fill="var(--accent-1)" opacity="0.5" stroke="none" />
    </Svg>
  );
}

/* ════════════════════════════════════════════
   UTILITY ICONS (smaller, for actions)
   ════════════════════════════════════════════ */

/** Copy — two stacked angular pages */
export function IconCopy({ size, className, style }: IconProps) {
  return (
    <Svg size={size} className={className} style={style}>
      <rect x="8" y="2" width="14" height="14" strokeWidth="2" />
      <path d="M2 8 L2 22 L16 22 L16 16" strokeWidth="2" fill="var(--bg-panel, none)" />
    </Svg>
  );
}

/** Delete / Trash — angular bin */
export function IconDelete({ size, className, style }: IconProps) {
  return (
    <Svg size={size} className={className} style={style}>
      {/* Lid */}
      <line x1="3" y1="6" x2="21" y2="6" strokeWidth="2" />
      <line x1="9" y1="4" x2="15" y2="4" strokeWidth="2" />
      {/* Body */}
      <path d="M5 6 L5 21 L19 21 L19 6" strokeWidth="2" />
      {/* Slats */}
      <line x1="9" y1="10" x2="9" y2="17" strokeWidth="1.5" />
      <line x1="12" y1="10" x2="12" y2="17" strokeWidth="1.5" />
      <line x1="15" y1="10" x2="15" y2="17" strokeWidth="1.5" />
    </Svg>
  );
}

/** Pin — angular pushpin */
export function IconPin({ size, className, style }: IconProps) {
  return (
    <Svg size={size} className={className} style={style}>
      {/* Pin head */}
      <rect x="7" y="2" width="10" height="8" strokeWidth="2" />
      {/* Needle */}
      <line x1="12" y1="10" x2="12" y2="22" strokeWidth="2" />
      {/* Cross bar */}
      <line x1="5" y1="10" x2="19" y2="10" strokeWidth="2" />
      {/* Accent */}
      <rect x="9" y="4" width="6" height="3" fill="var(--accent-1)" stroke="none" />
    </Svg>
  );
}

/** Star / Favorite — angular star (5-pointed, no curves) */
export function IconStar({ size, className, style }: IconProps) {
  return (
    <Svg size={size} className={className} style={style}>
      <path
        d="M12 2 L14.5 8.5 L21.5 9 L16.5 14 L18 21 L12 17.5 L6 21 L7.5 14 L2.5 9 L9.5 8.5 Z"
        strokeWidth="2"
        fill="none"
      />
    </Svg>
  );
}

/** Edit / Pencil — angular editing tool */
export function IconEdit({ size, className, style }: IconProps) {
  return (
    <Svg size={size} className={className} style={style}>
      {/* Pencil body */}
      <path d="M16 3 L21 8 L8 21 L3 21 L3 16 Z" strokeWidth="2" />
      {/* Divider line */}
      <line x1="14" y1="5" x2="19" y2="10" strokeWidth="1.5" />
      {/* Accent tip */}
      <path d="M3 16 L3 21 L8 21" strokeWidth="2" fill="var(--accent-1)" stroke="var(--accent-1)" />
    </Svg>
  );
}

/** Close / X — bold angular cross */
export function IconClose({ size, className, style }: IconProps) {
  return (
    <Svg size={size} className={className} style={style}>
      <line x1="4" y1="4" x2="20" y2="20" strokeWidth="2.5" />
      <line x1="20" y1="4" x2="4" y2="20" strokeWidth="2.5" />
    </Svg>
  );
}

/** Plus / Add — bold angular plus */
export function IconPlus({ size, className, style }: IconProps) {
  return (
    <Svg size={size} className={className} style={style}>
      <line x1="12" y1="4" x2="12" y2="20" strokeWidth="2.5" />
      <line x1="4" y1="12" x2="20" y2="12" strokeWidth="2.5" />
    </Svg>
  );
}

/** Home / Buffer — bracket with dot (matching ClipNova logo) */
export function IconHome({ size, className, style }: IconProps) {
  return (
    <Svg size={size} className={className} style={style}>
      {/* Left bracket */}
      <path d="M8 4 L4 4 L4 20 L8 20" strokeWidth="2.5" />
      {/* Right bracket */}
      <path d="M16 4 L20 4 L20 20 L16 20" strokeWidth="2.5" />
      {/* Center lightning (small) */}
      <path d="M14 7 L9 13 L13 13 L10 17 L15 11 L11 11 Z" fill="var(--accent-1)" stroke="none" />
    </Svg>
  );
}

/** Arrow Left — angular back arrow */
export function IconArrowLeft({ size, className, style }: IconProps) {
  return (
    <Svg size={size} className={className} style={style}>
      <line x1="20" y1="12" x2="4" y2="12" strokeWidth="2.5" />
      <path d="M4 12 L10 6" strokeWidth="2.5" />
      <path d="M4 12 L10 18" strokeWidth="2.5" />
    </Svg>
  );
}

/** Chevron Right — angular right pointer */
export function IconChevronRight({ size, className, style }: IconProps) {
  return (
    <Svg size={size} className={className} style={style}>
      <path d="M8 4 L16 12 L8 20" strokeWidth="2.5" fill="none" />
    </Svg>
  );
}

/** Chevron Left — angular left pointer */
export function IconChevronLeft({ size, className, style }: IconProps) {
  return (
    <Svg size={size} className={className} style={style}>
      <path d="M16 4 L8 12 L16 20" strokeWidth="2.5" fill="none" />
    </Svg>
  );
}

/** Globe / Language — angular world */
export function IconGlobe({ size, className, style }: IconProps) {
  return (
    <Svg size={size} className={className} style={style}>
      {/* Outer square (angular globe) */}
      <rect x="2" y="2" width="20" height="20" strokeWidth="2" />
      {/* Horizontal lines */}
      <line x1="2" y1="8" x2="22" y2="8" strokeWidth="1.5" />
      <line x1="2" y1="16" x2="22" y2="16" strokeWidth="1.5" />
      {/* Vertical center */}
      <line x1="12" y1="2" x2="12" y2="22" strokeWidth="1.5" />
      {/* Accent meridian */}
      <rect x="10" y="9" width="4" height="6" fill="var(--accent-1)" opacity="0.3" stroke="none" />
    </Svg>
  );
}

/** Lightbulb — angular brutal lamp */
export function IconLight({ size, className, style }: IconProps) {
  return (
    <Svg size={size} className={className} style={style}>
      {/* Bulb body (angular) */}
      <path d="M8 3 L16 3 L18 10 L15 14 L9 14 L6 10 Z" strokeWidth="2" />
      {/* Base */}
      <rect x="9" y="14" width="6" height="4" strokeWidth="2" />
      <line x1="9" y1="20" x2="15" y2="20" strokeWidth="2" />
      {/* Light rays */}
      <line x1="12" y1="6" x2="12" y2="9" strokeWidth="1.5" stroke="var(--accent-1)" />
      <line x1="9" y1="7" x2="9" y2="10" strokeWidth="1.5" stroke="var(--accent-1)" />
      <line x1="15" y1="7" x2="15" y2="10" strokeWidth="1.5" stroke="var(--accent-1)" />
    </Svg>
  );
}

/** Help — angular question inside brackets */
export function IconHelp({ size, className, style }: IconProps) {
  return (
    <Svg size={size} className={className} style={style}>
      {/* Bracket frame */}
      <path d="M7 3 L3 3 L3 21 L7 21" strokeWidth="2" />
      <path d="M17 3 L21 3 L21 21 L17 21" strokeWidth="2" />
      {/* Question mark */}
      <path d="M9 8 L9 7 L15 7 L15 11 L12 11 L12 14" strokeWidth="2" />
      <rect x="11" y="16" width="2" height="2" fill="var(--accent-1)" stroke="none" />
    </Svg>
  );
}

/** FolderPlus — angular crate with plus */
export function IconCollectionAdd({ size, className, style }: IconProps) {
  return (
    <Svg size={size} className={className} style={style}>
      {/* Box */}
      <rect x="2" y="5" width="20" height="16" strokeWidth="2" />
      {/* Tab */}
      <path d="M2 5 L2 3 L10 3 L12 5" strokeWidth="2" />
      {/* Plus */}
      <line x1="12" y1="10" x2="12" y2="18" strokeWidth="2" />
      <line x1="8" y1="14" x2="16" y2="14" strokeWidth="2" />
    </Svg>
  );
}

/** Image — angular frame with lightning (brutal photo) */
export function IconImage({ size, className, style }: IconProps) {
  return (
    <Svg size={size} className={className} style={style}>
      {/* Frame */}
      <rect x="2" y="3" width="20" height="18" strokeWidth="2" />
      {/* Mountain/landscape angular */}
      <path d="M2 17 L8 11 L12 15 L16 10 L22 17" strokeWidth="1.5" fill="currentColor" opacity="0.15" />
      {/* Sun dot */}
      <rect x="16" y="6" width="3" height="3" fill="var(--accent-1)" stroke="none" />
    </Svg>
  );
}

/* ════════════════════════════════════════════
   ADDITIONAL UTILITY ICONS
   ════════════════════════════════════════════ */

/** Save — floppy disk angular */
export function IconSave({ size, className, style }: IconProps) {
  return (
    <Svg size={size} className={className} style={style}>
      <rect x="3" y="2" width="18" height="20" strokeWidth="2" />
      <rect x="7" y="2" width="10" height="8" strokeWidth="1.5" />
      <rect x="7" y="14" width="10" height="8" strokeWidth="1.5" fill="var(--accent-1)" opacity="0.2" />
      <line x1="13" y1="3" x2="13" y2="9" strokeWidth="1.5" />
    </Svg>
  );
}

/** Eye / View — angular eye */
export function IconEye({ size, className, style }: IconProps) {
  return (
    <Svg size={size} className={className} style={style}>
      <path d="M2 12 L12 5 L22 12 L12 19 Z" strokeWidth="2" />
      <rect x="9" y="9" width="6" height="6" fill="var(--accent-1)" stroke="none" />
    </Svg>
  );
}

/** EyeOff — hidden eye */
export function IconEyeOff({ size, className, style }: IconProps) {
  return (
    <Svg size={size} className={className} style={style}>
      <path d="M2 12 L12 5 L22 12 L12 19 Z" strokeWidth="2" />
      <line x1="3" y1="3" x2="21" y2="21" strokeWidth="2.5" />
    </Svg>
  );
}

/** Bot / AI — angular robot face */
export function IconBot({ size, className, style }: IconProps) {
  return (
    <Svg size={size} className={className} style={style}>
      <rect x="4" y="6" width="16" height="14" strokeWidth="2" />
      <line x1="12" y1="2" x2="12" y2="6" strokeWidth="2" />
      <rect x="7" y="10" width="3" height="3" fill="var(--accent-1)" stroke="none" />
      <rect x="14" y="10" width="3" height="3" fill="var(--accent-1)" stroke="none" />
      <line x1="9" y1="16" x2="15" y2="16" strokeWidth="1.5" />
      <line x1="1" y1="12" x2="4" y2="12" strokeWidth="2" />
      <line x1="20" y1="12" x2="23" y2="12" strokeWidth="2" />
    </Svg>
  );
}

/** Link — chain link angular */
export function IconLink({ size, className, style }: IconProps) {
  return (
    <Svg size={size} className={className} style={style}>
      <path d="M8 8 L4 8 L4 16 L8 16" strokeWidth="2" />
      <path d="M16 8 L20 8 L20 16 L16 16" strokeWidth="2" />
      <line x1="8" y1="12" x2="16" y2="12" strokeWidth="2" />
    </Svg>
  );
}

/** Brain / AI Meta — angular brain */
export function IconBrain({ size, className, style }: IconProps) {
  return (
    <Svg size={size} className={className} style={style}>
      <rect x="3" y="3" width="18" height="18" strokeWidth="2" />
      <line x1="12" y1="3" x2="12" y2="21" strokeWidth="1.5" />
      <path d="M6 8 L10 12 L6 16" strokeWidth="1.5" fill="none" />
      <path d="M18 8 L14 12 L18 16" strokeWidth="1.5" fill="none" />
      <rect x="10" y="10" width="4" height="4" fill="var(--accent-1)" stroke="none" />
    </Svg>
  );
}

/** Zap / Lightning — bolt */
export function IconZap({ size, className, style }: IconProps) {
  return (
    <Svg size={size} className={className} style={style}>
      <path d="M15 2 L7 13 L12 13 L9 22 L17 11 L12 11 Z" strokeWidth="2" fill="var(--accent-1)" stroke="currentColor" />
    </Svg>
  );
}

/** Info — angular i in box */
export function IconInfo({ size, className, style }: IconProps) {
  return (
    <Svg size={size} className={className} style={style}>
      <rect x="4" y="2" width="16" height="20" strokeWidth="2" />
      <rect x="11" y="6" width="2" height="2" fill="var(--accent-1)" stroke="none" />
      <line x1="12" y1="10" x2="12" y2="18" strokeWidth="2" />
      <line x1="9" y1="18" x2="15" y2="18" strokeWidth="1.5" />
    </Svg>
  );
}

/** Tag — angular tag */
export function IconTag({ size, className, style }: IconProps) {
  return (
    <Svg size={size} className={className} style={style}>
      <path d="M2 2 L14 2 L22 12 L12 22 L2 12 Z" strokeWidth="2" />
      <rect x="6" y="6" width="3" height="3" fill="var(--accent-1)" stroke="none" />
    </Svg>
  );
}

/** Calendar — angular calendar grid */
export function IconCalendar({ size, className, style }: IconProps) {
  return (
    <Svg size={size} className={className} style={style}>
      <rect x="3" y="4" width="18" height="18" strokeWidth="2" />
      <line x1="3" y1="10" x2="21" y2="10" strokeWidth="2" />
      <line x1="8" y1="2" x2="8" y2="6" strokeWidth="2" />
      <line x1="16" y1="2" x2="16" y2="6" strokeWidth="2" />
      <rect x="6" y="13" width="3" height="3" fill="var(--accent-1)" stroke="none" />
    </Svg>
  );
}

/** Layout Grid — 4 squares */
export function IconLayoutGrid({ size, className, style }: IconProps) {
  return (
    <Svg size={size} className={className} style={style}>
      <rect x="3" y="3" width="8" height="8" strokeWidth="2" />
      <rect x="13" y="3" width="8" height="8" strokeWidth="2" />
      <rect x="3" y="13" width="8" height="8" strokeWidth="2" />
      <rect x="13" y="13" width="8" height="8" strokeWidth="2" />
    </Svg>
  );
}

/** List — horizontal lines */
export function IconList({ size, className, style }: IconProps) {
  return (
    <Svg size={size} className={className} style={style}>
      <rect x="3" y="4" width="3" height="3" fill="currentColor" stroke="none" />
      <line x1="9" y1="6" x2="21" y2="6" strokeWidth="2" />
      <rect x="3" y="10" width="3" height="3" fill="currentColor" stroke="none" />
      <line x1="9" y1="12" x2="21" y2="12" strokeWidth="2" />
      <rect x="3" y="17" width="3" height="3" fill="currentColor" stroke="none" />
      <line x1="9" y1="18" x2="21" y2="18" strokeWidth="2" />
    </Svg>
  );
}

/** CheckSquare — checked box */
export function IconCheckSquare({ size, className, style }: IconProps) {
  return (
    <Svg size={size} className={className} style={style}>
      <rect x="3" y="3" width="18" height="18" strokeWidth="2" />
      <path d="M7 12 L10 16 L17 8" strokeWidth="2.5" fill="none" />
    </Svg>
  );
}

/** Merge — converging arrows */
export function IconMerge({ size, className, style }: IconProps) {
  return (
    <Svg size={size} className={className} style={style}>
      <line x1="6" y1="3" x2="12" y2="12" strokeWidth="2" />
      <line x1="18" y1="3" x2="12" y2="12" strokeWidth="2" />
      <line x1="12" y1="12" x2="12" y2="22" strokeWidth="2.5" />
      <path d="M9 18 L12 22 L15 18" strokeWidth="2" fill="none" />
    </Svg>
  );
}

/** Layout — compose/canvas layout */
export function IconLayout({ size, className, style }: IconProps) {
  return (
    <Svg size={size} className={className} style={style}>
      <rect x="2" y="2" width="20" height="20" strokeWidth="2" />
      <line x1="2" y1="8" x2="22" y2="8" strokeWidth="1.5" />
      <line x1="10" y1="8" x2="10" y2="22" strokeWidth="1.5" />
    </Svg>
  );
}

/** Type — text input */
export function IconType({ size, className, style }: IconProps) {
  return (
    <Svg size={size} className={className} style={style}>
      <line x1="4" y1="4" x2="20" y2="4" strokeWidth="2.5" />
      <line x1="12" y1="4" x2="12" y2="20" strokeWidth="2.5" />
      <line x1="8" y1="20" x2="16" y2="20" strokeWidth="2" />
    </Svg>
  );
}

/** Eraser — angular eraser */
export function IconEraser({ size, className, style }: IconProps) {
  return (
    <Svg size={size} className={className} style={style}>
      <path d="M20 4 L10 14 L4 20 L14 20 L24 10 Z" strokeWidth="2" />
      <line x1="10" y1="14" x2="14" y2="20" strokeWidth="1.5" />
    </Svg>
  );
}

/** RotateCcw — reset/rotate */
export function IconRotate({ size, className, style }: IconProps) {
  return (
    <Svg size={size} className={className} style={style}>
      <path d="M4 8 L10 2" strokeWidth="2" fill="none" />
      <path d="M4 8 L4 14" strokeWidth="2" />
      <path d="M4 8 L20 8 L20 20 L4 20 L4 14" strokeWidth="2" fill="none" />
    </Svg>
  );
}

/** Sparkles — auto format */
export function IconSparkles({ size, className, style }: IconProps) {
  return (
    <Svg size={size} className={className} style={style}>
      <path d="M12 2 L14 8 L20 8 L15 12 L17 18 L12 14 L7 18 L9 12 L4 8 L10 8 Z" strokeWidth="1.5" fill="var(--accent-1)" opacity="0.3" />
      <rect x="18" y="2" width="2" height="5" fill="var(--accent-1)" stroke="none" />
      <rect x="17" y="3.5" width="5" height="2" fill="var(--accent-1)" stroke="none" />
    </Svg>
  );
}

/** SpellCheck — ABC with check */
export function IconSpellCheck({ size, className, style }: IconProps) {
  return (
    <Svg size={size} className={className} style={style}>
      <line x1="4" y1="18" x2="8" y2="6" strokeWidth="2" />
      <line x1="8" y1="6" x2="12" y2="18" strokeWidth="2" />
      <line x1="5" y1="14" x2="11" y2="14" strokeWidth="1.5" />
      <path d="M14 16 L17 20 L22 12" strokeWidth="2.5" fill="none" stroke="var(--accent-1)" />
    </Svg>
  );
}

/** Wand — magic wand */
export function IconWand({ size, className, style }: IconProps) {
  return (
    <Svg size={size} className={className} style={style}>
      <line x1="3" y1="21" x2="18" y2="6" strokeWidth="2.5" />
      <rect x="16" y="2" width="6" height="6" strokeWidth="1.5" fill="var(--accent-1)" opacity="0.3" />
      <line x1="19" y1="2" x2="19" y2="0" strokeWidth="1.5" />
      <line x1="22" y1="5" x2="24" y2="5" strokeWidth="1.5" />
    </Svg>
  );
}

/** Shield — security */
export function IconShield({ size, className, style }: IconProps) {
  return (
    <Svg size={size} className={className} style={style}>
      <path d="M12 2 L3 6 L3 14 L12 22 L21 14 L21 6 Z" strokeWidth="2" />
      <rect x="10" y="9" width="4" height="6" fill="var(--accent-1)" stroke="none" />
    </Svg>
  );
}

/** Sort — descending lines */
export function IconSort({ size, className, style }: IconProps) {
  return (
    <Svg size={size} className={className} style={style}>
      <line x1="4" y1="6" x2="20" y2="6" strokeWidth="2" />
      <line x1="4" y1="12" x2="16" y2="12" strokeWidth="2" />
      <line x1="4" y1="18" x2="12" y2="18" strokeWidth="2" />
      <path d="M18 14 L18 22 L21 19" strokeWidth="2" fill="none" />
    </Svg>
  );
}

/** Filter — sliders */
export function IconFilter({ size, className, style }: IconProps) {
  return (
    <Svg size={size} className={className} style={style}>
      <line x1="3" y1="6" x2="21" y2="6" strokeWidth="1.5" />
      <line x1="3" y1="12" x2="21" y2="12" strokeWidth="1.5" />
      <line x1="3" y1="18" x2="21" y2="18" strokeWidth="1.5" />
      <rect x="6" y="4" width="4" height="4" strokeWidth="1.5" fill="var(--accent-1)" />
      <rect x="14" y="10" width="4" height="4" strokeWidth="1.5" fill="var(--accent-1)" />
      <rect x="8" y="16" width="4" height="4" strokeWidth="1.5" fill="var(--accent-1)" />
    </Svg>
  );
}

/** Refresh — angular cycling arrows */
export function IconRefresh({ size, className, style }: IconProps) {
  return (
    <Svg size={size} className={className} style={style}>
      <path d="M20 8 L20 4 L16 4" strokeWidth="2" fill="none" />
      <path d="M20 4 L14 10 L8 4 L4 8 L4 16 L8 20" strokeWidth="2" fill="none" />
      <path d="M4 16 L4 20 L8 20" strokeWidth="2" fill="none" />
      <path d="M4 20 L10 14 L16 20 L20 16 L20 8" strokeWidth="2" fill="none" />
    </Svg>
  );
}

/** Pipette — eyedropper */
export function IconPipette({ size, className, style }: IconProps) {
  return (
    <Svg size={size} className={className} style={style}>
      <rect x="14" y="2" width="8" height="6" strokeWidth="2" />
      <line x1="14" y1="8" x2="4" y2="18" strokeWidth="2.5" />
      <path d="M4 18 L2 22 L6 20 Z" fill="var(--accent-1)" strokeWidth="1.5" />
    </Svg>
  );
}

/** Swap — bidirectional arrows */
export function IconSwap({ size, className, style }: IconProps) {
  return (
    <Svg size={size} className={className} style={style}>
      <line x1="4" y1="8" x2="20" y2="8" strokeWidth="2" />
      <path d="M16 4 L20 8 L16 12" strokeWidth="2" fill="none" />
      <line x1="20" y1="16" x2="4" y2="16" strokeWidth="2" />
      <path d="M8 12 L4 16 L8 20" strokeWidth="2" fill="none" />
    </Svg>
  );
}

/** ClipboardPaste — clipboard with arrow */
export function IconClipboardPaste({ size, className, style }: IconProps) {
  return (
    <Svg size={size} className={className} style={style}>
      <rect x="4" y="4" width="16" height="18" strokeWidth="2" />
      <rect x="8" y="2" width="8" height="4" strokeWidth="1.5" />
      <path d="M12 10 L12 18" strokeWidth="2" />
      <path d="M9 15 L12 18 L15 15" strokeWidth="2" fill="none" />
    </Svg>
  );
}

/** Download — angular download */
export function IconDownload({ size, className, style }: IconProps) {
  return (
    <Svg size={size} className={className} style={style}>
      <line x1="12" y1="3" x2="12" y2="16" strokeWidth="2.5" />
      <path d="M7 12 L12 17 L17 12" strokeWidth="2.5" fill="none" />
      <line x1="4" y1="21" x2="20" y2="21" strokeWidth="2.5" />
    </Svg>
  );
}

/** Upload */
export function IconUpload({ size, className, style }: IconProps) {
  return (
    <Svg size={size} className={className} style={style}>
      <line x1="12" y1="17" x2="12" y2="4" strokeWidth="2.5" />
      <path d="M7 8 L12 3 L17 8" strokeWidth="2.5" fill="none" />
      <line x1="4" y1="21" x2="20" y2="21" strokeWidth="2.5" />
    </Svg>
  );
}

/** Share */
export function IconShare({ size, className, style }: IconProps) {
  return (
    <Svg size={size} className={className} style={style}>
      <rect x="14" y="2" width="6" height="6" strokeWidth="2" />
      <rect x="14" y="16" width="6" height="6" strokeWidth="2" />
      <rect x="2" y="9" width="6" height="6" strokeWidth="2" />
      <line x1="8" y1="11" x2="14" y2="6" strokeWidth="1.5" />
      <line x1="8" y1="13" x2="14" y2="18" strokeWidth="1.5" />
    </Svg>
  );
}

/** ChevronDown */
export function IconChevronDown({ size, className, style }: IconProps) {
  return (
    <Svg size={size} className={className} style={style}>
      <path d="M4 8 L12 16 L20 8" strokeWidth="2.5" fill="none" />
    </Svg>
  );
}

/** Clock — angular clock */
export function IconClock({ size, className, style }: IconProps) {
  return (
    <Svg size={size} className={className} style={style}>
      <rect x="2" y="2" width="20" height="20" strokeWidth="2" />
      <line x1="12" y1="6" x2="12" y2="12" strokeWidth="2" />
      <line x1="12" y1="12" x2="17" y2="12" strokeWidth="2" />
      <rect x="11" y="11" width="2" height="2" fill="var(--accent-1)" stroke="none" />
    </Svg>
  );
}

/** Warning — angular triangle */
export function IconWarning({ size, className, style }: IconProps) {
  return (
    <Svg size={size} className={className} style={style}>
      <path d="M12 2 L22 20 L2 20 Z" strokeWidth="2" />
      <line x1="12" y1="9" x2="12" y2="14" strokeWidth="2" />
      <rect x="11" y="16" width="2" height="2" fill="var(--accent-1)" stroke="none" />
    </Svg>
  );
}

/** Menu — hamburger */
export function IconMenu({ size, className, style }: IconProps) {
  return (
    <Svg size={size} className={className} style={style}>
      <line x1="3" y1="6" x2="21" y2="6" strokeWidth="2.5" />
      <line x1="3" y1="12" x2="21" y2="12" strokeWidth="2.5" />
      <line x1="3" y1="18" x2="21" y2="18" strokeWidth="2.5" />
    </Svg>
  );
}

/** Check — checkmark */
export function IconCheck({ size, className, style }: IconProps) {
  return (
    <Svg size={size} className={className} style={style}>
      <path d="M4 12 L9 18 L20 6" strokeWidth="2.5" fill="none" />
    </Svg>
  );
}

/** Hash — # symbol */
export function IconHash({ size, className, style }: IconProps) {
  return (
    <Svg size={size} className={className} style={style}>
      <line x1="9" y1="3" x2="7" y2="21" strokeWidth="2.5" />
      <line x1="17" y1="3" x2="15" y2="21" strokeWidth="2.5" />
      <line x1="4" y1="9" x2="20" y2="9" strokeWidth="2" />
      <line x1="4" y1="15" x2="20" y2="15" strokeWidth="2" />
    </Svg>
  );
}

/** Key — angular key */
export function IconKey({ size, className, style }: IconProps) {
  return (
    <Svg size={size} className={className} style={style}>
      <rect x="2" y="8" width="8" height="8" strokeWidth="2" />
      <line x1="10" y1="12" x2="22" y2="12" strokeWidth="2" />
      <line x1="18" y1="12" x2="18" y2="8" strokeWidth="2" />
      <line x1="22" y1="12" x2="22" y2="8" strokeWidth="2" />
      <rect x="4" y="10" width="4" height="4" fill="var(--accent-1)" opacity="0.3" stroke="none" />
    </Svg>
  );
}

/** Calculator */
export function IconCalc({ size, className, style }: IconProps) {
  return (
    <Svg size={size} className={className} style={style}>
      <rect x="3" y="2" width="18" height="20" strokeWidth="2" />
      <rect x="6" y="5" width="12" height="5" strokeWidth="1.5" fill="var(--accent-1)" opacity="0.2" />
      <rect x="6" y="13" width="3" height="3" strokeWidth="1" />
      <rect x="11" y="13" width="3" height="3" strokeWidth="1" />
      <rect x="15" y="13" width="3" height="3" strokeWidth="1" />
      <rect x="6" y="17" width="3" height="3" strokeWidth="1" />
      <rect x="11" y="17" width="3" height="3" strokeWidth="1" />
      <rect x="15" y="17" width="3" height="3" strokeWidth="1" fill="var(--accent-1)" opacity="0.3" />
    </Svg>
  );
}

/** Braces — JSON/code */
export function IconBraces({ size, className, style }: IconProps) {
  return (
    <Svg size={size} className={className} style={style}>
      <path d="M8 3 L5 3 L5 10 L3 12 L5 14 L5 21 L8 21" strokeWidth="2" fill="none" />
      <path d="M16 3 L19 3 L19 10 L21 12 L19 14 L19 21 L16 21" strokeWidth="2" fill="none" />
      <rect x="11" y="11" width="2" height="2" fill="var(--accent-1)" stroke="none" />
    </Svg>
  );
}

/** Fingerprint — angular ID */
export function IconFingerprint({ size, className, style }: IconProps) {
  return (
    <Svg size={size} className={className} style={style}>
      <rect x="3" y="3" width="18" height="18" strokeWidth="2" />
      <rect x="7" y="7" width="10" height="10" strokeWidth="1.5" />
      <rect x="10" y="10" width="4" height="4" fill="var(--accent-1)" stroke="none" />
      <line x1="12" y1="3" x2="12" y2="7" strokeWidth="1" />
      <line x1="12" y1="17" x2="12" y2="21" strokeWidth="1" />
      <line x1="3" y1="12" x2="7" y2="12" strokeWidth="1" />
      <line x1="17" y1="12" x2="21" y2="12" strokeWidth="1" />
    </Svg>
  );
}

/** Translate — languages */
export function IconTranslate({ size, className, style }: IconProps) {
  return (
    <Svg size={size} className={className} style={style}>
      <line x1="3" y1="5" x2="15" y2="5" strokeWidth="2" />
      <line x1="9" y1="2" x2="9" y2="5" strokeWidth="2" />
      <path d="M5 5 L7 14 L11 14" strokeWidth="1.5" fill="none" />
      <line x1="14" y1="12" x2="17" y2="22" strokeWidth="2" />
      <line x1="17" y1="22" x2="20" y2="12" strokeWidth="2" />
      <line x1="15" y1="18" x2="19" y2="18" strokeWidth="1.5" />
    </Svg>
  );
}

/** ArrowRight — forward arrow */
export function IconArrowRight({ size, className, style }: IconProps) {
  return (
    <Svg size={size} className={className} style={style}>
      <line x1="4" y1="12" x2="20" y2="12" strokeWidth="2.5" />
      <path d="M14 6 L20 12 L14 18" strokeWidth="2.5" fill="none" />
    </Svg>
  );
}

/** ArrowMove — for arrow tool */
export function IconArrowMove({ size, className, style }: IconProps) {
  return (
    <Svg size={size} className={className} style={style}>
      <line x1="4" y1="20" x2="20" y2="4" strokeWidth="2.5" />
      <path d="M14 4 L20 4 L20 10" strokeWidth="2.5" fill="none" />
    </Svg>
  );
}

/** TextInput — cursor in box */
export function IconTextInput({ size, className, style }: IconProps) {
  return (
    <Svg size={size} className={className} style={style}>
      <rect x="3" y="4" width="18" height="16" strokeWidth="2" />
      <line x1="12" y1="8" x2="12" y2="16" strokeWidth="2" stroke="var(--accent-1)" />
      <line x1="7" y1="12" x2="10" y2="12" strokeWidth="1.5" />
      <line x1="14" y1="12" x2="17" y2="12" strokeWidth="1.5" />
    </Svg>
  );
}

/** Globe2 — alternate globe */
export function IconGlobe2({ size, className, style }: IconProps) {
  return (
    <Svg size={size} className={className} style={style}>
      <rect x="2" y="2" width="20" height="20" strokeWidth="2" />
      <line x1="2" y1="12" x2="22" y2="12" strokeWidth="1.5" />
      <line x1="12" y1="2" x2="12" y2="22" strokeWidth="1.5" />
      <path d="M7 2 L5 12 L7 22" strokeWidth="1" fill="none" />
      <path d="M17 2 L19 12 L17 22" strokeWidth="1" fill="none" />
    </Svg>
  );
}

/** GitBranch — version history */
export function IconGitBranch({ size, className, style }: IconProps) {
  return (
    <Svg size={size} className={className} style={style}>
      <line x1="6" y1="3" x2="6" y2="21" strokeWidth="2" />
      <rect x="4" y="2" width="4" height="4" strokeWidth="1.5" />
      <rect x="4" y="18" width="4" height="4" strokeWidth="1.5" />
      <rect x="16" y="6" width="4" height="4" strokeWidth="1.5" />
      <path d="M16 10 L12 14 L6 14" strokeWidth="1.5" fill="none" />
    </Svg>
  );
}

/** Sigma — math sum */
export function IconSigma({ size, className, style }: IconProps) {
  return (
    <Svg size={size} className={className} style={style}>
      <path d="M18 4 L6 4 L12 12 L6 20 L18 20" strokeWidth="2.5" fill="none" />
    </Svg>
  );
}

/** Minus — horizontal line */
export function IconMinus({ size, className, style }: IconProps) {
  return (
    <Svg size={size} className={className} style={style}>
      <line x1="4" y1="12" x2="20" y2="12" strokeWidth="2.5" />
    </Svg>
  );
}

/** Maximize — square corners */
export function IconMaximize({ size, className, style }: IconProps) {
  return (
    <Svg size={size} className={className} style={style}>
      <rect x="3" y="3" width="18" height="18" strokeWidth="2" />
    </Svg>
  );
}

/* ═══════════════════════════════════════════════
   COMPOSE-SPECIFIC ICONS
   ═══════════════════════════════════════════════ */

/** Bold — thick B */
export function IconBold({ size, className, style }: IconProps) {
  return (
    <Svg size={size} className={className} style={style}>
      <line x1="6" y1="4" x2="6" y2="20" strokeWidth="2.5" />
      <polyline points="6,4 14,4 16,6 16,10 14,12 6,12" strokeWidth="2" />
      <polyline points="6,12 15,12 17,14 17,18 15,20 6,20" strokeWidth="2" />
    </Svg>
  );
}

/** Italic — slanted I */
export function IconItalic({ size, className, style }: IconProps) {
  return (
    <Svg size={size} className={className} style={style}>
      <line x1="8" y1="4" x2="16" y2="4" strokeWidth="2" />
      <line x1="6" y1="20" x2="14" y2="20" strokeWidth="2" />
      <line x1="14" y1="4" x2="8" y2="20" strokeWidth="2" />
    </Svg>
  );
}

/** Underline — U with line */
export function IconUnderline({ size, className, style }: IconProps) {
  return (
    <Svg size={size} className={className} style={style}>
      <path d="M6 4 L6 14 L12 18 L18 14 L18 4" strokeWidth="2" fill="none" />
      <line x1="4" y1="21" x2="20" y2="21" strokeWidth="2" />
    </Svg>
  );
}

/** Strikethrough — S with line */
export function IconStrikethrough({ size, className, style }: IconProps) {
  return (
    <Svg size={size} className={className} style={style}>
      <line x1="4" y1="12" x2="20" y2="12" strokeWidth="2.5" />
      <path d="M16 6 L8 6 L8 12 L16 12 L16 18 L8 18" strokeWidth="2" fill="none" />
    </Svg>
  );
}

/** Heading1 — H1 */
export function IconHeading1({ size, className, style }: IconProps) {
  return (
    <Svg size={size} className={className} style={style}>
      <line x1="4" y1="4" x2="4" y2="20" strokeWidth="2.5" />
      <line x1="12" y1="4" x2="12" y2="20" strokeWidth="2.5" />
      <line x1="4" y1="12" x2="12" y2="12" strokeWidth="2" />
      <line x1="18" y1="8" x2="18" y2="20" strokeWidth="2" />
      <line x1="16" y1="10" x2="18" y2="8" strokeWidth="1.5" />
    </Svg>
  );
}

/** Heading2 — H2 */
export function IconHeading2({ size, className, style }: IconProps) {
  return (
    <Svg size={size} className={className} style={style}>
      <line x1="4" y1="4" x2="4" y2="20" strokeWidth="2.5" />
      <line x1="12" y1="4" x2="12" y2="20" strokeWidth="2.5" />
      <line x1="4" y1="12" x2="12" y2="12" strokeWidth="2" />
      <path d="M15 8 L19 8 L19 14 L15 14 L15 20 L20 20" strokeWidth="1.5" fill="none" />
    </Svg>
  );
}

/** Heading3 — H3 */
export function IconHeading3({ size, className, style }: IconProps) {
  return (
    <Svg size={size} className={className} style={style}>
      <line x1="4" y1="4" x2="4" y2="20" strokeWidth="2.5" />
      <line x1="12" y1="4" x2="12" y2="20" strokeWidth="2.5" />
      <line x1="4" y1="12" x2="12" y2="12" strokeWidth="2" />
      <path d="M15 8 L20 8 L20 14 L16 14 L20 14 L20 20 L15 20" strokeWidth="1.5" fill="none" />
    </Svg>
  );
}

/** ListOrdered — numbered list */
export function IconListOrdered({ size, className, style }: IconProps) {
  return (
    <Svg size={size} className={className} style={style}>
      <line x1="10" y1="6" x2="20" y2="6" strokeWidth="2" />
      <line x1="10" y1="12" x2="20" y2="12" strokeWidth="2" />
      <line x1="10" y1="18" x2="20" y2="18" strokeWidth="2" />
      <line x1="5" y1="4" x2="5" y2="8" strokeWidth="1.5" />
      <line x1="4" y1="5" x2="5" y2="4" strokeWidth="1.5" />
      <line x1="4" y1="10" x2="7" y2="10" strokeWidth="1.5" />
      <path d="M4 10 L7 10 L7 14 L4 14" strokeWidth="1.5" fill="none" />
      <path d="M4 16 L7 16 L4 20 L7 20" strokeWidth="1.5" fill="none" />
    </Svg>
  );
}

/** ListIcon — bullet list */
export function IconListIcon({ size, className, style }: IconProps) {
  return (
    <Svg size={size} className={className} style={style}>
      <line x1="10" y1="6" x2="20" y2="6" strokeWidth="2" />
      <line x1="10" y1="12" x2="20" y2="12" strokeWidth="2" />
      <line x1="10" y1="18" x2="20" y2="18" strokeWidth="2" />
      <rect x="4" y="4" width="3" height="3" fill="currentColor" strokeWidth="0" />
      <rect x="4" y="10" width="3" height="3" fill="currentColor" strokeWidth="0" />
      <rect x="4" y="16" width="3" height="3" fill="currentColor" strokeWidth="0" />
    </Svg>
  );
}

/** Table — grid */
export function IconTable({ size, className, style }: IconProps) {
  return (
    <Svg size={size} className={className} style={style}>
      <rect x="3" y="3" width="18" height="18" strokeWidth="2" />
      <line x1="3" y1="9" x2="21" y2="9" strokeWidth="1.5" />
      <line x1="3" y1="15" x2="21" y2="15" strokeWidth="1.5" />
      <line x1="9" y1="3" x2="9" y2="21" strokeWidth="1.5" />
      <line x1="15" y1="3" x2="15" y2="21" strokeWidth="1.5" />
    </Svg>
  );
}

/** Quote — blockquote */
export function IconQuote({ size, className, style }: IconProps) {
  return (
    <Svg size={size} className={className} style={style}>
      <line x1="4" y1="4" x2="4" y2="20" strokeWidth="3" style={{ color: 'var(--accent-1, currentColor)' }} />
      <line x1="8" y1="8" x2="20" y2="8" strokeWidth="2" />
      <line x1="8" y1="14" x2="18" y2="14" strokeWidth="2" />
    </Svg>
  );
}

/** Code2 — code block brackets */
export function IconCode2({ size, className, style }: IconProps) {
  return (
    <Svg size={size} className={className} style={style}>
      <polyline points="8,4 4,12 8,20" strokeWidth="2.5" />
      <polyline points="16,4 20,12 16,20" strokeWidth="2.5" />
      <line x1="14" y1="4" x2="10" y2="20" strokeWidth="1.5" />
    </Svg>
  );
}

/** GripVertical — drag handle */
export function IconGripVertical({ size, className, style }: IconProps) {
  return (
    <Svg size={size} className={className} style={style}>
      <rect x="8" y="4" width="2" height="2" fill="currentColor" strokeWidth="0" />
      <rect x="14" y="4" width="2" height="2" fill="currentColor" strokeWidth="0" />
      <rect x="8" y="10" width="2" height="2" fill="currentColor" strokeWidth="0" />
      <rect x="14" y="10" width="2" height="2" fill="currentColor" strokeWidth="0" />
      <rect x="8" y="16" width="2" height="2" fill="currentColor" strokeWidth="0" />
      <rect x="14" y="16" width="2" height="2" fill="currentColor" strokeWidth="0" />
    </Svg>
  );
}

/** Presentation — slides */
export function IconPresentation({ size, className, style }: IconProps) {
  return (
    <Svg size={size} className={className} style={style}>
      <rect x="3" y="3" width="18" height="14" strokeWidth="2" />
      <line x1="12" y1="17" x2="12" y2="21" strokeWidth="2" />
      <line x1="8" y1="21" x2="16" y2="21" strokeWidth="2" />
      <line x1="7" y1="8" x2="10" y2="8" strokeWidth="1.5" />
      <line x1="7" y1="12" x2="17" y2="12" strokeWidth="1.5" />
    </Svg>
  );
}

/** Camera — snapshot */
export function IconCamera({ size, className, style }: IconProps) {
  return (
    <Svg size={size} className={className} style={style}>
      <rect x="3" y="7" width="18" height="13" strokeWidth="2" />
      <path d="M8 7 L9 4 L15 4 L16 7" strokeWidth="2" />
      <rect x="9" y="11" width="6" height="6" strokeWidth="2" />
    </Svg>
  );
}

/** CheckCircle — check inside circle-like shape */
export function IconCheckCircle({ size, className, style }: IconProps) {
  return (
    <Svg size={size} className={className} style={style}>
      <rect x="3" y="3" width="18" height="18" strokeWidth="2" />
      <polyline points="7,12 10,16 17,8" strokeWidth="2.5" />
    </Svg>
  );
}

/** Columns — two column layout */
export function IconColumns({ size, className, style }: IconProps) {
  return (
    <Svg size={size} className={className} style={style}>
      <rect x="3" y="3" width="7" height="18" strokeWidth="2" />
      <rect x="14" y="3" width="7" height="18" strokeWidth="2" />
    </Svg>
  );
}

/** ListChecks — checkbox list */
export function IconListChecks({ size, className, style }: IconProps) {
  return (
    <Svg size={size} className={className} style={style}>
      <rect x="3" y="3" width="5" height="5" strokeWidth="1.5" />
      <polyline points="4,5.5 5,7 7.5,3.5" strokeWidth="1.5" />
      <line x1="12" y1="6" x2="20" y2="6" strokeWidth="2" />
      <rect x="3" y="10" width="5" height="5" strokeWidth="1.5" />
      <line x1="12" y1="12" x2="20" y2="12" strokeWidth="2" />
      <rect x="3" y="17" width="5" height="5" strokeWidth="1.5" />
      <polyline points="4,19.5 5,21 7.5,17.5" strokeWidth="1.5" />
      <line x1="12" y1="18" x2="20" y2="18" strokeWidth="2" />
    </Svg>
  );
}

/** Replace — find and replace */
export function IconReplace({ size, className, style }: IconProps) {
  return (
    <Svg size={size} className={className} style={style}>
      <line x1="4" y1="8" x2="16" y2="8" strokeWidth="2" />
      <polyline points="12,4 16,8 12,12" strokeWidth="2" />
      <line x1="20" y1="16" x2="8" y2="16" strokeWidth="2" />
      <polyline points="12,12 8,16 12,20" strokeWidth="2" />
    </Svg>
  );
}

/** ReplaceAll — replace all */
export function IconReplaceAll({ size, className, style }: IconProps) {
  return (
    <Svg size={size} className={className} style={style}>
      <line x1="4" y1="6" x2="14" y2="6" strokeWidth="2" />
      <polyline points="10,3 14,6 10,9" strokeWidth="1.5" />
      <line x1="20" y1="12" x2="10" y2="12" strokeWidth="2" />
      <polyline points="14,9 10,12 14,15" strokeWidth="1.5" />
      <line x1="4" y1="18" x2="14" y2="18" strokeWidth="2" />
      <polyline points="10,15 14,18 10,21" strokeWidth="1.5" />
    </Svg>
  );
}

/** ChevronUp — up arrow */
export function IconChevronUp({ size, className, style }: IconProps) {
  return (
    <Svg size={size} className={className} style={style}>
      <polyline points="6,16 12,8 18,16" strokeWidth="2.5" />
    </Svg>
  );
}

/** SplitSquare — split vertical */
export function IconSplit({ size, className, style }: IconProps) {
  return (
    <Svg size={size} className={className} style={style}>
      <rect x="3" y="3" width="18" height="18" strokeWidth="2" />
      <line x1="3" y1="12" x2="21" y2="12" strokeWidth="2" />
      <line x1="12" y1="12" x2="12" y2="6" strokeWidth="1.5" />
      <polyline points="10,8 12,6 14,8" strokeWidth="1.5" />
      <line x1="12" y1="12" x2="12" y2="18" strokeWidth="1.5" />
      <polyline points="10,16 12,18 14,16" strokeWidth="1.5" />
    </Svg>
  );
}

/** CaseUpper — AA uppercase */
export function IconCaseUpper({ size, className, style }: IconProps) {
  return (
    <Svg size={size} className={className} style={style}>
      <polyline points="4,18 8,6 12,18" strokeWidth="2" />
      <line x1="5.5" y1="14" x2="10.5" y2="14" strokeWidth="1.5" />
      <polyline points="13,18 17,6 21,18" strokeWidth="2" />
      <line x1="14.5" y1="14" x2="19.5" y2="14" strokeWidth="1.5" />
    </Svg>
  );
}

/** CaseLower — aa lowercase */
export function IconCaseLower({ size, className, style }: IconProps) {
  return (
    <Svg size={size} className={className} style={style}>
      <rect x="4" y="10" width="7" height="8" strokeWidth="2" />
      <line x1="11" y1="6" x2="11" y2="18" strokeWidth="2" />
      <rect x="14" y="10" width="7" height="8" strokeWidth="2" />
      <line x1="21" y1="6" x2="21" y2="18" strokeWidth="2" />
    </Svg>
  );
}

/** CaseSensitive — Aa title case */
export function IconCaseSensitive({ size, className, style }: IconProps) {
  return (
    <Svg size={size} className={className} style={style}>
      <polyline points="4,18 9,6 14,18" strokeWidth="2" />
      <line x1="6" y1="14" x2="12" y2="14" strokeWidth="1.5" />
      <rect x="16" y="10" width="5" height="8" strokeWidth="2" />
      <line x1="21" y1="6" x2="21" y2="18" strokeWidth="2" />
    </Svg>
  );
}

/** Scissors — cut */
export function IconScissors({ size, className, style }: IconProps) {
  return (
    <Svg size={size} className={className} style={style}>
      <line x1="4" y1="4" x2="20" y2="20" strokeWidth="2" />
      <line x1="20" y1="4" x2="4" y2="20" strokeWidth="2" />
      <rect x="3" y="16" width="4" height="4" strokeWidth="1.5" />
      <rect x="17" y="16" width="4" height="4" strokeWidth="1.5" />
    </Svg>
  );
}

/** SortAsc — sort ascending */
export function IconSortAsc({ size, className, style }: IconProps) {
  return (
    <Svg size={size} className={className} style={style}>
      <line x1="4" y1="6" x2="14" y2="6" strokeWidth="2" />
      <line x1="4" y1="12" x2="11" y2="12" strokeWidth="2" />
      <line x1="4" y1="18" x2="8" y2="18" strokeWidth="2" />
      <line x1="18" y1="4" x2="18" y2="20" strokeWidth="2" />
      <polyline points="15,17 18,20 21,17" strokeWidth="2" />
    </Svg>
  );
}

/** SortDesc — sort descending */
export function IconSortDesc({ size, className, style }: IconProps) {
  return (
    <Svg size={size} className={className} style={style}>
      <line x1="4" y1="6" x2="8" y2="6" strokeWidth="2" />
      <line x1="4" y1="12" x2="11" y2="12" strokeWidth="2" />
      <line x1="4" y1="18" x2="14" y2="18" strokeWidth="2" />
      <line x1="18" y1="4" x2="18" y2="20" strokeWidth="2" />
      <polyline points="15,7 18,4 21,7" strokeWidth="2" />
    </Svg>
  );
}

/** AlertCircle — exclamation mark in square */
export function IconAlertCircle({ size, className, style }: IconProps) {
  return (
    <Svg size={size} className={className} style={style}>
      <rect x="3" y="3" width="18" height="18" strokeWidth="2" />
      <line x1="12" y1="7" x2="12" y2="14" strokeWidth="2.5" />
      <rect x="11" y="16.5" width="2" height="2" fill="currentColor" strokeWidth="0" />
    </Svg>
  );
}

/** ExternalLink — arrow out */
export function IconExternalLink({ size, className, style }: IconProps) {
  return (
    <Svg size={size} className={className} style={style}>
      <polyline points="14,4 20,4 20,10" strokeWidth="2" />
      <line x1="20" y1="4" x2="10" y2="14" strokeWidth="2" />
      <path d="M18 14 L18 20 L4 20 L4 6 L10 6" strokeWidth="2" />
    </Svg>
  );
}

/** BookOpen — open book */
export function IconBookOpen({ size, className, style }: IconProps) {
  return (
    <Svg size={size} className={className} style={style}>
      <path d="M2 4 L12 6 L12 20 L2 18 Z" strokeWidth="2" />
      <path d="M22 4 L12 6 L12 20 L22 18 Z" strokeWidth="2" />
    </Svg>
  );
}

/** FileBarChart — file with chart */
export function IconFileBarChart({ size, className, style }: IconProps) {
  return (
    <Svg size={size} className={className} style={style}>
      <path d="M4 2 L16 2 L20 6 L20 22 L4 22 Z" strokeWidth="2" />
      <polyline points="16,2 16,6 20,6" strokeWidth="2" />
      <line x1="8" y1="18" x2="8" y2="14" strokeWidth="2" />
      <line x1="12" y1="18" x2="12" y2="10" strokeWidth="2" />
      <line x1="16" y1="18" x2="16" y2="12" strokeWidth="2" />
    </Svg>
  );
}

/** Users — group */
export function IconUsers({ size, className, style }: IconProps) {
  return (
    <Svg size={size} className={className} style={style}>
      <rect x="5" y="3" width="6" height="6" strokeWidth="2" />
      <path d="M3 20 L3 16 L8 14 L14 14 L19 16 L19 20" strokeWidth="2" />
      <rect x="14" y="5" width="5" height="5" strokeWidth="1.5" />
      <path d="M16 14 L21 16 L21 20" strokeWidth="1.5" />
    </Svg>
  );
}

/** PenLine — pen writing */
export function IconPenLine({ size, className, style }: IconProps) {
  return (
    <Svg size={size} className={className} style={style}>
      <path d="M16 3 L20 7 L8 19 L4 19 L4 15 Z" strokeWidth="2" />
      <line x1="13" y1="6" x2="17" y2="10" strokeWidth="1.5" />
      <line x1="4" y1="21" x2="20" y2="21" strokeWidth="2" />
    </Svg>
  );
}

/** ImageIcon — landscape image */
export function IconImageIcon({ size, className, style }: IconProps) {
  return (
    <Svg size={size} className={className} style={style}>
      <rect x="3" y="3" width="18" height="18" strokeWidth="2" />
      <rect x="14" y="6" width="4" height="4" strokeWidth="1.5" />
      <polyline points="3,17 8,12 14,17 17,14 21,17" strokeWidth="2" />
    </Svg>
  );
}

/** ArrowUpDown — bidirectional vertical */
export function IconArrowUpDown({ size, className, style }: IconProps) {
  return (
    <Svg size={size} className={className} style={style}>
      <line x1="8" y1="4" x2="8" y2="20" strokeWidth="2" />
      <polyline points="5,7 8,4 11,7" strokeWidth="2" />
      <line x1="16" y1="20" x2="16" y2="4" strokeWidth="2" />
      <polyline points="13,17 16,20 19,17" strokeWidth="2" />
    </Svg>
  );
}

/** ZoomIn — magnifier + */
export function IconZoomIn({ size, className, style }: IconProps) {
  return (
    <Svg size={size} className={className} style={style}>
      <rect x="3" y="3" width="14" height="14" strokeWidth="2" />
      <line x1="17" y1="17" x2="21" y2="21" strokeWidth="2.5" />
      <line x1="8" y1="10" x2="14" y2="10" strokeWidth="2" />
      <line x1="11" y1="7" x2="11" y2="13" strokeWidth="2" />
    </Svg>
  );
}

/** ZoomOut — magnifier - */
export function IconZoomOut({ size, className, style }: IconProps) {
  return (
    <Svg size={size} className={className} style={style}>
      <rect x="3" y="3" width="14" height="14" strokeWidth="2" />
      <line x1="17" y1="17" x2="21" y2="21" strokeWidth="2.5" />
      <line x1="8" y1="10" x2="14" y2="10" strokeWidth="2" />
    </Svg>
  );
}

/** Grid3x3 — 3x3 grid */
export function IconGrid3x3({ size, className, style }: IconProps) {
  return (
    <Svg size={size} className={className} style={style}>
      <rect x="3" y="3" width="18" height="18" strokeWidth="2" />
      <line x1="9" y1="3" x2="9" y2="21" strokeWidth="1.5" />
      <line x1="15" y1="3" x2="15" y2="21" strokeWidth="1.5" />
      <line x1="3" y1="9" x2="21" y2="9" strokeWidth="1.5" />
      <line x1="3" y1="15" x2="21" y2="15" strokeWidth="1.5" />
    </Svg>
  );
}

/** LayoutDashboard — dashboard layout */
export function IconLayoutDashboard({ size, className, style }: IconProps) {
  return (
    <Svg size={size} className={className} style={style}>
      <rect x="3" y="3" width="8" height="8" strokeWidth="2" />
      <rect x="13" y="3" width="8" height="4" strokeWidth="2" />
      <rect x="13" y="9" width="8" height="12" strokeWidth="2" />
      <rect x="3" y="13" width="8" height="8" strokeWidth="2" />
    </Svg>
  );
}

/** PanelRight — sidebar panel */
export function IconPanelRight({ size, className, style }: IconProps) {
  return (
    <Svg size={size} className={className} style={style}>
      <rect x="3" y="3" width="18" height="18" strokeWidth="2" />
      <line x1="15" y1="3" x2="15" y2="21" strokeWidth="2" />
    </Svg>
  );
}

/** ListTree — tree view */
export function IconListTree({ size, className, style }: IconProps) {
  return (
    <Svg size={size} className={className} style={style}>
      <line x1="4" y1="6" x2="20" y2="6" strokeWidth="2" />
      <line x1="8" y1="12" x2="20" y2="12" strokeWidth="2" />
      <line x1="8" y1="18" x2="20" y2="18" strokeWidth="2" />
      <line x1="4" y1="6" x2="4" y2="18" strokeWidth="1.5" />
      <line x1="4" y1="12" x2="8" y2="12" strokeWidth="1.5" />
      <line x1="4" y1="18" x2="8" y2="18" strokeWidth="1.5" />
    </Svg>
  );
}

/** LayoutList — list layout */
export function IconLayoutList({ size, className, style }: IconProps) {
  return (
    <Svg size={size} className={className} style={style}>
      <rect x="3" y="3" width="18" height="5" strokeWidth="2" />
      <rect x="3" y="10" width="18" height="5" strokeWidth="2" />
      <rect x="3" y="17" width="18" height="5" strokeWidth="2" />
    </Svg>
  );
}

/** Maximize2 — expand icon with corner arrows */
export function IconMaximize2({ size, className, style }: IconProps) {
  return (
    <Svg size={size} className={className} style={style}>
      <polyline points="14,4 20,4 20,10" strokeWidth="2" />
      <polyline points="10,20 4,20 4,14" strokeWidth="2" />
      <line x1="20" y1="4" x2="14" y2="10" strokeWidth="2" />
      <line x1="4" y1="20" x2="10" y2="14" strokeWidth="2" />
    </Svg>
  );
}

/* ═══════════════════════════════════════════════
   EDITOR-SPECIFIC ICONS (TipTap, NoteEditor, ImageEditor)
   ═══════════════════════════════════════════════ */

/** AlignLeft — left alignment */
export function IconAlignLeft({ size, className, style }: IconProps) {
  return (
    <Svg size={size} className={className} style={style}>
      <line x1="4" y1="5" x2="20" y2="5" strokeWidth="2" />
      <line x1="4" y1="10" x2="14" y2="10" strokeWidth="2" />
      <line x1="4" y1="15" x2="18" y2="15" strokeWidth="2" />
      <line x1="4" y1="20" x2="12" y2="20" strokeWidth="2" />
    </Svg>
  );
}

/** AlignCenter — center alignment */
export function IconAlignCenter({ size, className, style }: IconProps) {
  return (
    <Svg size={size} className={className} style={style}>
      <line x1="4" y1="5" x2="20" y2="5" strokeWidth="2" />
      <line x1="7" y1="10" x2="17" y2="10" strokeWidth="2" />
      <line x1="5" y1="15" x2="19" y2="15" strokeWidth="2" />
      <line x1="8" y1="20" x2="16" y2="20" strokeWidth="2" />
    </Svg>
  );
}

/** AlignRight — right alignment */
export function IconAlignRight({ size, className, style }: IconProps) {
  return (
    <Svg size={size} className={className} style={style}>
      <line x1="4" y1="5" x2="20" y2="5" strokeWidth="2" />
      <line x1="10" y1="10" x2="20" y2="10" strokeWidth="2" />
      <line x1="6" y1="15" x2="20" y2="15" strokeWidth="2" />
      <line x1="12" y1="20" x2="20" y2="20" strokeWidth="2" />
    </Svg>
  );
}

/** AlignJustify — justified alignment */
export function IconAlignJustify({ size, className, style }: IconProps) {
  return (
    <Svg size={size} className={className} style={style}>
      <line x1="4" y1="5" x2="20" y2="5" strokeWidth="2" />
      <line x1="4" y1="10" x2="20" y2="10" strokeWidth="2" />
      <line x1="4" y1="15" x2="20" y2="15" strokeWidth="2" />
      <line x1="4" y1="20" x2="20" y2="20" strokeWidth="2" />
    </Svg>
  );
}

/** Undo — arrow loop back */
export function IconUndo({ size, className, style }: IconProps) {
  return (
    <Svg size={size} className={className} style={style}>
      <polyline points="4,8 4,4 8,4" strokeWidth="2" />
      <path d="M4 4 L4 12 L12 12 L20 12 L20 20" strokeWidth="2" fill="none" />
    </Svg>
  );
}

/** Redo — arrow loop forward */
export function IconRedo({ size, className, style }: IconProps) {
  return (
    <Svg size={size} className={className} style={style}>
      <polyline points="20,8 20,4 16,4" strokeWidth="2" />
      <path d="M20 4 L20 12 L12 12 L4 12 L4 20" strokeWidth="2" fill="none" />
    </Svg>
  );
}

/** Indent — right indent */
export function IconIndent({ size, className, style }: IconProps) {
  return (
    <Svg size={size} className={className} style={style}>
      <line x1="4" y1="5" x2="20" y2="5" strokeWidth="2" />
      <line x1="10" y1="10" x2="20" y2="10" strokeWidth="2" />
      <line x1="10" y1="15" x2="20" y2="15" strokeWidth="2" />
      <line x1="4" y1="20" x2="20" y2="20" strokeWidth="2" />
      <polyline points="4,9 7,12.5 4,16" strokeWidth="2" />
    </Svg>
  );
}

/** Outdent — left outdent */
export function IconOutdent({ size, className, style }: IconProps) {
  return (
    <Svg size={size} className={className} style={style}>
      <line x1="4" y1="5" x2="20" y2="5" strokeWidth="2" />
      <line x1="10" y1="10" x2="20" y2="10" strokeWidth="2" />
      <line x1="10" y1="15" x2="20" y2="15" strokeWidth="2" />
      <line x1="4" y1="20" x2="20" y2="20" strokeWidth="2" />
      <polyline points="7,9 4,12.5 7,16" strokeWidth="2" />
    </Svg>
  );
}

/** WrapText — text wrap */
export function IconWrapText({ size, className, style }: IconProps) {
  return (
    <Svg size={size} className={className} style={style}>
      <line x1="4" y1="5" x2="20" y2="5" strokeWidth="2" />
      <path d="M4 12 L18 12 L18 16 L14 16" strokeWidth="2" fill="none" />
      <polyline points="16,14 14,16 16,18" strokeWidth="1.5" />
      <line x1="4" y1="19" x2="10" y2="19" strokeWidth="2" />
    </Svg>
  );
}

/** Highlighter — highlight marker */
export function IconHighlighter({ size, className, style }: IconProps) {
  return (
    <Svg size={size} className={className} style={style}>
      <path d="M14 4 L20 10 L10 20 L4 20 L4 14 Z" strokeWidth="2" fill="none" />
      <line x1="12" y1="6" x2="18" y2="12" strokeWidth="1.5" />
      <line x1="2" y1="22" x2="22" y2="22" strokeWidth="2.5" style={{ color: 'var(--accent-1, currentColor)' }} />
    </Svg>
  );
}

/** Pencil — drawing pencil */
export function IconPencil({ size, className, style }: IconProps) {
  return (
    <Svg size={size} className={className} style={style}>
      <path d="M16 3 L20 7 L8 19 L4 19 L4 15 Z" strokeWidth="2" fill="none" />
      <line x1="13" y1="6" x2="17" y2="10" strokeWidth="1.5" />
    </Svg>
  );
}

/** Crop — crop tool */
export function IconCrop({ size, className, style }: IconProps) {
  return (
    <Svg size={size} className={className} style={style}>
      <path d="M6 2 L6 18 L22 18" strokeWidth="2" />
      <path d="M18 22 L18 6 L2 6" strokeWidth="2" />
    </Svg>
  );
}

/** MoveRight — arrow right */
export function IconMoveRight({ size, className, style }: IconProps) {
  return (
    <Svg size={size} className={className} style={style}>
      <line x1="4" y1="12" x2="18" y2="12" strokeWidth="2" />
      <polyline points="14,8 18,12 14,16" strokeWidth="2" />
    </Svg>
  );
}

/** Rows — horizontal rows */
export function IconRows({ size, className, style }: IconProps) {
  return (
    <Svg size={size} className={className} style={style}>
      <rect x="3" y="3" width="18" height="7" strokeWidth="2" />
      <rect x="3" y="14" width="18" height="7" strokeWidth="2" />
    </Svg>
  );
}

/** ArrowUp — directional up */
export function IconArrowUp({ size, className, style }: IconProps) {
  return (
    <Svg size={size} className={className} style={style}>
      <line x1="12" y1="20" x2="12" y2="4" strokeWidth="2" />
      <polyline points="6,10 12,4 18,10" strokeWidth="2" />
    </Svg>
  );
}

/** ArrowDown — directional down */
export function IconArrowDown({ size, className, style }: IconProps) {
  return (
    <Svg size={size} className={className} style={style}>
      <line x1="12" y1="4" x2="12" y2="20" strokeWidth="2" />
      <polyline points="6,14 12,20 18,14" strokeWidth="2" />
    </Svg>
  );
}

/** ArrowLeftDir — directional left */
export function IconArrowLeftDir({ size, className, style }: IconProps) {
  return (
    <Svg size={size} className={className} style={style}>
      <line x1="20" y1="12" x2="4" y2="12" strokeWidth="2" />
      <polyline points="10,6 4,12 10,18" strokeWidth="2" />
    </Svg>
  );
}

/** ArrowRightDir — directional right */
export function IconArrowRightDir({ size, className, style }: IconProps) {
  return (
    <Svg size={size} className={className} style={style}>
      <line x1="4" y1="12" x2="20" y2="12" strokeWidth="2" />
      <polyline points="14,6 20,12 14,18" strokeWidth="2" />
    </Svg>
  );
}

/** Share2 — share icon */
export function IconShare2({ size, className, style }: IconProps) {
  return (
    <Svg size={size} className={className} style={style}>
      <rect x="16" y="2" width="5" height="5" strokeWidth="2" />
      <rect x="16" y="17" width="5" height="5" strokeWidth="2" />
      <rect x="3" y="10" width="5" height="5" strokeWidth="2" />
      <line x1="8" y1="12" x2="16" y2="5" strokeWidth="1.5" />
      <line x1="8" y1="13" x2="16" y2="19" strokeWidth="1.5" />
    </Svg>
  );
}

/** Mail — envelope */
export function IconMail({ size, className, style }: IconProps) {
  return (
    <Svg size={size} className={className} style={style}>
      <rect x="3" y="5" width="18" height="14" strokeWidth="2" />
      <polyline points="3,5 12,13 21,5" strokeWidth="2" />
    </Svg>
  );
}

/** Smile — smiley face */
export function IconSmile({ size, className, style }: IconProps) {
  return (
    <Svg size={size} className={className} style={style}>
      <rect x="3" y="3" width="18" height="18" strokeWidth="2" />
      <rect x="8" y="9" width="2" height="2" fill="currentColor" strokeWidth="0" />
      <rect x="14" y="9" width="2" height="2" fill="currentColor" strokeWidth="0" />
      <path d="M8 15 L10 17 L14 17 L16 15" strokeWidth="1.5" fill="none" />
    </Svg>
  );
}

/** Superscript — x^2 */
export function IconSuperscript({ size, className, style }: IconProps) {
  return (
    <Svg size={size} className={className} style={style}>
      <line x1="4" y1="20" x2="14" y2="8" strokeWidth="2" />
      <line x1="14" y1="20" x2="4" y2="8" strokeWidth="2" />
      <path d="M17 4 L20 4 L20 8 L17 8" strokeWidth="1.5" fill="none" />
    </Svg>
  );
}

/** Subscript — x_2 */
export function IconSubscript({ size, className, style }: IconProps) {
  return (
    <Svg size={size} className={className} style={style}>
      <line x1="4" y1="18" x2="14" y2="6" strokeWidth="2" />
      <line x1="14" y1="18" x2="4" y2="6" strokeWidth="2" />
      <path d="M17 16 L20 16 L20 20 L17 20" strokeWidth="1.5" fill="none" />
    </Svg>
  );
}

/** YoutubeIcon — play button */
export function IconYoutube({ size, className, style }: IconProps) {
  return (
    <Svg size={size} className={className} style={style}>
      <rect x="3" y="5" width="18" height="14" strokeWidth="2" />
      <polygon points="10,8 16,12 10,16" fill="currentColor" strokeWidth="0" />
    </Svg>
  );
}

/** Palette — color swatches */
export function IconPalette({ size, className, style }: IconProps) {
  return (
    <Svg size={size} className={className} style={style}>
      <rect x="3" y="3" width="18" height="18" strokeWidth="2" />
      <rect x="6" y="6" width="4" height="4" strokeWidth="1.5" />
      <rect x="14" y="6" width="4" height="4" strokeWidth="1.5" />
      <rect x="6" y="14" width="4" height="4" strokeWidth="1.5" />
      <rect x="14" y="14" width="4" height="4" fill="currentColor" strokeWidth="1.5" />
    </Svg>
  );
}

/** Square — rectangle shape */
export function IconSquare({ size, className, style }: IconProps) {
  return (
    <Svg size={size} className={className} style={style}>
      <rect x="4" y="4" width="16" height="16" strokeWidth="2" />
    </Svg>
  );
}

/** Regex — regex test */
export function IconRegex({ size, className, style }: IconProps) {
  return (
    <Svg size={size} className={className} style={style}>
      <line x1="5" y1="5" x2="11" y2="19" strokeWidth="2" />
      <line x1="11" y1="5" x2="5" y2="19" strokeWidth="2" />
      <rect x="15" y="14" width="4" height="4" fill="currentColor" strokeWidth="0" />
      <line x1="14" y1="5" x2="20" y2="11" strokeWidth="2" />
    </Svg>
  );
}

/** Binary — 01 */
export function IconBinary({ size, className, style }: IconProps) {
  return (
    <Svg size={size} className={className} style={style}>
      <line x1="6" y1="4" x2="6" y2="12" strokeWidth="2.5" />
      <line x1="4" y1="6" x2="6" y2="4" strokeWidth="1.5" />
      <rect x="12" y="4" width="6" height="8" strokeWidth="2" fill="none" />
      <rect x="4" y="14" width="6" height="8" strokeWidth="2" fill="none" />
      <line x1="16" y1="14" x2="16" y2="22" strokeWidth="2.5" />
      <line x1="14" y1="16" x2="16" y2="14" strokeWidth="1.5" />
    </Svg>
  );
}

/** ClipboardList — clipboard with lines */
export function IconClipboardList({ size, className, style }: IconProps) {
  return (
    <Svg size={size} className={className} style={style}>
      <rect x="4" y="4" width="16" height="18" strokeWidth="2" />
      <rect x="8" y="2" width="8" height="4" strokeWidth="1.5" />
      <line x1="8" y1="10" x2="16" y2="10" strokeWidth="1.5" />
      <line x1="8" y1="14" x2="16" y2="14" strokeWidth="1.5" />
      <line x1="8" y1="18" x2="12" y2="18" strokeWidth="1.5" />
    </Svg>
  );
}
/* ═══════════════════════════════════════════════
   ALIASES & MISSING ICONS
   ═══════════════════════════════════════════════ */

/** IconFavorite — alias for IconStar */
export const IconFavorite = IconStar;

/** IconCode — alias for IconCode2 (single angle brackets) */
export function IconCode({ size, className, style }: IconProps) {
  return (
    <Svg size={size} className={className} style={style}>
      <polyline points="8,4 4,12 8,20" strokeWidth="2.5" />
      <polyline points="16,4 20,12 16,20" strokeWidth="2.5" />
    </Svg>
  );
}

/** IconLayers — stacked layers */
export function IconLayers({ size, className, style }: IconProps) {
  return (
    <Svg size={size} className={className} style={style}>
      <polygon points="12,2 22,9 12,16 2,9" strokeWidth="2" fill="none" />
      <polyline points="2,13 12,20 22,13" strokeWidth="2" />
    </Svg>
  );
}

/** IconWrench — wrench tool */
export function IconWrench({ size, className, style }: IconProps) {
  return (
    <Svg size={size} className={className} style={style}>
      <path d="M16 3 L20 3 L21 4 L21 8 L17 12 L12 7 Z" strokeWidth="2" fill="none" />
      <line x1="12" y1="7" x2="4" y2="15" strokeWidth="2" />
      <rect x="3" y="14" width="5" height="5" strokeWidth="2" fill="none" />
    </Svg>
  );
}

/** IconCalculator — calc */
export function IconCalculator({ size, className, style }: IconProps) {
  return (
    <Svg size={size} className={className} style={style}>
      <rect x="4" y="2" width="16" height="20" strokeWidth="2" />
      <rect x="7" y="5" width="10" height="4" strokeWidth="1.5" />
      <rect x="7" y="12" width="3" height="3" fill="currentColor" strokeWidth="0" />
      <rect x="13" y="12" width="3" height="3" fill="currentColor" strokeWidth="0" />
      <rect x="7" y="17" width="3" height="3" fill="currentColor" strokeWidth="0" />
      <rect x="13" y="17" width="3" height="3" fill="currentColor" strokeWidth="0" />
    </Svg>
  );
}

/** IconLanguages — globe with A */
export function IconLanguages({ size, className, style }: IconProps) {
  return (
    <Svg size={size} className={className} style={style}>
      <rect x="3" y="3" width="18" height="18" strokeWidth="2" />
      <line x1="3" y1="12" x2="21" y2="12" strokeWidth="1.5" />
      <line x1="12" y1="3" x2="12" y2="21" strokeWidth="1.5" />
      <polyline points="8,17 10,9 12,17" strokeWidth="1.5" />
      <line x1="8.5" y1="14" x2="11.5" y2="14" strokeWidth="1" />
    </Svg>
  );
}

/** IconFolder — folder shape for file history */
export function IconFolder({ size, className, style }: IconProps) {
  return (
    <Svg size={size} className={className} style={style}>
      <path d="M3 5 L3 20 L21 20 L21 8 L12 8 L10 5 Z" strokeWidth="2" fill="none" />
    </Svg>
  );
}
