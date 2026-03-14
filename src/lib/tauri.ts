import { invoke } from '@tauri-apps/api/core';
import { openUrl as openerOpenUrl } from '@tauri-apps/plugin-opener';
import type { Clip, ClipStats, ValidationResult } from './types';

// === Open external URLs (required in Tauri — target="_blank" doesn't work) ===

export async function openUrl(url: string): Promise<void> {
    try {
        await openerOpenUrl(url);
    } catch (e) {
        // Fallback: try window.open
        window.open(url, '_blank');
    }
}

// === Clip queries ===

export async function getClips(opts?: {
    limit?: number;
    offset?: number;
    content_type?: string;
}): Promise<Clip[]> {
    return invoke('get_clips', {
        limit: opts?.limit ?? 50,
        offset: opts?.offset ?? 0,
        contentType: opts?.content_type ?? null,
    });
}

export async function searchClips(query: string, limit?: number): Promise<Clip[]> {
    return invoke('search_clips', { query, limit: limit ?? 20 });
}

// === Clip mutations ===

export async function deleteClip(id: string): Promise<void> {
    return invoke('delete_clip', { id });
}

export async function togglePin(id: string): Promise<Clip> {
    return invoke('toggle_pin', { id });
}

export async function toggleFavorite(id: string): Promise<Clip> {
    return invoke('toggle_favorite', { id });
}

export async function togglePrivacy(id: string): Promise<Clip> {
    return invoke('toggle_privacy', { id });
}

export async function updateTags(id: string, tags: string[]): Promise<Clip> {
    return invoke('update_tags', { id, tags });
}

export async function updateClipContent(id: string, content: string): Promise<Clip> {
    return invoke('update_clip_content', { id, content });
}

export async function clearHistory(beforeTimestamp?: number): Promise<void> {
    return invoke('clear_history', { beforeTimestamp: beforeTimestamp ?? null });
}

export async function getStats(): Promise<ClipStats> {
    return invoke('get_stats');
}

export async function cleanupOldClips(days: number): Promise<number> {
    return invoke('cleanup_old_clips', { days });
}

export async function validateAiKey(provider: string, apiKey: string, baseUrl?: string): Promise<ValidationResult> {
    return invoke('validate_ai_key', { provider, apiKey, baseUrl: baseUrl ?? null });
}

export async function findDuplicates(): Promise<Clip[]> {
    return invoke('find_duplicates');
}

export async function getInsights(): Promise<[string, number][]> {
    return invoke('get_insights');
}

// ──── Collections ────

export interface Collection {
    id: string;
    name: string;
    icon: string;
    clip_count: number;
}

export async function listCollections(): Promise<Collection[]> {
    return invoke('list_collections');
}

export async function createCollection(name: string, icon?: string): Promise<string> {
    return invoke('create_collection', { name, icon: icon || '' });
}

export async function deleteCollection(id: string): Promise<void> {
    return invoke('delete_collection', { id });
}

export async function addClipToCollection(collectionId: string, clipId: string): Promise<void> {
    return invoke('add_clip_to_collection', { collectionId, clipId });
}

export async function getCollectionClips(collectionId: string): Promise<Clip[]> {
    return invoke('get_collection_clips', { collectionId });
}

export async function removeClipFromCollection(collectionId: string, clipId: string): Promise<void> {
    return invoke('remove_clip_from_collection', { collectionId, clipId });
}

export async function renameCollection(id: string, name: string): Promise<void> {
    return invoke('rename_collection', { id, name });
}

export async function updateCollectionIcon(id: string, icon: string): Promise<void> {
    return invoke('update_collection_icon', { id, icon });
}

// ──── AI Config ────

export interface AiConfig {
    provider: string;
    api_key: string;
    auto_categorize: boolean;
    auto_summary: boolean;
    model: string | null;
    base_url: string | null;
}

export interface AiClipMeta {
    category: string | null;
    summary: string | null;
    suggested_tags: string[];
    intent: string | null;
}

