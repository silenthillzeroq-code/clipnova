//! Source File Detection — extracts file name/path from the foreground window title.
//!
//! Uses a small allowlist of known editor title patterns (loaded from source_rules.json).
//! Runs synchronously in the clipboard hot path — must be fast (<1ms).

use serde::{Deserialize, Serialize};

// ── Types ──

#[derive(Debug, Clone, Serialize, Deserialize, PartialEq)]
#[serde(rename_all = "snake_case")]
pub enum SourceConfidence {
    High,
    Medium,
    Low,
}

#[derive(Debug, Clone, Serialize, Deserialize, PartialEq)]
#[serde(rename_all = "snake_case")]
pub enum DetectionMethod {
    TitleParse,
    ClipboardMeta,
    Uia,
}

#[derive(Debug, Clone, Serialize, Deserialize, PartialEq)]
#[serde(rename_all = "snake_case")]
pub enum SourceFileKind {
    Local,
    Wsl,
    Network,
    Unsaved,
}

/// Metadata stored as JSON in source_file_meta column
#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct SourceFileMeta {
    pub confidence: SourceConfidence,
    pub method: DetectionMethod,
}

/// Full detection result
#[derive(Debug, Clone)]
pub struct SourceFileInfo {
    pub file_name: Option<String>,
    pub file_path: Option<String>,
    pub kind: SourceFileKind,
    pub meta: SourceFileMeta,
}

// ── Rules ──

#[derive(Debug, Clone, Deserialize)]
pub struct SourceRule {
    pub process: String,
    pub pattern: String,
    pub capture_group: usize,
    pub result_type: String, // "filename" or "filepath"
}

#[derive(Debug, Clone, Deserialize)]
pub struct SourceRulesConfig {
    pub rules: Vec<SourceRule>,
}

/// Load rules from embedded JSON or fallback to built-in defaults
pub fn load_rules(app_data_dir: &std::path::Path) -> SourceRulesConfig {
    let path = app_data_dir.join("source_rules.json");
    if let Ok(data) = std::fs::read_to_string(&path) {
        if let Ok(config) = serde_json::from_str(&data) {
            return config;
        }
    }
    // Return built-in defaults
    default_rules()
}

fn default_rules() -> SourceRulesConfig {
    SourceRulesConfig {
        rules: vec![
            // VS Code: "file.rs — folder — Visual Studio Code"
            SourceRule {
                process: "code.exe".into(),
                pattern: r"^(.+?) — .+ — Visual Studio Code$".into(),
                capture_group: 1,
                result_type: "filename".into(),
            },
            // VS Code Insiders
            SourceRule {
                process: "code - insiders.exe".into(),
                pattern: r"^(.+?) — .+ — Visual Studio Code".into(),
                capture_group: 1,
                result_type: "filename".into(),
            },
            // Notepad++: "C:\path\file.txt - Notepad++" or "*C:\path\file.txt - Notepad++"
            SourceRule {
                process: "notepad++.exe".into(),
                pattern: r"^\*?(.+?) - Notepad\+\+".into(),
                capture_group: 1,
                result_type: "filepath".into(),
            },
            // Windows Notepad: "file.txt - Notepad" or "*file.txt - Notepad"
            SourceRule {
                process: "notepad.exe".into(),
                pattern: r"^\*?(.+?) - (?:Notepad|Блокнот|Editor)".into(),
                capture_group: 1,
                result_type: "filename".into(),
            },
            // IntelliJ IDEA: "file.ts — project — IntelliJ IDEA"
            SourceRule {
                process: "idea64.exe".into(),
                pattern: r"^(.+?) — .+ — IntelliJ IDEA".into(),
                capture_group: 1,
                result_type: "filename".into(),
            },
            // WebStorm: "file.ts — project — WebStorm"
            SourceRule {
                process: "webstorm64.exe".into(),
                pattern: r"^(.+?) — .+ — WebStorm".into(),
                capture_group: 1,
                result_type: "filename".into(),
            },
            // PyCharm
            SourceRule {
                process: "pycharm64.exe".into(),
                pattern: r"^(.+?) — .+ — PyCharm".into(),
                capture_group: 1,
                result_type: "filename".into(),
            },
            // CLion
            SourceRule {
                process: "clion64.exe".into(),
                pattern: r"^(.+?) — .+ — CLion".into(),
                capture_group: 1,
                result_type: "filename".into(),
            },
            // GoLand
            SourceRule {
                process: "goland64.exe".into(),
                pattern: r"^(.+?) — .+ — GoLand".into(),
                capture_group: 1,
                result_type: "filename".into(),
            },
            // Rider
            SourceRule {
                process: "rider64.exe".into(),
                pattern: r"^(.+?) — .+ — JetBrains Rider".into(),
                capture_group: 1,
                result_type: "filename".into(),
            },
            // RubyMine
            SourceRule {
                process: "rubymine64.exe".into(),
                pattern: r"^(.+?) — .+ — RubyMine".into(),
                capture_group: 1,
                result_type: "filename".into(),
            },
            // Sublime Text: "file.py — ~/projects/app — Sublime Text" or "file.py — Sublime Text"
            SourceRule {
                process: "sublime_text.exe".into(),
                pattern: r"^(.+?) — .+ — Sublime Text".into(),
                capture_group: 1,
                result_type: "filename".into(),
            },
            // Cursor (VS Code fork)
            SourceRule {
                process: "cursor.exe".into(),
                pattern: r"^(.+?) — .+ — Cursor".into(),
                capture_group: 1,
                result_type: "filename".into(),
            },
            // Windsurf (VS Code fork)
            SourceRule {
                process: "windsurf.exe".into(),
                pattern: r"^(.+?) — .+ — Windsurf".into(),
                capture_group: 1,
                result_type: "filename".into(),
            },
            // Zed
            SourceRule {
                process: "zed.exe".into(),
                pattern: r"^(.+?) — .+ — Zed".into(),
                capture_group: 1,
                result_type: "filename".into(),
            },
        ],
    }
}

