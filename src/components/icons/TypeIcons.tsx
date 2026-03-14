import { useThemeStore } from '../../store/themeStore';
import type { ThemeCategory } from '../../styles/themes/types';

interface TypeIconProps {
    size?: number;
    className?: string;
}

function useCat(): ThemeCategory {
    return useThemeStore(s => s.currentTheme.category);
}

/* ===== Text — cursor blink ===== */
export function TextTypeIcon({ size = 14, className }: TypeIconProps) {
    const cat = useCat();
    return (
        <svg width={size} height={size} viewBox="0 0 20 20" fill="none" className={`type-icon type-icon--text ${className ?? ''}`}>
            <rect x="3" y="2" width="14" height="16" rx="2" stroke="currentColor" strokeWidth="1.5" />
            <line x1="6" y1="6" x2="14" y2="6" stroke="currentColor" strokeWidth="1.3" strokeLinecap="round" />
            <line x1="6" y1="9.5" x2="14" y2="9.5" stroke="currentColor" strokeWidth="1.3" strokeLinecap="round" />
            <line x1="6" y1="13" x2="11" y2="13" stroke="currentColor" strokeWidth="1.3" strokeLinecap="round" />
            {cat !== 'light' && (
                <line x1="14" y1="12" x2="14" y2="15" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round"
                    className="type-icon__cursor" />
            )}
        </svg>
    );
}

/* ===== Image — frame with corners ===== */
export function ImageTypeIcon({ size = 14, className }: TypeIconProps) {
    return (
        <svg width={size} height={size} viewBox="0 0 20 20" fill="none" className={`type-icon type-icon--image ${className ?? ''}`}>
            <rect x="2" y="2" width="16" height="16" rx="2" stroke="currentColor" strokeWidth="1.5" />
            <circle cx="7" cy="7" r="2" stroke="currentColor" strokeWidth="1.2" />
            <path d="M2 14L6 10L10 14L13 11L18 16" stroke="currentColor" strokeWidth="1.3" strokeLinecap="round" strokeLinejoin="round" />
        </svg>
    );
}

/* ===== Link — chain links ===== */
export function LinkTypeIcon({ size = 14, className }: TypeIconProps) {
    return (
        <svg width={size} height={size} viewBox="0 0 20 20" fill="none" className={`type-icon type-icon--link ${className ?? ''}`}>
            <path d="M8.5 11.5C9.2 12.2 10.1 12.5 11 12.5C11.9 12.5 12.8 12.2 13.5 11.5L16 9C17.3 7.7 17.3 5.6 16 4.3C14.7 3 12.6 3 11.3 4.3L10 5.5"
                stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" className="type-icon__chain type-icon__chain--1" />
            <path d="M11.5 8.5C10.8 7.8 9.9 7.5 9 7.5C8.1 7.5 7.2 7.8 6.5 8.5L4 11C2.7 12.3 2.7 14.4 4 15.7C5.3 17 7.4 17 8.7 15.7L10 14.5"
                stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" className="type-icon__chain type-icon__chain--2" />
        </svg>
    );
}

/* ===== Code — brackets ===== */
export function CodeTypeIcon({ size = 14, className }: TypeIconProps) {
    return (
        <svg width={size} height={size} viewBox="0 0 20 20" fill="none" className={`type-icon type-icon--code ${className ?? ''}`}>
            <path d="M7 5L3 10L7 15" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round"
                className="type-icon__bracket type-icon__bracket--left" />
            <path d="M13 5L17 10L13 15" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round"
                className="type-icon__bracket type-icon__bracket--right" />
            <line x1="11" y1="4" x2="9" y2="16" stroke="currentColor" strokeWidth="1.3" strokeLinecap="round" opacity="0.5" />
        </svg>
    );
}

/* ===== File — page with fold ===== */
export function FileTypeIcon({ size = 14, className }: TypeIconProps) {
    return (
        <svg width={size} height={size} viewBox="0 0 20 20" fill="none" className={`type-icon type-icon--file ${className ?? ''}`}>
            <path d="M4 3C4 2.45 4.45 2 5 2H12L16 6V17C16 17.55 15.55 18 15 18H5C4.45 18 4 17.55 4 17V3Z"
                stroke="currentColor" strokeWidth="1.5" strokeLinejoin="round" />
            <path d="M12 2V6H16" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round"
                className="type-icon__fold" />
            <line x1="7" y1="10" x2="13" y2="10" stroke="currentColor" strokeWidth="1.2" strokeLinecap="round" opacity="0.4" />
            <line x1="7" y1="13" x2="11" y2="13" stroke="currentColor" strokeWidth="1.2" strokeLinecap="round" opacity="0.4" />
        </svg>
    );
}
