use crate::crypto::{dpapi_decrypt, dpapi_encrypt};
use crate::database::Database;
use rusqlite::params;
use serde::{Deserialize, Serialize};
use std::collections::HashSet;
use std::sync::Arc;
use tauri::State;

type Db<'a> = State<'a, Arc<Database>>;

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
    #[serde(default)]
    pub match_score: i32,
    #[serde(default)]
    pub matched_fields: usize,
    #[serde(default)]
    pub total_fields: usize,
    #[serde(default)]
    pub exact_url_match: bool,
    #[serde(default)]
    pub form_name_match: bool,
}

#[derive(Debug, Clone, Serialize, Deserialize, Default)]
pub struct FormRequestDescriptor {
    #[serde(default)]
    pub form_name: String,
    #[serde(default)]
    pub field_names: Vec<String>,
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

fn normalize_form_value(value: &str) -> String {
    value.trim().to_lowercase().replace(['\n', '\r', '\t'], " ")
}

fn normalize_field_name(value: &str) -> String {
    normalize_form_value(value)
        .replace(['[', ']', '.', ':'], "_")
        .split('_')
        .filter(|part| !part.is_empty())
        .collect::<Vec<_>>()
        .join("_")
}

fn collect_request_field_names(descriptors: &[FormRequestDescriptor]) -> HashSet<String> {
    descriptors
        .iter()
        .flat_map(|descriptor| descriptor.field_names.iter())
        .map(|field| normalize_field_name(field))
        .filter(|field| !field.is_empty())
        .collect()
}

fn score_session_for_request(
    session: &FormSessionFull,
    request_url: &str,
    descriptors: &[FormRequestDescriptor],
) -> (i32, usize, bool, bool) {
    let exact_url_match = normalize_form_value(&session.url) == normalize_form_value(request_url);
    let request_field_names = collect_request_field_names(descriptors);
    let session_field_names: HashSet<String> = session
        .fields
        .iter()
        .map(|field| normalize_field_name(&field.name))
        .filter(|field| !field.is_empty())
        .collect();

    let matched_fields = request_field_names
        .intersection(&session_field_names)
        .count();

    let normalized_form_name = normalize_form_value(&session.form_name);
    let form_name_match = !normalized_form_name.is_empty()
        && descriptors.iter().any(|descriptor| {
            let request_form_name = normalize_form_value(&descriptor.form_name);
            !request_form_name.is_empty()
                && (request_form_name == normalized_form_name
                    || request_form_name.contains(&normalized_form_name)
                    || normalized_form_name.contains(&request_form_name))
        });

    let mut score = 0;
    if exact_url_match {
        score += 80;
    } else if extract_domain(request_url) == session.domain {
        score += 30;
    }

    if form_name_match {
        score += 24;
    }

    if matched_fields > 0 {
        score += (matched_fields as i32) * 6;
        let total = request_field_names.len().max(session_field_names.len());
        if total > 0 {
            let ratio = matched_fields as f32 / total as f32;
            if ratio >= 0.75 {
                score += 12;
            } else if ratio >= 0.5 {
                score += 8;
            } else {
                score += 4;
            }
        }
    }

    if session.updated_at > chrono::Utc::now().timestamp_millis() - (1000 * 60 * 60 * 24 * 7) {
        score += 2;
    }

    (score, matched_fields, exact_url_match, form_name_match)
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
pub fn form_memory_list(db: Db<'_>, domain: Option<String>) -> Result<Vec<FormSession>, String> {
    let conn = db.conn.lock().map_err(|e| e.to_string())?;

    if let Some(d) = domain {
        let mut stmt = conn
            .prepare(
                "SELECT id, url, domain, form_name, encrypted_fields, created_at, updated_at
             FROM form_sessions WHERE domain = ?1
             ORDER BY updated_at DESC",
            )
            .map_err(|e| e.to_string())?;

        let rows = stmt
            .query_map(params![d], |row| {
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
            })
            .map_err(|e| e.to_string())?;

        Ok(rows.filter_map(|r| r.ok()).collect())
    } else {
        let mut stmt = conn
            .prepare(
                "SELECT id, url, domain, form_name, encrypted_fields, created_at, updated_at
             FROM form_sessions ORDER BY updated_at DESC LIMIT 200",
            )
            .map_err(|e| e.to_string())?;

        let rows = stmt
            .query_map([], |row| {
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
            })
            .map_err(|e| e.to_string())?;

        Ok(rows.filter_map(|r| r.ok()).collect())
    }
}

/// Get a single form session with decrypted fields
#[tauri::command]
pub fn form_memory_get(db: Db<'_>, id: String) -> Result<FormSessionFull, String> {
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
                total_fields: fields.len(),
                fields,
                created_at: row.get(5)?,
                updated_at: row.get(6)?,
                match_score: 0,
                matched_fields: 0,
                exact_url_match: false,
                form_name_match: false,
            })
        },
    )
    .map_err(|e| e.to_string())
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
    let existing_id: Option<String> = conn
        .query_row(
            "SELECT id FROM form_sessions WHERE url = ?1 AND form_name = ?2",
            params![url, form_name],
            |row| row.get(0),
        )
        .ok();

    if let Some(id) = existing_id {
        conn.execute(
            "UPDATE form_sessions SET encrypted_fields = ?2, updated_at = ?3 WHERE id = ?1",
            params![id, encrypted, now],
        )
        .map_err(|e| e.to_string())?;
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
    let mut stmt = conn
        .prepare(
            "SELECT id, url, domain, form_name, encrypted_fields, created_at, updated_at
         FROM form_sessions WHERE url = ?1 OR domain = ?2
         ORDER BY CASE WHEN url = ?1 THEN 0 ELSE 1 END, updated_at DESC
         LIMIT 10",
        )
        .map_err(|e| e.to_string())?;

    let rows = stmt
        .query_map(params![url, domain], |row| {
            let encrypted: Vec<u8> = row.get(4)?;
            let fields = decrypt_fields(&encrypted).unwrap_or_default();
            Ok(FormSessionFull {
                id: row.get(0)?,
                url: row.get(1)?,
                domain: row.get(2)?,
                form_name: row.get(3)?,
                total_fields: fields.len(),
                fields,
                created_at: row.get(5)?,
                updated_at: row.get(6)?,
                match_score: 0,
                matched_fields: 0,
                exact_url_match: false,
                form_name_match: false,
            })
        })
        .map_err(|e| e.to_string())?;

    Ok(rows.filter_map(|r| r.ok()).collect())
}