// ── Detection ──

/// Main detection entry point. Synchronous, <1ms.
pub fn detect_source_file(
    window_title: &str,
    process_name: &str,
    rules: &SourceRulesConfig,
) -> Option<SourceFileInfo> {
    if window_title.is_empty() || process_name.is_empty() {
        return None;
    }

    let proc_lower = process_name.to_lowercase();

    // Skip browsers, terminals, and other non-editor apps
    if is_excluded_process(&proc_lower) {
        return None;
    }

    // Try allowlist rules
    for rule in &rules.rules {
        if proc_lower != rule.process.to_lowercase() {
            continue;
        }

        if let Ok(re) = regex::Regex::new(&rule.pattern) {
            if let Some(caps) = re.captures(window_title) {
                if let Some(m) = caps.get(rule.capture_group) {
                    let raw = m.as_str().trim().to_string();
                    if raw.is_empty() {
                        continue;
                    }
                    return Some(build_result(&raw, &rule.result_type));
                }
            }
        }
    }

    None
}

/// Processes that should never produce source file results
fn is_excluded_process(proc_lower: &str) -> bool {
    // Browsers
    if proc_lower.contains("chrome")
        || proc_lower.contains("firefox")
        || proc_lower.contains("msedge")
        || proc_lower.contains("opera")
        || proc_lower.contains("brave")
        || proc_lower.contains("vivaldi")
    {
        return true;
    }

    // Terminals
    if proc_lower == "cmd.exe"
        || proc_lower == "powershell.exe"
        || proc_lower == "pwsh.exe"
        || proc_lower == "windowsterminal.exe"
        || proc_lower.contains("terminal")
        || proc_lower.contains("conhost")
        || proc_lower.contains("wt.exe")
    {
        return true;
    }

    // System / ClipNova itself
    if proc_lower == "clipnova.exe"
        || proc_lower == "explorer.exe"
        || proc_lower.contains("taskmgr")
    {
        return true;
    }

    false
}

