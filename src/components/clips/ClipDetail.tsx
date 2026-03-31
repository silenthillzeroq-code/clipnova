import { useMemo, useState, useEffect, useCallback, useRef } from 'react';
import { useTranslation } from 'react-i18next';
import { invoke } from '@tauri-apps/api/core';
import { emit } from '@tauri-apps/api/event';
import {
  IconCopy, IconBot, IconLink, IconPin, IconStar, IconDelete, IconSave, IconEye, IconDownload,
  IconInfo, IconBrain, IconZap, IconClose, IconGlobe,
} from '../common/BrutalIcons';
import type { Clip, ClipAiAction, FileClipData, SourceFileActionProbe, TransformInfo } from '../../lib/types';
import { canUseAiTask, getFeatureStatus, navigateToAiSetup, splitTransforms } from '../../lib/aiCapabilities';
import { TRANSLATE_LANGUAGES } from '../../lib/composeAiActions';
import { useAiReadiness } from '../../lib/aiReadiness';
import { localAiModeLabelKey } from '../../lib/localAi';
import { useClipStore } from '../../store/clipStore';
import { useAiSessionStats } from '../../store/aiSessionStats';
import { useAppDialogs } from '../common/AppDialogs';
import { detectCodeLanguage } from '../../lib/syntaxHighlight';
import { buildSaveClipPlan, saveClipToFile, type SaveClipFormatOption } from '../../lib/saveClip';
import { resolveClipImageSource } from '../../lib/clipImage';
import {
  buildFallbackSourceFileActions,
  buildSourceFileContext,
  canShowSourceFileChip,
  probeSourceFileActions,
} from '../../lib/sourceContext';
import { ImageEditor } from './ImageEditor';
import { CodeEditor } from './CodeEditor';
import { TextEditor } from './TextEditor';
import { FileDetailView } from './FileDetailView';
import { SaveClipDialog } from './SaveClipDialog';
import './ClipDetail.css';

export type PaperBg = 'plain' | 'lined' | 'grid' | 'dark';
export type FontSize = 'S' | 'M' | 'L' | 'XL';
export type FontFamily = 'sans' | 'serif' | 'mono';
type AiNoticeKind = 'info' | 'success' | 'error';

interface ClipDetailProps {
  clip: Clip | null;
}

interface AiNoticeState {
  kind: AiNoticeKind;
  title: string;
  message: string;
}

const LOCAL_AI_WARM_NOTICE_SESSION_KEY = 'clipnova-local-ai-warm-notice-shown';

/** §13.3 — Per-clip AI action history sub-component. */
function ClipAiHistory({ clipId, visible }: { clipId: string; visible: boolean }) {
  const { t } = useTranslation();
  const [actions, setActions] = useState<ClipAiAction[]>([]);
  const [loaded, setLoaded] = useState<string | null>(null);

  useEffect(() => {
    if (!visible || loaded === clipId) return;
    let cancelled = false;
    (async () => {
      try {
        const result = await invoke<ClipAiAction[]>('list_clip_ai_actions', { clipId });
        if (!cancelled) {
          setActions(result);
          setLoaded(clipId);
        }
      } catch {
        if (!cancelled) {
          setActions([]);
          setLoaded(clipId);
        }
      }
    })();
    return () => { cancelled = true; };
  }, [clipId, visible, loaded]);

  if (!visible || actions.length === 0) return null;

  const ROUTE_ICONS: Record<string, string> = { local: '⚡', cloud: '☁️', none: '' };

  return (
    <div className="cn-detail__ai-transform-list">
      <div className="cn-detail__ai-section-label">{t('detail.ai_history', 'AI HISTORY')}</div>
      {actions.map((a) => {
        const date = new Date(a.created_at);
        const ts = date.toLocaleString(undefined, { month: 'short', day: 'numeric', hour: '2-digit', minute: '2-digit' });
        return (
          <div key={a.id} className="cn-detail__ai-history-row">
            <span className="cn-detail__ai-history-route">{ROUTE_ICONS[a.route] || ''}</span>
            <span className="cn-detail__ai-history-action">{a.action}{a.model ? ` · ${a.model}` : ''}</span>
            {a.sensitive && <span className="cn-detail__ai-history-lock">🔒</span>}
            <span className="cn-detail__ai-history-time">{ts}</span>
          </div>
        );
      })}
    </div>
  );
}

