//! File Copy History — CF_HDROP clipboard capture
//!
//! Reads `CF_HDROP` (format #15) from the Windows clipboard to detect
//! file copy / cut operations. Collects file metadata (name, size, type,
//! modification date) and determines the operation type via
//! `Preferred DropEffect`.

use serde::{Deserialize, Serialize};

// ── Data structures ──────────────────────────────────────────────────

#[derive(Debug, Clone, Serialize, Deserialize, PartialEq)]
#[serde(rename_all = "snake_case")]
pub enum FileType {
    Document,
    Image,
    Video,
    Audio,
    Archive,
    Code,
    Config,
    Folder,
    Other,
}

#[derive(Debug, Clone, Serialize, Deserialize, PartialEq)]
#[serde(rename_all = "snake_case")]
pub enum FileOperation {
    Copy,
    Cut,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct FileEntry {
    pub name: String,
    pub path: String,
    pub extension: String,
    pub size: u64,
    pub file_type: FileType,
    pub modified_at: i64,
    pub is_directory: bool,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct FileClipData {
    pub files: Vec<FileEntry>,
    pub operation: FileOperation,
    pub source_dir: String,
    pub total_size: u64,
}

// ── File type classification ─────────────────────────────────────────

pub fn classify_file_type(ext: &str) -> FileType {
    match ext.to_lowercase().as_str() {
        // Documents
        "docx" | "doc" | "pdf" | "xlsx" | "xls" | "pptx" | "ppt" | "odt" | "ods" | "odp"
        | "rtf" | "txt" | "md" | "csv" | "epub" | "pages" | "numbers" | "key" => FileType::Document,
        // Images
        "png" | "jpg" | "jpeg" | "gif" | "svg" | "webp" | "bmp" | "ico" | "tiff" | "tif"
        | "psd" | "ai" | "raw" | "heic" | "heif" | "avif" => FileType::Image,
        // Video
        "mp4" | "avi" | "mkv" | "mov" | "webm" | "wmv" | "flv" | "m4v" | "mpg" | "mpeg" | "3gp" => {
            FileType::Video
        }
        // Audio
        "mp3" | "wav" | "flac" | "ogg" | "aac" | "wma" | "m4a" | "opus" | "aiff" => FileType::Audio,
        // Archives
        "zip" | "rar" | "7z" | "tar" | "gz" | "bz2" | "xz" | "zst" | "cab" | "iso" => {
            FileType::Archive
        }
        // Code
        "rs" | "ts" | "tsx" | "js" | "jsx" | "py" | "go" | "java" | "cpp" | "c" | "h" | "hpp"
        | "cs" | "rb" | "php" | "swift" | "kt" | "kts" | "scala" | "lua" | "r" | "dart" | "zig"
        | "v" | "nim" | "ex" | "exs" | "erl" | "hs" | "ml" | "clj" | "sql" | "sh" | "bash"
        | "ps1" | "bat" | "cmd" | "html" | "htm" | "css" | "scss" | "sass" | "less" | "vue"
        | "svelte" | "astro" | "wasm" | "glsl" | "hlsl" => FileType::Code,
        // Config
        "json" | "yaml" | "yml" | "toml" | "xml" | "env" | "ini" | "cfg" | "conf"
        | "properties" | "lock" | "editorconfig" | "gitignore" | "dockerignore" | "dockerfile"
        | "makefile" | "cmake" => FileType::Config,
        _ => FileType::Other,
    }
}

#[allow(dead_code)]
pub fn file_type_icon(file_type: &FileType) -> &'static str {
    match file_type {
        FileType::Document => "📄",
        FileType::Image => "🖼️",
        FileType::Video => "🎬",
        FileType::Audio => "🎵",
        FileType::Archive => "📦",
        FileType::Code => "💻",
        FileType::Config => "⚙️",
        FileType::Folder => "📁",
        FileType::Other => "📎",
    }
}

// ── Helpers ──────────────────────────────────────────────────────────

fn collect_file_entry(path_str: &str) -> Option<FileEntry> {
    let path = std::path::Path::new(path_str);
    let name = path
        .file_name()
        .map(|n| n.to_string_lossy().to_string())
        .unwrap_or_else(|| path_str.to_string());

    let meta = std::fs::metadata(path).ok();
    let is_directory = meta.as_ref().map(|m| m.is_dir()).unwrap_or(false);
    let size = meta.as_ref().map(|m| m.len()).unwrap_or(0);
    let modified_at = meta
        .as_ref()
        .and_then(|m| m.modified().ok())
        .map(|t| {
            t.duration_since(std::time::UNIX_EPOCH)
                .unwrap_or_default()
                .as_millis() as i64
        })
        .unwrap_or(0);

    let extension = if is_directory {
        String::new()
    } else {
        path.extension()
            .map(|e| e.to_string_lossy().to_string())
            .unwrap_or_default()
    };

    let file_type = if is_directory {
        FileType::Folder
    } else {
        classify_file_type(&extension)
    };

    Some(FileEntry {
        name,
        path: path_str.to_string(),
        extension,
        size,
        file_type,
        modified_at,
        is_directory,
    })
}

fn compute_source_dir(files: &[FileEntry]) -> String {
    if files.is_empty() {
        return String::new();
    }
    let first = &files[0].path;
    if let Some(parent) = std::path::Path::new(first).parent() {
        parent.to_string_lossy().to_string()
    } else {
        String::new()
    }
}

pub fn build_file_clip_content_hash(data: &FileClipData) -> String {
    use sha2::{Digest, Sha256};
    let mut hasher = Sha256::new();
    for f in &data.files {
        hasher.update(f.path.as_bytes());
    }
    hasher.update(match data.operation {
        FileOperation::Copy => b"copy" as &[u8],
        FileOperation::Cut => b"cut",
    });
    hex::encode(hasher.finalize())
}

pub fn format_file_size(bytes: u64) -> String {
    if bytes == 0 {
        return "0 B".to_string();
    }
    const UNITS: &[&str] = &["B", "KB", "MB", "GB", "TB"];
    let mut size = bytes as f64;
    let mut unit_idx = 0;
    while size >= 1024.0 && unit_idx < UNITS.len() - 1 {
        size /= 1024.0;
        unit_idx += 1;
    }
    if unit_idx == 0 {
        format!("{} B", bytes)
    } else {
        format!("{:.1} {}", size, UNITS[unit_idx])
    }
}

/// Build a human-readable summary string for AI/display purposes
pub fn build_file_summary(data: &FileClipData) -> String {
    let op = match data.operation {
        FileOperation::Copy => "Copied",
        FileOperation::Cut => "Cut",
    };
    let count = data.files.len();
    let size = format_file_size(data.total_size);

    if count == 1 {
        let f = &data.files[0];
        if f.is_directory {
            format!("{} folder: {} ({})", op, f.name, size)
        } else {
            format!("{} file: {} ({})", op, f.name, size)
        }
    } else {
        let dirs = data.files.iter().filter(|f| f.is_directory).count();
        let files = count - dirs;
        let mut parts = Vec::new();
        if files > 0 {
            parts.push(format!(
                "{} {}",
                files,
                if files == 1 { "file" } else { "files" }
            ));
        }
        if dirs > 0 {
            parts.push(format!(
                "{} {}",
                dirs,
                if dirs == 1 { "folder" } else { "folders" }
            ));
        }
        format!("{}: {} ({})", op, parts.join(", "), size)
    }
}

// ── Platform-specific: Windows CF_HDROP capture ──────────────────────

#[cfg(all(windows, not(test)))]
use std::ffi::c_void;

#[cfg(all(windows, not(test)))]
type NativeHandle = *mut c_void;

#[cfg(all(windows, not(test)))]
#[link(name = "user32")]
unsafe extern "system" {
    fn OpenClipboard(h_wnd_new_owner: NativeHandle) -> i32;
    fn CloseClipboard() -> i32;
    fn GetClipboardData(u_format: u32) -> NativeHandle;
    fn SetClipboardData(u_format: u32, h_mem: NativeHandle) -> NativeHandle;
    fn EmptyClipboard() -> i32;
    fn RegisterClipboardFormatW(format_name: *const u16) -> u32;
}

#[cfg(all(windows, not(test)))]
#[link(name = "kernel32")]
unsafe extern "system" {
    fn GlobalAlloc(flags: u32, bytes: usize) -> NativeHandle;
    fn GlobalLock(memory: NativeHandle) -> NativeHandle;
    fn GlobalUnlock(memory: NativeHandle) -> i32;
    fn GlobalSize(memory: NativeHandle) -> usize;
}

#[cfg(all(windows, not(test)))]
#[link(name = "shell32")]
unsafe extern "system" {
    fn DragQueryFileW(h_drop: NativeHandle, i_file: u32, lpsz_file: *mut u16, cch: u32) -> u32;
}

#[cfg(all(windows, not(test)))]
const CF_HDROP: u32 = 15;

#[cfg(all(windows, not(test)))]
const GMEM_MOVEABLE: u32 = 0x0002;
#[cfg(all(windows, not(test)))]
const GMEM_ZEROINIT: u32 = 0x0040;
#[cfg(all(windows, not(test)))]
const GHND: u32 = GMEM_MOVEABLE | GMEM_ZEROINIT;

/// DROPFILES struct header size (20 bytes)
#[cfg(all(windows, not(test)))]
const DROPFILES_HEADER_SIZE: usize = 20;

/// Try to capture file copy data from the clipboard.
/// Returns `Some(FileClipData)` if `CF_HDROP` is present, `None` otherwise.
#[cfg(all(windows, not(test)))]
pub fn try_capture_file_copy() -> Option<FileClipData> {
    unsafe {
        if OpenClipboard(std::ptr::null_mut()) == 0 {
            return None;
        }
        let result = read_file_copy_from_open_clipboard();
        let _ = CloseClipboard();
        result
    }
}

#[cfg(all(windows, not(test)))]
unsafe fn read_file_copy_from_open_clipboard() -> Option<FileClipData> {
    let handle = GetClipboardData(CF_HDROP);
    if handle.is_null() {
        return None;
    }

    // Count files
    let count = DragQueryFileW(handle, u32::MAX, std::ptr::null_mut(), 0);
    if count == 0 {
        return None;
    }

    // Read all file paths
    let mut paths = Vec::with_capacity(count as usize);
    for i in 0..count {
        let length = DragQueryFileW(handle, i, std::ptr::null_mut(), 0);
        if length == 0 {
            continue;
        }
        let mut buffer = vec![0u16; length as usize + 1];
        let copied = DragQueryFileW(handle, i, buffer.as_mut_ptr(), buffer.len() as u32);
        if copied == 0 {
            continue;
        }
        let path = String::from_utf16_lossy(&buffer[..copied as usize]);
        let trimmed = path.trim().to_string();
        if !trimmed.is_empty() {
            paths.push(trimmed);
        }
    }

    if paths.is_empty() {
        return None;
    }

    // Determine copy vs cut via `Preferred DropEffect`
    let operation = read_drop_effect().unwrap_or(FileOperation::Copy);

    // Collect metadata for each file
    let files: Vec<FileEntry> = paths.iter().filter_map(|p| collect_file_entry(p)).collect();

    if files.is_empty() {
        return None;
    }

    let source_dir = compute_source_dir(&files);
    let total_size: u64 = files.iter().map(|f| f.size).sum();

    Some(FileClipData {
        files,
        operation,
        source_dir,
        total_size,
    })
}

#[cfg(all(windows, not(test)))]
unsafe fn read_drop_effect() -> Option<FileOperation> {
    let format_name = "Preferred DropEffect";
    let wide: Vec<u16> = format_name
        .encode_utf16()
        .chain(std::iter::once(0))
        .collect();
    let format = RegisterClipboardFormatW(wide.as_ptr());
    if format == 0 {
        return None;
    }

    let handle = GetClipboardData(format);
    if handle.is_null() {
        return None;
    }

    let locked = GlobalLock(handle);
    if locked.is_null() {
        return None;
    }

    let size = GlobalSize(handle);
    if size < 4 {
        let _ = GlobalUnlock(handle);
        return None;
    }

    let effect = *(locked as *const u32);
    let _ = GlobalUnlock(handle);

    // DROPEFFECT_MOVE = 2, DROPEFFECT_COPY = 1
    if effect & 2 != 0 {
        Some(FileOperation::Cut)
    } else {
        Some(FileOperation::Copy)
    }
}

/// Write CF_HDROP back to clipboard for re-copy functionality
#[cfg(all(windows, not(test)))]
pub fn re_copy_files_to_clipboard(paths: &[String]) -> Result<(), String> {
    if paths.is_empty() {
        return Err("No file paths provided".to_string());
    }

    // Verify at least one file exists
    let existing: Vec<&String> = paths
        .iter()
        .filter(|p| std::path::Path::new(p).exists())
        .collect();
    if existing.is_empty() {
        return Err("None of the specified files exist".to_string());
    }

    unsafe {
        if OpenClipboard(std::ptr::null_mut()) == 0 {
            return Err("Failed to open clipboard".to_string());
        }

        let result = write_hdrop_to_open_clipboard(&existing);

        let _ = CloseClipboard();
        result
    }
}

#[cfg(all(windows, not(test)))]
unsafe fn write_hdrop_to_open_clipboard(paths: &[&String]) -> Result<(), String> {
    // Build the DROPFILES structure:
    // DROPFILES header (20 bytes) + wide-char file paths (each null-terminated) + double null terminator
    let mut wide_paths: Vec<Vec<u16>> = paths
        .iter()
        .map(|p| p.encode_utf16().chain(std::iter::once(0)).collect())
        .collect();

    // Calculate total buffer size
    let paths_size: usize = wide_paths.iter().map(|w| w.len() * 2).sum();
    let total_size = DROPFILES_HEADER_SIZE + paths_size + 2; // +2 for final null terminator

    let h_global = GlobalAlloc(GHND, total_size);
    if h_global.is_null() {
        return Err("Failed to allocate global memory".to_string());
    }

    let locked = GlobalLock(h_global);
    if locked.is_null() {
        return Err("Failed to lock global memory".to_string());
    }

    // Write DROPFILES header
    let ptr = locked as *mut u8;
    // pFiles offset (DWORD at offset 0) — offset to file list
    *(ptr as *mut u32) = DROPFILES_HEADER_SIZE as u32;
    // pt.x (LONG at offset 4) = 0
    // pt.y (LONG at offset 8) = 0
    // fNC (BOOL at offset 12) = 0
    // fWide (BOOL at offset 16) = 1 (Unicode)
    *((ptr.add(16)) as *mut u32) = 1;

    // Write file paths
    let mut offset = DROPFILES_HEADER_SIZE;
    for wide in &mut wide_paths {
        let byte_len = wide.len() * 2;
        std::ptr::copy_nonoverlapping(wide.as_ptr() as *const u8, ptr.add(offset), byte_len);
        offset += byte_len;
    }
    // Final double-null terminator (already zeroed by GMEM_ZEROINIT)

    let _ = GlobalUnlock(h_global);

    if EmptyClipboard() == 0 {
        return Err("Failed to empty clipboard".to_string());
    }

    let result = SetClipboardData(CF_HDROP, h_global);
    if result.is_null() {
        return Err("Failed to set clipboard data".to_string());
    }

    Ok(())
}

// ── Move tracking ────────────────────────────────────────────────────

/// Check pending-move file clips and update their status.
/// Returns the number of clips whose status was updated.
pub fn check_pending_moves(db: &std::sync::Arc<crate::database::Database>) -> usize {
    let pending = match db.get_pending_move_clips() {
        Ok(clips) => clips,
        Err(e) => {
            eprintln!("[file_copy] get_pending_move_clips error: {}", e);
            return 0;
        }
    };

    let mut updated = 0;
    for clip in &pending {
        let entries = match db.get_file_entries(&clip.id) {
            Ok(e) => e,
            Err(_) => continue,
        };

        if entries.is_empty() {
            continue;
        }

        // Check if any source file is gone (move completed)
        let any_missing = entries
            .iter()
            .any(|e| !std::path::Path::new(&e.path).exists());

        if any_missing {
            // All source files gone → move completed
            let all_missing = entries
                .iter()
                .all(|e| !std::path::Path::new(&e.path).exists());
            let new_status = if all_missing {
                "source_deleted"
            } else {
                "partial_move"
            };

            if let Err(e) = db.update_file_move_status(&clip.id, new_status) {
                eprintln!("[file_copy] update_file_move_status error: {}", e);
            } else {
                updated += 1;
            }
        }
    }

    updated
}

// ── Non-Windows stubs ────────────────────────────────────────────────

#[cfg(not(all(windows, not(test))))]
pub fn try_capture_file_copy() -> Option<FileClipData> {
    None
}

#[cfg(not(all(windows, not(test))))]
pub fn re_copy_files_to_clipboard(_paths: &[String]) -> Result<(), String> {
    Err("File re-copy is only supported on Windows".to_string())
}

// ── Tests ────────────────────────────────────────────────────────────

#[cfg(test)]
mod tests {
    use super::*;
    use std::time::{SystemTime, UNIX_EPOCH};