pub fn get_sessions_for_request(
    db: &Database,
    url: &str,
    descriptors: &[FormRequestDescriptor],
) -> Result<Vec<FormSessionFull>, String> {
    let mut sessions = get_sessions_for_url(db, url)?;

    sessions.iter_mut().for_each(|session| {
        let (score, matched_fields, exact_url_match, form_name_match) =
            score_session_for_request(session, url, descriptors);
        session.match_score = score;
        session.matched_fields = matched_fields;
        session.exact_url_match = exact_url_match;
        session.form_name_match = form_name_match;
        session.total_fields = session.fields.len();
    });

    sessions.retain(|session| {
        if descriptors.is_empty() {
            return true;
        }
        session.match_score > 0
    });

    sessions.sort_by(|a, b| {
        b.match_score
            .cmp(&a.match_score)
            .then_with(|| b.updated_at.cmp(&a.updated_at))
            .then_with(|| a.form_name.cmp(&b.form_name))
    });

    sessions.truncate(5);
    Ok(sessions)
}

/// Delete a form session
#[tauri::command]
pub fn form_memory_delete(db: Db<'_>, id: String) -> Result<(), String> {
    let conn = db.conn.lock().map_err(|e| e.to_string())?;
    conn.execute("DELETE FROM form_sessions WHERE id = ?1", params![id])
        .map_err(|e| e.to_string())?;
    Ok(())
}

/// Clear all form sessions for a domain
#[tauri::command]
pub fn form_memory_clear_domain(db: Db<'_>, domain: String) -> Result<i32, String> {
    let conn = db.conn.lock().map_err(|e| e.to_string())?;
    let count = conn
        .execute(
            "DELETE FROM form_sessions WHERE domain = ?1",
            params![domain],
        )
        .map_err(|e| e.to_string())? as i32;
    Ok(count)
}

/// Search form sessions by URL or domain
#[tauri::command]
pub fn form_memory_search(db: Db<'_>, query: String) -> Result<Vec<FormSession>, String> {
    let conn = db.conn.lock().map_err(|e| e.to_string())?;
    let search = format!("%{}%", query);
    let mut stmt = conn
        .prepare(
            "SELECT id, url, domain, form_name, encrypted_fields, created_at, updated_at
         FROM form_sessions WHERE url LIKE ?1 OR domain LIKE ?1 OR form_name LIKE ?1
         ORDER BY updated_at DESC LIMIT 100",
        )
        .map_err(|e| e.to_string())?;

    let rows = stmt
        .query_map(params![search], |row| {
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
        })
        .map_err(|e| e.to_string())?;

    Ok(rows.filter_map(|r| r.ok()).collect())
}

// ────────────────────────────────────────────────────────
// Config Commands
// ────────────────────────────────────────────────────────

