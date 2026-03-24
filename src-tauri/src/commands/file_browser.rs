// file_browser.rs — File Manager backend commands for ClipNova
// Provides: list_directory, get_directory_tree, get_file_info,
//           get_quick_access_dirs, open_file_default, open_file_with

use serde::Serialize;
use std::path::Path;

// ── Data structures ──────────────────────────────────────

#[derive(Debug, Clone, Serialize)]
pub struct DirEntry {
    pub name: String,
    pub path: String,
    pub is_dir: bool,
    pub is_symlink: bool,
    pub size: u64,
    pub modified: i64,   // unix millis
    pub extension: String,
}

#[derive(Debug, Clone, Serialize)]
pub struct TreeNode {
    pub name: String,
    pub path: String,
    pub is_dir: bool,
    pub children: Vec<TreeNode>,
}

#[derive(Debug, Clone, Serialize)]
pub struct FileInfo {
    pub name: String,
    pub path: String,
    pub size: u64,
    pub modified: i64,
    pub created: i64,
    pub extension: String,
    pub is_dir: bool,
    pub is_symlink: bool,
    pub is_readonly: bool,
}

#[derive(Debug, Clone, Serialize)]
pub struct QuickAccessDir {
    pub name: String,
    pub path: String,
    pub exists: bool,
}

// ── Helpers ──────────────────────────────────────────────

fn meta_modified_millis(meta: &std::fs::Metadata) -> i64 {
    meta.modified()
        .ok()
        .and_then(|t| t.duration_since(std::time::UNIX_EPOCH).ok())
        .map(|d| d.as_millis() as i64)
        .unwrap_or(0)
}

fn meta_created_millis(meta: &std::fs::Metadata) -> i64 {
    meta.created()
        .ok()
        .and_then(|t| t.duration_since(std::time::UNIX_EPOCH).ok())
        .map(|d| d.as_millis() as i64)
        .unwrap_or(0)
}

fn path_to_string(p: &Path) -> String {
    p.to_string_lossy().to_string()
}

fn extension_of(p: &Path) -> String {
    p.extension()
        .map(|e| e.to_string_lossy().to_lowercase())
        .unwrap_or_default()
}

// ── Commands ─────────────────────────────────────────────

/// List all entries in a directory (non-recursive).
/// Returns folders first, then files, both sorted by name.
#[tauri::command]
pub fn list_directory(path: String) -> Result<Vec<DirEntry>, String> {
    let dir = Path::new(&path);
    if !dir.exists() {
        return Err(format!("Directory not found: {}", path));
    }
    if !dir.is_dir() {
        return Err(format!("Not a directory: {}", path));
    }

    let rd = std::fs::read_dir(dir).map_err(|e| format!("Cannot read directory: {}", e))?;

    let mut dirs: Vec<DirEntry> = Vec::new();
    let mut files: Vec<DirEntry> = Vec::new();

    for entry in rd.flatten() {
        let entry_path = entry.path();
        let name = entry.file_name().to_string_lossy().to_string();

        // Skip hidden/system files starting with .
        // (optional: keep them but they clutter the UI)

        let meta = match entry.metadata() {
            Ok(m) => m,
            Err(_) => continue,
        };

        let is_symlink = entry
            .file_type()
            .map(|ft| ft.is_symlink())
            .unwrap_or(false);

        let de = DirEntry {
            name,
            path: path_to_string(&entry_path),
            is_dir: meta.is_dir(),
            is_symlink,
            size: if meta.is_dir() { 0 } else { meta.len() },
            modified: meta_modified_millis(&meta),
            extension: extension_of(&entry_path),
        };

        if meta.is_dir() {
            dirs.push(de);
        } else {
            files.push(de);
        }
    }

    dirs.sort_by(|a, b| a.name.to_lowercase().cmp(&b.name.to_lowercase()));
    files.sort_by(|a, b| a.name.to_lowercase().cmp(&b.name.to_lowercase()));

    dirs.append(&mut files);
    Ok(dirs)
}

