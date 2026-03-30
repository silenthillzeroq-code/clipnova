// DocumentList.tsx - Document grid with create/delete/open and template picker
import { useCallback, useMemo, useState } from 'react';
import { createPortal } from 'react-dom';
import { useTranslation } from 'react-i18next';
import {
  IconBookOpen,
  IconChevronRight,
  IconClock,
  IconClose,
  IconDelete,
  IconFileBarChart,
  IconLayers,
  IconList,
  IconNotes,
  IconPenLine,
  IconPlus,
  IconPresentation,
  IconSearch,
  IconUsers,
} from '../common/BrutalIcons';
import { useComposeStore } from '../../store/composeStore';
import { buildComposeSlideTemplateSpecs } from '../../lib/composeSlideTemplates';
import './DocumentList.css';

interface DocTemplate {
  id: string;
  icon: typeof IconNotes;
  blocks: { type: string; content: string; width?: number }[];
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
      { type: 'heading', content: `# Meeting Notes - ${new Date().toLocaleDateString()}` },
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
      { type: 'heading', content: `# Changelog - ${new Date().toLocaleDateString()}` },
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
  {
    id: 'presentation',
    icon: IconPresentation,
    blocks: [
      { type: 'heading', content: '# Slide Title', width: 380 },
      { type: 'text', content: '- Key point\n- Supporting detail\n- Next step', width: 560 },
    ],
  },
];

export function DocumentList() {
  const { t } = useTranslation();

  const documents = useComposeStore((s) => s.documents);
  const isLoading = useComposeStore((s) => s.isLoading);
  const createDocument = useComposeStore((s) => s.createDocument);
  const createDocumentFromTemplate = useComposeStore((s) => s.createDocumentFromTemplate);
  const selectDocument = useComposeStore((s) => s.selectDocument);
  const deleteDocument = useComposeStore((s) => s.deleteDocument);

  const [showSearch, setShowSearch] = useState(false);
  const [searchQuery, setSearchQuery] = useState('');
  const [showTemplates, setShowTemplates] = useState(false);

  const getTemplateLabel = useCallback(
    (templateId: string) => {
      if (templateId === 'blank') {
        return t('compose.templates.blank', 'BLANK');
      }
      return t(`compose.templates.${templateId}`, templateId.toUpperCase());
    },
    [t],
  );

  const slideTemplateLabels = useMemo(
    () => ({
      title: t('compose.slide_template_content.title'),
      keyPoints: t('compose.slide_template_content.key_points'),
      caption: t('compose.slide_template_content.caption'),
      notes: t('compose.slide_template_content.notes'),
      quote: t('compose.slide_template_content.quote'),
      credit: t('compose.slide_template_content.credit'),
    }),
    [t],
  );

  const filteredDocs = useMemo(() => {
    let result = documents.filter((doc) => doc != null && doc.id != null);
    if (searchQuery.trim()) {
      const query = searchQuery.toLowerCase();
      result = result.filter((doc) => (doc.title || '').toLowerCase().includes(query));
    }
    result.sort((left, right) => {
      const leftTime = left.updated_at ? new Date(left.updated_at).getTime() : 0;
      const rightTime = right.updated_at ? new Date(right.updated_at).getTime() : 0;
      return rightTime - leftTime;
    });
    return result;
  }, [documents, searchQuery]);

  const handleCreateFromTemplate = useCallback(
    async (template: DocTemplate) => {
      const title = template.id === 'blank' ? t('compose.untitled') : getTemplateLabel(template.id);
      const templateBlocks =
        template.id === 'presentation'
          ? buildComposeSlideTemplateSpecs('title_body', slideTemplateLabels)
          : template.blocks.map((blockDef) => ({
              blockType: blockDef.type,
              content: blockDef.content,
              width: blockDef.width,
            }));
      const doc =
        templateBlocks.length === 0
          ? await createDocument(title, template.id)
          : await createDocumentFromTemplate(
              title,
              template.id,
              templateBlocks,
            );

      if (!doc) {
        return;
      }

      setShowTemplates(false);
    },
    [createDocument, createDocumentFromTemplate, getTemplateLabel, slideTemplateLabels, t],
  );

  const handleDelete = useCallback(
    (event: React.MouseEvent, id: string) => {
      event.stopPropagation();
      void deleteDocument(id);
    },
    [deleteDocument],
  );

  const formatDate = (dateStr: string): string => {
    try {
      if (!dateStr) return '';
      const date = new Date(dateStr);
      if (Number.isNaN(date.getTime())) return dateStr;
      const day = String(date.getDate()).padStart(2, '0');
      const month = String(date.getMonth() + 1).padStart(2, '0');
      const hours = String(date.getHours()).padStart(2, '0');
      const minutes = String(date.getMinutes()).padStart(2, '0');
      return `${day}.${month} ${hours}:${minutes}`;
    } catch {
      return dateStr || '';
    }
  };

  const safeCount = documents.filter((doc) => doc != null && doc.id != null).length;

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
              {TEMPLATES.map((template) => {
                const TemplateIcon = template.icon;
                return (
                  <button
                    key={template.id}
                    className="cn-template-picker__item"
                    onClick={() => void handleCreateFromTemplate(template)}
                  >
                    <TemplateIcon size={20} />
                    <span>{getTemplateLabel(template.id)}</span>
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
        <span className="cn-doc-list__count">{safeCount}</span>
        <div className="cn-doc-list__header-actions">
          <button
            className="cn-doc-list__icon-btn"
            onClick={() => setShowSearch(!showSearch)}
            title={t('actions.search')}
          >
            <IconSearch size={14} />
          </button>
          <button
            className="cn-doc-list__new-btn"
            onClick={() => setShowTemplates(true)}
            title={t('compose.new_document')}
          >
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
            onChange={(event) => setSearchQuery(event.target.value)}
            placeholder={`${t('actions.search')}...`}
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
              <button className="cn-doc-list__create-big-btn" onClick={() => setShowTemplates(true)}>
                <IconPlus size={20} />
                <span>{t('compose.new_document')}</span>
              </button>
            )}
          </div>
        ) : (
          filteredDocs.map((doc) => (
            <div key={doc.id} className="cn-doc-list__card" onClick={() => void selectDocument(doc.id)}>
              <div className="cn-doc-list__card-header">
                <span className="cn-doc-list__card-title">{doc.title || t('compose.untitled')}</span>
                <button
                  className="cn-doc-list__card-delete"
                  onClick={(event) => handleDelete(event, doc.id)}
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
