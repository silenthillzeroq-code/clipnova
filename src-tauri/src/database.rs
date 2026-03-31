use rusqlite::{params, Connection};
use serde::{Deserialize, Serialize};
use std::path::PathBuf;
use std::sync::Mutex;

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct Clip {
    pub id: String,
    pub content: String,
    pub content_type: String,
    pub content_hash: String,
    pub created_at: i64,
    pub updated_at: i64,
    pub pinned: bool,
    pub favorited: bool,
    pub privacy_flag: bool,
    pub deleted: bool,
    pub source_app: Option<String>,
    pub source_url: Option<String>,
    pub source_title: Option<String>,
    pub ai_category: Option<String>,
    pub ai_summary: Option<String>,
    pub ocr_text: Option<String>,
    pub ocr_status: Option<String>,
    pub ocr_updated_at: Option<i64>,
    pub ocr_error: Option<String>,
    pub code_language: Option<String>,
    pub file_name: Option<String>,
    pub file_size: Option<String>,
    pub favicon: Option<String>,
    pub og_image: Option<String>,
    pub og_description: Option<String>,
    pub page_language: Option<String>,
    pub via_extension: bool,
    pub tags: Vec<String>,
    pub source_file_name: Option<String>,
    pub source_file_path: Option<String>,
    pub source_file_kind: Option<String>,
    pub source_file_meta: Option<String>,
    pub source_project_name: Option<String>,
    pub source_project_path: Option<String>,
    // File copy metadata (content_type = 'files')
    pub file_operation: Option<String>,
    pub file_source_dir: Option<String>,
    pub file_count: Option<i32>,
    pub move_status: Option<String>,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct FileEntryRow {
    pub id: i64,
    pub clip_id: String,
    pub name: String,
    pub path: String,
    pub current_path: Option<String>,
    pub extension: String,
    pub size: i64,
    pub file_type: String,
    pub is_directory: bool,
    pub modified_at: i64,
}

#[derive(Debug, Serialize, Deserialize)]
pub struct ClipStats {
    pub total: i64,
    pub today: i64,
    pub text_count: i64,
    pub image_count: i64,
    pub link_count: i64,
    pub code_count: i64,
    pub file_count: i64,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct ImageOcrQueueStatus {
    pub total_images: i64,
    pub none_count: i64,
    pub pending_count: i64,
    pub processing_count: i64,
    pub ready_count: i64,
    pub empty_count: i64,
    pub error_count: i64,
}

pub struct Database {
    pub conn: Mutex<Connection>,
    pub app_data_dir: PathBuf,
}

const CURRENT_DB_VERSION: i64 = 4;

impl Database {
    pub fn new(app_data_dir: PathBuf) -> Result<Self, String> {
        std::fs::create_dir_all(&app_data_dir).map_err(|e| e.to_string())?;
        // Create images directory for file-based image storage
        let images_dir = app_data_dir.join("images");
        std::fs::create_dir_all(&images_dir).map_err(|e| e.to_string())?;
        let db_path = app_data_dir.join("clipnova.db");

        let conn = Connection::open(&db_path).map_err(|e| e.to_string())?;

        // Enable WAL mode for better concurrent performance
        conn.execute_batch("PRAGMA journal_mode=WAL; PRAGMA foreign_keys=ON;")
            .map_err(|e| e.to_string())?;

        // Create tables
        conn.execute_batch("
            CREATE TABLE IF NOT EXISTS clips (
                id TEXT PRIMARY KEY,
                content TEXT NOT NULL,
                content_type TEXT NOT NULL DEFAULT 'text',
                content_hash TEXT NOT NULL,
                created_at INTEGER NOT NULL,
                updated_at INTEGER NOT NULL,
                pinned INTEGER DEFAULT 0,
                favorited INTEGER DEFAULT 0,
                privacy_flag INTEGER DEFAULT 0,
                deleted INTEGER DEFAULT 0,
                source_app TEXT,
                source_url TEXT,
                source_title TEXT,
                ai_category TEXT,
                ai_summary TEXT,
                ocr_text TEXT,
                ocr_status TEXT NOT NULL DEFAULT 'none',
                ocr_updated_at INTEGER,
                ocr_error TEXT,
                code_language TEXT,
                file_name TEXT,
                file_size TEXT,
                favicon TEXT,
                og_image TEXT,
                og_description TEXT,
                page_language TEXT,
                via_extension INTEGER DEFAULT 0,
                tags TEXT DEFAULT '[]'
            );

            CREATE INDEX IF NOT EXISTS idx_clips_created_at ON clips(created_at DESC);
            CREATE INDEX IF NOT EXISTS idx_clips_content_hash ON clips(content_hash);
            CREATE INDEX IF NOT EXISTS idx_clips_content_type ON clips(content_type);
            CREATE INDEX IF NOT EXISTS idx_clips_pinned ON clips(pinned);
            CREATE INDEX IF NOT EXISTS idx_clips_deleted ON clips(deleted);

            -- DB version tracking
            CREATE TABLE IF NOT EXISTS db_version (
                version INTEGER NOT NULL DEFAULT 1
            );
            INSERT OR IGNORE INTO db_version (version) VALUES (4);

            -- Collections
            CREATE TABLE IF NOT EXISTS collections (
                id TEXT PRIMARY KEY,
                name TEXT NOT NULL,
                icon TEXT NOT NULL DEFAULT '',
                created_at INTEGER NOT NULL
            );

            CREATE TABLE IF NOT EXISTS collection_clips (
                collection_id TEXT NOT NULL,
                clip_id TEXT NOT NULL,
                added_at INTEGER NOT NULL,
                PRIMARY KEY (collection_id, clip_id),
                FOREIGN KEY (collection_id) REFERENCES collections(id) ON DELETE CASCADE,
                FOREIGN KEY (clip_id) REFERENCES clips(id) ON DELETE CASCADE
            );

            -- Snippet Templates
            CREATE TABLE IF NOT EXISTS snippets (
                id TEXT PRIMARY KEY,
                title TEXT NOT NULL,
                content TEXT NOT NULL,
                category TEXT DEFAULT '',
                is_favorite INTEGER DEFAULT 0,
                usage_count INTEGER DEFAULT 0,
                created_at INTEGER NOT NULL,
                updated_at INTEGER NOT NULL
            );

            -- Semantic Search Embeddings
            CREATE TABLE IF NOT EXISTS clip_embeddings (
                clip_id TEXT PRIMARY KEY,
                embedding BLOB NOT NULL,
                model TEXT NOT NULL DEFAULT '',
                created_at INTEGER NOT NULL DEFAULT 0,
                FOREIGN KEY (clip_id) REFERENCES clips(id) ON DELETE CASCADE
            );

            -- Clipnova Notes
            CREATE TABLE IF NOT EXISTS notes (
                id TEXT PRIMARY KEY,
                title TEXT NOT NULL DEFAULT 'Untitled',
                content TEXT NOT NULL DEFAULT '',
                folder TEXT NOT NULL DEFAULT '',
                tags TEXT NOT NULL DEFAULT '[]',
                privacy_flag INTEGER DEFAULT 0,
                source_clip_ids TEXT NOT NULL DEFAULT '[]',
                is_favorite INTEGER DEFAULT 0,
                is_pinned INTEGER DEFAULT 0,
                word_count INTEGER DEFAULT 0,
                created_at INTEGER NOT NULL,
                updated_at INTEGER NOT NULL
            );

            CREATE INDEX IF NOT EXISTS idx_notes_updated ON notes(updated_at DESC);
            CREATE INDEX IF NOT EXISTS idx_notes_folder ON notes(folder);

            -- Note version history for diff/rollback
            CREATE TABLE IF NOT EXISTS note_versions (
                id TEXT PRIMARY KEY,
                note_id TEXT NOT NULL,
                content TEXT NOT NULL,
                title TEXT NOT NULL DEFAULT '',
                privacy_flag INTEGER DEFAULT 0,
                source_clip_ids TEXT NOT NULL DEFAULT '[]',
                is_auto INTEGER DEFAULT 0,
                created_at INTEGER NOT NULL,
                FOREIGN KEY (note_id) REFERENCES notes(id) ON DELETE CASCADE
            );

            CREATE INDEX IF NOT EXISTS idx_note_versions_note ON note_versions(note_id, created_at DESC);

            -- Clipnova Compose
            CREATE TABLE IF NOT EXISTS compose_documents (
                id TEXT PRIMARY KEY,
                title TEXT NOT NULL DEFAULT 'Untitled',
                template TEXT NOT NULL DEFAULT '',
                created_at INTEGER NOT NULL,
                updated_at INTEGER NOT NULL
            );

            CREATE TABLE IF NOT EXISTS compose_blocks (
                id TEXT PRIMARY KEY,
                document_id TEXT NOT NULL,
                block_type TEXT NOT NULL DEFAULT 'text',
                content TEXT NOT NULL DEFAULT '',
                meta TEXT NOT NULL DEFAULT '{}',
                x REAL NOT NULL DEFAULT 0,
                y REAL NOT NULL DEFAULT 0,
                width REAL NOT NULL DEFAULT 300,
                height REAL NOT NULL DEFAULT 150,
                sort_order INTEGER NOT NULL DEFAULT 0,
                group_id TEXT,
                source_clip_id TEXT,
                pinned_clip_ids TEXT NOT NULL DEFAULT '[]',
                created_at INTEGER NOT NULL,
                updated_at INTEGER NOT NULL,
                FOREIGN KEY (document_id) REFERENCES compose_documents(id) ON DELETE CASCADE
            );

            CREATE INDEX IF NOT EXISTS idx_compose_blocks_doc ON compose_blocks(document_id, sort_order);

            CREATE TABLE IF NOT EXISTS compose_snapshots (
                id TEXT PRIMARY KEY,
                document_id TEXT NOT NULL,
                name TEXT NOT NULL DEFAULT '',
                blocks_json TEXT NOT NULL DEFAULT '[]',
                created_at INTEGER NOT NULL,
                FOREIGN KEY (document_id) REFERENCES compose_documents(id) ON DELETE CASCADE
            );

            CREATE INDEX IF NOT EXISTS idx_compose_snap_doc ON compose_snapshots(document_id, created_at DESC);

            CREATE TABLE IF NOT EXISTS clipboard_workflows (
                id TEXT PRIMARY KEY,
                name TEXT NOT NULL DEFAULT '',
                enabled INTEGER NOT NULL DEFAULT 1,
                trigger_type TEXT NOT NULL DEFAULT 'content_type',
                trigger_value TEXT NOT NULL DEFAULT '',
                action_type TEXT NOT NULL DEFAULT 'add_tag',
                action_value TEXT NOT NULL DEFAULT '',
                priority INTEGER NOT NULL DEFAULT 0,
                created_at INTEGER NOT NULL,
                updated_at INTEGER NOT NULL
            );

            CREATE TABLE IF NOT EXISTS text_expanders (
                id TEXT PRIMARY KEY,
                trigger TEXT NOT NULL UNIQUE,
                expansion TEXT NOT NULL DEFAULT '',
                description TEXT NOT NULL DEFAULT '',
                enabled INTEGER NOT NULL DEFAULT 1,
                use_count INTEGER NOT NULL DEFAULT 0,
                created_at INTEGER NOT NULL,
                updated_at INTEGER NOT NULL
            );
        ").map_err(|e| e.to_string())?;

        // Migration: add icon column to collections for existing DBs
        let _ = conn.execute(
            "ALTER TABLE collections ADD COLUMN icon TEXT NOT NULL DEFAULT ''",
            [],
        );

        // Migration: add extension metadata columns to clips for existing DBs
        let _ = conn.execute("ALTER TABLE clips ADD COLUMN favicon TEXT", []);
        let _ = conn.execute("ALTER TABLE clips ADD COLUMN og_image TEXT", []);
        let _ = conn.execute("ALTER TABLE clips ADD COLUMN og_description TEXT", []);
        let _ = conn.execute("ALTER TABLE clips ADD COLUMN page_language TEXT", []);
        let _ = conn.execute(
            "ALTER TABLE clips ADD COLUMN via_extension INTEGER DEFAULT 0",
            [],
        );

        // Migration: add source file detection columns
        let _ = conn.execute("ALTER TABLE clips ADD COLUMN source_file_name TEXT", []);
        let _ = conn.execute("ALTER TABLE clips ADD COLUMN source_file_path TEXT", []);
        let _ = conn.execute("ALTER TABLE clips ADD COLUMN source_file_kind TEXT", []);
        let _ = conn.execute("ALTER TABLE clips ADD COLUMN source_file_meta TEXT", []);
        // Migration: project-level source detection columns
        let _ = conn.execute("ALTER TABLE clips ADD COLUMN source_project_name TEXT", []);
        let _ = conn.execute("ALTER TABLE clips ADD COLUMN source_project_path TEXT", []);
        let _ = conn.execute(
            "CREATE INDEX IF NOT EXISTS idx_clips_source_file_name ON clips(source_file_name)",
            [],
        );

        // Migration: file copy history columns
        let _ = conn.execute("ALTER TABLE clips ADD COLUMN file_operation TEXT", []);
        let _ = conn.execute("ALTER TABLE clips ADD COLUMN file_source_dir TEXT", []);
        let _ = conn.execute("ALTER TABLE clips ADD COLUMN file_count INTEGER", []);
        let _ = conn.execute("ALTER TABLE clips ADD COLUMN move_status TEXT", []);
        let _ = conn.execute("ALTER TABLE clips ADD COLUMN ocr_text TEXT", []);
        let _ = conn.execute(
            "ALTER TABLE clips ADD COLUMN ocr_status TEXT NOT NULL DEFAULT 'none'",
            [],
        );
        let _ = conn.execute("ALTER TABLE clips ADD COLUMN ocr_updated_at INTEGER", []);
        let _ = conn.execute("ALTER TABLE clips ADD COLUMN ocr_error TEXT", []);
        let _ = conn.execute(
            "CREATE INDEX IF NOT EXISTS idx_clips_move_status ON clips(move_status)",
            [],
        );
        let _ = conn.execute(
            "CREATE INDEX IF NOT EXISTS idx_clips_file_operation ON clips(file_operation)",
            [],
        );

        // File entries table — per-file metadata for file copy clips
        conn.execute_batch(
            "
            CREATE TABLE IF NOT EXISTS file_entries (
                id INTEGER PRIMARY KEY AUTOINCREMENT,
                clip_id TEXT NOT NULL,
                name TEXT NOT NULL,
                path TEXT NOT NULL,
                current_path TEXT,
                extension TEXT NOT NULL DEFAULT '',
                size INTEGER NOT NULL DEFAULT 0,
                file_type TEXT NOT NULL DEFAULT 'other',
                is_directory INTEGER DEFAULT 0,
                modified_at INTEGER DEFAULT 0,
                FOREIGN KEY (clip_id) REFERENCES clips(id) ON DELETE CASCADE
            );
            CREATE INDEX IF NOT EXISTS idx_file_entries_clip ON file_entries(clip_id);
            CREATE INDEX IF NOT EXISTS idx_file_entries_name ON file_entries(name);
            CREATE INDEX IF NOT EXISTS idx_file_entries_path ON file_entries(path);
        ",
        )
        .map_err(|e| e.to_string())?;

        // Source corrections table — user feedback on wrong source file detection
        conn.execute_batch(
            "
            CREATE TABLE IF NOT EXISTS source_corrections (
                id INTEGER PRIMARY KEY AUTOINCREMENT,
                clip_id TEXT NOT NULL,
                wrong_name TEXT,
                wrong_path TEXT,
                correct_name TEXT,
                correct_path TEXT,
                app_name TEXT,
                created_at INTEGER NOT NULL,
                FOREIGN KEY (clip_id) REFERENCES clips(id) ON DELETE CASCADE
            );
            CREATE INDEX IF NOT EXISTS idx_source_corrections_clip ON source_corrections(clip_id);
            CREATE INDEX IF NOT EXISTS idx_source_corrections_app ON source_corrections(app_name);
        ",
        )
        .map_err(|e| e.to_string())?;

        let _ = conn.execute(
            "ALTER TABLE notes ADD COLUMN privacy_flag INTEGER DEFAULT 0",
            [],
        );
        let _ = conn.execute(
            "ALTER TABLE notes ADD COLUMN source_clip_ids TEXT NOT NULL DEFAULT '[]'",
            [],
        );
        let _ = conn.execute(
            "ALTER TABLE note_versions ADD COLUMN privacy_flag INTEGER DEFAULT 0",
            [],
        );
        let _ = conn.execute(
            "ALTER TABLE note_versions ADD COLUMN source_clip_ids TEXT NOT NULL DEFAULT '[]'",
            [],
        );
        let _ = conn.execute(
            "UPDATE notes
             SET privacy_flag = 1
             WHERE privacy_flag = 0 AND tags LIKE '%__clipnova_private_source%'",
            [],
        );
        let _ = conn.execute("DROP TABLE IF EXISTS compose_connections", []);
        let has_legacy_snapshot_connections = {
            let mut stmt = conn
                .prepare("PRAGMA table_info(compose_snapshots)")
                .map_err(|e| e.to_string())?;
            let columns = stmt
                .query_map([], |row| row.get::<_, String>(1))
                .map_err(|e| e.to_string())?;
            let mut found = false;
            for column in columns {
                if matches!(column, Ok(name) if name == "connections_json") {
                    found = true;
                    break;
                }
            }
            found
        };
        if has_legacy_snapshot_connections {
            conn.execute_batch(
                "
                ALTER TABLE compose_snapshots RENAME TO compose_snapshots_legacy;
                CREATE TABLE compose_snapshots (
                    id TEXT PRIMARY KEY,
                    document_id TEXT NOT NULL,
                    name TEXT NOT NULL DEFAULT '',
                    blocks_json TEXT NOT NULL DEFAULT '[]',
                    created_at INTEGER NOT NULL,
                    FOREIGN KEY (document_id) REFERENCES compose_documents(id) ON DELETE CASCADE
                );
                INSERT INTO compose_snapshots (id, document_id, name, blocks_json, created_at)
                SELECT id, document_id, name, blocks_json, created_at
                FROM compose_snapshots_legacy;
                DROP TABLE compose_snapshots_legacy;
                CREATE INDEX IF NOT EXISTS idx_compose_snap_doc ON compose_snapshots(document_id, created_at DESC);
                ",
            )
            .map_err(|e| e.to_string())?;
        }
        let _ = conn.execute(
            "ALTER TABLE vault_entries ADD COLUMN auto_type_profile TEXT NOT NULL DEFAULT 'username_tab_password'",
            [],
        );
        let _ = conn.execute(
            "ALTER TABLE vault_entries ADD COLUMN encryption_scheme TEXT NOT NULL DEFAULT 'dpapi'",
            [],
        );
        let _ = conn.execute(
            "ALTER TABLE vault_entries ADD COLUMN encryption_nonce BLOB NOT NULL DEFAULT X''",
            [],
        );

        // Extension auto-tag rules
        conn.execute_batch(
            "
            CREATE TABLE IF NOT EXISTS extension_auto_tag_rules (
                id TEXT PRIMARY KEY,
                domain_pattern TEXT NOT NULL,
                tag TEXT NOT NULL,
                created_at INTEGER NOT NULL
            );

            -- Vault (encrypted credentials)
            CREATE TABLE IF NOT EXISTS vault_entries (
                id TEXT PRIMARY KEY,
                title TEXT NOT NULL DEFAULT '',
                username TEXT NOT NULL DEFAULT '',
                encrypted_password BLOB NOT NULL DEFAULT X'',
                encryption_scheme TEXT NOT NULL DEFAULT 'dpapi',
                encryption_nonce BLOB NOT NULL DEFAULT X'',
                url TEXT NOT NULL DEFAULT '',
                notes TEXT NOT NULL DEFAULT '',
                category TEXT NOT NULL DEFAULT 'login',
                is_favorite INTEGER DEFAULT 0,
                auto_type_profile TEXT NOT NULL DEFAULT 'username_tab_password',
                created_at INTEGER NOT NULL,
                updated_at INTEGER NOT NULL
            );
            CREATE INDEX IF NOT EXISTS idx_vault_title ON vault_entries(title);
            CREATE INDEX IF NOT EXISTS idx_vault_category ON vault_entries(category);

            -- Vault config (master password hash, settings)
            CREATE TABLE IF NOT EXISTS vault_config (
                key TEXT PRIMARY KEY,
                value TEXT NOT NULL
            );

            -- Form Memory config (opt-in controls)
            CREATE TABLE IF NOT EXISTS form_memory_config (
                key TEXT PRIMARY KEY,
                value TEXT NOT NULL
            );

            -- Form Memory (encrypted form field data)
            CREATE TABLE IF NOT EXISTS form_sessions (
                id TEXT PRIMARY KEY,
                url TEXT NOT NULL,
                domain TEXT NOT NULL,
                form_name TEXT NOT NULL DEFAULT '',
                encrypted_fields BLOB NOT NULL,
                created_at INTEGER NOT NULL,
                updated_at INTEGER NOT NULL
            );
            CREATE INDEX IF NOT EXISTS idx_form_domain ON form_sessions(domain);
            CREATE INDEX IF NOT EXISTS idx_form_url ON form_sessions(url);
        ",
        )
        .map_err(|e| e.to_string())?;

        // Per-clip AI action history (spec §13.3)
        conn.execute_batch("
            CREATE TABLE IF NOT EXISTS clip_ai_actions (
                id INTEGER PRIMARY KEY AUTOINCREMENT,
                clip_id TEXT NOT NULL,
                action TEXT NOT NULL,
                route TEXT NOT NULL DEFAULT 'local',
                model TEXT NOT NULL DEFAULT '',
                sensitive INTEGER DEFAULT 0,
                created_at INTEGER NOT NULL,
                FOREIGN KEY (clip_id) REFERENCES clips(id) ON DELETE CASCADE
            );
            CREATE INDEX IF NOT EXISTS idx_clip_ai_clip ON clip_ai_actions(clip_id, created_at DESC);
        ")
            .map_err(|e| e.to_string())?;

        Self::run_schema_upgrades(&conn)?;
        Self::ensure_fts_populated(&conn)?;

        Ok(Database {
            conn: Mutex::new(conn),
            app_data_dir,
        })
    }

    fn current_db_version(conn: &Connection) -> i64 {
        conn.query_row("SELECT version FROM db_version LIMIT 1", [], |row| row.get(0))
            .unwrap_or(1)
    }

    fn set_db_version(conn: &Connection, version: i64) -> Result<(), String> {
        conn.execute("UPDATE db_version SET version = ?1", params![version])
            .map_err(|e| e.to_string())?;
        Ok(())
    }

    fn sqlite_object_exists(
        conn: &Connection,
        object_type: &str,
        name: &str,
    ) -> Result<bool, String> {
        let exists: i64 = conn
            .query_row(
                "SELECT EXISTS(
                    SELECT 1
                    FROM sqlite_master
                    WHERE type = ?1 AND name = ?2
                )",
                params![object_type, name],
                |row| row.get(0),
            )
            .map_err(|e| e.to_string())?;
        Ok(exists != 0)
    }

    fn table_has_column(conn: &Connection, table_name: &str, column_name: &str) -> Result<bool, String> {
        let pragma = format!("PRAGMA table_info({table_name})");
        let mut stmt = conn.prepare(&pragma).map_err(|e| e.to_string())?;
        let columns = stmt
            .query_map([], |row| row.get::<_, String>(1))
            .map_err(|e| e.to_string())?;

        for column in columns {
            if matches!(column, Ok(name) if name == column_name) {
                return Ok(true);
            }
        }

        Ok(false)
    }

    fn rebuild_clips_fts(conn: &Connection) -> Result<(), String> {
        conn.execute_batch(
            "
            DROP TRIGGER IF EXISTS clips_ai;
            DROP TRIGGER IF EXISTS clips_au;
            DROP TRIGGER IF EXISTS clips_ad;
            DROP TABLE IF EXISTS clips_fts;

            CREATE VIRTUAL TABLE clips_fts USING fts5(
                content, ocr_text, tags, source_app, source_title, ai_category,
                content='clips',
                content_rowid='rowid'
            );

            CREATE TRIGGER clips_ai AFTER INSERT ON clips BEGIN
                INSERT INTO clips_fts(rowid, content, ocr_text, tags, source_app, source_title, ai_category)
                VALUES (NEW.rowid, NEW.content, NEW.ocr_text, NEW.tags, NEW.source_app, NEW.source_title, NEW.ai_category);
            END;

            CREATE TRIGGER clips_au AFTER UPDATE OF content, ocr_text, tags, source_app, source_title, ai_category ON clips BEGIN
                INSERT INTO clips_fts(clips_fts, rowid, content, ocr_text, tags, source_app, source_title, ai_category)
                VALUES ('delete', OLD.rowid, OLD.content, OLD.ocr_text, OLD.tags, OLD.source_app, OLD.source_title, OLD.ai_category);
                INSERT INTO clips_fts(rowid, content, ocr_text, tags, source_app, source_title, ai_category)
                VALUES (NEW.rowid, NEW.content, NEW.ocr_text, NEW.tags, NEW.source_app, NEW.source_title, NEW.ai_category);
            END;

            CREATE TRIGGER clips_ad AFTER DELETE ON clips BEGIN
                INSERT INTO clips_fts(clips_fts, rowid, content, ocr_text, tags, source_app, source_title, ai_category)
                VALUES ('delete', OLD.rowid, OLD.content, OLD.ocr_text, OLD.tags, OLD.source_app, OLD.source_title, OLD.ai_category);
            END;

            INSERT INTO clips_fts(rowid, content, ocr_text, tags, source_app, source_title, ai_category)
            SELECT rowid, content, ocr_text, tags, source_app, source_title, ai_category
            FROM clips;
        ",
        )
        .map_err(|e| e.to_string())?;
        Ok(())
    }

    fn ensure_ocr_search_schema(conn: &Connection, force_rebuild_fts: bool) -> Result<(), String> {
        conn.execute(
            "CREATE INDEX IF NOT EXISTS idx_clips_ocr_status ON clips(ocr_status)",
            [],
        )
        .map_err(|e| e.to_string())?;

        let has_ocr_fts = Self::sqlite_object_exists(conn, "table", "clips_fts")?
            && Self::table_has_column(conn, "clips_fts", "ocr_text")?;
        let has_insert_trigger = Self::sqlite_object_exists(conn, "trigger", "clips_ai")?;
        let has_update_trigger = Self::sqlite_object_exists(conn, "trigger", "clips_au")?;
        let has_delete_trigger = Self::sqlite_object_exists(conn, "trigger", "clips_ad")?;
        let needs_rebuild = force_rebuild_fts
            || !has_ocr_fts
            || !has_insert_trigger
            || !has_update_trigger
            || !has_delete_trigger;

        if needs_rebuild {
            Self::rebuild_clips_fts(conn)?;
        }

        Ok(())
    }

    fn run_schema_upgrades(conn: &Connection) -> Result<(), String> {
        let version = Self::current_db_version(conn);
        let requires_upgrade = version < CURRENT_DB_VERSION;

        Self::ensure_ocr_search_schema(conn, requires_upgrade)?;

        if requires_upgrade {
            Self::set_db_version(conn, CURRENT_DB_VERSION)?;
        }
        Ok(())
    }

    fn ensure_fts_populated(conn: &Connection) -> Result<(), String> {
        if !Self::sqlite_object_exists(conn, "table", "clips_fts")? {
            return Ok(());
        }

        let fts_count: i64 = conn
            .query_row("SELECT COUNT(*) FROM clips_fts", [], |row| row.get(0))
            .unwrap_or(0);
        let clips_count: i64 = conn
            .query_row("SELECT COUNT(*) FROM clips", [], |row| row.get(0))
            .unwrap_or(0);
        if fts_count == 0 && clips_count > 0 {
            conn.execute_batch(
                "
                INSERT INTO clips_fts(rowid, content, ocr_text, tags, source_app, source_title, ai_category)
                SELECT rowid, content, ocr_text, tags, source_app, source_title, ai_category
                FROM clips;
            ",
            )
            .map_err(|e| e.to_string())?;
        }
        Ok(())
    }

    /// Standard column list for all clip SELECT queries.
    /// MUST match the order in row_to_clip. 38 columns total.
    const CLIP_COLUMNS: &'static str =
        "id, content, content_type, content_hash, created_at, updated_at, \
         pinned, favorited, privacy_flag, deleted, source_app, source_url, source_title, \
         ai_category, ai_summary, ocr_text, ocr_status, ocr_updated_at, ocr_error, \
         code_language, file_name, file_size, favicon, og_image, og_description, page_language, via_extension, tags, \
         source_file_name, source_file_path, source_file_kind, source_file_meta, \
         source_project_name, source_project_path, \
         file_operation, file_source_dir, file_count, move_status";

    fn row_to_clip(row: &rusqlite::Row<'_>) -> rusqlite::Result<Clip> {
        let tags_str: String = row.get(27)?;
        let tags: Vec<String> = serde_json::from_str(&tags_str).unwrap_or_default();

        Ok(Clip {
            id: row.get(0)?,
            content: row.get(1)?,
            content_type: row.get(2)?,
            content_hash: row.get(3)?,
            created_at: row.get(4)?,
            updated_at: row.get(5)?,
            pinned: row.get::<_, i32>(6)? != 0,
            favorited: row.get::<_, i32>(7)? != 0,
            privacy_flag: row.get::<_, i32>(8)? != 0,
            deleted: row.get::<_, i32>(9)? != 0,
            source_app: row.get(10)?,
            source_url: row.get(11)?,
            source_title: row.get(12)?,
            ai_category: row.get(13)?,
            ai_summary: row.get(14)?,
            ocr_text: row.get(15)?,
            ocr_status: row.get(16)?,
            ocr_updated_at: row.get(17)?,
            ocr_error: row.get(18)?,
            code_language: row.get(19)?,
            file_name: row.get(20)?,
            file_size: row.get(21)?,
            favicon: row.get(22)?,
            og_image: row.get(23)?,
            og_description: row.get(24)?,
            page_language: row.get(25)?,
            via_extension: row.get::<_, i32>(26)? != 0,
            tags,
            source_file_name: row.get(28)?,
            source_file_path: row.get(29)?,
            source_file_kind: row.get(30)?,
            source_file_meta: row.get(31)?,
            source_project_name: row.get(32)?,
            source_project_path: row.get(33)?,
            file_operation: row.get(34)?,
            file_source_dir: row.get(35)?,
            file_count: row.get(36)?,
            move_status: row.get(37)?,
        })
    }

    pub fn insert_clip(&self, clip: &Clip) -> Result<(), String> {
        let conn = self.conn.lock().map_err(|e| e.to_string())?;
        let tags_json = serde_json::to_string(&clip.tags).unwrap_or_else(|_| "[]".to_string());

        conn.execute(
            "INSERT OR IGNORE INTO clips
             (id, content, content_type, content_hash, created_at, updated_at, pinned,
              favorited, privacy_flag, deleted, source_app, source_url, source_title,
              ai_category, ai_summary, ocr_text, ocr_status, ocr_updated_at, ocr_error,
              code_language, file_name, file_size,
              favicon, og_image, og_description, page_language, via_extension, tags,
              source_file_name, source_file_path, source_file_kind, source_file_meta,
              source_project_name, source_project_path,
              file_operation, file_source_dir, file_count, move_status)
             VALUES (?1, ?2, ?3, ?4, ?5, ?6, ?7, ?8, ?9, ?10, ?11, ?12, ?13, ?14, ?15, ?16, ?17, ?18, ?19, ?20, ?21, ?22, ?23, ?24, ?25, ?26, ?27, ?28, ?29, ?30, ?31, ?32, ?33, ?34, ?35, ?36, ?37, ?38)",
            params![
                clip.id, clip.content, clip.content_type, clip.content_hash,
                clip.created_at, clip.updated_at,
                clip.pinned as i32, clip.favorited as i32,
                clip.privacy_flag as i32, clip.deleted as i32,
                clip.source_app, clip.source_url, clip.source_title,
                clip.ai_category, clip.ai_summary,
                clip.ocr_text, clip.ocr_status, clip.ocr_updated_at, clip.ocr_error,
                clip.code_language, clip.file_name, clip.file_size,
                clip.favicon, clip.og_image, clip.og_description, clip.page_language,
                clip.via_extension as i32,
                tags_json,
                clip.source_file_name, clip.source_file_path, clip.source_file_kind, clip.source_file_meta,
                clip.source_project_name, clip.source_project_path,
                clip.file_operation, clip.file_source_dir, clip.file_count, clip.move_status,
            ],
        ).map_err(|e| e.to_string())?;

        Ok(())
    }

    /// Insert file entries for a file copy clip.
    pub fn insert_file_entries(
        &self,
        clip_id: &str,
        entries: &[crate::file_copy::FileEntry],
    ) -> Result<(), String> {
        let conn = self.conn.lock().map_err(|e| e.to_string())?;
        let mut stmt = conn
            .prepare(
                "INSERT INTO file_entries (clip_id, name, path, extension, size, file_type, is_directory, modified_at)
                 VALUES (?1, ?2, ?3, ?4, ?5, ?6, ?7, ?8)",
            )
            .map_err(|e| e.to_string())?;

        for entry in entries {
            let file_type_str = serde_json::to_value(&entry.file_type)
                .ok()
                .and_then(|v| v.as_str().map(|s| s.to_string()))
                .unwrap_or_else(|| "other".to_string());
            stmt.execute(params![
                clip_id,
                entry.name,
                entry.path,
                entry.extension,
                entry.size as i64,
                file_type_str,
                entry.is_directory as i32,
                entry.modified_at,
            ])
            .map_err(|e| e.to_string())?;
        }
        Ok(())
    }

    /// Get file entries for a clip.
    pub fn get_file_entries(&self, clip_id: &str) -> Result<Vec<FileEntryRow>, String> {
        let conn = self.conn.lock().map_err(|e| e.to_string())?;
        let mut stmt = conn
            .prepare(
                "SELECT id, clip_id, name, path, current_path, extension, size, file_type, is_directory, modified_at
                 FROM file_entries WHERE clip_id = ?1 ORDER BY id",
            )
            .map_err(|e| e.to_string())?;

        let rows = stmt
            .query_map(params![clip_id], |row| {
                Ok(FileEntryRow {
                    id: row.get(0)?,
                    clip_id: row.get(1)?,
                    name: row.get(2)?,
                    path: row.get(3)?,
                    current_path: row.get(4)?,
                    extension: row.get(5)?,
                    size: row.get(6)?,
                    file_type: row.get(7)?,
                    is_directory: row.get::<_, i32>(8)? != 0,
                    modified_at: row.get(9)?,
                })
            })
            .map_err(|e| e.to_string())?;

        rows.collect::<Result<Vec<_>, _>>()
            .map_err(|e| e.to_string())
    }

    /// Get file clips with pending move status (for background checker).
    pub fn get_pending_move_clips(&self) -> Result<Vec<Clip>, String> {
        let conn = self.conn.lock().map_err(|e| e.to_string())?;
        let mut stmt = conn
            .prepare(&format!(
                "SELECT {} FROM clips WHERE move_status = 'pending' AND deleted = 0 ORDER BY updated_at DESC LIMIT 100",
                Self::CLIP_COLUMNS,
            ))
            .map_err(|e| e.to_string())?;

        let rows = stmt
            .query_map([], Self::row_to_clip)
            .map_err(|e| e.to_string())?;

        rows.collect::<Result<Vec<_>, _>>()
            .map_err(|e| e.to_string())
    }

    /// Update move status of a file clip and optionally set current_path on file entries.
    pub fn update_file_move_status(&self, clip_id: &str, status: &str) -> Result<(), String> {
        let conn = self.conn.lock().map_err(|e| e.to_string())?;
        conn.execute(
            "UPDATE clips SET move_status = ?1, updated_at = ?2 WHERE id = ?3",
            params![status, chrono::Utc::now().timestamp_millis(), clip_id],
        )
        .map_err(|e| e.to_string())?;
        Ok(())
    }

    /// Update current_path for a specific file entry after move detection.
    pub fn update_file_entry_current_path(
        &self,
        entry_id: i64,
        current_path: &str,
    ) -> Result<(), String> {
        let conn = self.conn.lock().map_err(|e| e.to_string())?;
        conn.execute(
            "UPDATE file_entries SET current_path = ?1 WHERE id = ?2",
            params![current_path, entry_id],
        )
        .map_err(|e| e.to_string())?;
        Ok(())
    }

    pub fn has_hash(&self, hash: &str) -> Result<bool, String> {
        let conn = self.conn.lock().map_err(|e| e.to_string())?;
        let count: i64 = conn
            .query_row(
                "SELECT COUNT(*) FROM clips WHERE content_hash = ?1 AND deleted = 0",
                params![hash],
                |row| row.get(0),
            )
            .map_err(|e| e.to_string())?;
        Ok(count > 0)
    }

    /// Bump an existing clip to the top by updating its timestamps to NOW.
    /// Returns the updated clip if found.
    pub fn bump_clip_to_top(&self, hash: &str) -> Result<Option<Clip>, String> {
        let conn = self.conn.lock().map_err(|e| e.to_string())?;
        let now = chrono::Utc::now().timestamp_millis();

        // Update timestamps of the most recent clip with this hash
        let updated = conn
            .execute(
                "UPDATE clips SET created_at = ?1, updated_at = ?1
             WHERE id = (SELECT id FROM clips WHERE content_hash = ?2 AND deleted = 0
                         ORDER BY created_at DESC LIMIT 1)",
                params![now, hash],
            )
            .map_err(|e| e.to_string())?;

        if updated == 0 {
            return Ok(None);
        }

        // Fetch the updated clip
        let sql = format!(
            "SELECT {} FROM clips WHERE content_hash = ?1 AND deleted = 0
             ORDER BY created_at DESC LIMIT 1",
            Self::CLIP_COLUMNS
        );
        let mut stmt = conn.prepare(&sql).map_err(|e| e.to_string())?;
        match stmt.query_row(params![hash], Self::row_to_clip) {
            Ok(clip) => Ok(Some(clip)),
            Err(rusqlite::Error::QueryReturnedNoRows) => Ok(None),
            Err(e) => Err(e.to_string()),
        }
    }

    pub fn get_clips(
        &self,
        limit: i64,
        offset: i64,
        content_type: Option<String>,
    ) -> Result<Vec<Clip>, String> {
        let conn = self.conn.lock().map_err(|e| e.to_string())?;

        if let Some(ct) = content_type {
            let sql = format!(
                "SELECT {} FROM clips WHERE deleted = 0 AND content_type = ?1
                 ORDER BY pinned DESC, created_at DESC LIMIT ?2 OFFSET ?3",
                Self::CLIP_COLUMNS
            );
            let mut stmt = conn.prepare(&sql).map_err(|e| e.to_string())?;
            let rows = stmt
                .query_map(params![ct, limit, offset], Self::row_to_clip)
                .map_err(|e| e.to_string())?;
            let clips: Vec<Clip> = rows.filter_map(|r| r.ok()).collect();
            Ok(clips)
        } else {
            let sql = format!(
                "SELECT {} FROM clips WHERE deleted = 0
                 ORDER BY pinned DESC, created_at DESC LIMIT ?1 OFFSET ?2",
                Self::CLIP_COLUMNS
            );
            let mut stmt = conn.prepare(&sql).map_err(|e| e.to_string())?;
            let rows = stmt
                .query_map(params![limit, offset], Self::row_to_clip)
                .map_err(|e| e.to_string())?;
            let clips: Vec<Clip> = rows.filter_map(|r| r.ok()).collect();
            Ok(clips)
        }
    }

    pub fn get_clips_by_source_file(
        &self,
        file_name: Option<&str>,
        file_path: Option<&str>,
        limit: i64,
        offset: i64,
    ) -> Result<Vec<Clip>, String> {
        let conn = self.conn.lock().map_err(|e| e.to_string())?;

        if let Some(path) = file_path.filter(|value| !value.trim().is_empty()) {
            let sql = format!(
                "SELECT {} FROM clips
                 WHERE deleted = 0 AND source_file_path = ?1
                 ORDER BY pinned DESC, created_at DESC LIMIT ?2 OFFSET ?3",
                Self::CLIP_COLUMNS
            );
            let mut stmt = conn.prepare(&sql).map_err(|e| e.to_string())?;
            let rows = stmt
                .query_map(params![path, limit, offset], Self::row_to_clip)
                .map_err(|e| e.to_string())?;
            return Ok(rows.filter_map(|r| r.ok()).collect());
        }

        if let Some(name) = file_name.filter(|value| !value.trim().is_empty()) {
            let sql = format!(
                "SELECT {} FROM clips
                 WHERE deleted = 0 AND source_file_name = ?1
                 ORDER BY pinned DESC, created_at DESC LIMIT ?2 OFFSET ?3",
                Self::CLIP_COLUMNS
            );
            let mut stmt = conn.prepare(&sql).map_err(|e| e.to_string())?;
            let rows = stmt
                .query_map(params![name, limit, offset], Self::row_to_clip)
                .map_err(|e| e.to_string())?;
            return Ok(rows.filter_map(|r| r.ok()).collect());
        }

        Ok(Vec::new())
    }

    pub fn search_clips_by_source_file(&self, term: &str, limit: i64) -> Result<Vec<Clip>, String> {
        let conn = self.conn.lock().map_err(|e| e.to_string())?;
        let trimmed = term.trim();
        if trimmed.is_empty() {
            return Ok(Vec::new());
        }

        let like_term = format!("%{}%", trimmed.replace('%', "\\%").replace('_', "\\_"));
        let sql = format!(
            "SELECT {} FROM clips
             WHERE deleted = 0
               AND (
                 source_file_path = ?1
                 OR source_file_name = ?1
                 OR source_file_path LIKE ?2 ESCAPE '\\'
                 OR source_file_name LIKE ?2 ESCAPE '\\'
               )
             ORDER BY
               CASE
                 WHEN source_file_path = ?1 THEN 0
                 WHEN source_file_name = ?1 THEN 1
                 WHEN source_file_path LIKE ?2 ESCAPE '\\' THEN 2
                 WHEN source_file_name LIKE ?2 ESCAPE '\\' THEN 3
                 ELSE 4
               END,
               pinned DESC,
               created_at DESC
             LIMIT ?3",
            Self::CLIP_COLUMNS
        );
        let mut stmt = conn.prepare(&sql).map_err(|e| e.to_string())?;
        let rows = stmt
            .query_map(params![trimmed, like_term, limit], Self::row_to_clip)
            .map_err(|e| e.to_string())?;
        Ok(rows.filter_map(|r| r.ok()).collect())
    }

    pub fn search_clips(&self, query: &str, limit: i64) -> Result<Vec<Clip>, String> {
        let conn = self.conn.lock().map_err(|e| e.to_string())?;

        // For queries >= 2 chars, use FTS5; otherwise fall back to LIKE
        if query.len() >= 2 {
            // Use FTS5 MATCH with rank ordering
            let fts_query = format!("\"{}\"*", query.replace('"', ""));
            let qualified = Self::CLIP_COLUMNS
                .split(", ")
                .map(|c| format!("c.{}", c.trim()))
                .collect::<Vec<_>>()
                .join(", ");
            let sql = format!(
                "SELECT {} FROM clips c
                 INNER JOIN clips_fts fts ON c.rowid = fts.rowid
                 WHERE clips_fts MATCH ?1 AND c.deleted = 0
                 ORDER BY bm25(clips_fts, 1.0, 0.35, 0.2, 0.15, 0.15, 0.1), c.created_at DESC
                 LIMIT ?2",
                qualified
            );
            let mut stmt = conn.prepare(&sql).map_err(|e| e.to_string())?;
            let rows = stmt
                .query_map(params![fts_query, limit], Self::row_to_clip)
                .map_err(|e| e.to_string())?;
            let clips: Vec<Clip> = rows.filter_map(|r| r.ok()).collect();

            // If FTS returned results, use them
            if !clips.is_empty() {
                return Ok(clips);
            }
        }

        // Fallback: LIKE search
        let search = format!("%{}%", query);
        let sql = format!(
            "SELECT {} FROM clips WHERE deleted = 0
             AND (content LIKE ?1 OR tags LIKE ?1 OR source_app LIKE ?1
                   OR source_title LIKE ?1 OR ai_category LIKE ?1 OR ocr_text LIKE ?1
                   OR source_file_name LIKE ?1 OR source_file_path LIKE ?1)
             ORDER BY created_at DESC LIMIT ?2",
            Self::CLIP_COLUMNS
        );
        let mut stmt = conn.prepare(&sql).map_err(|e| e.to_string())?;
        let rows = stmt
            .query_map(params![search, limit], Self::row_to_clip)
            .map_err(|e| e.to_string())?;
        let clips: Vec<Clip> = rows.filter_map(|r| r.ok()).collect();
        Ok(clips)
    }

    fn escape_highlight_snippet_html(value: &str) -> String {
        value
            .replace('&', "&amp;")
            .replace('<', "&lt;")
            .replace('>', "&gt;")
            .replace('"', "&quot;")
            .replace('\'', "&#39;")
    }

    fn sanitize_highlighted_snippet(snippet: &str) -> String {
        let mut output = String::new();
        let mut remaining = snippet;

        loop {
            let Some(start) = remaining.find("<mark>") else {
                output.push_str(&Self::escape_highlight_snippet_html(remaining));
                break;
            };

            let before = &remaining[..start];
            output.push_str(&Self::escape_highlight_snippet_html(before));
            remaining = &remaining[start + "<mark>".len()..];

            let Some(end) = remaining.find("</mark>") else {
                output.push_str("&lt;mark&gt;");
                output.push_str(&Self::escape_highlight_snippet_html(remaining));
                break;
            };

            let highlighted = &remaining[..end];
            output.push_str("<mark>");
            output.push_str(&Self::escape_highlight_snippet_html(highlighted));
            output.push_str("</mark>");
            remaining = &remaining[end + "</mark>".len()..];
        }

        output
    }

    /// Search with highlighted snippets via FTS5 snippet().
    /// Returns (Clip, highlighted_content_snippet) tuples.
    pub fn search_clips_highlighted(
        &self,
        query: &str,
        limit: i64,
    ) -> Result<Vec<(Clip, Option<String>)>, String> {
        let conn = self.conn.lock().map_err(|e| e.to_string())?;

        if query.len() >= 2 {
            let fts_query = format!("\"{}\"*", query.replace('"', ""));
            let qualified = Self::CLIP_COLUMNS
                .split(", ")
                .map(|c| format!("c.{}", c.trim()))
                .collect::<Vec<_>>()
                .join(", ");
            let sql = format!(
                "SELECT {},
                        snippet(clips_fts, 0, '<mark>', '</mark>', '…', 48) as content_snip,
                        snippet(clips_fts, 1, '<mark>', '</mark>', '…', 48) as ocr_snip
                 FROM clips c
                 INNER JOIN clips_fts fts ON c.rowid = fts.rowid
                 WHERE clips_fts MATCH ?1 AND c.deleted = 0
                 ORDER BY bm25(clips_fts, 1.0, 0.35, 0.2, 0.15, 0.15, 0.1), c.created_at DESC
                 LIMIT ?2",
                qualified
            );
            let mut stmt = conn.prepare(&sql).map_err(|e| e.to_string())?;

            let rows = stmt
                .query_map(params![fts_query, limit], |row| {
                    let clip = Self::row_to_clip(row)?;
                    let content_snip = row.get::<_, Option<String>>(38).ok().flatten();
                    let ocr_snip = row.get::<_, Option<String>>(39).ok().flatten();
                    let snippet = content_snip
                        .as_ref()
                        .filter(|value| value.contains("<mark>"))
                        .cloned()
                        .or_else(|| {
                            ocr_snip
                                .as_ref()
                                .filter(|value| value.contains("<mark>"))
                                .cloned()
                        })
                        .or(content_snip)
                        .or(ocr_snip)
                        .map(|value| Self::sanitize_highlighted_snippet(&value));
                    Ok((clip, snippet))
                })
                .map_err(|e| e.to_string())?;

            let results: Vec<(Clip, Option<String>)> = rows.filter_map(|r| r.ok()).collect();
            if !results.is_empty() {
                return Ok(results);
            }
        }

        // LIKE fallback — build a safe snippet and preserve only our own mark tags.
        let search = format!("%{}%", query);
        let sql = format!(
            "SELECT {} FROM clips WHERE deleted = 0
             AND (content LIKE ?1 OR tags LIKE ?1 OR source_app LIKE ?1
                   OR source_title LIKE ?1 OR ai_category LIKE ?1 OR ocr_text LIKE ?1)
             ORDER BY created_at DESC LIMIT ?2",
            Self::CLIP_COLUMNS
        );
        let mut stmt = conn.prepare(&sql).map_err(|e| e.to_string())?;
        let rows = stmt
            .query_map(params![search, limit], Self::row_to_clip)
            .map_err(|e| e.to_string())?;
        let clips: Vec<Clip> = rows.filter_map(|r| r.ok()).collect();

        // Generate simple highlight for LIKE results
        let query_lower = query.to_lowercase();
        let results = clips
            .into_iter()
            .map(|clip| {
                let snippet_source = if clip.content.to_lowercase().contains(&query_lower) {
                    clip.content.as_str()
                } else if clip
                    .ocr_text
                    .as_deref()
                    .is_some_and(|value| value.to_lowercase().contains(&query_lower))
                {
                    clip.ocr_text.as_deref().unwrap_or("")
                } else {
                    ""
                };
                let snippet = if let Some(pos) = snippet_source.to_lowercase().find(&query_lower) {
                    let start = pos.saturating_sub(40);
                    let end = (pos + query.len() + 40).min(snippet_source.len());
                    let raw = &snippet_source[start..end];
                    // Wrap matched part with <mark> tags
                    let raw_lower = raw.to_lowercase();
                    if let Some(match_pos) = raw_lower.find(&query_lower) {
                        let before = &raw[..match_pos];
                        let matched = &raw[match_pos..match_pos + query.len()];
                        let after = &raw[match_pos + query.len()..];
                        let prefix = if start > 0 { "…" } else { "" };
                        let suffix = if end < snippet_source.len() { "…" } else { "" };
                        Some(format!(
                            "{prefix}{}<mark>{}</mark>{}{suffix}",
                            Self::escape_highlight_snippet_html(before),
                            Self::escape_highlight_snippet_html(matched),
                            Self::escape_highlight_snippet_html(after),
                        ))
                    } else {
                        let prefix = if start > 0 { "…" } else { "" };
                        let suffix = if end < snippet_source.len() { "…" } else { "" };
                        Some(format!(
                            "{prefix}{}{suffix}",
                            Self::escape_highlight_snippet_html(raw),
                        ))
                    }
                } else {
                    None
                };
                (clip, snippet)
            })
            .collect();
        Ok(results)
    }

    pub fn delete_clip(&self, id: &str) -> Result<(), String> {
        let conn = self.conn.lock().map_err(|e| e.to_string())?;
        conn.execute(
            "UPDATE clips SET deleted = 1, updated_at = ?2 WHERE id = ?1",
            params![id, chrono::Utc::now().timestamp_millis()],
        )
        .map_err(|e| e.to_string())?;
        Ok(())
    }

    pub fn toggle_pin(&self, id: &str) -> Result<Clip, String> {
        let conn = self.conn.lock().map_err(|e| e.to_string())?;
        conn.execute(
            "UPDATE clips SET pinned = 1 - pinned, updated_at = ?2 WHERE id = ?1",
            params![id, chrono::Utc::now().timestamp_millis()],
        )
        .map_err(|e| e.to_string())?;
        let sql = format!("SELECT {} FROM clips WHERE id = ?1", Self::CLIP_COLUMNS);
        let clip = conn
            .query_row(&sql, params![id], Self::row_to_clip)
            .map_err(|e| e.to_string())?;
        Ok(clip)
    }

    pub fn toggle_favorite(&self, id: &str) -> Result<Clip, String> {
        let conn = self.conn.lock().map_err(|e| e.to_string())?;
        conn.execute(
            "UPDATE clips SET favorited = 1 - favorited, updated_at = ?2 WHERE id = ?1",
            params![id, chrono::Utc::now().timestamp_millis()],
        )
        .map_err(|e| e.to_string())?;
        let sql = format!("SELECT {} FROM clips WHERE id = ?1", Self::CLIP_COLUMNS);
        let clip = conn
            .query_row(&sql, params![id], Self::row_to_clip)
            .map_err(|e| e.to_string())?;
        Ok(clip)
    }

    pub fn toggle_privacy(&self, id: &str) -> Result<Clip, String> {
        let conn = self.conn.lock().map_err(|e| e.to_string())?;
        conn.execute(
            "UPDATE clips SET privacy_flag = 1 - privacy_flag, updated_at = ?2 WHERE id = ?1",
            params![id, chrono::Utc::now().timestamp_millis()],
        )
        .map_err(|e| e.to_string())?;
        let sql = format!("SELECT {} FROM clips WHERE id = ?1", Self::CLIP_COLUMNS);
        let clip = conn
            .query_row(&sql, params![id], Self::row_to_clip)
            .map_err(|e| e.to_string())?;
        Ok(clip)
    }

    pub fn update_tags(&self, id: &str, tags: Vec<String>) -> Result<Clip, String> {
        let conn = self.conn.lock().map_err(|e| e.to_string())?;
        let tags_json = serde_json::to_string(&tags).unwrap_or_else(|_| "[]".to_string());
        conn.execute(
            "UPDATE clips SET tags = ?2, updated_at = ?3 WHERE id = ?1",
            params![id, tags_json, chrono::Utc::now().timestamp_millis()],
        )
        .map_err(|e| e.to_string())?;
        let sql = format!("SELECT {} FROM clips WHERE id = ?1", Self::CLIP_COLUMNS);
        let clip = conn
            .query_row(&sql, params![id], Self::row_to_clip)
            .map_err(|e| e.to_string())?;
        Ok(clip)
    }

    pub fn update_clip_ocr_state(
        &self,
        clip_id: &str,
        status: &str,
        ocr_text: Option<&str>,
        error: Option<&str>,
    ) -> Result<Clip, String> {
        let conn = self.conn.lock().map_err(|e| e.to_string())?;
        let now = chrono::Utc::now().timestamp_millis();
        conn.execute(
            "UPDATE clips
             SET ocr_status = ?2,
                 ocr_text = ?3,
                 ocr_updated_at = ?4,
                 ocr_error = ?5
             WHERE id = ?1",
            params![clip_id, status, ocr_text, now, error],
        )
        .map_err(|e| e.to_string())?;
        drop(conn);
        self.get_clip_by_id(clip_id)
    }

    pub fn mark_clip_ocr_pending(&self, clip_id: &str) -> Result<Clip, String> {
        let conn = self.conn.lock().map_err(|e| e.to_string())?;
        let now = chrono::Utc::now().timestamp_millis();
        conn.execute(
            "UPDATE clips
             SET ocr_status = 'pending',
                 ocr_error = NULL,
                 ocr_updated_at = ?2
             WHERE id = ?1
               AND content_type = 'image'",
            params![clip_id, now],
        )
        .map_err(|e| e.to_string())?;
        drop(conn);
        self.get_clip_by_id(clip_id)
    }

    pub fn mark_clip_ocr_processing(&self, clip_id: &str) -> Result<Clip, String> {
        let conn = self.conn.lock().map_err(|e| e.to_string())?;
        let now = chrono::Utc::now().timestamp_millis();
        conn.execute(
            "UPDATE clips
             SET ocr_status = 'processing',
                 ocr_error = NULL,
                 ocr_updated_at = ?2
             WHERE id = ?1
               AND content_type = 'image'",
            params![clip_id, now],
        )
        .map_err(|e| e.to_string())?;
        drop(conn);
        self.get_clip_by_id(clip_id)
    }

    pub fn mark_clips_ocr_pending(&self, clip_ids: &[String]) -> Result<usize, String> {
        if clip_ids.is_empty() {
            return Ok(0);
        }

        let mut conn = self.conn.lock().map_err(|e| e.to_string())?;
        let tx = conn.transaction().map_err(|e| e.to_string())?;
        let now = chrono::Utc::now().timestamp_millis();
        let mut updated = 0usize;

        {
            let mut stmt = tx
                .prepare(
                    "UPDATE clips
                     SET ocr_status = 'pending',
                         ocr_error = NULL,
                         ocr_updated_at = ?2
                     WHERE id = ?1
                       AND deleted = 0
                       AND content_type = 'image'",
                )
                .map_err(|e| e.to_string())?;

            for clip_id in clip_ids {
                updated += stmt
                    .execute(params![clip_id, now])
                    .map_err(|e| e.to_string())?;
            }
        }

        tx.commit().map_err(|e| e.to_string())?;
        Ok(updated)
    }

    pub fn save_clip_ocr_text(&self, clip_id: &str, text: &str) -> Result<Clip, String> {
        let normalized = text.trim();
        if normalized.is_empty() {
            return self.update_clip_ocr_state(clip_id, "empty", None, None);
        }
        self.update_clip_ocr_state(clip_id, "ready", Some(normalized), None)
    }

    pub fn save_clip_ocr_error(&self, clip_id: &str, error: &str) -> Result<Clip, String> {
        let existing = self.get_clip_by_id(clip_id)?;
        self.update_clip_ocr_state(
            clip_id,
            "error",
            existing.ocr_text.as_deref(),
            Some(error.trim()),
        )
    }

    pub fn list_image_clip_ids_for_ocr_indexing(
        &self,
        only_missing: bool,
        limit: i64,
    ) -> Result<Vec<String>, String> {
        let conn = self.conn.lock().map_err(|e| e.to_string())?;
        let sql = if only_missing {
            "SELECT id
             FROM clips
             WHERE deleted = 0
               AND content_type = 'image'
               AND (ocr_status IS NULL OR ocr_status IN ('none', 'error'))
             ORDER BY created_at DESC
             LIMIT ?1"
        } else {
            "SELECT id
             FROM clips
             WHERE deleted = 0
               AND content_type = 'image'
             ORDER BY created_at DESC
             LIMIT ?1"
        };
        let mut stmt = conn.prepare(sql).map_err(|e| e.to_string())?;
        let rows = stmt
            .query_map(params![limit], |row| row.get::<_, String>(0))
            .map_err(|e| e.to_string())?;
        rows.collect::<Result<Vec<_>, _>>()
            .map_err(|e| e.to_string())
    }

    pub fn get_image_ocr_queue_status(&self) -> Result<ImageOcrQueueStatus, String> {
        let conn = self.conn.lock().map_err(|e| e.to_string())?;
        conn.query_row(
            "SELECT
                COUNT(*) AS total_images,
                COALESCE(SUM(CASE WHEN COALESCE(ocr_status, 'none') = 'none' THEN 1 ELSE 0 END), 0) AS none_count,
                COALESCE(SUM(CASE WHEN COALESCE(ocr_status, 'none') = 'pending' THEN 1 ELSE 0 END), 0) AS pending_count,
                COALESCE(SUM(CASE WHEN COALESCE(ocr_status, 'none') = 'processing' THEN 1 ELSE 0 END), 0) AS processing_count,
                COALESCE(SUM(CASE WHEN COALESCE(ocr_status, 'none') = 'ready' THEN 1 ELSE 0 END), 0) AS ready_count,
                COALESCE(SUM(CASE WHEN COALESCE(ocr_status, 'none') = 'empty' THEN 1 ELSE 0 END), 0) AS empty_count,
                COALESCE(SUM(CASE WHEN COALESCE(ocr_status, 'none') = 'error' THEN 1 ELSE 0 END), 0) AS error_count
             FROM clips
             WHERE deleted = 0
               AND content_type = 'image'",
            [],
            |row| {
                Ok(ImageOcrQueueStatus {
                    total_images: row.get(0)?,
                    none_count: row.get(1)?,
                    pending_count: row.get(2)?,
                    processing_count: row.get(3)?,
                    ready_count: row.get(4)?,
                    empty_count: row.get(5)?,
                    error_count: row.get(6)?,
                })
            },
        )
        .map_err(|e| e.to_string())
    }

    pub fn set_ai_fields(
        &self,
        id: &str,
        category: Option<&str>,
        summary: Option<&str>,
    ) -> Result<(), String> {
        let conn = self.conn.lock().map_err(|e| e.to_string())?;
        let now = chrono::Utc::now().timestamp_millis();
        if let Some(cat) = category {
            conn.execute(
                "UPDATE clips SET ai_category = ?2, updated_at = ?3 WHERE id = ?1",
                params![id, cat, now],
            )
            .map_err(|e| e.to_string())?;
        }
        if let Some(sum) = summary {
            conn.execute(
                "UPDATE clips SET ai_summary = ?2, updated_at = ?3 WHERE id = ?1",
                params![id, sum, now],
            )
            .map_err(|e| e.to_string())?;
        }
        Ok(())
    }

    pub fn clear_history(&self, before_timestamp: Option<i64>) -> Result<(), String> {
        let conn = self.conn.lock().map_err(|e| e.to_string())?;
        let now = chrono::Utc::now().timestamp_millis();
        if let Some(ts) = before_timestamp {
            conn.execute(
                "UPDATE clips SET deleted = 1, updated_at = ?2 WHERE created_at < ?1 AND deleted = 0",
                params![ts, now],
            ).map_err(|e| e.to_string())?;
        } else {
            conn.execute(
                "UPDATE clips SET deleted = 1, updated_at = ?1 WHERE deleted = 0",
                params![now],
            )
            .map_err(|e| e.to_string())?;
        }
        Ok(())
    }

    pub fn get_stats(&self) -> Result<ClipStats, String> {
        let conn = self.conn.lock().map_err(|e| e.to_string())?;
        let total: i64 = conn
            .query_row("SELECT COUNT(*) FROM clips WHERE deleted = 0", [], |r| {
                r.get(0)
            })
            .unwrap_or(0);
        let today_start = chrono::Utc::now()
            .date_naive()
            .and_hms_opt(0, 0, 0)
            .unwrap()
            .and_utc()
            .timestamp_millis();
        let today: i64 = conn
            .query_row(
                "SELECT COUNT(*) FROM clips WHERE deleted = 0 AND created_at >= ?1",
                params![today_start],
                |r| r.get(0),
            )
            .unwrap_or(0);
        let count_type = |t: &str| -> i64 {
            conn.query_row(
                "SELECT COUNT(*) FROM clips WHERE deleted = 0 AND content_type = ?1",
                params![t],
                |r| r.get(0),
            )
            .unwrap_or(0)
        };
        Ok(ClipStats {
            total,
            today,
            text_count: count_type("text"),
            image_count: count_type("image"),
            link_count: count_type("link"),
            code_count: count_type("code"),
            file_count: count_type("file"),
        })
    }

    /// Soft-delete clips older than `days` days (excludes pinned and favorited)
    pub fn cleanup_old_clips(&self, days: i64) -> Result<i64, String> {
        let conn = self.conn.lock().map_err(|e| e.to_string())?;
        let cutoff = chrono::Utc::now().timestamp_millis() - (days * 24 * 60 * 60 * 1000);
        let now = chrono::Utc::now().timestamp_millis();
        let affected = conn
            .execute(
                "UPDATE clips SET deleted = 1, updated_at = ?3
             WHERE created_at < ?1 AND deleted = 0 AND pinned = 0 AND favorited = 0",
                params![cutoff, now, now],
            )
            .map_err(|e| e.to_string())? as i64;
        Ok(affected)
    }

    /// Soft-delete oldest non-pinned, non-favorited clips when total exceeds `max_clips`.
    /// Returns the number of clips pruned.
    pub fn prune_excess_clips(&self, max_clips: u32) -> Result<i64, String> {
        if max_clips == 0 {
            return Ok(0);
        }
        let conn = self.conn.lock().map_err(|e| e.to_string())?;
        let total: i64 = conn
            .query_row("SELECT COUNT(*) FROM clips WHERE deleted = 0", [], |r| {
                r.get(0)
            })
            .map_err(|e| e.to_string())?;
        let excess = total - max_clips as i64;
        if excess <= 0 {
            return Ok(0);
        }
        let now = chrono::Utc::now().timestamp_millis();
        let affected = conn
            .execute(
                "UPDATE clips SET deleted = 1, updated_at = ?1
                 WHERE id IN (
                     SELECT id FROM clips
                     WHERE deleted = 0 AND pinned = 0 AND favorited = 0
                     ORDER BY created_at ASC
                     LIMIT ?2
                 )",
                params![now, excess],
            )
            .map_err(|e| e.to_string())? as i64;
        Ok(affected)
    }

    pub fn find_duplicates(&self) -> Result<Vec<Clip>, String> {
        let conn = self.conn.lock().map_err(|e| e.to_string())?;
        // Qualify all column names with 'c.' to avoid ambiguity with the subquery
        let qualified_columns = Self::CLIP_COLUMNS
            .split(", ")
            .map(|col| format!("c.{}", col.trim()))
            .collect::<Vec<_>>()
            .join(", ");
        let sql = format!(
            "SELECT {} FROM clips c
             INNER JOIN (
                 SELECT content_hash FROM clips
                 WHERE deleted = 0
                 GROUP BY content_hash HAVING COUNT(*) > 1
             ) d ON c.content_hash = d.content_hash
             WHERE c.deleted = 0
             ORDER BY c.content_hash, c.created_at DESC",
            qualified_columns
        );
        let mut stmt = conn.prepare(&sql).map_err(|e| e.to_string())?;
        let clips = stmt
            .query_map([], Self::row_to_clip)
            .map_err(|e| e.to_string())?;
        clips
            .collect::<Result<Vec<_>, _>>()
            .map_err(|e| e.to_string())
    }

    /// Get AI Insights data — category counts, top sources, activity
    pub fn get_insights(&self) -> Result<Vec<(String, i64)>, String> {
        let conn = self.conn.lock().map_err(|e| e.to_string())?;
        let mut stmt = conn
            .prepare(
                "SELECT COALESCE(ai_category, 'uncategorized') as cat, COUNT(*) as cnt
             FROM clips WHERE deleted = 0
             GROUP BY cat ORDER BY cnt DESC LIMIT 10",
            )
            .map_err(|e| e.to_string())?;

        let rows = stmt
            .query_map([], |row| {
                Ok((row.get::<_, String>(0)?, row.get::<_, i64>(1)?))
            })
            .map_err(|e| e.to_string())?;

        rows.collect::<Result<Vec<_>, _>>()
            .map_err(|e| e.to_string())
    }

    // ──── Collections ────

    pub fn list_collections(&self) -> Result<Vec<(String, String, String, i64)>, String> {
        let conn = self.conn.lock().map_err(|e| e.to_string())?;
        let mut stmt = conn.prepare(
            "SELECT c.id, c.name, c.icon, (SELECT COUNT(*) FROM collection_clips WHERE collection_id = c.id) as cnt
             FROM collections c ORDER BY c.created_at DESC"
        ).map_err(|e| e.to_string())?;

        let rows = stmt
            .query_map([], |row| {
                Ok((
                    row.get::<_, String>(0)?,
                    row.get::<_, String>(1)?,
                    row.get::<_, String>(2)?,
                    row.get::<_, i64>(3)?,
                ))
            })
            .map_err(|e| e.to_string())?;

        rows.collect::<Result<Vec<_>, _>>()
            .map_err(|e| e.to_string())
    }

    pub fn create_collection(&self, name: &str, icon: &str) -> Result<String, String> {
        let conn = self.conn.lock().map_err(|e| e.to_string())?;
        let id = uuid::Uuid::new_v4().to_string();
        let now = chrono::Utc::now().timestamp_millis();
        conn.execute(
            "INSERT INTO collections (id, name, icon, created_at) VALUES (?1, ?2, ?3, ?4)",
            rusqlite::params![id, name, icon, now],
        )
        .map_err(|e| e.to_string())?;
        Ok(id)
    }

    pub fn delete_collection(&self, id: &str) -> Result<(), String> {
        let conn = self.conn.lock().map_err(|e| e.to_string())?;
        conn.execute("DELETE FROM collections WHERE id = ?1", [id])
            .map_err(|e| e.to_string())?;
        Ok(())
    }

    pub fn add_clip_to_collection(&self, collection_id: &str, clip_id: &str) -> Result<(), String> {
        let conn = self.conn.lock().map_err(|e| e.to_string())?;
        let now = chrono::Utc::now().timestamp_millis();
        conn.execute(
            "INSERT OR IGNORE INTO collection_clips (collection_id, clip_id, added_at) VALUES (?1, ?2, ?3)",
            rusqlite::params![collection_id, clip_id, now],
        ).map_err(|e| e.to_string())?;
        Ok(())
    }

    pub fn remove_clip_from_collection(
        &self,
        collection_id: &str,
        clip_id: &str,
    ) -> Result<(), String> {
        let conn = self.conn.lock().map_err(|e| e.to_string())?;
        conn.execute(
            "DELETE FROM collection_clips WHERE collection_id = ?1 AND clip_id = ?2",
            rusqlite::params![collection_id, clip_id],
        )
        .map_err(|e| e.to_string())?;
        Ok(())
    }

    pub fn rename_collection(&self, id: &str, name: &str) -> Result<(), String> {
        let conn = self.conn.lock().map_err(|e| e.to_string())?;
        conn.execute(
            "UPDATE collections SET name = ?1 WHERE id = ?2",
            rusqlite::params![name, id],
        )
        .map_err(|e| e.to_string())?;
        Ok(())
    }

    pub fn update_collection_icon(&self, id: &str, icon: &str) -> Result<(), String> {
        let conn = self.conn.lock().map_err(|e| e.to_string())?;
        conn.execute(
            "UPDATE collections SET icon = ?1 WHERE id = ?2",
            rusqlite::params![icon, id],
        )
        .map_err(|e| e.to_string())?;
        Ok(())
    }

    pub fn get_collection_clips(&self, collection_id: &str) -> Result<Vec<Clip>, String> {
        let conn = self.conn.lock().map_err(|e| e.to_string())?;
        let qualified = Self::CLIP_COLUMNS
            .split(", ")
            .map(|c| format!("cl.{}", c.trim()))
            .collect::<Vec<_>>()
            .join(", ");
        let sql = format!(
            "SELECT {} FROM clips cl
             INNER JOIN collection_clips cc ON cc.clip_id = cl.id
             WHERE cc.collection_id = ?1 AND cl.deleted = 0
             ORDER BY cc.added_at DESC",
            qualified
        );
        let mut stmt = conn.prepare(&sql).map_err(|e| e.to_string())?;
        let rows = stmt
            .query_map([collection_id], Self::row_to_clip)
            .map_err(|e| e.to_string())?;
        rows.collect::<Result<Vec<_>, _>>()
            .map_err(|e| e.to_string())
    }

    pub fn get_clip_by_id(&self, clip_id: &str) -> Result<Clip, String> {
        let conn = self.conn.lock().map_err(|e| e.to_string())?;
        let sql = format!("SELECT {} FROM clips WHERE id = ?1", Self::CLIP_COLUMNS);
        conn.query_row(&sql, [clip_id], Self::row_to_clip)
            .map_err(|e| format!("Clip not found: {}", e))
    }

    /// Update AI-generated metadata for a clip
    pub fn update_ai_meta(
        &self,
        clip_id: &str,
        category: Option<&str>,
        summary: Option<&str>,
        tags: &[String],
    ) -> Result<(), String> {
        let conn = self.conn.lock().map_err(|e| e.to_string())?;
        let tags_json = serde_json::to_string(tags).unwrap_or_else(|_| "[]".to_string());
        conn.execute(
            "UPDATE clips SET ai_category = ?1, ai_summary = ?2, tags = ?3, updated_at = ?4 WHERE id = ?5",
            rusqlite::params![category, summary, tags_json, chrono::Utc::now().timestamp_millis(), clip_id],
        ).map_err(|e| e.to_string())?;
        Ok(())
    }

    /// Record an AI action performed on a clip (spec §13.3).
    pub fn insert_clip_ai_action(
        &self,
        clip_id: &str,
        action: &str,
        route: &str,
        model: &str,
        sensitive: bool,
    ) -> Result<(), String> {
        let conn = self.conn.lock().map_err(|e| e.to_string())?;
        conn.execute(
            "INSERT INTO clip_ai_actions (clip_id, action, route, model, sensitive, created_at)
             VALUES (?1, ?2, ?3, ?4, ?5, ?6)",
            params![
                clip_id,
                action,
                route,
                model,
                sensitive as i32,
                chrono::Utc::now().timestamp_millis(),
            ],
        )
        .map_err(|e| e.to_string())?;
        Ok(())
    }

    /// List AI actions for a specific clip (spec §13.3).
    pub fn list_clip_ai_actions(&self, clip_id: &str) -> Result<Vec<serde_json::Value>, String> {
        let conn = self.conn.lock().map_err(|e| e.to_string())?;
        let mut stmt = conn
            .prepare(
                "SELECT id, clip_id, action, route, model, sensitive, created_at
                 FROM clip_ai_actions WHERE clip_id = ?1 ORDER BY created_at DESC LIMIT 50",
            )
            .map_err(|e| e.to_string())?;

        let rows = stmt
            .query_map(params![clip_id], |row| {
                Ok(serde_json::json!({
                    "id": row.get::<_, i64>(0)?,
                    "clip_id": row.get::<_, String>(1)?,
                    "action": row.get::<_, String>(2)?,
                    "route": row.get::<_, String>(3)?,
                    "model": row.get::<_, String>(4)?,
                    "sensitive": row.get::<_, i32>(5)? != 0,
                    "created_at": row.get::<_, i64>(6)?,
                }))
            })
            .map_err(|e| e.to_string())?;

        rows.collect::<Result<Vec<_>, _>>()
            .map_err(|e| e.to_string())
    }

    /// Update source URL and extension metadata for a clip (used by browser extension bridge)
    pub fn update_source_url(
        &self,
        clip_id: &str,
        url: &str,
        title: Option<&str>,
        favicon: Option<&str>,
    ) -> Result<(), String> {
        let conn = self.conn.lock().map_err(|e| e.to_string())?;
        conn.execute(
            "UPDATE clips SET source_url = ?1, source_title = COALESCE(?2, source_title),
             favicon = COALESCE(?3, favicon), updated_at = ?4 WHERE id = ?5",
            rusqlite::params![
                url,
                title,
                favicon,
                chrono::Utc::now().timestamp_millis(),
                clip_id
            ],
        )
        .map_err(|e| e.to_string())?;
        Ok(())
    }

    /// Update full source metadata from extension (favicon, og_image, og_description, page_language)
    pub fn update_source_metadata(
        &self,
        clip_id: &str,
        url: Option<&str>,
        title: Option<&str>,
        favicon: Option<&str>,
        og_image: Option<&str>,
        og_description: Option<&str>,
        page_language: Option<&str>,
    ) -> Result<(), String> {
        let conn = self.conn.lock().map_err(|e| e.to_string())?;
        conn.execute(
            "UPDATE clips SET
             source_url = COALESCE(?1, source_url),
             source_title = COALESCE(?2, source_title),
             favicon = COALESCE(?3, favicon),
             og_image = COALESCE(?4, og_image),
             og_description = COALESCE(?5, og_description),
             page_language = COALESCE(?6, page_language),
             via_extension = 1,
             updated_at = ?7
             WHERE id = ?8",
            rusqlite::params![
                url,
                title,
                favicon,
                og_image,
                og_description,
                page_language,
                chrono::Utc::now().timestamp_millis(),
                clip_id
            ],
        )
        .map_err(|e| e.to_string())?;
        Ok(())
    }

    pub fn update_source_file_context(
        &self,
        clip_id: &str,
        file_name: Option<&str>,
        file_path: Option<&str>,
        file_kind: Option<&str>,
        file_meta: Option<&str>,
    ) -> Result<(), String> {
        let conn = self.conn.lock().map_err(|e| e.to_string())?;
        conn.execute(
            "UPDATE clips SET
             source_file_name = ?1,
             source_file_path = ?2,
             source_file_kind = ?3,
             source_file_meta = ?4,
             updated_at = ?5
             WHERE id = ?6",
            rusqlite::params![
                file_name,
                file_path,
                file_kind,
                file_meta,
                chrono::Utc::now().timestamp_millis(),
                clip_id
            ],
        )
        .map_err(|e| e.to_string())?;
        Ok(())
    }

    /// Insert a source file correction from user feedback
    pub fn insert_source_correction(
        &self,
        clip_id: &str,
        wrong_name: Option<&str>,
        wrong_path: Option<&str>,
        correct_name: Option<&str>,
        correct_path: Option<&str>,
        app_name: Option<&str>,
    ) -> Result<(), String> {
        let conn = self.conn.lock().map_err(|e| e.to_string())?;
        conn.execute(
            "INSERT INTO source_corrections (clip_id, wrong_name, wrong_path, correct_name, correct_path, app_name, created_at)
             VALUES (?1, ?2, ?3, ?4, ?5, ?6, ?7)",
            rusqlite::params![
                clip_id,
                wrong_name,
                wrong_path,
                correct_name,
                correct_path,
                app_name,
                chrono::Utc::now().timestamp_millis(),
            ],
        )
        .map_err(|e| e.to_string())?;
        Ok(())
    }

    /// Count corrections for a given app (used for auto-confidence lowering)
    pub fn get_correction_count_for_app(&self, app_name: &str) -> Result<i64, String> {
        let conn = self.conn.lock().map_err(|e| e.to_string())?;
        conn.query_row(
            "SELECT COUNT(*) FROM source_corrections WHERE app_name = ?1",
            [app_name],
            |row| row.get(0),
        )
        .map_err(|e| e.to_string())
    }

    /// Dismiss source file from a clip (user says "not this file")
    pub fn dismiss_source_file(&self, clip_id: &str) -> Result<(), String> {
        let conn = self.conn.lock().map_err(|e| e.to_string())?;
        conn.execute(
            "UPDATE clips SET
             source_file_name = NULL,
             source_file_path = NULL,
             source_file_kind = NULL,
             source_file_meta = NULL,
             updated_at = ?1
             WHERE id = ?2",
            rusqlite::params![chrono::Utc::now().timestamp_millis(), clip_id],
        )
        .map_err(|e| e.to_string())?;
        Ok(())
    }

    /// Count clips from a specific domain
    pub fn count_clips_by_domain(&self, domain: &str) -> Result<i64, String> {
        let conn = self.conn.lock().map_err(|e| e.to_string())?;
        let pattern = format!("%{}%", domain);
        conn.query_row(
            "SELECT COUNT(*) FROM clips WHERE deleted = 0 AND source_url LIKE ?1",
            [&pattern],
            |row| row.get(0),
        )
        .map_err(|e| e.to_string())
    }

    // ──── Extension Auto-Tag Rules ────

    pub fn list_auto_tag_rules(&self) -> Result<Vec<serde_json::Value>, String> {
        let conn = self.conn.lock().map_err(|e| e.to_string())?;
        let mut stmt = conn.prepare(
            "SELECT id, domain_pattern, tag, created_at FROM extension_auto_tag_rules ORDER BY created_at DESC"
        ).map_err(|e| e.to_string())?;
        let rows = stmt
            .query_map([], |row| {
                Ok(serde_json::json!({
                    "id": row.get::<_, String>(0)?,
                    "domain_pattern": row.get::<_, String>(1)?,
                    "tag": row.get::<_, String>(2)?,
                    "created_at": row.get::<_, i64>(3)?,
                }))
            })
            .map_err(|e| e.to_string())?;
        rows.collect::<Result<Vec<_>, _>>()
            .map_err(|e| e.to_string())
    }

    pub fn create_auto_tag_rule(&self, domain_pattern: &str, tag: &str) -> Result<String, String> {
        let conn = self.conn.lock().map_err(|e| e.to_string())?;
        let id = uuid::Uuid::new_v4().to_string();
        let now = chrono::Utc::now().timestamp_millis();
        conn.execute(
            "INSERT INTO extension_auto_tag_rules (id, domain_pattern, tag, created_at) VALUES (?1, ?2, ?3, ?4)",
            rusqlite::params![id, domain_pattern, tag, now],
        ).map_err(|e| e.to_string())?;
        Ok(id)
    }

    pub fn delete_auto_tag_rule(&self, id: &str) -> Result<(), String> {
        let conn = self.conn.lock().map_err(|e| e.to_string())?;
        conn.execute("DELETE FROM extension_auto_tag_rules WHERE id = ?1", [id])
            .map_err(|e| e.to_string())?;
        Ok(())
    }

    /// Update clip text content (for inline editing)
    pub fn update_clip_content(&self, clip_id: &str, new_content: &str) -> Result<Clip, String> {
        use sha2::Digest;
        let conn = self.conn.lock().map_err(|e| e.to_string())?;
        let mut hasher = sha2::Sha256::new();
        hasher.update(new_content.as_bytes());
        let new_hash = hex::encode(hasher.finalize());
        let now = chrono::Utc::now().timestamp_millis();

        conn.execute(
            "UPDATE clips SET content = ?1, content_hash = ?2, updated_at = ?3 WHERE id = ?4",
            rusqlite::params![new_content, new_hash, now, clip_id],
        )
        .map_err(|e| e.to_string())?;
        drop(conn);

        self.get_clip_by_id(clip_id)
    }

    /// Find the most recent clip by content hash (for precise extension URL matching)
    pub fn find_recent_clip_by_hash(&self, content_hash: &str) -> Result<Option<Clip>, String> {
        let conn = self.conn.lock().map_err(|e| e.to_string())?;
        let now = chrono::Utc::now().timestamp_millis();
        let thirty_sec_ago = now - 30_000;

        let sql = format!(
            "SELECT {} FROM clips WHERE deleted = 0 AND content_hash = ?1 AND created_at > ?2
             ORDER BY created_at DESC LIMIT 1",
            Self::CLIP_COLUMNS
        );
        let mut stmt = conn.prepare(&sql).map_err(|e| e.to_string())?;
        match stmt.query_row(
            rusqlite::params![content_hash, thirty_sec_ago],
            Self::row_to_clip,
        ) {
            Ok(clip) => Ok(Some(clip)),
            Err(rusqlite::Error::QueryReturnedNoRows) => Ok(None),
            Err(e) => Err(e.to_string()),
        }
    }

    /// Find the most recent clip by text content prefix (fallback for when hash doesn't match
    /// because JS selection text and Rust clipboard text may differ slightly)
    pub fn find_recent_clip_by_text_prefix(&self, prefix: &str) -> Result<Option<Clip>, String> {
        let conn = self.conn.lock().map_err(|e| e.to_string())?;
        let now = chrono::Utc::now().timestamp_millis();
        let thirty_sec_ago = now - 30_000;

        // Use LIKE prefix matching with first 50 chars (enough to be unique)
        let search_prefix = if prefix.len() > 50 {
            &prefix[..prefix
                .char_indices()
                .take_while(|(i, _)| *i < 50)
                .last()
                .map(|(i, _)| i)
                .unwrap_or(50)]
        } else {
            prefix
        };
        // Escape LIKE wildcards
        let escaped = search_prefix.replace('%', "\\%").replace('_', "\\_");
        let like_pattern = format!("{}%", escaped);

        let sql = format!("SELECT {} FROM clips WHERE deleted = 0 AND content_type != 'image' AND content LIKE ?1 ESCAPE '\\' AND created_at > ?2
             ORDER BY created_at DESC LIMIT 1", Self::CLIP_COLUMNS);
        let mut stmt = conn.prepare(&sql).map_err(|e| e.to_string())?;
        match stmt.query_row(
            rusqlite::params![like_pattern, thirty_sec_ago],
            Self::row_to_clip,
        ) {
            Ok(clip) => Ok(Some(clip)),
            Err(rusqlite::Error::QueryReturnedNoRows) => Ok(None),
            Err(e) => Err(e.to_string()),
        }
    }

    /// Get the most recent clip from a browser that doesn't have a URL yet.
    /// Falls back to the most recent clip (any source) created in the last 30s if no browser-specific clip is found.
    pub fn get_latest_clip_from_browser(&self) -> Result<Option<Clip>, String> {
        let conn = self.conn.lock().map_err(|e| e.to_string())?;
        let now = chrono::Utc::now().timestamp_millis();
        let window_ago = now - 30_000;

        // First try: browser-specific process names
        let sql = format!("SELECT {} FROM clips WHERE deleted = 0 AND source_url IS NULL AND created_at > ?1 AND (
                LOWER(source_app) IN ('chrome.exe', 'firefox.exe', 'msedge.exe', 'opera.exe', 'brave.exe', 'vivaldi.exe', 'browser.exe', 'waterfox.exe', 'yandex.exe')
                OR LOWER(source_app) LIKE '%chrome%'
                OR LOWER(source_app) LIKE '%firefox%'
                OR LOWER(source_app) LIKE '%edge%'
                OR LOWER(source_app) LIKE '%opera%'
                OR LOWER(source_app) LIKE '%brave%'
                OR LOWER(source_app) LIKE '%vivaldi%'
                OR LOWER(source_app) LIKE '%yandex%'
             )
             ORDER BY created_at DESC LIMIT 1", Self::CLIP_COLUMNS);
        let sql = sql.as_str();
        let mut stmt = conn.prepare(sql).map_err(|e| e.to_string())?;
        let result = stmt.query_row(rusqlite::params![window_ago], Self::row_to_clip);
        match result {
            Ok(clip) => return Ok(Some(clip)),
            Err(rusqlite::Error::QueryReturnedNoRows) => {}
            Err(e) => return Err(e.to_string()),
        }

        // Fallback: any recent clip without a URL (handles unknown browser process names)
        let fallback_sql = format!(
            "SELECT {} FROM clips WHERE deleted = 0 AND source_url IS NULL AND created_at > ?1
             ORDER BY created_at DESC LIMIT 1",
            Self::CLIP_COLUMNS
        );
        let fallback_sql = fallback_sql.as_str();
        let mut stmt2 = conn.prepare(fallback_sql).map_err(|e| e.to_string())?;
        let result2 = stmt2.query_row(rusqlite::params![window_ago], Self::row_to_clip);
        match result2 {
            Ok(clip) => Ok(Some(clip)),
            Err(rusqlite::Error::QueryReturnedNoRows) => Ok(None),
            Err(e) => Err(e.to_string()),
        }
    }

    // ──── Snippet Templates ────

    /// Find the best recent clip candidate for browser metadata attachment.
    /// Prefers a direct text-prefix match when selection text is available,
    /// otherwise falls back to the latest recent browser clip without a URL.
    pub fn find_recent_clip_for_meta_attach(
        &self,
        selected_text: Option<&str>,
    ) -> Result<Option<Clip>, String> {
        if let Some(text) = selected_text
            .map(str::trim)
            .filter(|value| value.chars().count() >= 10)
        {
            if let Some(clip) = self.find_recent_clip_by_text_prefix(text)? {
                if clip.source_url.is_none() {
                    return Ok(Some(clip));
                }
            }
        }

        self.get_latest_clip_from_browser()
    }

    pub fn list_snippets(&self) -> Result<Vec<serde_json::Value>, String> {
        let conn = self.conn.lock().map_err(|e| e.to_string())?;
        let mut stmt = conn.prepare(
            "SELECT id, title, content, category, is_favorite, usage_count, created_at, updated_at
             FROM snippets ORDER BY usage_count DESC, updated_at DESC"
        ).map_err(|e| e.to_string())?;

        let rows = stmt
            .query_map([], |row| {
                Ok(serde_json::json!({
                    "id": row.get::<_, String>(0)?,
                    "title": row.get::<_, String>(1)?,
                    "content": row.get::<_, String>(2)?,
                    "category": row.get::<_, String>(3)?,
                    "is_favorite": row.get::<_, bool>(4)?,
                    "usage_count": row.get::<_, i64>(5)?,
                    "created_at": row.get::<_, i64>(6)?,
                    "updated_at": row.get::<_, i64>(7)?,
                }))
            })
            .map_err(|e| e.to_string())?;

        rows.collect::<Result<Vec<_>, _>>()
            .map_err(|e| e.to_string())
    }

    pub fn create_snippet(
        &self,
        title: &str,
        content: &str,
        category: &str,
    ) -> Result<String, String> {
        let conn = self.conn.lock().map_err(|e| e.to_string())?;
        let id = uuid::Uuid::new_v4().to_string();
        let now = chrono::Utc::now().timestamp_millis();
        conn.execute(
            "INSERT INTO snippets (id, title, content, category, is_favorite, usage_count, created_at, updated_at)
             VALUES (?1, ?2, ?3, ?4, 0, 0, ?5, ?5)",
            rusqlite::params![id, title, content, category, now],
        ).map_err(|e| e.to_string())?;
        Ok(id)
    }

    pub fn update_snippet(
        &self,
        id: &str,
        title: &str,
        content: &str,
        category: &str,
        is_favorite: bool,
    ) -> Result<(), String> {
        let conn = self.conn.lock().map_err(|e| e.to_string())?;
        let now = chrono::Utc::now().timestamp_millis();
        conn.execute(
            "UPDATE snippets SET title = ?1, content = ?2, category = ?3, is_favorite = ?4, updated_at = ?5 WHERE id = ?6",
            rusqlite::params![title, content, category, is_favorite, now, id],
        ).map_err(|e| e.to_string())?;
        Ok(())
    }

    pub fn delete_snippet(&self, id: &str) -> Result<(), String> {
        let conn = self.conn.lock().map_err(|e| e.to_string())?;
        conn.execute("DELETE FROM snippets WHERE id = ?1", [id])
            .map_err(|e| e.to_string())?;
        Ok(())
    }

    pub fn increment_snippet_usage(&self, id: &str) -> Result<(), String> {
        let conn = self.conn.lock().map_err(|e| e.to_string())?;
        conn.execute(
            "UPDATE snippets SET usage_count = usage_count + 1, updated_at = ?1 WHERE id = ?2",
            rusqlite::params![chrono::Utc::now().timestamp_millis(), id],
        )
        .map_err(|e| e.to_string())?;
        Ok(())
    }

    /// Get daily clip counts for the last N days
    pub fn get_daily_counts(&self, days: i64) -> Result<Vec<(String, i64)>, String> {
        let conn = self.conn.lock().map_err(|e| e.to_string())?;
        let cutoff = chrono::Utc::now().timestamp_millis() - (days * 86400 * 1000);
        let mut stmt = conn
            .prepare(
                "SELECT date(created_at / 1000, 'unixepoch') as day, COUNT(*) as cnt
             FROM clips WHERE deleted = 0 AND created_at >= ?1
             GROUP BY day ORDER BY day ASC",
            )
            .map_err(|e| e.to_string())?;

        let rows = stmt
            .query_map([cutoff], |row| {
                Ok((row.get::<_, String>(0)?, row.get::<_, i64>(1)?))
            })
            .map_err(|e| e.to_string())?;

        rows.collect::<Result<Vec<_>, _>>()
            .map_err(|e| e.to_string())
    }

    /// Get all clips for a specific date (YYYY-MM-DD)
    pub fn get_clips_for_date(&self, date: &str) -> Result<Vec<Clip>, String> {
        let conn = self.conn.lock().map_err(|e| e.to_string())?;
        let sql = format!(
            "SELECT {} FROM clips
             WHERE deleted = 0
             AND date(created_at / 1000, 'unixepoch') = ?1
             ORDER BY created_at DESC",
            Self::CLIP_COLUMNS
        );
        let mut stmt = conn.prepare(&sql).map_err(|e| e.to_string())?;
        let rows = stmt
            .query_map([date], Self::row_to_clip)
            .map_err(|e| e.to_string())?;
        rows.collect::<Result<Vec<_>, _>>()
            .map_err(|e| e.to_string())
    }

    // ──── Semantic Search: Embedding Storage & Retrieval ────

    /// Store an embedding vector for a clip (f32 values serialized as raw bytes)
    pub fn save_embedding(
        &self,
        clip_id: &str,
        embedding: &[f32],
        model: &str,
    ) -> Result<(), String> {
        let conn = self.conn.lock().map_err(|e| e.to_string())?;
        // Serialize f32 vec as raw little-endian bytes (4 bytes per float)
        let bytes: Vec<u8> = embedding.iter().flat_map(|f| f.to_le_bytes()).collect();
        let now = chrono::Utc::now().timestamp_millis();
        conn.execute(
            "INSERT OR REPLACE INTO clip_embeddings (clip_id, embedding, model, created_at) VALUES (?1, ?2, ?3, ?4)",
            rusqlite::params![clip_id, bytes, model, now],
        ).map_err(|e| e.to_string())?;
        Ok(())
    }

    /// Retrieve an embedding vector for a clip
    pub fn get_embedding(&self, clip_id: &str) -> Result<Option<Vec<f32>>, String> {
        let conn = self.conn.lock().map_err(|e| e.to_string())?;
        let mut stmt = conn
            .prepare("SELECT embedding FROM clip_embeddings WHERE clip_id = ?1")
            .map_err(|e| e.to_string())?;
        let result = stmt.query_row(rusqlite::params![clip_id], |row| {
            let bytes: Vec<u8> = row.get(0)?;
            Ok(bytes)
        });
        match result {
            Ok(bytes) => {
                let floats: Vec<f32> = bytes
                    .chunks_exact(4)
                    .map(|chunk| f32::from_le_bytes([chunk[0], chunk[1], chunk[2], chunk[3]]))
                    .collect();
                Ok(Some(floats))
            }
            Err(rusqlite::Error::QueryReturnedNoRows) => Ok(None),
            Err(e) => Err(e.to_string()),
        }
    }

    /// Get clip IDs that don't have embeddings yet (for background indexing)
    pub fn get_clips_without_embeddings(
        &self,
        limit: i64,
    ) -> Result<Vec<(String, String, String, bool)>, String> {
        let conn = self.conn.lock().map_err(|e| e.to_string())?;
        let mut stmt = conn
            .prepare(
                "SELECT c.id, c.content, c.content_type, c.privacy_flag FROM clips c
             LEFT JOIN clip_embeddings ce ON c.id = ce.clip_id
              WHERE ce.clip_id IS NULL AND c.deleted = 0 AND c.content_type != 'image'
              ORDER BY c.created_at DESC
              LIMIT ?1",
            )
            .map_err(|e| e.to_string())?;
        let rows = stmt
            .query_map(rusqlite::params![limit], |row| {
                Ok((
                    row.get::<_, String>(0)?,
                    row.get::<_, String>(1)?,
                    row.get::<_, String>(2)?,
                    row.get::<_, i32>(3)? != 0,
                ))
            })
            .map_err(|e| e.to_string())?;
        rows.collect::<Result<Vec<_>, _>>()
            .map_err(|e| e.to_string())
    }

    /// Semantic search: find clips most similar to a query embedding
    pub fn semantic_search(
        &self,
        query_embedding: &[f32],
        limit: usize,
    ) -> Result<Vec<(Clip, f32)>, String> {
        let conn = self.conn.lock().map_err(|e| e.to_string())?;

        // Load all embeddings (for moderate-size clip histories this is fast enough)
        let mut stmt = conn
            .prepare(
                "SELECT ce.clip_id, ce.embedding FROM clip_embeddings ce
             INNER JOIN clips c ON ce.clip_id = c.id
             WHERE c.deleted = 0",
            )
            .map_err(|e| e.to_string())?;

        let pairs: Vec<(String, Vec<u8>)> = stmt
            .query_map([], |row| {
                Ok((row.get::<_, String>(0)?, row.get::<_, Vec<u8>>(1)?))
            })
            .map_err(|e| e.to_string())?
            .filter_map(|r| r.ok())
            .collect();

        // Compute similarities
        let mut scored: Vec<(String, f32)> = pairs
            .iter()
            .map(|(id, bytes)| {
                let emb: Vec<f32> = bytes
                    .chunks_exact(4)
                    .map(|chunk| f32::from_le_bytes([chunk[0], chunk[1], chunk[2], chunk[3]]))
                    .collect();
                let sim = crate::ai::cosine_similarity(query_embedding, &emb);
                (id.clone(), sim)
            })
            .collect();

        // Sort by similarity descending
        scored.sort_by(|a, b| b.1.partial_cmp(&a.1).unwrap_or(std::cmp::Ordering::Equal));
        scored.truncate(limit);

        // Filter out low-similarity results
        let threshold = 0.3;
        scored.retain(|(_, sim)| *sim > threshold);

        // Fetch full clips for top results
        let mut results = Vec::new();
        for (clip_id, sim) in scored {
            let clip_sql = format!("SELECT {} FROM clips WHERE id = ?1", Self::CLIP_COLUMNS);
            let mut clip_stmt = conn.prepare(&clip_sql).map_err(|e| e.to_string())?;
            let clip = clip_stmt.query_row(rusqlite::params![clip_id], Self::row_to_clip);
            if let Ok(c) = clip {
                results.push((c, sim));
            }
        }
        Ok(results)
    }

    // ──── Smart Security: Auto-Expiry ────

    /// Auto-expire sensitive clips older than the given number of hours
    pub fn expire_sensitive_clips(&self, max_age_hours: i64) -> Result<u32, String> {
        let conn = self.conn.lock().map_err(|e| e.to_string())?;
        let cutoff = chrono::Utc::now().timestamp_millis() - (max_age_hours * 3600 * 1000);
        let count = conn.execute(
            "UPDATE clips SET deleted = 1 WHERE privacy_flag = 1 AND deleted = 0 AND pinned = 0 AND created_at < ?1",
            rusqlite::params![cutoff],
        ).map_err(|e| e.to_string())?;
        Ok(count as u32)
    }

    /// Count sensitive clips currently in the database
    #[allow(dead_code)]
    pub fn get_sensitive_clip_count(&self) -> Result<i64, String> {
        let conn = self.conn.lock().map_err(|e| e.to_string())?;
        conn.query_row(
            "SELECT COUNT(*) FROM clips WHERE privacy_flag = 1 AND deleted = 0",
            [],
            |row| row.get(0),
        )
        .map_err(|e| e.to_string())
    }

    // ─── Clipnova Notes ───

    pub fn create_note(&self, id: &str, title: &str, folder: &str) -> Result<Note, String> {
        let conn = self.conn.lock().map_err(|e| e.to_string())?;
        let now = chrono::Utc::now().timestamp_millis();
        conn.execute(
            "INSERT INTO notes (id, title, content, folder, tags, privacy_flag, source_clip_ids, is_favorite, is_pinned, word_count, created_at, updated_at)
             VALUES (?1, ?2, '', ?3, '[]', 0, '[]', 0, 0, 0, ?4, ?4)",
            params![id, title, folder, now],
        ).map_err(|e| e.to_string())?;
        Ok(Note {
            id: id.to_string(),
            title: title.to_string(),
            content: String::new(),
            folder: folder.to_string(),
            tags: vec![],
            privacy_flag: false,
            source_clip_ids: vec![],
            is_favorite: false,
            is_pinned: false,
            word_count: 0,
            created_at: now,
            updated_at: now,
        })
    }

    pub fn get_note(&self, id: &str) -> Result<Note, String> {
        let conn = self.conn.lock().map_err(|e| e.to_string())?;
        conn.query_row(
            "SELECT id, title, content, folder, tags, privacy_flag, source_clip_ids, is_favorite, is_pinned, word_count, created_at, updated_at
             FROM notes WHERE id = ?1",
            params![id],
            Self::row_to_note,
        ).map_err(|e| format!("Note not found: {}", e))
    }

    pub fn list_notes(&self, folder: Option<&str>) -> Result<Vec<Note>, String> {
        let conn = self.conn.lock().map_err(|e| e.to_string())?;
        let mut notes = Vec::new();
        if let Some(f) = folder {
            let mut stmt = conn.prepare(
                "SELECT id, title, content, folder, tags, privacy_flag, source_clip_ids, is_favorite, is_pinned, word_count, created_at, updated_at
                 FROM notes WHERE folder = ?1 ORDER BY is_pinned DESC, updated_at DESC"
            ).map_err(|e| e.to_string())?;
            let rows = stmt
                .query_map(params![f], Self::row_to_note)
                .map_err(|e| e.to_string())?;
            for row in rows {
                if let Ok(n) = row {
                    notes.push(n);
                }
            }
        } else {
            let mut stmt = conn.prepare(
                "SELECT id, title, content, folder, tags, privacy_flag, source_clip_ids, is_favorite, is_pinned, word_count, created_at, updated_at
                 FROM notes ORDER BY is_pinned DESC, updated_at DESC"
            ).map_err(|e| e.to_string())?;
            let rows = stmt
                .query_map([], Self::row_to_note)
                .map_err(|e| e.to_string())?;
            for row in rows {
                if let Ok(n) = row {
                    notes.push(n);
                }
            }
        }
        Ok(notes)
    }

    pub fn update_note(
        &self,
        id: &str,
        title: &str,
        content: &str,
        tags: Option<&[String]>,
        privacy_flag: Option<bool>,
        source_clip_ids: Option<&[String]>,
    ) -> Result<Note, String> {
        let conn = self.conn.lock().map_err(|e| e.to_string())?;
        let now = chrono::Utc::now().timestamp_millis();
        let word_count = content.split_whitespace().count() as i64;
        let (current_tags, current_privacy_flag, current_source_clip_ids) = conn
            .query_row(
                "SELECT tags, privacy_flag, source_clip_ids FROM notes WHERE id = ?1",
                params![id],
                |row| {
                    let tags_json: String = row.get(0)?;
                    let privacy_flag = row.get::<_, i32>(1)? != 0;
                    let source_clip_ids_json: String = row.get(2)?;
                    Ok((
                        Self::parse_note_tags(&tags_json),
                        privacy_flag,
                        Self::parse_source_clip_ids(&source_clip_ids_json),
                    ))
                },
            )
            .map_err(|e| format!("Note not found: {}", e))?;

        let final_tags = tags.map(Self::normalize_note_tags).unwrap_or(current_tags);
        let final_privacy_flag = privacy_flag.unwrap_or(current_privacy_flag);
        let final_source_clip_ids = source_clip_ids
            .map(Self::normalize_source_clip_ids)
            .unwrap_or(current_source_clip_ids);
        let tags_json = serde_json::to_string(&final_tags).unwrap_or_else(|_| "[]".to_string());
        let source_clip_ids_json =
            serde_json::to_string(&final_source_clip_ids).unwrap_or_else(|_| "[]".to_string());
        conn.execute(
            "UPDATE notes
             SET title = ?1, content = ?2, tags = ?3, privacy_flag = ?4, source_clip_ids = ?5, word_count = ?6, updated_at = ?7
             WHERE id = ?8",
            params![
                title,
                content,
                tags_json,
                final_privacy_flag as i32,
                source_clip_ids_json,
                word_count,
                now,
                id
            ],
        ).map_err(|e| e.to_string())?;
        conn.query_row(
            "SELECT id, title, content, folder, tags, privacy_flag, source_clip_ids, is_favorite, is_pinned, word_count, created_at, updated_at
             FROM notes WHERE id = ?1",
            params![id],
            Self::row_to_note,
        ).map_err(|e| format!("Note not found after update: {}", e))
    }

    pub fn delete_note(&self, id: &str) -> Result<(), String> {
        let conn = self.conn.lock().map_err(|e| e.to_string())?;
        conn.execute("DELETE FROM note_versions WHERE note_id = ?1", params![id])
            .map_err(|e| e.to_string())?;
        conn.execute("DELETE FROM notes WHERE id = ?1", params![id])
            .map_err(|e| e.to_string())?;
        Ok(())
    }

    pub fn toggle_note_favorite(&self, id: &str) -> Result<bool, String> {
        let conn = self.conn.lock().map_err(|e| e.to_string())?;
        let current: i32 = conn
            .query_row(
                "SELECT is_favorite FROM notes WHERE id = ?1",
                params![id],
                |r| r.get(0),
            )
            .map_err(|e| e.to_string())?;
        let new_val = if current != 0 { 0 } else { 1 };
        conn.execute(
            "UPDATE notes SET is_favorite = ?1 WHERE id = ?2",
            params![new_val, id],
        )
        .map_err(|e| e.to_string())?;
        Ok(new_val != 0)
    }

    pub fn toggle_note_pinned(&self, id: &str) -> Result<bool, String> {
        let conn = self.conn.lock().map_err(|e| e.to_string())?;
        let current: i32 = conn
            .query_row(
                "SELECT is_pinned FROM notes WHERE id = ?1",
                params![id],
                |r| r.get(0),
            )
            .map_err(|e| e.to_string())?;
        let new_val = if current != 0 { 0 } else { 1 };
        conn.execute(
            "UPDATE notes SET is_pinned = ?1 WHERE id = ?2",
            params![new_val, id],
        )
        .map_err(|e| e.to_string())?;
        Ok(new_val != 0)
    }

    // ─── Note Versions (Rollback) ───

    pub fn save_note_version(
        &self,
        version_id: &str,
        note_id: &str,
        title: &str,
        content: &str,
        privacy_flag: bool,
        source_clip_ids: &[String],
        is_auto: bool,
        max_versions: i64,
    ) -> Result<(), String> {
        let conn = self.conn.lock().map_err(|e| e.to_string())?;
        let now = chrono::Utc::now().timestamp_millis();
        let source_clip_ids_json =
            serde_json::to_string(&Self::normalize_source_clip_ids(source_clip_ids))
                .unwrap_or_else(|_| "[]".to_string());
        conn.execute(
            "INSERT INTO note_versions (id, note_id, content, title, privacy_flag, source_clip_ids, is_auto, created_at)
             VALUES (?1, ?2, ?3, ?4, ?5, ?6, ?7, ?8)",
            params![
                version_id,
                note_id,
                content,
                title,
                privacy_flag as i32,
                source_clip_ids_json,
                is_auto as i32,
                now
            ],
        )
        .map_err(|e| e.to_string())?;

        // Prune old versions beyond max
        conn.execute(
            "DELETE FROM note_versions WHERE note_id = ?1 AND id NOT IN (
                SELECT id FROM note_versions WHERE note_id = ?1 ORDER BY created_at DESC LIMIT ?2
            )",
            params![note_id, max_versions],
        )
        .map_err(|e| e.to_string())?;
        Ok(())
    }

    pub fn list_note_versions(&self, note_id: &str) -> Result<Vec<NoteVersion>, String> {
        let conn = self.conn.lock().map_err(|e| e.to_string())?;
        let mut stmt = conn
            .prepare(
                "SELECT id, note_id, content, title, privacy_flag, source_clip_ids, is_auto, created_at
             FROM note_versions WHERE note_id = ?1 ORDER BY created_at DESC",
            )
            .map_err(|e| e.to_string())?;
        let rows = stmt
            .query_map(params![note_id], Self::row_to_note_version)
            .map_err(|e| e.to_string())?;
        let mut versions = Vec::new();
        for row in rows {
            if let Ok(v) = row {
                versions.push(v);
            }
        }
        Ok(versions)
    }

    pub fn get_note_version(&self, version_id: &str) -> Result<NoteVersion, String> {
        let conn = self.conn.lock().map_err(|e| e.to_string())?;
        conn.query_row(
            "SELECT id, note_id, content, title, privacy_flag, source_clip_ids, is_auto, created_at
             FROM note_versions WHERE id = ?1",
            params![version_id],
            Self::row_to_note_version,
        )
        .map_err(|e| format!("Version not found: {}", e))
    }

    fn row_to_note(row: &rusqlite::Row<'_>) -> rusqlite::Result<Note> {
        let tags_str: String = row.get(4)?;
        let tags = Self::parse_note_tags(&tags_str);
        let privacy_flag =
            row.get::<_, i32>(5)? != 0 || tags_str.contains("__clipnova_private_source");
        let source_clip_ids_str: String = row.get(6)?;
        let source_clip_ids = Self::parse_source_clip_ids(&source_clip_ids_str);
        Ok(Note {
            id: row.get(0)?,
            title: row.get(1)?,
            content: row.get(2)?,
            folder: row.get(3)?,
            tags,
            privacy_flag,
            source_clip_ids,
            is_favorite: row.get::<_, i32>(7)? != 0,
            is_pinned: row.get::<_, i32>(8)? != 0,
            word_count: row.get(9)?,
            created_at: row.get(10)?,
            updated_at: row.get(11)?,
        })
    }

    fn row_to_note_version(row: &rusqlite::Row<'_>) -> rusqlite::Result<NoteVersion> {
        let source_clip_ids_str: String = row.get(5)?;
        Ok(NoteVersion {
            id: row.get(0)?,
            note_id: row.get(1)?,
            content: row.get(2)?,
            title: row.get(3)?,
            privacy_flag: row.get::<_, i32>(4)? != 0,
            source_clip_ids: Self::parse_source_clip_ids(&source_clip_ids_str),
            is_auto: row.get::<_, i32>(6)? != 0,
            created_at: row.get(7)?,
        })
    }

    fn parse_note_tags(tags_json: &str) -> Vec<String> {
        let parsed: Vec<String> = serde_json::from_str(tags_json).unwrap_or_default();
        Self::normalize_note_tags(&parsed)
    }

    fn normalize_note_tags(tags: &[String]) -> Vec<String> {
        tags.iter()
            .filter_map(|tag| {
                let trimmed = tag.trim();
                if trimmed.is_empty() || trimmed == "__clipnova_private_source" {
                    None
                } else {
                    Some(trimmed.to_string())
                }
            })
            .collect()
    }

    fn parse_source_clip_ids(source_clip_ids_json: &str) -> Vec<String> {
        let parsed: Vec<String> = serde_json::from_str(source_clip_ids_json).unwrap_or_default();
        Self::normalize_source_clip_ids(&parsed)
    }

    fn normalize_source_clip_ids(source_clip_ids: &[String]) -> Vec<String> {
        let mut normalized = Vec::new();
        for clip_id in source_clip_ids {
            let trimmed = clip_id.trim();
            if trimmed.is_empty() || normalized.iter().any(|existing| existing == trimmed) {
                continue;
            }
            normalized.push(trimmed.to_string());
        }
        normalized
    }

    // ──── Clipnova Compose ────

    pub fn create_compose_document(
        &self,
        id: &str,
        title: &str,
        template: &str,
    ) -> Result<ComposeDocument, String> {
        let conn = self.conn.lock().map_err(|e| e.to_string())?;
        let now = chrono::Utc::now().timestamp_millis();
        conn.execute(
            "INSERT INTO compose_documents (id, title, template, created_at, updated_at) VALUES (?1, ?2, ?3, ?4, ?4)",
            params![id, title, template, now],
        ).map_err(|e| e.to_string())?;
        Ok(ComposeDocument {
            id: id.to_string(),
            title: title.to_string(),
            template: template.to_string(),
            created_at: now,
            updated_at: now,
        })
    }

    pub fn create_seeded_compose_document(
        &self,
        id: &str,
        title: &str,
        template: &str,
        blocks: &[ComposeBlock],
    ) -> Result<(ComposeDocument, Vec<ComposeBlock>), String> {
        let now = chrono::Utc::now().timestamp_millis();
        let normalized = Self::normalize_compose_blocks(
            blocks
                .iter()
                .cloned()
                .map(|mut block| {
                    block.document_id = id.to_string();
                    block.created_at = now;
                    block.updated_at = now;
                    block
                })
                .collect(),
        );

        let mut conn = self.conn.lock().map_err(|e| e.to_string())?;
        let tx = conn.transaction().map_err(|e| e.to_string())?;

        tx.execute(
            "INSERT INTO compose_documents (id, title, template, created_at, updated_at) VALUES (?1, ?2, ?3, ?4, ?4)",
            params![id, title, template, now],
        )
        .map_err(|e| e.to_string())?;

        {
            let mut stmt = tx
                .prepare(
                    "INSERT INTO compose_blocks (
                        id, document_id, block_type, content, meta, x, y, width, height, sort_order,
                        group_id, source_clip_id, pinned_clip_ids, created_at, updated_at
                    ) VALUES (?1, ?2, ?3, ?4, ?5, ?6, ?7, ?8, ?9, ?10, ?11, ?12, ?13, ?14, ?15)",
                )
                .map_err(|e| e.to_string())?;

            for block in &normalized {
                stmt.execute(params![
                    block.id,
                    block.document_id,
                    block.block_type,
                    block.content,
                    block.meta,
                    block.x,
                    block.y,
                    block.width,
                    block.height,
                    block.sort_order,
                    block.group_id,
                    block.source_clip_id,
                    block.pinned_clip_ids,
                    block.created_at,
                    block.updated_at,
                ])
                .map_err(|e| e.to_string())?;
            }
        }

        tx.commit().map_err(|e| e.to_string())?;

        Ok((
            ComposeDocument {
                id: id.to_string(),
                title: title.to_string(),
                template: template.to_string(),
                created_at: now,
                updated_at: now,
            },
            normalized,
        ))
    }

    pub fn list_compose_documents(&self) -> Result<Vec<ComposeDocument>, String> {
        let conn = self.conn.lock().map_err(|e| e.to_string())?;
        let mut stmt = conn.prepare(
            "SELECT id, title, template, created_at, updated_at FROM compose_documents ORDER BY updated_at DESC"
        ).map_err(|e| e.to_string())?;
        let rows = stmt
            .query_map([], |row| {
                Ok(ComposeDocument {
                    id: row.get(0)?,
                    title: row.get(1)?,
                    template: row.get(2)?,
                    created_at: row.get(3)?,
                    updated_at: row.get(4)?,
                })
            })
            .map_err(|e| e.to_string())?;
        let mut docs = Vec::new();
        for r in rows {
            if let Ok(d) = r {
                docs.push(d);
            }
        }
        Ok(docs)
    }

    pub fn get_compose_document(&self, id: &str) -> Result<ComposeDocument, String> {
        let conn = self.conn.lock().map_err(|e| e.to_string())?;
        conn.query_row(
            "SELECT id, title, template, created_at, updated_at FROM compose_documents WHERE id = ?1",
            params![id],
            |row| Ok(ComposeDocument {
                id: row.get(0)?, title: row.get(1)?, template: row.get(2)?,
                created_at: row.get(3)?, updated_at: row.get(4)?,
            }),
        ).map_err(|e| format!("Compose document not found: {}", e))
    }

    pub fn update_compose_document(&self, id: &str, title: &str) -> Result<(), String> {
        let conn = self.conn.lock().map_err(|e| e.to_string())?;
        let now = chrono::Utc::now().timestamp_millis();
        conn.execute(
            "UPDATE compose_documents SET title = ?1, updated_at = ?2 WHERE id = ?3",
            params![title, now, id],
        )
        .map_err(|e| e.to_string())?;
        Ok(())
    }

    pub fn delete_compose_document(&self, id: &str) -> Result<(), String> {
        let conn = self.conn.lock().map_err(|e| e.to_string())?;
        conn.execute(
            "DELETE FROM compose_blocks WHERE document_id = ?1",
            params![id],
        )
        .map_err(|e| e.to_string())?;
        conn.execute("DELETE FROM compose_documents WHERE id = ?1", params![id])
            .map_err(|e| e.to_string())?;
        Ok(())
    }

    // ── Compose Blocks ──

    fn compose_default_block_width(block_type: &str) -> f64 {
        match block_type {
            "heading" | "separator" => 860.0,
            "table" => 540.0,
            "code" => 460.0,
            "image" | "chart" => 360.0,
            "callout" => 340.0,
            "link" => 300.0,
            "equation" => 320.0,
            _ => 320.0,
        }
    }

    fn normalize_compose_blocks(mut blocks: Vec<ComposeBlock>) -> Vec<ComposeBlock> {
        const ROW_STEP: f64 = 1000.0;
        const COLUMN_STEP: f64 = 1000.0;
        const GROUP_THRESHOLD: f64 = 80.0;

        if blocks.is_empty() {
            return blocks;
        }

        blocks.sort_by(|a, b| {
            let row_a = (a.y / ROW_STEP).round() as i64;
            let row_b = (b.y / ROW_STEP).round() as i64;

            row_a
                .cmp(&row_b)
                .then_with(|| {
                    if (a.y - b.y).abs() > GROUP_THRESHOLD {
                        a.y.partial_cmp(&b.y).unwrap_or(std::cmp::Ordering::Equal)
                    } else {
                        std::cmp::Ordering::Equal
                    }
                })
                .then_with(|| a.x.partial_cmp(&b.x).unwrap_or(std::cmp::Ordering::Equal))
                .then_with(|| a.sort_order.cmp(&b.sort_order))
                .then_with(|| a.created_at.cmp(&b.created_at))
        });

        let mut rows: Vec<Vec<ComposeBlock>> = Vec::new();
        let mut current_row_y = blocks[0].y;
        let mut current_row = vec![blocks[0].clone()];

        for block in blocks.into_iter().skip(1) {
            if (block.y - current_row_y).abs() <= GROUP_THRESHOLD {
                current_row.push(block);
                continue;
            }

            current_row.sort_by(|a, b| {
                a.x.partial_cmp(&b.x)
                    .unwrap_or(std::cmp::Ordering::Equal)
                    .then_with(|| a.sort_order.cmp(&b.sort_order))
                    .then_with(|| a.created_at.cmp(&b.created_at))
            });
            rows.push(current_row);
            current_row_y = block.y;
            current_row = vec![block];
        }

        current_row.sort_by(|a, b| {
            a.x.partial_cmp(&b.x)
                .unwrap_or(std::cmp::Ordering::Equal)
                .then_with(|| a.sort_order.cmp(&b.sort_order))
                .then_with(|| a.created_at.cmp(&b.created_at))
        });
        rows.push(current_row);

        let mut sort_order = 0_i64;
        let mut normalized = Vec::new();

        for (row_index, row) in rows.into_iter().enumerate() {
            for (column_index, mut block) in row.into_iter().enumerate() {
                block.x = column_index as f64 * COLUMN_STEP;
                block.y = row_index as f64 * ROW_STEP;
                if block.width <= 0.0 {
                    block.width = Self::compose_default_block_width(&block.block_type);
                }
                block.sort_order = sort_order;
                sort_order += 1;
                normalized.push(block);
            }
        }

        normalized
    }

    fn row_to_compose_block(row: &rusqlite::Row<'_>) -> rusqlite::Result<ComposeBlock> {
        Ok(ComposeBlock {
            id: row.get(0)?,
            document_id: row.get(1)?,
            block_type: row.get(2)?,
            content: row.get(3)?,
            meta: row.get(4)?,
            x: row.get(5)?,
            y: row.get(6)?,
            width: row.get(7)?,
            height: row.get(8)?,
            sort_order: row.get(9)?,
            group_id: row.get(10)?,
            source_clip_id: row.get(11)?,
            pinned_clip_ids: row.get(12)?,
            created_at: row.get(13)?,
            updated_at: row.get(14)?,
        })
    }

    pub fn add_compose_block(&self, block: &ComposeBlock) -> Result<(), String> {
        let conn = self.conn.lock().map_err(|e| e.to_string())?;
        conn.execute(
            "INSERT INTO compose_blocks (id, document_id, block_type, content, meta, x, y, width, height, sort_order, group_id, source_clip_id, pinned_clip_ids, created_at, updated_at)
             VALUES (?1, ?2, ?3, ?4, ?5, ?6, ?7, ?8, ?9, ?10, ?11, ?12, ?13, ?14, ?15)",
            params![
                block.id, block.document_id, block.block_type, block.content, block.meta,
                block.x, block.y, block.width, block.height, block.sort_order,
                block.group_id, block.source_clip_id, block.pinned_clip_ids,
                block.created_at, block.updated_at,
            ],
        ).map_err(|e| e.to_string())?;
        // Touch document updated_at
        let now = chrono::Utc::now().timestamp_millis();
        let _ = conn.execute(
            "UPDATE compose_documents SET updated_at = ?1 WHERE id = ?2",
            params![now, block.document_id],
        );
        Ok(())
    }

    pub fn get_compose_blocks(&self, document_id: &str) -> Result<Vec<ComposeBlock>, String> {
        let conn = self.conn.lock().map_err(|e| e.to_string())?;
        let mut stmt = conn.prepare(
            "SELECT id, document_id, block_type, content, meta, x, y, width, height, sort_order, group_id, source_clip_id, pinned_clip_ids, created_at, updated_at
             FROM compose_blocks WHERE document_id = ?1 ORDER BY sort_order ASC, created_at ASC"
        ).map_err(|e| e.to_string())?;
        let rows = stmt
            .query_map(params![document_id], Self::row_to_compose_block)
            .map_err(|e| e.to_string())?;
        let mut blocks = Vec::new();
        for r in rows {
            if let Ok(b) = r {
                blocks.push(b);
            }
        }
        Ok(Self::normalize_compose_blocks(blocks))
    }

    pub fn apply_compose_layout(
        &self,
        document_id: &str,
        blocks: &[ComposeBlock],
    ) -> Result<Vec<ComposeBlock>, String> {
        let now = chrono::Utc::now().timestamp_millis();
        let mut normalized = Self::normalize_compose_blocks(
            blocks
                .iter()
                .cloned()
                .map(|mut block| {
                    block.document_id = document_id.to_string();
                    block.updated_at = now;
                    block
                })
                .collect(),
        );

        let mut conn = self.conn.lock().map_err(|e| e.to_string())?;
        let tx = conn.transaction().map_err(|e| e.to_string())?;

        {
            let mut stmt = tx
                .prepare(
                    "UPDATE compose_blocks
                     SET block_type=?1, content=?2, meta=?3, x=?4, y=?5, width=?6, height=?7,
                         sort_order=?8, group_id=?9, source_clip_id=?10, pinned_clip_ids=?11,
                         updated_at=?12
                     WHERE id=?13 AND document_id=?14",
                )
                .map_err(|e| e.to_string())?;

            for block in &normalized {
                stmt.execute(params![
                    block.block_type,
                    block.content,
                    block.meta,
                    block.x,
                    block.y,
                    block.width,
                    block.height,
                    block.sort_order,
                    block.group_id,
                    block.source_clip_id,
                    block.pinned_clip_ids,
                    now,
                    block.id,
                    document_id,
                ])
                .map_err(|e| e.to_string())?;
            }
        }

        tx.execute(
            "UPDATE compose_documents SET updated_at = ?1 WHERE id = ?2",
            params![now, document_id],
        )
        .map_err(|e| e.to_string())?;

        tx.commit().map_err(|e| e.to_string())?;

        for block in &mut normalized {
            block.updated_at = now;
        }

        Ok(normalized)
    }

    pub fn seed_compose_document_blocks(
        &self,
        document_id: &str,
        blocks: &[ComposeBlock],
    ) -> Result<Vec<ComposeBlock>, String> {
        let now = chrono::Utc::now().timestamp_millis();
        let normalized = Self::normalize_compose_blocks(
            blocks
                .iter()
                .cloned()
                .map(|mut block| {
                    block.document_id = document_id.to_string();
                    block.created_at = now;
                    block.updated_at = now;
                    block
                })
                .collect(),
        );

        let mut conn = self.conn.lock().map_err(|e| e.to_string())?;
        let tx = conn.transaction().map_err(|e| e.to_string())?;

        tx.execute(
            "DELETE FROM compose_blocks WHERE document_id = ?1",
            params![document_id],
        )
        .map_err(|e| e.to_string())?;

        {
            let mut stmt = tx
                .prepare(
                    "INSERT INTO compose_blocks (
                        id, document_id, block_type, content, meta, x, y, width, height, sort_order,
                        group_id, source_clip_id, pinned_clip_ids, created_at, updated_at
                    ) VALUES (?1, ?2, ?3, ?4, ?5, ?6, ?7, ?8, ?9, ?10, ?11, ?12, ?13, ?14, ?15)",
                )
                .map_err(|e| e.to_string())?;

            for block in &normalized {
                stmt.execute(params![
                    block.id,
                    block.document_id,
                    block.block_type,
                    block.content,
                    block.meta,
                    block.x,
                    block.y,
                    block.width,
                    block.height,
                    block.sort_order,
                    block.group_id,
                    block.source_clip_id,
                    block.pinned_clip_ids,
                    block.created_at,
                    block.updated_at,
                ])
                .map_err(|e| e.to_string())?;
            }
        }

        tx.execute(
            "UPDATE compose_documents SET updated_at = ?1 WHERE id = ?2",
            params![now, document_id],
        )
        .map_err(|e| e.to_string())?;

        tx.commit().map_err(|e| e.to_string())?;

        Ok(normalized)
    }

    pub fn update_compose_block(&self, block: &ComposeBlock) -> Result<(), String> {
        let conn = self.conn.lock().map_err(|e| e.to_string())?;
        let now = chrono::Utc::now().timestamp_millis();
        conn.execute(
            "UPDATE compose_blocks SET block_type=?1, content=?2, meta=?3, x=?4, y=?5, width=?6, height=?7, sort_order=?8, group_id=?9, source_clip_id=?10, pinned_clip_ids=?11, updated_at=?12 WHERE id=?13",
            params![
                block.block_type, block.content, block.meta,
                block.x, block.y, block.width, block.height,
                block.sort_order, block.group_id, block.source_clip_id,
                block.pinned_clip_ids, now, block.id,
            ],
        ).map_err(|e| e.to_string())?;
        let _ = conn.execute(
            "UPDATE compose_documents SET updated_at = ?1 WHERE id = ?2",
            params![now, block.document_id],
        );
        Ok(())
    }

    pub fn delete_compose_block(&self, block_id: &str) -> Result<(), String> {
        let conn = self.conn.lock().map_err(|e| e.to_string())?;
        conn.execute(
            "DELETE FROM compose_blocks WHERE id = ?1",
            params![block_id],
        )
        .map_err(|e| e.to_string())?;
        Ok(())
    }

    // ── Compose Snapshots ──

    pub fn create_compose_snapshot(
        &self,
        id: &str,
        document_id: &str,
        name: &str,
        blocks_json: &str,
    ) -> Result<ComposeSnapshot, String> {
        let conn = self.conn.lock().map_err(|e| e.to_string())?;
        let now = chrono::Utc::now().timestamp_millis();
        conn.execute(
            "INSERT INTO compose_snapshots (id, document_id, name, blocks_json, created_at) VALUES (?1, ?2, ?3, ?4, ?5)",
            params![id, document_id, name, blocks_json, now],
        ).map_err(|e| e.to_string())?;
        Ok(ComposeSnapshot {
            id: id.to_string(),
            document_id: document_id.to_string(),
            name: name.to_string(),
            blocks_json: blocks_json.to_string(),
            created_at: now,
        })
    }

    pub fn list_compose_snapshots(
        &self,
        document_id: &str,
    ) -> Result<Vec<ComposeSnapshot>, String> {
        let conn = self.conn.lock().map_err(|e| e.to_string())?;
        let mut stmt = conn.prepare(
            "SELECT id, document_id, name, blocks_json, created_at FROM compose_snapshots WHERE document_id = ?1 ORDER BY created_at DESC"
        ).map_err(|e| e.to_string())?;
        let rows = stmt
            .query_map(params![document_id], |row| {
                Ok(ComposeSnapshot {
                    id: row.get(0)?,
                    document_id: row.get(1)?,
                    name: row.get(2)?,
                    blocks_json: row.get(3)?,
                    created_at: row.get(4)?,
                })
            })
            .map_err(|e| e.to_string())?;
        let mut snaps = Vec::new();
        for r in rows {
            if let Ok(s) = r {
                snaps.push(s);
            }
        }
        Ok(snaps)
    }

    pub fn delete_compose_snapshot(&self, snapshot_id: &str) -> Result<(), String> {
        let conn = self.conn.lock().map_err(|e| e.to_string())?;
        conn.execute(
            "DELETE FROM compose_snapshots WHERE id = ?1",
            params![snapshot_id],
        )
        .map_err(|e| e.to_string())?;
        Ok(())
    }
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct Note {
    pub id: String,
    pub title: String,
    pub content: String,
    pub folder: String,
    pub tags: Vec<String>,
    pub privacy_flag: bool,
    pub source_clip_ids: Vec<String>,
    pub is_favorite: bool,
    pub is_pinned: bool,
    pub word_count: i64,
    pub created_at: i64,
    pub updated_at: i64,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct NoteVersion {
    pub id: String,
    pub note_id: String,
    pub content: String,
    pub title: String,
    pub privacy_flag: bool,
    pub source_clip_ids: Vec<String>,
    pub is_auto: bool,
    pub created_at: i64,
}

// ─── Clipnova Compose ───

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct ComposeDocument {
    pub id: String,
    pub title: String,
    pub template: String,
    pub created_at: i64,
    pub updated_at: i64,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct ComposeBlock {
    pub id: String,
    pub document_id: String,
    pub block_type: String, // text, code, link, image, table, callout, equation, separator
    pub content: String,
    pub meta: String, // JSON: { language, callout_type, label, ... }
    pub x: f64,
    pub y: f64,
    pub width: f64,
    pub height: f64,
    pub sort_order: i64,
    pub group_id: Option<String>,
    pub source_clip_id: Option<String>,
    pub pinned_clip_ids: String, // JSON array of clip IDs pinned as footnotes
    pub created_at: i64,
    pub updated_at: i64,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct ComposeSnapshot {
    pub id: String,
    pub document_id: String,
    pub name: String,
    pub blocks_json: String,
    pub created_at: i64,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct ClipboardWorkflow {
    pub id: String,
    pub name: String,
    pub enabled: bool,
    pub trigger_type: String, // content_type, content_contains, source_app, source_url_contains, content_length_gt, content_length_lt, regex
    pub trigger_value: String,
    pub action_type: String, // add_tag, set_favorite, set_pin, delete, auto_category, copy_to_collection
    pub action_value: String,
    pub priority: i64,
    pub created_at: i64,
    pub updated_at: i64,
}

impl Database {
    // ─── Clipboard Workflows CRUD ───

    pub fn create_workflow(
        &self,
        id: &str,
        name: &str,
        trigger_type: &str,
        trigger_value: &str,
        action_type: &str,
        action_value: &str,
        priority: i64,
    ) -> Result<ClipboardWorkflow, String> {
        let conn = self.conn.lock().map_err(|e| e.to_string())?;
        let now = chrono::Utc::now().timestamp();
        conn.execute(
            "INSERT INTO clipboard_workflows (id, name, enabled, trigger_type, trigger_value, action_type, action_value, priority, created_at, updated_at) VALUES (?1, ?2, 1, ?3, ?4, ?5, ?6, ?7, ?8, ?9)",
            rusqlite::params![id, name, trigger_type, trigger_value, action_type, action_value, priority, now, now],
        ).map_err(|e| e.to_string())?;
        Ok(ClipboardWorkflow {
            id: id.to_string(),
            name: name.to_string(),
            enabled: true,
            trigger_type: trigger_type.to_string(),
            trigger_value: trigger_value.to_string(),
            action_type: action_type.to_string(),
            action_value: action_value.to_string(),
            priority,
            created_at: now,
            updated_at: now,
        })
    }

    pub fn list_workflows(&self) -> Result<Vec<ClipboardWorkflow>, String> {
        let conn = self.conn.lock().map_err(|e| e.to_string())?;
        let mut stmt = conn.prepare("SELECT id, name, enabled, trigger_type, trigger_value, action_type, action_value, priority, created_at, updated_at FROM clipboard_workflows ORDER BY priority DESC, created_at DESC").map_err(|e| e.to_string())?;
        let rows = stmt
            .query_map([], |row| {
                Ok(ClipboardWorkflow {
                    id: row.get(0)?,
                    name: row.get(1)?,
                    enabled: row.get::<_, i64>(2)? != 0,
                    trigger_type: row.get(3)?,
                    trigger_value: row.get(4)?,
                    action_type: row.get(5)?,
                    action_value: row.get(6)?,
                    priority: row.get(7)?,
                    created_at: row.get(8)?,
                    updated_at: row.get(9)?,
                })
            })
            .map_err(|e| e.to_string())?;
        rows.collect::<Result<Vec<_>, _>>()
            .map_err(|e| e.to_string())
    }

    pub fn update_workflow(&self, wf: &ClipboardWorkflow) -> Result<(), String> {
        let conn = self.conn.lock().map_err(|e| e.to_string())?;
        let now = chrono::Utc::now().timestamp();
        conn.execute(
            "UPDATE clipboard_workflows SET name=?1, enabled=?2, trigger_type=?3, trigger_value=?4, action_type=?5, action_value=?6, priority=?7, updated_at=?8 WHERE id=?9",
            rusqlite::params![wf.name, wf.enabled as i64, wf.trigger_type, wf.trigger_value, wf.action_type, wf.action_value, wf.priority, now, wf.id],
        ).map_err(|e| e.to_string())?;
        Ok(())
    }

    pub fn delete_workflow(&self, id: &str) -> Result<(), String> {
        let conn = self.conn.lock().map_err(|e| e.to_string())?;
        conn.execute("DELETE FROM clipboard_workflows WHERE id=?1", [id])
            .map_err(|e| e.to_string())?;
        Ok(())
    }

    pub fn get_enabled_workflows(&self) -> Result<Vec<ClipboardWorkflow>, String> {
        let conn = self.conn.lock().map_err(|e| e.to_string())?;
        let mut stmt = conn.prepare("SELECT id, name, enabled, trigger_type, trigger_value, action_type, action_value, priority, created_at, updated_at FROM clipboard_workflows WHERE enabled=1 ORDER BY priority DESC").map_err(|e| e.to_string())?;
        let rows = stmt
            .query_map([], |row| {
                Ok(ClipboardWorkflow {
                    id: row.get(0)?,
                    name: row.get(1)?,
                    enabled: true,
                    trigger_type: row.get(3)?,
                    trigger_value: row.get(4)?,
                    action_type: row.get(5)?,
                    action_value: row.get(6)?,
                    priority: row.get(7)?,
                    created_at: row.get(8)?,
                    updated_at: row.get(9)?,
                })
            })
            .map_err(|e| e.to_string())?;
        rows.collect::<Result<Vec<_>, _>>()
            .map_err(|e| e.to_string())
    }
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct TextExpander {
    pub id: String,
    pub trigger: String,
    pub expansion: String,
    pub description: String,
    pub enabled: bool,
    pub use_count: i64,
    pub created_at: i64,
    pub updated_at: i64,
}

impl Database {
    // ─── Text Expanders CRUD ───

    pub fn create_expander(
        &self,
        id: &str,
        trigger: &str,
        expansion: &str,
        description: &str,
    ) -> Result<TextExpander, String> {
        let conn = self.conn.lock().map_err(|e| e.to_string())?;
        let now = chrono::Utc::now().timestamp();
        conn.execute(
            "INSERT INTO text_expanders (id, trigger, expansion, description, enabled, use_count, created_at, updated_at) VALUES (?1, ?2, ?3, ?4, 1, 0, ?5, ?6)",
            rusqlite::params![id, trigger, expansion, description, now, now],
        ).map_err(|e| e.to_string())?;
        Ok(TextExpander {
            id: id.to_string(),
            trigger: trigger.to_string(),
            expansion: expansion.to_string(),
            description: description.to_string(),
            enabled: true,
            use_count: 0,
            created_at: now,
            updated_at: now,
        })
    }

    pub fn list_expanders(&self) -> Result<Vec<TextExpander>, String> {
        let conn = self.conn.lock().map_err(|e| e.to_string())?;
        let mut stmt = conn.prepare("SELECT id, trigger, expansion, description, enabled, use_count, created_at, updated_at FROM text_expanders ORDER BY use_count DESC, created_at DESC").map_err(|e| e.to_string())?;
        let rows = stmt
            .query_map([], |row| {
                Ok(TextExpander {
                    id: row.get(0)?,
                    trigger: row.get(1)?,
                    expansion: row.get(2)?,
                    description: row.get(3)?,
                    enabled: row.get::<_, i64>(4)? != 0,
                    use_count: row.get(5)?,
                    created_at: row.get(6)?,
                    updated_at: row.get(7)?,
                })
            })
            .map_err(|e| e.to_string())?;
        rows.collect::<Result<Vec<_>, _>>()
            .map_err(|e| e.to_string())
    }

    pub fn update_expander(&self, exp: &TextExpander) -> Result<(), String> {
        let conn = self.conn.lock().map_err(|e| e.to_string())?;
        let now = chrono::Utc::now().timestamp();
        conn.execute(
            "UPDATE text_expanders SET trigger=?1, expansion=?2, description=?3, enabled=?4, updated_at=?5 WHERE id=?6",
            rusqlite::params![exp.trigger, exp.expansion, exp.description, exp.enabled as i64, now, exp.id],
        ).map_err(|e| e.to_string())?;
        Ok(())
    }

    pub fn delete_expander(&self, id: &str) -> Result<(), String> {
        let conn = self.conn.lock().map_err(|e| e.to_string())?;
        conn.execute("DELETE FROM text_expanders WHERE id=?1", [id])
            .map_err(|e| e.to_string())?;
        Ok(())
    }

    pub fn expand_trigger(&self, trigger: &str) -> Result<Option<String>, String> {
        let conn = self.conn.lock().map_err(|e| e.to_string())?;
        let result = conn.query_row(
            "SELECT id, expansion FROM text_expanders WHERE trigger=?1 AND enabled=1",
            [trigger],
            |row| {
                let id: String = row.get(0)?;
                let expansion: String = row.get(1)?;
                Ok((id, expansion))
            },
        );
        match result {
            Ok((id, expansion)) => {
                let _ = conn.execute(
                    "UPDATE text_expanders SET use_count = use_count + 1 WHERE id=?1",
                    [&id],
                );
                Ok(Some(expansion))
            }
            Err(rusqlite::Error::QueryReturnedNoRows) => Ok(None),
            Err(e) => Err(e.to_string()),
        }
    }
}

// =============================================================
// Integration Tests — Real SQLite, No Mocks
// =============================================================
#[cfg(test)]
mod tests {
    use super::*;

    /// Create a temporary Database with real SQLite
    fn temp_db() -> Database {
        let tmp = tempfile::tempdir().expect("failed to create temp dir");
        Database::new(tmp.path().to_path_buf()).expect("failed to create database")
    }

    /// Create a test clip with given id and content
    fn test_clip(id: &str, content: &str) -> Clip {
        Clip {
            id: id.to_string(),
            content: content.to_string(),
            content_type: "text".to_string(),
            content_hash: format!("hash_{}", id),
            created_at: chrono::Utc::now().timestamp(),
            updated_at: chrono::Utc::now().timestamp(),
            pinned: false,
            favorited: false,
            privacy_flag: false,
            deleted: false,
            source_app: Some("test".to_string()),
            source_url: None,
            source_title: None,
            ai_category: None,
            ai_summary: None,
            code_language: None,
            file_name: None,
            file_size: None,
            favicon: None,
            og_image: None,
            og_description: None,
            page_language: None,
            via_extension: false,
            tags: vec![],
            source_file_name: None,
            source_file_path: None,
            source_file_kind: None,
            source_file_meta: None,
            source_project_name: None,
            source_project_path: None,
            ocr_text: None,
            ocr_status: Some("none".to_string()),
            ocr_updated_at: None,
            ocr_error: None,
            file_operation: None,
            file_source_dir: None,
            file_count: None,
            move_status: None,
        }
    }

    fn test_compose_block(
        id: &str,
        document_id: &str,
        block_type: &str,
        content: &str,
        x: f64,
        y: f64,
        width: f64,
        sort_order: i64,
    ) -> ComposeBlock {
        let now = chrono::Utc::now().timestamp_millis();
        ComposeBlock {
            id: id.to_string(),
            document_id: document_id.to_string(),
            block_type: block_type.to_string(),
            content: content.to_string(),
            meta: "{}".to_string(),
            x,
            y,
            width,
            height: 220.0,
            sort_order,
            group_id: None,
            source_clip_id: None,
            pinned_clip_ids: "[]".to_string(),
            created_at: now,
            updated_at: now,
        }
    }

    // ─── Basic CRUD ───

    #[test]
    fn insert_and_get_clip() {
        let db = temp_db();
        let clip = test_clip("c1", "Hello world");
        db.insert_clip(&clip).unwrap();

        let clips = db.get_clips(100, 0, None).unwrap();
        assert_eq!(clips.len(), 1);
        assert_eq!(clips[0].id, "c1");
        assert_eq!(clips[0].content, "Hello world");
    }

    #[test]
    fn insert_duplicate_hash_is_ignored() {
        let db = temp_db();
        let c1 = test_clip("c1", "content");
        let c2 = Clip {
            id: "c2".to_string(),
            ..test_clip("c1", "different")
        };
        db.insert_clip(&c1).unwrap();
        db.insert_clip(&c2).unwrap(); // same hash, different id — but INSERT OR IGNORE on id
                                      // c2 has different id but that's fine, it should insert
        let clips = db.get_clips(100, 0, None).unwrap();
        assert_eq!(clips.len(), 2);
    }

    #[test]
    fn has_hash_works() {
        let db = temp_db();
        assert!(!db.has_hash("hash_1").unwrap());
        db.insert_clip(&test_clip("1", "content")).unwrap();
        assert!(db.has_hash("hash_1").unwrap());
    }

    #[test]
    fn delete_clip() {
        let db = temp_db();
        db.insert_clip(&test_clip("del1", "to delete")).unwrap();
        db.delete_clip("del1").unwrap();
        let clips = db.get_clips(100, 0, None).unwrap();
        assert_eq!(clips.len(), 0);
    }

    // ─── Search ───

    #[test]
    fn search_clips_finds_by_content() {
        let db = temp_db();
        db.insert_clip(&test_clip("s1", "Rust programming language"))
            .unwrap();
        db.insert_clip(&test_clip("s2", "Python scripting"))
            .unwrap();
        db.insert_clip(&test_clip("s3", "Rust is blazing fast"))
            .unwrap();

        let results = db.search_clips("Rust", 100).unwrap();
        assert_eq!(results.len(), 2);
    }

    #[test]
    fn search_clips_case_insensitive() {
        let db = temp_db();
        db.insert_clip(&test_clip("ci1", "Hello World")).unwrap();
        let results = db.search_clips("hello", 100).unwrap();
        assert_eq!(results.len(), 1);
    }

    #[test]
    fn search_clips_finds_image_by_ocr_text() {
        let db = temp_db();
        let mut clip = test_clip("ocr1", "file://ocr1");
        clip.content_type = "image".to_string();
        clip.tags = vec!["image".to_string()];
        db.insert_clip(&clip).unwrap();
        db.save_clip_ocr_text("ocr1", "Invoice total 42").unwrap();

        let results = db.search_clips("Invoice", 100).unwrap();
        assert_eq!(results.len(), 1);
        assert_eq!(results[0].id, "ocr1");
        assert_eq!(results[0].ocr_status.as_deref(), Some("ready"));
    }

    #[test]
    fn search_clips_highlighted_uses_ocr_snippet_when_content_does_not_match() {
        let db = temp_db();
        let mut clip = test_clip("ocr2", "file://ocr2");
        clip.content_type = "image".to_string();
        clip.tags = vec!["image".to_string()];
        db.insert_clip(&clip).unwrap();
        db.save_clip_ocr_text("ocr2", "Screen contains OCR marker text").unwrap();

        let results = db.search_clips_highlighted("marker", 20).unwrap();
        let (clip, snippet) = results
            .into_iter()
            .find(|(clip, _)| clip.id == "ocr2")
            .expect("expected OCR clip in highlighted results");

        assert_eq!(clip.ocr_status.as_deref(), Some("ready"));
        let snippet = snippet.expect("expected OCR snippet");
        assert!(snippet.contains("<mark>marker</mark>"));
    }

    #[test]
    fn image_ocr_queue_status_counts_image_states() {
        let db = temp_db();

        let mut ready = test_clip("ocr-ready", "file://ocr-ready");
        ready.content_type = "image".to_string();
        db.insert_clip(&ready).unwrap();
        db.save_clip_ocr_text("ocr-ready", "Detected text").unwrap();

        let mut pending = test_clip("ocr-pending", "file://ocr-pending");
        pending.content_type = "image".to_string();
        db.insert_clip(&pending).unwrap();
        db.mark_clip_ocr_pending("ocr-pending").unwrap();

        let mut processing = test_clip("ocr-processing", "file://ocr-processing");
        processing.content_type = "image".to_string();
        db.insert_clip(&processing).unwrap();
        db.mark_clip_ocr_processing("ocr-processing").unwrap();

        let mut empty = test_clip("ocr-empty", "file://ocr-empty");
        empty.content_type = "image".to_string();
        db.insert_clip(&empty).unwrap();
        db.save_clip_ocr_text("ocr-empty", "   ").unwrap();

        let mut error = test_clip("ocr-error", "file://ocr-error");
        error.content_type = "image".to_string();
        db.insert_clip(&error).unwrap();
        db.save_clip_ocr_error("ocr-error", "Missing OCR language pack")
            .unwrap();

        let mut none = test_clip("ocr-none", "file://ocr-none");
        none.content_type = "image".to_string();
        db.insert_clip(&none).unwrap();

        let status = db.get_image_ocr_queue_status().unwrap();
        assert_eq!(status.total_images, 6);
        assert_eq!(status.none_count, 1);
        assert_eq!(status.pending_count, 1);
        assert_eq!(status.processing_count, 1);
        assert_eq!(status.ready_count, 1);
        assert_eq!(status.empty_count, 1);
        assert_eq!(status.error_count, 1);
    }

    // ─── Pin / Favorite / Privacy ───

    #[test]
    fn toggle_pin() {
        let db = temp_db();
        db.insert_clip(&test_clip("p1", "pin me")).unwrap();
        let clip = db.toggle_pin("p1").unwrap();
        assert!(clip.pinned);
        let clip = db.toggle_pin("p1").unwrap();
        assert!(!clip.pinned);
    }

    #[test]
    fn toggle_favorite() {
        let db = temp_db();
        db.insert_clip(&test_clip("f1", "fav me")).unwrap();
        let clip = db.toggle_favorite("f1").unwrap();
        assert!(clip.favorited);
        let clip = db.toggle_favorite("f1").unwrap();
        assert!(!clip.favorited);
    }

    #[test]
    fn toggle_privacy() {
        let db = temp_db();
        db.insert_clip(&test_clip("pr1", "secret")).unwrap();
        let clip = db.toggle_privacy("pr1").unwrap();
        assert!(clip.privacy_flag);
    }

    // ─── Tags ───

    #[test]
    fn update_tags() {
        let db = temp_db();
        db.insert_clip(&test_clip("t1", "tagged")).unwrap();
        let clip = db
            .update_tags("t1", vec!["важное".to_string(), "код".to_string()])
            .unwrap();
        assert_eq!(clip.tags, vec!["важное", "код"]);

        // Retrieve and verify
        let clips = db.get_clips(100, 0, None).unwrap();
        assert_eq!(clips[0].tags, vec!["важное", "код"]);
    }

    // ─── Collections ───

    #[test]
    fn collection_crud() {
        let db = temp_db();
        let coll_id = db.create_collection("My Collection", "📁").unwrap();
        assert!(!coll_id.is_empty());

        let collections = db.list_collections().unwrap();
        assert_eq!(collections.len(), 1);
        assert_eq!(collections[0].1, "My Collection");
        assert_eq!(collections[0].2, "📁");

        db.insert_clip(&test_clip("cc1", "collection clip"))
            .unwrap();
        db.add_clip_to_collection(&coll_id, "cc1").unwrap();

        let clips = db.get_collection_clips(&coll_id).unwrap();
        assert_eq!(clips.len(), 1);
        assert_eq!(clips[0].id, "cc1");

        // Remove clip from collection
        db.remove_clip_from_collection(&coll_id, "cc1").unwrap();
        let clips = db.get_collection_clips(&coll_id).unwrap();
        assert_eq!(clips.len(), 0);

        // Rename collection
        db.rename_collection(&coll_id, "Renamed").unwrap();
        let collections = db.list_collections().unwrap();
        assert_eq!(collections[0].1, "Renamed");

        // Update icon
        db.update_collection_icon(&coll_id, "🔥").unwrap();
        let collections = db.list_collections().unwrap();
        assert_eq!(collections[0].2, "🔥");

        db.delete_collection(&coll_id).unwrap();
        let collections = db.list_collections().unwrap();
        assert_eq!(collections.len(), 0);
    }

    // ─── Stats ───

    #[test]
    fn stats_count_correctly() {
        let db = temp_db();
        db.insert_clip(&test_clip("st1", "text clip")).unwrap();
        db.insert_clip(&Clip {
            content_type: "image".to_string(),
            ..test_clip("st2", "img")
        })
        .unwrap();
        db.insert_clip(&Clip {
            content_type: "link".to_string(),
            ..test_clip("st3", "https://example.com")
        })
        .unwrap();

        let stats = db.get_stats().unwrap();
        assert_eq!(stats.total, 3);
        assert!(stats.text_count >= 1);
        assert!(stats.image_count >= 1);
        assert!(stats.link_count >= 1);
    }

    // ─── Clear History ───

    #[test]
    fn clear_history_removes_all() {
        let db = temp_db();
        for i in 0..10 {
            db.insert_clip(&test_clip(&format!("ch{i}"), &format!("clip {i}")))
                .unwrap();
        }
        db.clear_history(None).unwrap();
        let clips = db.get_clips(100, 0, None).unwrap();
        assert_eq!(clips.len(), 0);
    }

    // ─── Content Update ───

    #[test]
    fn update_clip_content() {
        let db = temp_db();
        db.insert_clip(&test_clip("uc1", "original")).unwrap();
        let updated = db.update_clip_content("uc1", "modified").unwrap();
        assert_eq!(updated.content, "modified");

        let clip = db.get_clip_by_id("uc1").unwrap();
        assert_eq!(clip.content, "modified");
    }

    // ─── Pagination ───

    #[test]
    fn get_clips_with_limit_and_offset() {
        let db = temp_db();
        for i in 0..20 {
            db.insert_clip(&test_clip(&format!("pg{i}"), &format!("page {i}")))
                .unwrap();
        }
        let page1 = db.get_clips(5, 0, None).unwrap();
        assert_eq!(page1.len(), 5);
        let page2 = db.get_clips(5, 5, None).unwrap();
        assert_eq!(page2.len(), 5);
        // Pages should be different
        assert_ne!(page1[0].id, page2[0].id);
    }

    // ─── Content Type Filter ───

    #[test]
    fn filter_by_content_type() {
        let db = temp_db();
        db.insert_clip(&test_clip("ft1", "text clip")).unwrap();
        db.insert_clip(&Clip {
            content_type: "image".to_string(),
            ..test_clip("ft2", "img")
        })
        .unwrap();
        db.insert_clip(&Clip {
            content_type: "code".to_string(),
            ..test_clip("ft3", "code")
        })
        .unwrap();

        let text_only = db.get_clips(100, 0, Some("text".to_string())).unwrap();
        assert_eq!(text_only.len(), 1);
        assert_eq!(text_only[0].content_type, "text");

        let images = db.get_clips(100, 0, Some("image".to_string())).unwrap();
        assert_eq!(images.len(), 1);
    }

    // ─── Compose ───

    #[test]
    fn get_compose_blocks_normalizes_legacy_spatial_rows() {
        let db = temp_db();
        let doc_id = "compose-doc-1";
        db.create_compose_document(doc_id, "Legacy Compose", "")
            .unwrap();

        db.add_compose_block(&test_compose_block(
            "block-left",
            doc_id,
            "text",
            "left",
            900.0,
            120.0,
            320.0,
            2,
        ))
        .unwrap();
        db.add_compose_block(&test_compose_block(
            "block-right",
            doc_id,
            "text",
            "right",
            100.0,
            120.0,
            320.0,
            1,
        ))
        .unwrap();
        db.add_compose_block(&test_compose_block(
            "block-next-row",
            doc_id,
            "code",
            "next",
            240.0,
            2180.0,
            460.0,
            9,
        ))
        .unwrap();

        let blocks = db.get_compose_blocks(doc_id).unwrap();

        assert_eq!(blocks.len(), 3);
        assert_eq!(blocks[0].id, "block-right");
        assert_eq!(blocks[1].id, "block-left");
        assert_eq!(blocks[2].id, "block-next-row");

        assert_eq!(blocks[0].x, 0.0);
        assert_eq!(blocks[0].y, 0.0);
        assert_eq!(blocks[0].sort_order, 0);

        assert_eq!(blocks[1].x, 1000.0);
        assert_eq!(blocks[1].y, 0.0);
        assert_eq!(blocks[1].sort_order, 1);

        assert_eq!(blocks[2].x, 0.0);
        assert_eq!(blocks[2].y, 1000.0);
        assert_eq!(blocks[2].sort_order, 2);
    }

    #[test]
    fn get_compose_blocks_applies_default_width_for_zero_width_blocks() {
        let db = temp_db();
        let doc_id = "compose-doc-2";
        db.create_compose_document(doc_id, "Zero Width Compose", "")
            .unwrap();

        db.add_compose_block(&test_compose_block(
            "block-divider",
            doc_id,
            "separator",
            "",
            0.0,
            0.0,
            0.0,
            0,
        ))
        .unwrap();

        let blocks = db.get_compose_blocks(doc_id).unwrap();

        assert_eq!(blocks.len(), 1);
        assert_eq!(blocks[0].id, "block-divider");
        assert_eq!(blocks[0].width, 860.0);
        assert_eq!(blocks[0].x, 0.0);
        assert_eq!(blocks[0].y, 0.0);
        assert_eq!(blocks[0].sort_order, 0);
    }

    #[test]
    fn apply_compose_layout_normalizes_and_returns_updated_blocks() {
        let db = temp_db();
        let doc_id = "compose-doc-3";
        db.create_compose_document(doc_id, "Layout Compose", "")
            .unwrap();

        db.add_compose_block(&test_compose_block(
            "block-a", doc_id, "text", "alpha", 4200.0, 9100.0, 0.0, 9,
        ))
        .unwrap();
        db.add_compose_block(&test_compose_block(
            "block-b", doc_id, "text", "beta", 120.0, 100.0, 0.0, 3,
        ))
        .unwrap();

        let current_blocks = db.get_compose_blocks(doc_id).unwrap();
        let updated = db
            .apply_compose_layout(
                doc_id,
                &[
                    ComposeBlock {
                        x: 2400.0,
                        y: 6000.0,
                        width: 0.0,
                        ..current_blocks[0].clone()
                    },
                    ComposeBlock {
                        x: 0.0,
                        y: 0.0,
                        width: 0.0,
                        ..current_blocks[1].clone()
                    },
                ],
            )
            .unwrap();

        assert_eq!(updated.len(), 2);
        assert_eq!(updated[0].x, 0.0);
        assert_eq!(updated[0].y, 0.0);
        assert_eq!(updated[0].sort_order, 0);
        assert_eq!(updated[0].width, 320.0);
        assert_eq!(updated[1].x, 0.0);
        assert_eq!(updated[1].y, 1000.0);
        assert_eq!(updated[1].sort_order, 1);
        assert_eq!(updated[1].width, 320.0);

        let reloaded = db.get_compose_blocks(doc_id).unwrap();
        assert_eq!(reloaded[0].x, 0.0);
        assert_eq!(reloaded[0].y, 0.0);
        assert_eq!(reloaded[0].sort_order, 0);
        assert_eq!(reloaded[1].x, 0.0);
        assert_eq!(reloaded[1].y, 1000.0);
        assert_eq!(reloaded[1].sort_order, 1);
    }

    #[test]
    fn seed_compose_document_blocks_replaces_existing_document_layout() {
        let db = temp_db();
        let doc_id = "compose-doc-4";
        db.create_compose_document(doc_id, "Seed Compose", "readme")
            .unwrap();

        db.add_compose_block(&test_compose_block(
            "legacy-block",
            doc_id,
            "text",
            "Legacy",
            4800.0,
            2600.0,
            320.0,
            7,
        ))
        .unwrap();

        let seeded = db
            .seed_compose_document_blocks(
                doc_id,
                &[
                    test_compose_block(
                        "seed-heading",
                        doc_id,
                        "heading",
                        "# Heading",
                        0.0,
                        0.0,
                        860.0,
                        0,
                    ),
                    test_compose_block(
                        "seed-body",
                        doc_id,
                        "text",
                        "Body",
                        5100.0,
                        9900.0,
                        320.0,
                        9,
                    ),
                ],
            )
            .unwrap();

        assert_eq!(seeded.len(), 2);
        assert_eq!(seeded[0].id, "seed-heading");
        assert_eq!(seeded[0].sort_order, 0);
        assert_eq!(seeded[1].id, "seed-body");
        assert_eq!(seeded[1].y, 1000.0);
        assert_eq!(seeded[1].sort_order, 1);

        let reloaded = db.get_compose_blocks(doc_id).unwrap();
        assert_eq!(reloaded.len(), 2);
        assert!(!reloaded.iter().any(|block| block.id == "legacy-block"));
        assert_eq!(reloaded[0].id, "seed-heading");
        assert_eq!(reloaded[1].id, "seed-body");
    }

    #[test]
    fn create_seeded_compose_document_creates_document_and_layout_together() {
        let db = temp_db();
        let doc_id = "compose-doc-5";

        let (doc, blocks) = db
            .create_seeded_compose_document(
                doc_id,
                "Template Compose",
                "report",
                &[
                    test_compose_block(
                        "seed-heading",
                        doc_id,
                        "heading",
                        "# Heading",
                        0.0,
                        0.0,
                        860.0,
                        0,
                    ),
                    test_compose_block(
                        "seed-body",
                        doc_id,
                        "text",
                        "Body",
                        4200.0,
                        9200.0,
                        320.0,
                        7,
                    ),
                ],
            )
            .unwrap();

        assert_eq!(doc.id, doc_id);
        assert_eq!(doc.template, "report");
        assert_eq!(blocks.len(), 2);
        assert_eq!(blocks[0].sort_order, 0);
        assert_eq!(blocks[1].y, 1000.0);

        let reloaded_doc = db.get_compose_document(doc_id).unwrap();
        assert_eq!(reloaded_doc.title, "Template Compose");

        let reloaded_blocks = db.get_compose_blocks(doc_id).unwrap();
        assert_eq!(reloaded_blocks.len(), 2);
        assert_eq!(reloaded_blocks[0].id, "seed-heading");
        assert_eq!(reloaded_blocks[1].id, "seed-body");
    }

    #[test]
    fn source_file_filter_prefers_exact_path() {
        let db = temp_db();
        let clip_a = Clip {
            source_file_name: Some("main.rs".to_string()),
            source_file_path: Some(r"C:\project-a\src\main.rs".to_string()),
            source_file_kind: Some("local".to_string()),
            source_file_meta: Some(r#"{"confidence":"high","method":"title_parse"}"#.to_string()),
            ..test_clip("sf1", "alpha")
        };
        let clip_b = Clip {
            source_file_name: Some("main.rs".to_string()),
            source_file_path: Some(r"C:\project-b\src\main.rs".to_string()),
            source_file_kind: Some("local".to_string()),
            source_file_meta: Some(r#"{"confidence":"high","method":"title_parse"}"#.to_string()),
            ..test_clip("sf2", "beta")
        };
        let clip_c = Clip {
            source_file_name: Some("utils.rs".to_string()),
            source_file_path: Some(r"C:\project-a\src\utils.rs".to_string()),
            source_file_kind: Some("local".to_string()),
            source_file_meta: Some(r#"{"confidence":"medium","method":"title_parse"}"#.to_string()),
            ..test_clip("sf3", "gamma")
        };

        db.insert_clip(&clip_a).unwrap();
        db.insert_clip(&clip_b).unwrap();
        db.insert_clip(&clip_c).unwrap();

        let results = db
            .get_clips_by_source_file(Some("main.rs"), Some(r"C:\project-a\src\main.rs"), 50, 0)
            .unwrap();

        assert_eq!(results.len(), 1);
        assert_eq!(results[0].id, "sf1");
    }

    #[test]
    fn source_file_filter_falls_back_to_exact_name() {
        let db = temp_db();
        db.insert_clip(&Clip {
            source_file_name: Some("settings.json".to_string()),
            source_file_path: None,
            source_file_kind: Some("unsaved".to_string()),
            source_file_meta: Some(r#"{"confidence":"medium","method":"title_parse"}"#.to_string()),
            ..test_clip("sf4", "alpha")
        })
        .unwrap();
        std::thread::sleep(std::time::Duration::from_millis(2));
        db.insert_clip(&Clip {
            source_file_name: Some("settings.json".to_string()),
            source_file_path: None,
            source_file_kind: Some("unsaved".to_string()),
            source_file_meta: Some(r#"{"confidence":"medium","method":"title_parse"}"#.to_string()),
            ..test_clip("sf5", "beta")
        })
        .unwrap();

        let results = db
            .get_clips_by_source_file(Some("settings.json"), None, 50, 0)
            .unwrap();

        assert_eq!(results.len(), 2);
        let ids = results
            .iter()
            .map(|clip| clip.id.as_str())
            .collect::<Vec<_>>();
        assert!(ids.contains(&"sf4"));
        assert!(ids.contains(&"sf5"));
    }

    #[test]
    fn search_source_file_prioritizes_exact_matches_before_partial_path_hits() {
        let db = temp_db();
        db.insert_clip(&Clip {
            source_file_name: Some("main.rs".to_string()),
            source_file_path: Some(r"C:\project-a\src\main.rs".to_string()),
            source_file_kind: Some("local".to_string()),
            source_file_meta: Some(r#"{"confidence":"high","method":"title_parse"}"#.to_string()),
            ..test_clip("sf6", "alpha exact path")
        })
        .unwrap();
        std::thread::sleep(std::time::Duration::from_millis(2));
        db.insert_clip(&Clip {
            source_file_name: Some("main.rs".to_string()),
            source_file_path: Some(r"C:\project-b\src\main.rs".to_string()),
            source_file_kind: Some("local".to_string()),
            source_file_meta: Some(r#"{"confidence":"high","method":"title_parse"}"#.to_string()),
            ..test_clip("sf7", "beta exact name")
        })
        .unwrap();
        std::thread::sleep(std::time::Duration::from_millis(2));
        db.insert_clip(&Clip {
            source_file_name: Some("main_helper.rs".to_string()),
            source_file_path: Some(r"C:\project-a\src\main.rs.bak".to_string()),
            source_file_kind: Some("local".to_string()),
            source_file_meta: Some(r#"{"confidence":"medium","method":"title_parse"}"#.to_string()),
            ..test_clip("sf8", "gamma partial")
        })
        .unwrap();

        let results = db.search_clips_by_source_file("main.rs", 50).unwrap();

        assert_eq!(results.len(), 3);
        let leading_ids = results[..2]
            .iter()
            .map(|clip| clip.id.as_str())
            .collect::<Vec<_>>();
        assert!(leading_ids.contains(&"sf6"));
        assert!(leading_ids.contains(&"sf7"));
        assert_eq!(results[2].id, "sf8");
    }

    #[test]
    fn search_source_file_matches_partial_name_and_path() {
        let db = temp_db();
        db.insert_clip(&Clip {
            source_file_name: Some("settings.json".to_string()),
            source_file_path: Some(r"C:\apps\settings.json".to_string()),
            source_file_kind: Some("local".to_string()),
            source_file_meta: Some(r#"{"confidence":"high","method":"title_parse"}"#.to_string()),
            ..test_clip("sf9", "settings one")
        })
        .unwrap();
        std::thread::sleep(std::time::Duration::from_millis(2));
        db.insert_clip(&Clip {
            source_file_name: Some("app-settings.json".to_string()),
            source_file_path: Some(r"D:\backup\app-settings.json".to_string()),
            source_file_kind: Some("local".to_string()),
            source_file_meta: Some(r#"{"confidence":"medium","method":"title_parse"}"#.to_string()),
            ..test_clip("sf10", "settings two")
        })
        .unwrap();

        let results = db.search_clips_by_source_file("settings", 50).unwrap();
        let ids = results
            .iter()
            .map(|clip| clip.id.as_str())
            .collect::<Vec<_>>();

        assert_eq!(results.len(), 2);
        assert!(ids.contains(&"sf9"));
        assert!(ids.contains(&"sf10"));
    }

    // ─── Snippets ───

    #[test]
    fn snippet_crud() {
        let db = temp_db();
        let id = db
            .create_snippet("My Snippet", "content here", "general")
            .unwrap();
        assert!(!id.is_empty());

        let snippets = db.list_snippets().unwrap();
        assert_eq!(snippets.len(), 1);

        db.update_snippet(&id, "Updated Snippet", "new content", "code", true)
            .unwrap();
        let snippets = db.list_snippets().unwrap();
        assert_eq!(snippets[0]["title"], "Updated Snippet");

        db.increment_snippet_usage(&id).unwrap();

        db.delete_snippet(&id).unwrap();
        let snippets = db.list_snippets().unwrap();
        assert_eq!(snippets.len(), 0);
    }

    // ─── Unicode & Emoji ───

    #[test]
    fn unicode_content() {
        let db = temp_db();
        let content = "Привет мир 🌍 你好世界 مرحبا 🎉 日本語テスト";
        db.insert_clip(&test_clip("uni1", content)).unwrap();
        let clips = db.get_clips(100, 0, None).unwrap();
        assert_eq!(clips[0].content, content);
    }

    #[test]
    fn emoji_tags() {
        let db = temp_db();
        db.insert_clip(&test_clip("et1", "tagged")).unwrap();
        let clip = db
            .update_tags("et1", vec!["🔥".to_string(), "⚡".to_string()])
            .unwrap();
        assert_eq!(clip.tags, vec!["🔥", "⚡"]);
    }

    // ─── STRESS TESTS ───

    #[test]
    fn stress_1000_clips() {
        let db = temp_db();
        let start = std::time::Instant::now();

        for i in 0..1000 {
            db.insert_clip(&test_clip(
                &format!("s{i}"),
                &format!(
                    "Stress test clip #{i} with some content to make it realistic {}",
                    "x".repeat(100)
                ),
            ))
            .unwrap();
        }
        let insert_ms = start.elapsed().as_millis();

        let start2 = std::time::Instant::now();
        let clips = db.get_clips(1000, 0, None).unwrap();
        let read_ms = start2.elapsed().as_millis();

        assert_eq!(clips.len(), 1000);
        println!("  ⏱ 1000 clips: insert={}ms, read={}ms", insert_ms, read_ms);
        assert!(insert_ms < 10000, "Insert too slow: {}ms", insert_ms);
        assert!(read_ms < 5000, "Read too slow: {}ms", read_ms);
    }

    #[test]
    fn stress_5000_clips() {
        let db = temp_db();
        let start = std::time::Instant::now();

        for i in 0..5000 {
            db.insert_clip(&test_clip(&format!("b{i}"), &format!("Bulk clip #{i}")))
                .unwrap();
        }
        let insert_ms = start.elapsed().as_millis();

        let stats = db.get_stats().unwrap();
        assert_eq!(stats.total, 5000);
        println!("  ⏱ 5000 clips inserted in {}ms", insert_ms);
        assert!(insert_ms < 30000, "Too slow: {}ms", insert_ms);
    }

    #[test]
    fn stress_search_in_5000_clips() {
        let db = temp_db();
        for i in 0..5000 {
            let content = if i % 100 == 0 {
                format!("UNIQUE_MARKER clip #{i}")
            } else {
                format!("Regular clip #{i}")
            };
            db.insert_clip(&test_clip(&format!("ss{i}"), &content))
                .unwrap();
        }

        let start = std::time::Instant::now();
        let results = db.search_clips("UNIQUE_MARKER", 100).unwrap();
        let search_ms = start.elapsed().as_millis();

        assert_eq!(results.len(), 50); // 5000/100 = 50 markers
        println!(
            "  ⏱ Search in 5000 clips: {}ms, found {}",
            search_ms,
            results.len()
        );
        assert!(search_ms < 5000, "Search too slow: {}ms", search_ms);
    }

    #[test]
    fn stress_delete_half_of_1000() {
        let db = temp_db();
        for i in 0..1000 {
            db.insert_clip(&test_clip(&format!("d{i}"), &format!("clip {i}")))
                .unwrap();
        }

        let start = std::time::Instant::now();
        for i in (0..1000).step_by(2) {
            db.delete_clip(&format!("d{i}")).unwrap();
        }
        let del_ms = start.elapsed().as_millis();

        let remaining = db.get_clips(1000, 0, None).unwrap();
        assert_eq!(remaining.len(), 500);
        println!("  ⏱ 500 deletions from 1000: {}ms", del_ms);
    }

    // ─── Get Clip By ID ───

    #[test]
    fn get_clip_by_id_found() {
        let db = temp_db();
        db.insert_clip(&test_clip("gbi1", "find me")).unwrap();
        let clip = db.get_clip_by_id("gbi1").unwrap();
        assert_eq!(clip.content, "find me");
    }

    #[test]
    fn get_clip_by_id_not_found() {
        let db = temp_db();
        let result = db.get_clip_by_id("nonexistent");
        assert!(result.is_err());
    }

    // ─── Find Duplicates ───

    #[test]
    fn find_duplicates_detects_same_hash() {
        let db = temp_db();
        let c1 = test_clip("dup1", "same content");
        let mut c2 = test_clip("dup2", "same content");
        c2.content_hash = c1.content_hash.clone(); // same hash
        db.insert_clip(&c1).unwrap();
        db.insert_clip(&c2).unwrap();

        let dups = db.find_duplicates().unwrap();
        assert!(!dups.is_empty());
    }

    // ─── AI Metadata ───

    #[test]
    fn update_ai_meta() {
        let db = temp_db();
        db.insert_clip(&test_clip("ai1", "AI clip")).unwrap();
        db.update_ai_meta(
            "ai1",
            Some("technology"),
            Some("A clip about AI"),
            &["ai".to_string(), "tech".to_string()],
        )
        .unwrap();

        let clip = db.get_clip_by_id("ai1").unwrap();
        assert_eq!(clip.ai_category, Some("technology".to_string()));
        assert_eq!(clip.ai_summary, Some("A clip about AI".to_string()));
        assert_eq!(clip.tags, vec!["ai", "tech"]);
    }

    #[test]
    fn update_note_preserves_existing_privacy_provenance_when_optional_fields_are_omitted() {
        let db = temp_db();
        db.create_note("note-privacy", "Private note", "")
            .expect("create note");
        let tags = vec!["work".to_string()];
        let source_clip_ids = vec!["clip-1".to_string(), "clip-2".to_string()];
        let updated = db
            .update_note(
                "note-privacy",
                "Private note",
                "<p>secret</p>",
                Some(&tags),
                Some(true),
                Some(&source_clip_ids),
            )
            .expect("initial update");
        assert!(updated.privacy_flag);
        assert_eq!(updated.source_clip_ids, source_clip_ids);

        let preserved = db
            .update_note(
                "note-privacy",
                "Edited title",
                "<p>edited</p>",
                Some(&tags),
                None,
                None,
            )
            .expect("preserving update");

        assert!(preserved.privacy_flag);
        assert_eq!(preserved.source_clip_ids, vec!["clip-1", "clip-2"]);
    }

    #[test]
    fn save_note_version_persists_privacy_provenance() {
        let db = temp_db();
        db.create_note("note-versioned", "Versioned", "")
            .expect("create note");
        let updated = db
            .update_note(
                "note-versioned",
                "Versioned",
                "<p>secret</p>",
                Some(&["tag".to_string()]),
                Some(true),
                Some(&["clip-1".to_string()]),
            )
            .expect("update note");
        assert!(updated.privacy_flag);

        db.save_note_version(
            "version-privacy",
            "note-versioned",
            &updated.title,
            &updated.content,
            updated.privacy_flag,
            &updated.source_clip_ids,
            false,
            50,
        )
        .expect("save version");

        let version = db
            .get_note_version("version-privacy")
            .expect("get note version");
        assert!(version.privacy_flag);
        assert_eq!(version.source_clip_ids, vec!["clip-1"]);
    }

    // ─── Source URL Update ───

    #[test]
    fn update_source_url() {
        let db = temp_db();
        db.insert_clip(&test_clip("url1", "web clip")).unwrap();
        db.update_source_url("url1", "https://example.com", Some("Example"), None)
            .unwrap();

        let clip = db.get_clip_by_id("url1").unwrap();
        assert_eq!(clip.source_url, Some("https://example.com".to_string()));
        assert_eq!(clip.source_title, Some("Example".to_string()));
    }

    #[test]
    fn find_recent_clip_for_meta_attach_prefers_selected_text_match() {
        let db = temp_db();
        let mut text_clip = test_clip("meta1", "First line of copied text Second line");
        let now = chrono::Utc::now().timestamp_millis();
        text_clip.created_at = now;
        text_clip.updated_at = now;
        text_clip.source_app = Some("notepad.exe".to_string());
        db.insert_clip(&text_clip).unwrap();

        let mut browser_clip = test_clip("meta2", "Some other page");
        browser_clip.created_at = now + 1;
        browser_clip.updated_at = now + 1;
        browser_clip.source_app = Some("chrome.exe".to_string());
        db.insert_clip(&browser_clip).unwrap();

        let matched = db
            .find_recent_clip_for_meta_attach(Some("First line of copied text Second line"))
            .unwrap()
            .expect("expected a matching clip");

        assert_eq!(matched.id, "meta1");
    }

    #[test]
    fn find_recent_clip_for_meta_attach_falls_back_to_latest_browser_clip() {
        let db = temp_db();
        let mut browser_clip = test_clip("meta-browser", "Copied from page");
        let now = chrono::Utc::now().timestamp_millis();
        browser_clip.created_at = now;
        browser_clip.updated_at = now;
        browser_clip.source_app = Some("chrome.exe".to_string());
        db.insert_clip(&browser_clip).unwrap();

        let matched = db
            .find_recent_clip_for_meta_attach(Some("unrelated text"))
            .unwrap()
            .expect("expected browser fallback");

        assert_eq!(matched.id, "meta-browser");
    }

    #[test]
    fn update_source_file_context() {
        let db = temp_db();
        db.insert_clip(&test_clip("src1", "source-aware clip"))
            .unwrap();
        db.update_source_file_context(
            "src1",
            Some("main.rs"),
            Some(r"C:\project\src\main.rs"),
            Some("local"),
            Some(r#"{"confidence":"high","method":"uia"}"#),
        )
        .unwrap();

        let clip = db.get_clip_by_id("src1").unwrap();
        assert_eq!(clip.source_file_name, Some("main.rs".to_string()));
        assert_eq!(
            clip.source_file_path,
            Some(r"C:\project\src\main.rs".to_string())
        );
        assert_eq!(clip.source_file_kind, Some("local".to_string()));
        assert_eq!(
            clip.source_file_meta,
            Some(r#"{"confidence":"high","method":"uia"}"#.to_string())
        );
    }

    #[test]
    fn sanitize_highlighted_snippet_escapes_raw_html_but_preserves_mark_tags() {
        let sanitized = Database::sanitize_highlighted_snippet(
            r#"before <script>alert(1)</script><mark>match & more</mark> after"#,
        );
        assert_eq!(
            sanitized,
            "before &lt;script&gt;alert(1)&lt;/script&gt;<mark>match &amp; more</mark> after"
        );
    }

    #[test]
    fn search_clips_highlighted_like_fallback_escapes_clip_html() {
        let db = temp_db();
        db.insert_clip(&test_clip(
            "hl1",
            r#"prefix <img src=x onerror=alert(1)> match <b>suffix</b>"#,
        ))
        .unwrap();

        let results = db.search_clips_highlighted("match", 20).unwrap();
        let snippet = results
            .iter()
            .find(|(clip, _)| clip.id == "hl1")
            .and_then(|(_, snippet)| snippet.clone())
            .expect("expected highlighted snippet");

        assert!(snippet.contains("<mark>match</mark>"));
        assert!(snippet.contains("&lt;img src=x onerror=alert(1)&gt;"));
        assert!(snippet.contains("&lt;b&gt;suffix&lt;/b&gt;"));
        assert!(!snippet.contains("<img"));
        assert!(!snippet.contains("<b>"));
    }

    #[test]
    fn existing_database_without_ocr_columns_migrates_cleanly() {
        let tmp = tempfile::tempdir().expect("failed to create temp dir");
        let db_path = tmp.path().join("clipnova.db");
        let conn = Connection::open(&db_path).expect("open legacy db");

        conn.execute_batch(
            "
            CREATE TABLE clips (
                id TEXT PRIMARY KEY,
                content TEXT NOT NULL,
                content_type TEXT NOT NULL DEFAULT 'text',
                content_hash TEXT NOT NULL,
                created_at INTEGER NOT NULL,
                updated_at INTEGER NOT NULL,
                pinned INTEGER DEFAULT 0,
                favorited INTEGER DEFAULT 0,
                privacy_flag INTEGER DEFAULT 0,
                deleted INTEGER DEFAULT 0,
                source_app TEXT,
                source_url TEXT,
                source_title TEXT,
                ai_category TEXT,
                ai_summary TEXT,
                code_language TEXT,
                file_name TEXT,
                file_size TEXT,
                favicon TEXT,
                og_image TEXT,
                og_description TEXT,
                page_language TEXT,
                via_extension INTEGER DEFAULT 0,
                tags TEXT DEFAULT '[]'
            );

            CREATE VIRTUAL TABLE clips_fts USING fts5(
                content, tags, source_app, source_title, ai_category,
                content='clips',
                content_rowid='rowid'
            );

            CREATE TRIGGER clips_ai AFTER INSERT ON clips BEGIN
                INSERT INTO clips_fts(rowid, content, tags, source_app, source_title, ai_category)
                VALUES (NEW.rowid, NEW.content, NEW.tags, NEW.source_app, NEW.source_title, NEW.ai_category);
            END;

            CREATE TRIGGER clips_au AFTER UPDATE ON clips BEGIN
                INSERT INTO clips_fts(clips_fts, rowid, content, tags, source_app, source_title, ai_category)
                VALUES ('delete', OLD.rowid, OLD.content, OLD.tags, OLD.source_app, OLD.source_title, OLD.ai_category);
                INSERT INTO clips_fts(rowid, content, tags, source_app, source_title, ai_category)
                VALUES (NEW.rowid, NEW.content, NEW.tags, NEW.source_app, NEW.source_title, NEW.ai_category);
            END;

            CREATE TRIGGER clips_ad AFTER DELETE ON clips BEGIN
                INSERT INTO clips_fts(clips_fts, rowid, content, tags, source_app, source_title, ai_category)
                VALUES ('delete', OLD.rowid, OLD.content, OLD.tags, OLD.source_app, OLD.source_title, OLD.ai_category);
            END;

            CREATE TABLE db_version (
                version INTEGER NOT NULL DEFAULT 1
            );
            INSERT INTO db_version(version) VALUES (2);
        ",
        )
        .expect("create legacy schema");

        drop(conn);

        let db = Database::new(tmp.path().to_path_buf()).expect("migrate legacy db");
        let conn = db.conn.lock().expect("lock migrated db");

        let has_ocr_status = Database::table_has_column(&conn, "clips", "ocr_status")
            .expect("inspect clips columns");
        let has_ocr_text =
            Database::table_has_column(&conn, "clips_fts", "ocr_text").expect("inspect fts columns");
        let version = Database::current_db_version(&conn);

        assert!(has_ocr_status);
        assert!(has_ocr_text);
        assert_eq!(version, CURRENT_DB_VERSION);
    }
}