/// Build the SourceFileInfo from the extracted text
fn build_result(raw: &str, result_type: &str) -> SourceFileInfo {
    // Check for unsaved files
    let is_unsaved = raw.starts_with("Untitled")
        || raw.starts_with("untitled")
        || raw.starts_with("new ")
        || raw == "COMMIT_EDITMSG";

    if is_unsaved {
        return SourceFileInfo {
            file_name: Some(raw.to_string()),
            file_path: None,
            kind: SourceFileKind::Unsaved,
            meta: SourceFileMeta {
                confidence: SourceConfidence::Medium,
                method: DetectionMethod::TitleParse,
            },
        };
    }

    if result_type == "filepath" {
        // Full path extracted — high confidence
        let kind = classify_path(raw);
        let file_name = std::path::Path::new(raw)
            .file_name()
            .map(|n| n.to_string_lossy().to_string());
        SourceFileInfo {
            file_name,
            file_path: Some(raw.to_string()),
            kind,
            meta: SourceFileMeta {
                confidence: SourceConfidence::High,
                method: DetectionMethod::TitleParse,
            },
        }
    } else {
        // filename only — medium confidence
        SourceFileInfo {
            file_name: Some(raw.to_string()),
            file_path: None,
            kind: SourceFileKind::Local,
            meta: SourceFileMeta {
                confidence: SourceConfidence::Medium,
                method: DetectionMethod::TitleParse,
            },
        }
    }
}

/// Classify path type from the full path string
fn classify_path(path: &str) -> SourceFileKind {
    if path.starts_with("\\\\wsl") || path.starts_with("//wsl") {
        SourceFileKind::Wsl
    } else if path.starts_with("\\\\") || path.starts_with("//") {
        SourceFileKind::Network
    } else {
        SourceFileKind::Local
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    fn rules() -> SourceRulesConfig {
        default_rules()
    }

    #[test]
    fn test_vscode_title() {
        let r = detect_source_file(
            "main.rs — clipnova — Visual Studio Code",
            "Code.exe",
            &rules(),
        );
        assert!(r.is_some());
        let info = r.unwrap();
        assert_eq!(info.file_name, Some("main.rs".into()));
        assert_eq!(info.file_path, None);
        assert_eq!(info.meta.confidence, SourceConfidence::Medium);
    }

    #[test]
    fn test_notepadpp_full_path() {
        let r = detect_source_file(
            r"C:\Users\dev\config.txt - Notepad++",
            "notepad++.exe",
            &rules(),
        );
        assert!(r.is_some());
        let info = r.unwrap();
        assert_eq!(info.file_name, Some("config.txt".into()));
        assert_eq!(info.file_path, Some(r"C:\Users\dev\config.txt".into()));
        assert_eq!(info.meta.confidence, SourceConfidence::High);
        assert_eq!(info.kind, SourceFileKind::Local);
    }

    #[test]
    fn test_notepadpp_dirty() {
        let r = detect_source_file(
            r"*C:\Users\dev\notes.md - Notepad++",
            "notepad++.exe",
            &rules(),
        );
        assert!(r.is_some());
        let info = r.unwrap();
        assert_eq!(info.file_name, Some("notes.md".into()));
    }

    #[test]
    fn test_notepad_simple() {
        let r = detect_source_file(
            "readme.txt - Notepad",
            "notepad.exe",
            &rules(),
        );
        assert!(r.is_some());
        assert_eq!(r.unwrap().file_name, Some("readme.txt".into()));
    }

    #[test]
    fn test_jetbrains() {
        let r = detect_source_file(
            "App.tsx — my-project — WebStorm",
            "webstorm64.exe",
            &rules(),
        );
        assert!(r.is_some());
        assert_eq!(r.unwrap().file_name, Some("App.tsx".into()));
    }

    #[test]
    fn test_browser_excluded() {
        let r = detect_source_file(
            "Google - Google Chrome",
            "chrome.exe",
            &rules(),
        );
        assert!(r.is_none());
    }

    #[test]
    fn test_terminal_excluded() {
        let r = detect_source_file(
            "C:\\Windows\\System32",
            "cmd.exe",
            &rules(),
        );
        assert!(r.is_none());
    }

    #[test]
    fn test_unsaved() {
        let r = detect_source_file(
            "Untitled-1 — project — Visual Studio Code",
            "Code.exe",
            &rules(),
        );
        assert!(r.is_some());
        let info = r.unwrap();
        assert_eq!(info.file_name, Some("Untitled-1".into()));
        assert_eq!(info.kind, SourceFileKind::Unsaved);
    }

    #[test]
    fn test_wsl_path() {
        let info = build_result(r"\\wsl$\Ubuntu\home\user\file.py", "filepath");
        assert_eq!(info.kind, SourceFileKind::Wsl);
    }

    #[test]
    fn test_network_path() {
        let info = build_result(r"\\server\share\doc.txt", "filepath");
        assert_eq!(info.kind, SourceFileKind::Network);
    }
}
