use crate::crypto::{dpapi_encrypt, dpapi_decrypt};
use crate::database::Database;
use rusqlite::params;
use serde::{Deserialize, Serialize};
use tauri::State;

// ────────────────────────────────────────────────────────
// Types
// ────────────────────────────────────────────────────────

/// A single form field captured from the browser
#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct FormField {
    pub name: String,
    pub value: String,
    #[serde(default)]
    pub field_type: String,
}

/// Form session returned to frontend (fields omitted in list view)
#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct FormSession {
    pub id: String,
    pub url: String,
    pub domain: String,
    pub form_name: String,
    pub field_count: usize,
    pub created_at: i64,
    pub updated_at: i64,
}

/// Full form session with decrypted fields
#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct FormSessionFull {
    pub id: String,
    pub url: String,
    pub domain: String,
    pub form_name: String,
    pub fields: Vec<FormField>,
    pub created_at: i64,
    pub updated_at: i64,
}

// ────────────────────────────────────────────────────────
// Internal helpers
// ────────────────────────────────────────────────────────

fn encrypt_fields(fields: &[FormField]) -> Result<Vec<u8>, String> {
    let json = serde_json::to_string(fields).map_err(|e| e.to_string())?;
    dpapi_encrypt(json.as_bytes())
}

fn decrypt_fields(encrypted: &[u8]) -> Result<Vec<FormField>, String> {
    if encrypted.is_empty() {
        return Ok(Vec::new());
    }
    let bytes = dpapi_decrypt(encrypted)?;
    let json = String::from_utf8(bytes).map_err(|e| e.to_string())?;
    serde_json::from_str(&json).map_err(|e| e.to_string())
}

fn extract_domain(url: &str) -> String {
    // Extract domain from URL: "https://example.com/path" → "example.com"
    url.split("//")
        .nth(1)
        .unwrap_or(url)
        .split('/')
        .next()
        .unwrap_or(url)
        .split(':')
        .next()
        .unwrap_or(url)
        .to_string()
}

// ────────────────────────────────────────────────────────
// Config helpers
// ────────────────────────────────────────────────────────

fn get_config_value(conn: &rusqlite::Connection, key: &str) -> Option<String> {
    conn.query_row(
        "SELECT value FROM form_memory_config WHERE key = ?1",
        params![key],
        |row| row.get(0),
    )
    .ok()
}

fn set_config_value(conn: &rusqlite::Connection, key: &str, value: &str) -> Result<(), String> {
    conn.execute(
        "INSERT OR REPLACE INTO form_memory_config (key, value) VALUES (?1, ?2)",
        params![key, value],
    )
    .map_err(|e| e.to_string())?;
    Ok(())
}

/// Check if form memory is globally enabled (default: true)
pub fn is_form_memory_enabled(db: &Database) -> bool {
    let conn = db.conn.lock().ok();
    conn.and_then(|c| get_config_value(&c, "enabled"))
        .map(|v| v != "false")
        .unwrap_or(true)
}

fn get_blocked_domains_list(conn: &rusqlite::Connection) -> Vec<String> {
    get_config_value(conn, "blocked_domains")
        .and_then(|v| serde_json::from_str::<Vec<String>>(&v).ok())
        .unwrap_or_default()
}

/// Check if a domain is blocked
pub fn is_domain_blocked(db: &Database, domain: &str) -> bool {
    let conn = match db.conn.lock() {
        Ok(c) => c,
        Err(_) => return false,
    };
    let blocked = get_blocked_domains_list(&conn);
    blocked.iter().any(|d| d == domain)
}

// ────────────────────────────────────────────────────────
// Tauri Commands
// ────────────────────────────────────────────────────────

/// List form sessions, optionally filtered by domain (fields omitted)
#[tauri::command]
pub fn form_memory_list(db: State<'_, Database>, domain: Option<String>) -> Result<Vec<FormSession>, String> {
    let conn = db.conn.lock().map_err(|e| e.to_string())?;

    if let Some(d) = domain {
        let mut stmt = conn.prepare(
            "SELECT id, url, domain, form_name, encrypted_fields, created_at, updated_at
             FROM form_sessions WHERE domain = ?1
             ORDER BY updated_at DESC"
        ).map_err(|e| e.to_string())?;

        let rows = stmt.query_map(params![d], |row| {
            let encrypted: Vec<u8> = row.get(4)?;
            let field_count = decrypt_fields(&encrypted).map(|f| f.len()).unwrap_or(0);
            Ok(FormSession {
                id: row.get(0)?,
                url: row.get(1)?,
                domain: row.get(2)?,
                form_name: row.get(3)?,
                field_count,
                created_at: row.get(5)?,
                updated_at: row.get(6)?,
            })
        }).map_err(|e| e.to_string())?;

        Ok(rows.filter_map(|r| r.ok()).collect())
    } else {
        let mut stmt = conn.prepare(
            "SELECT id, url, domain, form_name, encrypted_fields, created_at, updated_at
             FROM form_sessions ORDER BY updated_at DESC LIMIT 200"
        ).map_err(|e| e.to_string())?;

        let rows = stmt.query_map([], |row| {
            let encrypted: Vec<u8> = row.get(4)?;
            let field_count = decrypt_fields(&encrypted).map(|f| f.len()).unwrap_or(0);
            Ok(FormSession {
                id: row.get(0)?,
                url: row.get(1)?,
                domain: row.get(2)?,
                form_name: row.get(3)?,
                field_count,
                created_at: row.get(5)?,
                updated_at: row.get(6)?,
            })
        }).map_err(|e| e.to_string())?;

        Ok(rows.filter_map(|r| r.ok()).collect())
    }
}