    fn unique_test_path(name: &str) -> std::path::PathBuf {
        let nonce = SystemTime::now()
            .duration_since(UNIX_EPOCH)
            .unwrap_or_default()
            .as_nanos();
        std::env::temp_dir().join(format!("clipnova-file-copy-{nonce}-{name}"))
    }

    #[test]
    fn test_classify_document() {
        assert_eq!(classify_file_type("docx"), FileType::Document);
        assert_eq!(classify_file_type("pdf"), FileType::Document);
        assert_eq!(classify_file_type("txt"), FileType::Document);
        assert_eq!(classify_file_type("md"), FileType::Document);
        assert_eq!(classify_file_type("csv"), FileType::Document);
    }

    #[test]
    fn test_classify_image() {
        assert_eq!(classify_file_type("png"), FileType::Image);
        assert_eq!(classify_file_type("jpg"), FileType::Image);
        assert_eq!(classify_file_type("svg"), FileType::Image);
        assert_eq!(classify_file_type("webp"), FileType::Image);
    }

    #[test]
    fn test_classify_video() {
        assert_eq!(classify_file_type("mp4"), FileType::Video);
        assert_eq!(classify_file_type("mkv"), FileType::Video);
    }

    #[test]
    fn test_classify_audio() {
        assert_eq!(classify_file_type("mp3"), FileType::Audio);
        assert_eq!(classify_file_type("flac"), FileType::Audio);
    }

