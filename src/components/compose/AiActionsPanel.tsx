import { useState } from 'react';
import {
    Sparkles, ListOrdered, SpellCheck, Table, FileText,
    BookOpen, FileBarChart, Languages, HelpCircle,
    Expand, MessageSquare, Loader2, ChevronDown, ChevronUp, Merge, Link,
} from 'lucide-react';
import { useI18n } from '../../i18n';
import { composeAiTransform, composeAiSuggestConnections } from '../../lib/tauri';
import './AiActionsPanel.css';

interface AiAction {
    id: string;
    icon: React.ReactNode;
    labelKey: string;
}

const AI_ACTIONS: AiAction[] = [
    { id: 'structure', icon: <ListOrdered size={11} />, labelKey: 'compose.ai.structure' },
    { id: 'fix_grammar', icon: <SpellCheck size={11} />, labelKey: 'compose.ai.fixGrammar' },
    { id: 'to_table', icon: <Table size={11} />, labelKey: 'compose.ai.toTable' },
    { id: 'summary', icon: <FileText size={11} />, labelKey: 'compose.ai.summary' },
    { id: 'readme', icon: <BookOpen size={11} />, labelKey: 'compose.ai.readme' },
    { id: 'report', icon: <FileBarChart size={11} />, labelKey: 'compose.ai.report' },
    { id: 'translate_en', icon: <Languages size={11} />, labelKey: 'compose.ai.translateEn' },
    { id: 'translate_ru', icon: <Languages size={11} />, labelKey: 'compose.ai.translateRu' },
    { id: 'explain', icon: <HelpCircle size={11} />, labelKey: 'compose.ai.explain' },
    { id: 'expand', icon: <Expand size={11} />, labelKey: 'compose.ai.expand' },
    { id: 'tone_formal', icon: <MessageSquare size={11} />, labelKey: 'compose.ai.toneFormal' },
    { id: 'tone_casual', icon: <MessageSquare size={11} />, labelKey: 'compose.ai.toneCasual' },
    { id: 'tone_technical', icon: <MessageSquare size={11} />, labelKey: 'compose.ai.toneTechnical' },
    { id: 'merge', icon: <Merge size={11} />, labelKey: 'compose.ai.merge' },
];

interface AiActionsPanelProps {
    content: string;
    onResult: (transformed: string) => void;
    blocksJson?: string;
    onSuggestConnections?: (suggestions: Array<{ from: string; to: string; type: string; label: string }>) => void;
}

export function AiActionsPanel({ content, onResult, blocksJson, onSuggestConnections }: AiActionsPanelProps) {
    const { t } = useI18n();
    const [open, setOpen] = useState(false);
    const [loading, setLoading] = useState<string | null>(null);
    const [error, setError] = useState<string | null>(null);

    const handleAction = async (actionId: string) => {
        if (!content.trim()) return;
        setLoading(actionId);
        setError(null);
        try {
            const result = await composeAiTransform(actionId, content);
            onResult(result);
        } catch (e) {
            setError(String(e));
        } finally {
            setLoading(null);
        }
    };

    return (
        <div className="ai-actions">
            <button className="ai-actions__toggle" onClick={() => setOpen(!open)}>
                <Sparkles size={11} />
                <span>{t('compose.ai.title')}</span>
                {open ? <ChevronUp size={10} /> : <ChevronDown size={10} />}
            </button>

            {open && (
                <div className="ai-actions__panel">
                    {error && (
                        <div className="ai-actions__error">{error}</div>
                    )}
                    <div className="ai-actions__grid">
                        {AI_ACTIONS.map(action => (
                            <button
                                key={action.id}
                                className="ai-actions__btn"
                                onClick={() => handleAction(action.id)}
                                disabled={loading !== null}
                            >
                                {loading === action.id ? <Loader2 size={11} className="ai-actions__spinner" /> : action.icon}
                                <span>{t(action.labelKey)}</span>
                            </button>
                        ))}
                    </div>
                    {onSuggestConnections && blocksJson && (
                        <>
                            <hr className="ai-actions__divider" />
                            <button
                                className="ai-actions__btn ai-actions__btn--wide"
                                onClick={async () => {
                                    setLoading('connections');
                                    setError(null);
                                    try {
                                        const raw = await composeAiSuggestConnections(blocksJson);
                                        const cleaned = raw.replace(/```json/g, '').replace(/```/g, '').trim();
                                        const suggestions = JSON.parse(cleaned);
                                        onSuggestConnections(suggestions);
                                    } catch (e) { setError(String(e)); }
                                    finally { setLoading(null); }
                                }}
                                disabled={loading !== null}
                            >
                                {loading === 'connections' ? <Loader2 size={11} className="ai-actions__spinner" /> : <Link size={11} />}
                                <span>{t('compose.ai.suggestConnections')}</span>
                            </button>
                        </>
                    )}
                    {!content.trim() && (
                        <div className="ai-actions__hint">{t('compose.ai.noContent')}</div>
                    )}
                </div>
            )}
        </div>
    );
}