/// Get a single form session with decrypted fields
#[tauri::command]
pub fn form_memory_get(db: State<'_, Database>, id: String) -> Result<FormSessionFull, String> {
    let conn = db.conn.lock().map_err(|e| e.to_string())?;
    conn.query_row(
        "SELECT id, url, domain, form_name, encrypted_fields, created_at, updated_at
         FROM form_sessions WHERE id = ?1",
        params![id],
        |row| {
            let encrypted: Vec<u8> = row.get(4)?;
            let fields = decrypt_fields(&encrypted).unwrap_or_default();
            Ok(FormSessionFull {
                id: row.get(0)?,
                url: row.get(1)?,
                domain: row.get(2)?,
                form_name: row.get(3)?,
                fields,
                created_at: row.get(5)?,
                updated_at: row.get(6)?,
            })
        },
    ).map_err(|e| e.to_string())
}

/// Save a form session (called from WS bridge when extension sends FORM_SAVE)
/// Guarded by enabled check + domain blocklist
pub fn save_form_session(
    db: &Database,
    url: &str,
    form_name: &str,
    fields: &[FormField],
) -> Result<String, String> {
    // Guard: check if form memory is globally enabled
    if !is_form_memory_enabled(db) {
        return Err("Form Memory is disabled".to_string());
    }

    let domain = extract_domain(url);

    // Guard: check if domain is blocked
    if is_domain_blocked(db, &domain) {
        return Err(format!("Domain '{}' is blocked", domain));
    }

    let encrypted = encrypt_fields(fields)?;
    let now = chrono::Utc::now().timestamp_millis();
    let conn = db.conn.lock().map_err(|e| e.to_string())?;

    // Check if we already have a session for this URL + form_name → update it
    let existing_id: Option<String> = conn.query_row(
        "SELECT id FROM form_sessions WHERE url = ?1 AND form_name = ?2",
        params![url, form_name],
        |row| row.get(0),
    ).ok();

    if let Some(id) = existing_id {
        conn.execute(
            "UPDATE form_sessions SET encrypted_fields = ?2, updated_at = ?3 WHERE id = ?1",
            params![id, encrypted, now],
        ).map_err(|e| e.to_string())?;
        Ok(id)
    } else {
        let id = uuid::Uuid::new_v4().to_string();
        conn.execute(
            "INSERT INTO form_sessions (id, url, domain, form_name, encrypted_fields, created_at, updated_at)
             VALUES (?1, ?2, ?3, ?4, ?5, ?6, ?6)",
            params![id, url, domain, form_name, encrypted, now],
        ).map_err(|e| e.to_string())?;
        Ok(id)
    }
}

/// Get form sessions for a given URL (used by WS FORM_REQUEST)
pub fn get_sessions_for_url(db: &Database, url: &str) -> Result<Vec<FormSessionFull>, String> {
    let domain = extract_domain(url);
    let conn = db.conn.lock().map_err(|e| e.to_string())?;

    // First try exact URL match, then fall back to domain match
    let mut stmt = conn.prepare(
        "SELECT id, url, domain, form_name, encrypted_fields, created_at, updated_at
         FROM form_sessions WHERE url = ?1 OR domain = ?2
         ORDER BY CASE WHEN url = ?1 THEN 0 ELSE 1 END, updated_at DESC
         LIMIT 10"
    ).map_err(|e| e.to_string())?;

    let rows = stmt.query_map(params![url, domain], |row| {
        let encrypted: Vec<u8> = row.get(4)?;
        let fields = decrypt_fields(&encrypted).unwrap_or_default();
        Ok(FormSessionFull {
            id: row.get(0)?,
            url: row.get(1)?,
            domain: row.get(2)?,
            form_name: row.get(3)?,
            fields,
            created_at: row.get(5)?,
            updated_at: row.get(6)?,
        })
    }).map_err(|e| e.to_string())?;

    Ok(rows.filter_map(|r| r.ok()).collect())
}

/// Delete a form session
#[tauri::command]
pub fn form_memory_delete(db: State<'_, Database>, id: String) -> Result<(), String> {
    let conn = db.conn.lock().map_err(|e| e.to_string())?;
    conn.execute("DELETE FROM form_sessions WHERE id = ?1", params![id])
        .map_err(|e| e.to_string())?;
    Ok(())
}