    #[test]
    fn test_classify_archive() {
        assert_eq!(classify_file_type("zip"), FileType::Archive);
        assert_eq!(classify_file_type("7z"), FileType::Archive);
        assert_eq!(classify_file_type("tar"), FileType::Archive);
    }

    #[test]
    fn test_classify_code() {
        assert_eq!(classify_file_type("rs"), FileType::Code);
        assert_eq!(classify_file_type("ts"), FileType::Code);
        assert_eq!(classify_file_type("py"), FileType::Code);
        assert_eq!(classify_file_type("html"), FileType::Code);
        assert_eq!(classify_file_type("css"), FileType::Code);
    }

    #[test]
    fn test_classify_config() {
        assert_eq!(classify_file_type("json"), FileType::Config);
        assert_eq!(classify_file_type("yaml"), FileType::Config);
        assert_eq!(classify_file_type("toml"), FileType::Config);
        assert_eq!(classify_file_type("env"), FileType::Config);
    }

    #[test]
    fn test_classify_unknown() {
        assert_eq!(classify_file_type("xyz"), FileType::Other);
        assert_eq!(classify_file_type("banana"), FileType::Other);
    }

    #[test]
    fn test_classify_case_insensitive() {
        assert_eq!(classify_file_type("PDF"), FileType::Document);
        assert_eq!(classify_file_type("PNG"), FileType::Image);
        assert_eq!(classify_file_type("Rs"), FileType::Code);
    }