/// Get a lazy directory tree (1-2 levels deep).
#[tauri::command]
pub fn get_directory_tree(path: String, depth: Option<u32>) -> Result<Vec<TreeNode>, String> {
    let dir = Path::new(&path);
    if !dir.exists() || !dir.is_dir() {
        return Err(format!("Invalid directory: {}", path));
    }

    let max_depth = depth.unwrap_or(1).min(3);
    Ok(build_tree(dir, 0, max_depth))
}

fn build_tree(dir: &Path, current_depth: u32, max_depth: u32) -> Vec<TreeNode> {
    let rd = match std::fs::read_dir(dir) {
        Ok(r) => r,
        Err(_) => return Vec::new(),
    };

    let mut nodes: Vec<TreeNode> = Vec::new();

    for entry in rd.flatten() {
        let meta = match entry.metadata() {
            Ok(m) => m,
            Err(_) => continue,
        };

        if !meta.is_dir() {
            continue;
        }

        let name = entry.file_name().to_string_lossy().to_string();
        let entry_path = entry.path();

        // Skip hidden directories
        if name.starts_with('.') || name.starts_with('$') {
            continue;
        }

        let children = if current_depth < max_depth {
            build_tree(&entry_path, current_depth + 1, max_depth)
        } else {
            Vec::new()
        };

        nodes.push(TreeNode {
            name,
            path: path_to_string(&entry_path),
            is_dir: true,
            children,
        });
    }

    nodes.sort_by(|a, b| a.name.to_lowercase().cmp(&b.name.to_lowercase()));
    nodes
}

/// Get detailed info about a single file or directory.
#[tauri::command]
pub fn get_file_info(path: String) -> Result<FileInfo, String> {
    let p = Path::new(&path);
    if !p.exists() {
        return Err(format!("Path not found: {}", path));
    }

    let meta = std::fs::metadata(p).map_err(|e| format!("Cannot read metadata: {}", e))?;
    let symlink_meta = std::fs::symlink_metadata(p).ok();
    let is_symlink = symlink_meta
        .map(|m| m.file_type().is_symlink())
        .unwrap_or(false);

    Ok(FileInfo {
        name: p
            .file_name()
            .map(|n| n.to_string_lossy().to_string())
            .unwrap_or_else(|| path.clone()),
        path: path_to_string(p),
        size: if meta.is_dir() { 0 } else { meta.len() },
        modified: meta_modified_millis(&meta),
        created: meta_created_millis(&meta),
        extension: extension_of(p),
        is_dir: meta.is_dir(),
        is_symlink,
        is_readonly: meta.permissions().readonly(),
    })
}

/// Get Quick Access directories (Desktop, Documents, Downloads, etc.)
#[tauri::command]
pub fn get_quick_access_dirs() -> Result<Vec<QuickAccessDir>, String> {
    let mut result = Vec::new();

    // Use known folder environment variables on Windows
    let known = [
        ("Desktop", "USERPROFILE", "Desktop"),
        ("Documents", "USERPROFILE", "Documents"),
        ("Downloads", "USERPROFILE", "Downloads"),
        ("Pictures", "USERPROFILE", "Pictures"),
        ("Music", "USERPROFILE", "Music"),
        ("Videos", "USERPROFILE", "Videos"),
    ];

    for (label, env_var, subfolder) in &known {
        if let Ok(base) = std::env::var(env_var) {
            let dir = Path::new(&base).join(subfolder);
            let dir_str = path_to_string(&dir);
            let exists = dir.exists();
            result.push(QuickAccessDir {
                name: label.to_string(),
                path: dir_str,
                exists,
            });
        }
    }

    // Add drive roots
    for letter in b'C'..=b'Z' {
        let drive = format!("{}:\\", letter as char);
        let drive_path = Path::new(&drive);
        if drive_path.exists() {
            result.push(QuickAccessDir {
                name: format!("{}: Drive", letter as char),
                path: drive,
                exists: true,
            });
        }
    }

    Ok(result)
}

/// Open a file with the default application.
#[tauri::command]
pub fn open_file_default(path: String) -> Result<(), String> {
    let p = Path::new(&path);
    if !p.exists() {
        return Err("File not found".into());
    }
    std::process::Command::new("cmd")
        .args(["/C", "start", "", &path])
        .spawn()
        .map_err(|e| format!("Failed to open file: {}", e))?;
    Ok(())
}

