import { useEffect, useMemo, useState } from 'react';
import { createPortal } from 'react-dom';
import { useTranslation } from 'react-i18next';
import {
  IconBookOpen,
  IconClose,
  IconSave,
} from '../common/BrutalIcons';
import type { ComposePresentationSlide } from '../../lib/composePresentation';
import './PresentationNotesDialog.css';

interface PresentationNotesDialogProps {
  slides: ComposePresentationSlide[];
  initialSlideKey?: string | null;
  onClose: () => void;
  onSave: (notesBySlideKey: Record<string, string>) => Promise<void>;
}

function buildDrafts(slides: ComposePresentationSlide[]): Record<string, string> {
  return slides.reduce<Record<string, string>>((acc, slide) => {
    acc[slide.key] = slide.presenterNotes;
    return acc;
  }, {});
}

export function PresentationNotesDialog({
  slides,
  initialSlideKey,
  onClose,
  onSave,
}: PresentationNotesDialogProps) {
  const { t } = useTranslation();
  const [selectedSlideKey, setSelectedSlideKey] = useState<string | null>(
    initialSlideKey ?? slides[0]?.key ?? null,
  );
  const [drafts, setDrafts] = useState<Record<string, string>>(() => buildDrafts(slides));
  const [isSaving, setIsSaving] = useState(false);

  useEffect(() => {
    setDrafts(buildDrafts(slides));
    setSelectedSlideKey(initialSlideKey ?? slides[0]?.key ?? null);
  }, [initialSlideKey, slides]);

  useEffect(() => {
    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') {
        event.preventDefault();
        onClose();
      }
    };

    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [onClose]);

  const selectedSlide = useMemo(
    () => slides.find((slide) => slide.key === selectedSlideKey) ?? slides[0] ?? null,
    [selectedSlideKey, slides],
  );

  const handleSave = async () => {
    setIsSaving(true);
    try {
      await onSave(drafts);
      onClose();
    } finally {
      setIsSaving(false);
    }
  };

  return createPortal(
    <div className="cn-presentation-notes-dialog">
      <div className="cn-presentation-notes-dialog__backdrop" onClick={onClose} />
      <div className="cn-presentation-notes-dialog__panel">
        <div className="cn-presentation-notes-dialog__header">
          <div className="cn-presentation-notes-dialog__header-main">
            <IconBookOpen size={15} />
            <span>{t('compose.presenter_notes')}</span>
          </div>
          <button
            className="cn-presentation-notes-dialog__close"
            onClick={onClose}
            title={t('actions.close')}
            type="button"
          >
            <IconClose size={14} />
          </button>
        </div>

        {slides.length === 0 || !selectedSlide ? (
          <div className="cn-presentation-notes-dialog__empty">
            <span>{t('compose.presenter_notes_empty')}</span>
          </div>
        ) : (
          <div className="cn-presentation-notes-dialog__body">
            <div className="cn-presentation-notes-dialog__slide-list">
              {slides.map((slide, index) => (
                <button
                  key={slide.key}
                  className={`cn-presentation-notes-dialog__slide-btn${
                    selectedSlide.key === slide.key ? ' cn-presentation-notes-dialog__slide-btn--active' : ''
                  }`}
                  onClick={() => setSelectedSlideKey(slide.key)}
                  type="button"
                >
                  <span className="cn-presentation-notes-dialog__slide-index">
                    {t('compose.slide_label', { count: index + 1 })}
                  </span>
                  <span className="cn-presentation-notes-dialog__slide-label">{slide.label}</span>
                  <span className="cn-presentation-notes-dialog__slide-summary">{slide.summary}</span>
                </button>
              ))}
            </div>

            <div className="cn-presentation-notes-dialog__editor-pane">
              <div className="cn-presentation-notes-dialog__meta">
                <span className="cn-presentation-notes-dialog__meta-label">
                  {t('compose.slide_content')}
                </span>
                <span className="cn-presentation-notes-dialog__meta-value">
                  {selectedSlide.summary || selectedSlide.label}
                </span>
              </div>

              <label className="cn-presentation-notes-dialog__field">
                <span className="cn-presentation-notes-dialog__field-label">
                  {t('compose.presenter_notes')}
                </span>
                <textarea
                  className="cn-presentation-notes-dialog__textarea"
                  value={drafts[selectedSlide.key] ?? ''}
                  onChange={(event) => {
                    const nextValue = event.target.value;
                    setDrafts((current) => ({
                      ...current,
                      [selectedSlide.key]: nextValue,
                    }));
                  }}
                  placeholder={t('compose.presenter_notes_hint')}
                  spellCheck={true}
                />
              </label>
            </div>
          </div>
        )}

        <div className="cn-presentation-notes-dialog__footer">
          <button
            className="cn-presentation-notes-dialog__btn"
            onClick={onClose}
            type="button"
          >
            {t('actions.cancel')}
          </button>
          <button
            className="cn-presentation-notes-dialog__btn cn-presentation-notes-dialog__btn--accent"
            onClick={() => { void handleSave(); }}
            disabled={isSaving || slides.length === 0}
            type="button"
          >
            <IconSave size={14} />
            <span>{t('actions.save')}</span>
          </button>
        </div>
      </div>
    </div>,
    document.body,
  );
}
