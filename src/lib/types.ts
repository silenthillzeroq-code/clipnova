export interface Clip {
  id: string;
  content: string;
  content_type: 'text' | 'code' | 'link' | 'image' | 'file';
  content_hash: string;
  created_at: string;
  updated_at: string;
  pinned: boolean;
  favorited: boolean;
  privacy_flag: boolean;
  deleted: boolean;
  source_app: string | null;
  source_url: string | null;
  source_title: string | null;
  ai_category: string | null;
  ai_summary: string | null;
  code_language: string | null;
  file_name: string | null;
  file_size: string | null;
  favicon: string | null;
  og_image: string | null;
  og_description: string | null;
  page_language: string | null;
  via_extension: boolean;
  tags: string[];
  source_file_name: string | null;
  source_file_path: string | null;
  source_file_kind: string | null;  // 'local' | 'wsl' | 'network' | 'unsaved'
  source_file_meta: string | null;  // JSON: {confidence, method}
  image_width?: number;
  image_height?: number;
}

export interface Note {
  id: string;
  title: string;
  content: string;
  folder: string | null;
  tags: string[];
  is_favorite: boolean;
  is_pinned: boolean;
  word_count: number;
  created_at: string;
  updated_at: string;
}

export interface NoteVersion {
  id: string;
  note_id: string;
  title: string;
  content: string;
  is_auto: boolean;
  created_at: string;
}

export interface ComposeDocument {
  id: string;
  title: string;
  template: string | null;
  created_at: string;
  updated_at: string;
}

export interface ComposeBlock {
  id: string;
  document_id: string;
  block_type: string;
  content: string | null;
  meta: string | null;
  x: number;
  y: number;
  width: number;
  height: number;
  sort_order: number;
  group_id: string | null;
  source_clip_id: string | null;
  pinned_clip_ids: string | null;
  created_at: string;
  updated_at: string;
}

export interface ComposeConnection {
  id: string;
  document_id: string;
  from_block_id: string;
  to_block_id: string;
  conn_type: string;
  label: string | null;
}

export interface ComposeSnapshot {
  id: string;
  document_id: string;
  name: string;
  blocks_json: string;
  connections_json: string;
  created_at: string;
}

export interface ClipStats {
  total: number;
  today: number;
  text_count: number;
  image_count: number;
  link_count: number;
  code_count: number;
  file_count: number;
}

export interface WeeklyStats {
  total: number;
  by_day: [string, number][];
  by_type: [string, number][];
  top_sources: [string, number][];
}

export interface CollectionInfo {
  id: string;
  name: string;
  icon: string | null;
  clip_count: number;
  created_at: string;
}

export interface Snippet {
  id: string;
  title: string;
  content: string;
  category: string;
  is_favorite: boolean;
  use_count: number;
  created_at: string;
  updated_at: string;
}

export interface AiConfig {
  provider: string;
  api_key: string;
  model: string | null;
  base_url: string | null;
  auto_categorize: boolean;
  auto_summary: boolean;
}

export interface TransformInfo {
  id: string;
  name: string;
  description: string;
  icon?: string;
  requires_ai?: boolean;
}

export interface HotkeyConfig {
  modifiers: string[];
  key: string;
}

export interface SyncConfig {
  enabled: boolean;
  url: string;
  username: string;
  password: string;
}

export interface ClearOnLockConfig {
  enabled: boolean;
  clear_clipboard: boolean;
  clear_history: boolean;
}

export interface ExcludedAppsConfig {
  excluded_apps: string[];
  excluded_titles: string[];
  excluded_urls: string[];
  auto_clear_seconds: number;
}

export interface LinkPreview {
  url: string;
  title: string | null;
  description: string | null;
  image: string | null;
}

export interface ClipboardWorkflow {
  id: string;
  name: string;
  trigger_type: string;
  trigger_value: string;
  action_type: string;
  action_value: string;
  priority: number;
  enabled: boolean;
}

export interface TextExpander {
  id: string;
  trigger: string;
  expansion: string;
  description: string;
}

export type SectionId = 'compose' | 'notes' | 'tools' | 'settings' | 'stats' | 'search' | 'collections';

export type ViewMode = 'matrix' | 'list' | 'calendar';

export type SelectionWorkflowMode = 'plain' | 'summary' | 'structure' | 'report';
