use crate::crypto::{dpapi_encrypt, dpapi_decrypt};
use crate::database::Database;
use rusqlite::params;
use serde::{Deserialize, Serialize};
use tauri::State;
use std::sync::Mutex;
use std::time::Instant;

// ────────────────────────────────────────────────────────
// Vault Session (Master Password lock)
// ────────────────────────────────────────────────────────

pub struct VaultSession {
    unlocked: bool,
    unlock_time: Option<Instant>,
    pub auto_lock_minutes: u32, // 0 = no auto-lock
}

impl VaultSession {
    pub fn new() -> Self {
        Self {
            unlocked: false,
            unlock_time: None,
            auto_lock_minutes: 15, // default: lock after 15 min
        }
    }

    fn is_unlocked(&self) -> bool {
        if !self.unlocked {
            return false;
        }
        // Check auto-lock timer
        if self.auto_lock_minutes > 0 {
            if let Some(t) = self.unlock_time {
                if t.elapsed().as_secs() > (self.auto_lock_minutes as u64 * 60) {
                    return false;
                }
            }
        }
        true
    }
}

pub type VaultSessionState = Mutex<VaultSession>;

fn require_unlocked(session: &VaultSessionState, db: &Database) -> Result<(), String> {
    // If no master password is set, always unlocked (backward compat)
    let has_mp = has_master_password_internal(db)?;
    if !has_mp {
        return Ok(());
    }
    let s = session.lock().map_err(|e| e.to_string())?;
    if s.is_unlocked() {
        Ok(())
    } else {
        Err("Vault is locked. Please unlock with your Master Password.".to_string())
    }
}

fn has_master_password_internal(db: &Database) -> Result<bool, String> {
    let conn = db.conn.lock().map_err(|e| e.to_string())?;
    let exists: bool = conn
        .query_row(
            "SELECT COUNT(*) > 0 FROM vault_config WHERE key = 'master_password_hash'",
            [],
            |row| row.get(0),
        )
        .unwrap_or(false);
    Ok(exists)
}
// ────────────────────────────────────────────────────────
// Types
// ────────────────────────────────────────────────────────

/// Vault entry returned to frontend (password is NEVER included in list queries)
#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct VaultEntry {
    pub id: String,
    pub title: String,
    pub username: String,
    pub url: String,
    pub notes: String,
    pub category: String,
    pub is_favorite: bool,
    pub created_at: i64,
    pub updated_at: i64,
}

/// Full vault entry with decrypted password (only returned by vault_get)
#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct VaultEntryFull {
    #[serde(flatten)]
    pub entry: VaultEntry,
    pub password: String,
}

// ────────────────────────────────────────────────────────
// Internal helpers
// ────────────────────────────────────────────────────────

fn encrypt_password(plain: &str) -> Result<Vec<u8>, String> {
    if plain.is_empty() {
        return Ok(Vec::new());
    }
    dpapi_encrypt(plain.as_bytes())
}

fn decrypt_password(encrypted: &[u8]) -> Result<String, String> {
    if encrypted.is_empty() {
        return Ok(String::new());
    }
    let bytes = dpapi_decrypt(encrypted)?;
    String::from_utf8(bytes).map_err(|e| e.to_string())
}

fn row_to_entry(row: &rusqlite::Row<'_>) -> rusqlite::Result<VaultEntry> {
    Ok(VaultEntry {
        id: row.get(0)?,
        title: row.get(1)?,
        username: row.get(2)?,
        url: row.get(3)?,
        notes: row.get(4)?,
        category: row.get(5)?,
        is_favorite: row.get::<_, i32>(6)? != 0,
        created_at: row.get(7)?,
        updated_at: row.get(8)?,
    })
}

const ENTRY_COLUMNS: &str =
    "id, title, username, url, notes, category, is_favorite, created_at, updated_at";

// ────────────────────────────────────────────────────────
// Master Password Commands
// ────────────────────────────────────────────────────────

/// Check if a master password has been configured
#[tauri::command]
pub fn vault_has_master_password(db: State<'_, Database>) -> Result<bool, String> {
    has_master_password_internal(&db)
}

