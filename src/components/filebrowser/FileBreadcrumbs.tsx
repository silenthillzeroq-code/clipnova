// FileBreadcrumbs.tsx — Clickable path navigation with back/forward/home

import React from 'react';
import { useTranslation } from 'react-i18next';
import { IconArrowLeft, IconArrowRight, IconHome } from '../common/BrutalIcons';

interface FileBreadcrumbsProps {
    currentPath: string;
    canGoBack: boolean;
    canGoForward: boolean;
    onNavigate: (path: string) => void;
    onGoBack: () => void;
    onGoForward: () => void;
    onGoHome: () => void;
}

export function FileBreadcrumbs({
    currentPath,
    canGoBack,
    canGoForward,
    onNavigate,
    onGoBack,
    onGoForward,
    onGoHome,
}: FileBreadcrumbsProps) {
    const { t } = useTranslation();

    // Parse path into segments: "C:\Users\Meow\Documents" → ["C:", "Users", "Meow", "Documents"]
    const normalized = currentPath.replace(/\//g, '\\');
    const segments = normalized.split('\\').filter(Boolean);

    const handleSegmentClick = (index: number) => {
        // Rebuild path up to this segment
        const partial = segments.slice(0, index + 1).join('\\');
        // If it's a drive letter, add backslash
        const path = partial.endsWith(':') ? partial + '\\' : partial;
        onNavigate(path);
    };

    return (
        <div className="cn-fb-breadcrumbs">
            <div className="cn-fb-breadcrumbs__nav">
                <button
                    className="cn-fb-breadcrumbs__btn"
                    onClick={onGoBack}
                    disabled={!canGoBack}
                    title={t('filebrowser.back', 'Back')}
                >
                    <IconArrowLeft size={14} />
                </button>
                <button
                    className="cn-fb-breadcrumbs__btn"
                    onClick={onGoForward}
                    disabled={!canGoForward}
                    title={t('filebrowser.forward', 'Forward')}
                >
                    <IconArrowRight size={14} />
                </button>
                <button
                    className="cn-fb-breadcrumbs__btn"
                    onClick={onGoHome}
                    title={t('filebrowser.home', 'Home')}
                >
                    <IconHome size={14} />
                </button>
            </div>

            <div className="cn-fb-breadcrumbs__path">
                {segments.map((seg, i) => (
                    <React.Fragment key={i}>
                        {i > 0 && <span className="cn-fb-breadcrumbs__sep">\</span>}
                        <button
                            className={`cn-fb-breadcrumbs__segment${i === segments.length - 1 ? ' cn-fb-breadcrumbs__segment--active' : ''}`}
                            onClick={() => handleSegmentClick(i)}
                        >
                            {seg}
                        </button>
                    </React.Fragment>
                ))}
            </div>
        </div>
    );
}