export function ClipDetail({ clip }: ClipDetailProps) {
  const { t } = useTranslation();
  const { showAlert, showConfirm } = useAppDialogs();

  // — Image state
  const [imageSrc, setImageSrc] = useState<string | null>(null);
  const [hasEdited, setHasEdited] = useState(false);
  const [imageVersion, setImageVersion] = useState<'original' | 'edited'>('original');

  // — File preview state
  const [filePreview, setFilePreview] = useState<{
    mode: 'text' | 'image' | 'pdf' | 'unsupported' | 'too_large';
    content?: string;
    language?: string;
    data?: string;
    path?: string;
    fileName?: string;
  } | null>(null);

  // — Text editor state
  const [editContent, setEditContent] = useState('');
  const [isDirty, setIsDirty] = useState(false);

  // — Transforms
  const [transforms, setTransforms] = useState<TransformInfo[]>([]);

  // — Popups
  const [showSource, setShowSource] = useState(false);
  const [showAiMeta, setShowAiMeta] = useState(false);
  const [showAiPanel, setShowAiPanel] = useState(false);
  const [showRelated, setShowRelated] = useState(false);
  const [relatedClips, setRelatedClips] = useState<Clip[]>([]);
  const [relatedLoading, setRelatedLoading] = useState(false);
  const [sourceFileActions, setSourceFileActions] = useState<SourceFileActionProbe | null>(null);
  const [aiActionBusy, setAiActionBusy] = useState<string | null>(null);
  const [aiNotice, setAiNotice] = useState<AiNoticeState | null>(null);
  const [saveDialogOpen, setSaveDialogOpen] = useState(false);
  const [saveFileBusy, setSaveFileBusy] = useState(false);
  const [ocrText, setOcrText] = useState<string | null>(null);
  const [ocrDraft, setOcrDraft] = useState('');
  const sourceRef = useRef<HTMLDivElement>(null);
  const aiMetaRef = useRef<HTMLDivElement>(null);
  const aiPanelRef = useRef<HTMLDivElement>(null);
  const relatedRef = useRef<HTMLDivElement>(null);
  const aiNoticeTimerRef = useRef<number | null>(null);
  const shownLocalWarmNoticeRef = useRef(false);
  const generationPrewarmRequestedRef = useRef(false);
  const aiDetailLevel = showAiPanel ? 'full' : 'basic';
  const { readiness: aiReadiness } = useAiReadiness({
    enabled: clip !== null,
    detail: aiDetailLevel,
  });
  const hasAiClipOcr = clip ? canUseAiTask(aiReadiness, 'ocr', { sensitive: clip.privacy_flag }) : false;
  const canUseWindowsOcr = clip?.content_type === 'image';

  // — Visual presets
  const [paperBg, setPaperBg] = useState<PaperBg>('plain');
  const [fontSize, setFontSize] = useState<FontSize>('M');
  const [fontFamily, setFontFamily] = useState<FontFamily>('sans');

  // — Store actions
  const togglePin = useClipStore((s) => s.togglePin);
  const toggleFavorite = useClipStore((s) => s.toggleFavorite);
  const deleteClip = useClipStore((s) => s.deleteClip);
  const prependClip = useClipStore((s) => s.prependClip);
  const updateClipInList = useClipStore((s) => s.updateClipInList);
  const setActiveClip = useClipStore((s) => s.setActiveClip);
  const loadClips = useClipStore((s) => s.loadClips);
  const loadClipsBySourceFile = useClipStore((s) => s.loadClipsBySourceFile);

  useEffect(() => {
    if (typeof window === 'undefined') {
      shownLocalWarmNoticeRef.current = false;
      return;
    }

    shownLocalWarmNoticeRef.current = window.sessionStorage.getItem(LOCAL_AI_WARM_NOTICE_SESSION_KEY) === '1';
  }, []);

  const clearAiNoticeTimer = useCallback(() => {
    if (aiNoticeTimerRef.current !== null) {
      window.clearTimeout(aiNoticeTimerRef.current);
      aiNoticeTimerRef.current = null;
    }
  }, []);

  const showAiNotice = useCallback((notice: AiNoticeState | null, autoHideMs?: number) => {
    clearAiNoticeTimer();
    setAiNotice(notice);

    if (!notice || !autoHideMs) {
      return;
    }

    aiNoticeTimerRef.current = window.setTimeout(() => {
      setAiNotice(null);
      aiNoticeTimerRef.current = null;
    }, autoHideMs);
  }, [clearAiNoticeTimer]);

  useEffect(() => () => {
    clearAiNoticeTimer();
  }, [clearAiNoticeTimer]);

  useEffect(() => {
    clearAiNoticeTimer();
    setAiActionBusy(null);
    setAiNotice(null);
    setOcrText(null);
    setOcrDraft('');
  }, [clip?.id, clearAiNoticeTimer]);

  // Load full-resolution image
  useEffect(() => {
    if (!clip || clip.content_type !== 'image') { setImageSrc(null); setHasEdited(false); return; }
    let cancelled = false;
    (async () => {
      const resolved = await resolveClipImageSource(clip.id, imageVersion);
      if (cancelled) {
        return;
      }
      setHasEdited(resolved.hasEdited);
      setImageSrc(resolved.src);
      if (imageVersion === 'edited' && !resolved.isEdited) {
        setImageVersion('original');
      }
    })();
    return () => { cancelled = true; };
  }, [clip?.id, clip?.content_type, imageVersion]);

  // Sync text content
  useEffect(() => {
    if (clip && clip.content_type !== 'image') {
      setEditContent(clip.content);
      setIsDirty(false);
    }
  }, [clip?.id, clip?.content, clip?.content_type]);

  // Load transforms
  useEffect(() => {
    if (!clip || clip.content_type === 'image') { setTransforms([]); return; }
    let cancelled = false;
    (async () => {
      try {
        const result = await invoke<TransformInfo[]>('get_transforms', {
          content: clip.content,
          contentType: clip.content_type,
          privacySensitive: clip.privacy_flag,
        });
        if (!cancelled) setTransforms(result);
      } catch (e) { console.error('[ClipDetail] get_transforms:', e); }
    })();
    return () => { cancelled = true; };
  }, [clip?.id, clip?.content_type, clip?.content]);

  // Close popups on outside click
  useEffect(() => {
    if (!showSource && !showAiMeta && !showAiPanel && !showRelated) return;
    const handler = (e: MouseEvent) => {
      if (showSource && sourceRef.current && !sourceRef.current.contains(e.target as Node)) setShowSource(false);
      if (showAiMeta && aiMetaRef.current && !aiMetaRef.current.contains(e.target as Node)) setShowAiMeta(false);
      if (showAiPanel && aiPanelRef.current && !aiPanelRef.current.contains(e.target as Node)) setShowAiPanel(false);
      if (showRelated && relatedRef.current && !relatedRef.current.contains(e.target as Node)) setShowRelated(false);
    };
    document.addEventListener('mousedown', handler);
    return () => document.removeEventListener('mousedown', handler);
  }, [showSource, showAiMeta, showAiPanel, showRelated]);

  const shortId = useMemo(() => {
    if (!clip) return '';
    return clip.id.length > 6
      ? clip.id.slice(0, 2).toUpperCase() + '-' + clip.id.slice(-4).toUpperCase()
      : clip.id;
  }, [clip]);

  const timeStr = useMemo(() => {
    if (!clip) return '';
    try { return new Date(clip.created_at).toLocaleString(); }
    catch { return clip.created_at; }
  }, [clip]);

  const saveContent = useCallback(async () => {
    if (!clip || !isDirty) return;
    try {
      const updated = await invoke<Clip>('update_clip_content', { id: clip.id, content: editContent });
      updateClipInList(updated);
      setIsDirty(false);
    } catch (e) { console.error('[ClipDetail] save:', e); }
  }, [clip, editContent, isDirty, updateClipInList]);

  const handleEditorChange = useCallback((value: string) => {
    setEditContent(value);
    setIsDirty(true);
  }, []);

  const handleCopy = useCallback(async () => {
    if (!clip) return;
    try {
      if (clip.content_type === 'image') {
        const fetchCmd = imageVersion === 'edited' && hasEdited ? 'get_image_edited' : 'get_image_original';
        const base64 = await invoke<string>(fetchCmd, { id: clip.id });
        await invoke('copy_image_to_clipboard', { base64Data: base64 });
      } else if (clip.content_type === 'files') {
        // For file clips, re-copy the files via CF_HDROP
        try {
          const data = JSON.parse(clip.content) as FileClipData;
          const paths = data.files.map((f) => f.path);
          await invoke('re_copy_files', { paths });
        } catch {
          // Fallback: copy the raw JSON content
          await navigator.clipboard.writeText(clip.content);
        }
      } else {
        await navigator.clipboard.writeText(editContent);
      }
    } catch (e) { console.error('[ClipDetail] copy:', e); }
  }, [clip, editContent]);

  const handleTransform = useCallback(async (transformId: string) => {
    if (!clip) return;
    try {
      const result = await invoke<string>('apply_transform', {
        content: editContent,
        transformId,
        privacySensitive: clip.privacy_flag,
      });
      setEditContent(result);
      setIsDirty(true);
    } catch (e) {
      console.error('[ClipDetail] transform:', e);
      throw e;
    }
  }, [clip, editContent]);

  const handleOcr = useCallback(async (provider?: 'windows' | 'ai'): Promise<string> => {
    if (!clip) return '';
    // Windows OCR doesn't require AI readiness
    if (provider !== 'windows' && !canUseAiTask(aiReadiness, 'ocr', { sensitive: clip.privacy_flag })) return '';
    return await invoke<string>('ocr_image', { id: clip.id, provider: provider ?? null });
  }, [aiReadiness, clip]);

  const handleToggleRelated = useCallback(async () => {
    if (!clip) return;
    if (showRelated) { setShowRelated(false); return; }
    setShowRelated(true);
    setShowSource(false);
    setShowAiMeta(false);
    setShowAiPanel(false);
    setRelatedLoading(true);
    try {
      const results = await invoke<Clip[]>('find_related_clips', { clipId: clip.id });
      setRelatedClips(results);
    } catch (e) {
      console.error('[ClipDetail] find_related_clips:', e);
      setRelatedClips([]);
    }
    setRelatedLoading(false);
  }, [clip, showRelated]);

  const handleSelectRelated = useCallback((relatedClip: Clip) => {
    setActiveClip(relatedClip);
    setShowRelated(false);
  }, [setActiveClip]);

  const sourceFileContext = useMemo(() => (clip ? buildSourceFileContext(clip) : null), [clip]);
  const fallbackSourceFileActions = useMemo<SourceFileActionProbe>(
    () => buildFallbackSourceFileActions(sourceFileContext),
    [sourceFileContext],
  );
  const aiTransforms = useMemo(() => splitTransforms(transforms).ai, [transforms]);
  const hasAiMeta = clip && (clip.ai_category || clip.ai_summary || clip.tags.length > 0);
  const effectiveSourceFileActions = sourceFileActions ?? fallbackSourceFileActions;

  const getAiActionLabel = useCallback((actionId: string) => {
    if (actionId === 'process') {
      return t('actions.ai_process', 'AI ANALYZE');
    }
    if (actionId === 'ocr') {
      return t('tooltips.ocr', 'OCR');
    }
    return aiTransforms.find((transform) => transform.id === actionId)?.name
      ?? transforms.find((transform) => transform.id === actionId)?.name
      ?? t('labels.ai', 'AI');
  }, [aiTransforms, t, transforms]);

  const getAiTaskRouteKind = useCallback((taskId: 'clip_processing' | 'ai_transforms' | 'ocr') => (
    aiReadiness.capabilities.find((capability) => capability.id === taskId)?.routeKind ?? aiReadiness.routeKind
  ), [aiReadiness.capabilities, aiReadiness.routeKind]);

  const recordAction = useAiSessionStats((s) => s.recordAction);

  const routeBadgeText = useCallback((routeKind: string, sensitive: boolean) => {
    if (sensitive) return t('ai.route_badge.sensitive', '🔒 Processed locally (sensitive)');
    return t(`ai.route_badge.${routeKind}`, routeKind === 'cloud' ? '☁️ Sent to cloud' : '⚡ Processed locally');
  }, [t]);

  const beginAiAction = useCallback((
    actionId: string,
    taskId: 'clip_processing' | 'ai_transforms' | 'ocr',
  ) => {
    const actionLabel = getAiActionLabel(actionId);
    const routeKind = getAiTaskRouteKind(taskId);
    const shouldShowWarmNotice = (routeKind === 'local' || routeKind === 'hybrid') && !shownLocalWarmNoticeRef.current;

    if (shouldShowWarmNotice) {
      shownLocalWarmNoticeRef.current = true;
      if (typeof window !== 'undefined') {
        window.sessionStorage.setItem(LOCAL_AI_WARM_NOTICE_SESSION_KEY, '1');
      }
    }

    showAiNotice({
      kind: 'info',
      title: actionLabel,
      message: shouldShowWarmNotice
        ? t(
          'detail.ai_local_starting',
          'Local AI is starting. The first run after launch can take up to a minute; later actions are much faster.',
        )
        : t('detail.ai_action_running', {
          action: actionLabel,
          defaultValue: `${actionLabel} is running...`,
        }),
    });
    setAiActionBusy(actionId);
    return actionLabel;
  }, [getAiActionLabel, getAiTaskRouteKind, showAiNotice, t]);

  useEffect(() => {
    if (!showAiPanel || !clip || clip.content_type === 'image' || generationPrewarmRequestedRef.current) {
      return;
    }

    const transformRoute = getAiTaskRouteKind('ai_transforms');
    const processRoute = getAiTaskRouteKind('clip_processing');
    const shouldPrewarm = (
      transformRoute === 'local'
      || transformRoute === 'hybrid'
      || processRoute === 'local'
      || processRoute === 'hybrid'
    );

    if (!shouldPrewarm) {
      return;
    }

    generationPrewarmRequestedRef.current = true;
    void invoke('local_ai_start_lane', { lane: 'generation' }).catch((error) => {
      console.debug('[ClipDetail] local_ai_start_lane:', error);
      generationPrewarmRequestedRef.current = false;
    });
  }, [clip, getAiTaskRouteKind, showAiPanel]);

  // Auto-detect code language when not set
  const effectiveCodeLanguage = useMemo(() => {
    if (!clip || clip.content_type !== 'code') return null;
    if (clip.code_language) return clip.code_language;
    return detectCodeLanguage(clip.content);
  }, [clip?.id, clip?.content_type, clip?.code_language, clip?.content]);

  const storedOcrText = useMemo(() => {
    const value = clip?.ocr_text?.trim();
    return value ? value : null;
  }, [clip?.ocr_text]);

  const effectiveOcrStatus = useMemo(() => {
    if (!clip || clip.content_type !== 'image') {
      return 'none';
    }
    if (storedOcrText) {
      return 'ready';
    }
    return clip.ocr_status ?? 'none';
  }, [clip, storedOcrText]);

  const ocrStatusLabel = useMemo(() => {
    switch (effectiveOcrStatus) {
      case 'pending':
        return t('detail.ocr_status.pending', 'QUEUED');
      case 'processing':
        return t('detail.ocr_status.processing', 'PROCESSING');
      case 'ready':
        return t('detail.ocr_status.ready', 'READY');
      case 'empty':
        return t('detail.ocr_status.empty', 'NO TEXT');
      case 'error':
        return t('detail.ocr_status.error', 'ERROR');
      default:
        return null;
    }
  }, [effectiveOcrStatus, t]);

  const openStoredOcrPanel = useCallback(() => {
    if (!storedOcrText) {
      return;
    }
    setOcrText(storedOcrText);
    setOcrDraft(storedOcrText);
  }, [storedOcrText]);

  const handleSaveToFile = useCallback(async (payload: { baseName: string; format: SaveClipFormatOption }) => {
    if (!clip || (clip.content_type !== 'text' && clip.content_type !== 'code')) return;

    try {
      setSaveFileBusy(true);
      const plan = buildSaveClipPlan(clip, editContent, effectiveCodeLanguage);
      const result = await saveClipToFile({
        content: editContent,
        baseName: payload.baseName,
        format: payload.format,
        formats: plan.formats,
      });

      if (result.cancelled) {
        return;
      }

      setSaveDialogOpen(false);

      if (result.method === 'picker' && result.fileName) {
        await showAlert({
          title: t('actions.save_to_file', 'SAVE TO FILE'),
          message: t('messages.save_clip_saved', {
            fileName: result.fileName,
            defaultValue: `Saved ${result.fileName}.`,
          }),
        });
      } else if (result.fileName) {
        await showAlert({
          title: t('actions.save_to_file', 'SAVE TO FILE'),
          message: t('messages.save_clip_download_started', {
            fileName: result.fileName,
            defaultValue: `Save started for ${result.fileName}.`,
          }),
        });
      }
    } catch (error) {
      console.error('[ClipDetail] save to file:', error);
      await showAlert({
        title: t('actions.save_to_file', 'SAVE TO FILE'),
        message: t('messages.save_clip_failed', 'Could not save this clip to a file.'),
      });
    } finally {
      setSaveFileBusy(false);
    }
  }, [clip, editContent, effectiveCodeLanguage, showAlert, t]);

  const handleToggleAiPanel = useCallback(() => {
    setShowAiPanel((prev) => {
      const next = !prev;
      if (next) {
        setShowSource(false);
        setShowAiMeta(false);
        setShowRelated(false);
      }
      return next;
    });
  }, []);

  const handleRunAiProcess = useCallback(async () => {
    if (!clip || aiActionBusy !== null || !canUseAiTask(aiReadiness, 'clip_processing', { sensitive: clip.privacy_flag })) return;

    const actionLabel = beginAiAction('process', 'clip_processing');

    try {
      await invoke('ai_process_clip', { clipId: clip.id });
      await loadClips();
      const refreshed = useClipStore.getState().clips.find((item) => item.id === clip.id);
      if (refreshed) {
        updateClipInList(refreshed);
        setActiveClip(refreshed);
      }
      const routeKind = getAiTaskRouteKind('clip_processing');
      recordAction(routeKind, !!clip.privacy_flag);
      showAiNotice({
        kind: 'success',
        title: actionLabel,
        message: `${routeBadgeText(routeKind, !!clip.privacy_flag)} · ${t('detail.ai_process_completed', 'Clip updated with AI results.')}`,
      }, 3200);
    } catch (error) {
      console.error('[ClipDetail] ai_process_clip:', error);
      showAiNotice({
        kind: 'error',
        title: actionLabel,
        message: t('messages.ai_action_failed', 'AI action failed. Check provider settings and try again.'),
      }, 4200);
    } finally {
      setAiActionBusy(null);
    }
  }, [aiActionBusy, aiReadiness, beginAiAction, clip, loadClips, setActiveClip, showAiNotice, t, updateClipInList]);

  const handleRunAiTransform = useCallback(async (transformId: string) => {
    if (!clip || aiActionBusy !== null || !canUseAiTask(aiReadiness, 'ai_transforms', { sensitive: clip.privacy_flag })) return;

    const actionLabel = beginAiAction(transformId, 'ai_transforms');

    try {
      await handleTransform(transformId);
      const routeKind = getAiTaskRouteKind('ai_transforms');
      recordAction(routeKind, !!clip.privacy_flag);
      // §13.3: record in per-clip AI history
      invoke('record_clip_ai_action', {
        clipId: clip.id, action: `transform:${transformId}`,
        route: routeKind, model: '', sensitive: !!clip.privacy_flag,
      }).catch(() => {});
      showAiNotice({
        kind: 'success',
        title: actionLabel,
        message: `${routeBadgeText(routeKind, !!clip.privacy_flag)} · ${t('detail.ai_action_completed', {
          action: actionLabel,
          defaultValue: `${actionLabel} completed.`,
        })}`,
      }, 3200);
    } catch (error) {
      console.error('[ClipDetail] ai_transform:', error);
      showAiNotice({
        kind: 'error',
        title: actionLabel,
        message: t('messages.ai_action_failed', 'AI action failed. Check provider settings and try again.'),
      }, 4200);
    } finally {
      setAiActionBusy(null);
    }
  }, [aiActionBusy, aiReadiness, beginAiAction, clip, handleTransform, showAiNotice, t]);

  const handleRunAiOcr = useCallback(async (provider: 'windows' | 'ai') => {
    if (aiActionBusy !== null) return;
    // Windows OCR doesn't need AI readiness; AI OCR does
    if (provider !== 'windows' && !hasAiClipOcr) return;

    const actionLabel = beginAiAction('ocr', 'ocr');

    try {
      const result = await handleOcr(provider);
      if (!result) {
        throw new Error('OCR returned empty text');
      }

      // Store full result for the inline OCR panel
      setOcrText(result);
      setOcrDraft(result);

      // Also try to copy to clipboard
      let copiedToClipboard = false;
      try {
        await navigator.clipboard.writeText(result);
        copiedToClipboard = true;
      } catch {
        // Window may lose focus during OCR
        if (clip && clip.content_type !== 'image') {
          setEditContent(result);
          setIsDirty(true);
        }
      }

      const routeKind = getAiTaskRouteKind('ocr');
      recordAction(routeKind, false);
      // §13.3: record in per-clip AI history
      if (clip) {
        invoke('record_clip_ai_action', {
          clipId: clip.id, action: `ocr:${provider}`,
          route: routeKind, model: '', sensitive: !!clip.privacy_flag,
        }).catch(() => {});
      }
      showAiNotice({
        kind: 'success',
        title: actionLabel,
        message: `${routeBadgeText(routeKind, false)} · ${copiedToClipboard
          ? t('detail.ai_ocr_completed', 'Recognized text copied to the clipboard.')
          : t('detail.ai_ocr_completed_editor', 'Recognized text placed in the editor (clipboard was unavailable).')}`,
      }, 3200);
    } catch (error) {
      console.error('[ClipDetail] ai_ocr:', error);
      showAiNotice({
        kind: 'error',
        title: actionLabel,
        message: t('messages.ai_action_failed', 'AI action failed. Check provider settings and try again.'),
      }, 4200);
    } finally {
      setAiActionBusy(null);
    }
  }, [aiActionBusy, beginAiAction, hasAiClipOcr, clip, handleOcr, showAiNotice, t]);

  const copyOcrDraft = useCallback(async () => {
    const value = ocrDraft.trim();
    if (!value) {
      return;
    }

    try {
      await navigator.clipboard.writeText(value);
      showAiNotice({
        kind: 'success',
        title: 'OCR',
        message: t('detail.ai_ocr_completed', 'Recognized text copied to the clipboard.'),
      }, 2200);
    } catch (error) {
      console.error('[ClipDetail] copy OCR draft:', error);
    }
  }, [ocrDraft, showAiNotice, t]);

  const createOcrClip = useCallback(async (openAfterCreate: boolean) => {
    const value = ocrDraft.trim();
    if (!value) {
      return;
    }

    try {
      const created = await invoke<Clip>('create_clip_from_text', { content: value });
      prependClip(created);

      if (openAfterCreate) {
        setActiveClip(created);
        showAiNotice({
          kind: 'success',
          title: 'OCR',
          message: t('detail.ocr_opened_for_edit', 'OCR text opened in the editor.'),
        }, 2500);
        return;
      }

      showAiNotice({
        kind: 'success',
        title: 'OCR',
        message: t('detail.ocr_saved_as_clip', 'OCR text saved as a new clip.'),
      }, 2500);
    } catch (error) {
      console.error('[ClipDetail] create_clip_from_text:', error);
    }
  }, [ocrDraft, prependClip, setActiveClip, showAiNotice, t]);

  const handleOpenSourceUrl = useCallback(async (url: string) => {
    invoke('open_url_in_browser', { url }).catch((e: unknown) => console.error('open_url_in_browser:', e));
    setShowSource(false);
  }, []);

  useEffect(() => {
    if (!showSource || !sourceFileContext) {
      setSourceFileActions(null);
      return;
    }

    let cancelled = false;

    probeSourceFileActions(sourceFileContext)
      .then((probe) => {
        if (!cancelled) {
          setSourceFileActions(probe);
        }
      })
      .catch((error) => {
        console.error('[ClipDetail] probe_source_file_actions failed:', error);
        if (!cancelled) {
          setSourceFileActions(null);
        }
      });

    return () => {
      cancelled = true;
    };
  }, [showSource, sourceFileContext]);

  const getContentTypeLabel = useCallback((contentType: Clip['content_type']) => {
    switch (contentType) {
      case 'text':
        return t('quickpaste.filter.text', 'TXT');
      case 'code':
        return t('quickpaste.filter.code', 'CODE');
      case 'link':
        return t('quickpaste.filter.link', 'LINK');
      case 'image':
        return t('quickpaste.filter.image', 'IMG');
      case 'file':
        return t('quickpaste.filter.file', 'FILE');
      case 'files':
        return t('quickpaste.filter.files', 'FILES');
      default:
        return t('quickpaste.filter.text', 'TXT');
    }
  }, [t]);

  const handleSourceFileScope = useCallback(async () => {
    if (!clip || !sourceFileContext) {
      return;
    }

    try {
      await loadClipsBySourceFile(sourceFileContext);
      setShowSource(false);
      setActiveClip(clip);
    } catch (error) {
      console.error('[ClipDetail] loadClipsBySourceFile failed:', error);
      await showAlert({
        title: t('labels.source', 'SOURCE'),
        message: t('messages.source_file_scope_failed', 'Could not load clips from this source file.'),
      });
    }
  }, [clip, loadClipsBySourceFile, setActiveClip, showAlert, sourceFileContext, t]);

  const handleSourceFileAction = useCallback(async (
    command: 'copy_source_file_path' | 'reveal_in_explorer' | 'open_source_file',
    failureKey: 'source_file_copy_failed' | 'source_file_reveal_failed' | 'source_file_open_failed',
  ) => {
    if (!clip?.source_file_path) {
      return;
    }

    try {
      await invoke(command, { filePath: clip.source_file_path });
    } catch (error) {
      console.error(`[ClipDetail] ${command} failed:`, error);
      await showAlert({
        title: t('labels.source', 'SOURCE'),
        message: t(`messages.${failureKey}`, 'Could not complete this source file action.'),
      });
    }
  }, [clip?.source_file_path, showAlert, t]);

  const handleDismissSourceFile = useCallback(async () => {
    if (!clip) return;
    try {
      await invoke('dismiss_source_file', { clipId: clip.id });
      // Update clip locally — clear source file fields
      const updated = {
        ...clip,
        source_file_name: null,
        source_file_path: null,
        source_file_kind: null,
        source_file_meta: null,
      };
      updateClipInList(updated);
      setActiveClip(updated);
    } catch (error) {
      console.error('[ClipDetail] dismiss_source_file failed:', error);
      await showAlert({
        title: t('labels.source', 'SOURCE'),
        message: t('messages.source_file_dismiss_failed', 'Could not dismiss source file.'),
      });
    }
  }, [clip, setActiveClip, showAlert, t, updateClipInList]);

  // Empty state
  if (!clip) {
    return (
      <div className="cn-detail">
        <div className="cn-detail__header">
          <div className="cn-detail__header-left">
            <span className="cn-detail__title">{t('panels.focus')}</span>
          </div>
        </div>
        <div className="cn-detail__empty">
          <span>{t('empty_state.select_clip')}</span>
          <span>{t('empty_state.hint')}</span>
        </div>
      </div>
    );
  }

  // Editor CSS vars for visual presets
  const editorVars = {
    '--editor-font-size': fontSize === 'S' ? '12px' : fontSize === 'M' ? '14px' : fontSize === 'L' ? '17px' : '21px',
    '--editor-font-family': fontFamily === 'serif' ? "'Georgia', 'Times New Roman', serif"
      : fontFamily === 'mono' ? 'var(--font-data)'
        : "'Inter', 'Segoe UI', sans-serif",
  } as React.CSSProperties;

  const saveClipPlan = clip && (clip.content_type === 'text' || clip.content_type === 'code')
    ? buildSaveClipPlan(clip, editContent, effectiveCodeLanguage)
    : null;

  return (
    <div className="cn-detail">
      {/* ── ROW 1: FOCUS_AREA  ···  [SOURCE] [AI] [actions] ── */}
      <div className="cn-detail__header">
        <div className="cn-detail__header-left">
          <div className="cn-detail__identity">
            <span className="cn-detail__title">{t('panels.focus')}</span>
            <span className="cn-detail__clip-id">{shortId}</span>
            <span className="cn-detail__type-badge">{getContentTypeLabel(clip.content_type)}</span>
            {clip.source_app && (
              (clip.source_url || clip.content_type === 'link') ? (
                <button
                  type="button"
                  className="cn-detail__source-chip cn-detail__source-chip--interactive"
                  title={clip.source_url || (clip.content_type === 'link' ? clip.content.trim() : '') || undefined}
                  onClick={() => {
                    const url = clip.source_url || (clip.content_type === 'link' ? clip.content.trim() : '');
                    if (url) invoke('open_url_in_browser', { url }).catch((e: unknown) => console.error('open_url_in_browser:', e));
                  }}
                >
                  {clip.source_app}
                </button>
              ) : (
                <span className="cn-detail__source-chip" title={clip.source_app}>
                  {clip.source_app}
                </span>
              )
            )}
            {canShowSourceFileChip(clip) && (
              <button
                type="button"
                className="cn-detail__source-chip cn-detail__source-chip--file cn-detail__source-chip--interactive"
                title={clip.source_file_path || clip.source_file_name || ''}
                onClick={() => {
                  const filePath = clip.source_file_path || clip.source_file_name || '';
                  if (filePath) {
                    void emit('app:open-target', `files:${filePath}`);
                  }
                }}
              >
                {t('labels.file', 'FILE:')} {clip.source_file_name}
              </button>
            )}
            {isDirty && <span className="cn-detail__dirty" />}
          </div>

          <div className="cn-detail__utility-group">
            {/* SOURCE popup button */}
            <div ref={sourceRef} className="cn-detail__popup-anchor">
              <button
                className={`cn-detail__info-btn${showSource ? ' cn-detail__info-btn--active' : ''}`}
                onClick={() => { setShowSource(!showSource); setShowAiMeta(false); setShowAiPanel(false); }}
                title={t('tooltips.source_info')}
              >
                <IconInfo size={13} />
                <span>{t('labels.src', 'SRC')}</span>
              </button>
              {showSource && (
                <div className="cn-detail__popup">
                  <div className="cn-detail__popup-header">
                    <span>{t('labels.source', 'SOURCE')}</span>
                    <button className="cn-detail__popup-close" onClick={() => setShowSource(false)}><IconClose size={12} /></button>
                  </div>

                  {clip.source_url && (
                    <div
                      className="cn-detail__web-source-header cn-detail__web-source-header--clickable"
                      onClick={() => {
                        const url = clip.source_url || (clip.content_type === 'link' ? clip.content.trim() : '');
                        if (!url) return;
                        void handleOpenSourceUrl(url);
                      }}
                      title={clip.source_url || ''}
                    >
                      {clip.favicon ? (
                        <img
                          src={clip.favicon}
                          alt=""
                          className="cn-detail__web-favicon"
                          onError={(e) => { (e.target as HTMLImageElement).style.display = 'none'; }}
                        />
                      ) : (
                        <IconGlobe size={12} className="cn-detail__web-favicon-icon" />
                      )}
                      <span className="cn-detail__web-hostname">
                        {(() => { try { return new URL(clip.source_url!).hostname.replace(/^www\./, ''); } catch { return clip.source_url; } })()}
                      </span>
                      {clip.via_extension && (
                        <span className="cn-detail__via-ext-badge">{t('labels.ext', 'EXT')}</span>
                      )}
                    </div>
                  )}

                  {clip.source_app && (
                    <div className="cn-detail__source-row">
                      <span className="cn-detail__source-label">{t('labels.app', 'APP:')}</span>
                      <span className="cn-detail__source-value">{clip.source_app}</span>
                    </div>
                  )}
                  {clip.source_url && (
                    <div className="cn-detail__source-row">
                      <span className="cn-detail__source-label">{t('labels.url', 'URL:')}</span>
                      <span
                        className="cn-detail__source-value cn-detail__source-value--link"
                        onClick={() => {
                          const url = clip.source_url!;
                          void handleOpenSourceUrl(url);
                        }}
                        title={clip.source_url}
                      >{clip.source_url}</span>
                    </div>
                  )}
                  {clip.source_url && (
                    <div className="cn-detail__source-row">
                      <button
                        type="button"
                        className="cn-detail__webviewer-btn"
                        onClick={() => {
                          invoke('open_url_in_browser', { url: clip.source_url }).catch((e: unknown) => console.error('open_url_in_browser:', e));
                          setShowSource(false);
                        }}
                      >
                        🌐 {t('webviewer.open_in_browser', 'Open in Browser')}
                      </button>
                    </div>
                  )}
                  {clip.og_description && (
                    <div className="cn-detail__source-row">
                      <span className="cn-detail__source-label">{t('labels.desc', 'DESC:')}</span>
                      <span className="cn-detail__source-value">{clip.og_description}</span>
                    </div>
                  )}
                  {clip.page_language && (
                    <div className="cn-detail__source-row">
                      <span className="cn-detail__source-label">{t('labels.lang', 'LANG:')}</span>
                      <span className="cn-detail__source-value">{clip.page_language.toUpperCase()}</span>
                    </div>
                  )}

                  {/* ── SOURCE FILE ── */}
                  {sourceFileContext && (
                    <>
                      <div className="cn-detail__source-divider" />
                      <div className="cn-detail__source-row">
                        <span className="cn-detail__source-label">{t('labels.file', 'FILE:')}</span>
                        <span className="cn-detail__source-value cn-detail__source-value--file">
                          {sourceFileContext.fileName}
                          {sourceFileContext.kind && sourceFileContext.kind !== 'local' && (
                            <span className="cn-detail__file-kind-badge">{sourceFileContext.kind.toUpperCase()}</span>
                          )}
                          {sourceFileContext.meta.confidence && (
                            <span className={`cn-detail__confidence-badge cn-detail__confidence-badge--${sourceFileContext.meta.confidence}`}>
                              {sourceFileContext.meta.confidence}
                            </span>
                          )}
                          {sourceFileActions?.has_path && !sourceFileActions.exists && (
                            <span className="cn-detail__file-state-badge">
                              {t('labels.not_found', 'NOT FOUND')}
                            </span>
                          )}
                        </span>
                      </div>
                      {sourceFileContext.filePath && (
                        <div className="cn-detail__source-row">
                          <span className="cn-detail__source-label">{t('labels.path', 'PATH:')}</span>
                          <span className="cn-detail__source-value cn-detail__source-value--mono">{sourceFileContext.filePath}</span>
                        </div>
                      )}
                      {clip.source_project_name && (
                        <div className="cn-detail__source-row">
                          <span className="cn-detail__source-label">{t('labels.project', 'PROJECT:')}</span>
                          <span className="cn-detail__source-value cn-detail__source-value--file">
                            {clip.source_project_name}
                          </span>
                        </div>
                      )}
                      {clip.source_project_path && (
                        <div className="cn-detail__source-row">
                          <span className="cn-detail__source-label">{t('labels.project_path', 'PRJ PATH:')}</span>
                          <span className="cn-detail__source-value cn-detail__source-value--mono">{clip.source_project_path}</span>
                        </div>
                      )}
                      <div className="cn-detail__source-file-actions">
                        <button
                          className="cn-detail__file-action-btn"
                          onClick={() => {
                            void handleSourceFileScope();
                          }}
                          title={t('actions.show_all_from_file', 'Show all from this file')}
                        >{t('actions.show_all_from_file', 'Show all from this file')}</button>
                        {effectiveSourceFileActions.can_copy_path && sourceFileContext.filePath && (
                          <button
                            className="cn-detail__file-action-btn"
                            onClick={() => {
                              void handleSourceFileAction('copy_source_file_path', 'source_file_copy_failed');
                            }}
                            title={t('actions.copy_path', 'Copy Path')}
                          >{t('actions.copy_path', 'Copy Path')}</button>
                        )}
                        {effectiveSourceFileActions.can_reveal_in_explorer && sourceFileContext.filePath && (
                          <button
                            className="cn-detail__file-action-btn"
                            onClick={() => {
                              void handleSourceFileAction('reveal_in_explorer', 'source_file_reveal_failed');
                            }}
                            title={t('actions.reveal_in_explorer', 'Reveal in Explorer')}
                          >{t('actions.reveal', 'Reveal')}</button>
                        )}
                        {effectiveSourceFileActions.can_open_file && sourceFileContext.filePath && (
                          <button
                            className="cn-detail__file-action-btn"
                            onClick={() => {
                              void handleSourceFileAction('open_source_file', 'source_file_open_failed');
                            }}
                            title={t('actions.open_file', 'Open File')}
                          >{t('actions.open', 'Open')}</button>
                        )}
                        <button
                          className="cn-detail__file-action-btn cn-detail__file-action-btn--dismiss"
                          onClick={() => {
                            void handleDismissSourceFile();
                          }}
                          title={t('actions.not_this_file', 'Not this file')}
                        >{t('actions.not_this_file', 'Not this file')}</button>
                      </div>
                    </>
                  )}
                  <div className="cn-detail__source-row">
                    <span className="cn-detail__source-label">{t('labels.time', 'TIME:')}</span>
                    <span className="cn-detail__source-value">{timeStr}</span>
                  </div>

                  {clip.og_image && (
                    <div className="cn-detail__og-preview">
                      <img
                        src={clip.og_image}
                        alt=""
                        className="cn-detail__og-image"
                        onError={(e) => { (e.target as HTMLImageElement).style.display = 'none'; }}
                      />
                    </div>
                  )}
                </div>
              )}
            </div>

            {/* AI META popup button */}
            {hasAiMeta && (
              <div ref={aiMetaRef} className="cn-detail__popup-anchor">
                <button
                  className={`cn-detail__info-btn${showAiMeta ? ' cn-detail__info-btn--active' : ''}`}
                  onClick={() => { setShowAiMeta(!showAiMeta); setShowSource(false); setShowAiPanel(false); }}
                  title={t('tooltips.ai_meta')}
                >
                  <IconBrain size={13} />
                  <span>{t('labels.ai', 'AI')}</span>
                </button>
                {showAiMeta && (
                  <div className="cn-detail__popup">
                    <div className="cn-detail__popup-header">
                      <span>{t('labels.ai_meta', 'AI META')}</span>
                      <button className="cn-detail__popup-close" onClick={() => setShowAiMeta(false)}><IconClose size={12} /></button>
                    </div>
                    {clip.ai_category && (
                      <div className="cn-detail__source-row">
                        <span className="cn-detail__source-label">{t('labels.category', 'CATEGORY:')}</span>
                        <span className="cn-detail__source-value">{clip.ai_category}</span>
                      </div>
                    )}
                    {clip.ai_summary && (
                      <div className="cn-detail__source-row">
                        <span className="cn-detail__source-label">{t('labels.summary', 'SUMMARY:')}</span>
                        <span className="cn-detail__source-value">{clip.ai_summary}</span>
                      </div>
                    )}
                    {clip.tags.length > 0 && (
                      <div className="cn-detail__tags">
                        {clip.tags.map((tag) => (
                          <span key={tag} className="cn-detail__tag">{tag}</span>
                        ))}
                      </div>
                    )}
                  </div>
                )}
              </div>
            )}
          </div>
        </div>

        {/* Action buttons (was ACTIONS section) */}
        <div className="cn-detail__header-right">
          <div className="cn-detail__action-group">
            {isDirty && (
              <button className="cn-detail__save-btn" onClick={saveContent} title={t('tooltips.save_ctrl_s')}>
                <IconSave size={14} />
              </button>
            )}
            {(clip.content_type === 'text' || clip.content_type === 'code') && (
              <button
                className="cn-detail__hdr-btn"
                onClick={() => setSaveDialogOpen(true)}
                title={t('tooltips.save_to_file', 'Save to file')}
              >
                <IconDownload size={14} />
              </button>
            )}
            <button className="cn-detail__hdr-btn" onClick={handleCopy} title={t('actions.copy')}>
              <IconCopy size={14} />
            </button>
            {clip.content_type === 'image' && canUseWindowsOcr && (
              <button
                className="cn-detail__hdr-btn"
                onClick={() => { void handleRunAiOcr('windows'); }}
                title={t('tooltips.ocr')}
                disabled={aiActionBusy !== null}
              >
                <IconEye size={14} />
              </button>
            )}
          </div>

          <div className="cn-detail__action-group">
            <div ref={aiPanelRef} className="cn-detail__popup-anchor">
              {aiReadiness.mode !== 'no_ai' && (
                <>
                  <button
                    className={`cn-detail__hdr-btn${showAiPanel ? ' cn-detail__hdr-btn--active' : ''}`}
                    onClick={handleToggleAiPanel}
                    title={t('tooltips.ai')}
                  >
                    <IconBot size={14} />
                  </button>
                  {showAiPanel && (
                    <div className="cn-detail__popup cn-detail__popup--ai">
                      <div className="cn-detail__popup-header">
                        <span>{t('labels.ai', 'AI')}</span>
                        <button className="cn-detail__popup-close" onClick={() => setShowAiPanel(false)}>
                          <IconClose size={12} />
                        </button>
                      </div>
                      <div className="cn-detail__ai-status">
                        <span className="cn-detail__ai-provider">
                          {getFeatureStatus(aiReadiness, 'clip_processing').badge} {t(localAiModeLabelKey(aiReadiness.mode))}
                        </span>
                        {(() => {
                          const fs = getFeatureStatus(aiReadiness, 'clip_processing');
                          const actionable = !fs.available && fs.actionRoute;
                          return (
                            <span
                              className={`cn-detail__ai-badge${aiReadiness.canUseAnyAi ? '' : ' cn-detail__ai-badge--danger'}${actionable ? ' cn-detail__ai-badge--actionable' : ''}`}
                              title={fs.actionKey ? t(fs.actionKey) : undefined}
                              onClick={actionable ? navigateToAiSetup : undefined}
                              style={actionable ? { cursor: 'pointer' } : undefined}
                            >
                              {t(aiReadiness.canUseAnyAi ? 'settings.ai.status_ready' : 'settings.ai.status_needs_setup')}
                            </span>
                          );
                        })()}
                      </div>
                      <div className="cn-detail__ai-summary">
                        {t(
                          aiReadiness.canUseAnyAi
                            ? 'detail.ai_ready'
                            : 'detail.ai_needs_setup',
                          aiReadiness.canUseAnyAi
                            ? 'AI actions are ready for this clip.'
                            : 'Configure AI in Settings to enable processing, smart search, and AI transforms.',
                        )}
                      </div>
                      <div className="cn-detail__ai-actions">
                        <button
                          className="cn-detail__ai-action"
                          onClick={() => void handleRunAiProcess()}
                          disabled={!canUseAiTask(aiReadiness, 'clip_processing', { sensitive: clip.privacy_flag }) || aiActionBusy !== null}
                        >
                          <span>{t('actions.ai_process', 'AI ANALYZE')}</span>
                          {aiActionBusy === 'process' && <span>{t('status.loading', 'LOADING...')}</span>}
                        </button>
                        {clip.content_type === 'image' && canUseWindowsOcr && (
                          <button
                            className="cn-detail__ai-action"
                            onClick={() => void handleRunAiOcr('windows')}
                            disabled={!canUseWindowsOcr || aiActionBusy !== null}
                          >
                            <span>{t('tooltips.ocr', 'OCR')}</span>
                            {aiActionBusy === 'ocr' && <span>{t('status.loading', 'LOADING...')}</span>}
                          </button>
                        )}
                      </div>
                      {aiTransforms.length > 0 && (
                        <div className="cn-detail__ai-transform-list">
                          <div className="cn-detail__ai-section-label">{t('detail.ai_transforms', 'AI TRANSFORMS')}</div>
                          {aiTransforms.filter((tr) => !tr.id.startsWith('translate_')).map((transform) => (
                            <button
                              key={transform.id}
                              className="cn-detail__ai-transform"
                              onClick={() => void handleRunAiTransform(transform.id)}
                              disabled={!canUseAiTask(aiReadiness, 'ai_transforms', { sensitive: clip.privacy_flag }) || aiActionBusy !== null}
                            >
                              <div className="cn-detail__ai-transform-head">
                                <span>{transform.name}</span>
                                <IconZap size={10} />
                              </div>
                            </button>
                          ))}
                        </div>
                      )}
                      {clip.content_type !== 'image' && (
                        <div className="cn-detail__ai-transform-list">
                          <div className="cn-detail__ai-section-label">{t('compose.ai_actions.translate', 'TRANSLATE')}</div>
                          <div className="cn-detail__ai-translate-grid">
                            {TRANSLATE_LANGUAGES.map((lang) => (
                              <button
                                key={lang.code}
                                className="cn-detail__ai-translate-btn"
                                onClick={() => void handleRunAiTransform(`translate:${lang.code}`)}
                                disabled={!canUseAiTask(aiReadiness, 'ai_transforms', { sensitive: clip.privacy_flag }) || aiActionBusy !== null}
                              >
                                <span className="cn-detail__ai-translate-flag">{lang.flag}</span>
                                <span>{t(lang.labelKey, lang.defaultLabel)}</span>
                                {aiActionBusy === `translate:${lang.code}` && <IconZap size={8} />}
                              </button>
                            ))}
                          </div>
                        </div>
                      )}
                      {/* §13.3 Per-clip AI History */}
                      <ClipAiHistory clipId={clip.id} visible={showAiPanel} />
                    </div>
                  )}
                </>
              )}
            </div>

            <div ref={relatedRef} className="cn-detail__popup-anchor">
              <button
                className={`cn-detail__hdr-btn${showRelated ? ' cn-detail__hdr-btn--active' : ''}`}
                onClick={handleToggleRelated}
                title={t('tooltips.related')}
              >
                <IconLink size={14} />
              </button>
              {showRelated && (
                <div className="cn-detail__popup cn-detail__popup--related">
                  <div className="cn-detail__popup-header">
                    <span>{t('labels.related', 'RELATED')}</span>
                    <button className="cn-detail__popup-close" onClick={() => setShowRelated(false)}><IconClose size={12} /></button>
                  </div>
                  {relatedLoading ? (
                    <div className="cn-detail__related-loading">{t('status.loading', 'LOADING...')}</div>
                  ) : relatedClips.length === 0 ? (
                    <div className="cn-detail__related-empty">{t('labels.no_related', 'NO RELATED CLIPS')}</div>
                  ) : (
                    <div className="cn-detail__related-list">
                      {relatedClips.map((rc) => (
                        <button
                          key={rc.id}
                          className="cn-detail__related-item"
                          onClick={() => handleSelectRelated(rc)}
                        >
                          <span className="cn-detail__related-badge">
                            {getContentTypeLabel(rc.content_type)}
                          </span>
                          <span className="cn-detail__related-content">{rc.content.slice(0, 80)}{rc.content.length > 80 ? '…' : ''}</span>
                        </button>
                      ))}
                    </div>
                  )}
                </div>
              )}
            </div>
          </div>

          <span className="cn-detail__action-divider" />

          <div className="cn-detail__action-group cn-detail__action-group--state">
            <button
              className={`cn-detail__hdr-btn${clip.pinned ? ' cn-detail__hdr-btn--active' : ''}`}
              onClick={() => togglePin(clip.id)}
              title={t('tooltips.pin')}
            >
              <IconPin size={14} />
            </button>
            <button
              className={`cn-detail__hdr-btn${clip.favorited ? ' cn-detail__hdr-btn--active' : ''}`}
              onClick={() => toggleFavorite(clip.id)}
              title={t('tooltips.favorite')}
            >
              <IconStar size={14} />
            </button>
            <button
              className="cn-detail__hdr-btn cn-detail__hdr-btn--danger"
              onClick={() => {
                const clipId = clip.id;
                void (async () => {
                  try {
                    const confirmed = await showConfirm({
                      title: t('actions.delete', 'DELETE'),
                      message: t('dialogs.confirm_delete_clip', {
                        defaultValue: 'Delete this clip?',
                      }),
                      confirmLabel: t('actions.delete', 'DELETE'),
                      dangerous: true,
                    });
                    if (confirmed) {
                      await deleteClip(clipId);
                    }
                  } catch (err) {
                    console.error('[ClipDetail] Delete error:', err);
                  }
                })();
              }}
              title={t('tooltips.delete')}
            >
              <IconDelete size={14} />
            </button>
          </div>
        </div>
      </div>

      {/* ── EDITOR (takes all remaining space) ── */}
      <div className="cn-detail__editor-area" style={editorVars}>
        {/* Visual presets bar (only for text clips) */}
        {clip.content_type !== 'image' && clip.content_type !== 'code' && (
          <div className="cn-detail__presets-bar">
            {/* Paper background */}
            <div className="cn-detail__preset-group">
              {(['plain', 'lined', 'grid', 'dark'] as PaperBg[]).map((bg) => (
                <button
                  key={bg}
                  className={`cn-detail__preset-btn${paperBg === bg ? ' cn-detail__preset-btn--active' : ''}`}
                  onClick={() => setPaperBg(bg)}
                  title={bg}
                >
                  {bg === 'plain' ? '▫' : bg === 'lined' ? '☰' : bg === 'grid' ? '▦' : '◼'}
                </button>
              ))}
              <span className="cn-detail__preset-divider" />
              {/* Font size */}
              {(['S', 'M', 'L', 'XL'] as FontSize[]).map((size) => (
                <button
                  key={size}
                  className={`cn-detail__preset-btn${fontSize === size ? ' cn-detail__preset-btn--active' : ''}`}
                  onClick={() => setFontSize(size)}
                >
                  {size}
                </button>
              ))}
              <span className="cn-detail__preset-divider" />
              {/* Font family */}
              {(['sans', 'serif', 'mono'] as FontFamily[]).map((ff) => (
                <button
                  key={ff}
                  className={`cn-detail__preset-btn${fontFamily === ff ? ' cn-detail__preset-btn--active' : ''}`}
                  onClick={() => setFontFamily(ff)}
                >
                  {ff === 'sans' ? 'Aa' : ff === 'serif' ? 'Tt' : '</>'}
                </button>
              ))}
            </div>

            {/* Non-AI transforms only — AI transforms are in the AI popup */}
            {transforms.filter((tr) => !tr.requires_ai).length > 0 && (
              <div className="cn-detail__preset-group cn-detail__preset-group--transforms">
                <span className="cn-detail__preset-divider" />
                {transforms.filter((tr) => !tr.requires_ai).map((tr) => {
                  const localName = t(`transforms.${tr.id}`, tr.name);
                  return (
                    <button
                      key={tr.id}
                      className="cn-detail__preset-btn cn-detail__preset-btn--transform"
                      onClick={() => {
                        void handleTransform(tr.id).catch(() => undefined);
                      }}
                      title={localName}
                      disabled={aiActionBusy !== null}
                    >
                      <span>{localName}</span>
                    </button>
                  );
                })}
              </div>
            )}
          </div>
        )}

        <div className={`cn-detail__editor-wrap cn-detail__paper--${paperBg}`}>
          {clip.content_type === 'files' ? (
            filePreview ? (
              <div className="cn-file-preview">
                <div className="cn-file-preview__header">
                  <span className="cn-file-preview__name">{filePreview.fileName || 'File'}</span>
                  {filePreview.path && (
                    <span className="cn-file-preview__path" title={filePreview.path}>{filePreview.path}</span>
                  )}
                  <button
                    className="cn-file-preview__close"
                    onClick={() => setFilePreview(null)}
                    title={t('actions.close', 'Close')}
                  >
                    ✕
                  </button>
                </div>
                <div className="cn-file-preview__body">
                  {filePreview.mode === 'text' && filePreview.content != null ? (
                    <CodeEditor
                      value={filePreview.content}
                      language={filePreview.language || 'plaintext'}
                      onChange={() => { }}
                      onSave={() => { }}
                      allowSearchShortcut={false}
                    />
                  ) : filePreview.mode === 'image' && filePreview.data ? (
                    <img
                      src={filePreview.data}
                      alt={filePreview.fileName || 'Preview'}
                      className="cn-file-preview__image"
                    />
                  ) : filePreview.mode === 'too_large' ? (
                    <div className="cn-file-preview__notice">⚠ File too large to preview ({'>'}5 MB)</div>
                  ) : (
                    <div className="cn-file-preview__notice">📎 This file type cannot be previewed inline</div>
                  )}
                </div>
              </div>
            ) : (
              <FileDetailView
                content={clip.content}
                moveStatus={clip.move_status}
                onFileOpen={async (filePath) => {
                  try {
                    const result = await invoke<{
                      mode: string;
                      content?: string;
                      language?: string;
                      data?: string;
                      path?: string;
                      extension?: string;
                      size?: number;
                    }>('read_file_content', { filePath });
                    const fileName = filePath.split(/[\\/]/).pop() || 'file';
                    setFilePreview({
                      mode: result.mode as 'text' | 'image' | 'pdf' | 'unsupported' | 'too_large',
                      content: result.content,
                      language: result.language,
                      data: result.data,
                      path: filePath,
                      fileName,
                    });
                  } catch (e) {
                    console.error('[ClipDetail] read_file_content:', e);
                  }
                }}
              />
            )
          ) : clip.content_type === 'image' ? (
            <div className="cn-detail__image-wrapper">
              {hasEdited && (
                <div className="cn-detail__image-version-toggle">
                  <button
                    className={`cn-detail__image-version-btn${imageVersion === 'original' ? ' cn-detail__image-version-btn--active' : ''}`}
                    onClick={() => setImageVersion('original')}
                  >
                    {t('clip_detail.image_original', 'ORIGINAL')}
                  </button>
                  <button
                    className={`cn-detail__image-version-btn${imageVersion === 'edited' ? ' cn-detail__image-version-btn--active' : ''}`}
                    onClick={() => setImageVersion('edited')}
                  >
                    {t('clip_detail.image_edited', 'EDITED')}
                  </button>
                  <button
                    className="cn-detail__image-version-btn cn-detail__image-version-btn--discard"
                    onClick={async () => {
                      const confirmed = await showConfirm({
                        title: t('clip_detail.discard_edit', 'DISCARD EDIT'),
                        message: t('clip_detail.discard_confirm', 'Delete edited version?'),
                        confirmLabel: t('clip_detail.discard_edit', 'DISCARD'),
                        dangerous: true,
                      });
                      if (!confirmed) return;
                      try {
                        await invoke('discard_edited_image', { id: clip.id });
                        setHasEdited(false);
                        setImageVersion('original');
                      } catch (e) {
                        console.error('[ClipDetail] discard_edited_image:', e);
                      }
                    }}
                    title={t('clip_detail.discard_edit', 'DISCARD EDIT')}
                  >
                    <IconClose size={10} /> {t('clip_detail.discard_edit', 'DISCARD')}
                  </button>
                </div>
              )}
              {ocrStatusLabel && (
                <div className="cn-detail__ocr-status-row">
                  <span className={`cn-detail__ocr-state cn-detail__ocr-state--${effectiveOcrStatus}`}>
                    {t('tooltips.ocr', 'OCR')} · {ocrStatusLabel}
                  </span>
                  {storedOcrText && (
                    <span className="cn-detail__ocr-status-meta">
                      {storedOcrText.length} {t('quickpaste.preview.chars', 'chars')}
                    </span>
                  )}
                  {!storedOcrText && clip.ocr_error && effectiveOcrStatus === 'error' && (
                    <span className="cn-detail__ocr-status-message" title={clip.ocr_error}>
                      {clip.ocr_error}
                    </span>
                  )}
                  {storedOcrText && (
                    <button
                      type="button"
                      className="cn-detail__ocr-status-btn"
                      onClick={openStoredOcrPanel}
                    >
                      {t('detail.ocr_show_text', 'SHOW TEXT')}
                    </button>
                  )}
                </div>
              )}
              {imageSrc ? (
                <ImageEditor
                  imageSrc={imageSrc}
                  clipId={clip.id}
                  onOcr={handleRunAiOcr}
                  hasAiOcr={hasAiClipOcr}
                  onSaved={() => {
                    setHasEdited(true);
                    setImageVersion('edited');
                  }}
                />
              ) : (
                <div className="cn-detail__loading">{t('status.loading', 'LOADING...')}</div>
              )}
              {ocrText && (
                <div className="cn-detail__ocr-panel">
                  <div className="cn-detail__ocr-header">
                    <div className="cn-detail__ocr-headline">
                      <span className="cn-detail__ocr-label">OCR</span>
                      <span className="cn-detail__ocr-meta">
                        {ocrDraft.trim().length} {t('quickpaste.preview.chars', 'chars')}
                      </span>
                    </div>
                    <div className="cn-detail__ocr-actions">
                      <button
                        className="cn-detail__ocr-btn"
                        onClick={() => {
                          void createOcrClip(true);
                        }}
                        title={t('actions.insert', 'Insert')}
                      >
                        {t('actions.insert', 'INSERT')}
                      </button>
                      <button
                        className="cn-detail__ocr-btn"
                        onClick={() => {
                          void copyOcrDraft();
                        }}
                        title={t('actions.copy', 'Copy')}
                      >
                        {t('actions.copy', 'COPY')}
                      </button>
                      <button
                        className="cn-detail__ocr-btn cn-detail__ocr-btn--primary"
                        onClick={() => {
                          void createOcrClip(false);
                        }}
                        title={t('detail.save_as_clip', 'Save as clip')}
                      >
                        {t('detail.save_as_clip', 'SAVE AS CLIP')}
                      </button>
                      <button
                        className="cn-detail__ocr-btn cn-detail__ocr-btn--close"
                        onClick={() => {
                          setOcrText(null);
                          setOcrDraft('');
                        }}
                        title={t('actions.close', 'Close')}
                      >x</button>
                    </div>
                  </div>
                  <div className="cn-detail__ocr-body">
                    <textarea
                      className="cn-detail__ocr-editor"
                      value={ocrDraft}
                      onChange={(event) => setOcrDraft(event.target.value)}
                      spellCheck={false}
                    />
                  </div>
                </div>
              )}
            </div>
          ) : clip.content_type === 'code' ? (
            <CodeEditor
              value={editContent}
              language={effectiveCodeLanguage}
              onChange={handleEditorChange}
              onSave={saveContent}
              allowSearchShortcut={false}
            />
          ) : (
            <TextEditor
              value={editContent}
              onChange={handleEditorChange}
              onSave={saveContent}
            />
          )}
        </div>
      </div>

      {saveDialogOpen && saveClipPlan && (
        <SaveClipDialog
          clipType={clip.content_type}
          plan={saveClipPlan}
          isSaving={saveFileBusy}
          onClose={() => {
            if (!saveFileBusy) {
              setSaveDialogOpen(false);
            }
          }}
          onSave={(payload) => {
            void handleSaveToFile(payload);
          }}
        />
      )}

      {aiNotice && (
        <div
          className={`cn-detail__ai-toast cn-detail__ai-toast--${aiNotice.kind}`}
          role="status"
          aria-live="polite"
        >
          <span className="cn-detail__ai-toast-title">{aiNotice.title}</span>
          <span className="cn-detail__ai-toast-message">{aiNotice.message}</span>
        </div>
      )}
    </div>
  );
}