/// Set up master password for the first time (or change it)
#[tauri::command]
pub fn vault_set_master_password(
    db: State<'_, Database>,
    session: State<'_, VaultSessionState>,
    password: String,
) -> Result<(), String> {
    use argon2::{Argon2, PasswordHasher, password_hash::SaltString};

    if password.len() < 4 {
        return Err("Master password must be at least 4 characters.".to_string());
    }

    let salt = SaltString::generate(&mut rand::thread_rng());
    let argon2 = Argon2::default();
    let hash = argon2
        .hash_password(password.as_bytes(), &salt)
        .map_err(|e| format!("Failed to hash password: {}", e))?
        .to_string();

    let conn = db.conn.lock().map_err(|e| e.to_string())?;
    conn.execute(
        "INSERT OR REPLACE INTO vault_config (key, value) VALUES ('master_password_hash', ?1)",
        params![hash],
    )
    .map_err(|e| e.to_string())?;

    // Auto-unlock after setting
    let mut s = session.lock().map_err(|e| e.to_string())?;
    s.unlocked = true;
    s.unlock_time = Some(Instant::now());

    Ok(())
}

/// Unlock vault with master password
#[tauri::command]
pub fn vault_unlock(
    db: State<'_, Database>,
    session: State<'_, VaultSessionState>,
    password: String,
) -> Result<bool, String> {
    use argon2::{Argon2, PasswordVerifier, PasswordHash};

    let conn = db.conn.lock().map_err(|e| e.to_string())?;
    let stored_hash: String = conn
        .query_row(
            "SELECT value FROM vault_config WHERE key = 'master_password_hash'",
            [],
            |row| row.get(0),
        )
        .map_err(|_| "No master password configured.".to_string())?;

    let parsed = PasswordHash::new(&stored_hash)
        .map_err(|e| format!("Corrupted password hash: {}", e))?;

    let argon2 = Argon2::default();
    if argon2.verify_password(password.as_bytes(), &parsed).is_ok() {
        drop(conn);
        let mut s = session.lock().map_err(|e| e.to_string())?;
        s.unlocked = true;
        s.unlock_time = Some(Instant::now());
        Ok(true)
    } else {
        Ok(false)
    }
}

/// Lock the vault manually
#[tauri::command]
pub fn vault_lock(session: State<'_, VaultSessionState>) -> Result<(), String> {
    let mut s = session.lock().map_err(|e| e.to_string())?;
    s.unlocked = false;
    s.unlock_time = None;
    Ok(())
}

/// Check if vault is currently unlocked
#[tauri::command]
pub fn vault_is_unlocked(
    db: State<'_, Database>,
    session: State<'_, VaultSessionState>,
) -> Result<bool, String> {
    // If no master password set, always "unlocked"
    if !has_master_password_internal(&db)? {
        return Ok(true);
    }
    let s = session.lock().map_err(|e| e.to_string())?;
    Ok(s.is_unlocked())
}

/// Secure copy: decrypt password → clipboard → auto-clear after 10s
#[tauri::command]
pub fn vault_copy_password(
    db: State<'_, Database>,
    session: State<'_, VaultSessionState>,
    id: String,
) -> Result<serde_json::Value, String> {
    require_unlocked(&session, &db)?;

    let conn = db.conn.lock().map_err(|e| e.to_string())?;
    let encrypted: Vec<u8> = conn
        .query_row(
            "SELECT encrypted_password FROM vault_entries WHERE id = ?1",
            params![id],
            |row| row.get(0),
        )
        .map_err(|e| e.to_string())?;
    let password = decrypt_password(&encrypted)?;
    drop(conn);

    // Copy to clipboard
    {
        let mut clipboard = arboard::Clipboard::new().map_err(|e| e.to_string())?;
        clipboard.set_text(&password).map_err(|e| e.to_string())?;
    }

    // Schedule clipboard clear after 10 seconds
    let clear_seconds = 10u64;
    std::thread::spawn(move || {
        std::thread::sleep(std::time::Duration::from_secs(clear_seconds));
        if let Ok(mut clipboard) = arboard::Clipboard::new() {
            let _ = clipboard.set_text("");
        }
    });

    Ok(serde_json::json!({
        "copied": true,
        "clear_seconds": clear_seconds,
    }))
}

