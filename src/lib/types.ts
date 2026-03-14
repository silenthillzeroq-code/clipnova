/** Real Clip interface matching Rust Clip struct */
export interface Clip {
    id: string;
    content: string;
    content_type: 'text' | 'image' | 'link' | 'code' | 'file';
    content_hash: string;
    created_at: number;
    updated_at: number;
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
    tags: string[];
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

export interface ModelInfo {
    id: string;
    name: string;
    description: string | null;
}

export interface ValidationResult {
    valid: boolean;
    message: string;
    models: ModelInfo[];
}