export async function saveAiConfig(config: {
    provider: string;
    apiKey: string;
    model?: string;
    baseUrl?: string;
    autoCategorize: boolean;
    autoSummary: boolean;
}): Promise<void> {
    return invoke('save_ai_config', {
        provider: config.provider,
        apiKey: config.apiKey,
        model: config.model ?? null,
        baseUrl: config.baseUrl ?? null,
        autoCategorize: config.autoCategorize,
        autoSummary: config.autoSummary,
    });
}

export async function loadAiConfig(): Promise<AiConfig> {
    return invoke('load_ai_config');
}

export async function aiProcessClip(clipId: string): Promise<AiClipMeta> {
    return invoke('ai_process_clip', { clipId });
}

// ──── Calendar ────

export async function getDailyCounts(): Promise<[string, number][]> {
    return invoke('get_daily_counts');
}

export async function getClipsForDate(date: string): Promise<Clip[]> {
    return invoke('get_clips_for_date', { date });
}

// ──── Snippet Templates ────

export interface Snippet {
    id: string;
    title: string;
    content: string;
    category: string;
    is_favorite: boolean;
    usage_count: number;
    created_at: number;
    updated_at: number;
}

export async function listSnippets(): Promise<Snippet[]> {
    return invoke('list_snippets');
}

export async function createSnippet(title: string, content: string, category: string): Promise<string> {
    return invoke('create_snippet', { title, content, category });
}

export async function updateSnippet(id: string, title: string, content: string, category: string, isFavorite: boolean): Promise<void> {
    return invoke('update_snippet', { id, title, content, category, isFavorite });
}

export async function deleteSnippet(id: string): Promise<void> {
    return invoke('delete_snippet', { id });
}

export async function useSnippet(id: string, renderedContent: string): Promise<void> {
    return invoke('use_snippet', { id, renderedContent });
}

// ──── Export / Import (native file dialogs) ────

export async function exportClipsJson(): Promise<string> {
    return invoke('export_clips_json');
}

export async function exportClipsCsv(): Promise<string> {
    return invoke('export_clips_csv');
}

export async function importClipsJson(): Promise<number> {
    return invoke('import_clips_json');
}

// ──── OCR ────

export async function ocrImage(id: string): Promise<string> {
    return invoke('ocr_image', { id });
}

// ──── Image Display ────

export async function getImageThumbnail(id: string): Promise<string> {
    return invoke('get_image_thumbnail', { id });
}

export async function getImageOriginal(id: string): Promise<string> {
    return invoke('get_image_original', { id });
}

/**
 * Resolve image src for a clip: if content starts with "file://",
 * fetches base64 from backend. Otherwise returns content as-is.
 */
const imageCache = new Map<string, string>();

export async function resolveImageSrc(clip: { id: string; content: string }, thumb = true): Promise<string> {
    const key = `${clip.id}-${thumb ? 'thumb' : 'orig'}`;
    if (imageCache.has(key)) return imageCache.get(key)!;

    let src: string;
    if (clip.content.startsWith('file://')) {
        try {
            src = thumb
                ? await getImageThumbnail(clip.id)
                : await getImageOriginal(clip.id);
        } catch {
            src = ''; // Image not found
        }
    } else if (clip.content.startsWith('data:')) {
        src = clip.content;
    } else {
        src = `data:image/png;base64,${clip.content}`;
    }
    imageCache.set(key, src);
    return src;
}

// ──── PIN Lock ────

export async function setPin(pin: string): Promise<void> {
    return invoke('set_pin', { pin });
}

export async function verifyPin(pin: string): Promise<boolean> {
    return invoke('verify_pin', { pin });
}

export async function hasPin(): Promise<boolean> {
    return invoke('has_pin');
}

export async function removePin(): Promise<void> {
    return invoke('remove_pin');
}

// ──── AI Smart Search ────

export async function aiSmartSearch(query: string): Promise<Clip[]> {
    return invoke('ai_smart_search', { query });
}

export async function semanticSearch(query: string): Promise<Clip[]> {
    return invoke('semantic_search', { query });
}