// ────────────────────────────────────────────────────────
// Tauri Commands
// ────────────────────────────────────────────────────────

/// List all vault entries (passwords are NOT returned)
#[tauri::command]
pub fn vault_list(db: State<'_, Database>) -> Result<Vec<VaultEntry>, String> {
    let conn = db.conn.lock().map_err(|e| e.to_string())?;
    let sql = format!(
        "SELECT {} FROM vault_entries ORDER BY is_favorite DESC, title ASC",
        ENTRY_COLUMNS
    );
    let mut stmt = conn.prepare(&sql).map_err(|e| e.to_string())?;
    let rows = stmt
        .query_map([], row_to_entry)
        .map_err(|e| e.to_string())?;
    let entries: Vec<VaultEntry> = rows.filter_map(|r| r.ok()).collect();
    Ok(entries)
}

/// Get a single vault entry WITH decrypted password
#[tauri::command]
pub fn vault_get(db: State<'_, Database>, session: State<'_, VaultSessionState>, id: String) -> Result<VaultEntryFull, String> {
    require_unlocked(&session, &db)?;
    let conn = db.conn.lock().map_err(|e| e.to_string())?;
    let sql = format!(
        "SELECT {}, encrypted_password FROM vault_entries WHERE id = ?1",
        ENTRY_COLUMNS
    );
    let result = conn.query_row(&sql, params![id], |row| {
        let entry = row_to_entry(row)?;
        let encrypted: Vec<u8> = row.get(9)?;
        Ok((entry, encrypted))
    }).map_err(|e| e.to_string())?;

    let password = decrypt_password(&result.1)?;
    Ok(VaultEntryFull {
        entry: result.0,
        password,
    })
}

/// Search vault entries by title, username, or URL
#[tauri::command]
pub fn vault_search(db: State<'_, Database>, query: String) -> Result<Vec<VaultEntry>, String> {
    let conn = db.conn.lock().map_err(|e| e.to_string())?;
    let search = format!("%{}%", query);
    let sql = format!(
        "SELECT {} FROM vault_entries
         WHERE title LIKE ?1 OR username LIKE ?1 OR url LIKE ?1
         ORDER BY is_favorite DESC, title ASC",
        ENTRY_COLUMNS
    );
    let mut stmt = conn.prepare(&sql).map_err(|e| e.to_string())?;
    let rows = stmt
        .query_map(params![search], row_to_entry)
        .map_err(|e| e.to_string())?;
    let entries: Vec<VaultEntry> = rows.filter_map(|r| r.ok()).collect();
    Ok(entries)
}

/// Create a new vault entry
#[tauri::command]
pub fn vault_create(
    db: State<'_, Database>,
    session: State<'_, VaultSessionState>,
    title: String,
    username: String,
    password: String,
    url: String,
    notes: String,
    category: String,
) -> Result<VaultEntry, String> {
    require_unlocked(&session, &db)?;
    let id = uuid::Uuid::new_v4().to_string();
    let now = chrono::Utc::now().timestamp_millis();
    let encrypted = encrypt_password(&password)?;

    let conn = db.conn.lock().map_err(|e| e.to_string())?;
    conn.execute(
        "INSERT INTO vault_entries (id, title, username, encrypted_password, url, notes, category, is_favorite, created_at, updated_at)
         VALUES (?1, ?2, ?3, ?4, ?5, ?6, ?7, 0, ?8, ?8)",
        params![id, title, username, encrypted, url, notes, category, now],
    )
    .map_err(|e| e.to_string())?;

    Ok(VaultEntry {
        id,
        title,
        username,
        url,
        notes,
        category,
        is_favorite: false,
        created_at: now,
        updated_at: now,
    })
}

