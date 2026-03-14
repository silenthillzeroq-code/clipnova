import { useThemeStore } from '../../store/themeStore';
import type { ThemeCategory } from '../../styles/themes/types';

interface IconProps {
    size?: number;
    className?: string;
}

function useCat(): ThemeCategory {
    return useThemeStore(s => s.currentTheme.category);
}

const stroke = (cat: ThemeCategory) =>
    cat === 'gradient' ? 'url(#navGrad)' : 'currentColor';

function GradDef() {
    return (
        <defs>
            <linearGradient id="navGrad" x1="0%" y1="0%" x2="100%" y2="100%">
                <stop offset="0%" stopColor="var(--color-primary)" />
                <stop offset="100%" stopColor="var(--color-secondary)" />
            </linearGradient>
        </defs>
    );
}

/* ===== Mission Control — animated 4-grid ===== */
export function MissionControlIcon({ size = 20, className }: IconProps) {
    const cat = useCat();
    const s = stroke(cat);
    return (
        <svg width={size} height={size} viewBox="0 0 24 24" fill="none" className={`nav-icon nav-icon--mc ${className ?? ''}`}>
            {cat === 'gradient' && <GradDef />}
            <rect x="3" y="3" width="7" height="7" rx="2" stroke={s} strokeWidth="1.8" className="nav-icon__cell nav-icon__cell--1" />
            <rect x="14" y="3" width="7" height="7" rx="2" stroke={s} strokeWidth="1.8" className="nav-icon__cell nav-icon__cell--2" />
            <rect x="3" y="14" width="7" height="7" rx="2" stroke={s} strokeWidth="1.8" className="nav-icon__cell nav-icon__cell--3" />
            <rect x="14" y="14" width="7" height="7" rx="2" stroke={s} strokeWidth="1.8" className="nav-icon__cell nav-icon__cell--4" />
            {cat === 'special' && (
                <>
                    <rect x="3" y="3" width="7" height="7" rx="2" fill="currentColor" opacity="0.15" className="nav-icon__fill" />
                    <rect x="14" y="14" width="7" height="7" rx="2" fill="currentColor" opacity="0.15" className="nav-icon__fill" />
                </>
            )}
        </svg>
    );
}

/* ===== Timeline — clock with animated hand ===== */
export function TimelineIcon({ size = 20, className }: IconProps) {
    const cat = useCat();
    const s = stroke(cat);
    return (
        <svg width={size} height={size} viewBox="0 0 24 24" fill="none" className={`nav-icon nav-icon--timeline ${className ?? ''}`}>
            {cat === 'gradient' && <GradDef />}
            <circle cx="12" cy="12" r="9" stroke={s} strokeWidth="1.8" />
            <line x1="12" y1="12" x2="12" y2="7" stroke={s} strokeWidth="1.8" strokeLinecap="round" className="nav-icon__hand nav-icon__hand--hour" />
            <line x1="12" y1="12" x2="16" y2="12" stroke={s} strokeWidth="1.8" strokeLinecap="round" className="nav-icon__hand nav-icon__hand--minute" />
            <circle cx="12" cy="12" r="1.2" fill={s === 'currentColor' ? s : 'var(--color-primary)'} />
        </svg>
    );
}

/* ===== Search — magnifier with animated lens ===== */
export function SearchIcon({ size = 20, className }: IconProps) {
    const cat = useCat();
    const s = stroke(cat);
    return (
        <svg width={size} height={size} viewBox="0 0 24 24" fill="none" className={`nav-icon nav-icon--search ${className ?? ''}`}>
            {cat === 'gradient' && <GradDef />}
            <circle cx="10.5" cy="10.5" r="6.5" stroke={s} strokeWidth="1.8" className="nav-icon__lens" />
            <line x1="15.5" y1="15.5" x2="21" y2="21" stroke={s} strokeWidth="1.8" strokeLinecap="round" />
            {cat !== 'light' && (
                <circle cx="10.5" cy="10.5" r="6.5" fill="currentColor" opacity="0.05" className="nav-icon__lens-fill" />
            )}
        </svg>
    );
}