    #[test]
    fn test_format_file_size() {
        assert_eq!(format_file_size(0), "0 B");
        assert_eq!(format_file_size(100), "100 B");
        assert_eq!(format_file_size(1024), "1.0 KB");
        assert_eq!(format_file_size(1536), "1.5 KB");
        assert_eq!(format_file_size(1048576), "1.0 MB");
        assert_eq!(format_file_size(1073741824), "1.0 GB");
    }

    #[test]
    fn test_serialize_file_clip_data() {
        let data = FileClipData {
            files: vec![FileEntry {
                name: "report.docx".to_string(),
                path: r"C:\Users\test\report.docx".to_string(),
                extension: "docx".to_string(),
                size: 245760,
                file_type: FileType::Document,
                modified_at: 1700000000000,
                is_directory: false,
            }],
            operation: FileOperation::Copy,
            source_dir: r"C:\Users\test".to_string(),
            total_size: 245760,
        };

        let json = serde_json::to_string(&data).unwrap();
        let parsed: FileClipData = serde_json::from_str(&json).unwrap();
        assert_eq!(parsed.files.len(), 1);
        assert_eq!(parsed.files[0].name, "report.docx");
        assert_eq!(parsed.operation, FileOperation::Copy);
        assert_eq!(parsed.total_size, 245760);
    }