/// Update an existing vault entry
#[tauri::command]
pub fn vault_update(
    db: State<'_, Database>,
    session: State<'_, VaultSessionState>,
    id: String,
    title: String,
    username: String,
    password: String,
    url: String,
    notes: String,
    category: String,
) -> Result<VaultEntry, String> {
    require_unlocked(&session, &db)?;
    let now = chrono::Utc::now().timestamp_millis();
    let encrypted = encrypt_password(&password)?;

    let conn = db.conn.lock().map_err(|e| e.to_string())?;
    conn.execute(
        "UPDATE vault_entries SET title=?2, username=?3, encrypted_password=?4, url=?5, notes=?6, category=?7, updated_at=?8 WHERE id=?1",
        params![id, title, username, encrypted, url, notes, category, now],
    )
    .map_err(|e| e.to_string())?;

    let sql = format!("SELECT {} FROM vault_entries WHERE id = ?1", ENTRY_COLUMNS);
    conn.query_row(&sql, params![id], row_to_entry)
        .map_err(|e| e.to_string())
}

/// Delete a vault entry
#[tauri::command]
pub fn vault_delete(db: State<'_, Database>, session: State<'_, VaultSessionState>, id: String) -> Result<(), String> {
    require_unlocked(&session, &db)?;
    let conn = db.conn.lock().map_err(|e| e.to_string())?;
    conn.execute("DELETE FROM vault_entries WHERE id = ?1", params![id])
        .map_err(|e| e.to_string())?;
    Ok(())
}

/// Toggle favorite
#[tauri::command]
pub fn vault_toggle_favorite(db: State<'_, Database>, id: String) -> Result<VaultEntry, String> {
    let conn = db.conn.lock().map_err(|e| e.to_string())?;
    let now = chrono::Utc::now().timestamp_millis();
    conn.execute(
        "UPDATE vault_entries SET is_favorite = 1 - is_favorite, updated_at = ?2 WHERE id = ?1",
        params![id, now],
    )
    .map_err(|e| e.to_string())?;

    let sql = format!("SELECT {} FROM vault_entries WHERE id = ?1", ENTRY_COLUMNS);
    conn.query_row(&sql, params![id], row_to_entry)
        .map_err(|e| e.to_string())
}

/// Copy decrypted password to clipboard (returns password for frontend to put in clipboard)
#[tauri::command]
pub fn vault_get_password(db: State<'_, Database>, session: State<'_, VaultSessionState>, id: String) -> Result<String, String> {
    require_unlocked(&session, &db)?;
    let conn = db.conn.lock().map_err(|e| e.to_string())?;
    let encrypted: Vec<u8> = conn
        .query_row(
            "SELECT encrypted_password FROM vault_entries WHERE id = ?1",
            params![id],
            |row| row.get(0),
        )
        .map_err(|e| e.to_string())?;
    decrypt_password(&encrypted)
}

/// Import from Chrome Password CSV
/// Expected format: name,url,username,password (first row = header)
#[tauri::command]
pub fn vault_import_csv(db: State<'_, Database>, session: State<'_, VaultSessionState>, csv_content: String) -> Result<i32, String> {
    require_unlocked(&session, &db)?;
    let mut count = 0;
    let conn = db.conn.lock().map_err(|e| e.to_string())?;

    for (i, line) in csv_content.lines().enumerate() {
        if i == 0 {
            continue; // skip header
        }
        let fields = parse_csv_line(line);
        if fields.len() < 4 {
            continue;
        }

        let title = fields[0].clone();
        let url = fields[1].clone();
        let username = fields[2].clone();
        let password = fields[3].clone();

        if username.is_empty() && password.is_empty() {
            continue;
        }

        let id = uuid::Uuid::new_v4().to_string();
        let now = chrono::Utc::now().timestamp_millis();
        let encrypted = encrypt_password(&password)?;

        conn.execute(
            "INSERT INTO vault_entries (id, title, username, encrypted_password, url, notes, category, is_favorite, created_at, updated_at)
             VALUES (?1, ?2, ?3, ?4, ?5, '', 'login', 0, ?6, ?6)",
            params![id, title, username, encrypted, url, now],
        )
        .map_err(|e| e.to_string())?;
        count += 1;
    }

    Ok(count)
}

