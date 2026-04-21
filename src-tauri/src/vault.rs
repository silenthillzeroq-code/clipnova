use crate::crypto::{dpapi_decrypt, dpapi_encrypt};
use crate::database::Database;
use aes_gcm::aead::Aead;
use aes_gcm::{Aes256Gcm, KeyInit, Nonce};
use base64::engine::general_purpose::STANDARD as BASE64_STANDARD;
use base64::Engine;
use rand::RngCore;
use rusqlite::params;
use serde::{Deserialize, Serialize};
use sha2::{Digest, Sha256};
use std::collections::{HashMap, HashSet};
use std::sync::Arc;
use std::sync::Mutex;
use std::sync::OnceLock;
use std::time::Instant;
use tauri::State;

// ────────────────────────────────────────────────────────
// Vault Session (Master Password lock)
// ────────────────────────────────────────────────────────

pub struct VaultSession {
    unlocked: bool,
    unlock_time: Option<Instant>,
    pub auto_lock_minutes: u32, // 0 = no auto-lock
    vault_key: Option<Vec<u8>>,
}

impl VaultSession {
    pub fn new() -> Self {
        Self {
            unlocked: false,
            unlock_time: None,
            auto_lock_minutes: 15, // default: lock after 15 min
            vault_key: None,
        }
    }

    fn clear(&mut self) {
        self.unlocked = false;
        self.unlock_time = None;
        self.vault_key = None;
    }

    fn is_unlocked(&mut self) -> bool {
        if !self.unlocked {
            return false;
        }
        // Check auto-lock timer
        if self.auto_lock_minutes > 0 {
            if let Some(t) = self.unlock_time {
                if t.elapsed().as_secs() > (self.auto_lock_minutes as u64 * 60) {
                    self.clear();
                    return false;
                }
            }
        }
        true
    }
}

pub type VaultSessionState = Mutex<VaultSession>;
type Db<'a> = State<'a, Arc<Database>>;

const VAULT_CONFIG_MASTER_PASSWORD_HASH: &str = "master_password_hash";
const VAULT_CONFIG_WRAPPED_MASTER_KEY: &str = "wrapped_master_key";
const VAULT_ENCRYPTION_DPAPI: &str = "dpapi";
const VAULT_ENCRYPTION_WRAPPED_KEY: &str = "wrapped_master_key";
const VAULT_KEY_BYTES: usize = 32;
const VAULT_SALT_BYTES: usize = 16;
const VAULT_NONCE_BYTES: usize = 12;
const VAULT_DETECTION_DEDUP_MS: i64 = 10 * 60 * 1000;
const VAULT_DETECTION_CACHE_LIMIT: usize = 128;

