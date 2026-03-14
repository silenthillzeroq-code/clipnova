export interface QuickClip {
    id: string;
    content: string;
    content_type: string;
    source_app: string | null;
    source_url: string | null;
    source_title: string | null;
    ai_category: string | null;
    created_at: number;
    pinned: boolean;
    favorited: boolean;
}

export interface TransformInfo {
    id: string;
    name: string;
    icon: string;
    requires_ai: boolean;
}

export interface ToolDef {
    id: string;
    i18nKey: string;
    needsInput: boolean;
    inputPlaceholder?: string;
}

export type Tab = 'recent' | 'pinned';
export type View = 'clips' | 'transforms' | 'edit' | 'tool-input' | 'tool-result' | 'notes' | 'diff' | 'tools-grid';