/// Trigger background embedding of un-indexed clips. Returns count of newly embedded clips.
export async function embedClips(): Promise<number> {
    return invoke('embed_clips');
}

export async function findRelatedClips(clipId: string): Promise<Clip[]> {
    return invoke('find_related_clips', { clipId });
}

export async function expireSensitiveClips(maxAgeHours?: number): Promise<number> {
    return invoke('expire_sensitive_clips', { maxAgeHours: maxAgeHours ?? 24 });
}

export async function getClipsPredictive(activeApp?: string): Promise<Clip[]> {
    return invoke('get_clips_predictive', { activeApp: activeApp ?? null });
}

export async function generateSnippetFromClips(clipIds: string[]): Promise<string> {
    return invoke('generate_snippet_from_clips', { clipIds });
}

// ──── Quick Paste ────

export async function quickPaste(index: number): Promise<string> {
    return invoke('quick_paste', { index });
}

// ──── Clip Merging ────

export async function mergeClips(clipIds: string[], separator: string): Promise<string> {
    return invoke('merge_clips', { clipIds, separator });
}

// ──── Weekly Stats ────

export async function getWeeklyStats(): Promise<Record<string, any>> {
    return invoke('get_weekly_stats');
}

// ──── Cloud Sync ────

export async function saveSyncConfig(config: Record<string, any>): Promise<void> {
    return invoke('save_sync_config', { config });
}

export async function loadSyncConfig(): Promise<Record<string, any>> {
    return invoke('load_sync_config');
}

export interface LinkPreview {
    title: string | null;
    description: string | null;
    image: string | null;
    url: string;
}

export async function fetchLinkPreview(url: string): Promise<LinkPreview> {
    return invoke('fetch_link_preview', { url });
}

// ──── Clear on Lock Config ────

export interface ClearOnLockConfig {
    enabled: boolean;
    clear_clipboard: boolean;
    clear_history: boolean;
}

export async function getClearOnLockConfig(): Promise<ClearOnLockConfig> {
    return invoke('get_clear_on_lock_config');
}

export async function saveClearOnLockConfig(config: ClearOnLockConfig): Promise<void> {
    return invoke('save_clear_on_lock_config', { config });
}

// ──── Excluded Apps Config ────

export interface ExcludedAppsConfig {
    excluded_apps: string[];
    excluded_titles: string[];
    auto_clear_seconds: number;
}

export async function getExcludedAppsConfig(): Promise<ExcludedAppsConfig> {
    return invoke('get_excluded_apps_config');
}

export async function saveExcludedAppsConfig(config: ExcludedAppsConfig): Promise<void> {
    return invoke('save_excluded_apps_config', { config });
}

export async function addExcludedApp(appName: string): Promise<ExcludedAppsConfig> {
    return invoke('add_excluded_app', { appName });
}

export async function removeExcludedApp(appName: string): Promise<ExcludedAppsConfig> {
    return invoke('remove_excluded_app', { appName });
}

// ──── Hotkey Config ────

export interface HotkeyConfig {
    modifiers: string[];
    key: string;
}

export async function loadHotkeyConfig(): Promise<HotkeyConfig> {
    return invoke('load_hotkey_config');
}

export async function saveHotkeyConfig(config: HotkeyConfig): Promise<void> {
    return invoke('save_hotkey_config', { config });
}

export async function reRegisterHotkey(modifiers: string[], key: string): Promise<void> {
    return invoke('re_register_hotkey', { modifiers, key });
}

// ──── Workflow Automation ────

export async function runWorkflow(content: string, actions: string[]): Promise<string> {
    return invoke('run_workflow', { content, actions });
}

// ──── Clipnova Notes ────

export interface Note {
    id: string;
    title: string;
    content: string;
    folder: string;
    tags: string[];
    is_favorite: boolean;
    is_pinned: boolean;
    word_count: number;
    created_at: number;
    updated_at: number;
}