/* ===== Pin — wobble on hover ===== */
export function PinIcon({ size = 20, className }: IconProps) {
    const cat = useCat();
    const s = stroke(cat);
    return (
        <svg width={size} height={size} viewBox="0 0 24 24" fill="none" className={`nav-icon nav-icon--pin ${className ?? ''}`}>
            {cat === 'gradient' && <GradDef />}
            <path d="M12 2C12 2 8 6 8 10C8 12.2 9.8 14 12 14C14.2 14 16 12.2 16 10C16 6 12 2 12 2Z"
                stroke={s} strokeWidth="1.8" strokeLinejoin="round" className="nav-icon__pin-head" />
            <line x1="12" y1="14" x2="12" y2="22" stroke={s} strokeWidth="1.8" strokeLinecap="round" />
            <circle cx="12" cy="10" r="1.5" fill={s === 'currentColor' ? s : 'var(--color-primary)'} opacity="0.6" />
        </svg>
    );
}

/* ===== Collections — folder morph ===== */
export function CollectionsIcon({ size = 20, className }: IconProps) {
    const cat = useCat();
    const s = stroke(cat);
    return (
        <svg width={size} height={size} viewBox="0 0 24 24" fill="none" className={`nav-icon nav-icon--collections ${className ?? ''}`}>
            {cat === 'gradient' && <GradDef />}
            <path d="M3 7V19C3 20.1 3.9 21 5 21H19C20.1 21 21 20.1 21 19V9C21 7.9 20.1 7 19 7H13L11 5H5C3.9 5 3 5.9 3 7Z"
                stroke={s} strokeWidth="1.8" strokeLinejoin="round" className="nav-icon__folder" />
            {cat !== 'light' && (
                <path d="M3 7V19C3 20.1 3.9 21 5 21H19C20.1 21 21 20.1 21 19V9C21 7.9 20.1 7 19 7H13L11 5H5C3.9 5 3 5.9 3 7Z"
                    fill="currentColor" opacity="0.06" />
            )}
        </svg>
    );
}

/* ===== AI Insights — sparkle twinkle ===== */
export function AIInsightsIcon({ size = 20, className }: IconProps) {
    const cat = useCat();
    const s = stroke(cat);
    return (
        <svg width={size} height={size} viewBox="0 0 24 24" fill="none" className={`nav-icon nav-icon--ai ${className ?? ''}`}>
            {cat === 'gradient' && <GradDef />}
            {/* Main star */}
            <path d="M12 2L13.5 8.5L20 10L13.5 11.5L12 18L10.5 11.5L4 10L10.5 8.5L12 2Z"
                stroke={s} strokeWidth="1.5" strokeLinejoin="round" className="nav-icon__sparkle nav-icon__sparkle--main" />
            {/* Small star */}
            <path d="M19 14L19.7 16.3L22 17L19.7 17.7L19 20L18.3 17.7L16 17L18.3 16.3L19 14Z"
                stroke={s} strokeWidth="1.2" strokeLinejoin="round" className="nav-icon__sparkle nav-icon__sparkle--small" />
            {cat === 'special' && (
                <path d="M12 2L13.5 8.5L20 10L13.5 11.5L12 18L10.5 11.5L4 10L10.5 8.5L12 2Z"
                    fill="currentColor" opacity="0.08" />
            )}
        </svg>
    );
}

/* ===== Stats — bar chart icon ===== */
export function StatsIcon({ size = 20, className }: IconProps) {
    const cat = useCat();
    const s = stroke(cat);
    return (
        <svg width={size} height={size} viewBox="0 0 24 24" fill="none" className={`nav-icon nav-icon--stats ${className ?? ''}`}>
            {cat === 'gradient' && <GradDef />}
            <rect x="4" y="12" width="4" height="8" rx="1" stroke={s} strokeWidth="1.6" />
            <rect x="10" y="6" width="4" height="14" rx="1" stroke={s} strokeWidth="1.6" />
            <rect x="16" y="9" width="4" height="11" rx="1" stroke={s} strokeWidth="1.6" />
        </svg>
    );
}

/* ===== Workflow — zap icon ===== */
export function WorkflowIcon({ size = 20, className }: IconProps) {
    const cat = useCat();
    const s = stroke(cat);
    return (
        <svg width={size} height={size} viewBox="0 0 24 24" fill="none" className={`nav-icon nav-icon--workflow ${className ?? ''}`}>
            {cat === 'gradient' && <GradDef />}
            <polygon points="13 2 3 14 12 14 11 22 21 10 12 10 13 2" stroke={s} strokeWidth="1.6" strokeLinejoin="round" />
        </svg>
    );
}

