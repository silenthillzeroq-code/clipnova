// ToolSidebar.tsx — Vertical tool list with icons, search, categories
import { useState, useMemo } from 'react';
import { useTranslation } from 'react-i18next';
import {
  IconFingerprint, IconKey, IconTextInput, IconCalc, IconPalette, IconSwap,
  IconCalendar, IconClock, IconHash, IconAlignLeft, IconType, IconGlobe2,
  IconTranslate, IconBraces, IconSearch, IconRegex, IconZap, IconArrowUpDown,
  IconCode,
} from '../common/BrutalIcons';
import './ToolSidebar.css';

export const TOOL_IDS = [
  'uuid', 'password', 'lorem', 'date',
  'units', 'timestamp', 'base64', 'url_encode', 'translit', 'case',
  'calc', 'json_fmt', 'hash', 'regex_test',
  'counter', 'color', 'date_calc',
] as const;

export type ToolId = (typeof TOOL_IDS)[number];

interface ToolDef {
  id: ToolId;
  icon: typeof IconZap;
  category: 'generate' | 'convert' | 'dev' | 'text';
}

const TOOLS: ToolDef[] = [
  // ⚡ Generate
  { id: 'uuid', icon: IconFingerprint, category: 'generate' },
  { id: 'password', icon: IconKey, category: 'generate' },
  { id: 'lorem', icon: IconTextInput, category: 'generate' },
  { id: 'date', icon: IconCalendar, category: 'generate' },
  // 🔄 Convert
  { id: 'units', icon: IconSwap, category: 'convert' },
  { id: 'timestamp', icon: IconClock, category: 'convert' },
  { id: 'base64', icon: IconArrowUpDown, category: 'convert' },
  { id: 'url_encode', icon: IconGlobe2, category: 'convert' },
  { id: 'translit', icon: IconTranslate, category: 'convert' },
  { id: 'case', icon: IconType, category: 'convert' },
  // 🔧 Dev
  { id: 'calc', icon: IconCalc, category: 'dev' },
  { id: 'json_fmt', icon: IconBraces, category: 'dev' },
  { id: 'hash', icon: IconHash, category: 'dev' },
  { id: 'regex_test', icon: IconRegex, category: 'dev' },
  // 📝 Text
  { id: 'counter', icon: IconAlignLeft, category: 'text' },
  { id: 'color', icon: IconPalette, category: 'dev' },
  { id: 'date_calc', icon: IconCalendar, category: 'convert' },
];

const CATEGORIES = [
  { key: 'all', label: 'ALL', icon: null },
  { key: 'generate', label: 'Generate', icon: IconZap },
  { key: 'convert', label: 'Convert', icon: IconSwap },
  { key: 'dev', label: 'Developer', icon: IconCode },
  { key: 'text', label: 'Text', icon: IconAlignLeft },
] as const;

interface ToolSidebarProps {
  activeTool: ToolId | null;
  onSelectTool: (toolId: ToolId) => void;
}

export function ToolSidebar({ activeTool, onSelectTool }: ToolSidebarProps) {
  const { t } = useTranslation();
  const [search, setSearch] = useState('');
  const [category, setCategory] = useState<string>('all');

  const getCategoryTitle = (key: string) => {
    switch (key) {
      case 'all':
        return t('quickpaste.filter.all', 'ALL');
      case 'generate':
        return t('tool_categories.generate', 'Generate');
      case 'convert':
        return t('tool_categories.convert', 'Convert');
      case 'dev':
        return t('tool_categories.dev', 'Developer');
      case 'text':
        return t('tool_categories.text', 'Text');
      default:
        return key;
    }
  };

  const filtered = useMemo(() => {
    return TOOLS.filter((tool) => {
      if (category !== 'all' && tool.category !== category) return false;
      if (search) {
        const label = t(`tools.${tool.id}`).toLowerCase();
        const id = tool.id.toLowerCase();
        const q = search.toLowerCase();
        return label.includes(q) || id.includes(q);
      }
      return true;
    });
  }, [search, category, t]);

  return (
    <div className="cn-tool-sidebar">
      {/* Search */}
      <div className="cn-tool-sidebar__search">
        <IconSearch size={12} />
        <input
          className="cn-tool-sidebar__search-input"
          value={search}
          onChange={(e) => setSearch(e.target.value)}
          placeholder={`${t('actions.search')}...`}
        />
      </div>

      {/* Category tabs */}
      <div className="cn-tool-sidebar__cats">
        {CATEGORIES.map((cat) => {
          const CatIcon = cat.icon;
          return (
            <button
              key={cat.key}
              className={`cn-tool-sidebar__cat${category === cat.key ? ' cn-tool-sidebar__cat--active' : ''}`}
              onClick={() => setCategory(cat.key)}
              title={getCategoryTitle(cat.key)}
            >
              {CatIcon ? <CatIcon size={14} /> : t('quickpaste.filter.all', 'ALL')}
            </button>
          );
        })}
      </div>

      {/* Tool list */}
      <div className="cn-tool-sidebar__list">
        {filtered.map((tool) => {
          const Icon = tool.icon;
          const isActive = activeTool === tool.id;
          return (
            <button
              key={tool.id}
              className={`cn-tool-sidebar__item${isActive ? ' cn-tool-sidebar__item--active' : ''}`}
              onClick={() => onSelectTool(tool.id)}
            >
              <Icon size={14} className="cn-tool-sidebar__item-icon" />
              <span className="cn-tool-sidebar__item-label">{t(`tools.${tool.id}`)}</span>
            </button>
          );
        })}
      </div>
    </div>
  );
}
