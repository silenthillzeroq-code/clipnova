import { useMemo } from 'react';
import { useTranslation } from 'react-i18next';

import { IconClose, IconLayout, IconNotes, IconSparkles } from '../common/BrutalIcons';
import type { SelectionWorkflowMode } from '../../lib/types';
import './SelectionWorkflowDialog.css';

type SelectionWorkflowKind = 'note' | 'compose';

interface SelectionWorkflowDialogProps {
  kind: SelectionWorkflowKind;
  count: number;
  aiVisible: boolean;
  aiEnabled: boolean;
  aiLoading: boolean;
  busyMode: SelectionWorkflowMode | null;
  onClose: () => void;
  onSelect: (mode: SelectionWorkflowMode) => void;
}

interface WorkflowOption {
  mode: SelectionWorkflowMode;
  titleKey: string;
  titleDefault: string;
  descriptionKey: string;
  descriptionDefault: string;
  requiresAi?: boolean;
}

export function SelectionWorkflowDialog({
  kind,
  count,
  aiVisible,
  aiEnabled,
  aiLoading,
  busyMode,
  onClose,
  onSelect,
}: SelectionWorkflowDialogProps) {
  const { t } = useTranslation();

  const options = useMemo<WorkflowOption[]>(() => {
    if (kind === 'note') {
      return [
        {
          mode: 'plain',
          titleKey: 'selection.workflow.note_plain_title',
          titleDefault: 'PLAIN NOTE',
          descriptionKey: 'selection.workflow.note_plain_description',
          descriptionDefault: 'Keep clip boundaries and original formatting in a new note.',
        },
        {
          mode: 'summary',
          titleKey: 'selection.workflow.note_summary_title',
          titleDefault: 'AI SUMMARY NOTE',
          descriptionKey: 'selection.workflow.note_summary_description',
          descriptionDefault: 'Turn the selected clips into a concise AI summary note.',
          requiresAi: true,
        },
        {
          mode: 'structure',
          titleKey: 'selection.workflow.note_structure_title',
          titleDefault: 'AI STRUCTURED NOTE',
          descriptionKey: 'selection.workflow.note_structure_description',
          descriptionDefault: 'Create a cleaner note with sections and headings from the selection.',
          requiresAi: true,
        },
        {
          mode: 'report',
          titleKey: 'selection.workflow.note_report_title',
          titleDefault: 'AI REPORT NOTE',
          descriptionKey: 'selection.workflow.note_report_description',
          descriptionDefault: 'Generate a polished report-style note from the selected clips.',
          requiresAi: true,
        },
      ];
    }

    return [
      {
        mode: 'plain',
        titleKey: 'selection.workflow.compose_plain_title',
        titleDefault: 'CLIP BLOCKS',
        descriptionKey: 'selection.workflow.compose_plain_description',
        descriptionDefault: 'Create one Compose block per selected clip.',
      },
      {
        mode: 'summary',
        titleKey: 'selection.workflow.compose_summary_title',
        titleDefault: 'AI SUMMARY DOC',
        descriptionKey: 'selection.workflow.compose_summary_description',
        descriptionDefault: 'Generate a summarized Compose document from the selection.',
        requiresAi: true,
      },
      {
        mode: 'structure',
        titleKey: 'selection.workflow.compose_structure_title',
        titleDefault: 'AI OUTLINE DOC',
        descriptionKey: 'selection.workflow.compose_structure_description',
        descriptionDefault: 'Turn the selected clips into a structured Compose outline.',
        requiresAi: true,
      },
      {
        mode: 'report',
        titleKey: 'selection.workflow.compose_report_title',
        titleDefault: 'AI REPORT DOC',
        descriptionKey: 'selection.workflow.compose_report_description',
        descriptionDefault: 'Generate a report-style Compose document from the selected clips.',
        requiresAi: true,
      },
    ];
  }, [kind]);

  const titleKey = kind === 'note'
    ? 'selection.workflow.note_title'
    : 'selection.workflow.compose_title';
  const titleDefault = kind === 'note' ? 'CREATE NOTE FROM SELECTION' : 'CREATE COMPOSE FROM SELECTION';
  const descriptionKey = kind === 'note'
    ? 'selection.workflow.note_subtitle'
    : 'selection.workflow.compose_subtitle';
  const descriptionDefault = kind === 'note'
    ? 'Choose how the selected clips should be turned into a note.'
    : 'Choose how the selected clips should be turned into a Compose document.';
  const TypeIcon = kind === 'note' ? IconNotes : IconLayout;

  return (
    <div className="cn-selection-workflow" onClick={onClose}>
      <div className="cn-selection-workflow__panel" onClick={(event) => event.stopPropagation()}>
        <div className="cn-selection-workflow__header">
          <div className="cn-selection-workflow__title-wrap">
            <span className="cn-selection-workflow__icon">
              <TypeIcon size={16} />
            </span>
            <div className="cn-selection-workflow__heading">
              <span className="cn-selection-workflow__title">{t(titleKey, titleDefault)}</span>
              <span className="cn-selection-workflow__count">
                {t('selection.workflow.selection_count', {
                  count,
                  defaultValue: `${count} selected clips`,
                })}
              </span>
            </div>
          </div>

          <button
            className="cn-selection-workflow__close"
            onClick={onClose}
            title={t('tooltips.close', 'Close')}
          >
            <IconClose size={14} />
          </button>
        </div>

        <p className="cn-selection-workflow__description">
          {t(descriptionKey, descriptionDefault)}
        </p>

        {aiVisible && !aiEnabled && (
          <div className="cn-selection-workflow__notice">
            <IconSparkles size={13} />
            <span>{t('selection.workflow.ai_requires_setup', 'Configure AI in Settings to unlock the AI workflows.')}</span>
          </div>
        )}

        <div className="cn-selection-workflow__grid">
          {options
            .filter((option) => aiVisible || !option.requiresAi)
            .map((option) => {
            const disabled = busyMode !== null || (option.requiresAi && (aiLoading || !aiEnabled));
            const isBusy = busyMode === option.mode;

            return (
              <button
                key={`${kind}-${option.mode}`}
                className={`cn-selection-workflow__option${option.requiresAi ? ' cn-selection-workflow__option--ai' : ''}`}
                onClick={() => onSelect(option.mode)}
                disabled={disabled}
              >
                <div className="cn-selection-workflow__option-header">
                  <span className="cn-selection-workflow__option-title">
                    {t(option.titleKey, option.titleDefault)}
                  </span>
                  {option.requiresAi && (
                    <span className="cn-selection-workflow__badge">
                      <IconSparkles size={10} />
                      <span>{t('selection.workflow.ai_badge', 'AI')}</span>
                    </span>
                  )}
                </div>
                <span className="cn-selection-workflow__option-description">
                  {t(option.descriptionKey, option.descriptionDefault)}
                </span>
                {isBusy && (
                  <span className="cn-selection-workflow__option-status">
                    {t('selection.workflow.processing', 'PROCESSING...')}
                  </span>
                )}
              </button>
            );
            })}
        </div>

        <div className="cn-selection-workflow__actions">
          <button className="cn-selection-workflow__action" onClick={onClose}>
            {t('actions.cancel', 'CANCEL')}
          </button>
        </div>
      </div>
    </div>
  );
}