/// Clear all form sessions for a domain
#[tauri::command]
pub fn form_memory_clear_domain(db: State<'_, Database>, domain: String) -> Result<i32, String> {
    let conn = db.conn.lock().map_err(|e| e.to_string())?;
    let count = conn.execute("DELETE FROM form_sessions WHERE domain = ?1", params![domain])
        .map_err(|e| e.to_string())? as i32;
    Ok(count)
}

/// Search form sessions by URL or domain
#[tauri::command]
pub fn form_memory_search(db: State<'_, Database>, query: String) -> Result<Vec<FormSession>, String> {
    let conn = db.conn.lock().map_err(|e| e.to_string())?;
    let search = format!("%{}%", query);
    let mut stmt = conn.prepare(
        "SELECT id, url, domain, form_name, encrypted_fields, created_at, updated_at
         FROM form_sessions WHERE url LIKE ?1 OR domain LIKE ?1 OR form_name LIKE ?1
         ORDER BY updated_at DESC LIMIT 100"
    ).map_err(|e| e.to_string())?;

    let rows = stmt.query_map(params![search], |row| {
        let encrypted: Vec<u8> = row.get(4)?;
        let field_count = decrypt_fields(&encrypted).map(|f| f.len()).unwrap_or(0);
        Ok(FormSession {
            id: row.get(0)?,
            url: row.get(1)?,
            domain: row.get(2)?,
            form_name: row.get(3)?,
            field_count,
            created_at: row.get(5)?,
            updated_at: row.get(6)?,
        })
    }).map_err(|e| e.to_string())?;

    Ok(rows.filter_map(|r| r.ok()).collect())
}

// ────────────────────────────────────────────────────────
// Config Commands
// ────────────────────────────────────────────────────────

/// Get form memory config: { enabled, blocked_domains }
#[tauri::command]
pub fn form_memory_get_config(db: State<'_, Database>) -> Result<serde_json::Value, String> {
    let conn = db.conn.lock().map_err(|e| e.to_string())?;
    let enabled = get_config_value(&conn, "enabled")
        .map(|v| v != "false")
        .unwrap_or(true);
    let blocked_domains = get_blocked_domains_list(&conn);
    Ok(serde_json::json!({
        "enabled": enabled,
        "blocked_domains": blocked_domains,
    }))
}

/// Toggle form memory on/off globally
#[tauri::command]
pub fn form_memory_set_enabled(db: State<'_, Database>, enabled: bool) -> Result<(), String> {
    let conn = db.conn.lock().map_err(|e| e.to_string())?;
    set_config_value(&conn, "enabled", if enabled { "true" } else { "false" })
}

/// Block a domain from saving form data
#[tauri::command]
pub fn form_memory_block_domain(db: State<'_, Database>, domain: String) -> Result<(), String> {
    let conn = db.conn.lock().map_err(|e| e.to_string())?;
    let mut blocked = get_blocked_domains_list(&conn);
    if !blocked.contains(&domain) {
        blocked.push(domain);
    }
    let json = serde_json::to_string(&blocked).map_err(|e| e.to_string())?;
    set_config_value(&conn, "blocked_domains", &json)
}

/// Unblock a domain
#[tauri::command]
pub fn form_memory_unblock_domain(db: State<'_, Database>, domain: String) -> Result<(), String> {
    let conn = db.conn.lock().map_err(|e| e.to_string())?;
    let mut blocked = get_blocked_domains_list(&conn);
    blocked.retain(|d| d != &domain);
    let json = serde_json::to_string(&blocked).map_err(|e| e.to_string())?;
    set_config_value(&conn, "blocked_domains", &json)
}

/// Get form memory stats: total sessions + per-domain breakdown
#[tauri::command]
pub fn form_memory_stats(db: State<'_, Database>) -> Result<serde_json::Value, String> {
    let conn = db.conn.lock().map_err(|e| e.to_string())?;

    let total: i64 = conn
        .query_row("SELECT COUNT(*) FROM form_sessions", [], |row| row.get(0))
        .map_err(|e| e.to_string())?;

    let mut stmt = conn
        .prepare(
            "SELECT domain, COUNT(*) as cnt, MAX(updated_at) as last_saved
             FROM form_sessions GROUP BY domain ORDER BY last_saved DESC",
        )
        .map_err(|e| e.to_string())?;

    let domains: Vec<serde_json::Value> = stmt
        .query_map([], |row| {
            let domain: String = row.get(0)?;
            let count: i64 = row.get(1)?;
            let last_saved: i64 = row.get(2)?;
            Ok(serde_json::json!({
                "domain": domain,
                "count": count,
                "last_saved": last_saved,
            }))
        })
        .map_err(|e| e.to_string())?
        .filter_map(|r| r.ok())
        .collect();

    Ok(serde_json::json!({
        "total_sessions": total,
        "domains": domains,
    }))
}