/// Import from Bitwarden JSON export
#[tauri::command]
pub fn vault_import_bitwarden(db: State<'_, Database>, session: State<'_, VaultSessionState>, json_content: String) -> Result<i32, String> {
    require_unlocked(&session, &db)?;
    #[derive(Deserialize)]
    struct BwItem {
        name: Option<String>,
        login: Option<BwLogin>,
        notes: Option<String>,
        #[serde(rename = "type")]
        item_type: Option<i32>,
    }
    #[derive(Deserialize)]
    struct BwLogin {
        username: Option<String>,
        password: Option<String>,
        uris: Option<Vec<BwUri>>,
    }
    #[derive(Deserialize)]
    struct BwUri {
        uri: Option<String>,
    }
    #[derive(Deserialize)]
    struct BwExport {
        items: Option<Vec<BwItem>>,
    }

    let export: BwExport = serde_json::from_str(&json_content)
        .map_err(|e| format!("Invalid Bitwarden JSON: {}", e))?;

    let items = export.items.unwrap_or_default();
    let mut count = 0;
    let conn = db.conn.lock().map_err(|e| e.to_string())?;

    for item in &items {
        // type 1 = login
        if item.item_type.unwrap_or(1) != 1 {
            continue;
        }
        let login = match &item.login {
            Some(l) => l,
            None => continue,
        };

        let title = item.name.clone().unwrap_or_default();
        let username = login.username.clone().unwrap_or_default();
        let password = login.password.clone().unwrap_or_default();
        let url = login
            .uris
            .as_ref()
            .and_then(|u| u.first())
            .and_then(|u| u.uri.clone())
            .unwrap_or_default();
        let notes = item.notes.clone().unwrap_or_default();

        if username.is_empty() && password.is_empty() {
            continue;
        }

        let id = uuid::Uuid::new_v4().to_string();
        let now = chrono::Utc::now().timestamp_millis();
        let encrypted = encrypt_password(&password)?;

        conn.execute(
            "INSERT INTO vault_entries (id, title, username, encrypted_password, url, notes, category, is_favorite, created_at, updated_at)
             VALUES (?1, ?2, ?3, ?4, ?5, ?6, 'login', 0, ?7, ?7)",
            params![id, title, username, encrypted, url, notes, now],
        )
        .map_err(|e| e.to_string())?;
        count += 1;
    }

    Ok(count)
}

/// Generate a random password (16 chars, letters+digits+symbols)
#[tauri::command]
pub fn vault_generate_password() -> String {
    use rand::Rng;
    const CHARSET: &[u8] = b"ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789!@#$%^&*-_=+";
    let mut rng = rand::thread_rng();
    (0..20)
        .map(|_| {
            let idx = rng.gen_range(0..CHARSET.len());
            CHARSET[idx] as char
        })
        .collect()
}

// ────────────────────────────────────────────────────────
// CSV parser (handles quoted fields)
// ────────────────────────────────────────────────────────

fn parse_csv_line(line: &str) -> Vec<String> {
    let mut fields = Vec::new();
    let mut current = String::new();
    let mut in_quotes = false;
    let mut chars = line.chars().peekable();

    while let Some(c) = chars.next() {
        match c {
            '"' if !in_quotes => {
                in_quotes = true;
            }
            '"' if in_quotes => {
                if chars.peek() == Some(&'"') {
                    current.push('"');
                    chars.next();
                } else {
                    in_quotes = false;
                }
            }
            ',' if !in_quotes => {
                fields.push(current.clone());
                current.clear();
            }
            _ => current.push(c),
        }
    }
    fields.push(current);
    fields
}

// ────────────────────────────────────────────────────────
// Vault v2: Smart Features
// ────────────────────────────────────────────────────────

