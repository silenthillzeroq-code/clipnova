import { useThemeStore } from '../../store/themeStore';
import type { ThemeCategory } from '../../styles/themes/types';

interface LogoProps {
    size?: number;
    className?: string;
}

function useCategory(): ThemeCategory {
    return useThemeStore(s => s.currentTheme.category);
}

/**
 * Clipnova Logo — terminal brackets [ ] with a lightning bolt inside.
 * Brackets adapt to theme color (--text), lightning stays #FF5E1A always.
 */
export function ClipnovaLogo({ size = 22, className }: LogoProps) {
    const cat = useCategory();
    const bracketColor = 'currentColor';

    return (
        <svg
            width={size}
            height={size}
            viewBox="0 0 512 512"
            fill="none"
            className={`clipnova-logo ${className ?? ''}`}
            xmlns="http://www.w3.org/2000/svg"
        >
            <defs>
                {cat !== 'light' && (
                    <filter id="cnGlow">
                        <feGaussianBlur stdDeviation="4" result="glow" />
                        <feMerge>
                            <feMergeNode in="glow" />
                            <feMergeNode in="SourceGraphic" />
                        </feMerge>
                    </filter>
                )}
            </defs>

            <g filter={cat !== 'light' ? 'url(#cnGlow)' : undefined}>
                {/* Left bracket */}
                <path
                    d="M 128 80 L 64 80 L 64 432 L 128 432"
                    fill="none"
                    stroke={bracketColor}
                    strokeWidth="48"
                    strokeLinecap="square"
                    className="clipnova-logo__bracket-l"
                />

                {/* Right bracket */}
                <path
                    d="M 384 80 L 448 80 L 448 432 L 384 432"
                    fill="none"
                    stroke={bracketColor}
                    strokeWidth="48"
                    strokeLinecap="square"
                    className="clipnova-logo__bracket-r"
                />

                {/* Lightning bolt — always red/orange */}
                <path
                    d="M 304 48 L 144 272 L 272 272 L 208 464 L 368 240 L 240 240 Z"
                    fill="#FF5E1A"
                    className="clipnova-logo__bolt"
                />
            </g>
        </svg>
    );
}

/**
 * Standalone inline SVG for contexts without React (extension, HTML).
 * Returns raw SVG string. bracketColor defaults to theme text color.
 */
export function clipnovaLogoSvg(size: number = 20, bracketColor: string = '#e0e0e0'): string {
    return `<svg width="${size}" height="${size}" viewBox="0 0 512 512" fill="none" xmlns="http://www.w3.org/2000/svg">
  <path d="M 128 80 L 64 80 L 64 432 L 128 432" fill="none" stroke="${bracketColor}" stroke-width="48" stroke-linecap="square"/>
  <path d="M 384 80 L 448 80 L 448 432 L 384 432" fill="none" stroke="${bracketColor}" stroke-width="48" stroke-linecap="square"/>
  <path d="M 304 48 L 144 272 L 272 272 L 208 464 L 368 240 L 240 240 Z" fill="#FF5E1A"/>
</svg>`;
}