static DETECTED_SECRET_CACHE: OnceLock<Mutex<HashMap<String, i64>>> = OnceLock::new();

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct VaultHardeningStatus {
    pub mode: String,
    pub has_master_password: bool,
    pub wrapped_key_active: bool,
    pub total_entries: i64,
    pub protected_entries: i64,
    pub legacy_entries: i64,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
struct WrappedVaultKeyEnvelope {
    version: u32,
    salt_b64: String,
    nonce_b64: String,
    ciphertext_b64: String,
}

fn require_unlocked(session: &VaultSessionState, db: &Database) -> Result<(), String> {
    // If no master password is set, always unlocked (backward compat)
    let has_mp = has_master_password_internal(db)?;
    if !has_mp {
        return Ok(());
    }
    let hardening_active = has_wrapped_master_key_internal(db)?;
    let mut s = session.lock().map_err(|e| e.to_string())?;
    if !s.is_unlocked() {
        return Err("Vault is locked. Please unlock with your Master Password.".to_string());
    }
    if hardening_active && s.vault_key.is_none() {
        s.clear();
        return Err("Vault key unavailable. Please unlock Vault again.".to_string());
    }
    Ok(())
}

fn has_master_password_internal(db: &Database) -> Result<bool, String> {
    let conn = db.conn.lock().map_err(|e| e.to_string())?;
    has_vault_config_value(&conn, VAULT_CONFIG_MASTER_PASSWORD_HASH)
}

fn has_wrapped_master_key_internal(db: &Database) -> Result<bool, String> {
    let conn = db.conn.lock().map_err(|e| e.to_string())?;
    has_vault_config_value(&conn, VAULT_CONFIG_WRAPPED_MASTER_KEY)
}

fn has_vault_config_value(conn: &rusqlite::Connection, key: &str) -> Result<bool, String> {
    conn.query_row(
        "SELECT COUNT(*) > 0 FROM vault_config WHERE key = ?1",
        params![key],
        |row| row.get(0),
    )
    .map_err(|e| e.to_string())
}

fn get_vault_config_value(
    conn: &rusqlite::Connection,
    key: &str,
) -> Result<Option<String>, String> {
    match conn.query_row(
        "SELECT value FROM vault_config WHERE key = ?1",
        params![key],
        |row| row.get(0),
    ) {
        Ok(value) => Ok(Some(value)),
        Err(rusqlite::Error::QueryReturnedNoRows) => Ok(None),
        Err(error) => Err(error.to_string()),
    }
}

fn set_vault_config_value(
    conn: &rusqlite::Connection,
    key: &str,
    value: &str,
) -> Result<(), String> {
    conn.execute(
        "INSERT OR REPLACE INTO vault_config (key, value) VALUES (?1, ?2)",
        params![key, value],
    )
    .map_err(|e| e.to_string())?;
    Ok(())
}
// ────────────────────────────────────────────────────────
// Types
// ────────────────────────────────────────────────────────

const DEFAULT_AUTO_TYPE_PROFILE: &str = "username_tab_password";
const AUTO_TYPE_PROFILES: [&str; 7] = [
    "username_tab_password",
    "email_tab_password",
    "username_tab_tab_password",
    "username_enter_password",
    "password_only",
    "username_only",
    "password_enter",
];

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
    pub auto_type_profile: String,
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

#[derive(Debug, Clone, Copy, Serialize, Deserialize, PartialEq, Eq)]
#[serde(rename_all = "snake_case")]
pub enum VaultImportStrategy {
    SkipConflicts,
    UpdateExisting,
    KeepBoth,
}

impl Default for VaultImportStrategy {
    fn default() -> Self {
        Self::SkipConflicts
    }
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct VaultImportSummary {
    pub source: String,
    pub strategy: VaultImportStrategy,
    pub processed: i32,
    pub created: i32,
    pub updated: i32,
    pub kept_both: i32,
    pub skipped_duplicates: i32,
    pub skipped_conflicts: i32,
    pub duplicate_samples: Vec<String>,
    pub conflict_samples: Vec<String>,
}

#[derive(Debug, Clone, Serialize, Deserialize, PartialEq, Eq)]
pub struct VaultSuggestionReason {
    pub field: String,
    pub keyword: String,
    pub weight: i32,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct VaultSuggestedEntry {
    pub entry: VaultEntry,
    pub score: i32,
    pub matched_keywords: Vec<String>,
    pub reasons: Vec<VaultSuggestionReason>,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct VaultSuggestionResult {
    pub window_title: String,
    pub keywords: Vec<String>,
    pub entries: Vec<VaultSuggestedEntry>,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct VaultDetectedPasswordPayload {
    pub clip_id: Option<String>,
    pub password: String,
    pub source_app: Option<String>,
    pub source_title: Option<String>,
    pub source_url: Option<String>,
    pub suggested_title: String,
    pub detected_at: i64,
}

#[derive(Debug, Clone)]
struct VaultImportCandidate {
    title: String,
    username: String,
    password: String,
    url: String,
    notes: String,
    category: String,
    auto_type_profile: String,
}

// ────────────────────────────────────────────────────────
// Internal helpers
// ────────────────────────────────────────────────────────

fn encrypt_password_dpapi(plain: &str) -> Result<(Vec<u8>, Vec<u8>), String> {
    if plain.is_empty() {
        return Ok((Vec::new(), Vec::new()));
    }
    Ok((dpapi_encrypt(plain.as_bytes())?, Vec::new()))
}

fn decrypt_password_dpapi(encrypted: &[u8]) -> Result<String, String> {
    if encrypted.is_empty() {
        return Ok(String::new());
    }
    let bytes = dpapi_decrypt(encrypted)?;
    String::from_utf8(bytes).map_err(|e| e.to_string())
}

fn derive_password_key(password: &str, salt: &[u8]) -> Result<[u8; VAULT_KEY_BYTES], String> {
    let mut key = [0u8; VAULT_KEY_BYTES];
    argon2::Argon2::default()
        .hash_password_into(password.as_bytes(), salt, &mut key)
        .map_err(|e| format!("Failed to derive vault key: {e}"))?;
    Ok(key)
}

fn encrypt_with_aes_gcm(key: &[u8], plain: &[u8]) -> Result<(Vec<u8>, Vec<u8>), String> {
    if plain.is_empty() {
        return Ok((Vec::new(), Vec::new()));
    }

    let cipher = Aes256Gcm::new_from_slice(key)
        .map_err(|e| format!("Failed to initialize vault cipher: {e}"))?;
    let mut nonce = [0u8; VAULT_NONCE_BYTES];
    rand::thread_rng().fill_bytes(&mut nonce);
    let ciphertext = cipher
        .encrypt(Nonce::from_slice(&nonce), plain)
        .map_err(|e| format!("Vault encryption failed: {e}"))?;
    Ok((ciphertext, nonce.to_vec()))
}

fn decrypt_with_aes_gcm(key: &[u8], encrypted: &[u8], nonce: &[u8]) -> Result<Vec<u8>, String> {
    if encrypted.is_empty() {
        return Ok(Vec::new());
    }
    if nonce.len() != VAULT_NONCE_BYTES {
        return Err("Vault nonce is invalid.".to_string());
    }

    let cipher = Aes256Gcm::new_from_slice(key)
        .map_err(|e| format!("Failed to initialize vault cipher: {e}"))?;
    cipher
        .decrypt(Nonce::from_slice(nonce), encrypted)
        .map_err(|e| format!("Vault decryption failed: {e}"))
}

fn generate_random_vault_key() -> Vec<u8> {
    let mut key = vec![0u8; VAULT_KEY_BYTES];
    rand::thread_rng().fill_bytes(&mut key);
    key
}

fn wrap_vault_key_with_master_password(vault_key: &[u8], password: &str) -> Result<String, String> {
    let mut salt = [0u8; VAULT_SALT_BYTES];
    rand::thread_rng().fill_bytes(&mut salt);
    let derived = derive_password_key(password, &salt)?;
    let (ciphertext, nonce) = encrypt_with_aes_gcm(&derived, vault_key)?;
    let envelope = WrappedVaultKeyEnvelope {
        version: 1,
        salt_b64: BASE64_STANDARD.encode(salt),
        nonce_b64: BASE64_STANDARD.encode(nonce),
        ciphertext_b64: BASE64_STANDARD.encode(ciphertext),
    };
    let serialized = serde_json::to_vec(&envelope).map_err(|e| e.to_string())?;
    let protected = dpapi_encrypt(&serialized)?;
    Ok(BASE64_STANDARD.encode(protected))
}

fn unwrap_vault_key_with_master_password(
    wrapped_value: &str,
    password: &str,
) -> Result<Vec<u8>, String> {
    let protected = BASE64_STANDARD
        .decode(wrapped_value)
        .map_err(|e| format!("Wrapped vault key is corrupted: {e}"))?;
    let serialized = dpapi_decrypt(&protected)?;
    let envelope: WrappedVaultKeyEnvelope = serde_json::from_slice(&serialized)
        .map_err(|e| format!("Wrapped vault key payload is invalid: {e}"))?;
    if envelope.version != 1 {
        return Err("Wrapped vault key version is not supported.".to_string());
    }

    let salt = BASE64_STANDARD
        .decode(&envelope.salt_b64)
        .map_err(|e| format!("Wrapped vault key salt is invalid: {e}"))?;
    let nonce = BASE64_STANDARD
        .decode(&envelope.nonce_b64)
        .map_err(|e| format!("Wrapped vault key nonce is invalid: {e}"))?;
    let ciphertext = BASE64_STANDARD
        .decode(&envelope.ciphertext_b64)
        .map_err(|e| format!("Wrapped vault key ciphertext is invalid: {e}"))?;
    let derived = derive_password_key(password, &salt)?;
    let vault_key = decrypt_with_aes_gcm(&derived, &ciphertext, &nonce)?;
    if vault_key.len() != VAULT_KEY_BYTES {
        return Err("Wrapped vault key length is invalid.".to_string());
    }
    Ok(vault_key)
}

fn encrypt_password_with_vault_key(
    plain: &str,
    vault_key: &[u8],
) -> Result<(Vec<u8>, Vec<u8>), String> {
    if plain.is_empty() {
        return Ok((Vec::new(), Vec::new()));
    }
    encrypt_with_aes_gcm(vault_key, plain.as_bytes())
}

fn decrypt_password_with_vault_key(
    encrypted: &[u8],
    nonce: &[u8],
    vault_key: &[u8],
) -> Result<String, String> {
    if encrypted.is_empty() {
        return Ok(String::new());
    }
    let plain = decrypt_with_aes_gcm(vault_key, encrypted, nonce)?;
    String::from_utf8(plain).map_err(|e| e.to_string())
}

fn session_vault_key(session: &VaultSessionState, db: &Database) -> Result<Vec<u8>, String> {
    require_unlocked(session, db)?;
    let s = session.lock().map_err(|e| e.to_string())?;
    s.vault_key
        .clone()
        .ok_or_else(|| "Vault key unavailable. Please unlock Vault again.".to_string())
}

fn decrypt_password_value(
    encrypted: &[u8],
    encryption_scheme: &str,
    encryption_nonce: &[u8],
    session_key: Option<&[u8]>,
) -> Result<String, String> {
    match encryption_scheme {
        VAULT_ENCRYPTION_DPAPI | "" => decrypt_password_dpapi(encrypted),
        VAULT_ENCRYPTION_WRAPPED_KEY => {
            let key = session_key
                .ok_or_else(|| "Vault key unavailable. Please unlock Vault again.".to_string())?;
            decrypt_password_with_vault_key(encrypted, encryption_nonce, key)
        }
        other => Err(format!("Unsupported vault encryption scheme: {other}")),
    }
}

fn count_vault_entries_by_scheme(conn: &rusqlite::Connection) -> Result<(i64, i64, i64), String> {
    let total_entries: i64 = conn
        .query_row("SELECT COUNT(*) FROM vault_entries", [], |row| row.get(0))
        .map_err(|e| e.to_string())?;
    let protected_entries: i64 = conn
        .query_row(
            "SELECT COUNT(*) FROM vault_entries WHERE encryption_scheme = ?1",
            params![VAULT_ENCRYPTION_WRAPPED_KEY],
            |row| row.get(0),
        )
        .map_err(|e| e.to_string())?;
    Ok((
        total_entries,
        protected_entries,
        total_entries - protected_entries,
    ))
}

fn migrate_legacy_entries_to_wrapped_key(
    conn: &rusqlite::Connection,
    vault_key: &[u8],
) -> Result<usize, String> {
    let mut stmt = conn
        .prepare(
            "SELECT id, encrypted_password FROM vault_entries
             WHERE encryption_scheme = ?1 OR encryption_scheme IS NULL OR encryption_scheme = ''",
        )
        .map_err(|e| e.to_string())?;
    let rows = stmt
        .query_map(params![VAULT_ENCRYPTION_DPAPI], |row| {
            Ok((row.get::<_, String>(0)?, row.get::<_, Vec<u8>>(1)?))
        })
        .map_err(|e| e.to_string())?;

    let mut migrated = 0usize;
    for row in rows {
        let (id, encrypted) = row.map_err(|e| e.to_string())?;
        let plain = decrypt_password_dpapi(&encrypted)?;
        let (rewrapped, nonce) = encrypt_password_with_vault_key(&plain, vault_key)?;
        conn.execute(
            "UPDATE vault_entries
             SET encrypted_password = ?2,
                 encryption_scheme = ?3,
                 encryption_nonce = ?4
             WHERE id = ?1",
            params![id, rewrapped, VAULT_ENCRYPTION_WRAPPED_KEY, nonce],
        )
        .map_err(|e| e.to_string())?;
        migrated += 1;
    }

    Ok(migrated)
}

fn ensure_wrapped_key_initialized(
    db: &Database,
    password: &str,
    existing_key: Option<&[u8]>,
) -> Result<Vec<u8>, String> {
    let mut conn = db.conn.lock().map_err(|e| e.to_string())?;
    let tx = conn.transaction().map_err(|e| e.to_string())?;

    let vault_key = if let Some(current_key) = existing_key {
        let _ = migrate_legacy_entries_to_wrapped_key(&tx, current_key)?;
        current_key.to_vec()
    } else if let Some(wrapped_value) =
        get_vault_config_value(&tx, VAULT_CONFIG_WRAPPED_MASTER_KEY)?
    {
        let key = unwrap_vault_key_with_master_password(&wrapped_value, password)?;
        let _ = migrate_legacy_entries_to_wrapped_key(&tx, &key)?;
        key
    } else {
        let generated = generate_random_vault_key();
        let _ = migrate_legacy_entries_to_wrapped_key(&tx, &generated)?;
        generated
    };

    let wrapped = wrap_vault_key_with_master_password(&vault_key, password)?;
    set_vault_config_value(&tx, VAULT_CONFIG_WRAPPED_MASTER_KEY, &wrapped)?;
    tx.commit().map_err(|e| e.to_string())?;
    Ok(vault_key)
}

fn normalize_auto_type_profile(profile: Option<&str>) -> String {
    let normalized = profile
        .map(str::trim)
        .filter(|value| !value.is_empty())
        .unwrap_or(DEFAULT_AUTO_TYPE_PROFILE);

    if AUTO_TYPE_PROFILES.contains(&normalized) {
        normalized.to_string()
    } else {
        DEFAULT_AUTO_TYPE_PROFILE.to_string()
    }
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
        auto_type_profile: normalize_auto_type_profile(Some(&row.get::<_, String>(7)?)),
        created_at: row.get(8)?,
        updated_at: row.get(9)?,
    })
}

fn row_to_entry_with_secret(
    row: &rusqlite::Row<'_>,
) -> rusqlite::Result<(VaultEntry, Vec<u8>, String, Vec<u8>)> {
    let entry = row_to_entry(row)?;
    let encrypted_password: Vec<u8> = row.get(10)?;
    let encryption_scheme: String = row.get(11)?;
    let encryption_nonce: Vec<u8> = row.get(12)?;
    Ok((
        entry,
        encrypted_password,
        encryption_scheme,
        encryption_nonce,
    ))
}

const ENTRY_COLUMNS: &str =
    "id, title, username, url, notes, category, is_favorite, auto_type_profile, created_at, updated_at";

fn normalize_identity_part(value: &str) -> String {
    value.trim().to_lowercase()
}

fn sample_label(title: &str, username: &str, url: &str) -> String {
    if !title.trim().is_empty() {
        return title.trim().to_string();
    }
    if !username.trim().is_empty() {
        return username.trim().to_string();
    }
    if !url.trim().is_empty() {
        return url.trim().to_string();
    }
    "Untitled Entry".to_string()
}

fn find_existing_entry(
    conn: &rusqlite::Connection,
    candidate: &VaultImportCandidate,
    session_key: Option<&[u8]>,
) -> Result<Option<(String, VaultEntryFull)>, String> {
    let sql = format!(
        "SELECT {}, encrypted_password, encryption_scheme, encryption_nonce FROM vault_entries
         WHERE lower(trim(title)) = ?1
           AND lower(trim(username)) = ?2
           AND lower(trim(url)) = ?3
         LIMIT 1",
        ENTRY_COLUMNS
    );

    match conn.query_row(
        &sql,
        params![
            normalize_identity_part(&candidate.title),
            normalize_identity_part(&candidate.username),
            normalize_identity_part(&candidate.url),
        ],
        row_to_entry_with_secret,
    ) {
        Ok((entry, encrypted, encryption_scheme, encryption_nonce)) => {
            let id = entry.id.clone();
            let password = decrypt_password_value(
                &encrypted,
                &encryption_scheme,
                &encryption_nonce,
                session_key,
            )?;
            Ok(Some((id, VaultEntryFull { entry, password })))
        }
        Err(rusqlite::Error::QueryReturnedNoRows) => Ok(None),
        Err(error) => Err(error.to_string()),
    }
}

fn entries_match(existing: &VaultEntryFull, candidate: &VaultImportCandidate) -> bool {
    normalize_identity_part(&existing.entry.title) == normalize_identity_part(&candidate.title)
        && normalize_identity_part(&existing.entry.username)
            == normalize_identity_part(&candidate.username)
        && normalize_identity_part(&existing.entry.url) == normalize_identity_part(&candidate.url)
        && existing.entry.notes.trim() == candidate.notes.trim()
        && existing.entry.category.trim() == candidate.category.trim()
        && existing.entry.auto_type_profile == candidate.auto_type_profile
        && existing.password == candidate.password
}

fn insert_candidate(
    conn: &rusqlite::Connection,
    candidate: &VaultImportCandidate,
    vault_key: Option<&[u8]>,
) -> Result<String, String> {
    let id = uuid::Uuid::new_v4().to_string();
    let now = chrono::Utc::now().timestamp_millis();
    let (encrypted, encryption_scheme, nonce) = match vault_key {
        Some(key) => {
            let (encrypted, nonce) = encrypt_password_with_vault_key(&candidate.password, key)?;
            (encrypted, VAULT_ENCRYPTION_WRAPPED_KEY, nonce)
        }
        None => {
            let (encrypted, nonce) = encrypt_password_dpapi(&candidate.password)?;
            (encrypted, VAULT_ENCRYPTION_DPAPI, nonce)
        }
    };

    conn.execute(
        "INSERT INTO vault_entries (id, title, username, encrypted_password, encryption_scheme, encryption_nonce, url, notes, category, is_favorite, auto_type_profile, created_at, updated_at)
         VALUES (?1, ?2, ?3, ?4, ?5, ?6, ?7, ?8, ?9, 0, ?10, ?11, ?11)",
        params![
            id,
            candidate.title,
            candidate.username,
            encrypted,
            encryption_scheme,
            nonce,
            candidate.url,
            candidate.notes,
            candidate.category,
            candidate.auto_type_profile,
            now,
        ],
    )
    .map_err(|e| e.to_string())?;

    Ok(id)
}

fn update_candidate(
    conn: &rusqlite::Connection,
    id: &str,
    candidate: &VaultImportCandidate,
    vault_key: Option<&[u8]>,
) -> Result<(), String> {
    let now = chrono::Utc::now().timestamp_millis();
    let (encrypted, encryption_scheme, nonce) = match vault_key {
        Some(key) => {
            let (encrypted, nonce) = encrypt_password_with_vault_key(&candidate.password, key)?;
            (encrypted, VAULT_ENCRYPTION_WRAPPED_KEY, nonce)
        }
        None => {
            let (encrypted, nonce) = encrypt_password_dpapi(&candidate.password)?;
            (encrypted, VAULT_ENCRYPTION_DPAPI, nonce)
        }
    };

    conn.execute(
        "UPDATE vault_entries
         SET title = ?2,
             username = ?3,
             encrypted_password = ?4,
             encryption_scheme = ?5,
             encryption_nonce = ?6,
             url = ?7,
             notes = ?8,
             category = ?9,
             auto_type_profile = ?10,
             updated_at = ?11
         WHERE id = ?1",
        params![
            id,
            candidate.title,
            candidate.username,
            encrypted,
            encryption_scheme,
            nonce,
            candidate.url,
            candidate.notes,
            candidate.category,
            candidate.auto_type_profile,
            now,
        ],
    )
    .map_err(|e| e.to_string())?;

    Ok(())
}

fn list_entries_internal(db: &Database) -> Result<Vec<VaultEntry>, String> {
    let conn = db.conn.lock().map_err(|e| e.to_string())?;
    let sql = format!(
        "SELECT {} FROM vault_entries ORDER BY is_favorite DESC, title ASC",
        ENTRY_COLUMNS
    );
    let mut stmt = conn.prepare(&sql).map_err(|e| e.to_string())?;
    let rows = stmt
        .query_map([], row_to_entry)
        .map_err(|e| e.to_string())?;
    Ok(rows.filter_map(|r| r.ok()).collect())
}

fn get_entry_internal(
    db: &Database,
    session: &VaultSessionState,
    id: &str,
) -> Result<VaultEntryFull, String> {
    require_unlocked(session, db)?;
    let conn = db.conn.lock().map_err(|e| e.to_string())?;
    let sql = format!(
        "SELECT {}, encrypted_password, encryption_scheme, encryption_nonce FROM vault_entries WHERE id = ?1",
        ENTRY_COLUMNS
    );
    let result = conn
        .query_row(&sql, params![id], row_to_entry_with_secret)
        .map_err(|e| e.to_string())?;
    drop(conn);
    let session_key = if result.2 == VAULT_ENCRYPTION_WRAPPED_KEY {
        Some(session_vault_key(session, db)?)
    } else {
        None
    };
    let password = decrypt_password_value(&result.1, &result.2, &result.3, session_key.as_deref())?;
    Ok(VaultEntryFull {
        entry: result.0,
        password,
    })
}

fn search_entries_internal(db: &Database, query: &str) -> Result<Vec<VaultEntry>, String> {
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
    Ok(rows.filter_map(|r| r.ok()).collect())
}

fn create_entry_internal(
    db: &Database,
    session: &VaultSessionState,
    title: String,
    username: String,
    password: String,
    url: String,
    notes: String,
    category: String,
    auto_type_profile: Option<String>,
) -> Result<VaultEntry, String> {
    require_unlocked(session, db)?;

    let id = {
        let write_key = if has_wrapped_master_key_internal(db)? {
            Some(session_vault_key(session, db)?)
        } else {
            None
        };
        let conn = db.conn.lock().map_err(|e| e.to_string())?;
        insert_candidate(
            &conn,
            &VaultImportCandidate {
                title: title.clone(),
                username: username.clone(),
                password,
                url: url.clone(),
                notes: notes.clone(),
                category: category.clone(),
                auto_type_profile: normalize_auto_type_profile(auto_type_profile.as_deref()),
            },
            write_key.as_deref(),
        )?
    };

    let sql = format!("SELECT {} FROM vault_entries WHERE id = ?1", ENTRY_COLUMNS);
    let conn = db.conn.lock().map_err(|e| e.to_string())?;
    conn.query_row(&sql, params![id], row_to_entry)
        .map_err(|e| e.to_string())
}

fn update_entry_internal(
    db: &Database,
    session: &VaultSessionState,
    id: &str,
    title: String,
    username: String,
    password: String,
    url: String,
    notes: String,
    category: String,
    auto_type_profile: Option<String>,
) -> Result<VaultEntry, String> {
    require_unlocked(session, db)?;

    {
        let write_key = if has_wrapped_master_key_internal(db)? {
            Some(session_vault_key(session, db)?)
        } else {
            None
        };
        let conn = db.conn.lock().map_err(|e| e.to_string())?;
        update_candidate(
            &conn,
            id,
            &VaultImportCandidate {
                title,
                username,
                password,
                url,
                notes,
                category,
                auto_type_profile: normalize_auto_type_profile(auto_type_profile.as_deref()),
            },
            write_key.as_deref(),
        )?;
    }

    let sql = format!("SELECT {} FROM vault_entries WHERE id = ?1", ENTRY_COLUMNS);
    let conn = db.conn.lock().map_err(|e| e.to_string())?;
    conn.query_row(&sql, params![id], row_to_entry)
        .map_err(|e| e.to_string())
}

fn delete_entry_internal(
    db: &Database,
    session: &VaultSessionState,
    id: &str,
) -> Result<(), String> {
    require_unlocked(session, db)?;
    let conn = db.conn.lock().map_err(|e| e.to_string())?;
    conn.execute("DELETE FROM vault_entries WHERE id = ?1", params![id])
        .map_err(|e| e.to_string())?;
    Ok(())
}

fn toggle_favorite_internal(db: &Database, id: &str) -> Result<VaultEntry, String> {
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

fn get_password_internal(
    db: &Database,
    session: &VaultSessionState,
    id: &str,
) -> Result<String, String> {
    require_unlocked(session, db)?;
    let conn = db.conn.lock().map_err(|e| e.to_string())?;
    let (encrypted, encryption_scheme, encryption_nonce): (Vec<u8>, String, Vec<u8>) = conn
        .query_row(
            "SELECT encrypted_password, encryption_scheme, encryption_nonce FROM vault_entries WHERE id = ?1",
            params![id],
            |row| Ok((row.get(0)?, row.get(1)?, row.get(2)?)),
        )
        .map_err(|e| e.to_string())?;
    drop(conn);
    let session_key = if encryption_scheme == VAULT_ENCRYPTION_WRAPPED_KEY {
        Some(session_vault_key(session, db)?)
    } else {
        None
    };
    decrypt_password_value(
        &encrypted,
        &encryption_scheme,
        &encryption_nonce,
        session_key.as_deref(),
    )
}

fn import_candidates(
    db: &Database,
    session: &VaultSessionState,
    source: &str,
    candidates: Vec<VaultImportCandidate>,
    strategy: VaultImportStrategy,
) -> Result<VaultImportSummary, String> {
    require_unlocked(session, db)?;

    let write_key = if has_wrapped_master_key_internal(db)? {
        Some(session_vault_key(session, db)?)
    } else {
        None
    };
    let mut conn = db.conn.lock().map_err(|e| e.to_string())?;
    let tx = conn.transaction().map_err(|e| e.to_string())?;
    let mut summary = VaultImportSummary {
        source: source.to_string(),
        strategy,
        processed: 0,
        created: 0,
        updated: 0,
        kept_both: 0,
        skipped_duplicates: 0,
        skipped_conflicts: 0,
        duplicate_samples: Vec::new(),
        conflict_samples: Vec::new(),
    };

    for candidate in candidates {
        summary.processed += 1;
        let label = sample_label(&candidate.title, &candidate.username, &candidate.url);

        match find_existing_entry(&tx, &candidate, write_key.as_deref())? {
            None => {
                let _ = insert_candidate(&tx, &candidate, write_key.as_deref())?;
                summary.created += 1;
            }
            Some((_existing_id, existing)) if entries_match(&existing, &candidate) => {
                summary.skipped_duplicates += 1;
                if summary.duplicate_samples.len() < 5 {
                    summary.duplicate_samples.push(label);
                }
            }
            Some((existing_id, _existing)) => {
                if summary.conflict_samples.len() < 5 {
                    summary.conflict_samples.push(label.clone());
                }

                match strategy {
                    VaultImportStrategy::SkipConflicts => {
                        summary.skipped_conflicts += 1;
                    }
                    VaultImportStrategy::UpdateExisting => {
                        update_candidate(&tx, &existing_id, &candidate, write_key.as_deref())?;
                        summary.updated += 1;
                    }
                    VaultImportStrategy::KeepBoth => {
                        let _ = insert_candidate(&tx, &candidate, write_key.as_deref())?;
                        summary.created += 1;
                        summary.kept_both += 1;
                    }
                }
            }
        }
    }

    tx.commit().map_err(|e| e.to_string())?;
    Ok(summary)
}

// ────────────────────────────────────────────────────────
// Master Password Commands
// ────────────────────────────────────────────────────────

/// Check if a master password has been configured
#[tauri::command]
pub fn vault_has_master_password(db: Db<'_>) -> Result<bool, String> {
    has_master_password_internal(&db)
}

fn set_master_password_internal(
    db: &Database,
    session: &VaultSessionState,
    password: String,
) -> Result<(), String> {
    use argon2::{password_hash::SaltString, Argon2, PasswordHasher};

    if password.len() < 4 {
        return Err("Master password must be at least 4 characters.".to_string());
    }

    let salt = SaltString::generate(&mut rand::thread_rng());
    let argon2 = Argon2::default();
    let hash = argon2
        .hash_password(password.as_bytes(), &salt)
        .map_err(|e| format!("Failed to hash password: {}", e))?
        .to_string();

    let has_existing_master_password = has_master_password_internal(db)?;
    let existing_key = if has_existing_master_password {
        require_unlocked(session, db)?;
        Some(session_vault_key(session, db)?)
    } else {
        None
    };

    let vault_key = ensure_wrapped_key_initialized(db, &password, existing_key.as_deref())?;
    let conn = db.conn.lock().map_err(|e| e.to_string())?;
    set_vault_config_value(&conn, VAULT_CONFIG_MASTER_PASSWORD_HASH, &hash)?;
    drop(conn);

    // Auto-unlock after setting / rewrapping
    let mut s = session.lock().map_err(|e| e.to_string())?;
    s.unlocked = true;
    s.unlock_time = Some(Instant::now());
    s.vault_key = Some(vault_key);

    Ok(())
}

fn unlock_internal(
    db: &Database,
    session: &VaultSessionState,
    password: String,
) -> Result<bool, String> {
    use argon2::{Argon2, PasswordHash, PasswordVerifier};

    let conn = db.conn.lock().map_err(|e| e.to_string())?;
    let stored_hash = get_vault_config_value(&conn, VAULT_CONFIG_MASTER_PASSWORD_HASH)?
        .ok_or_else(|| "No master password configured.".to_string())?;

    let parsed =
        PasswordHash::new(&stored_hash).map_err(|e| format!("Corrupted password hash: {}", e))?;

    let argon2 = Argon2::default();
    if argon2.verify_password(password.as_bytes(), &parsed).is_ok() {
        drop(conn);
        let vault_key = ensure_wrapped_key_initialized(db, &password, None)?;
        let mut s = session.lock().map_err(|e| e.to_string())?;
        s.unlocked = true;
        s.unlock_time = Some(Instant::now());
        s.vault_key = Some(vault_key);
        Ok(true)
    } else {
        Ok(false)
    }
}

fn hardening_status_internal(db: &Database) -> Result<VaultHardeningStatus, String> {
    let conn = db.conn.lock().map_err(|e| e.to_string())?;
    let has_master_password = has_vault_config_value(&conn, VAULT_CONFIG_MASTER_PASSWORD_HASH)?;
    let wrapped_key_active = has_vault_config_value(&conn, VAULT_CONFIG_WRAPPED_MASTER_KEY)?;
    let (total_entries, protected_entries, legacy_entries) = count_vault_entries_by_scheme(&conn)?;
    let mode = if wrapped_key_active {
        "wrapped_master_key"
    } else if has_master_password {
        "session_gate_only"
    } else {
        "dpapi_only"
    };

    Ok(VaultHardeningStatus {
        mode: mode.to_string(),
        has_master_password,
        wrapped_key_active,
        total_entries,
        protected_entries,
        legacy_entries,
    })
}

/// Set up master password for the first time (or change it)
#[tauri::command]
pub fn vault_set_master_password(
    db: Db<'_>,
    session: State<'_, VaultSessionState>,
    password: String,
) -> Result<(), String> {
    set_master_password_internal(&db, &session, password)
}

/// Unlock vault with master password
#[tauri::command]
pub fn vault_unlock(
    db: Db<'_>,
    session: State<'_, VaultSessionState>,
    password: String,
) -> Result<bool, String> {
    unlock_internal(&db, &session, password)
}

/// Lock the vault manually
#[tauri::command]
pub fn vault_lock(session: State<'_, VaultSessionState>) -> Result<(), String> {
    let mut s = session.lock().map_err(|e| e.to_string())?;
    s.clear();
    Ok(())
}

/// Check if vault is currently unlocked
#[tauri::command]
pub fn vault_is_unlocked(
    db: Db<'_>,
    session: State<'_, VaultSessionState>,
) -> Result<bool, String> {
    // If no master password set, always "unlocked"
    if !has_master_password_internal(&db)? {
        return Ok(true);
    }
    let hardening_active = has_wrapped_master_key_internal(&db)?;
    let mut s = session.lock().map_err(|e| e.to_string())?;
    let unlocked = s.is_unlocked();
    if !unlocked {
        return Ok(false);
    }
    if hardening_active && s.vault_key.is_none() {
        s.clear();
        return Ok(false);
    }
    Ok(true)
}

#[tauri::command]
pub fn vault_hardening_status(db: Db<'_>) -> Result<VaultHardeningStatus, String> {
    hardening_status_internal(&db)
}

/// Secure copy: decrypt password → clipboard → auto-clear after 10s
#[tauri::command]
pub fn vault_copy_password(
    db: Db<'_>,
    session: State<'_, VaultSessionState>,
    id: String,
) -> Result<serde_json::Value, String> {
    let password = get_password_internal(&db, &session, &id)?;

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
pub fn vault_list(db: Db<'_>) -> Result<Vec<VaultEntry>, String> {
    list_entries_internal(&db)
}

/// Get a single vault entry WITH decrypted password
#[tauri::command]
pub fn vault_get(
    db: Db<'_>,
    session: State<'_, VaultSessionState>,
    id: String,
) -> Result<VaultEntryFull, String> {
    get_entry_internal(&db, &session, &id)
}

/// Search vault entries by title, username, or URL
#[tauri::command]
pub fn vault_search(db: Db<'_>, query: String) -> Result<Vec<VaultEntry>, String> {
    search_entries_internal(&db, &query)
}

/// Create a new vault entry
#[tauri::command]
pub fn vault_create(
    db: Db<'_>,
    session: State<'_, VaultSessionState>,
    title: String,
    username: String,
    password: String,
    url: String,
    notes: String,
    category: String,
    auto_type_profile: Option<String>,
) -> Result<VaultEntry, String> {
    create_entry_internal(
        &db,
        &session,
        title,
        username,
        password,
        url,
        notes,
        category,
        auto_type_profile,
    )
}

/// Update an existing vault entry
#[tauri::command]
pub fn vault_update(
    db: Db<'_>,
    session: State<'_, VaultSessionState>,
    id: String,
    title: String,
    username: String,
    password: String,
    url: String,
    notes: String,
    category: String,
    auto_type_profile: Option<String>,
) -> Result<VaultEntry, String> {
    update_entry_internal(
        &db,
        &session,
        &id,
        title,
        username,
        password,
        url,
        notes,
        category,
        auto_type_profile,
    )
}

/// Delete a vault entry
#[tauri::command]
pub fn vault_delete(
    db: Db<'_>,
    session: State<'_, VaultSessionState>,
    id: String,
) -> Result<(), String> {
    delete_entry_internal(&db, &session, &id)
}

/// Toggle favorite
#[tauri::command]
pub fn vault_toggle_favorite(db: Db<'_>, id: String) -> Result<VaultEntry, String> {
    toggle_favorite_internal(&db, &id)
}

/// Copy decrypted password to clipboard (returns password for frontend to put in clipboard)
#[tauri::command]
pub fn vault_get_password(
    db: Db<'_>,
    session: State<'_, VaultSessionState>,
    id: String,
) -> Result<String, String> {
    get_password_internal(&db, &session, &id)
}

/// Import from Chrome Password CSV
/// Expected format: name,url,username,password (first row = header)
#[tauri::command]
pub fn vault_import_csv(
    db: Db<'_>,
    session: State<'_, VaultSessionState>,
    csv_content: String,
    strategy: Option<VaultImportStrategy>,
) -> Result<VaultImportSummary, String> {
    let mut candidates = Vec::new();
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

        candidates.push(VaultImportCandidate {
            title,
            username,
            password,
            url,
            notes: String::new(),
            category: "login".to_string(),
            auto_type_profile: DEFAULT_AUTO_TYPE_PROFILE.to_string(),
        });
    }

    import_candidates(
        &db,
        &session,
        "chrome_csv",
        candidates,
        strategy.unwrap_or_default(),
    )
}

/// Import from Bitwarden JSON export
#[tauri::command]
pub fn vault_import_bitwarden(
    db: Db<'_>,
    session: State<'_, VaultSessionState>,
    json_content: String,
    strategy: Option<VaultImportStrategy>,
) -> Result<VaultImportSummary, String> {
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
    let mut candidates = Vec::new();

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

        candidates.push(VaultImportCandidate {
            title,
            username,
            password,
            url,
            notes,
            category: "login".to_string(),
            auto_type_profile: DEFAULT_AUTO_TYPE_PROFILE.to_string(),
        });
    }

    import_candidates(
        &db,
        &session,
        "bitwarden_json",
        candidates,
        strategy.unwrap_or_default(),
    )
}

/// Generate a random password (16 chars, letters+digits+symbols)
#[tauri::command]
pub fn vault_generate_password() -> String {
    use rand::Rng;
    const CHARSET: &[u8] =
        b"ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789!@#$%^&*-_=+";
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

fn extract_suggestion_keywords(window_title: &str) -> Vec<String> {
    const STOPWORDS: &[&str] = &[
        "and", "the", "with", "page", "tab", "window", "browser", "private", "login", "signin",
        "sign", "account", "secure", "chrome", "firefox", "edge", "brave", "opera", "vivaldi",
        "clipnova", "notepad", "visual", "studio", "code",
    ];

    let mut seen = HashSet::new();
    window_title
        .to_lowercase()
        .split(|c: char| !c.is_alphanumeric())
        .filter(|token| token.len() >= 3)
        .filter(|token| !token.chars().all(|ch| ch.is_ascii_digit()))
        .filter(|token| !STOPWORDS.contains(token))
        .filter_map(|token| {
            let item = token.to_string();
            if seen.insert(item.clone()) {
                Some(item)
            } else {
                None
            }
        })
        .collect()
}

fn suggestion_reason(field: &str, keyword: &str, weight: i32) -> VaultSuggestionReason {
    VaultSuggestionReason {
        field: field.to_string(),
        keyword: keyword.to_string(),
        weight,
    }
}

fn score_vault_entry(entry: VaultEntry, keywords: &[String]) -> Option<VaultSuggestedEntry> {
    let title = entry.title.to_lowercase();
    let url = entry.url.to_lowercase();
    let username = entry.username.to_lowercase();
    let notes = entry.notes.to_lowercase();

    let mut score = 0;
    let mut matched_keywords = Vec::new();
    let mut reasons = Vec::new();

    for keyword in keywords {
        let mut matched_this_keyword = false;

        if !title.is_empty() && title.contains(keyword) {
            score += 7;
            reasons.push(suggestion_reason("title", keyword, 7));
            matched_this_keyword = true;
        }
        if !url.is_empty() && url.contains(keyword) {
            score += 6;
            reasons.push(suggestion_reason("url", keyword, 6));
            matched_this_keyword = true;
        }
        if !username.is_empty() && username.contains(keyword) {
            score += 4;
            reasons.push(suggestion_reason("username", keyword, 4));
            matched_this_keyword = true;
        }
        if !notes.is_empty() && notes.contains(keyword) {
            score += 2;
            reasons.push(suggestion_reason("notes", keyword, 2));
            matched_this_keyword = true;
        }

        if matched_this_keyword {
            matched_keywords.push(keyword.clone());
        }
    }

    if matched_keywords.is_empty() {
        return None;
    }

    if entry.is_favorite {
        score += 3;
        reasons.push(suggestion_reason("favorite", "", 3));
    }

    let now = chrono::Utc::now().timestamp_millis();
    if now.saturating_sub(entry.updated_at) <= 1000 * 60 * 60 * 24 * 30 {
        score += 1;
        reasons.push(suggestion_reason("recent", "", 1));
    }

    reasons.sort_by(|left, right| right.weight.cmp(&left.weight));
    reasons.truncate(4);

    Some(VaultSuggestedEntry {
        entry,
        score,
        matched_keywords,
        reasons,
    })
}

fn strip_process_name(process_name: &str) -> String {
    process_name
        .trim()
        .trim_end_matches(".exe")
        .trim_end_matches(".EXE")
        .replace('_', " ")
        .replace('-', " ")
}

fn capitalize_word(word: &str) -> String {
    let mut chars = word.chars();
    match chars.next() {
        Some(first) => {
            let mut result = String::new();
            result.extend(first.to_uppercase());
            result.push_str(chars.as_str());
            result
        }
        None => String::new(),
    }
}

fn title_case_slug(value: &str) -> String {
    value
        .split(|c| c == '-' || c == '_' || c == ' ')
        .filter(|part| !part.is_empty())
        .map(capitalize_word)
        .collect::<Vec<_>>()
        .join(" ")
}

fn simplify_window_title(window_title: &str) -> Option<String> {
    const GENERIC_SEGMENTS: &[&str] = &[
        "login",
        "sign in",
        "sign-in",
        "account",
        "browser",
        "google chrome",
        "mozilla firefox",
        "microsoft edge",
        "brave",
        "opera",
    ];

    window_title
        .split(['—', '-', '|', '•'])
        .map(str::trim)
        .filter(|part| !part.is_empty())
        .find(|part| {
            let normalized = part.to_lowercase();
            !GENERIC_SEGMENTS.contains(&normalized.as_str())
        })
        .map(|part| part.to_string())
}

fn host_from_url(url: &str) -> Option<String> {
    let without_scheme = url.split("://").nth(1).unwrap_or(url);
    let host = without_scheme.split('/').next().unwrap_or("").trim();
    let host = host.trim_start_matches("www.");
    if host.is_empty() {
        None
    } else {
        Some(host.to_string())
    }
}

fn derive_suggested_title(
    source_app: Option<&str>,
    source_title: Option<&str>,
    source_url: Option<&str>,
) -> String {
    if let Some(url) = source_url {
        if let Some(host) = host_from_url(url) {
            let label = host.split('.').next().unwrap_or(host.as_str());
            let pretty = title_case_slug(label);
            if !pretty.is_empty() {
                return pretty;
            }
        }
    }

    if let Some(title) = source_title.and_then(simplify_window_title) {
        if !title.is_empty() {
            return title;
        }
    }

    let process_label = source_app
        .map(strip_process_name)
        .filter(|value| !value.trim().is_empty())
        .unwrap_or_default();

    if !process_label.is_empty() {
        return title_case_slug(&process_label);
    }

    "Detected Password".to_string()
}

pub fn build_detected_password_payload(
    password: &str,
    detected_at: i64,
    source_app: Option<&str>,
    source_title: Option<&str>,
    source_url: Option<&str>,
    clip_id: Option<&str>,
) -> VaultDetectedPasswordPayload {
    VaultDetectedPasswordPayload {
        clip_id: clip_id.map(|value| value.to_string()),
        password: password.to_string(),
        source_app: source_app.map(|value| value.to_string()),
        source_title: source_title.map(|value| value.to_string()),
        source_url: source_url.map(|value| value.to_string()),
        suggested_title: derive_suggested_title(source_app, source_title, source_url),
        detected_at,
    }
}

#[derive(Debug, Clone, Copy)]
struct SecretCandidateAnalysis {
    len: usize,
    class_count: usize,
    unique_chars: usize,
    has_special: bool,
    looks_like_token: bool,
    strong_password: bool,
    medium_password: bool,
}

fn detected_secret_cache() -> &'static Mutex<HashMap<String, i64>> {
    DETECTED_SECRET_CACHE.get_or_init(|| Mutex::new(HashMap::new()))
}

fn cache_detected_secret(text: &str, detected_at: i64) -> bool {
    let mut hasher = Sha256::new();
    hasher.update(text.as_bytes());
    let hash = hex::encode(hasher.finalize());

    let Ok(mut cache) = detected_secret_cache().lock() else {
        return true;
    };

    cache.retain(|_, ts| detected_at.saturating_sub(*ts) <= VAULT_DETECTION_DEDUP_MS);
    if cache
        .get(&hash)
        .is_some_and(|previous| detected_at.saturating_sub(*previous) < VAULT_DETECTION_DEDUP_MS)
    {
        return false;
    }

    if cache.len() >= VAULT_DETECTION_CACHE_LIMIT {
        if let Some(oldest_key) = cache
            .iter()
            .min_by_key(|(_, ts)| *ts)
            .map(|(key, _)| key.clone())
        {
            cache.remove(&oldest_key);
        }
    }

    cache.insert(hash, detected_at);
    true
}

fn looks_like_structured_numeric_value(text: &str) -> bool {
    let mut digits = 0;
    let mut separators = 0;

    for ch in text.chars() {
        if ch.is_ascii_digit() {
            digits += 1;
        } else if matches!(ch, '-' | '/' | '.' | ':' | ' ' | 'T' | 'Z' | '+') {
            separators += 1;
        } else {
            return false;
        }
    }

    digits >= 4 && separators > 0
}

fn looks_like_uuid(text: &str) -> bool {
    if text.len() != 36 {
        return false;
    }

    text.chars().enumerate().all(|(idx, ch)| match idx {
        8 | 13 | 18 | 23 => ch == '-',
        _ => ch.is_ascii_hexdigit(),
    })
}

fn looks_like_semver(text: &str) -> bool {
    let normalized = text
        .trim()
        .trim_start_matches('v')
        .split(['-', '+'])
        .next()
        .unwrap_or("");
    let parts: Vec<&str> = normalized.split('.').collect();
    if !(2..=4).contains(&parts.len()) {
        return false;
    }
    parts.iter().all(|part| !part.is_empty() && part.chars().all(|ch| ch.is_ascii_digit()))
}

fn looks_like_hex_color(text: &str) -> bool {
    let trimmed = text.trim();
    if !trimmed.starts_with('#') {
        return false;
    }

    let normalized = trimmed.trim_start_matches('#');
    matches!(normalized.len(), 3 | 6 | 8) && normalized.chars().all(|ch| ch.is_ascii_hexdigit())
}

fn looks_like_sentence(text: &str) -> bool {
    let words: Vec<&str> = text
        .split_whitespace()
        .filter(|word| word.chars().any(|ch| ch.is_alphabetic()))
        .collect();
    words.len() >= 3
}

fn looks_like_known_secret(text: &str) -> bool {
    let lower = text.to_ascii_lowercase();
    let prefixes = [
        "sk-",
        "sk_live_",
        "sk_test_",
        "ghp_",
        "gho_",
        "ghu_",
        "ghs_",
        "ghr_",
        "glpat-",
        "xoxb-",
        "xoxp-",
        "xoxo-",
        "anthropic-",
        "gsk_",
        "hf_",
        "npm_",
        "pypi-",
        "sbp_",
        "pk_live_",
        "pk_test_",
        "ya29.",
    ];
    if prefixes.iter().any(|prefix| lower.starts_with(prefix)) {
        return true;
    }

    if text.starts_with("AKIA") || text.starts_with("ASIA") {
        return true;
    }

    let jwt_parts: Vec<&str> = text.split('.').collect();
    if jwt_parts.len() == 3
        && jwt_parts.iter().all(|part| {
            part.len() >= 6
                && part
                    .chars()
                    .all(|ch| ch.is_ascii_alphanumeric() || matches!(ch, '-' | '_'))
        })
    {
        return true;
    }

    if text.len() >= 32 && text.chars().all(|ch| ch.is_ascii_hexdigit()) {
        return true;
    }

    if text.len() >= 24
        && text
            .chars()
            .all(|ch| ch.is_ascii_alphanumeric() || matches!(ch, '-' | '_' | '=' | '.'))
    {
        let has_upper = text.chars().any(|ch| ch.is_ascii_uppercase());
        let has_lower = text.chars().any(|ch| ch.is_ascii_lowercase());
        let has_digit = text.chars().any(|ch| ch.is_ascii_digit());
        if [has_upper, has_lower, has_digit]
            .iter()
            .filter(|&&item| item)
            .count()
            >= 2
        {
            return true;
        }
    }

    false
}

fn analyze_secret_candidate(text: &str) -> Option<SecretCandidateAnalysis> {
    let trimmed = text.trim();
    let len = trimmed.len();

    if !(8..=128).contains(&len) {
        return None;
    }

    if trimmed.contains(['\n', '\r', '\t']) {
        return None;
    }

    if trimmed.starts_with("http://")
        || trimmed.starts_with("https://")
        || trimmed.contains("://")
        || (trimmed.contains('@') && trimmed.contains('.'))
        || trimmed.starts_with('/')
        || (trimmed.len() > 2 && trimmed.chars().nth(1) == Some(':'))
    {
        return None;
    }

    if looks_like_structured_numeric_value(trimmed)
        || looks_like_uuid(trimmed)
        || looks_like_semver(trimmed)
        || looks_like_hex_color(trimmed)
        || looks_like_sentence(trimmed)
    {
        return None;
    }

    let whitespace_count = trimmed.chars().filter(|ch| ch.is_whitespace()).count();
    if whitespace_count > 1 || (whitespace_count == 1 && len > 24) {
        return None;
    }

    let has_upper = trimmed.chars().any(|ch| ch.is_uppercase());
    let has_lower = trimmed.chars().any(|ch| ch.is_lowercase());
    let has_digit = trimmed.chars().any(|ch| ch.is_ascii_digit());
    let has_special = trimmed
        .chars()
        .any(|ch| !ch.is_alphanumeric() && !ch.is_whitespace());
    let class_count = [has_upper, has_lower, has_digit, has_special]
        .iter()
        .filter(|&&value| value)
        .count();
    let unique_chars = trimmed.chars().collect::<HashSet<_>>().len();

    if !has_special && !has_digit {
        return None;
    }

    let looks_like_token = looks_like_known_secret(trimmed);
    let strong_password =
        has_special && class_count >= 3 && len >= 10 && unique_chars >= 6;
    let medium_password = class_count >= 3 && len >= 8 && unique_chars >= 5;

    if !(looks_like_token || strong_password || medium_password) {
        return None;
    }

    Some(SecretCandidateAnalysis {
        len,
        class_count,
        unique_chars,
        has_special,
        looks_like_token,
        strong_password,
        medium_password,
    })
}

fn combined_context_text(
    source_app: Option<&str>,
    source_title: Option<&str>,
    source_url: Option<&str>,
) -> String {
    [source_app, source_title, source_url]
        .into_iter()
        .flatten()
        .map(|value| value.to_ascii_lowercase())
        .collect::<Vec<_>>()
        .join(" | ")
}

fn has_auth_context(source_app: Option<&str>, source_title: Option<&str>, source_url: Option<&str>) -> bool {
    const AUTH_HINTS: &[&str] = &[
        "login",
        "log in",
        "signin",
        "sign in",
        "auth",
        "oauth",
        "password",
        "passkey",
        "credential",
        "credentials",
        "account",
        "session",
        "unlock",
        "vault",
        "2fa",
        "otp",
        "reset-password",
        "reset password",
    ];

    let context = combined_context_text(source_app, source_title, source_url);
    AUTH_HINTS.iter().any(|hint| context.contains(hint))
}

fn is_code_like_context(
    source_app: Option<&str>,
    source_title: Option<&str>,
    source_url: Option<&str>,
) -> bool {
    const CODE_HINTS: &[&str] = &[
        "codex",
        "visual studio code",
        "code.exe",
        "cursor",
        "terminal",
        "powershell",
        "cmd.exe",
        "command prompt",
        "bash",
        "notepad",
        "webstorm",
        "intellij",
        "pycharm",
        "rider",
        "developer tools",
    ];

    let context = combined_context_text(source_app, source_title, source_url);
    CODE_HINTS.iter().any(|hint| context.contains(hint))
}

pub fn should_prompt_for_detected_password(
    text: &str,
    detected_at: i64,
    source_app: Option<&str>,
    source_title: Option<&str>,
    source_url: Option<&str>,
) -> bool {
    let Some(analysis) = analyze_secret_candidate(text) else {
        return false;
    };

    let auth_context = has_auth_context(source_app, source_title, source_url);
    let code_like_context = is_code_like_context(source_app, source_title, source_url);
    let looks_like_strong_secret = analysis.looks_like_token
        || analysis.strong_password
        || (analysis.has_special && analysis.class_count >= 4 && analysis.len >= 9)
        || (analysis.unique_chars >= 10 && analysis.len >= 16 && analysis.class_count >= 3);

    if code_like_context && !looks_like_strong_secret {
        return false;
    }

    if !(looks_like_strong_secret || (analysis.medium_password && auth_context)) {
        return false;
    }

    cache_detected_secret(text.trim(), detected_at)
}

/// Get the active window title and suggest matching vault entries
/// Matches against title, url, username, and notes fields, then explains why.
#[tauri::command]
pub fn vault_suggest(db: Db<'_>) -> Result<VaultSuggestionResult, String> {
    let window_title = crate::clipboard::get_foreground_window_title().unwrap_or_default();
    let keywords = extract_suggestion_keywords(&window_title);

    if window_title.is_empty() || keywords.is_empty() {
        return Ok(VaultSuggestionResult {
            window_title,
            keywords,
            entries: Vec::new(),
        });
    }

    let conn = db.conn.lock().map_err(|e| e.to_string())?;
    let sql = format!(
        "SELECT {} FROM vault_entries ORDER BY is_favorite DESC, updated_at DESC",
        ENTRY_COLUMNS
    );
    let mut stmt = conn.prepare(&sql).map_err(|e| e.to_string())?;
    let all_rows = stmt
        .query_map([], row_to_entry)
        .map_err(|e| e.to_string())?;
    let mut scored: Vec<VaultSuggestedEntry> = all_rows
        .filter_map(|row| row.ok())
        .filter_map(|entry| score_vault_entry(entry, &keywords))
        .collect();

    scored.sort_by(|left, right| {
        right
            .score
            .cmp(&left.score)
            .then_with(|| right.entry.is_favorite.cmp(&left.entry.is_favorite))
            .then_with(|| right.entry.updated_at.cmp(&left.entry.updated_at))
    });
    scored.truncate(5);

    Ok(VaultSuggestionResult {
        window_title,
        keywords,
        entries: scored,
    })
}

#[derive(Debug, Clone, PartialEq, Eq)]
enum AutoTypeClipboardSlot {
    Username,
    Password,
}

#[derive(Debug, Clone, PartialEq, Eq)]
enum AutoTypeStep {
    SetClipboard(AutoTypeClipboardSlot),
    Paste,
    Tab,
    Enter,
    Delay(u64),
}

fn auto_type_requires_username(profile: &str) -> bool {
    matches!(
        normalize_auto_type_profile(Some(profile)).as_str(),
        "username_tab_password"
            | "email_tab_password"
            | "username_tab_tab_password"
            | "username_enter_password"
            | "username_only"
    )
}

fn build_auto_type_steps(profile: &str) -> Vec<AutoTypeStep> {
    match normalize_auto_type_profile(Some(profile)).as_str() {
        "password_only" => vec![
            AutoTypeStep::SetClipboard(AutoTypeClipboardSlot::Password),
            AutoTypeStep::Delay(120),
            AutoTypeStep::Paste,
        ],
        "username_only" => vec![
            AutoTypeStep::SetClipboard(AutoTypeClipboardSlot::Username),
            AutoTypeStep::Delay(120),
            AutoTypeStep::Paste,
        ],
        "password_enter" => vec![
            AutoTypeStep::SetClipboard(AutoTypeClipboardSlot::Password),
            AutoTypeStep::Delay(120),
            AutoTypeStep::Paste,
            AutoTypeStep::Delay(120),
            AutoTypeStep::Enter,
        ],
        "username_tab_tab_password" => vec![
            AutoTypeStep::SetClipboard(AutoTypeClipboardSlot::Username),
            AutoTypeStep::Delay(200),
            AutoTypeStep::Paste,
            AutoTypeStep::Delay(150),
            AutoTypeStep::Tab,
            AutoTypeStep::Delay(80),
            AutoTypeStep::Tab,
            AutoTypeStep::Delay(150),
            AutoTypeStep::SetClipboard(AutoTypeClipboardSlot::Password),
            AutoTypeStep::Delay(100),
            AutoTypeStep::Paste,
        ],
        "username_enter_password" => vec![
            AutoTypeStep::SetClipboard(AutoTypeClipboardSlot::Username),
            AutoTypeStep::Delay(200),
            AutoTypeStep::Paste,
            AutoTypeStep::Delay(180),
            AutoTypeStep::Enter,
            AutoTypeStep::Delay(950),
            AutoTypeStep::SetClipboard(AutoTypeClipboardSlot::Password),
            AutoTypeStep::Delay(120),
            AutoTypeStep::Paste,
        ],
        "email_tab_password" | "username_tab_password" | _ => vec![
            AutoTypeStep::SetClipboard(AutoTypeClipboardSlot::Username),
            AutoTypeStep::Delay(200),
            AutoTypeStep::Paste,
            AutoTypeStep::Delay(150),
            AutoTypeStep::Tab,
            AutoTypeStep::Delay(150),
            AutoTypeStep::SetClipboard(AutoTypeClipboardSlot::Password),
            AutoTypeStep::Delay(100),
            AutoTypeStep::Paste,
        ],
    }
}

fn execute_auto_type_steps<CF, SC, PS, TB, EN>(
    steps: &[AutoTypeStep],
    username: &str,
    password: &str,
    mut check_focus: CF,
    mut set_clipboard: SC,
    mut paste: PS,
    mut tab: TB,
    mut enter: EN,
) -> Result<(), String>
where
    CF: FnMut() -> Result<(), String>,
    SC: FnMut(&str) -> Result<(), String>,
    PS: FnMut() -> Result<(), String>,
    TB: FnMut() -> Result<(), String>,
    EN: FnMut() -> Result<(), String>,
{
    for step in steps {
        match step {
            AutoTypeStep::Delay(ms) => std::thread::sleep(std::time::Duration::from_millis(*ms)),
            AutoTypeStep::SetClipboard(slot) => {
                check_focus()?;
                let value = match slot {
                    AutoTypeClipboardSlot::Username => username,
                    AutoTypeClipboardSlot::Password => password,
                };
                set_clipboard(value)?;
            }
            AutoTypeStep::Paste => {
                check_focus()?;
                paste()?;
            }
            AutoTypeStep::Tab => {
                check_focus()?;
                tab()?;
            }
            AutoTypeStep::Enter => {
                check_focus()?;
                enter()?;
            }
        }
    }

    Ok(())
}

/// Auto-type credentials using a per-entry template/profile.
#[tauri::command]
pub fn vault_auto_type(
    db: Db<'_>,
    session: State<'_, VaultSessionState>,
    id: String,
) -> Result<String, String> {
    require_unlocked(&session, &db)?;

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

    let conn = db.conn.lock().map_err(|e| e.to_string())?;
    let sql = format!(
        "SELECT {}, encrypted_password, encryption_scheme, encryption_nonce FROM vault_entries WHERE id = ?1",
        ENTRY_COLUMNS
    );
    let result = conn
        .query_row(&sql, params![id], row_to_entry_with_secret)
        .map_err(|e| e.to_string())?;
    drop(conn);
    let session_key = if result.2 == VAULT_ENCRYPTION_WRAPPED_KEY {
        Some(session_vault_key(&session, &db)?)
    } else {
        None
    };
    let entry = result.0;
    let password = decrypt_password_value(&result.1, &result.2, &result.3, session_key.as_deref())?;

    let profile = normalize_auto_type_profile(Some(&entry.auto_type_profile));
    if auto_type_requires_username(&profile) && entry.username.trim().is_empty() {
        return Err(
            "Auto-fill template requires a username/email, but this entry has no username."
                .to_string(),
        );
    }
    if password.trim().is_empty() {
        return Err("This entry does not have a password to auto-fill.".to_string());
    }

    let pinned_hwnd = crate::clipboard::get_foreground_hwnd();
    let check_focus = || -> Result<(), String> {
        let current = crate::clipboard::get_foreground_hwnd();
        if current != pinned_hwnd {
            Err("Auto-type aborted: target window lost focus".to_string())
        } else {
            Ok(())
        }
    };

    let steps = build_auto_type_steps(&profile);
    execute_auto_type_steps(
        &steps,
        &entry.username,
        &password,
        check_focus,
        |value| {
            let mut clipboard = arboard::Clipboard::new().map_err(|e| e.to_string())?;
            clipboard.set_text(value).map_err(|e| e.to_string())
        },
        || {
            crate::quick_paste_window::simulate_paste();
            Ok(())
        },
        || {
            simulate_tab();
            Ok(())
        },
        || {
            simulate_enter();
            Ok(())
        },
    )?;

    std::thread::spawn(|| {
        std::thread::sleep(std::time::Duration::from_secs(5));
        if let Ok(mut clipboard) = arboard::Clipboard::new() {
            let _ = clipboard.set_text("");
        }
    });

    Ok(format!(
        "Auto-typed credentials for {} using {}",
        entry.title, profile
    ))
}

#[cfg(target_os = "windows")]
fn simulate_keypress(vk: u16) {
    const INPUT_KEYBOARD: u32 = 1;
    const KEYEVENTF_KEYUP: u32 = 0x0002;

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
            ki: KEYBDINPUT {
                w_vk: vk,
                w_scan: 0,
                dw_flags: 0,
                time: 0,
                dw_extra_info: 0,
            },
            _padding: [0u8; 8],
        },
        INPUT {
            input_type: INPUT_KEYBOARD,
            ki: KEYBDINPUT {
                w_vk: vk,
                w_scan: 0,
                dw_flags: KEYEVENTF_KEYUP,
                time: 0,
                dw_extra_info: 0,
            },
            _padding: [0u8; 8],
        },
    ];

    unsafe {
        SendInput(2, inputs.as_ptr(), std::mem::size_of::<INPUT>() as i32);
    }
}

#[cfg(not(target_os = "windows"))]
fn simulate_keypress(_vk: u16) {}

fn simulate_tab() {
    simulate_keypress(0x09);
}

fn simulate_enter() {
    simulate_keypress(0x0D);
}

/// Detect if clipboard text looks like a password
/// Returns true if the text matches password-like patterns
#[tauri::command]
pub fn vault_detect_password(text: String) -> bool {
    is_password_like(&text)
}

/// Heuristic: detect if a string looks like a password
pub fn is_password_like(text: &str) -> bool {
    analyze_secret_candidate(text).is_some()
}

#[cfg(test)]
mod tests {
    use super::*;
    use argon2::{password_hash::SaltString, Argon2, PasswordHasher};
    use std::cell::RefCell;

    fn temp_db() -> Database {
        let dir = tempfile::tempdir().unwrap();
        Database::new(dir.path().to_path_buf()).unwrap()
    }

    fn temp_session() -> VaultSessionState {
        Mutex::new(VaultSession::new())
    }

    fn clear_detected_secret_cache_for_tests() {
        if let Some(cache) = DETECTED_SECRET_CACHE.get() {
            if let Ok(mut guard) = cache.lock() {
                guard.clear();
            }
        }
    }

    fn candidate(title: &str, username: &str, password: &str, url: &str) -> VaultImportCandidate {
        VaultImportCandidate {
            title: title.to_string(),
            username: username.to_string(),
            password: password.to_string(),
            url: url.to_string(),
            notes: String::new(),
            category: "login".to_string(),
            auto_type_profile: DEFAULT_AUTO_TYPE_PROFILE.to_string(),
        }
    }

    fn hash_master_password(password: &str) -> String {
        let salt = SaltString::generate(&mut rand::thread_rng());
        Argon2::default()
            .hash_password(password.as_bytes(), &salt)
            .unwrap()
            .to_string()
    }

    fn entry_encryption_meta(db: &Database, id: &str) -> (String, Vec<u8>) {
        let conn = db.conn.lock().unwrap();
        conn.query_row(
            "SELECT encryption_scheme, encryption_nonce FROM vault_entries WHERE id = ?1",
            params![id],
            |row| Ok((row.get(0)?, row.get(1)?)),
        )
        .unwrap()
    }

    fn wrapped_master_key_value(db: &Database) -> Option<String> {
        let conn = db.conn.lock().unwrap();
        get_vault_config_value(&conn, VAULT_CONFIG_WRAPPED_MASTER_KEY).unwrap()
    }

    #[test]
    fn vault_crud_search_and_favorite_roundtrip() {
        let db = temp_db();
        let session = temp_session();

        let created = create_entry_internal(
            &db,
            &session,
            "GitHub".to_string(),
            "me@example.com".to_string(),
            "Sup3r!Pass".to_string(),
            "https://github.com".to_string(),
            "Primary account".to_string(),
            "login".to_string(),
            Some(DEFAULT_AUTO_TYPE_PROFILE.to_string()),
        )
        .unwrap();

        let list = list_entries_internal(&db).unwrap();
        assert_eq!(list.len(), 1);
        assert_eq!(list[0].id, created.id);

        let search = search_entries_internal(&db, "github").unwrap();
        assert_eq!(search.len(), 1);
        assert_eq!(search[0].username, "me@example.com");

        let full = get_entry_internal(&db, &session, &created.id).unwrap();
        assert_eq!(full.password, "Sup3r!Pass");

        let updated = update_entry_internal(
            &db,
            &session,
            &created.id,
            "GitHub Work".to_string(),
            "work@example.com".to_string(),
            "N3w!Pass".to_string(),
            "https://github.com/login".to_string(),
            "Updated account".to_string(),
            "login".to_string(),
            Some(DEFAULT_AUTO_TYPE_PROFILE.to_string()),
        )
        .unwrap();
        assert_eq!(updated.title, "GitHub Work");

        let favorited = toggle_favorite_internal(&db, &created.id).unwrap();
        assert!(favorited.is_favorite);

        delete_entry_internal(&db, &session, &created.id).unwrap();
        assert!(list_entries_internal(&db).unwrap().is_empty());
    }

    #[test]
    fn import_skip_conflicts_tracks_duplicates_and_conflicts() {
        let db = temp_db();
        let session = temp_session();

        create_entry_internal(
            &db,
            &session,
            "GitHub".to_string(),
            "me@example.com".to_string(),
            "Sup3r!Pass".to_string(),
            "https://github.com".to_string(),
            String::new(),
            "login".to_string(),
            Some(DEFAULT_AUTO_TYPE_PROFILE.to_string()),
        )
        .unwrap();

        let summary = import_candidates(
            &db,
            &session,
            "chrome_csv",
            vec![
                candidate(
                    "GitHub",
                    "me@example.com",
                    "Sup3r!Pass",
                    "https://github.com",
                ),
                candidate(
                    "GitHub",
                    "me@example.com",
                    "Changed!Pass",
                    "https://github.com",
                ),
            ],
            VaultImportStrategy::SkipConflicts,
        )
        .unwrap();

        assert_eq!(summary.processed, 2);
        assert_eq!(summary.skipped_duplicates, 1);
        assert_eq!(summary.skipped_conflicts, 1);
        assert_eq!(summary.created, 0);
        assert_eq!(list_entries_internal(&db).unwrap().len(), 1);
    }

    #[test]
    fn import_update_existing_overwrites_conflicting_entry() {
        let db = temp_db();
        let session = temp_session();

        let created = create_entry_internal(
            &db,
            &session,
            "GitHub".to_string(),
            "me@example.com".to_string(),
            "Old!Pass".to_string(),
            "https://github.com".to_string(),
            "old".to_string(),
            "login".to_string(),
            Some(DEFAULT_AUTO_TYPE_PROFILE.to_string()),
        )
        .unwrap();

        let summary = import_candidates(
            &db,
            &session,
            "bitwarden_json",
            vec![VaultImportCandidate {
                title: "GitHub".to_string(),
                username: "me@example.com".to_string(),
                password: "New!Pass".to_string(),
                url: "https://github.com".to_string(),
                notes: "updated".to_string(),
                category: "login".to_string(),
                auto_type_profile: DEFAULT_AUTO_TYPE_PROFILE.to_string(),
            }],
            VaultImportStrategy::UpdateExisting,
        )
        .unwrap();

        assert_eq!(summary.updated, 1);
        assert_eq!(summary.skipped_conflicts, 0);

        let full = get_entry_internal(&db, &session, &created.id).unwrap();
        assert_eq!(full.password, "New!Pass");
        assert_eq!(full.entry.notes, "updated");
    }

    #[test]
    fn import_keep_both_creates_second_entry() {
        let db = temp_db();
        let session = temp_session();

        create_entry_internal(
            &db,
            &session,
            "GitHub".to_string(),
            "me@example.com".to_string(),
            "Old!Pass".to_string(),
            "https://github.com".to_string(),
            String::new(),
            "login".to_string(),
            Some(DEFAULT_AUTO_TYPE_PROFILE.to_string()),
        )
        .unwrap();

        let summary = import_candidates(
            &db,
            &session,
            "chrome_csv",
            vec![candidate(
                "GitHub",
                "me@example.com",
                "Another!Pass",
                "https://github.com",
            )],
            VaultImportStrategy::KeepBoth,
        )
        .unwrap();

        assert_eq!(summary.created, 1);
        assert_eq!(summary.kept_both, 1);
        assert_eq!(list_entries_internal(&db).unwrap().len(), 2);
    }

    #[test]
    fn sensitive_paths_require_unlock_when_master_password_exists() {
        let db = temp_db();
        let session = temp_session();

        let entry_id = {
            let conn = db.conn.lock().unwrap();
            insert_candidate(
                &conn,
                &candidate(
                    "GitHub",
                    "me@example.com",
                    "Sup3r!Pass",
                    "https://github.com",
                ),
                None,
            )
            .unwrap()
        };

        let hash = hash_master_password("master-pass");

        {
            let conn = db.conn.lock().unwrap();
            conn.execute(
                "INSERT INTO vault_config (key, value) VALUES ('master_password_hash', ?1)",
                params![hash],
            )
            .unwrap();
        }

        let locked = get_password_internal(&db, &session, &entry_id).unwrap_err();
        assert!(locked.contains("Vault is locked"));

        {
            let mut guard = session.lock().unwrap();
            guard.unlocked = true;
            guard.unlock_time = Some(Instant::now());
        }

        let password = get_password_internal(&db, &session, &entry_id).unwrap();
        assert_eq!(password, "Sup3r!Pass");
    }

    #[test]
    fn setting_master_password_migrates_legacy_entries_to_wrapped_key() {
        let db = temp_db();
        let session = temp_session();

        let created = create_entry_internal(
            &db,
            &session,
            "GitHub".to_string(),
            "me@example.com".to_string(),
            "Sup3r!Pass".to_string(),
            "https://github.com".to_string(),
            String::new(),
            "login".to_string(),
            Some(DEFAULT_AUTO_TYPE_PROFILE.to_string()),
        )
        .unwrap();

        let (legacy_scheme, legacy_nonce) = entry_encryption_meta(&db, &created.id);
        assert_eq!(legacy_scheme, VAULT_ENCRYPTION_DPAPI);
        assert!(legacy_nonce.is_empty());

        set_master_password_internal(&db, &session, "master-pass".to_string()).unwrap();

        let (scheme, nonce) = entry_encryption_meta(&db, &created.id);
        assert_eq!(scheme, VAULT_ENCRYPTION_WRAPPED_KEY);
        assert_eq!(nonce.len(), VAULT_NONCE_BYTES);

        let full = get_entry_internal(&db, &session, &created.id).unwrap();
        assert_eq!(full.password, "Sup3r!Pass");

        let status = hardening_status_internal(&db).unwrap();
        assert_eq!(status.mode, "wrapped_master_key");
        assert!(status.has_master_password);
        assert!(status.wrapped_key_active);
        assert_eq!(status.total_entries, 1);
        assert_eq!(status.protected_entries, 1);
        assert_eq!(status.legacy_entries, 0);
    }

    #[test]
    fn unlock_upgrades_old_master_password_setup_and_migrates_entries() {
        let db = temp_db();
        let session = temp_session();

        let created = create_entry_internal(
            &db,
            &session,
            "GitHub".to_string(),
            "me@example.com".to_string(),
            "Sup3r!Pass".to_string(),
            "https://github.com".to_string(),
            String::new(),
            "login".to_string(),
            Some(DEFAULT_AUTO_TYPE_PROFILE.to_string()),
        )
        .unwrap();

        let conn = db.conn.lock().unwrap();
        set_vault_config_value(
            &conn,
            VAULT_CONFIG_MASTER_PASSWORD_HASH,
            &hash_master_password("master-pass"),
        )
        .unwrap();
        drop(conn);

        let before = hardening_status_internal(&db).unwrap();
        assert_eq!(before.mode, "session_gate_only");
        assert!(before.has_master_password);
        assert!(!before.wrapped_key_active);
        assert_eq!(before.legacy_entries, 1);

        assert!(unlock_internal(&db, &session, "master-pass".to_string()).unwrap());

        let (scheme, nonce) = entry_encryption_meta(&db, &created.id);
        assert_eq!(scheme, VAULT_ENCRYPTION_WRAPPED_KEY);
        assert_eq!(nonce.len(), VAULT_NONCE_BYTES);
        assert!(wrapped_master_key_value(&db).is_some());

        let password = get_password_internal(&db, &session, &created.id).unwrap();
        assert_eq!(password, "Sup3r!Pass");
    }

    #[test]
    fn changing_master_password_rewraps_vault_key_without_losing_entries() {
        let db = temp_db();
        let session = temp_session();

        let created = create_entry_internal(
            &db,
            &session,
            "GitHub".to_string(),
            "me@example.com".to_string(),
            "Sup3r!Pass".to_string(),
            "https://github.com".to_string(),
            String::new(),
            "login".to_string(),
            Some(DEFAULT_AUTO_TYPE_PROFILE.to_string()),
        )
        .unwrap();

        set_master_password_internal(&db, &session, "old-master".to_string()).unwrap();
        let old_wrapped = wrapped_master_key_value(&db).unwrap();

        set_master_password_internal(&db, &session, "new-master".to_string()).unwrap();
        let new_wrapped = wrapped_master_key_value(&db).unwrap();
        assert_ne!(old_wrapped, new_wrapped);

        {
            let mut guard = session.lock().unwrap();
            guard.clear();
        }

        assert!(!unlock_internal(&db, &session, "old-master".to_string()).unwrap());
        assert!(unlock_internal(&db, &session, "new-master".to_string()).unwrap());

        let password = get_password_internal(&db, &session, &created.id).unwrap();
        assert_eq!(password, "Sup3r!Pass");

        let status = hardening_status_internal(&db).unwrap();
        assert_eq!(status.mode, "wrapped_master_key");
        assert_eq!(status.protected_entries, 1);
        assert_eq!(status.legacy_entries, 0);
    }

    #[test]
    fn hardening_status_reports_all_modes_and_counts() {
        let db = temp_db();
        let session = temp_session();

        let created = create_entry_internal(
            &db,
            &session,
            "GitHub".to_string(),
            "me@example.com".to_string(),
            "Sup3r!Pass".to_string(),
            "https://github.com".to_string(),
            String::new(),
            "login".to_string(),
            Some(DEFAULT_AUTO_TYPE_PROFILE.to_string()),
        )
        .unwrap();

        let initial = hardening_status_internal(&db).unwrap();
        assert_eq!(initial.mode, "dpapi_only");
        assert!(!initial.has_master_password);
        assert!(!initial.wrapped_key_active);
        assert_eq!(initial.total_entries, 1);
        assert_eq!(initial.protected_entries, 0);
        assert_eq!(initial.legacy_entries, 1);

        let conn = db.conn.lock().unwrap();
        set_vault_config_value(
            &conn,
            VAULT_CONFIG_MASTER_PASSWORD_HASH,
            &hash_master_password("master-pass"),
        )
        .unwrap();
        drop(conn);

        let session_gate = hardening_status_internal(&db).unwrap();
        assert_eq!(session_gate.mode, "session_gate_only");
        assert!(session_gate.has_master_password);
        assert!(!session_gate.wrapped_key_active);
        assert_eq!(session_gate.protected_entries, 0);
        assert_eq!(session_gate.legacy_entries, 1);

        assert!(unlock_internal(&db, &session, "master-pass".to_string()).unwrap());
        let wrapped = hardening_status_internal(&db).unwrap();
        assert_eq!(wrapped.mode, "wrapped_master_key");
        assert!(wrapped.wrapped_key_active);
        assert_eq!(wrapped.total_entries, 1);
        assert_eq!(wrapped.protected_entries, 1);
        assert_eq!(wrapped.legacy_entries, 0);

        let (scheme, _) = entry_encryption_meta(&db, &created.id);
        assert_eq!(scheme, VAULT_ENCRYPTION_WRAPPED_KEY);
    }

    #[test]
    fn password_detection_heuristic_handles_common_cases() {
        assert!(is_password_like("Sup3r!Pass"));
        assert!(is_password_like("Abc12345"));
        assert!(is_password_like("2Words2026"));
        assert!(is_password_like("ghp_abcdefghijklmnopqrstuvwxyz1234567890"));
        assert!(!is_password_like("https://github.com"));
        assert!(!is_password_like("me@example.com"));
        assert!(!is_password_like("C:\\\\Users\\\\Meow\\\\secret.txt"));
        assert!(!is_password_like("line1\nline2"));
        assert!(!is_password_like("just words in a sentence"));
        assert!(!is_password_like("2026-04-21"));
        assert!(!is_password_like("v0.3.4"));
        assert!(!is_password_like("550e8400-e29b-41d4-a716-446655440000"));
    }

    #[test]
    fn password_prompt_requires_context_for_medium_candidates() {
        clear_detected_secret_cache_for_tests();

        assert!(!should_prompt_for_detected_password(
            "Abc12345",
            1_000,
            Some("Codex.exe"),
            Some("Chat"),
            None,
        ));
        assert!(should_prompt_for_detected_password(
            "Abc12345",
            2_000,
            Some("chrome.exe"),
            Some("Sign in - GitHub"),
            Some("https://github.com/login"),
        ));
        assert!(should_prompt_for_detected_password(
            "ghp_abcdefghijklmnopqrstuvwxyz1234567890",
            3_000,
            Some("Code.exe"),
            Some("settings.json"),
            None,
        ));
    }

    #[test]
    fn password_prompt_deduplicates_recent_candidates() {
        clear_detected_secret_cache_for_tests();

        assert!(should_prompt_for_detected_password(
            "Sup3r!Pass",
            10_000,
            Some("chrome.exe"),
            Some("Sign in"),
            Some("https://example.com/login"),
        ));
        assert!(!should_prompt_for_detected_password(
            "Sup3r!Pass",
            10_500,
            Some("chrome.exe"),
            Some("Sign in"),
            Some("https://example.com/login"),
        ));
        assert!(should_prompt_for_detected_password(
            "Sup3r!Pass",
            10_000 + VAULT_DETECTION_DEDUP_MS + 1,
            Some("chrome.exe"),
            Some("Sign in"),
            Some("https://example.com/login"),
        ));
    }

    #[test]
    fn suggestion_scoring_is_explainable_and_filters_noise() {
        let keywords = extract_suggestion_keywords("GitHub - Sign in - Google Chrome");
        assert_eq!(keywords, vec!["github".to_string(), "google".to_string()]);

        let suggestion = score_vault_entry(
            VaultEntry {
                id: "1".to_string(),
                title: "GitHub Work".to_string(),
                username: "dev@example.com".to_string(),
                url: "https://github.com/login".to_string(),
                notes: "work repo".to_string(),
                category: "login".to_string(),
                is_favorite: true,
                auto_type_profile: DEFAULT_AUTO_TYPE_PROFILE.to_string(),
                created_at: chrono::Utc::now().timestamp_millis(),
                updated_at: chrono::Utc::now().timestamp_millis(),
            },
            &keywords,
        )
        .expect("expected a scored suggestion");

        assert!(suggestion.score >= 10);
        assert!(suggestion.matched_keywords.contains(&"github".to_string()));
        assert!(suggestion
            .reasons
            .iter()
            .any(|reason| reason.field == "title" && reason.keyword == "github"));
        assert!(suggestion
            .reasons
            .iter()
            .any(|reason| reason.field == "url" && reason.keyword == "github"));
    }

    #[test]
    fn auto_type_control_flow_honors_profile_steps_and_focus_guard() {
        let steps = build_auto_type_steps("username_tab_tab_password");
        assert_eq!(
            steps,
            vec![
                AutoTypeStep::SetClipboard(AutoTypeClipboardSlot::Username),
                AutoTypeStep::Delay(200),
                AutoTypeStep::Paste,
                AutoTypeStep::Delay(150),
                AutoTypeStep::Tab,
                AutoTypeStep::Delay(80),
                AutoTypeStep::Tab,
                AutoTypeStep::Delay(150),
                AutoTypeStep::SetClipboard(AutoTypeClipboardSlot::Password),
                AutoTypeStep::Delay(100),
                AutoTypeStep::Paste,
            ]
        );

        let scripted = vec![
            AutoTypeStep::SetClipboard(AutoTypeClipboardSlot::Username),
            AutoTypeStep::Paste,
            AutoTypeStep::Tab,
            AutoTypeStep::SetClipboard(AutoTypeClipboardSlot::Password),
            AutoTypeStep::Paste,
        ];

        let mut focus_checks = 0;
        let operations = RefCell::new(Vec::<String>::new());
        let result = execute_auto_type_steps(
            &scripted,
            "dev@example.com",
            "Sup3r!Pass",
            || {
                focus_checks += 1;
                if focus_checks >= 4 {
                    Err("focus changed".to_string())
                } else {
                    Ok(())
                }
            },
            |value| {
                operations.borrow_mut().push(format!("clipboard:{value}"));
                Ok(())
            },
            || {
                operations.borrow_mut().push("paste".to_string());
                Ok(())
            },
            || {
                operations.borrow_mut().push("tab".to_string());
                Ok(())
            },
            || {
                operations.borrow_mut().push("enter".to_string());
                Ok(())
            },
        );

        assert!(result.is_err());
        assert_eq!(
            operations.into_inner(),
            vec![
                "clipboard:dev@example.com".to_string(),
                "paste".to_string(),
                "tab".to_string(),
            ]
        );
    }

    #[test]
    fn detected_password_payload_prefers_url_context_for_title() {
        let payload = build_detected_password_payload(
            "Sup3r!Pass",
            123,
            Some("chrome.exe"),
            Some("Sign in - GitHub - Google Chrome"),
            Some("https://github.com/login"),
            Some("clip-1"),
        );

        assert_eq!(payload.clip_id.as_deref(), Some("clip-1"));
        assert_eq!(payload.suggested_title, "Github");
        assert_eq!(
            payload.source_url.as_deref(),
            Some("https://github.com/login")
        );
    }
}
