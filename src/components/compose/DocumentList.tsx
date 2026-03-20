// DocumentList.tsx — Document grid with create/delete/open + Template picker
import { useCallback, useMemo, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { createPortal } from 'react-dom';
import {
  IconPlus, IconSearch, IconLayers, IconClock, IconChevronRight, IconDelete,
  IconNotes, IconBookOpen, IconFileBarChart, IconUsers, IconPenLine, IconList, IconClose,
} from '../common/BrutalIcons';
import { useComposeStore } from '../../store/composeStore';
import './DocumentList.css';

// ── Template definitions ─────────────────────
interface DocTemplate {
  id: string;
  icon: typeof IconNotes;
  blocks: { type: string; content: string }[];
}

const TEMPLATES: DocTemplate[] = [
  {
    id: 'blank',
    icon: IconNotes,
    blocks: [],
  },
  {
    id: 'readme',
    icon: IconBookOpen,
    blocks: [
      { type: 'heading', content: '# Project Name' },
      { type: 'text', content: 'Project description goes here.' },
      { type: 'heading', content: '## Installation' },
      { type: 'text', content: '```bash\nnpm install\n```' },
      { type: 'heading', content: '## Usage' },
      { type: 'text', content: 'Usage instructions here.' },
      { type: 'heading', content: '## License' },
      { type: 'text', content: 'MIT' },
    ],
  },
  {
    id: 'report',
    icon: IconFileBarChart,
    blocks: [
      { type: 'heading', content: '# Report Title' },
      { type: 'text', content: `Date: ${new Date().toLocaleDateString()}` },
      { type: 'heading', content: '## Summary' },
      { type: 'text', content: 'Executive summary...' },
      { type: 'heading', content: '## Analysis' },
      { type: 'text', content: 'Details...' },
      { type: 'heading', content: '## Conclusion' },
      { type: 'text', content: 'Conclusions and recommendations.' },
    ],
  },
  {
    id: 'meeting',
    icon: IconUsers,
    blocks: [
      { type: 'heading', content: `# Meeting Notes — ${new Date().toLocaleDateString()}` },
      { type: 'text', content: '**Attendees:** ' },
      { type: 'heading', content: '## Agenda' },
      { type: 'text', content: '1. \n2. \n3. ' },
      { type: 'heading', content: '## Notes' },
      { type: 'text', content: '' },
      { type: 'heading', content: '## Action Items' },
      { type: 'text', content: '- [ ] \n- [ ] ' },
    ],
  },
  {
    id: 'blog',
    icon: IconPenLine,
    blocks: [
      { type: 'heading', content: '# Blog Post Title' },
      { type: 'text', content: 'Introduction paragraph that hooks the reader...' },
      { type: 'heading', content: '## Section 1' },
      { type: 'text', content: 'Section body...' },
      { type: 'heading', content: '## Conclusion' },
      { type: 'text', content: 'Wrap up and call to action.' },
    ],
  },
  {
    id: 'changelog',
    icon: IconList,
    blocks: [
      { type: 'heading', content: `# Changelog — ${new Date().toLocaleDateString()}` },
      { type: 'heading', content: '## Added' },
      { type: 'text', content: '- ' },
      { type: 'heading', content: '## Changed' },
      { type: 'text', content: '- ' },
      { type: 'heading', content: '## Fixed' },
      { type: 'text', content: '- ' },
      { type: 'heading', content: '## Removed' },
      { type: 'text', content: '- ' },
    ],
  },
];

export function DocumentList() {
  const { t } = useTranslation();

  const documents = useComposeStore((s) => s.documents);
  const isLoading = useComposeStore((s) => s.isLoading);
  const createDocument = useComposeStore((s) => s.createDocument);
  const selectDocument = useComposeStore((s) => s.selectDocument);
  const deleteDocument = useComposeStore((s) => s.deleteDocument);
  const addBlock = useComposeStore((s) => s.addBlock);

  const [showSearch, setShowSearch] = useState(false);
  const [searchQuery, setSearchQuery] = useState('');
  const [showTemplates, setShowTemplates] = useState(false);

  const getTemplateLabel = useCallback((templateId: string) => {
    if (templateId === 'blank') {
      return t('compose.templates.blank', 'BLANK');
    }
    return t(`compose.templates.${templateId}`, templateId.toUpperCase());
  }, [t]);

  const filteredDocs = useMemo(() => {
    let result = documents.filter((d) => d != null && d.id != null);
    if (searchQuery.trim()) {
      const q = searchQuery.toLowerCase();
      result = result.filter((d) => (d.title || '').toLowerCase().includes(q));
    }
    result.sort((a, b) => {
      const da = a.updated_at ? new Date(a.updated_at).getTime() : 0;
      const db = b.updated_at ? new Date(b.updated_at).getTime() : 0;
      return db - da;
    });
    return result;
  }, [documents, searchQuery]);

  // ── Create document from template ──────────
  const handleCreateFromTemplate = useCallback(
    async (template: DocTemplate) => {
      const title = template.id === 'blank'
        ? t('compose.untitled')
        : getTemplateLabel(template.id);

      await createDocument(title, template.id);

      // Wait briefly for the document to be created and selected
      // Then add template blocks
      setTimeout(async () => {
        const store = useComposeStore.getState();
        const doc = store.activeDocument;
        if (!doc) return;

        let y = 60;
        for (const blockDef of template.blocks) {
          await addBlock(doc.id, blockDef.type, blockDef.content, 60, y);
          y += 140;
        }
      }, 300);

      setShowTemplates(false);
    },
    [createDocument, addBlock, getTemplateLabel, t],
  );

  const handleCreate = useCallback(() => {
    setShowTemplates(true);
  }, []);

  const handleDelete = useCallback(
    (e: React.MouseEvent, id: string) => {
      e.stopPropagation();
      deleteDocument(id);
    },
    [deleteDocument],
  );

  const formatDate = (dateStr: string): string => {
    try {
      if (!dateStr) return '';
      const d = new Date(dateStr);
      if (isNaN(d.getTime())) return dateStr;
      const dd = String(d.getDate()).padStart(2, '0');
      const mo = String(d.getMonth() + 1).padStart(2, '0');
      const hh = String(d.getHours()).padStart(2, '0');
      const mm = String(d.getMinutes()).padStart(2, '0');
      return `${dd}.${mo} ${hh}:${mm}`;
    } catch {
      return dateStr || '';
    }
  };

  const safeCount = documents.filter((d) => d != null && d.id != null).length;

  // ── Template picker portal ─────────────────
  const templatePickerEl = showTemplates
    ? createPortal(
        <>
          <div className="cn-template-picker__backdrop" onClick={() => setShowTemplates(false)} />
          <div className="cn-template-picker">
            <div className="cn-template-picker__header">
              <span>{t('actions.new_document')}</span>
              <button className="cn-template-picker__close" onClick={() => setShowTemplates(false)}>
                <IconClose size={14} />
              </button>
            </div>
            <div className="cn-template-picker__grid">
              {TEMPLATES.map((tmpl) => {
                const TmplIcon = tmpl.icon;
                return (
                  <button
                    key={tmpl.id}
                    className="cn-template-picker__item"
                    onClick={() => handleCreateFromTemplate(tmpl)}
                  >
                    <TmplIcon size={20} />
                    <span>{getTemplateLabel(tmpl.id)}</span>
                  </button>
                );
              })}
            </div>
          </div>
        </>,
        document.body,
      )
    : null;

  return (
    <div className="cn-doc-list">
      <div className="cn-doc-list__header">
        <span className="cn-doc-list__title">{t('compose.title')}</span>
        <span className="cn-doc-list__count">■ {safeCount}</span>
        <div className="cn-doc-list__header-actions">
          <button
            className="cn-doc-list__icon-btn"
            onClick={() => setShowSearch(!showSearch)}
            title={t('actions.search')}
          >
            <IconSearch size={14} />
          </button>
          <button className="cn-doc-list__new-btn" onClick={handleCreate} title={t('compose.new_document')}>
            <IconPlus size={14} />
            <span>{t('actions.new')}</span>
          </button>
        </div>
      </div>

      {showSearch && (
        <div className="cn-doc-list__search-bar">
          <IconSearch size={13} />
          <input
            className="cn-doc-list__search-input"
            type="text"
            value={searchQuery}
            onChange={(e) => setSearchQuery(e.target.value)}
            placeholder={t('actions.search') + '...'}
            autoFocus
          />
        </div>
      )}

      <div className="cn-doc-list__grid">
        {isLoading ? (
          <div className="cn-doc-list__loading">{t('status.loading')}</div>
        ) : filteredDocs.length === 0 ? (
          <div className="cn-doc-list__empty">
            <IconLayers size={48} strokeWidth={1} />
            <span className="cn-doc-list__empty-title">
              {safeCount === 0 ? t('compose.no_documents') : t('spotlight.no_results', 'NO RESULTS FOUND')}
            </span>
            <span className="cn-doc-list__empty-hint">
              {safeCount === 0 ? t('compose.create_first') : t('notes.try_different_search', 'TRY DIFFERENT SEARCH')}
            </span>
            {safeCount === 0 && (
              <button className="cn-doc-list__create-big-btn" onClick={handleCreate}>
                <IconPlus size={20} />
                <span>{t('compose.new_document')}</span>
              </button>
            )}
          </div>
        ) : (
          filteredDocs.map((doc) => (
            <div
              key={doc.id}
              className="cn-doc-list__card"
              onClick={() => selectDocument(doc.id)}
            >
              <div className="cn-doc-list__card-header">
                <span className="cn-doc-list__card-title">{doc.title || t('compose.untitled')}</span>
                <button
                  className="cn-doc-list__card-delete"
                  onClick={(e) => handleDelete(e, doc.id)}
                  title={t('actions.delete')}
                >
                  <IconDelete size={12} />
                </button>
                <IconChevronRight size={14} className="cn-doc-list__card-arrow" />
              </div>
              <div className="cn-doc-list__card-meta">
                <div className="cn-doc-list__card-date">
                  <IconClock size={11} />
                  <span>{formatDate(doc.updated_at || doc.created_at || '')}</span>
                </div>
                {doc.template && (
                  <span className="cn-doc-list__card-template">{getTemplateLabel(doc.template)}</span>
                )}
              </div>
            </div>
          ))
        )}
      </div>

      {templatePickerEl}
    </div>
  );
}