export interface NoteVersion {
    id: string;
    note_id: string;
    content: string;
    title: string;
    is_auto: boolean;
    created_at: number;
}

export async function createNote(title: string, folder?: string): Promise<Note> {
    return invoke('create_note', { title, folder: folder ?? null });
}

export async function getNote(id: string): Promise<Note> {
    return invoke('get_note', { id });
}

export async function listNotes(folder?: string): Promise<Note[]> {
    return invoke('list_notes', { folder: folder ?? null });
}

export async function updateNote(id: string, title: string, content: string, tags?: string[]): Promise<void> {
    return invoke('update_note', { id, title, content, tags: tags ?? null });
}

export async function deleteNote(id: string): Promise<void> {
    return invoke('delete_note', { id });
}

export async function toggleNoteFavorite(id: string): Promise<boolean> {
    return invoke('toggle_note_favorite', { id });
}

export async function toggleNotePinned(id: string): Promise<boolean> {
    return invoke('toggle_note_pinned', { id });
}

export async function saveNoteVersion(noteId: string, title: string, content: string, isAuto?: boolean, maxVersions?: number): Promise<void> {
    return invoke('save_note_version', { noteId, title, content, isAuto: isAuto ?? false, maxVersions: maxVersions ?? 50 });
}

export async function listNoteVersions(noteId: string): Promise<NoteVersion[]> {
    return invoke('list_note_versions', { noteId });
}

export async function getNoteVersion(versionId: string): Promise<NoteVersion> {
    return invoke('get_note_version', { versionId });
}

export async function restoreNoteVersion(noteId: string, versionId: string): Promise<Note> {
    return invoke('restore_note_version', { noteId, versionId });
}

// ──── Clipnova Compose ────

export interface ComposeDocument {
    id: string;
    title: string;
    template: string;
    created_at: number;
    updated_at: number;
}

export interface ComposeBlock {
    id: string;
    document_id: string;
    block_type: string;
    blockType?: string;
    content: string;
    meta: string;
    x: number;
    y: number;
    width: number;
    height: number;
    sort_order: number;
    sortOrder?: number;
    group_id: string | null;
    source_clip_id: string | null;
    sourceClipId?: string;
    pinned_clip_ids: string;
    created_at: number;
    updated_at: number;
}

export interface ComposeConnection {
    id: string;
    document_id: string;
    from_block_id: string;
    to_block_id: string;
    conn_type: string;
    label: string;
}

export async function createComposeDocument(title: string, template?: string): Promise<ComposeDocument> {
    return invoke('create_compose_document', { title, template: template ?? null });
}

export async function listComposeDocuments(): Promise<ComposeDocument[]> {
    return invoke('list_compose_documents');
}

export async function getComposeDocument(id: string): Promise<ComposeDocument> {
    return invoke('get_compose_document', { id });
}

export async function updateComposeDocument(id: string, title: string): Promise<void> {
    return invoke('update_compose_document', { id, title });
}

export async function deleteComposeDocument(id: string): Promise<void> {
    return invoke('delete_compose_document', { id });
}

export async function addComposeBlock(opts: {
    documentId: string;
    blockType: string;
    content?: string;
    meta?: string;
    x?: number;
    y?: number;
    width?: number;
    height?: number;
    sortOrder?: number;
    sourceClipId?: string;
}): Promise<ComposeBlock> {
    return invoke('add_compose_block', {
        documentId: opts.documentId,
        blockType: opts.blockType,
        content: opts.content ?? null,
        meta: opts.meta ?? null,
        x: opts.x ?? null,
        y: opts.y ?? null,
        width: opts.width ?? null,
        height: opts.height ?? null,
        sortOrder: opts.sortOrder ?? null,
        sourceClipId: opts.sourceClipId ?? null,
    });
}

export async function getComposeBlocks(documentId: string): Promise<ComposeBlock[]> {
    return invoke('get_compose_blocks', { documentId });
}

export async function updateComposeBlock(block: ComposeBlock): Promise<void> {
    return invoke('update_compose_block', { block });
}

