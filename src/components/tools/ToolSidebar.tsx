// ToolSidebar.tsx — Vertical tool list with icons, search, categories
import { useState, useMemo } from 'react';
import { useTranslation } from 'react-i18next';
import {
  Fingerprint, KeyRound, TextCursorInput, Calculator, Palette, ArrowLeftRight,
  CalendarDays, Clock, Hash, AlignLeft, Type as TypeIcon, Globe2,
  Languages, Braces, Search, Regex, Zap, ArrowDownUp, Wrench, FileText,
} from 'lucide-react';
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
  icon: typeof Zap;
  category: 'generate' | 'convert' | 'dev' | 'text';
}

const TOOLS: ToolDef[] = [
  // ⚡ Generate
  { id: 'uuid',      icon: Fingerprint,      category: 'generate' },
  { id: 'password',  icon: KeyRound,          category: 'generate' },
  { id: 'lorem',     icon: TextCursorInput,   category: 'generate' },
  { id: 'date',      icon: CalendarDays,      category: 'generate' },
  // 🔄 Convert
  { id: 'units',      icon: ArrowLeftRight,   category: 'convert' },
  { id: 'timestamp',  icon: Clock,            category: 'convert' },
  { id: 'base64',     icon: ArrowDownUp,      category: 'convert' },
  { id: 'url_encode', icon: Globe2,           category: 'convert' },
  { id: 'translit',   icon: Languages,        category: 'convert' },
  { id: 'case',       icon: TypeIcon,         category: 'convert' },
  // 🔧 Dev
  { id: 'calc',       icon: Calculator,       category: 'dev' },
  { id: 'json_fmt',   icon: Braces,           category: 'dev' },
  { id: 'hash',       icon: Hash,             category: 'dev' },
  { id: 'regex_test', icon: Regex,            category: 'dev' },
  // 📝 Text
  { id: 'counter',    icon: AlignLeft,        category: 'text' },
  { id: 'color',      icon: Palette,          category: 'text' },
  { id: 'date_calc',  icon: CalendarDays,     category: 'text' },
];

const CATEGORIES = [
  { key: 'all',      label: 'ALL',      icon: Wrench },
  { key: 'generate', label: '⚡',       icon: Zap },
  { key: 'convert',  label: '🔄',       icon: ArrowDownUp },
  { key: 'dev',      label: '🔧',       icon: Braces },
  { key: 'text',     label: '📝',       icon: FileText },
] as const;

interface ToolSidebarProps {
  activeTool: ToolId | null;
  onSelectTool: (toolId: ToolId) => void;
}

export function ToolSidebar({ activeTool, onSelectTool }: ToolSidebarProps) {
  const { t } = useTranslation();
  const [search, setSearch] = useState('');
  const [category, setCategory] = useState<string>('all');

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
        <Search size={12} />
        <input
          className="cn-tool-sidebar__search-input"
          value={search}
          onChange={(e) => setSearch(e.target.value)}
          placeholder="Search..."
        />
      </div>

      {/* Category tabs */}
      <div className="cn-tool-sidebar__cats">
        {CATEGORIES.map((cat) => (
          <button
            key={cat.key}
            className={`cn-tool-sidebar__cat${category === cat.key ? ' cn-tool-sidebar__cat--active' : ''}`}
            onClick={() => setCategory(cat.key)}
            title={cat.label}
          >
            {cat.label}
          </button>
        ))}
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