/// Get form memory config: { enabled, blocked_domains }
#[tauri::command]
pub fn form_memory_get_config(db: Db<'_>) -> Result<serde_json::Value, String> {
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
pub fn form_memory_set_enabled(db: Db<'_>, enabled: bool) -> Result<(), String> {
    let conn = db.conn.lock().map_err(|e| e.to_string())?;
    set_config_value(&conn, "enabled", if enabled { "true" } else { "false" })
}

/// Block a domain from saving form data
#[tauri::command]
pub fn form_memory_block_domain(db: Db<'_>, domain: String) -> Result<(), String> {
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
pub fn form_memory_unblock_domain(db: Db<'_>, domain: String) -> Result<(), String> {
    let conn = db.conn.lock().map_err(|e| e.to_string())?;
    let mut blocked = get_blocked_domains_list(&conn);
    blocked.retain(|d| d != &domain);
    let json = serde_json::to_string(&blocked).map_err(|e| e.to_string())?;
    set_config_value(&conn, "blocked_domains", &json)
}

/// Get form memory stats: total sessions + per-domain breakdown
#[tauri::command]
pub fn form_memory_stats(db: Db<'_>) -> Result<serde_json::Value, String> {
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

#[cfg(test)]
mod tests {
    use super::*;
    use tempfile::tempdir;

    fn temp_db() -> Database {
        let dir = tempdir().expect("tempdir");
        Database::new(dir.path().to_path_buf()).expect("db")
    }

    fn sample_fields(pairs: &[(&str, &str)]) -> Vec<FormField> {
        pairs
            .iter()
            .map(|(name, value)| FormField {
                name: (*name).to_string(),
                value: (*value).to_string(),
                field_type: "text".to_string(),
            })
            .collect()
    }

    #[test]
    fn save_request_and_clear_domain_flow_works() {
        let db = temp_db();
        let first_id = save_form_session(
            &db,
            "https://app.example.com/login",
            "login_form",
            &sample_fields(&[("email", "me@example.com"), ("password_hint", "nope")]),
        )
        .expect("first save");

        let second_id = save_form_session(
            &db,
            "https://app.example.com/profile",
            "profile_form",
            &sample_fields(&[("first_name", "Nova"), ("last_name", "Clip")]),
        )
        .expect("second save");

        let sessions = get_sessions_for_request(
            &db,
            "https://app.example.com/login",
            &[FormRequestDescriptor {
                form_name: "login_form".to_string(),
                field_names: vec!["email".to_string(), "password".to_string()],
            }],
        )
        .expect("request");

        assert_eq!(sessions.len(), 2);
        assert_eq!(sessions[0].id, first_id);
        assert!(sessions[0].exact_url_match);
        assert!(sessions[0].form_name_match);
        assert_eq!(sessions[0].matched_fields, 1);
        assert!(sessions[0].match_score > sessions[1].match_score);

        let cleared = {
            let conn = db.conn.lock().expect("conn");
            conn.execute(
                "DELETE FROM form_sessions WHERE domain = ?1",
                params!["app.example.com"],
            )
            .expect("delete") as i32
        };

        assert_eq!(cleared, 2);
        let remaining =
            get_sessions_for_request(&db, "https://app.example.com/login", &[]).expect("remaining");
        assert!(remaining.is_empty());
        assert_ne!(first_id, second_id);
    }

    #[test]
    fn config_guards_block_disabled_and_blocked_domains() {
        let db = temp_db();
        {
            let conn = db.conn.lock().expect("conn");
            set_config_value(&conn, "enabled", "false").expect("disable");
        }
        let disabled = save_form_session(
            &db,
            "https://blocked.example.com/login",
            "login",
            &sample_fields(&[("email", "me@example.com")]),
        )
        .expect_err("disabled");
        assert!(disabled.contains("disabled"));

        {
            let conn = db.conn.lock().expect("conn");
            set_config_value(&conn, "enabled", "true").expect("enable");
            set_config_value(&conn, "blocked_domains", "[\"blocked.example.com\"]")
                .expect("block domain");
        }

        let blocked = save_form_session(
            &db,
            "https://blocked.example.com/login",
            "login",
            &sample_fields(&[("email", "me@example.com")]),
        )
        .expect_err("blocked");
        assert!(blocked.contains("blocked"));
    }

    #[test]
    fn request_scoring_prefers_exact_form_and_field_overlap() {
        let db = temp_db();
        let login_id = save_form_session(
            &db,
            "https://service.example.com/login",
            "login_form",
            &sample_fields(&[("email", "nova@example.com"), ("password", "secret")]),
        )
        .expect("login save");
        let billing_id = save_form_session(
            &db,
            "https://service.example.com/billing",
            "billing_form",
            &sample_fields(&[("card_number", "4111"), ("cvv", "111")]),
        )
        .expect("billing save");

        let ranked = get_sessions_for_request(
            &db,
            "https://service.example.com/login",
            &[FormRequestDescriptor {
                form_name: "login_form".to_string(),
                field_names: vec!["email".to_string(), "password".to_string()],
            }],
        )
        .expect("ranked");

        assert_eq!(ranked[0].id, login_id);
        assert_eq!(ranked[1].id, billing_id);
        assert!(ranked[0].form_name_match);
        assert_eq!(ranked[0].matched_fields, 2);
        assert!(ranked[0].match_score >= 120);
    }
}