export async function deleteComposeBlock(blockId: string): Promise<void> {
    return invoke('delete_compose_block', { blockId });
}

export async function addComposeConnection(opts: {
    documentId: string;
    fromBlockId: string;
    toBlockId: string;
    connType?: string;
    label?: string;
}): Promise<ComposeConnection> {
    return invoke('add_compose_connection', {
        documentId: opts.documentId,
        fromBlockId: opts.fromBlockId,
        toBlockId: opts.toBlockId,
        connType: opts.connType ?? null,
        label: opts.label ?? null,
    });
}

export async function getComposeConnections(documentId: string): Promise<ComposeConnection[]> {
    return invoke('get_compose_connections', { documentId });
}

export async function updateComposeConnection(connection: ComposeConnection): Promise<void> {
    return invoke('update_compose_connection', { connection });
}

export async function deleteComposeConnection(connectionId: string): Promise<void> {
    return invoke('delete_compose_connection', { connectionId });
}

export async function composeAiTransform(action: string, content: string): Promise<string> {
    return invoke('compose_ai_transform', { action, content });
}

export async function composeAiSuggestConnections(blocksJson: string): Promise<string> {
    return invoke('compose_ai_suggest_connections', { blocksJson });
}

export interface ComposeSnapshot {
    id: string;
    document_id: string;
    name: string;
    blocks_json: string;
    connections_json: string;
    created_at: number;
}

export async function createComposeSnapshot(documentId: string, name: string, blocksJson: string, connectionsJson: string): Promise<ComposeSnapshot> {
    return invoke('create_compose_snapshot', { documentId, name, blocksJson, connectionsJson });
}

export async function listComposeSnapshots(documentId: string): Promise<ComposeSnapshot[]> {
    return invoke('list_compose_snapshots', { documentId });
}

export async function deleteComposeSnapshot(snapshotId: string): Promise<void> {
    return invoke('delete_compose_snapshot', { snapshotId });
}

// ─── Clipboard Workflows ───

export interface ClipboardWorkflow {
    id: string;
    name: string;
    enabled: boolean;
    trigger_type: string;   // content_type, content_contains, source_app, source_url_contains, content_length_gt, content_length_lt, regex
    trigger_value: string;
    action_type: string;    // add_tag, set_favorite, set_pin, delete, auto_category
    action_value: string;
    priority: number;
    created_at: number;
    updated_at: number;
}

export async function createWorkflow(name: string, triggerType: string, triggerValue: string, actionType: string, actionValue: string, priority: number): Promise<ClipboardWorkflow> {
    return invoke('create_workflow', { name, triggerType, triggerValue, actionType, actionValue, priority });
}

export async function listWorkflows(): Promise<ClipboardWorkflow[]> {
    return invoke('list_workflows');
}

export async function updateWorkflow(workflow: ClipboardWorkflow): Promise<void> {
    return invoke('update_workflow', { workflow });
}

export async function deleteWorkflow(workflowId: string): Promise<void> {
    return invoke('delete_workflow', { workflowId });
}

export async function runWorkflowsOnClip(clipId: string): Promise<string[]> {
    return invoke('run_workflows_on_clip', { clipId });
}

// ─── Text Expanders ───

export interface TextExpander {
    id: string;
    trigger: string;
    expansion: string;
    description: string;
    enabled: boolean;
    use_count: number;
    created_at: number;
    updated_at: number;
}

export async function createExpander(trigger: string, expansion: string, description: string): Promise<TextExpander> {
    return invoke('create_expander', { trigger, expansion, description });
}

export async function listExpanders(): Promise<TextExpander[]> {
    return invoke('list_expanders');
}

export async function updateExpander(expander: TextExpander): Promise<void> {
    return invoke('update_expander', { expander });
}

export async function deleteExpander(expanderId: string): Promise<void> {
    return invoke('delete_expander', { expanderId });
}

export async function expandTrigger(trigger: string): Promise<string | null> {
    return invoke('expand_trigger', { trigger });
}