/// Open a file with the "Open With" system dialog.
#[tauri::command]
pub fn open_file_with(path: String) -> Result<(), String> {
    let p = Path::new(&path);
    if !p.exists() {
        return Err("File not found".into());
    }
    std::process::Command::new("rundll32")
        .args(["shell32.dll,OpenAs_RunDLL", &path])
        .spawn()
        .map_err(|e| format!("Failed to open 'Open With' dialog: {}", e))?;
    Ok(())
}

/// Get clip count for a file path (from source_file_path or file_entries.path).
#[tauri::command]
pub fn get_file_clip_count(
    db: tauri::State<'_, std::sync::Arc<crate::database::Database>>,
    file_path: String,
) -> Result<i64, String> {
    let conn = db.conn.lock().map_err(|e| e.to_string())?;

    // Count clips where source_file_path matches
    let source_count: i64 = conn
        .query_row(
            "SELECT COUNT(*) FROM clips WHERE deleted = 0 AND source_file_path = ?1",
            rusqlite::params![file_path],
            |row| row.get(0),
        )
        .unwrap_or(0);

    // Count file_entries where path matches (file copy clips)
    let entry_count: i64 = conn
        .query_row(
            "SELECT COUNT(DISTINCT clip_id) FROM file_entries WHERE path = ?1",
            rusqlite::params![file_path],
            |row| row.get(0),
        )
        .unwrap_or(0);

    Ok(source_count + entry_count)
}

/// Get clip counts for multiple file paths in a single batch.
#[tauri::command]
pub fn get_batch_clip_counts(
    db: tauri::State<'_, std::sync::Arc<crate::database::Database>>,
    paths: Vec<String>,
) -> Result<std::collections::HashMap<String, i64>, String> {
    let conn = db.conn.lock().map_err(|e| e.to_string())?;
    let mut result = std::collections::HashMap::new();

    for path in &paths {
        let source_count: i64 = conn
            .query_row(
                "SELECT COUNT(*) FROM clips WHERE deleted = 0 AND source_file_path = ?1",
                rusqlite::params![path],
                |row| row.get(0),
            )
            .unwrap_or(0);

        let entry_count: i64 = conn
            .query_row(
                "SELECT COUNT(DISTINCT clip_id) FROM file_entries WHERE path = ?1",
                rusqlite::params![path],
                |row| row.get(0),
            )
            .unwrap_or(0);

        let total = source_count + entry_count;
        if total > 0 {
            result.insert(path.clone(), total);
        }
    }

    Ok(result)
}

/// Delete a file or folder to the Windows Recycle Bin.
#[tauri::command]
pub fn delete_to_trash(path: String) -> Result<(), String> {
    let p = Path::new(&path);
    if !p.exists() {
        return Err("Path not found".into());
    }

    // Use PowerShell to move to recycle bin
    let script = format!(
        "Add-Type -AssemblyName Microsoft.VisualBasic; [Microsoft.VisualBasic.FileIO.FileSystem]::DeleteFile('{}', 'OnlyErrorDialogs', 'SendToRecycleBin')",
        path.replace('\'', "''")
    );

    let output = std::process::Command::new("powershell")
        .args(["-NoProfile", "-Command", &script])
        .output()
        .map_err(|e| format!("Failed to run PowerShell: {}", e))?;

    if !output.status.success() {
        let stderr = String::from_utf8_lossy(&output.stderr);
        return Err(format!("Failed to delete to trash: {}", stderr));
    }

    Ok(())
}

/// Get AI summary for a file path (from the most recent clip with that source_file_path).
#[tauri::command]
pub fn get_file_ai_summary(
    db: tauri::State<'_, std::sync::Arc<crate::database::Database>>,
    file_path: String,
) -> Result<Option<String>, String> {
    let conn = db.conn.lock().map_err(|e| e.to_string())?;

    let result: Option<String> = conn
        .query_row(
            "SELECT ai_summary FROM clips
             WHERE deleted = 0 AND source_file_path = ?1 AND ai_summary IS NOT NULL AND ai_summary != ''
             ORDER BY created_at DESC LIMIT 1",
            rusqlite::params![file_path],
            |row| row.get(0),
        )
        .ok();

    Ok(result)
}