/// Get the active window title and suggest matching vault entries
/// Matches against title, url, and notes fields
#[tauri::command]
pub fn vault_suggest(db: State<'_, Database>) -> Result<serde_json::Value, String> {
    let window_title = crate::clipboard::get_foreground_window_title()
        .unwrap_or_default();

    if window_title.is_empty() {
        return Ok(serde_json::json!({
            "window_title": "",
            "entries": [],
        }));
    }

    // Extract keywords from window title (split by separators, filter short words)
    let title_lower = window_title.to_lowercase();
    let keywords: Vec<&str> = title_lower
        .split(|c: char| !c.is_alphanumeric())
        .filter(|w| w.len() >= 3)
        .collect();

    if keywords.is_empty() {
        return Ok(serde_json::json!({
            "window_title": window_title,
            "entries": [],
        }));
    }

    let conn = db.conn.lock().map_err(|e| e.to_string())?;
    let sql = format!("SELECT {} FROM vault_entries ORDER BY is_favorite DESC, updated_at DESC", ENTRY_COLUMNS);
    let mut stmt = conn.prepare(&sql).map_err(|e| e.to_string())?;
    let all_rows = stmt
        .query_map([], row_to_entry)
        .map_err(|e| e.to_string())?;
    let all_entries: Vec<VaultEntry> = all_rows.filter_map(|r| r.ok()).collect();

    // Score each entry based on keyword matches
    let mut scored: Vec<(VaultEntry, i32)> = all_entries
        .into_iter()
        .map(|e| {
            let search_text = format!(
                "{} {} {} {}",
                e.title.to_lowercase(),
                e.url.to_lowercase(),
                e.notes.to_lowercase(),
                e.username.to_lowercase(),
            );
            let score: i32 = keywords
                .iter()
                .map(|kw| if search_text.contains(kw) { 1 } else { 0 })
                .sum();
            (e, score)
        })
        .filter(|(_, score)| *score > 0)
        .collect();

    scored.sort_by(|a, b| b.1.cmp(&a.1));
    let top: Vec<&VaultEntry> = scored.iter().take(5).map(|(e, _)| e).collect();

    Ok(serde_json::json!({
        "window_title": window_title,
        "entries": top,
    }))
}

/// Auto-type: set username → Ctrl+V → Tab → set password → Ctrl+V
/// Simulates filling credentials into the active application
///
/// Guards:
/// - IS_AUTO_TYPING flag prevents clipboard monitor from self-capturing
/// - Foreground HWND is pinned; abort if window focus changes between steps
#[tauri::command]
pub fn vault_auto_type(db: State<'_, Database>, session: State<'_, VaultSessionState>, id: String) -> Result<String, String> {
    require_unlocked(&session, &db)?;

    // RAII guard: sets IS_AUTO_TYPING=true, resets to false on drop (even on error/panic)
    struct AutoTypingGuard;
    impl AutoTypingGuard {
        fn new() -> Self {
            crate::clipboard::set_auto_typing(true);
            Self
        }
    }
    impl Drop for AutoTypingGuard {
        fn drop(&mut self) {
            crate::clipboard::set_auto_typing(false);
        }
    }
    let _guard = AutoTypingGuard::new();

    // Get decrypted password
    let conn = db.conn.lock().map_err(|e| e.to_string())?;
    let sql = format!(
        "SELECT {}, encrypted_password FROM vault_entries WHERE id = ?1",
        ENTRY_COLUMNS
    );
    let result = conn.query_row(&sql, params![id], |row| {
        let entry = row_to_entry(row)?;
        let encrypted: Vec<u8> = row.get(9)?;
        Ok((entry, encrypted))
    }).map_err(|e| e.to_string())?;

    let entry = result.0;
    let password = decrypt_password(&result.1)?;
    drop(conn); // release lock before sleeping

    // Pin the foreground window HWND — abort if it changes
    let pinned_hwnd = crate::clipboard::get_foreground_hwnd();

    let check_focus = || -> Result<(), String> {
        let current = crate::clipboard::get_foreground_hwnd();
        if current != pinned_hwnd {
            Err("Auto-type aborted: target window lost focus".to_string())
        } else {
            Ok(())
        }
    };

    // Step 1: Set username in clipboard
    {
        let mut clipboard = arboard::Clipboard::new().map_err(|e| e.to_string())?;
        clipboard.set_text(&entry.username).map_err(|e| e.to_string())?;
    }

    // Step 2: Small delay for focus to return to the target app
    std::thread::sleep(std::time::Duration::from_millis(200));
    check_focus()?;

    // Step 3: Ctrl+V (paste username)
    crate::quick_paste_window::simulate_paste();

    // Step 4: Wait, then Tab
    std::thread::sleep(std::time::Duration::from_millis(150));
    check_focus()?;
    simulate_tab();

    // Step 5: Wait, set password in clipboard, then Ctrl+V
    std::thread::sleep(std::time::Duration::from_millis(150));
    check_focus()?;
    {
        let mut clipboard = arboard::Clipboard::new().map_err(|e| e.to_string())?;
        clipboard.set_text(&password).map_err(|e| e.to_string())?;
    }
    std::thread::sleep(std::time::Duration::from_millis(100));
    check_focus()?;
    crate::quick_paste_window::simulate_paste();

    // Step 6: Clear clipboard after 5 seconds (security)
    std::thread::spawn(|| {
        std::thread::sleep(std::time::Duration::from_secs(5));
        if let Ok(mut clipboard) = arboard::Clipboard::new() {
            let _ = clipboard.set_text("");
        }
    });

    Ok(format!("Auto-typed credentials for {}", entry.title))
}