/* ===== Snippets — template icon ===== */
export function SnippetsIcon({ size = 20, className }: IconProps) {
    const cat = useCat();
    const s = stroke(cat);
    return (
        <svg width={size} height={size} viewBox="0 0 24 24" fill="none" className={`nav-icon nav-icon--snippets ${className ?? ''}`}>
            {cat === 'gradient' && <GradDef />}
            <rect x="4" y="2" width="16" height="20" rx="2" stroke={s} strokeWidth="1.8" />
            <line x1="8" y1="7" x2="16" y2="7" stroke={s} strokeWidth="1.5" strokeLinecap="round" />
            <line x1="8" y1="11" x2="16" y2="11" stroke={s} strokeWidth="1.5" strokeLinecap="round" />
            <line x1="8" y1="15" x2="12" y2="15" stroke={s} strokeWidth="1.5" strokeLinecap="round" />
        </svg>
    );
}

/* ===== Calendar — animated calendar icon ===== */
export function CalendarIcon({ size = 20, className }: IconProps) {
    const cat = useCat();
    const s = stroke(cat);
    return (
        <svg width={size} height={size} viewBox="0 0 24 24" fill="none" className={`nav-icon nav-icon--calendar ${className ?? ''}`}>
            {cat === 'gradient' && <GradDef />}
            <rect x="3" y="4" width="18" height="18" rx="2" stroke={s} strokeWidth="1.8" />
            <line x1="3" y1="9" x2="21" y2="9" stroke={s} strokeWidth="1.8" />
            <line x1="8" y1="2" x2="8" y2="6" stroke={s} strokeWidth="1.8" strokeLinecap="round" />
            <line x1="16" y1="2" x2="16" y2="6" stroke={s} strokeWidth="1.8" strokeLinecap="round" />
            <rect x="7" y="12" width="3" height="3" rx="0.5" fill={s === 'currentColor' ? s : 'var(--color-primary)'} opacity="0.5" />
            <rect x="14" y="12" width="3" height="3" rx="0.5" fill={s === 'currentColor' ? s : 'var(--color-primary)'} opacity="0.3" />
            <rect x="7" y="17" width="3" height="3" rx="0.5" fill={s === 'currentColor' ? s : 'var(--color-primary)'} opacity="0.2" />
        </svg>
    );
}

/* ===== Settings — gear rotate on hover ===== */
export function SettingsIcon({ size = 20, className }: IconProps) {
    const cat = useCat();
    const s = stroke(cat);
    return (
        <svg width={size} height={size} viewBox="0 0 24 24" fill="none" className={`nav-icon nav-icon--settings ${className ?? ''}`}>
            {cat === 'gradient' && <GradDef />}
            <path d="M12 15C13.6569 15 15 13.6569 15 12C15 10.3431 13.6569 9 12 9C10.3431 9 9 10.3431 9 12C9 13.6569 10.3431 15 12 15Z"
                stroke={s} strokeWidth="1.8" />
            <path d="M19.4 15C19.1 15.6 19.2 16.3 19.6 16.8L19.7 16.9C20 17.2 20.2 17.6 20.2 18C20.2 18.4 20 18.8 19.7 19.1C19.4 19.4 19 19.5 18.6 19.5C18.2 19.5 17.8 19.3 17.5 19L17.4 18.9C16.9 18.5 16.2 18.4 15.6 18.7C15 19 14.6 19.6 14.6 20.3V20.5C14.6 21.3 13.9 22 13.1 22H10.9C10.1 22 9.4 21.3 9.4 20.5V20.3C9.4 19.6 9 19 8.4 18.7C7.8 18.4 7.1 18.5 6.6 18.9L6.5 19C6.2 19.3 5.8 19.5 5.4 19.5C5 19.5 4.6 19.3 4.3 19L4.3 19C4 18.7 3.8 18.3 3.8 17.9C3.8 17.5 4 17.1 4.3 16.8L4.4 16.7C4.8 16.2 4.9 15.5 4.6 14.9C4.3 14.3 3.7 13.9 3 13.9H2.8C2 13.9 1.3 13.2 1.3 12.4V10.2C1.3 9.4 2 8.7 2.8 8.7H3C3.7 8.7 4.3 8.3 4.6 7.7C4.9 7.1 4.8 6.4 4.4 5.9L4.3 5.8C4 5.5 3.8 5.1 3.8 4.7C3.8 4.3 4 3.9 4.3 3.6C4.6 3.3 5 3.1 5.4 3.1C5.8 3.1 6.2 3.3 6.5 3.6L6.6 3.7C7.1 4.1 7.8 4.2 8.4 3.9H8.5C9.1 3.6 9.5 3 9.5 2.3V2.1C9.5 1.3 10.2 0.6 11 0.6H13.2C14 0.6 14.7 1.3 14.7 2.1V2.3C14.7 3 15.1 3.6 15.7 3.9C16.3 4.2 17 4.1 17.5 3.7L17.6 3.6C17.9 3.3 18.3 3.1 18.7 3.1C19.1 3.1 19.5 3.3 19.8 3.6C20.1 3.9 20.3 4.3 20.3 4.7C20.3 5.1 20.1 5.5 19.8 5.8L19.7 5.9C19.3 6.4 19.2 7.1 19.5 7.7V7.8C19.8 8.4 20.4 8.8 21.1 8.8H21.3C22.1 8.8 22.8 9.5 22.8 10.3V12.5C22.8 13.3 22.1 14 21.3 14H21.1C20.4 14 19.8 14.4 19.4 15Z"
                stroke={s} strokeWidth="1.3" className="nav-icon__gear" />
        </svg>
    );
}