    #[test]
    fn test_build_file_summary_single_file() {
        let data = FileClipData {
            files: vec![FileEntry {
                name: "report.docx".to_string(),
                path: r"C:\Users\test\report.docx".to_string(),
                extension: "docx".to_string(),
                size: 245760,
                file_type: FileType::Document,
                modified_at: 0,
                is_directory: false,
            }],
            operation: FileOperation::Copy,
            source_dir: r"C:\Users\test".to_string(),
            total_size: 245760,
        };
        assert_eq!(
            build_file_summary(&data),
            "Copied file: report.docx (240.0 KB)"
        );
    }

    #[test]
    fn test_build_file_summary_multiple() {
        let data = FileClipData {
            files: vec![
                FileEntry {
                    name: "a.txt".to_string(),
                    path: "a.txt".to_string(),
                    extension: "txt".to_string(),
                    size: 100,
                    file_type: FileType::Document,
                    modified_at: 0,
                    is_directory: false,
                },
                FileEntry {
                    name: "src".to_string(),
                    path: "src".to_string(),
                    extension: String::new(),
                    size: 0,
                    file_type: FileType::Folder,
                    modified_at: 0,
                    is_directory: true,
                },
            ],
            operation: FileOperation::Cut,
            source_dir: String::new(),
            total_size: 100,
        };
        assert_eq!(build_file_summary(&data), "Cut: 1 file, 1 folder (100 B)");
    }