/// Simulate pressing Tab key
fn simulate_tab() {
    #[cfg(target_os = "windows")]
    {
        const INPUT_KEYBOARD: u32 = 1;
        const KEYEVENTF_KEYUP: u32 = 0x0002;
        const VK_TAB: u16 = 0x09;

        #[repr(C)]
        struct KEYBDINPUT {
            w_vk: u16,
            w_scan: u16,
            dw_flags: u32,
            time: u32,
            dw_extra_info: usize,
        }

        #[repr(C)]
        struct INPUT {
            input_type: u32,
            ki: KEYBDINPUT,
            _padding: [u8; 8],
        }

        extern "system" {
            fn SendInput(c_inputs: u32, p_inputs: *const INPUT, cb_size: i32) -> u32;
        }

        let inputs = [
            INPUT {
                input_type: INPUT_KEYBOARD,
                ki: KEYBDINPUT { w_vk: VK_TAB, w_scan: 0, dw_flags: 0, time: 0, dw_extra_info: 0 },
                _padding: [0u8; 8],
            },
            INPUT {
                input_type: INPUT_KEYBOARD,
                ki: KEYBDINPUT { w_vk: VK_TAB, w_scan: 0, dw_flags: KEYEVENTF_KEYUP, time: 0, dw_extra_info: 0 },
                _padding: [0u8; 8],
            },
        ];

        unsafe {
            SendInput(2, inputs.as_ptr(), std::mem::size_of::<INPUT>() as i32);
        }
    }
}

/// Detect if clipboard text looks like a password
/// Returns true if the text matches password-like patterns
#[tauri::command]
pub fn vault_detect_password(text: String) -> bool {
    is_password_like(&text)
}

/// Heuristic: detect if a string looks like a password
pub fn is_password_like(text: &str) -> bool {
    let trimmed = text.trim();
    let len = trimmed.len();

    // Too short or too long → not a password
    if len < 6 || len > 128 { return false; }

    // Multi-line → not a password
    if trimmed.contains('\n') { return false; }

    // URLs, emails, file paths → not passwords
    if trimmed.starts_with("http://") || trimmed.starts_with("https://") { return false; }
    if trimmed.contains("://") { return false; }
    if trimmed.contains('@') && trimmed.contains('.') { return false; } // email
    if trimmed.starts_with('/') || (trimmed.len() > 2 && trimmed.chars().nth(1) == Some(':')) { return false; } // paths

    // If it contains spaces → probably not a password (unless very few)
    let space_count = trimmed.chars().filter(|c| *c == ' ').count();
    if space_count > 1 { return false; }
    if space_count == 1 && len > 30 { return false; }

    // Check character classes
    let has_upper = trimmed.chars().any(|c| c.is_uppercase());
    let has_lower = trimmed.chars().any(|c| c.is_lowercase());
    let has_digit = trimmed.chars().any(|c| c.is_ascii_digit());
    let has_special = trimmed.chars().any(|c| !c.is_alphanumeric() && c != ' ');

    let class_count = [has_upper, has_lower, has_digit, has_special]
        .iter()
        .filter(|&&b| b)
        .count();

    // Strong indicator: 3+ character classes
    if class_count >= 3 { return true; }

    // Medium indicator: 2 classes + reasonable length
    if class_count >= 2 && len >= 8 && len <= 64 { return true; }

    false
}