/* ===== Compose — document with blocks ===== */
export function ComposeIcon({ size = 20, className }: IconProps) {
    const cat = useCat();
    const s = stroke(cat);
    return (
        <svg width={size} height={size} viewBox="0 0 24 24" fill="none" className={`nav-icon nav-icon--compose ${className ?? ''}`}>
            {cat === 'gradient' && <GradDef />}
            <rect x="4" y="2" width="16" height="20" rx="2" stroke={s} strokeWidth="1.8" />
            <rect x="7" y="5" width="5" height="3" rx="0.5" stroke={s} strokeWidth="1.2" className="nav-icon__block nav-icon__block--1" />
            <rect x="7" y="10" width="10" height="3" rx="0.5" stroke={s} strokeWidth="1.2" className="nav-icon__block nav-icon__block--2" />
            <rect x="7" y="15" width="7" height="3" rx="0.5" stroke={s} strokeWidth="1.2" className="nav-icon__block nav-icon__block--3" />
            {cat === 'special' && (
                <>
                    <rect x="7" y="5" width="5" height="3" rx="0.5" fill="currentColor" opacity="0.15" />
                    <rect x="7" y="10" width="10" height="3" rx="0.5" fill="currentColor" opacity="0.1" />
                    <rect x="7" y="15" width="7" height="3" rx="0.5" fill="currentColor" opacity="0.15" />
                </>
            )}
        </svg>
    );
}

/* ===== Theme Studio — palette icon ===== */
export function ThemeStudioIcon({ size = 20, className }: IconProps) {
    const cat = useCat();
    const s = stroke(cat);
    return (
        <svg width={size} height={size} viewBox="0 0 24 24" fill="none" className={`nav-icon nav-icon--theme-studio ${className ?? ''}`}>
            {cat === 'gradient' && <GradDef />}
            <path d="M12 2C6.48 2 2 6.48 2 12s4.48 10 10 10c.83 0 1.5-.67 1.5-1.5 0-.39-.15-.74-.39-1.01-.23-.26-.38-.61-.38-1 0-.83.67-1.5 1.5-1.5H16c3.31 0 6-2.69 6-6 0-4.97-4.48-9-10-9z"
                stroke={s} strokeWidth="1.8" />
            <circle cx="6.5" cy="11.5" r="1.5" fill={s} opacity="0.7" />
            <circle cx="9.5" cy="7.5" r="1.5" fill={s} opacity="0.7" />
            <circle cx="14.5" cy="7.5" r="1.5" fill={s} opacity="0.7" />
            <circle cx="17.5" cy="11.5" r="1.5" fill={s} opacity="0.7" />
        </svg>
    );
}

/* ===== Tools — wrench with sparkle ===== */
export function ToolsIcon({ size = 20, className }: IconProps) {
    const cat = useCat();
    const s = stroke(cat);
    return (
        <svg width={size} height={size} viewBox="0 0 24 24" fill="none" className={`nav-icon nav-icon--tools ${className ?? ''}`}>
            {cat === 'gradient' && <GradDef />}
            <path d="M14.7 6.3a1 1 0 000 1.4l1.6 1.6a1 1 0 001.4 0l3.77-3.77a6 6 0 01-7.94 7.94l-6.91 6.91a2.12 2.12 0 01-3-3l6.91-6.91a6 6 0 017.94-7.94l-3.76 3.76z"
                stroke={s} strokeWidth="1.8" strokeLinejoin="round" />
            {cat !== 'light' && (
                <path d="M14.7 6.3a1 1 0 000 1.4l1.6 1.6a1 1 0 001.4 0l3.77-3.77a6 6 0 01-7.94 7.94l-6.91 6.91a2.12 2.12 0 01-3-3l6.91-6.91a6 6 0 017.94-7.94l-3.76 3.76z"
                    fill="currentColor" opacity="0.06" />
            )}
        </svg>
    );
}
