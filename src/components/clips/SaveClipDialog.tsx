import { useEffect, useMemo, useState } from 'react';
import { useTranslation } from 'react-i18next';

import { IconClose, IconCode, IconNotes, IconSave } from '../common/BrutalIcons';
import type { SaveClipFormatOption, SaveClipPlan } from '../../lib/saveClip';
import { ensureExtension, formatCodeLanguageLabel, sanitizeFileStem } from '../../lib/saveClip';
import type { Clip } from '../../lib/types';
import './SaveClipDialog.css';

interface SaveClipDialogProps {
  clipType: Clip['content_type'];
  plan: SaveClipPlan;
  isSaving: boolean;
  onClose: () => void;
  onSave: (payload: { baseName: string; format: SaveClipFormatOption }) => void;
}

export function SaveClipDialog({
  clipType,
  plan,
  isSaving,
  onClose,
  onSave,
}: SaveClipDialogProps) {
  const { t } = useTranslation();
  const [baseName, setBaseName] = useState(plan.baseName);
  const [formatId, setFormatId] = useState(plan.defaultFormatId);

  useEffect(() => {
    setBaseName(plan.baseName);
    setFormatId(plan.defaultFormatId);
  }, [plan.baseName, plan.defaultFormatId]);

  useEffect(() => {
    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape' && !isSaving) {
        event.preventDefault();
        onClose();
      }
    };

    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [isSaving, onClose]);

  const selectedFormat = useMemo(
    () => plan.formats.find((format) => format.id === formatId) ?? plan.formats[0],
    [formatId, plan.formats],
  );

  const normalizedBaseName = sanitizeFileStem(baseName);
  const previewName = ensureExtension(normalizedBaseName, selectedFormat.extension);
  const canSave = normalizedBaseName.trim().length > 0 && !isSaving;
  const TypeIcon = clipType === 'code' ? IconCode : IconNotes;

  const handleSubmit = (event: React.FormEvent) => {
    event.preventDefault();
    if (!canSave) return;
    onSave({
      baseName: normalizedBaseName,
      format: selectedFormat,
    });
  };

  return (
    <div className="cn-save-clip" onClick={isSaving ? undefined : onClose}>
      <form className="cn-save-clip__panel" onClick={(event) => event.stopPropagation()} onSubmit={handleSubmit}>
        <div className="cn-save-clip__header">
          <div className="cn-save-clip__title-wrap">
            <span className="cn-save-clip__icon">
              <TypeIcon size={16} />
            </span>
            <div className="cn-save-clip__heading">
              <span className="cn-save-clip__title">{t('detail.save_clip_title', 'SAVE CLIP TO FILE')}</span>
              <span className="cn-save-clip__subtitle">
                {t(
                  clipType === 'code' ? 'detail.save_clip_code_description' : 'detail.save_clip_text_description',
                  clipType === 'code'
                    ? 'Save the current code clip with a suggested file extension.'
                    : 'Save the current text clip as a UTF-8 text file.',
                )}
              </span>
            </div>
          </div>

          <button
            type="button"
            className="cn-save-clip__close"
            onClick={onClose}
            title={t('tooltips.close', 'Close')}
            disabled={isSaving}
          >
            <IconClose size={14} />
          </button>
        </div>

        {clipType === 'code' && plan.detectedLanguage && (
          <div className="cn-save-clip__meta">
            <span className="cn-save-clip__meta-label">{t('detail.save_clip_detected_language', 'DETECTED LANGUAGE')}</span>
            <span className="cn-save-clip__meta-value">{formatCodeLanguageLabel(plan.detectedLanguage)}</span>
          </div>
        )}

        <label className="cn-save-clip__field">
          <span className="cn-save-clip__label">{t('detail.save_clip_name', 'FILE NAME')}</span>
          <input
            className="cn-save-clip__input"
            value={baseName}
            onChange={(event) => setBaseName(event.target.value)}
            autoFocus
            spellCheck={false}
            disabled={isSaving}
          />
        </label>

        <div className="cn-save-clip__field">
          <span className="cn-save-clip__label">{t('detail.save_clip_format', 'FORMAT')}</span>
          <div className="cn-save-clip__formats">
            {plan.formats.map((format) => (
              <button
                key={format.id}
                type="button"
                className={`cn-save-clip__format${format.id === selectedFormat.id ? ' cn-save-clip__format--active' : ''}`}
                onClick={() => setFormatId(format.id)}
                disabled={isSaving}
              >
                {format.extension}
              </button>
            ))}
          </div>
        </div>

        <div className="cn-save-clip__field">
          <span className="cn-save-clip__label">{t('detail.save_clip_preview', 'FINAL NAME')}</span>
          <div className="cn-save-clip__preview">{previewName}</div>
        </div>

        <div className="cn-save-clip__hint">
          {t(
            'detail.save_clip_hint',
            'ClipNova will ask for the destination next. The exported file uses the current editor content.',
          )}
        </div>

        <div className="cn-save-clip__actions">
          <button type="button" className="cn-save-clip__action" onClick={onClose} disabled={isSaving}>
            {t('actions.cancel', 'CANCEL')}
          </button>
          <button type="submit" className="cn-save-clip__action cn-save-clip__action--primary" disabled={!canSave}>
            <IconSave size={14} />
            <span>{isSaving ? t('status.loading', 'LOADING...') : t('actions.save_to_file', 'SAVE TO FILE')}</span>
          </button>
        </div>
      </form>
    </div>
  );
}
