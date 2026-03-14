import { useState } from 'react';
import { motion, AnimatePresence } from 'framer-motion';
import {
    MissionControlIcon, TimelineIcon, SearchIcon, PinIcon,
    CollectionsIcon, SnippetsIcon, StatsIcon, WorkflowIcon, CalendarIcon, ComposeIcon, AIInsightsIcon, SettingsIcon, ToolsIcon, ThemeStudioIcon,
} from '../icons/NavIcons';
import '../icons/icons.css';
import { useI18n } from '../../i18n';
import './Sidebar.css';

export type ViewId = 'mission-control' | 'timeline' | 'search' | 'pinned' | 'collections' | 'snippets' | 'stats' | 'workflow' | 'calendar' | 'compose' | 'tools' | 'ai-insights' | 'theme-studio' | 'text-expander' | 'image-tools' | 'settings';

interface SidebarProps {
    activeView: ViewId;
    onViewChange: (view: ViewId) => void;
    onSettingsClick: () => void;
}

interface NavItem {
    id: ViewId;
    icon: React.ReactNode;
    labelKey: string;
}

const navItems: NavItem[] = [
    { id: 'mission-control', icon: <MissionControlIcon />, labelKey: 'sidebar.missionControl' },
    { id: 'timeline', icon: <TimelineIcon />, labelKey: 'sidebar.timeline' },
    { id: 'search', icon: <SearchIcon />, labelKey: 'sidebar.search' },
    { id: 'pinned', icon: <PinIcon />, labelKey: 'sidebar.pinned' },
    { id: 'collections', icon: <CollectionsIcon />, labelKey: 'sidebar.collections' },
    { id: 'snippets', icon: <SnippetsIcon />, labelKey: 'sidebar.snippets' },
    { id: 'stats', icon: <StatsIcon />, labelKey: 'sidebar.stats' },
    { id: 'workflow', icon: <WorkflowIcon />, labelKey: 'sidebar.workflow' },
    { id: 'calendar', icon: <CalendarIcon />, labelKey: 'sidebar.calendar' },
    { id: 'compose', icon: <ComposeIcon />, labelKey: 'sidebar.compose' },
    { id: 'tools', icon: <ToolsIcon />, labelKey: 'sidebar.tools' },
    { id: 'theme-studio', icon: <ThemeStudioIcon />, labelKey: 'nav.themeStudio' },
    { id: 'text-expander', icon: <WorkflowIcon />, labelKey: 'nav.textExpander' },
];

const bottomItems: NavItem[] = [
    { id: 'ai-insights', icon: <AIInsightsIcon />, labelKey: 'sidebar.aiInsights' },
    { id: 'settings', icon: <SettingsIcon />, labelKey: 'sidebar.settings' },
];

export function Sidebar({ activeView, onViewChange, onSettingsClick }: SidebarProps) {
    const [hoveredItem, setHoveredItem] = useState<string | null>(null);
    const { t } = useI18n();

    const handleClick = (item: NavItem) => {
        if (item.id === 'settings') {
            onSettingsClick();
        } else {
            onViewChange(item.id);
        }
    };

    const renderItem = (item: NavItem) => {
        const isActive = activeView === item.id;

        return (
            <div className="sidebar__item-wrapper" key={item.id}>
                <button
                    className={`sidebar__item ${isActive ? 'sidebar__item--active' : ''}`}
                    onClick={() => handleClick(item)}
                    onMouseEnter={() => setHoveredItem(item.id)}
                    onMouseLeave={() => setHoveredItem(null)}
                    aria-label={t(item.labelKey)}
                >
                    {isActive && (
                        <motion.div
                            className="sidebar__active-bg"
                            layoutId="sidebar-active"
                            transition={{ type: 'spring', stiffness: 380, damping: 30 }}
                        />
                    )}
                    <span className="sidebar__icon">{item.icon}</span>
                </button>

                <AnimatePresence>
                    {hoveredItem === item.id && (
                        <motion.div
                            className="sidebar__tooltip"
                            initial={{ opacity: 0, x: -4 }}
                            animate={{ opacity: 1, x: 0 }}
                            exit={{ opacity: 0, x: -4 }}
                            transition={{ duration: 0.15 }}
                        >
                            {t(item.labelKey)}
                        </motion.div>
                    )}
                </AnimatePresence>
            </div>
        );
    };

    return (
        <aside className="sidebar" role="navigation" aria-label="Main navigation">
            <nav className="sidebar__nav" aria-label="Views">
                {navItems.map(renderItem)}
            </nav>
            <div className="sidebar__bottom">
                {bottomItems.map(renderItem)}
                <div className="sidebar__version">{t('app.version')}</div>
            </div>
        </aside>
    );
}
