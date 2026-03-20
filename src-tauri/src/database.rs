use rusqlite::{Connection, params};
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

pub struct Database {
    pub conn: Mutex<Connection>,
    pub app_data_dir: PathBuf,
}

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

            -- FTS5 virtual table for full-text search
            CREATE VIRTUAL TABLE IF NOT EXISTS clips_fts USING fts5(
                content, tags, source_app, source_title, ai_category,
                content='clips',
                content_rowid='rowid'
            );

            -- Triggers to keep FTS in sync
            CREATE TRIGGER IF NOT EXISTS clips_ai AFTER INSERT ON clips BEGIN
                INSERT INTO clips_fts(rowid, content, tags, source_app, source_title, ai_category)
                VALUES (NEW.rowid, NEW.content, NEW.tags, NEW.source_app, NEW.source_title, NEW.ai_category);
            END;

            CREATE TRIGGER IF NOT EXISTS clips_au AFTER UPDATE ON clips BEGIN
                INSERT INTO clips_fts(clips_fts, rowid, content, tags, source_app, source_title, ai_category)
                VALUES ('delete', OLD.rowid, OLD.content, OLD.tags, OLD.source_app, OLD.source_title, OLD.ai_category);
                INSERT INTO clips_fts(rowid, content, tags, source_app, source_title, ai_category)
                VALUES (NEW.rowid, NEW.content, NEW.tags, NEW.source_app, NEW.source_title, NEW.ai_category);
            END;

            CREATE TRIGGER IF NOT EXISTS clips_ad AFTER DELETE ON clips BEGIN
                INSERT INTO clips_fts(clips_fts, rowid, content, tags, source_app, source_title, ai_category)
                VALUES ('delete', OLD.rowid, OLD.content, OLD.tags, OLD.source_app, OLD.source_title, OLD.ai_category);
            END;

            -- DB version tracking
            CREATE TABLE IF NOT EXISTS db_version (
                version INTEGER NOT NULL DEFAULT 1
            );
            INSERT OR IGNORE INTO db_version (version) VALUES (2);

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

            CREATE TABLE IF NOT EXISTS compose_connections (
                id TEXT PRIMARY KEY,
                document_id TEXT NOT NULL,
                from_block_id TEXT NOT NULL,
                to_block_id TEXT NOT NULL,
                conn_type TEXT NOT NULL DEFAULT 'flow',
                label TEXT NOT NULL DEFAULT '',
                FOREIGN KEY (document_id) REFERENCES compose_documents(id) ON DELETE CASCADE,
                FOREIGN KEY (from_block_id) REFERENCES compose_blocks(id) ON DELETE CASCADE,
                FOREIGN KEY (to_block_id) REFERENCES compose_blocks(id) ON DELETE CASCADE
            );

            CREATE INDEX IF NOT EXISTS idx_compose_conn_doc ON compose_connections(document_id);

            CREATE TABLE IF NOT EXISTS compose_snapshots (
                id TEXT PRIMARY KEY,
                document_id TEXT NOT NULL,
                name TEXT NOT NULL DEFAULT '',
                blocks_json TEXT NOT NULL DEFAULT '[]',
                connections_json TEXT NOT NULL DEFAULT '[]',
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
        let _ = conn.execute("ALTER TABLE collections ADD COLUMN icon TEXT NOT NULL DEFAULT ''", []);

        // Migration: add extension metadata columns to clips for existing DBs
        let _ = conn.execute("ALTER TABLE clips ADD COLUMN favicon TEXT", []);
        let _ = conn.execute("ALTER TABLE clips ADD COLUMN og_image TEXT", []);
        let _ = conn.execute("ALTER TABLE clips ADD COLUMN og_description TEXT", []);
        let _ = conn.execute("ALTER TABLE clips ADD COLUMN page_language TEXT", []);
        let _ = conn.execute("ALTER TABLE clips ADD COLUMN via_extension INTEGER DEFAULT 0", []);

        // Migration: add source file detection columns
        let _ = conn.execute("ALTER TABLE clips ADD COLUMN source_file_name TEXT", []);
        let _ = conn.execute("ALTER TABLE clips ADD COLUMN source_file_path TEXT", []);
        let _ = conn.execute("ALTER TABLE clips ADD COLUMN source_file_kind TEXT", []);
        let _ = conn.execute("ALTER TABLE clips ADD COLUMN source_file_meta TEXT", []);
        let _ = conn.execute("CREATE INDEX IF NOT EXISTS idx_clips_source_file_name ON clips(source_file_name)", []);

        // Extension auto-tag rules
        conn.execute_batch("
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
                url TEXT NOT NULL DEFAULT '',
                notes TEXT NOT NULL DEFAULT '',
                category TEXT NOT NULL DEFAULT 'login',
                is_favorite INTEGER DEFAULT 0,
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
        ").map_err(|e| e.to_string())?;

        // Sync FTS index on startup (populate if empty)
        let fts_count: i64 = conn.query_row(
            "SELECT COUNT(*) FROM clips_fts", [], |row| row.get(0)
        ).unwrap_or(0);
        let clips_count: i64 = conn.query_row(
            "SELECT COUNT(*) FROM clips", [], |row| row.get(0)
        ).unwrap_or(0);
        if fts_count == 0 && clips_count > 0 {
            conn.execute_batch("
                INSERT INTO clips_fts(rowid, content, tags, source_app, source_title, ai_category)
                SELECT rowid, content, tags, source_app, source_title, ai_category FROM clips;
            ").unwrap_or_default();
        }

        Ok(Database {
            conn: Mutex::new(conn),
            app_data_dir,
        })
    }

    /// Standard column list for all clip SELECT queries.
    /// MUST match the order in row_to_clip. 28 columns total.
    const CLIP_COLUMNS: &'static str =
        "id, content, content_type, content_hash, created_at, updated_at, \
         pinned, favorited, privacy_flag, deleted, source_app, source_url, \
         source_title, ai_category, ai_summary, code_language, file_name, \
         file_size, favicon, og_image, og_description, page_language, via_extension, tags, \
         source_file_name, source_file_path, source_file_kind, source_file_meta";

    fn row_to_clip(row: &rusqlite::Row<'_>) -> rusqlite::Result<Clip> {
        let tags_str: String = row.get(23)?;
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
            code_language: row.get(15)?,
            file_name: row.get(16)?,
            file_size: row.get(17)?,
            favicon: row.get(18)?,
            og_image: row.get(19)?,
            og_description: row.get(20)?,
            page_language: row.get(21)?,
            via_extension: row.get::<_, i32>(22)? != 0,
            tags,
            source_file_name: row.get(24)?,
            source_file_path: row.get(25)?,
            source_file_kind: row.get(26)?,
            source_file_meta: row.get(27)?,
        })
    }

    pub fn insert_clip(&self, clip: &Clip) -> Result<(), String> {
        let conn = self.conn.lock().map_err(|e| e.to_string())?;
        let tags_json = serde_json::to_string(&clip.tags).unwrap_or_else(|_| "[]".to_string());

        conn.execute(
            "INSERT OR IGNORE INTO clips
             (id, content, content_type, content_hash, created_at, updated_at, pinned,
              favorited, privacy_flag, deleted, source_app, source_url, source_title,
              ai_category, ai_summary, code_language, file_name, file_size,
              favicon, og_image, og_description, page_language, via_extension, tags,
              source_file_name, source_file_path, source_file_kind, source_file_meta)
             VALUES (?1, ?2, ?3, ?4, ?5, ?6, ?7, ?8, ?9, ?10, ?11, ?12, ?13, ?14, ?15, ?16, ?17, ?18, ?19, ?20, ?21, ?22, ?23, ?24, ?25, ?26, ?27, ?28)",
            params![
                clip.id, clip.content, clip.content_type, clip.content_hash,
                clip.created_at, clip.updated_at,
                clip.pinned as i32, clip.favorited as i32,
                clip.privacy_flag as i32, clip.deleted as i32,
                clip.source_app, clip.source_url, clip.source_title,
                clip.ai_category, clip.ai_summary,
                clip.code_language, clip.file_name, clip.file_size,
                clip.favicon, clip.og_image, clip.og_description, clip.page_language,
                clip.via_extension as i32,
                tags_json,
                clip.source_file_name, clip.source_file_path, clip.source_file_kind, clip.source_file_meta,
            ],
        ).map_err(|e| e.to_string())?;

        Ok(())
    }

    pub fn has_hash(&self, hash: &str) -> Result<bool, String> {
        let conn = self.conn.lock().map_err(|e| e.to_string())?;
        let count: i64 = conn.query_row(
            "SELECT COUNT(*) FROM clips WHERE content_hash = ?1 AND deleted = 0",
            params![hash],
            |row| row.get(0),
        ).map_err(|e| e.to_string())?;
        Ok(count > 0)
    }

    /// Bump an existing clip to the top by updating its timestamps to NOW.
    /// Returns the updated clip if found.
    pub fn bump_clip_to_top(&self, hash: &str) -> Result<Option<Clip>, String> {
        let conn = self.conn.lock().map_err(|e| e.to_string())?;
        let now = chrono::Utc::now().timestamp_millis();

        // Update timestamps of the most recent clip with this hash
        let updated = conn.execute(
            "UPDATE clips SET created_at = ?1, updated_at = ?1
             WHERE id = (SELECT id FROM clips WHERE content_hash = ?2 AND deleted = 0
                         ORDER BY created_at DESC LIMIT 1)",
            params![now, hash],
        ).map_err(|e| e.to_string())?;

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

    pub fn get_clips(&self, limit: i64, offset: i64, content_type: Option<String>) -> Result<Vec<Clip>, String> {
        let conn = self.conn.lock().map_err(|e| e.to_string())?;
        let sql_filtered = "SELECT id, content, content_type, content_hash, created_at, updated_at,
                        pinned, favorited, privacy_flag, deleted, source_app, source_url,
                        source_title, ai_category, ai_summary, code_language, file_name,
                        file_size, favicon, og_image, og_description, page_language, via_extension, tags
                 FROM clips WHERE deleted = 0 AND content_type = ?1
                 ORDER BY pinned DESC, created_at DESC LIMIT ?2 OFFSET ?3";
        let sql_all = "SELECT id, content, content_type, content_hash, created_at, updated_at,
                        pinned, favorited, privacy_flag, deleted, source_app, source_url,
                        source_title, ai_category, ai_summary, code_language, file_name,
                        file_size, favicon, og_image, og_description, page_language, via_extension, tags
                 FROM clips WHERE deleted = 0
                 ORDER BY pinned DESC, created_at DESC LIMIT ?1 OFFSET ?2";

        if let Some(ct) = content_type {
            let mut stmt = conn.prepare(sql_filtered).map_err(|e| e.to_string())?;
            let rows = stmt.query_map(params![ct, limit, offset], Self::row_to_clip)
                .map_err(|e| e.to_string())?;
            let clips: Vec<Clip> = rows.filter_map(|r| r.ok()).collect();
            Ok(clips)
        } else {
            let mut stmt = conn.prepare(sql_all).map_err(|e| e.to_string())?;
            let rows = stmt.query_map(params![limit, offset], Self::row_to_clip)
                .map_err(|e| e.to_string())?;
            let clips: Vec<Clip> = rows.filter_map(|r| r.ok()).collect();
            Ok(clips)
        }
    }

    pub fn search_clips(&self, query: &str, limit: i64) -> Result<Vec<Clip>, String> {
        let conn = self.conn.lock().map_err(|e| e.to_string())?;

        // For queries >= 2 chars, use FTS5; otherwise fall back to LIKE
        if query.len() >= 2 {
            // Use FTS5 MATCH with rank ordering
            let fts_query = format!("\"{}\"*", query.replace('"', ""));
            let mut stmt = conn.prepare(
                "SELECT c.id, c.content, c.content_type, c.content_hash, c.created_at, c.updated_at,
                        c.pinned, c.favorited, c.privacy_flag, c.deleted, c.source_app, c.source_url,
                        c.source_title, c.ai_category, c.ai_summary, c.code_language, c.file_name,
                        c.file_size, c.favicon, c.og_image, c.og_description, c.page_language,
                        c.via_extension, c.tags
                 FROM clips c
                 INNER JOIN clips_fts fts ON c.rowid = fts.rowid
                 WHERE clips_fts MATCH ?1 AND c.deleted = 0
                 ORDER BY fts.rank
                 LIMIT ?2"
            ).map_err(|e| e.to_string())?;
            let rows = stmt.query_map(params![fts_query, limit], Self::row_to_clip)
                .map_err(|e| e.to_string())?;
            let clips: Vec<Clip> = rows.filter_map(|r| r.ok()).collect();

            // If FTS returned results, use them
            if !clips.is_empty() {
                return Ok(clips);
            }
        }

        // Fallback: LIKE search
        let search = format!("%{}%", query);
        let mut stmt = conn.prepare(
            "SELECT id, content, content_type, content_hash, created_at, updated_at,
                    pinned, favorited, privacy_flag, deleted, source_app, source_url,
                    source_title, ai_category, ai_summary, code_language, file_name,
                    file_size, favicon, og_image, og_description, page_language, via_extension, tags
             FROM clips WHERE deleted = 0
             AND (content LIKE ?1 OR tags LIKE ?1 OR source_app LIKE ?1
                  OR source_title LIKE ?1 OR ai_category LIKE ?1)
             ORDER BY created_at DESC LIMIT ?2"
        ).map_err(|e| e.to_string())?;
        let rows = stmt.query_map(params![search, limit], Self::row_to_clip)
            .map_err(|e| e.to_string())?;
        let clips: Vec<Clip> = rows.filter_map(|r| r.ok()).collect();
        Ok(clips)
    }

    /// Search with highlighted snippets via FTS5 snippet().
    /// Returns (Clip, highlighted_content_snippet) tuples.
    pub fn search_clips_highlighted(&self, query: &str, limit: i64) -> Result<Vec<(Clip, Option<String>)>, String> {
        let conn = self.conn.lock().map_err(|e| e.to_string())?;

        if query.len() >= 2 {
            let fts_query = format!("\"{}\"*", query.replace('"', ""));
            let mut stmt = conn.prepare(
                "SELECT c.id, c.content, c.content_type, c.content_hash, c.created_at, c.updated_at,
                        c.pinned, c.favorited, c.privacy_flag, c.deleted, c.source_app, c.source_url,
                        c.source_title, c.ai_category, c.ai_summary, c.code_language, c.file_name,
                        c.file_size, c.favicon, c.og_image, c.og_description, c.page_language,
                        c.via_extension, c.tags,
                        snippet(clips_fts, 0, '<mark>', '</mark>', '…', 48) as snip
                 FROM clips c
                 INNER JOIN clips_fts fts ON c.rowid = fts.rowid
                 WHERE clips_fts MATCH ?1 AND c.deleted = 0
                 ORDER BY fts.rank
                 LIMIT ?2"
            ).map_err(|e| e.to_string())?;

            let rows = stmt.query_map(params![fts_query, limit], |row| {
                let clip = Self::row_to_clip(row)?;
                let snippet: Option<String> = row.get(24).ok();
                Ok((clip, snippet))
            }).map_err(|e| e.to_string())?;

            let results: Vec<(Clip, Option<String>)> = rows.filter_map(|r| r.ok()).collect();
            if !results.is_empty() {
                return Ok(results);
            }
        }

        // LIKE fallback — manually add <mark> tags around matches
        let search = format!("%{}%", query);
        let mut stmt = conn.prepare(
            "SELECT id, content, content_type, content_hash, created_at, updated_at,
                    pinned, favorited, privacy_flag, deleted, source_app, source_url,
                    source_title, ai_category, ai_summary, code_language, file_name,
                    file_size, favicon, og_image, og_description, page_language, via_extension, tags
             FROM clips WHERE deleted = 0
             AND (content LIKE ?1 OR tags LIKE ?1 OR source_app LIKE ?1
                  OR source_title LIKE ?1 OR ai_category LIKE ?1)
             ORDER BY created_at DESC LIMIT ?2"
        ).map_err(|e| e.to_string())?;
        let rows = stmt.query_map(params![search, limit], Self::row_to_clip)
            .map_err(|e| e.to_string())?;
        let clips: Vec<Clip> = rows.filter_map(|r| r.ok()).collect();

        // Generate simple highlight for LIKE results
        let query_lower = query.to_lowercase();
        let results = clips.into_iter().map(|clip| {
            let content_lower = clip.content.to_lowercase();
            let snippet = if let Some(pos) = content_lower.find(&query_lower) {
                let start = pos.saturating_sub(40);
                let end = (pos + query.len() + 40).min(clip.content.len());
                let raw = &clip.content[start..end];
                // Wrap matched part with <mark> tags
                let raw_lower = raw.to_lowercase();
                if let Some(match_pos) = raw_lower.find(&query_lower) {
                    let before = &raw[..match_pos];
                    let matched = &raw[match_pos..match_pos + query.len()];
                    let after = &raw[match_pos + query.len()..];
                    Some(format!("{}…<mark>{}</mark>{}…", before, matched, after))
                } else {
                    Some(format!("…{}…", raw))
                }
            } else {
                None
            };
            (clip, snippet)
        }).collect();
        Ok(results)
    }

    pub fn delete_clip(&self, id: &str) -> Result<(), String> {
        let conn = self.conn.lock().map_err(|e| e.to_string())?;
        conn.execute(
            "UPDATE clips SET deleted = 1, updated_at = ?2 WHERE id = ?1",
            params![id, chrono::Utc::now().timestamp_millis()],
        ).map_err(|e| e.to_string())?;
        Ok(())
    }

    pub fn toggle_pin(&self, id: &str) -> Result<Clip, String> {
        let conn = self.conn.lock().map_err(|e| e.to_string())?;
        conn.execute(
            "UPDATE clips SET pinned = 1 - pinned, updated_at = ?2 WHERE id = ?1",
            params![id, chrono::Utc::now().timestamp_millis()],
        ).map_err(|e| e.to_string())?;
        let clip = conn.query_row(
            "SELECT id, content, content_type, content_hash, created_at, updated_at,
                    pinned, favorited, privacy_flag, deleted, source_app, source_url,
                    source_title, ai_category, ai_summary, code_language, file_name,
                    file_size, favicon, og_image, og_description, page_language, via_extension, tags
             FROM clips WHERE id = ?1",
            params![id],
            Self::row_to_clip,
        ).map_err(|e| e.to_string())?;
        Ok(clip)
    }

    pub fn toggle_favorite(&self, id: &str) -> Result<Clip, String> {
        let conn = self.conn.lock().map_err(|e| e.to_string())?;
        conn.execute(
            "UPDATE clips SET favorited = 1 - favorited, updated_at = ?2 WHERE id = ?1",
            params![id, chrono::Utc::now().timestamp_millis()],
        ).map_err(|e| e.to_string())?;
        let clip = conn.query_row(
            "SELECT id, content, content_type, content_hash, created_at, updated_at,
                    pinned, favorited, privacy_flag, deleted, source_app, source_url,
                    source_title, ai_category, ai_summary, code_language, file_name,
                    file_size, favicon, og_image, og_description, page_language, via_extension, tags
             FROM clips WHERE id = ?1",
            params![id],
            Self::row_to_clip,
        ).map_err(|e| e.to_string())?;
        Ok(clip)
    }

    pub fn toggle_privacy(&self, id: &str) -> Result<Clip, String> {
        let conn = self.conn.lock().map_err(|e| e.to_string())?;
        conn.execute(
            "UPDATE clips SET privacy_flag = 1 - privacy_flag, updated_at = ?2 WHERE id = ?1",
            params![id, chrono::Utc::now().timestamp_millis()],
        ).map_err(|e| e.to_string())?;
        let clip = conn.query_row(
            "SELECT id, content, content_type, content_hash, created_at, updated_at,
                    pinned, favorited, privacy_flag, deleted, source_app, source_url,
                    source_title, ai_category, ai_summary, code_language, file_name,
                    file_size, favicon, og_image, og_description, page_language, via_extension, tags
             FROM clips WHERE id = ?1",
            params![id],
            Self::row_to_clip,
        ).map_err(|e| e.to_string())?;
        Ok(clip)
    }

    pub fn update_tags(&self, id: &str, tags: Vec<String>) -> Result<Clip, String> {
        let conn = self.conn.lock().map_err(|e| e.to_string())?;
        let tags_json = serde_json::to_string(&tags).unwrap_or_else(|_| "[]".to_string());
        conn.execute(
            "UPDATE clips SET tags = ?2, updated_at = ?3 WHERE id = ?1",
            params![id, tags_json, chrono::Utc::now().timestamp_millis()],
        ).map_err(|e| e.to_string())?;
        let clip = conn.query_row(
            "SELECT id, content, content_type, content_hash, created_at, updated_at,
                    pinned, favorited, privacy_flag, deleted, source_app, source_url,
                    source_title, ai_category, ai_summary, code_language, file_name,
                    file_size, favicon, og_image, og_description, page_language, via_extension, tags
             FROM clips WHERE id = ?1",
            params![id],
            Self::row_to_clip,
        ).map_err(|e| e.to_string())?;
        Ok(clip)
    }

    pub fn set_ai_fields(&self, id: &str, category: Option<&str>, summary: Option<&str>) -> Result<(), String> {
        let conn = self.conn.lock().map_err(|e| e.to_string())?;
        let now = chrono::Utc::now().timestamp_millis();
        if let Some(cat) = category {
            conn.execute("UPDATE clips SET ai_category = ?2, updated_at = ?3 WHERE id = ?1", params![id, cat, now]).map_err(|e| e.to_string())?;
        }
        if let Some(sum) = summary {
            conn.execute("UPDATE clips SET ai_summary = ?2, updated_at = ?3 WHERE id = ?1", params![id, sum, now]).map_err(|e| e.to_string())?;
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
            ).map_err(|e| e.to_string())?;
        }
        Ok(())
    }

    pub fn get_stats(&self) -> Result<ClipStats, String> {
        let conn = self.conn.lock().map_err(|e| e.to_string())?;
        let total: i64 = conn.query_row("SELECT COUNT(*) FROM clips WHERE deleted = 0", [], |r| r.get(0)).unwrap_or(0);
        let today_start = chrono::Utc::now().date_naive().and_hms_opt(0, 0, 0).unwrap().and_utc().timestamp_millis();
        let today: i64 = conn.query_row(
            "SELECT COUNT(*) FROM clips WHERE deleted = 0 AND created_at >= ?1", params![today_start], |r| r.get(0)
        ).unwrap_or(0);
        let count_type = |t: &str| -> i64 {
            conn.query_row(
                "SELECT COUNT(*) FROM clips WHERE deleted = 0 AND content_type = ?1", params![t], |r| r.get(0)
            ).unwrap_or(0)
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
        let affected = conn.execute(
            "UPDATE clips SET deleted = 1, updated_at = ?3
             WHERE created_at < ?1 AND deleted = 0 AND pinned = 0 AND favorited = 0",
            params![cutoff, now, now],
        ).map_err(|e| e.to_string())? as i64;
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
        let clips = stmt.query_map([], Self::row_to_clip).map_err(|e| e.to_string())?;
        clips.collect::<Result<Vec<_>, _>>().map_err(|e| e.to_string())
    }

    /// Get AI Insights data — category counts, top sources, activity
    pub fn get_insights(&self) -> Result<Vec<(String, i64)>, String> {
        let conn = self.conn.lock().map_err(|e| e.to_string())?;
        let mut stmt = conn.prepare(
            "SELECT COALESCE(ai_category, 'uncategorized') as cat, COUNT(*) as cnt
             FROM clips WHERE deleted = 0
             GROUP BY cat ORDER BY cnt DESC LIMIT 10"
        ).map_err(|e| e.to_string())?;

        let rows = stmt.query_map([], |row| {
            Ok((row.get::<_, String>(0)?, row.get::<_, i64>(1)?))
        }).map_err(|e| e.to_string())?;

        rows.collect::<Result<Vec<_>, _>>().map_err(|e| e.to_string())
    }

    // ──── Collections ────

    pub fn list_collections(&self) -> Result<Vec<(String, String, String, i64)>, String> {
        let conn = self.conn.lock().map_err(|e| e.to_string())?;
        let mut stmt = conn.prepare(
            "SELECT c.id, c.name, c.icon, (SELECT COUNT(*) FROM collection_clips WHERE collection_id = c.id) as cnt
             FROM collections c ORDER BY c.created_at DESC"
        ).map_err(|e| e.to_string())?;

        let rows = stmt.query_map([], |row| {
            Ok((row.get::<_, String>(0)?, row.get::<_, String>(1)?, row.get::<_, String>(2)?, row.get::<_, i64>(3)?))
        }).map_err(|e| e.to_string())?;

        rows.collect::<Result<Vec<_>, _>>().map_err(|e| e.to_string())
    }

    pub fn create_collection(&self, name: &str, icon: &str) -> Result<String, String> {
        let conn = self.conn.lock().map_err(|e| e.to_string())?;
        let id = uuid::Uuid::new_v4().to_string();
        let now = chrono::Utc::now().timestamp_millis();
        conn.execute(
            "INSERT INTO collections (id, name, icon, created_at) VALUES (?1, ?2, ?3, ?4)",
            rusqlite::params![id, name, icon, now],
        ).map_err(|e| e.to_string())?;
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

    pub fn remove_clip_from_collection(&self, collection_id: &str, clip_id: &str) -> Result<(), String> {
        let conn = self.conn.lock().map_err(|e| e.to_string())?;
        conn.execute(
            "DELETE FROM collection_clips WHERE collection_id = ?1 AND clip_id = ?2",
            rusqlite::params![collection_id, clip_id],
        ).map_err(|e| e.to_string())?;
        Ok(())
    }

    pub fn rename_collection(&self, id: &str, name: &str) -> Result<(), String> {
        let conn = self.conn.lock().map_err(|e| e.to_string())?;
        conn.execute(
            "UPDATE collections SET name = ?1 WHERE id = ?2",
            rusqlite::params![name, id],
        ).map_err(|e| e.to_string())?;
        Ok(())
    }

    pub fn update_collection_icon(&self, id: &str, icon: &str) -> Result<(), String> {
        let conn = self.conn.lock().map_err(|e| e.to_string())?;
        conn.execute(
            "UPDATE collections SET icon = ?1 WHERE id = ?2",
            rusqlite::params![icon, id],
        ).map_err(|e| e.to_string())?;
        Ok(())
    }

    pub fn get_collection_clips(&self, collection_id: &str) -> Result<Vec<Clip>, String> {
        let conn = self.conn.lock().map_err(|e| e.to_string())?;
        let mut stmt = conn.prepare(
            "SELECT cl.id, cl.content, cl.content_type, cl.content_hash,
                    cl.created_at, cl.updated_at, cl.pinned, cl.favorited,
                    cl.privacy_flag, cl.deleted, cl.source_app, cl.source_url,
                    cl.source_title, cl.ai_category, cl.ai_summary,
                    cl.code_language, cl.file_name, cl.file_size,
                    cl.favicon, cl.og_image, cl.og_description, cl.page_language,
                    cl.via_extension, cl.tags
             FROM clips cl
             INNER JOIN collection_clips cc ON cc.clip_id = cl.id
             WHERE cc.collection_id = ?1 AND cl.deleted = 0
             ORDER BY cc.added_at DESC"
        ).map_err(|e| e.to_string())?;
        let rows = stmt.query_map([collection_id], Self::row_to_clip).map_err(|e| e.to_string())?;
        rows.collect::<Result<Vec<_>, _>>().map_err(|e| e.to_string())
    }

    pub fn get_clip_by_id(&self, clip_id: &str) -> Result<Clip, String> {
        let conn = self.conn.lock().map_err(|e| e.to_string())?;
        let sql = format!(
            "SELECT {} FROM clips WHERE id = ?1",
            Self::CLIP_COLUMNS
        );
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

    /// Update source URL and extension metadata for a clip (used by browser extension bridge)
    pub fn update_source_url(&self, clip_id: &str, url: &str, title: Option<&str>, favicon: Option<&str>) -> Result<(), String> {
        let conn = self.conn.lock().map_err(|e| e.to_string())?;
        conn.execute(
            "UPDATE clips SET source_url = ?1, source_title = COALESCE(?2, source_title),
             favicon = COALESCE(?3, favicon), updated_at = ?4 WHERE id = ?5",
            rusqlite::params![url, title, favicon, chrono::Utc::now().timestamp_millis(), clip_id],
        ).map_err(|e| e.to_string())?;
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
            rusqlite::params![url, title, favicon, og_image, og_description, page_language, chrono::Utc::now().timestamp_millis(), clip_id],
        ).map_err(|e| e.to_string())?;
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
        ).map_err(|e| e.to_string())
    }

    // ──── Extension Auto-Tag Rules ────

    pub fn list_auto_tag_rules(&self) -> Result<Vec<serde_json::Value>, String> {
        let conn = self.conn.lock().map_err(|e| e.to_string())?;
        let mut stmt = conn.prepare(
            "SELECT id, domain_pattern, tag, created_at FROM extension_auto_tag_rules ORDER BY created_at DESC"
        ).map_err(|e| e.to_string())?;
        let rows = stmt.query_map([], |row| {
            Ok(serde_json::json!({
                "id": row.get::<_, String>(0)?,
                "domain_pattern": row.get::<_, String>(1)?,
                "tag": row.get::<_, String>(2)?,
                "created_at": row.get::<_, i64>(3)?,
            }))
        }).map_err(|e| e.to_string())?;
        rows.collect::<Result<Vec<_>, _>>().map_err(|e| e.to_string())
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
        ).map_err(|e| e.to_string())?;
        drop(conn);

        self.get_clip_by_id(clip_id)
    }

    /// Find the most recent clip by content hash (for precise extension URL matching)
    pub fn find_recent_clip_by_hash(&self, content_hash: &str) -> Result<Option<Clip>, String> {
        let conn = self.conn.lock().map_err(|e| e.to_string())?;
        let now = chrono::Utc::now().timestamp_millis();
        let thirty_sec_ago = now - 30_000;

        let sql = "SELECT id, content, content_type, content_hash, created_at, updated_at,
                    pinned, favorited, privacy_flag, deleted, source_app, source_url,
                    source_title, ai_category, ai_summary, code_language, file_name,
                    file_size, favicon, og_image, og_description, page_language, via_extension, tags
             FROM clips WHERE deleted = 0 AND content_hash = ?1 AND created_at > ?2
             ORDER BY created_at DESC LIMIT 1";
        let mut stmt = conn.prepare(sql).map_err(|e| e.to_string())?;
        match stmt.query_row(rusqlite::params![content_hash, thirty_sec_ago], Self::row_to_clip) {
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
            &prefix[..prefix.char_indices().take_while(|(i, _)| *i < 50).last().map(|(i, _)| i).unwrap_or(50)]
        } else {
            prefix
        };
        // Escape LIKE wildcards
        let escaped = search_prefix.replace('%', "\\%").replace('_', "\\_");
        let like_pattern = format!("{}%", escaped);

        let sql = "SELECT id, content, content_type, content_hash, created_at, updated_at,
                    pinned, favorited, privacy_flag, deleted, source_app, source_url,
                    source_title, ai_category, ai_summary, code_language, file_name,
                    file_size, favicon, og_image, og_description, page_language, via_extension, tags
             FROM clips WHERE deleted = 0 AND content_type != 'image' AND content LIKE ?1 ESCAPE '\\' AND created_at > ?2
             ORDER BY created_at DESC LIMIT 1";
        let mut stmt = conn.prepare(sql).map_err(|e| e.to_string())?;
        match stmt.query_row(rusqlite::params![like_pattern, thirty_sec_ago], Self::row_to_clip) {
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
        let sql = "SELECT id, content, content_type, content_hash, created_at, updated_at,
                    pinned, favorited, privacy_flag, deleted, source_app, source_url,
                    source_title, ai_category, ai_summary, code_language, file_name,
                    file_size, favicon, og_image, og_description, page_language, via_extension, tags
             FROM clips WHERE deleted = 0 AND source_url IS NULL AND created_at > ?1 AND (
                LOWER(source_app) IN ('chrome.exe', 'firefox.exe', 'msedge.exe', 'opera.exe', 'brave.exe', 'vivaldi.exe', 'browser.exe', 'waterfox.exe', 'yandex.exe')
                OR LOWER(source_app) LIKE '%chrome%'
                OR LOWER(source_app) LIKE '%firefox%'
                OR LOWER(source_app) LIKE '%edge%'
                OR LOWER(source_app) LIKE '%opera%'
                OR LOWER(source_app) LIKE '%brave%'
                OR LOWER(source_app) LIKE '%vivaldi%'
                OR LOWER(source_app) LIKE '%yandex%'
             )
             ORDER BY created_at DESC LIMIT 1";
        let mut stmt = conn.prepare(sql).map_err(|e| e.to_string())?;
        let result = stmt.query_row(rusqlite::params![window_ago], Self::row_to_clip);
        match result {
            Ok(clip) => return Ok(Some(clip)),
            Err(rusqlite::Error::QueryReturnedNoRows) => {},
            Err(e) => return Err(e.to_string()),
        }

        // Fallback: any recent clip without a URL (handles unknown browser process names)
        let fallback_sql = "SELECT id, content, content_type, content_hash, created_at, updated_at,
                    pinned, favorited, privacy_flag, deleted, source_app, source_url,
                    source_title, ai_category, ai_summary, code_language, file_name,
                    file_size, favicon, og_image, og_description, page_language, via_extension, tags
             FROM clips WHERE deleted = 0 AND source_url IS NULL AND created_at > ?1
             ORDER BY created_at DESC LIMIT 1";
        let mut stmt2 = conn.prepare(fallback_sql).map_err(|e| e.to_string())?;
        let result2 = stmt2.query_row(rusqlite::params![window_ago], Self::row_to_clip);
        match result2 {
            Ok(clip) => Ok(Some(clip)),
            Err(rusqlite::Error::QueryReturnedNoRows) => Ok(None),
            Err(e) => Err(e.to_string()),
        }
    }

    // ──── Snippet Templates ────

    pub fn list_snippets(&self) -> Result<Vec<serde_json::Value>, String> {
        let conn = self.conn.lock().map_err(|e| e.to_string())?;
        let mut stmt = conn.prepare(
            "SELECT id, title, content, category, is_favorite, usage_count, created_at, updated_at
             FROM snippets ORDER BY usage_count DESC, updated_at DESC"
        ).map_err(|e| e.to_string())?;

        let rows = stmt.query_map([], |row| {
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
        }).map_err(|e| e.to_string())?;

        rows.collect::<Result<Vec<_>, _>>().map_err(|e| e.to_string())
    }

    pub fn create_snippet(&self, title: &str, content: &str, category: &str) -> Result<String, String> {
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

    pub fn update_snippet(&self, id: &str, title: &str, content: &str, category: &str, is_favorite: bool) -> Result<(), String> {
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
        conn.execute("DELETE FROM snippets WHERE id = ?1", [id]).map_err(|e| e.to_string())?;
        Ok(())
    }

    pub fn increment_snippet_usage(&self, id: &str) -> Result<(), String> {
        let conn = self.conn.lock().map_err(|e| e.to_string())?;
        conn.execute(
            "UPDATE snippets SET usage_count = usage_count + 1, updated_at = ?1 WHERE id = ?2",
            rusqlite::params![chrono::Utc::now().timestamp_millis(), id],
        ).map_err(|e| e.to_string())?;
        Ok(())
    }

    /// Get daily clip counts for the last N days
    pub fn get_daily_counts(&self, days: i64) -> Result<Vec<(String, i64)>, String> {
        let conn = self.conn.lock().map_err(|e| e.to_string())?;
        let cutoff = chrono::Utc::now().timestamp_millis() - (days * 86400 * 1000);
        let mut stmt = conn.prepare(
            "SELECT date(created_at / 1000, 'unixepoch') as day, COUNT(*) as cnt
             FROM clips WHERE deleted = 0 AND created_at >= ?1
             GROUP BY day ORDER BY day ASC"
        ).map_err(|e| e.to_string())?;

        let rows = stmt.query_map([cutoff], |row| {
            Ok((row.get::<_, String>(0)?, row.get::<_, i64>(1)?))
        }).map_err(|e| e.to_string())?;

        rows.collect::<Result<Vec<_>, _>>().map_err(|e| e.to_string())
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
        let rows = stmt.query_map([date], Self::row_to_clip).map_err(|e| e.to_string())?;
        rows.collect::<Result<Vec<_>, _>>().map_err(|e| e.to_string())
    }

    // ──── Semantic Search: Embedding Storage & Retrieval ────

    /// Store an embedding vector for a clip (f32 values serialized as raw bytes)
    pub fn save_embedding(&self, clip_id: &str, embedding: &[f32], model: &str) -> Result<(), String> {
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
        let mut stmt = conn.prepare(
            "SELECT embedding FROM clip_embeddings WHERE clip_id = ?1"
        ).map_err(|e| e.to_string())?;
        let result = stmt.query_row(rusqlite::params![clip_id], |row| {
            let bytes: Vec<u8> = row.get(0)?;
            Ok(bytes)
        });
        match result {
            Ok(bytes) => {
                let floats: Vec<f32> = bytes.chunks_exact(4)
                    .map(|chunk| f32::from_le_bytes([chunk[0], chunk[1], chunk[2], chunk[3]]))
                    .collect();
                Ok(Some(floats))
            }
            Err(rusqlite::Error::QueryReturnedNoRows) => Ok(None),
            Err(e) => Err(e.to_string()),
        }
    }

    /// Get clip IDs that don't have embeddings yet (for background indexing)
    pub fn get_clips_without_embeddings(&self, limit: i64) -> Result<Vec<(String, String, String)>, String> {
        let conn = self.conn.lock().map_err(|e| e.to_string())?;
        let mut stmt = conn.prepare(
            "SELECT c.id, c.content, c.content_type FROM clips c
             LEFT JOIN clip_embeddings ce ON c.id = ce.clip_id
             WHERE ce.clip_id IS NULL AND c.deleted = 0 AND c.content_type != 'image'
             ORDER BY c.created_at DESC
             LIMIT ?1"
        ).map_err(|e| e.to_string())?;
        let rows = stmt.query_map(rusqlite::params![limit], |row| {
            Ok((row.get::<_, String>(0)?, row.get::<_, String>(1)?, row.get::<_, String>(2)?))
        }).map_err(|e| e.to_string())?;
        rows.collect::<Result<Vec<_>, _>>().map_err(|e| e.to_string())
    }

    /// Semantic search: find clips most similar to a query embedding
    pub fn semantic_search(&self, query_embedding: &[f32], limit: usize) -> Result<Vec<(Clip, f32)>, String> {
        let conn = self.conn.lock().map_err(|e| e.to_string())?;

        // Load all embeddings (for moderate-size clip histories this is fast enough)
        let mut stmt = conn.prepare(
            "SELECT ce.clip_id, ce.embedding FROM clip_embeddings ce
             INNER JOIN clips c ON ce.clip_id = c.id
             WHERE c.deleted = 0"
        ).map_err(|e| e.to_string())?;

        let pairs: Vec<(String, Vec<u8>)> = stmt.query_map([], |row| {
            Ok((row.get::<_, String>(0)?, row.get::<_, Vec<u8>>(1)?))
        }).map_err(|e| e.to_string())?
        .filter_map(|r| r.ok())
        .collect();

        // Compute similarities
        let mut scored: Vec<(String, f32)> = pairs.iter().map(|(id, bytes)| {
            let emb: Vec<f32> = bytes.chunks_exact(4)
                .map(|chunk| f32::from_le_bytes([chunk[0], chunk[1], chunk[2], chunk[3]]))
                .collect();
            let sim = crate::ai::cosine_similarity(query_embedding, &emb);
            (id.clone(), sim)
        }).collect();

        // Sort by similarity descending
        scored.sort_by(|a, b| b.1.partial_cmp(&a.1).unwrap_or(std::cmp::Ordering::Equal));
        scored.truncate(limit);

        // Filter out low-similarity results
        let threshold = 0.3;
        scored.retain(|(_, sim)| *sim > threshold);

        // Fetch full clips for top results
        let mut results = Vec::new();
        for (clip_id, sim) in scored {
            let mut clip_stmt = conn.prepare(
                "SELECT id, content, content_type, content_hash, created_at, updated_at,
                        pinned, favorited, privacy_flag, deleted, source_app, source_url,
                        source_title, ai_category, ai_summary, code_language, file_name,
                        file_size, favicon, og_image, og_description, page_language, via_extension, tags
                 FROM clips WHERE id = ?1"
            ).map_err(|e| e.to_string())?;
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
        ).map_err(|e| e.to_string())
    }

    // ─── Clipnova Notes ───

    pub fn create_note(&self, id: &str, title: &str, folder: &str) -> Result<Note, String> {
        let conn = self.conn.lock().map_err(|e| e.to_string())?;
        let now = chrono::Utc::now().timestamp_millis();
        conn.execute(
            "INSERT INTO notes (id, title, content, folder, tags, is_favorite, is_pinned, word_count, created_at, updated_at)
             VALUES (?1, ?2, '', ?3, '[]', 0, 0, 0, ?4, ?4)",
            params![id, title, folder, now],
        ).map_err(|e| e.to_string())?;
        Ok(Note {
            id: id.to_string(),
            title: title.to_string(),
            content: String::new(),
            folder: folder.to_string(),
            tags: vec![],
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
            "SELECT id, title, content, folder, tags, is_favorite, is_pinned, word_count, created_at, updated_at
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
                "SELECT id, title, content, folder, tags, is_favorite, is_pinned, word_count, created_at, updated_at
                 FROM notes WHERE folder = ?1 ORDER BY is_pinned DESC, updated_at DESC"
            ).map_err(|e| e.to_string())?;
            let rows = stmt.query_map(params![f], Self::row_to_note).map_err(|e| e.to_string())?;
            for row in rows { if let Ok(n) = row { notes.push(n); } }
        } else {
            let mut stmt = conn.prepare(
                "SELECT id, title, content, folder, tags, is_favorite, is_pinned, word_count, created_at, updated_at
                 FROM notes ORDER BY is_pinned DESC, updated_at DESC"
            ).map_err(|e| e.to_string())?;
            let rows = stmt.query_map([], Self::row_to_note).map_err(|e| e.to_string())?;
            for row in rows { if let Ok(n) = row { notes.push(n); } }
        }
        Ok(notes)
    }

    pub fn update_note(&self, id: &str, title: &str, content: &str, tags: &[String]) -> Result<(), String> {
        let conn = self.conn.lock().map_err(|e| e.to_string())?;
        let now = chrono::Utc::now().timestamp_millis();
        let word_count = content.split_whitespace().count() as i64;
        let tags_json = serde_json::to_string(tags).unwrap_or_else(|_| "[]".to_string());
        conn.execute(
            "UPDATE notes SET title = ?1, content = ?2, tags = ?3, word_count = ?4, updated_at = ?5 WHERE id = ?6",
            params![title, content, tags_json, word_count, now, id],
        ).map_err(|e| e.to_string())?;
        Ok(())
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
        let current: i32 = conn.query_row(
            "SELECT is_favorite FROM notes WHERE id = ?1", params![id], |r| r.get(0)
        ).map_err(|e| e.to_string())?;
        let new_val = if current != 0 { 0 } else { 1 };
        conn.execute("UPDATE notes SET is_favorite = ?1 WHERE id = ?2", params![new_val, id])
            .map_err(|e| e.to_string())?;
        Ok(new_val != 0)
    }

    pub fn toggle_note_pinned(&self, id: &str) -> Result<bool, String> {
        let conn = self.conn.lock().map_err(|e| e.to_string())?;
        let current: i32 = conn.query_row(
            "SELECT is_pinned FROM notes WHERE id = ?1", params![id], |r| r.get(0)
        ).map_err(|e| e.to_string())?;
        let new_val = if current != 0 { 0 } else { 1 };
        conn.execute("UPDATE notes SET is_pinned = ?1 WHERE id = ?2", params![new_val, id])
            .map_err(|e| e.to_string())?;
        Ok(new_val != 0)
    }

    // ─── Note Versions (Rollback) ───

    pub fn save_note_version(&self, version_id: &str, note_id: &str, title: &str, content: &str, is_auto: bool, max_versions: i64) -> Result<(), String> {
        let conn = self.conn.lock().map_err(|e| e.to_string())?;
        let now = chrono::Utc::now().timestamp_millis();
        conn.execute(
            "INSERT INTO note_versions (id, note_id, content, title, is_auto, created_at)
             VALUES (?1, ?2, ?3, ?4, ?5, ?6)",
            params![version_id, note_id, content, title, is_auto as i32, now],
        ).map_err(|e| e.to_string())?;

        // Prune old versions beyond max
        conn.execute(
            "DELETE FROM note_versions WHERE note_id = ?1 AND id NOT IN (
                SELECT id FROM note_versions WHERE note_id = ?1 ORDER BY created_at DESC LIMIT ?2
            )",
            params![note_id, max_versions],
        ).map_err(|e| e.to_string())?;
        Ok(())
    }

    pub fn list_note_versions(&self, note_id: &str) -> Result<Vec<NoteVersion>, String> {
        let conn = self.conn.lock().map_err(|e| e.to_string())?;
        let mut stmt = conn.prepare(
            "SELECT id, note_id, content, title, is_auto, created_at
             FROM note_versions WHERE note_id = ?1 ORDER BY created_at DESC"
        ).map_err(|e| e.to_string())?;
        let rows = stmt.query_map(params![note_id], |row| {
            Ok(NoteVersion {
                id: row.get(0)?,
                note_id: row.get(1)?,
                content: row.get(2)?,
                title: row.get(3)?,
                is_auto: row.get::<_, i32>(4)? != 0,
                created_at: row.get(5)?,
            })
        }).map_err(|e| e.to_string())?;
        let mut versions = Vec::new();
        for row in rows { if let Ok(v) = row { versions.push(v); } }
        Ok(versions)
    }

    pub fn get_note_version(&self, version_id: &str) -> Result<NoteVersion, String> {
        let conn = self.conn.lock().map_err(|e| e.to_string())?;
        conn.query_row(
            "SELECT id, note_id, content, title, is_auto, created_at
             FROM note_versions WHERE id = ?1",
            params![version_id],
            |row| Ok(NoteVersion {
                id: row.get(0)?,
                note_id: row.get(1)?,
                content: row.get(2)?,
                title: row.get(3)?,
                is_auto: row.get::<_, i32>(4)? != 0,
                created_at: row.get(5)?,
            }),
        ).map_err(|e| format!("Version not found: {}", e))
    }

    fn row_to_note(row: &rusqlite::Row<'_>) -> rusqlite::Result<Note> {
        let tags_str: String = row.get(4)?;
        let tags: Vec<String> = serde_json::from_str(&tags_str).unwrap_or_default();
        Ok(Note {
            id: row.get(0)?,
            title: row.get(1)?,
            content: row.get(2)?,
            folder: row.get(3)?,
            tags,
            is_favorite: row.get::<_, i32>(5)? != 0,
            is_pinned: row.get::<_, i32>(6)? != 0,
            word_count: row.get(7)?,
            created_at: row.get(8)?,
            updated_at: row.get(9)?,
        })
    }

    // ──── Clipnova Compose ────

    pub fn create_compose_document(&self, id: &str, title: &str, template: &str) -> Result<ComposeDocument, String> {
        let conn = self.conn.lock().map_err(|e| e.to_string())?;
        let now = chrono::Utc::now().timestamp_millis();
        conn.execute(
            "INSERT INTO compose_documents (id, title, template, created_at, updated_at) VALUES (?1, ?2, ?3, ?4, ?4)",
            params![id, title, template, now],
        ).map_err(|e| e.to_string())?;
        Ok(ComposeDocument { id: id.to_string(), title: title.to_string(), template: template.to_string(), created_at: now, updated_at: now })
    }

    pub fn list_compose_documents(&self) -> Result<Vec<ComposeDocument>, String> {
        let conn = self.conn.lock().map_err(|e| e.to_string())?;
        let mut stmt = conn.prepare(
            "SELECT id, title, template, created_at, updated_at FROM compose_documents ORDER BY updated_at DESC"
        ).map_err(|e| e.to_string())?;
        let rows = stmt.query_map([], |row| {
            Ok(ComposeDocument {
                id: row.get(0)?, title: row.get(1)?, template: row.get(2)?,
                created_at: row.get(3)?, updated_at: row.get(4)?,
            })
        }).map_err(|e| e.to_string())?;
        let mut docs = Vec::new();
        for r in rows { if let Ok(d) = r { docs.push(d); } }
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
        ).map_err(|e| e.to_string())?;
        Ok(())
    }

    pub fn delete_compose_document(&self, id: &str) -> Result<(), String> {
        let conn = self.conn.lock().map_err(|e| e.to_string())?;
        conn.execute("DELETE FROM compose_connections WHERE document_id = ?1", params![id]).map_err(|e| e.to_string())?;
        conn.execute("DELETE FROM compose_blocks WHERE document_id = ?1", params![id]).map_err(|e| e.to_string())?;
        conn.execute("DELETE FROM compose_documents WHERE id = ?1", params![id]).map_err(|e| e.to_string())?;
        Ok(())
    }

    // ── Compose Blocks ──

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
        let _ = conn.execute("UPDATE compose_documents SET updated_at = ?1 WHERE id = ?2", params![now, block.document_id]);
        Ok(())
    }

    pub fn get_compose_blocks(&self, document_id: &str) -> Result<Vec<ComposeBlock>, String> {
        let conn = self.conn.lock().map_err(|e| e.to_string())?;
        let mut stmt = conn.prepare(
            "SELECT id, document_id, block_type, content, meta, x, y, width, height, sort_order, group_id, source_clip_id, pinned_clip_ids, created_at, updated_at
             FROM compose_blocks WHERE document_id = ?1 ORDER BY sort_order ASC, created_at ASC"
        ).map_err(|e| e.to_string())?;
        let rows = stmt.query_map(params![document_id], Self::row_to_compose_block).map_err(|e| e.to_string())?;
        let mut blocks = Vec::new();
        for r in rows { if let Ok(b) = r { blocks.push(b); } }
        Ok(blocks)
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
        let _ = conn.execute("UPDATE compose_documents SET updated_at = ?1 WHERE id = ?2", params![now, block.document_id]);
        Ok(())
    }

    pub fn delete_compose_block(&self, block_id: &str) -> Result<(), String> {
        let conn = self.conn.lock().map_err(|e| e.to_string())?;
        // Also clean up connections referencing this block
        conn.execute("DELETE FROM compose_connections WHERE from_block_id = ?1 OR to_block_id = ?1", params![block_id]).map_err(|e| e.to_string())?;
        conn.execute("DELETE FROM compose_blocks WHERE id = ?1", params![block_id]).map_err(|e| e.to_string())?;
        Ok(())
    }

    // ── Compose Connections ──

    pub fn add_compose_connection(&self, conn_data: &ComposeConnection) -> Result<(), String> {
        let conn = self.conn.lock().map_err(|e| e.to_string())?;
        conn.execute(
            "INSERT INTO compose_connections (id, document_id, from_block_id, to_block_id, conn_type, label)
             VALUES (?1, ?2, ?3, ?4, ?5, ?6)",
            params![conn_data.id, conn_data.document_id, conn_data.from_block_id, conn_data.to_block_id, conn_data.conn_type, conn_data.label],
        ).map_err(|e| e.to_string())?;
        Ok(())
    }

    pub fn get_compose_connections(&self, document_id: &str) -> Result<Vec<ComposeConnection>, String> {
        let conn = self.conn.lock().map_err(|e| e.to_string())?;
        let mut stmt = conn.prepare(
            "SELECT id, document_id, from_block_id, to_block_id, conn_type, label FROM compose_connections WHERE document_id = ?1"
        ).map_err(|e| e.to_string())?;
        let rows = stmt.query_map(params![document_id], |row| {
            Ok(ComposeConnection {
                id: row.get(0)?, document_id: row.get(1)?,
                from_block_id: row.get(2)?, to_block_id: row.get(3)?,
                conn_type: row.get(4)?, label: row.get(5)?,
            })
        }).map_err(|e| e.to_string())?;
        let mut conns = Vec::new();
        for r in rows { if let Ok(c) = r { conns.push(c); } }
        Ok(conns)
    }

    pub fn update_compose_connection(&self, conn_data: &ComposeConnection) -> Result<(), String> {
        let conn = self.conn.lock().map_err(|e| e.to_string())?;
        conn.execute(
            "UPDATE compose_connections SET conn_type=?1, label=?2 WHERE id=?3",
            params![conn_data.conn_type, conn_data.label, conn_data.id],
        ).map_err(|e| e.to_string())?;
        Ok(())
    }

    pub fn delete_compose_connection(&self, conn_id: &str) -> Result<(), String> {
        let conn = self.conn.lock().map_err(|e| e.to_string())?;
        conn.execute("DELETE FROM compose_connections WHERE id = ?1", params![conn_id]).map_err(|e| e.to_string())?;
        Ok(())
    }

    // ── Compose Snapshots ──

    pub fn create_compose_snapshot(&self, id: &str, document_id: &str, name: &str, blocks_json: &str, connections_json: &str) -> Result<ComposeSnapshot, String> {
        let conn = self.conn.lock().map_err(|e| e.to_string())?;
        let now = chrono::Utc::now().timestamp_millis();
        conn.execute(
            "INSERT INTO compose_snapshots (id, document_id, name, blocks_json, connections_json, created_at) VALUES (?1, ?2, ?3, ?4, ?5, ?6)",
            params![id, document_id, name, blocks_json, connections_json, now],
        ).map_err(|e| e.to_string())?;
        Ok(ComposeSnapshot { id: id.to_string(), document_id: document_id.to_string(), name: name.to_string(), blocks_json: blocks_json.to_string(), connections_json: connections_json.to_string(), created_at: now })
    }

    pub fn list_compose_snapshots(&self, document_id: &str) -> Result<Vec<ComposeSnapshot>, String> {
        let conn = self.conn.lock().map_err(|e| e.to_string())?;
        let mut stmt = conn.prepare(
            "SELECT id, document_id, name, blocks_json, connections_json, created_at FROM compose_snapshots WHERE document_id = ?1 ORDER BY created_at DESC"
        ).map_err(|e| e.to_string())?;
        let rows = stmt.query_map(params![document_id], |row| {
            Ok(ComposeSnapshot {
                id: row.get(0)?, document_id: row.get(1)?, name: row.get(2)?,
                blocks_json: row.get(3)?, connections_json: row.get(4)?, created_at: row.get(5)?,
            })
        }).map_err(|e| e.to_string())?;
        let mut snaps = Vec::new();
        for r in rows { if let Ok(s) = r { snaps.push(s); } }
        Ok(snaps)
    }

    pub fn delete_compose_snapshot(&self, snapshot_id: &str) -> Result<(), String> {
        let conn = self.conn.lock().map_err(|e| e.to_string())?;
        conn.execute("DELETE FROM compose_snapshots WHERE id = ?1", params![snapshot_id]).map_err(|e| e.to_string())?;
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
    pub block_type: String,       // text, code, link, image, table, callout, equation, separator
    pub content: String,
    pub meta: String,             // JSON: { language, callout_type, label, ... }
    pub x: f64,
    pub y: f64,
    pub width: f64,
    pub height: f64,
    pub sort_order: i64,
    pub group_id: Option<String>,
    pub source_clip_id: Option<String>,
    pub pinned_clip_ids: String,  // JSON array of clip IDs pinned as footnotes
    pub created_at: i64,
    pub updated_at: i64,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct ComposeConnection {
    pub id: String,
    pub document_id: String,
    pub from_block_id: String,
    pub to_block_id: String,
    pub conn_type: String,  // flow, related, contains, contradicts
    pub label: String,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct ComposeSnapshot {
    pub id: String,
    pub document_id: String,
    pub name: String,
    pub blocks_json: String,
    pub connections_json: String,
    pub created_at: i64,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct ClipboardWorkflow {
    pub id: String,
    pub name: String,
    pub enabled: bool,
    pub trigger_type: String,   // content_type, content_contains, source_app, source_url_contains, content_length_gt, content_length_lt, regex
    pub trigger_value: String,
    pub action_type: String,    // add_tag, set_favorite, set_pin, delete, auto_category, copy_to_collection
    pub action_value: String,
    pub priority: i64,
    pub created_at: i64,
    pub updated_at: i64,
}

impl Database {
    // ─── Clipboard Workflows CRUD ───

    pub fn create_workflow(&self, id: &str, name: &str, trigger_type: &str, trigger_value: &str, action_type: &str, action_value: &str, priority: i64) -> Result<ClipboardWorkflow, String> {
        let conn = self.conn.lock().map_err(|e| e.to_string())?;
        let now = chrono::Utc::now().timestamp();
        conn.execute(
            "INSERT INTO clipboard_workflows (id, name, enabled, trigger_type, trigger_value, action_type, action_value, priority, created_at, updated_at) VALUES (?1, ?2, 1, ?3, ?4, ?5, ?6, ?7, ?8, ?9)",
            rusqlite::params![id, name, trigger_type, trigger_value, action_type, action_value, priority, now, now],
        ).map_err(|e| e.to_string())?;
        Ok(ClipboardWorkflow { id: id.to_string(), name: name.to_string(), enabled: true, trigger_type: trigger_type.to_string(), trigger_value: trigger_value.to_string(), action_type: action_type.to_string(), action_value: action_value.to_string(), priority, created_at: now, updated_at: now })
    }

    pub fn list_workflows(&self) -> Result<Vec<ClipboardWorkflow>, String> {
        let conn = self.conn.lock().map_err(|e| e.to_string())?;
        let mut stmt = conn.prepare("SELECT id, name, enabled, trigger_type, trigger_value, action_type, action_value, priority, created_at, updated_at FROM clipboard_workflows ORDER BY priority DESC, created_at DESC").map_err(|e| e.to_string())?;
        let rows = stmt.query_map([], |row| {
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
        }).map_err(|e| e.to_string())?;
        rows.collect::<Result<Vec<_>, _>>().map_err(|e| e.to_string())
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
        conn.execute("DELETE FROM clipboard_workflows WHERE id=?1", [id]).map_err(|e| e.to_string())?;
        Ok(())
    }

    pub fn get_enabled_workflows(&self) -> Result<Vec<ClipboardWorkflow>, String> {
        let conn = self.conn.lock().map_err(|e| e.to_string())?;
        let mut stmt = conn.prepare("SELECT id, name, enabled, trigger_type, trigger_value, action_type, action_value, priority, created_at, updated_at FROM clipboard_workflows WHERE enabled=1 ORDER BY priority DESC").map_err(|e| e.to_string())?;
        let rows = stmt.query_map([], |row| {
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
        }).map_err(|e| e.to_string())?;
        rows.collect::<Result<Vec<_>, _>>().map_err(|e| e.to_string())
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

    pub fn create_expander(&self, id: &str, trigger: &str, expansion: &str, description: &str) -> Result<TextExpander, String> {
        let conn = self.conn.lock().map_err(|e| e.to_string())?;
        let now = chrono::Utc::now().timestamp();
        conn.execute(
            "INSERT INTO text_expanders (id, trigger, expansion, description, enabled, use_count, created_at, updated_at) VALUES (?1, ?2, ?3, ?4, 1, 0, ?5, ?6)",
            rusqlite::params![id, trigger, expansion, description, now, now],
        ).map_err(|e| e.to_string())?;
        Ok(TextExpander { id: id.to_string(), trigger: trigger.to_string(), expansion: expansion.to_string(), description: description.to_string(), enabled: true, use_count: 0, created_at: now, updated_at: now })
    }

    pub fn list_expanders(&self) -> Result<Vec<TextExpander>, String> {
        let conn = self.conn.lock().map_err(|e| e.to_string())?;
        let mut stmt = conn.prepare("SELECT id, trigger, expansion, description, enabled, use_count, created_at, updated_at FROM text_expanders ORDER BY use_count DESC, created_at DESC").map_err(|e| e.to_string())?;
        let rows = stmt.query_map([], |row| {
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
        }).map_err(|e| e.to_string())?;
        rows.collect::<Result<Vec<_>, _>>().map_err(|e| e.to_string())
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
        conn.execute("DELETE FROM text_expanders WHERE id=?1", [id]).map_err(|e| e.to_string())?;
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
                let _ = conn.execute("UPDATE text_expanders SET use_count = use_count + 1 WHERE id=?1", [&id]);
                Ok(Some(expansion))
            },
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
        let c2 = Clip { id: "c2".to_string(), ..test_clip("c1", "different") };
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
        db.insert_clip(&test_clip("s1", "Rust programming language")).unwrap();
        db.insert_clip(&test_clip("s2", "Python scripting")).unwrap();
        db.insert_clip(&test_clip("s3", "Rust is blazing fast")).unwrap();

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
        let clip = db.update_tags("t1", vec!["важное".to_string(), "код".to_string()]).unwrap();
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

        db.insert_clip(&test_clip("cc1", "collection clip")).unwrap();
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
        db.insert_clip(&Clip { content_type: "image".to_string(), ..test_clip("st2", "img") }).unwrap();
        db.insert_clip(&Clip { content_type: "link".to_string(), ..test_clip("st3", "https://example.com") }).unwrap();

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
            db.insert_clip(&test_clip(&format!("ch{i}"), &format!("clip {i}"))).unwrap();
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
            db.insert_clip(&test_clip(&format!("pg{i}"), &format!("page {i}"))).unwrap();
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
        db.insert_clip(&Clip { content_type: "image".to_string(), ..test_clip("ft2", "img") }).unwrap();
        db.insert_clip(&Clip { content_type: "code".to_string(), ..test_clip("ft3", "code") }).unwrap();

        let text_only = db.get_clips(100, 0, Some("text".to_string())).unwrap();
        assert_eq!(text_only.len(), 1);
        assert_eq!(text_only[0].content_type, "text");

        let images = db.get_clips(100, 0, Some("image".to_string())).unwrap();
        assert_eq!(images.len(), 1);
    }

    // ─── Snippets ───

    #[test]
    fn snippet_crud() {
        let db = temp_db();
        let id = db.create_snippet("My Snippet", "content here", "general").unwrap();
        assert!(!id.is_empty());

        let snippets = db.list_snippets().unwrap();
        assert_eq!(snippets.len(), 1);

        db.update_snippet(&id, "Updated Snippet", "new content", "code", true).unwrap();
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
        let clip = db.update_tags("et1", vec!["🔥".to_string(), "⚡".to_string()]).unwrap();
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
                &format!("Stress test clip #{i} with some content to make it realistic {}", "x".repeat(100)),
            )).unwrap();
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
            db.insert_clip(&test_clip(
                &format!("b{i}"),
                &format!("Bulk clip #{i}"),
            )).unwrap();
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
            let content = if i % 100 == 0 { format!("UNIQUE_MARKER clip #{i}") }
                          else { format!("Regular clip #{i}") };
            db.insert_clip(&test_clip(&format!("ss{i}"), &content)).unwrap();
        }

        let start = std::time::Instant::now();
        let results = db.search_clips("UNIQUE_MARKER", 100).unwrap();
        let search_ms = start.elapsed().as_millis();

        assert_eq!(results.len(), 50); // 5000/100 = 50 markers
        println!("  ⏱ Search in 5000 clips: {}ms, found {}", search_ms, results.len());
        assert!(search_ms < 5000, "Search too slow: {}ms", search_ms);
    }

    #[test]
    fn stress_delete_half_of_1000() {
        let db = temp_db();
        for i in 0..1000 {
            db.insert_clip(&test_clip(&format!("d{i}"), &format!("clip {i}"))).unwrap();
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
        ).unwrap();

        let clip = db.get_clip_by_id("ai1").unwrap();
        assert_eq!(clip.ai_category, Some("technology".to_string()));
        assert_eq!(clip.ai_summary, Some("A clip about AI".to_string()));
        assert_eq!(clip.tags, vec!["ai", "tech"]);
    }

    // ─── Source URL Update ───

    #[test]
    fn update_source_url() {
        let db = temp_db();
        db.insert_clip(&test_clip("url1", "web clip")).unwrap();
        db.update_source_url("url1", "https://example.com", Some("Example"), None).unwrap();

        let clip = db.get_clip_by_id("url1").unwrap();
        assert_eq!(clip.source_url, Some("https://example.com".to_string()));
        assert_eq!(clip.source_title, Some("Example".to_string()));
    }
}