    #[test]
    fn test_build_content_hash_differs_by_operation() {
        let copy = FileClipData {
            files: vec![FileEntry {
                name: "a.txt".to_string(),
                path: "a.txt".to_string(),
                extension: "txt".to_string(),
                size: 0,
                file_type: FileType::Document,
                modified_at: 0,
                is_directory: false,
            }],
            operation: FileOperation::Copy,
            source_dir: String::new(),
            total_size: 0,
        };
        let cut = FileClipData {
            files: copy.files.clone(),
            operation: FileOperation::Cut,
            source_dir: String::new(),
            total_size: 0,
        };
        assert_ne!(
            build_file_clip_content_hash(&copy),
            build_file_clip_content_hash(&cut)
        );
    }

    #[test]
    fn test_collect_file_entry_for_file_and_directory() {
        let root = unique_test_path("entry");
        let nested_dir = root.join("docs");
        std::fs::create_dir_all(&nested_dir).unwrap();

        let file_path = nested_dir.join("report.md");
        std::fs::write(&file_path, b"hello from clipnova").unwrap();

        let file_entry = collect_file_entry(file_path.to_string_lossy().as_ref()).unwrap();
        assert_eq!(file_entry.name, "report.md");
        assert_eq!(file_entry.extension, "md");
        assert_eq!(file_entry.file_type, FileType::Document);
        assert!(!file_entry.is_directory);
        assert!(file_entry.size > 0);

        let dir_entry = collect_file_entry(nested_dir.to_string_lossy().as_ref()).unwrap();
        assert_eq!(dir_entry.name, "docs");
        assert!(dir_entry.is_directory);
        assert_eq!(dir_entry.file_type, FileType::Folder);
        assert_eq!(dir_entry.extension, "");

        std::fs::remove_file(&file_path).unwrap();
        std::fs::remove_dir_all(&root).unwrap();
    }

    #[test]
    fn test_compute_source_dir_uses_first_entry_parent() {
        let files = vec![
            FileEntry {
                name: "a.txt".to_string(),
                path: r"C:\Users\Meow\Desktop\a.txt".to_string(),
                extension: "txt".to_string(),
                size: 12,
                file_type: FileType::Document,
                modified_at: 0,
                is_directory: false,
            },
            FileEntry {
                name: "b.txt".to_string(),
                path: r"C:\Users\Meow\Desktop\b.txt".to_string(),
                extension: "txt".to_string(),
                size: 18,
                file_type: FileType::Document,
                modified_at: 0,
                is_directory: false,
            },
        ];

        assert_eq!(compute_source_dir(&files), r"C:\Users\Meow\Desktop");
        assert_eq!(compute_source_dir(&[]), "");
    }

    #[test]
    fn test_try_capture_returns_none_in_test() {
        // In test builds, the stub always returns None
        assert!(try_capture_file_copy().is_none());
    }
}
