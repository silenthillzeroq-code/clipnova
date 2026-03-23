//! Source File Detection — extracts file name/path from the foreground window title.
//!
//! Uses built-in default rules with an optional source_rules.json override from app_data_dir.
//! Runs synchronously in the clipboard hot path — must be fast (<1ms).

use reqwest::Url;
use serde::{Deserialize, Serialize};
#[cfg(all(windows, not(test)))]
use std::ffi::c_void;
#[cfg(all(windows, not(test)))]
use windows::Win32::UI::Accessibility::{IUIAutomationValuePattern, UIA_ValuePatternId};
#[cfg(all(windows, not(test)))]
use windows::Win32::{
    Foundation::HWND,
    System::Com::{
        CoCreateInstance, CoInitializeEx, CoUninitialize, CLSCTX_INPROC_SERVER,
        COINIT_APARTMENTTHREADED,
    },
    UI::Accessibility::{CUIAutomation, IUIAutomation, IUIAutomationElement},
};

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

/// Project-level detection result
#[derive(Debug, Clone)]
pub struct SourceProjectInfo {
    pub project_name: Option<String>,
    pub project_path: Option<String>,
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

const TITLE_SEPARATOR_RE: &str = r"\s(?:-|\x{2014})\s";

/// Load rules from optional app_data_dir override or fallback to built-in defaults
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
            // Windows Notepad: "file.txt - Notepad" or "*file.txt - Notepad" or "●file.txt - Notepad"
            // Win11 Notepad uses ● (U+25CF) for modified indicator; localized names vary
            SourceRule {
                process: "notepad.exe".into(),
                pattern: r"^[\*\u{25CF}]?\s*(.+?)\s+-\s+(?:Notepad|Блокнот|Editor|Редактор|メモ帳|记事本|記事本|Bloc de notas|Bloc-notes)".into(),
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
            // VSCodium
            SourceRule {
                process: "vscodium.exe".into(),
                pattern: format!(r"^(.+?){sep}.+{sep}VSCodium$", sep = TITLE_SEPARATOR_RE),
                capture_group: 1,
                result_type: "filename".into(),
            },
            // Additional JetBrains IDEs
            SourceRule {
                process: "phpstorm64.exe".into(),
                pattern: format!(r"^(.+?){sep}.+{sep}PhpStorm$", sep = TITLE_SEPARATOR_RE),
                capture_group: 1,
                result_type: "filename".into(),
            },
            SourceRule {
                process: "datagrip64.exe".into(),
                pattern: format!(r"^(.+?){sep}.+{sep}DataGrip$", sep = TITLE_SEPARATOR_RE),
                capture_group: 1,
                result_type: "filename".into(),
            },
            SourceRule {
                process: "androidstudio64.exe".into(),
                pattern: format!(
                    r"^(.+?){sep}.+{sep}Android Studio$",
                    sep = TITLE_SEPARATOR_RE
                ),
                capture_group: 1,
                result_type: "filename".into(),
            },
            SourceRule {
                process: "rustrover64.exe".into(),
                pattern: format!(r"^(.+?){sep}.+{sep}RustRover$", sep = TITLE_SEPARATOR_RE),
                capture_group: 1,
                result_type: "filename".into(),
            },
        ],
    }
}

// ── Detection ──

/// Strip invisible Unicode characters that Windows apps (especially Win11 UWP apps)
/// inject into window titles: LTR/RTL marks, zero-width spaces/joiners, BOM, etc.
fn sanitize_window_title(title: &str) -> String {
    title
        .chars()
        .filter(|c| {
            !matches!(
                *c,
                '\u{200E}' // LTR mark
                | '\u{200F}' // RTL mark
                | '\u{200B}' // zero-width space
                | '\u{200C}' // zero-width non-joiner
                | '\u{200D}' // zero-width joiner
                | '\u{FEFF}' // BOM / zero-width no-break space
                | '\u{2060}' // word joiner
                | '\u{2028}' // line separator
                | '\u{2029}' // paragraph separator
                | '\u{00AD}' // soft hyphen
                | '\u{034F}' // combining grapheme joiner
                | '\u{061C}' // Arabic letter mark
                | '\u{2061}' // function application
                | '\u{2062}' // invisible times
                | '\u{2063}' // invisible separator
                | '\u{2064}' // invisible plus
            )
        })
        .collect()
}

/// Main detection entry point. Synchronous, <1ms.
pub fn detect_source_file(
    window_title: &str,
    process_name: &str,
    rules: &SourceRulesConfig,
) -> Option<SourceFileInfo> {
    if process_name.is_empty() {
        return None;
    }

    let proc_lower = process_name.to_lowercase();

    // Skip browsers, terminals, and other non-editor apps
    if is_excluded_process(&proc_lower) {
        return None;
    }

    // Sanitize title: strip invisible Unicode marks that Win11 apps inject
    let clean_title = sanitize_window_title(window_title);
    let title_ref = clean_title.as_str();

    if let Some(info) = detect_special_source_file_from_title(title_ref, &proc_lower) {
        return Some(info);
    }

    if let Some(info) = detect_source_file_from_clipboard_metadata(&proc_lower) {
        return Some(info);
    }

    if title_ref.is_empty() {
        return None;
    }

    let result = detect_source_file_from_title_candidate(
        title_ref,
        &proc_lower,
        rules,
        DetectionMethod::TitleParse,
    );

    if result.is_none() && !proc_lower.is_empty() {
        eprintln!(
            "[SourceFile] No match for process={} title={:?} (raw={:?})",
            proc_lower,
            title_ref,
            window_title
                .chars()
                .map(|c| if c.is_control() || matches!(c, '\u{200E}'..='\u{200F}' | '\u{200B}'..='\u{200D}' | '\u{FEFF}') {
                    format!("<U+{:04X}>", c as u32)
                } else {
                    c.to_string()
                })
                .collect::<String>()
        );
    }

    result
}

pub fn should_schedule_uia_fallback(process_name: &str, current: Option<&SourceFileInfo>) -> bool {
    if process_name.is_empty() {
        return false;
    }

    let proc_lower = process_name.to_lowercase();
    if is_excluded_process(&proc_lower) || !supports_uia_fallback(&proc_lower) {
        return false;
    }

    !matches!(
        current.map(|info| &info.meta.confidence),
        Some(SourceConfidence::High)
    )
}

pub fn is_better_source_candidate(
    candidate: &SourceFileInfo,
    current: Option<&SourceFileInfo>,
) -> bool {
    match current {
        None => true,
        Some(existing) => {
            let candidate_rank = confidence_rank(&candidate.meta.confidence);
            let existing_rank = confidence_rank(&existing.meta.confidence);

            if candidate_rank != existing_rank {
                return candidate_rank > existing_rank;
            }

            if candidate.file_path.is_some() != existing.file_path.is_some() {
                return candidate.file_path.is_some();
            }

            if candidate.file_name.is_some() != existing.file_name.is_some() {
                return candidate.file_name.is_some();
            }

            false
        }
    }
}

pub fn detect_source_file_from_uia_candidates(
    proc_lower: &str,
    candidates: &[String],
    rules: &SourceRulesConfig,
) -> Option<SourceFileInfo> {
    for candidate in candidates {
        if let Some(info) = build_result_from_uia_path_candidate(candidate) {
            return Some(info);
        }
    }

    for candidate in candidates {
        if let Some(info) = detect_source_file_from_title_candidate(
            candidate,
            proc_lower,
            rules,
            DetectionMethod::Uia,
        ) {
            return Some(info);
        }
    }

    for candidate in candidates {
        let trimmed = candidate.trim();
        if looks_like_unsaved_name(trimmed) || looks_like_filename(trimmed) {
            return Some(build_result_with_method(
                trimmed,
                "filename",
                DetectionMethod::Uia,
            ));
        }
    }

    None
}

pub fn detect_source_file_via_uia(
    hwnd: isize,
    pid: u32,
    process_name: &str,
    rules: &SourceRulesConfig,
) -> Option<SourceFileInfo> {
    #[cfg(all(windows, not(test)))]
    {
        detect_source_file_via_uia_windows(hwnd, pid, process_name, rules)
    }

    #[cfg(any(test, not(windows)))]
    {
        let _ = (hwnd, pid, process_name, rules);
        None
    }
}

fn detect_source_file_from_clipboard_metadata(proc_lower: &str) -> Option<SourceFileInfo> {
    let supports_source_metadata = supports_clipboard_source_metadata(proc_lower);
    let supports_html_source_url = supports_html_source_url(proc_lower);
    let supports_descriptor_metadata = supports_file_group_descriptor_metadata(proc_lower);
    let supports_object_descriptor_metadata = supports_object_descriptor_metadata(proc_lower);

    if !supports_source_metadata
        && !supports_html_source_url
        && !supports_descriptor_metadata
        && !supports_object_descriptor_metadata
    {
        return None;
    }

    #[cfg(all(windows, not(test)))]
    {
        with_open_clipboard(|| {
            let direct = supports_source_metadata.then(|| {
                read_clipboard_source_result_open("Chromium internal source URL")
                    .or_else(|| read_clipboard_source_result_open("FileNameW"))
                    .or_else(|| read_clipboard_source_result_open("FileName"))
                    .or_else(|| read_clipboard_source_result_open("UniformResourceLocatorW"))
                    .or_else(|| read_clipboard_source_result_open("UniformResourceLocator"))
                    .or_else(read_clipboard_hdrop_source_result_open)
            });
            let html = supports_html_source_url.then(|| read_clipboard_html_source_result_open());
            let descriptor = supports_descriptor_metadata
                .then(|| read_clipboard_filedescriptor_source_result_open());
            let object_descriptor = supports_object_descriptor_metadata
                .then(|| read_clipboard_object_descriptor_source_result_open());

            direct
                .flatten()
                .or_else(|| html.flatten())
                .or_else(|| object_descriptor.flatten())
                .or_else(|| descriptor.flatten())
        })
    }

    #[cfg(any(test, not(windows)))]
    {
        None
    }
}

fn supports_clipboard_source_metadata(proc_lower: &str) -> bool {
    matches!(
        proc_lower,
        "code.exe"
            | "code - insiders.exe"
            | "cursor.exe"
            | "windsurf.exe"
            | "vscodium.exe"
            | "idea64.exe"
            | "webstorm64.exe"
            | "pycharm64.exe"
            | "clion64.exe"
            | "goland64.exe"
            | "rider64.exe"
            | "rubymine64.exe"
            | "phpstorm64.exe"
            | "datagrip64.exe"
            | "androidstudio64.exe"
            | "rustrover64.exe"
            | "devenv.exe"
            | "winword.exe"
            | "excel.exe"
            | "powerpnt.exe"
            | "acrord32.exe"
            | "acrord64.exe"
            | "acrobat.exe"
            | "sumatrapdf.exe"
            | "foxitpdfeditor.exe"
            | "foxitreader.exe"
            | "soffice.bin"
            | "soffice.exe"
            | "notepad++.exe"
            | "notepad.exe"
            | "sublime_text.exe"
            | "zed.exe"
    )
}

fn supports_html_source_url(proc_lower: &str) -> bool {
    matches!(
        proc_lower,
        "code.exe"
            | "code - insiders.exe"
            | "cursor.exe"
            | "windsurf.exe"
            | "vscodium.exe"
            | "winword.exe"
            | "excel.exe"
            | "powerpnt.exe"
            | "acrord32.exe"
            | "acrord64.exe"
            | "acrobat.exe"
            | "sumatrapdf.exe"
            | "foxitpdfeditor.exe"
            | "foxitreader.exe"
            | "soffice.bin"
            | "soffice.exe"
    )
}

fn supports_file_group_descriptor_metadata(proc_lower: &str) -> bool {
    matches!(
        proc_lower,
        "winword.exe"
            | "excel.exe"
            | "powerpnt.exe"
            | "acrord32.exe"
            | "acrord64.exe"
            | "acrobat.exe"
            | "sumatrapdf.exe"
            | "foxitpdfeditor.exe"
            | "foxitreader.exe"
            | "soffice.bin"
            | "soffice.exe"
    )
}

fn supports_object_descriptor_metadata(proc_lower: &str) -> bool {
    matches!(
        proc_lower,
        "winword.exe"
            | "excel.exe"
            | "powerpnt.exe"
            | "acrord32.exe"
            | "acrord64.exe"
            | "acrobat.exe"
            | "sumatrapdf.exe"
            | "foxitpdfeditor.exe"
            | "foxitreader.exe"
            | "soffice.bin"
            | "soffice.exe"
    )
}

fn supports_uia_fallback(proc_lower: &str) -> bool {
    matches!(
        proc_lower,
        "code.exe"
            | "code - insiders.exe"
            | "cursor.exe"
            | "windsurf.exe"
            | "vscodium.exe"
            | "idea64.exe"
            | "webstorm64.exe"
            | "pycharm64.exe"
            | "clion64.exe"
            | "goland64.exe"
            | "rider64.exe"
            | "rubymine64.exe"
            | "phpstorm64.exe"
            | "datagrip64.exe"
            | "androidstudio64.exe"
            | "rustrover64.exe"
            | "devenv.exe"
            | "winword.exe"
            | "excel.exe"
            | "powerpnt.exe"
            | "acrord32.exe"
            | "acrord64.exe"
            | "acrobat.exe"
            | "sumatrapdf.exe"
            | "foxitpdfeditor.exe"
            | "foxitreader.exe"
            | "soffice.bin"
            | "soffice.exe"
            | "notepad++.exe"
            | "notepad.exe"
            | "sublime_text.exe"
            | "zed.exe"
    )
}

fn detect_special_source_file_from_title(
    window_title: &str,
    proc_lower: &str,
) -> Option<SourceFileInfo> {
    match proc_lower {
        "devenv.exe" => detect_visual_studio_title(window_title),
        "winword.exe" => detect_document_app_title(
            window_title,
            &["Word", "Microsoft Word"],
            &[
                "Saved to this PC",
                "Read-Only",
                "Compatibility Mode",
                "Protected View",
                "Только для чтения",
                "Тільки для читання",
                "Режим совместимости",
                "Режим сумісності",
                "Защищенный просмотр",
                "Захищений перегляд",
                "Сохранено на этом компьютере",
                "Збережено на цьому ПК",
            ],
        ),
        "excel.exe" => detect_document_app_title(
            window_title,
            &["Excel", "Microsoft Excel"],
            &[
                "Saved to this PC",
                "Read-Only",
                "Protected View",
                "Только для чтения",
                "Тільки для читання",
                "Защищенный просмотр",
                "Захищений перегляд",
                "Сохранено на этом компьютере",
                "Збережено на цьому ПК",
            ],
        ),
        "powerpnt.exe" => detect_document_app_title(
            window_title,
            &["PowerPoint", "Microsoft PowerPoint"],
            &[
                "Saved to this PC",
                "Read-Only",
                "Protected View",
                "Только для чтения",
                "Тільки для читання",
                "Защищенный просмотр",
                "Захищений перегляд",
                "Сохранено на этом компьютере",
                "Збережено на цьому ПК",
            ],
        ),
        "acrord32.exe" | "acrord64.exe" | "acrobat.exe" => detect_document_app_title(
            window_title,
            &[
                "Adobe Acrobat",
                "Adobe Acrobat Reader",
                "Adobe Acrobat Pro",
                "Adobe Acrobat DC",
                "Adobe Acrobat Reader DC",
            ],
            &[
                "Read-Only",
                "Protected View",
                "Только для чтения",
                "Тільки для читання",
                "Защищенный просмотр",
                "Захищений перегляд",
            ],
        ),
        "sumatrapdf.exe" => detect_document_app_title(
            window_title,
            &["SumatraPDF"],
            &["Read-Only", "Только для чтения", "Тільки для читання"],
        ),
        "foxitpdfeditor.exe" | "foxitreader.exe" => detect_document_app_title(
            window_title,
            &["Foxit PDF Editor", "Foxit PDF Reader", "Foxit Reader"],
            &["Read-Only", "Только для чтения", "Тільки для читання"],
        ),
        "soffice.bin" | "soffice.exe" => detect_document_app_title(
            window_title,
            &[
                "LibreOffice Writer",
                "LibreOffice Calc",
                "LibreOffice Impress",
                "LibreOffice Draw",
            ],
            &["Read-Only", "Только для чтения", "Тільки для читання"],
        ),
        _ => None,
    }
}

fn detect_visual_studio_title(window_title: &str) -> Option<SourceFileInfo> {
    let (head, tail) = split_title_last_segment(window_title)?;
    if !tail.eq_ignore_ascii_case("Microsoft Visual Studio") {
        return None;
    }

    let file_segment = split_title_first_segment(head).unwrap_or(head).trim();
    if file_segment.is_empty() {
        return None;
    }

    Some(build_result_with_method(
        file_segment,
        "filename",
        DetectionMethod::TitleParse,
    ))
}

fn detect_document_app_title(
    window_title: &str,
    app_suffixes: &[&str],
    state_suffixes: &[&str],
) -> Option<SourceFileInfo> {
    let (head, tail) = split_title_last_segment(window_title)?;
    if !app_suffixes
        .iter()
        .any(|suffix| tail.eq_ignore_ascii_case(suffix) || tail.starts_with(&format!("{suffix} ")))
    {
        return None;
    }

    let candidate = strip_known_state_suffixes(head, state_suffixes)
        .trim()
        .trim_start_matches('*')
        .trim();
    if candidate.is_empty() {
        return None;
    }

    Some(build_result_with_method(
        candidate,
        "filename",
        DetectionMethod::TitleParse,
    ))
}

fn split_title_last_segment(value: &str) -> Option<(&str, &str)> {
    value
        .rsplit_once(" вЂ” ")
        .or_else(|| value.rsplit_once(" - "))
}

fn split_title_first_segment(value: &str) -> Option<&str> {
    value
        .split_once(" вЂ” ")
        .map(|(head, _)| head)
        .or_else(|| value.split_once(" - ").map(|(head, _)| head))
}

fn strip_known_state_suffixes<'a>(mut value: &'a str, suffixes: &[&str]) -> &'a str {
    loop {
        let Some((head, tail)) = split_title_last_segment(value) else {
            return value;
        };

        if suffixes
            .iter()
            .any(|suffix| tail.eq_ignore_ascii_case(suffix))
        {
            value = head;
            continue;
        }

        return value;
    }
}

fn build_result_from_source_url(source_url: &str) -> Option<SourceFileInfo> {
    let parsed = Url::parse(source_url).ok()?;
    if parsed.scheme() != "file" {
        return None;
    }

    let file_path = parsed.to_file_path().ok()?;
    let file_name = file_path
        .file_name()
        .map(|name| name.to_string_lossy().to_string())?;
    let path_string = file_path.to_string_lossy().to_string();

    Some(SourceFileInfo {
        file_name: Some(file_name),
        file_path: Some(path_string.clone()),
        kind: classify_path(&path_string),
        meta: SourceFileMeta {
            confidence: SourceConfidence::High,
            method: DetectionMethod::ClipboardMeta,
        },
    })
}

#[cfg(all(windows, not(test)))]
fn read_clipboard_source_result_open(format_name: &str) -> Option<SourceFileInfo> {
    register_clipboard_format(format_name)
        .and_then(read_clipboard_format_string_open)
        .and_then(build_result_from_source_value)
}

#[cfg(all(windows, not(test)))]
fn read_clipboard_html_source_result_open() -> Option<SourceFileInfo> {
    register_clipboard_format("HTML Format")
        .and_then(read_clipboard_format_string_open)
        .and_then(|value| extract_source_url_from_html_format(&value))
        .and_then(build_result_from_source_value)
}

#[cfg(all(windows, not(test)))]
fn read_clipboard_filedescriptor_source_result_open() -> Option<SourceFileInfo> {
    register_clipboard_format("FileGroupDescriptorW")
        .and_then(|format| read_clipboard_format_bytes_open(format, 512 * 1024))
        .and_then(|raw| extract_filename_from_file_group_descriptor_w(&raw))
        .and_then(|name| build_result_from_descriptor_name(&name))
        .or_else(|| {
            register_clipboard_format("FileGroupDescriptor")
                .and_then(|format| read_clipboard_format_bytes_open(format, 512 * 1024))
                .and_then(|raw| extract_filename_from_file_group_descriptor_a(&raw))
                .and_then(|name| build_result_from_descriptor_name(&name))
        })
}

#[cfg(all(windows, not(test)))]
fn read_clipboard_object_descriptor_source_result_open() -> Option<SourceFileInfo> {
    register_clipboard_format("Object Descriptor")
        .and_then(|format| read_clipboard_format_bytes_open(format, 64 * 1024))
        .and_then(|raw| extract_source_from_object_descriptor(&raw))
        .and_then(|value| {
            build_result_from_source_value(value.clone())
                .or_else(|| build_result_from_descriptor_name(&value))
        })
        .or_else(|| {
            register_clipboard_format("Link Source Descriptor")
                .and_then(|format| read_clipboard_format_bytes_open(format, 64 * 1024))
                .and_then(|raw| extract_source_from_object_descriptor(&raw))
                .and_then(|value| {
                    build_result_from_source_value(value.clone())
                        .or_else(|| build_result_from_descriptor_name(&value))
                })
        })
}

#[cfg(all(windows, not(test)))]
fn read_clipboard_hdrop_source_result_open() -> Option<SourceFileInfo> {
    read_clipboard_hdrop_first_path_open().and_then(build_result_from_source_value)
}

fn build_result_from_source_value(raw: String) -> Option<SourceFileInfo> {
    build_result_from_source_url(&raw)
        .or_else(|| build_result_from_path_like(&raw, DetectionMethod::ClipboardMeta))
}

fn extract_source_url_from_html_format(raw: &str) -> Option<String> {
    raw.lines()
        .find_map(|line| {
            line.trim()
                .strip_prefix("SourceURL:")
                .map(|value| value.trim().to_string())
                .filter(|value| !value.is_empty())
        })
        .or_else(|| extract_base_href_from_html_context(raw))
}

fn extract_base_href_from_html_context(raw: &str) -> Option<String> {
    const QUOTED_BASE_HREF_RE: &str = r#"(?is)<base\b[^>]*\bhref\s*=\s*["']([^"'<>]+)["']"#;
    const UNQUOTED_BASE_HREF_RE: &str = r#"(?is)<base\b[^>]*\bhref\s*=\s*([^\s"'<>]+)"#;

    regex::Regex::new(QUOTED_BASE_HREF_RE)
        .ok()
        .and_then(|re| {
            re.captures(raw)
                .and_then(|caps| caps.get(1))
                .map(|value| value.as_str().trim().to_string())
                .filter(|value| !value.is_empty())
        })
        .or_else(|| {
            regex::Regex::new(UNQUOTED_BASE_HREF_RE)
                .ok()
                .and_then(|re| {
                    re.captures(raw)
                        .and_then(|caps| caps.get(1))
                        .map(|value| value.as_str().trim().to_string())
                        .filter(|value| !value.is_empty())
                })
        })
        .or_else(|| {
            raw.lines().find_map(|line| {
                line.trim()
                    .strip_prefix("SourceURL:")
                    .map(|value| value.trim().to_string())
                    .filter(|value| !value.is_empty())
            })
        })
}

fn extract_filename_from_file_group_descriptor_w(raw: &[u8]) -> Option<String> {
    const FILEGROUPDESCRIPTOR_COUNT_BYTES: usize = 4;
    const FILEDESCRIPTOR_FILENAME_OFFSET: usize = 72;
    const MAX_CLIPBOARD_FILENAME_CHARS: usize = 260;

    if raw.len() < FILEGROUPDESCRIPTOR_COUNT_BYTES + FILEDESCRIPTOR_FILENAME_OFFSET + 2 {
        return None;
    }

    let item_count = u32::from_le_bytes(raw.get(0..4)?.try_into().ok()?) as usize;
    if item_count == 0 {
        return None;
    }

    let mut code_units = Vec::with_capacity(MAX_CLIPBOARD_FILENAME_CHARS);
    let filename_start = FILEGROUPDESCRIPTOR_COUNT_BYTES + FILEDESCRIPTOR_FILENAME_OFFSET;
    for chunk in raw[filename_start..]
        .chunks_exact(2)
        .take(MAX_CLIPBOARD_FILENAME_CHARS)
    {
        let code_unit = u16::from_le_bytes([chunk[0], chunk[1]]);
        if code_unit == 0 {
            break;
        }
        code_units.push(code_unit);
    }

    if code_units.is_empty() {
        return None;
    }

    String::from_utf16(&code_units)
        .ok()
        .map(|value| value.trim().trim_matches('"').to_string())
        .filter(|value| !value.is_empty())
}

fn extract_filename_from_file_group_descriptor_a(raw: &[u8]) -> Option<String> {
    const FILEGROUPDESCRIPTOR_COUNT_BYTES: usize = 4;
    const FILEDESCRIPTOR_FILENAME_OFFSET: usize = 72;
    const MAX_CLIPBOARD_FILENAME_BYTES: usize = 260;

    if raw.len() < FILEGROUPDESCRIPTOR_COUNT_BYTES + FILEDESCRIPTOR_FILENAME_OFFSET + 1 {
        return None;
    }

    let item_count = u32::from_le_bytes(raw.get(0..4)?.try_into().ok()?) as usize;
    if item_count == 0 {
        return None;
    }

    let filename_start = FILEGROUPDESCRIPTOR_COUNT_BYTES + FILEDESCRIPTOR_FILENAME_OFFSET;
    let end = raw[filename_start..]
        .iter()
        .take(MAX_CLIPBOARD_FILENAME_BYTES)
        .position(|&byte| byte == 0)
        .unwrap_or(MAX_CLIPBOARD_FILENAME_BYTES);
    if end == 0 {
        return None;
    }

    let value = String::from_utf8_lossy(&raw[filename_start..filename_start + end])
        .trim()
        .trim_matches('"')
        .to_string();
    if value.is_empty() {
        None
    } else {
        Some(value)
    }
}

fn extract_source_from_object_descriptor(raw: &[u8]) -> Option<String> {
    const OBJECT_DESCRIPTOR_SRC_OFFSET: usize = 48;
    const OBJECT_DESCRIPTOR_MIN_BYTES: usize = 52;

    if raw.len() < OBJECT_DESCRIPTOR_MIN_BYTES {
        return None;
    }

    let src_offset = u32::from_le_bytes(
        raw.get(OBJECT_DESCRIPTOR_SRC_OFFSET..OBJECT_DESCRIPTOR_MIN_BYTES)?
            .try_into()
            .ok()?,
    ) as usize;
    if src_offset == 0 || src_offset >= raw.len() {
        return None;
    }

    decode_descriptor_text(&raw[src_offset..])
        .map(|value| value.trim().trim_matches('"').to_string())
        .filter(|value| !value.is_empty())
}

fn build_result_from_descriptor_name(raw: &str) -> Option<SourceFileInfo> {
    let trimmed = raw.trim().trim_matches('"');
    if trimmed.is_empty() {
        return None;
    }

    build_result_from_path_like(trimmed, DetectionMethod::ClipboardMeta).or_else(|| {
        if looks_like_filename(trimmed) || looks_like_unsaved_name(trimmed) {
            Some(build_result_with_method(
                trimmed,
                "filename",
                DetectionMethod::ClipboardMeta,
            ))
        } else {
            None
        }
    })
}

fn detect_source_file_from_title_candidate(
    candidate: &str,
    proc_lower: &str,
    rules: &SourceRulesConfig,
    method: DetectionMethod,
) -> Option<SourceFileInfo> {
    for rule in &rules.rules {
        if proc_lower != rule.process.to_lowercase() {
            continue;
        }

        if let Ok(re) = regex::Regex::new(&rule.pattern) {
            if let Some(caps) = re.captures(candidate) {
                if let Some(m) = caps.get(rule.capture_group) {
                    let raw = m.as_str().trim();
                    if raw.is_empty() {
                        continue;
                    }
                    return Some(build_result_with_method(
                        raw,
                        &rule.result_type,
                        method.clone(),
                    ));
                }
            }
        }
    }

    None
}

fn confidence_rank(confidence: &SourceConfidence) -> u8 {
    match confidence {
        SourceConfidence::Low => 1,
        SourceConfidence::Medium => 2,
        SourceConfidence::High => 3,
    }
}

fn build_result_from_uia_path_candidate(raw: &str) -> Option<SourceFileInfo> {
    build_result_from_path_like(raw, DetectionMethod::Uia)
}

fn with_detection_method(mut info: SourceFileInfo, method: DetectionMethod) -> SourceFileInfo {
    info.meta.method = method;
    info
}

fn build_result_from_path_like(raw: &str, method: DetectionMethod) -> Option<SourceFileInfo> {
    let trimmed = raw.trim().trim_matches('"');
    if trimmed.is_empty() {
        return None;
    }

    if let Some(info) = build_result_from_source_url(trimmed) {
        return Some(with_detection_method(info, method));
    }

    if !looks_like_filesystem_path(trimmed) {
        return None;
    }

    let file_name = std::path::Path::new(trimmed)
        .file_name()
        .map(|name| name.to_string_lossy().to_string())?;

    Some(SourceFileInfo {
        file_name: Some(file_name),
        file_path: Some(trimmed.to_string()),
        kind: classify_path(trimmed),
        meta: SourceFileMeta {
            confidence: SourceConfidence::High,
            method,
        },
    })
}

fn looks_like_filesystem_path(value: &str) -> bool {
    let trimmed = value.trim();
    if trimmed.is_empty() || trimmed.contains('\n') || trimmed.contains('\r') {
        return false;
    }

    if trimmed.starts_with("file://") {
        return true;
    }

    if trimmed.starts_with(r"\\") || trimmed.starts_with("//") {
        return true;
    }

    let bytes = trimmed.as_bytes();
    if bytes.len() >= 3 && bytes[1] == b':' && matches!(bytes[2], b'\\' | b'/') {
        return true;
    }

    trimmed.starts_with("/home/")
        || trimmed.starts_with("/mnt/")
        || trimmed.starts_with("/usr/")
        || trimmed.starts_with("/tmp/")
}

fn looks_like_filename(value: &str) -> bool {
    let trimmed = value.trim().trim_matches('"');
    if trimmed.is_empty()
        || trimmed.contains('\n')
        || trimmed.contains('\r')
        || trimmed.contains('\\')
        || trimmed.contains('/')
        || trimmed.contains("://")
        || trimmed.contains('@')
    {
        return false;
    }

    let path = std::path::Path::new(trimmed);
    let Some(stem) = path.file_stem() else {
        return false;
    };
    let Some(ext) = path.extension() else {
        return false;
    };

    let stem = stem.to_string_lossy();
    let ext = ext.to_string_lossy();
    !stem.is_empty() && (1..=10).contains(&ext.len())
}

fn looks_like_unsaved_name(value: &str) -> bool {
    value.starts_with("Untitled")
        || value.starts_with("untitled")
        || value.starts_with("new ")
        || value == "COMMIT_EDITMSG"
        || matches_office_unsaved_title(value)
}

fn matches_office_unsaved_title(value: &str) -> bool {
    let trimmed = value.trim();
    if trimmed.is_empty() {
        return false;
    }

    let lower = trimmed.to_lowercase();
    [
        "document",
        "book",
        "presentation",
        "sheet",
        "документ",
        "книга",
        "презентация",
        "презентація",
    ]
    .iter()
    .any(|prefix| {
        lower
            .strip_prefix(prefix)
            .map(|rest| !rest.is_empty() && rest.chars().all(|ch| ch.is_ascii_digit()))
            .unwrap_or(false)
    })
}

#[cfg(all(windows, not(test)))]
type NativeHandle = *mut c_void;

#[cfg(all(windows, not(test)))]
#[link(name = "user32")]
unsafe extern "system" {
    fn OpenClipboard(h_wnd_new_owner: NativeHandle) -> i32;
    fn CloseClipboard() -> i32;
    fn GetClipboardData(u_format: u32) -> NativeHandle;
    fn RegisterClipboardFormatW(format_name: *const u16) -> u32;
}

#[cfg(all(windows, not(test)))]
#[link(name = "kernel32")]
unsafe extern "system" {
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
const CF_HDROP_FORMAT: u32 = 15;

#[cfg(all(windows, not(test)))]
fn with_open_clipboard<T>(read: impl FnOnce() -> Option<T>) -> Option<T> {
    unsafe {
        if OpenClipboard(std::ptr::null_mut()) == 0 {
            return None;
        }

        let result = read();
        let _ = CloseClipboard();
        result
    }
}

#[cfg(all(windows, not(test)))]
fn register_clipboard_format(format_name: &str) -> Option<u32> {
    let wide: Vec<u16> = format_name
        .encode_utf16()
        .chain(std::iter::once(0))
        .collect();

    let format = unsafe { RegisterClipboardFormatW(wide.as_ptr()) };
    if format == 0 {
        None
    } else {
        Some(format)
    }
}

#[cfg(all(windows, not(test)))]
fn read_clipboard_format_string_open(format: u32) -> Option<String> {
    read_clipboard_format_bytes_open(format, 64 * 1024)
        .as_deref()
        .and_then(decode_clipboard_blob)
}

#[cfg(all(windows, not(test)))]
fn read_clipboard_format_bytes_open(format: u32, max_size: usize) -> Option<Vec<u8>> {
    unsafe {
        let handle = GetClipboardData(format);
        if handle.is_null() {
            return None;
        }

        let locked = GlobalLock(handle);
        if locked.is_null() {
            return None;
        }

        let size = GlobalSize(handle);
        if size == 0 || size > max_size {
            let _ = GlobalUnlock(handle);
            return None;
        }

        let raw = std::slice::from_raw_parts(locked.cast::<u8>(), size);
        let bytes = raw.to_vec();
        let _ = GlobalUnlock(handle);
        Some(bytes)
    }
}

#[cfg(all(windows, not(test)))]
fn read_clipboard_hdrop_first_path_open() -> Option<String> {
    unsafe {
        let handle = GetClipboardData(CF_HDROP_FORMAT);
        if handle.is_null() {
            return None;
        }

        let count = DragQueryFileW(handle, u32::MAX, std::ptr::null_mut(), 0);
        if count == 0 {
            return None;
        }

        let length = DragQueryFileW(handle, 0, std::ptr::null_mut(), 0);
        if length == 0 {
            return None;
        }

        let mut buffer = vec![0u16; length as usize + 1];
        let copied = DragQueryFileW(handle, 0, buffer.as_mut_ptr(), buffer.len() as u32);
        if copied == 0 {
            return None;
        }

        let path = String::from_utf16_lossy(&buffer[..copied as usize]);
        let trimmed = path.trim();
        if trimmed.is_empty() {
            None
        } else {
            Some(trimmed.to_string())
        }
    }
}

#[cfg(all(windows, not(test)))]
fn decode_clipboard_blob(raw: &[u8]) -> Option<String> {
    decode_descriptor_text(raw)
}

fn decode_descriptor_text(raw: &[u8]) -> Option<String> {
    if raw.is_empty() {
        return None;
    }

    if looks_like_utf16le_bytes(raw) {
        let mut code_units = Vec::with_capacity(raw.len() / 2);
        for chunk in raw.chunks_exact(2) {
            let unit = u16::from_le_bytes([chunk[0], chunk[1]]);
            if unit == 0 {
                break;
            }
            code_units.push(unit);
        }
        if !code_units.is_empty() {
            if let Ok(text) = String::from_utf16(&code_units) {
                let trimmed = text.trim();
                if !trimmed.is_empty() {
                    return Some(trimmed.to_string());
                }
            }
        }
    }

    let end = raw.iter().position(|&byte| byte == 0).unwrap_or(raw.len());
    let text = String::from_utf8_lossy(&raw[..end]).trim().to_string();
    if text.is_empty() {
        None
    } else {
        Some(text)
    }
}

fn looks_like_utf16le_bytes(raw: &[u8]) -> bool {
    if raw.len() < 4 || raw.len() % 2 != 0 {
        return false;
    }

    let pairs = raw.chunks_exact(2).take(32).collect::<Vec<_>>();
    if pairs.is_empty() {
        return false;
    }

    let zero_high_bytes = pairs.iter().filter(|chunk| chunk[1] == 0).count();
    zero_high_bytes * 2 >= pairs.len()
}

#[cfg(all(windows, not(test)))]
fn detect_source_file_via_uia_windows(
    hwnd: isize,
    pid: u32,
    process_name: &str,
    rules: &SourceRulesConfig,
) -> Option<SourceFileInfo> {
    if hwnd == 0 || pid == 0 {
        return None;
    }

    let proc_lower = process_name.to_lowercase();
    if !supports_uia_fallback(&proc_lower) {
        return None;
    }

    unsafe {
        if CoInitializeEx(None, COINIT_APARTMENTTHREADED).is_err() {
            return None;
        }

        let result = (|| {
            let automation: IUIAutomation =
                CoCreateInstance(&CUIAutomation, None, CLSCTX_INPROC_SERVER).ok()?;
            let root = automation
                .ElementFromHandle(HWND(hwnd as *mut c_void))
                .ok()?;

            let mut candidates = Vec::new();
            push_uia_element_name(&mut candidates, &root, pid);

            if let Ok(focused) = automation.GetFocusedElement() {
                if uia_element_matches_pid(&focused, pid) {
                    collect_uia_chain_names(&mut candidates, &automation, focused, pid);
                }
            }

            detect_source_file_from_uia_candidates(&proc_lower, &candidates, rules)
        })();

        CoUninitialize();
        result
    }
}

#[cfg(all(windows, not(test)))]
fn collect_uia_chain_names(
    candidates: &mut Vec<String>,
    automation: &IUIAutomation,
    start: IUIAutomationElement,
    expected_pid: u32,
) {
    let Ok(walker) = (unsafe { automation.RawViewWalker() }) else {
        return;
    };

    let mut current = start;
    for _ in 0..6 {
        push_uia_element_name(candidates, &current, expected_pid);
        match unsafe { walker.GetParentElement(&current) } {
            Ok(parent) => current = parent,
            Err(_) => break,
        }
    }
}

#[cfg(all(windows, not(test)))]
fn push_uia_element_name(
    candidates: &mut Vec<String>,
    element: &IUIAutomationElement,
    expected_pid: u32,
) {
    if !uia_element_matches_pid(element, expected_pid) {
        return;
    }

    if let Ok(name) = unsafe { element.CurrentName() } {
        if let Ok(text) = String::try_from(name) {
            if let Some(clean) = sanitize_uia_candidate(&text) {
                push_unique_uia_candidate(candidates, clean);
            }
        }
    }

    if let Ok(help_text) = unsafe { element.CurrentHelpText() } {
        if let Ok(text) = String::try_from(help_text) {
            if let Some(clean) = sanitize_uia_source_candidate(&text) {
                push_unique_uia_candidate(candidates, clean);
            }
        }
    }

    if let Ok(value_pattern) =
        unsafe { element.GetCurrentPatternAs::<IUIAutomationValuePattern>(UIA_ValuePatternId) }
    {
        if let Ok(value) = unsafe { value_pattern.CurrentValue() } {
            if let Ok(text) = String::try_from(value) {
                if let Some(clean) = sanitize_uia_source_candidate(&text) {
                    push_unique_uia_candidate(candidates, clean);
                }
            }
        }
    }
}

#[cfg(all(windows, not(test)))]
fn push_unique_uia_candidate(candidates: &mut Vec<String>, candidate: String) {
    if !candidates
        .iter()
        .any(|existing| existing.eq_ignore_ascii_case(&candidate))
    {
        candidates.push(candidate);
    }
}

#[cfg(all(windows, not(test)))]
fn uia_element_matches_pid(element: &IUIAutomationElement, expected_pid: u32) -> bool {
    unsafe { element.CurrentProcessId() }
        .map(|pid| pid as u32 == expected_pid)
        .unwrap_or(false)
}

#[cfg(all(windows, not(test)))]
fn sanitize_uia_candidate(value: &str) -> Option<String> {
    let trimmed = value
        .trim()
        .trim_matches('"')
        .replace('\u{200e}', "")
        .replace('\u{200f}', "");

    if trimmed.is_empty() || trimmed.len() > 1024 {
        return None;
    }

    Some(trimmed)
}

#[cfg(all(windows, not(test)))]
fn sanitize_uia_source_candidate(value: &str) -> Option<String> {
    let candidate = sanitize_uia_candidate(value)?;
    if looks_like_source_location_candidate(&candidate) {
        Some(candidate)
    } else {
        None
    }
}

fn looks_like_source_location_candidate(value: &str) -> bool {
    let trimmed = value.trim().trim_matches('"');
    trimmed.starts_with("file://") || looks_like_filesystem_path(trimmed)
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

fn build_result_with_method(
    raw: &str,
    result_type: &str,
    method: DetectionMethod,
) -> SourceFileInfo {
    // Check for unsaved files
    let is_unsaved = looks_like_unsaved_name(raw);

    if is_unsaved {
        return SourceFileInfo {
            file_name: Some(raw.to_string()),
            file_path: None,
            kind: SourceFileKind::Unsaved,
            meta: SourceFileMeta {
                confidence: SourceConfidence::Medium,
                method,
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
                method,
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
                method,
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

// ── Project Detection ──

/// Project-marker files/dirs that identify a project root
const PROJECT_MARKERS: &[&str] = &[
    ".git",
    "Cargo.toml",
    "package.json",
    "go.mod",
    "pyproject.toml",
    "setup.py",
    "pom.xml",
    "build.gradle",
    "CMakeLists.txt",
    ".obsidian",
];

/// File-extension markers for solution/workspace files
const PROJECT_SOLUTION_MARKERS: &[&str] = &[".sln", ".code-workspace"];

/// Extract project name from window title.
/// VS Code: "file.rs — clipnova — Visual Studio Code" → "clipnova"
/// JetBrains: "file.ts — my-project — WebStorm" → "my-project"
pub fn detect_project_from_title(
    window_title: &str,
    process_name: &str,
) -> Option<String> {
    if window_title.is_empty() || process_name.is_empty() {
        return None;
    }

    let proc_lower = process_name.to_lowercase();
    let clean_title = sanitize_window_title(window_title);

    // Only extract project from editors that use "file — project — App" format
    let is_multi_segment_editor = matches!(
        proc_lower.as_str(),
        "code.exe"
            | "code - insiders.exe"
            | "cursor.exe"
            | "windsurf.exe"
            | "vscodium.exe"
            | "idea64.exe"
            | "webstorm64.exe"
            | "pycharm64.exe"
            | "clion64.exe"
            | "goland64.exe"
            | "rider64.exe"
            | "rubymine64.exe"
            | "phpstorm64.exe"
            | "datagrip64.exe"
            | "androidstudio64.exe"
            | "rustrover64.exe"
            | "sublime_text.exe"
            | "zed.exe"
    );

    if !is_multi_segment_editor {
        return None;
    }

    // Split by em-dash " — " or regular dash " - "
    let parts: Vec<&str> = if clean_title.contains(" — ") {
        clean_title.split(" — ").collect()
    } else if clean_title.contains(" - ") {
        clean_title.split(" - ").collect()
    } else {
        return None;
    };

    // Need at least 3 segments: file — project — App
    if parts.len() < 3 {
        return None;
    }

    // Project is the second segment (index 1)
    let project = parts[1].trim();
    if project.is_empty() {
        return None;
    }

    Some(project.to_string())
}

/// Resolve project root by walking up from a file path,
/// looking for project marker files/directories.
pub fn resolve_project_root(file_path: &str) -> Option<SourceProjectInfo> {
    let path = std::path::Path::new(file_path);
    let mut current = path.parent()?;

    // Walk up max 20 levels to avoid scanning the entire filesystem
    for _ in 0..20 {
        // Check for directory markers (.git, node_modules parent, etc.)
        for marker in PROJECT_MARKERS {
            if current.join(marker).exists() {
                let project_name = current
                    .file_name()
                    .map(|n| n.to_string_lossy().to_string());
                return Some(SourceProjectInfo {
                    project_name,
                    project_path: Some(current.to_string_lossy().to_string()),
                });
            }
        }

        // Check for solution file markers
        if let Ok(entries) = std::fs::read_dir(current) {
            for entry in entries.flatten() {
                let name = entry.file_name();
                let name_str = name.to_string_lossy();
                if PROJECT_SOLUTION_MARKERS
                    .iter()
                    .any(|ext| name_str.ends_with(ext))
                {
                    let project_name = current
                        .file_name()
                        .map(|n| n.to_string_lossy().to_string());
                    return Some(SourceProjectInfo {
                        project_name,
                        project_path: Some(current.to_string_lossy().to_string()),
                    });
                }
            }
        }

        current = current.parent()?;
    }

    None
}

// ── P2: Recent Documents Resolver ──

/// Resolve a filename to a full path by checking recent documents.
/// Checks: Windows Shell Recent (lnk), VS Code storage.json, JetBrains recentProjects.xml.
/// Returns the first match found.
pub fn resolve_full_path_from_recent(file_name: &str, _process_name: &str) -> Option<String> {
    if file_name.is_empty() {
        return None;
    }

    // 1. Windows Shell Recent folder — .lnk shortcut files
    if let Some(path) = resolve_from_windows_recent(file_name) {
        return Some(path);
    }

    // 2. VS Code recent files (storage.json)
    if let Some(path) = resolve_from_vscode_recent(file_name) {
        return Some(path);
    }

    // 3. JetBrains recent projects
    if let Some(path) = resolve_from_jetbrains_recent(file_name) {
        return Some(path);
    }

    None
}

/// Check Windows Shell Recent folder for .lnk files matching the filename.
/// The Recent folder contains shortcuts to recently opened files.
fn resolve_from_windows_recent(file_name: &str) -> Option<String> {
    let recent_dir = dirs::data_dir()?.join("Microsoft\\Windows\\Recent");
    if !recent_dir.is_dir() {
        return None;
    }

    let target_lnk = format!("{}.lnk", file_name);
    let target_lower = target_lnk.to_lowercase();

    let entries = std::fs::read_dir(&recent_dir).ok()?;
    for entry in entries.flatten() {
        let entry_name = entry.file_name();
        let name_str = entry_name.to_string_lossy().to_lowercase();

        if name_str == target_lower {
            // Parse .lnk file to extract target path
            if let Some(target) = parse_lnk_target(&entry.path()) {
                let target_path = std::path::Path::new(&target);
                if target_path.exists() {
                    return Some(target);
                }
            }
        }
    }

    None
}

/// Parse a Windows .lnk shortcut file to extract the target path.
/// Uses a minimal binary parser for the Shell Link Binary format.
fn parse_lnk_target(lnk_path: &std::path::Path) -> Option<String> {
    let data = std::fs::read(lnk_path).ok()?;
    if data.len() < 76 {
        return None;
    }

    // Validate header magic: 4C 00 00 00
    if data[0..4] != [0x4C, 0x00, 0x00, 0x00] {
        return None;
    }

    // LinkFlags at offset 0x14 (4 bytes, little-endian)
    let flags = u32::from_le_bytes([data[0x14], data[0x15], data[0x16], data[0x17]]);
    let has_link_target_id_list = flags & 0x01 != 0;
    let has_link_info = flags & 0x02 != 0;

    let mut offset: usize = 0x4C; // End of ShellLinkHeader

    // Skip LinkTargetIDList if present
    if has_link_target_id_list {
        if offset + 2 > data.len() {
            return None;
        }
        let id_list_size = u16::from_le_bytes([data[offset], data[offset + 1]]) as usize;
        offset += 2 + id_list_size;
    }

    // Parse LinkInfo to get LocalBasePath
    if has_link_info {
        if offset + 12 > data.len() {
            return None;
        }
        let link_info_size =
            u32::from_le_bytes([data[offset], data[offset + 1], data[offset + 2], data[offset + 3]])
                as usize;
        if link_info_size < 12 || offset + link_info_size > data.len() {
            return None;
        }

        // LinkInfoFlags at offset+8
        let info_flags = u32::from_le_bytes([
            data[offset + 8],
            data[offset + 9],
            data[offset + 10],
            data[offset + 11],
        ]);
        let volume_id_and_local_base_path = info_flags & 0x01 != 0;

        if volume_id_and_local_base_path {
            // LocalBasePathOffset at offset+16
            if offset + 20 > data.len() {
                return None;
            }
            let local_base_path_offset = u32::from_le_bytes([
                data[offset + 16],
                data[offset + 17],
                data[offset + 18],
                data[offset + 19],
            ]) as usize;

            let abs_path_start = offset + local_base_path_offset;
            if abs_path_start < data.len() {
                // Read null-terminated string
                let path_bytes: Vec<u8> = data[abs_path_start..]
                    .iter()
                    .copied()
                    .take_while(|&b| b != 0)
                    .collect();
                if !path_bytes.is_empty() {
                    return String::from_utf8(path_bytes).ok();
                }
            }
        }
    }

    None
}

/// Check VS Code's recently opened files.
/// Reads %APPDATA%/Code/User/globalStorage/state.vscdb or storage.json
fn resolve_from_vscode_recent(file_name: &str) -> Option<String> {
    let appdata = dirs::config_dir()?;
    let file_name_lower = file_name.to_lowercase();

    // Try storage.json first (older VS Code)
    let storage_path = appdata.join("Code/User/globalStorage/storage.json");
    if storage_path.exists() {
        if let Ok(content) = std::fs::read_to_string(&storage_path) {
            if let Ok(json) = serde_json::from_str::<serde_json::Value>(&content) {
                // Check openedPathsList.entries
                if let Some(entries) = json
                    .get("openedPathsList")
                    .and_then(|v| v.get("entries"))
                    .and_then(|v| v.as_array())
                {
                    for entry in entries {
                        if let Some(folder_uri) = entry.get("folderUri").and_then(|v| v.as_str()) {
                            // folder_uri is like "file:///c%3A/path/to/project"
                            if let Some(folder_path) = decode_vscode_uri(folder_uri) {
                                let candidate = std::path::Path::new(&folder_path).join(file_name);
                                if candidate.exists() {
                                    return Some(candidate.to_string_lossy().to_string());
                                }
                            }
                        }
                        if let Some(file_uri) = entry.get("fileUri").and_then(|v| v.as_str()) {
                            if let Some(file_path) = decode_vscode_uri(file_uri) {
                                if file_path.to_lowercase().ends_with(&file_name_lower) {
                                    let p = std::path::Path::new(&file_path);
                                    if p.exists() {
                                        return Some(file_path);
                                    }
                                }
                            }
                        }
                    }
                }
            }
        }
    }

    None
}

/// Decode a VS Code file URI (e.g., "file:///c%3A/path") to a normal path
fn decode_vscode_uri(uri: &str) -> Option<String> {
    let path = uri.strip_prefix("file:///")?;
    let decoded = path.replace("%3A", ":").replace("%20", " ").replace('/', "\\");
    Some(decoded)
}

/// Check JetBrains recent projects/files.
/// Reads recentProjects.xml from various JetBrains config dirs.
fn resolve_from_jetbrains_recent(file_name: &str) -> Option<String> {
    let appdata = dirs::config_dir()?.join("JetBrains");
    if !appdata.is_dir() {
        return None;
    }

    // Scan all JetBrains product directories (IntelliJIdea2024.1, WebStorm2024.1, etc.)
    let product_dirs = std::fs::read_dir(&appdata).ok()?;
    for product_dir in product_dirs.flatten() {
        if !product_dir.file_type().ok()?.is_dir() {
            continue;
        }

        let recent_xml = product_dir.path().join("options/recentProjects.xml");
        if !recent_xml.exists() {
            continue;
        }

        if let Ok(content) = std::fs::read_to_string(&recent_xml) {
            // Simple text search for project paths in the XML
            // Format: <entry key="$USER_HOME$/path/to/project">
            // or: <entry key="C:/path/to/project">
            for line in content.lines() {
                if let Some(start) = line.find("key=\"") {
                    let rest = &line[start + 5..];
                    if let Some(end) = rest.find('"') {
                        let project_path = &rest[..end];
                        // Expand $USER_HOME$
                        let expanded = if project_path.starts_with("$USER_HOME$") {
                            if let Some(home) = dirs::home_dir() {
                                project_path.replace(
                                    "$USER_HOME$",
                                    &home.to_string_lossy(),
                                )
                            } else {
                                continue;
                            }
                        } else {
                            project_path.to_string()
                        };

                        let normalized = expanded.replace('/', "\\");
                        let candidate = std::path::Path::new(&normalized).join(file_name);
                        if candidate.exists() {
                            return Some(candidate.to_string_lossy().to_string());
                        }
                    }
                }
            }
        }
    }

    None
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
        let r = detect_source_file("readme.txt - Notepad", "notepad.exe", &rules());
        assert!(r.is_some());
        assert_eq!(r.unwrap().file_name, Some("readme.txt".into()));
    }

    #[test]
    fn test_notepad_russian_locale() {
        let r = detect_source_file("1 - Блокнот", "Notepad.exe", &rules());
        assert!(r.is_some(), "Should detect file from Russian Notepad title");
        assert_eq!(r.unwrap().file_name, Some("1".into()));
    }

    #[test]
    fn test_notepad_win11_ltr_mark() {
        // Win11 Notepad injects U+200E (LTR mark) before the dash
        let r = detect_source_file("readme.txt \u{200E}- Notepad", "notepad.exe", &rules());
        assert!(r.is_some(), "Should handle LTR mark in Win11 Notepad title");
        assert_eq!(r.unwrap().file_name, Some("readme.txt".into()));
    }

    #[test]
    fn test_notepad_win11_ltr_mark_russian() {
        // Win11 Notepad with Russian locale and LTR mark
        let r = detect_source_file("test.txt \u{200E}- Блокнот", "Notepad.exe", &rules());
        assert!(r.is_some(), "Should handle LTR mark in Russian Win11 Notepad");
        assert_eq!(r.unwrap().file_name, Some("test.txt".into()));
    }

    #[test]
    fn test_notepad_win11_modified_indicator() {
        // Win11 Notepad uses ● before filename for modified files
        let r = detect_source_file("●readme.txt - Notepad", "notepad.exe", &rules());
        assert!(r.is_some(), "Should handle ● modified indicator");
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
        let r = detect_source_file("Google - Google Chrome", "chrome.exe", &rules());
        assert!(r.is_none());
    }

    #[test]
    fn test_terminal_excluded() {
        let r = detect_source_file("C:\\Windows\\System32", "cmd.exe", &rules());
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
        let info = build_result_with_method(
            r"\\wsl$\Ubuntu\home\user\file.py",
            "filepath",
            DetectionMethod::TitleParse,
        );
        assert_eq!(info.kind, SourceFileKind::Wsl);
    }

    #[test]
    fn test_network_path() {
        let info = build_result_with_method(
            r"\\server\share\doc.txt",
            "filepath",
            DetectionMethod::TitleParse,
        );
        assert_eq!(info.kind, SourceFileKind::Network);
    }

    #[test]
    fn test_clipboard_source_metadata_allowlist() {
        assert!(supports_clipboard_source_metadata("code.exe"));
        assert!(supports_clipboard_source_metadata("cursor.exe"));
        assert!(supports_clipboard_source_metadata("vscodium.exe"));
        assert!(supports_clipboard_source_metadata("devenv.exe"));
        assert!(supports_clipboard_source_metadata("winword.exe"));
        assert!(supports_clipboard_source_metadata("notepad++.exe"));
        assert!(!supports_clipboard_source_metadata("chrome.exe"));
    }

    #[test]
    fn test_html_source_url_allowlist_includes_document_apps() {
        assert!(supports_html_source_url("winword.exe"));
        assert!(supports_html_source_url("excel.exe"));
        assert!(supports_html_source_url("powerpnt.exe"));
        assert!(supports_html_source_url("acrord32.exe"));
        assert!(supports_html_source_url("code.exe"));
        assert!(!supports_html_source_url("notepad++.exe"));
    }

    #[test]
    fn test_expanded_jetbrains_rule() {
        let r = detect_source_file(
            "schema.sql - payments - DataGrip",
            "datagrip64.exe",
            &rules(),
        );
        assert!(r.is_some());
        assert_eq!(r.unwrap().file_name, Some("schema.sql".into()));
    }

    #[test]
    fn test_visual_studio_title_detection() {
        let r = detect_source_file(
            "Program.cs - ClipNova.App - Microsoft Visual Studio",
            "devenv.exe",
            &rules(),
        );
        assert!(r.is_some());
        let info = r.unwrap();
        assert_eq!(info.file_name, Some("Program.cs".into()));
        assert_eq!(info.file_path, None);
        assert_eq!(info.meta.method, DetectionMethod::TitleParse);
    }

    #[test]
    fn test_word_document_title_detection_strips_state_suffix() {
        let r = detect_source_file(
            "Quarterly Report.docx - Saved to this PC - Word",
            "winword.exe",
            &rules(),
        );
        assert!(r.is_some());
        let info = r.unwrap();
        assert_eq!(info.file_name, Some("Quarterly Report.docx".into()));
        assert_eq!(info.kind, SourceFileKind::Local);
    }

    #[test]
    fn test_word_unsaved_document_is_marked_unsaved() {
        let r = detect_source_file("Document1 - Word", "winword.exe", &rules());
        assert!(r.is_some());
        let info = r.unwrap();
        assert_eq!(info.file_name, Some("Document1".into()));
        assert_eq!(info.kind, SourceFileKind::Unsaved);
    }

    #[test]
    fn test_excel_document_title_detection() {
        let r = detect_source_file("Budget FY26.xlsx - Excel", "excel.exe", &rules());
        assert!(r.is_some());
        assert_eq!(r.unwrap().file_name, Some("Budget FY26.xlsx".into()));
    }

    #[test]
    fn test_pdf_viewer_title_detection() {
        let r = detect_source_file(
            "design-spec.pdf - Adobe Acrobat Reader",
            "acrord32.exe",
            &rules(),
        );
        assert!(r.is_some());
        let info = r.unwrap();
        assert_eq!(info.file_name, Some("design-spec.pdf".into()));
        assert_eq!(info.meta.method, DetectionMethod::TitleParse);
    }

    #[test]
    fn test_foxit_pdf_title_detection() {
        let r = detect_source_file(
            "contract.pdf - Foxit PDF Editor",
            "foxitpdfeditor.exe",
            &rules(),
        );
        assert!(r.is_some());
        let info = r.unwrap();
        assert_eq!(info.file_name, Some("contract.pdf".into()));
        assert_eq!(info.meta.method, DetectionMethod::TitleParse);
    }

    #[test]
    fn test_libreoffice_writer_title_detection() {
        let r = detect_source_file("draft.odt - LibreOffice Writer", "soffice.bin", &rules());
        assert!(r.is_some());
        let info = r.unwrap();
        assert_eq!(info.file_name, Some("draft.odt".into()));
        assert_eq!(info.meta.method, DetectionMethod::TitleParse);
    }

    #[test]
    fn test_localized_office_state_suffix_is_stripped() {
        let r = detect_source_file(
            "Отчет.docx - Только для чтения - Word",
            "winword.exe",
            &rules(),
        );
        assert!(r.is_some());
        let info = r.unwrap();
        assert_eq!(info.file_name, Some("Отчет.docx".into()));
        assert_eq!(info.kind, SourceFileKind::Local);
    }

    #[test]
    fn test_localized_office_unsaved_titles_are_marked_unsaved() {
        let word = detect_source_file("Документ3 - Word", "winword.exe", &rules()).unwrap();
        assert_eq!(word.file_name, Some("Документ3".into()));
        assert_eq!(word.kind, SourceFileKind::Unsaved);

        let excel = detect_source_file("Книга5 - Excel", "excel.exe", &rules()).unwrap();
        assert_eq!(excel.file_name, Some("Книга5".into()));
        assert_eq!(excel.kind, SourceFileKind::Unsaved);

        let powerpoint =
            detect_source_file("Презентація2 - PowerPoint", "powerpnt.exe", &rules()).unwrap();
        assert_eq!(powerpoint.file_name, Some("Презентація2".into()));
        assert_eq!(powerpoint.kind, SourceFileKind::Unsaved);
    }

    #[test]
    fn test_build_result_from_local_source_url() {
        let info =
            build_result_from_source_url("file:///C:/Users/dev/project/src/main.rs").unwrap();
        assert_eq!(info.file_name, Some("main.rs".into()));
        assert_eq!(
            info.file_path,
            Some(r"C:\Users\dev\project\src\main.rs".into())
        );
        assert_eq!(info.kind, SourceFileKind::Local);
        assert_eq!(info.meta.method, DetectionMethod::ClipboardMeta);
        assert_eq!(info.meta.confidence, SourceConfidence::High);
    }

    #[test]
    fn test_build_result_from_non_file_source_url_is_rejected() {
        assert!(build_result_from_source_url("https://example.com/app.ts").is_none());
    }

    #[test]
    fn test_build_result_from_clipboard_filesystem_path() {
        let info =
            build_result_from_source_value(r"C:\Users\dev\Documents\Report.docx".to_string())
                .unwrap();
        assert_eq!(info.file_name, Some("Report.docx".into()));
        assert_eq!(
            info.file_path,
            Some(r"C:\Users\dev\Documents\Report.docx".into())
        );
        assert_eq!(info.kind, SourceFileKind::Local);
        assert_eq!(info.meta.method, DetectionMethod::ClipboardMeta);
    }

    #[test]
    fn test_build_result_from_clipboard_network_path() {
        let info =
            build_result_from_source_value(r"\\server\share\Minutes.pdf".to_string()).unwrap();
        assert_eq!(info.file_name, Some("Minutes.pdf".into()));
        assert_eq!(info.file_path, Some(r"\\server\share\Minutes.pdf".into()));
        assert_eq!(info.kind, SourceFileKind::Network);
        assert_eq!(info.meta.method, DetectionMethod::ClipboardMeta);
    }

    #[test]
    fn test_extract_source_url_from_html_format_header() {
        let header = "Version:1.0\r\nStartHTML:00000097\r\nEndHTML:00000160\r\nSourceURL:file:///C:/Users/dev/notes.md\r\n";
        assert_eq!(
            extract_source_url_from_html_format(header),
            Some("file:///C:/Users/dev/notes.md".to_string())
        );
    }

    #[test]
    fn test_extract_source_url_from_html_format_base_href() {
        let html = r#"Version:1.0
StartHTML:00000097
EndHTML:00000160
<html><head><base href="file:///C:/Users/dev/Documents/Report.docx"></head><body><!--StartFragment-->Quarterly report<!--EndFragment--></body></html>"#;
        assert_eq!(
            extract_source_url_from_html_format(html),
            Some("file:///C:/Users/dev/Documents/Report.docx".to_string())
        );
    }

    #[test]
    fn test_extract_source_url_from_html_format_unquoted_base_href() {
        let html = r#"Version:1.0
<html><head><base href=file:///C:/Users/dev/Documents/Budget.xlsx></head><body></body></html>"#;
        assert_eq!(
            extract_source_url_from_html_format(html),
            Some("file:///C:/Users/dev/Documents/Budget.xlsx".to_string())
        );
    }

    #[test]
    fn test_extract_filename_from_file_group_descriptor_w() {
        let raw = make_file_group_descriptor_w("Quarterly Report.docx");
        assert_eq!(
            extract_filename_from_file_group_descriptor_w(&raw),
            Some("Quarterly Report.docx".to_string())
        );
    }

    #[test]
    fn test_extract_filename_from_file_group_descriptor_a() {
        let raw = make_file_group_descriptor_a("Minutes.pdf");
        assert_eq!(
            extract_filename_from_file_group_descriptor_a(&raw),
            Some("Minutes.pdf".to_string())
        );
    }

    #[test]
    fn test_extract_source_from_object_descriptor_path() {
        let raw = make_object_descriptor_bytes(r"C:\Users\dev\Documents\Quarterly Report.docx");
        assert_eq!(
            extract_source_from_object_descriptor(&raw),
            Some(r"C:\Users\dev\Documents\Quarterly Report.docx".to_string())
        );
    }

    #[test]
    fn test_extract_source_from_object_descriptor_file_url() {
        let raw = make_object_descriptor_bytes("file:///C:/Users/dev/Documents/Budget.xlsx");
        assert_eq!(
            extract_source_from_object_descriptor(&raw),
            Some("file:///C:/Users/dev/Documents/Budget.xlsx".to_string())
        );
    }

    #[test]
    fn test_build_result_from_descriptor_name_prefers_filename_metadata() {
        let info = build_result_from_descriptor_name("Quarterly Report.docx").unwrap();
        assert_eq!(info.file_name, Some("Quarterly Report.docx".into()));
        assert_eq!(info.file_path, None);
        assert_eq!(info.kind, SourceFileKind::Local);
        assert_eq!(info.meta.method, DetectionMethod::ClipboardMeta);
        assert_eq!(info.meta.confidence, SourceConfidence::Medium);
    }

    #[test]
    fn test_build_result_from_descriptor_name_rejects_non_file_labels() {
        assert!(build_result_from_descriptor_name("Clipboard").is_none());
        assert!(build_result_from_descriptor_name("Microsoft Word").is_none());
    }

    #[test]
    fn test_should_schedule_uia_fallback_only_for_supported_non_high_results() {
        assert!(should_schedule_uia_fallback("Code.exe", None));

        let medium = SourceFileInfo {
            file_name: Some("main.rs".into()),
            file_path: None,
            kind: SourceFileKind::Local,
            meta: SourceFileMeta {
                confidence: SourceConfidence::Medium,
                method: DetectionMethod::TitleParse,
            },
        };
        assert!(should_schedule_uia_fallback("code.exe", Some(&medium)));

        let high = SourceFileInfo {
            file_name: Some("main.rs".into()),
            file_path: Some(r"C:\project\main.rs".into()),
            kind: SourceFileKind::Local,
            meta: SourceFileMeta {
                confidence: SourceConfidence::High,
                method: DetectionMethod::ClipboardMeta,
            },
        };
        assert!(!should_schedule_uia_fallback("code.exe", Some(&high)));
        assert!(!should_schedule_uia_fallback("chrome.exe", None));
    }

    #[test]
    fn test_detect_source_file_from_uia_candidates_prefers_path() {
        let candidates = vec![
            "main.rs — clipnova — Visual Studio Code".to_string(),
            r"C:\Users\dev\clipnova\src\main.rs".to_string(),
        ];

        let info =
            detect_source_file_from_uia_candidates("code.exe", &candidates, &rules()).unwrap();
        assert_eq!(info.file_name, Some("main.rs".into()));
        assert_eq!(
            info.file_path,
            Some(r"C:\Users\dev\clipnova\src\main.rs".into())
        );
        assert_eq!(info.meta.method, DetectionMethod::Uia);
        assert_eq!(info.meta.confidence, SourceConfidence::High);
    }

    #[test]
    fn test_detect_source_file_from_uia_candidates_accepts_filename_and_unsaved() {
        let file_only = vec!["settings.json".to_string()];
        let file_info =
            detect_source_file_from_uia_candidates("notepad.exe", &file_only, &rules()).unwrap();
        assert_eq!(file_info.file_name, Some("settings.json".into()));
        assert_eq!(file_info.file_path, None);
        assert_eq!(file_info.meta.method, DetectionMethod::Uia);

        let unsaved = vec!["Untitled-7".to_string()];
        let unsaved_info =
            detect_source_file_from_uia_candidates("code.exe", &unsaved, &rules()).unwrap();
        assert_eq!(unsaved_info.kind, SourceFileKind::Unsaved);
        assert_eq!(unsaved_info.meta.method, DetectionMethod::Uia);
    }

    #[test]
    fn test_is_better_source_candidate_prefers_higher_confidence_and_paths() {
        let existing = SourceFileInfo {
            file_name: Some("main.rs".into()),
            file_path: None,
            kind: SourceFileKind::Local,
            meta: SourceFileMeta {
                confidence: SourceConfidence::Medium,
                method: DetectionMethod::TitleParse,
            },
        };
        let better = SourceFileInfo {
            file_name: Some("main.rs".into()),
            file_path: Some(r"C:\project\main.rs".into()),
            kind: SourceFileKind::Local,
            meta: SourceFileMeta {
                confidence: SourceConfidence::High,
                method: DetectionMethod::Uia,
            },
        };
        let same_rank_path = SourceFileInfo {
            file_name: Some("main.rs".into()),
            file_path: Some(r"C:\project\main.rs".into()),
            kind: SourceFileKind::Local,
            meta: SourceFileMeta {
                confidence: SourceConfidence::Medium,
                method: DetectionMethod::Uia,
            },
        };

        assert!(is_better_source_candidate(&better, Some(&existing)));
        assert!(is_better_source_candidate(&same_rank_path, Some(&existing)));
        assert!(!is_better_source_candidate(&existing, Some(&better)));
    }

    #[test]
    fn test_should_schedule_uia_for_document_apps() {
        assert!(should_schedule_uia_fallback("winword.exe", None));
        assert!(should_schedule_uia_fallback("devenv.exe", None));
        assert!(should_schedule_uia_fallback("sumatrapdf.exe", None));
        assert!(should_schedule_uia_fallback("foxitpdfeditor.exe", None));
        assert!(should_schedule_uia_fallback("soffice.bin", None));
    }

    #[test]
    fn test_looks_like_source_location_candidate() {
        assert!(looks_like_source_location_candidate(
            r"C:\Users\dev\Documents\Report.docx"
        ));
        assert!(looks_like_source_location_candidate(
            "file:///C:/Users/dev/Documents/Report.docx"
        ));
        assert!(!looks_like_source_location_candidate("settings.json"));
        assert!(!looks_like_source_location_candidate("Editor"));
    }

    fn make_file_group_descriptor_w(file_name: &str) -> Vec<u8> {
        const FILEGROUPDESCRIPTOR_COUNT_BYTES: usize = 4;
        const FILEDESCRIPTOR_FILENAME_OFFSET: usize = 72;
        const FILEDESCRIPTORW_BYTES: usize = 72 + (260 * 2);

        let mut raw = vec![0u8; FILEGROUPDESCRIPTOR_COUNT_BYTES + FILEDESCRIPTORW_BYTES];
        raw[0..4].copy_from_slice(&1u32.to_le_bytes());

        let start = FILEGROUPDESCRIPTOR_COUNT_BYTES + FILEDESCRIPTOR_FILENAME_OFFSET;
        for (idx, code_unit) in file_name.encode_utf16().take(259).enumerate() {
            let bytes = code_unit.to_le_bytes();
            let offset = start + (idx * 2);
            raw[offset] = bytes[0];
            raw[offset + 1] = bytes[1];
        }

        raw
    }

    fn make_file_group_descriptor_a(file_name: &str) -> Vec<u8> {
        const FILEGROUPDESCRIPTOR_COUNT_BYTES: usize = 4;
        const FILEDESCRIPTOR_FILENAME_OFFSET: usize = 72;
        const FILEDESCRIPTORA_BYTES: usize = 72 + 260;

        let mut raw = vec![0u8; FILEGROUPDESCRIPTOR_COUNT_BYTES + FILEDESCRIPTORA_BYTES];
        raw[0..4].copy_from_slice(&1u32.to_le_bytes());

        let start = FILEGROUPDESCRIPTOR_COUNT_BYTES + FILEDESCRIPTOR_FILENAME_OFFSET;
        let bytes = file_name.as_bytes();
        let len = bytes.len().min(259);
        raw[start..start + len].copy_from_slice(&bytes[..len]);

        raw
    }

    fn make_object_descriptor_bytes(source: &str) -> Vec<u8> {
        const OBJECT_DESCRIPTOR_MIN_BYTES: usize = 52;
        const SRC_OFFSET_FIELD_OFFSET: usize = 48;

        let mut raw = vec![0u8; OBJECT_DESCRIPTOR_MIN_BYTES];
        raw[0..4].copy_from_slice(&(OBJECT_DESCRIPTOR_MIN_BYTES as u32).to_le_bytes());
        raw[SRC_OFFSET_FIELD_OFFSET..OBJECT_DESCRIPTOR_MIN_BYTES]
            .copy_from_slice(&(OBJECT_DESCRIPTOR_MIN_BYTES as u32).to_le_bytes());
        raw.extend_from_slice(source.as_bytes());
        raw.push(0);
        raw
    }

    // ── Project Detection Tests ──

    #[test]
    fn test_detect_project_vscode() {
        let result = detect_project_from_title(
            "source_file.rs — clipnova — Visual Studio Code",
            "Code.exe",
        );
        assert_eq!(result, Some("clipnova".to_string()));
    }

    #[test]
    fn test_detect_project_jetbrains() {
        let result = detect_project_from_title(
            "main.kt — my-project — WebStorm",
            "webstorm64.exe",
        );
        assert_eq!(result, Some("my-project".to_string()));
    }

    #[test]
    fn test_detect_project_vscode_dash() {
        let result = detect_project_from_title(
            "index.ts - my-app - Visual Studio Code",
            "Code.exe",
        );
        assert_eq!(result, Some("my-app".to_string()));
    }

    #[test]
    fn test_detect_project_non_editor() {
        let result = detect_project_from_title(
            "readme.txt - Notepad",
            "notepad.exe",
        );
        assert_eq!(result, None);
    }

    #[test]
    fn test_detect_project_two_segments_only() {
        // Only 2 segments: file — App (no project)
        let result = detect_project_from_title(
            "file.rs — Visual Studio Code",
            "Code.exe",
        );
        assert_eq!(result, None);
    }

    #[test]
    fn test_resolve_project_root_clipnova() {
        // This test uses the actual Clipnova project structure.
        // src-tauri/ has its own Cargo.toml, so it's the nearest project root.
        let result = resolve_project_root(r"E:\Clipnova\src-tauri\src\source_file.rs");
        assert!(result.is_some(), "Should find project root for Clipnova");
        let info = result.unwrap();
        assert_eq!(info.project_name, Some("src-tauri".to_string()));
        assert!(info.project_path.is_some());
    }

    // ── P2: Recent Documents Resolver Tests ──

    #[test]
    fn test_decode_vscode_uri() {
        let result = decode_vscode_uri("file:///c%3A/Users/dev/project");
        assert_eq!(result, Some("c:\\Users\\dev\\project".to_string()));
    }

    #[test]
    fn test_decode_vscode_uri_with_spaces() {
        let result = decode_vscode_uri("file:///c%3A/My%20Documents/project");
        assert_eq!(result, Some("c:\\My Documents\\project".to_string()));
    }

    #[test]
    fn test_decode_vscode_uri_not_file() {
        let result = decode_vscode_uri("https://example.com");
        assert_eq!(result, None);
    }

    #[test]
    fn test_resolve_full_path_empty_name() {
        let result = resolve_full_path_from_recent("", "code.exe");
        assert_eq!(result, None);
    }

    #[test]
    fn test_parse_lnk_rejects_small_file() {
        let result = parse_lnk_target(std::path::Path::new("nonexistent.lnk"));
        assert_eq!(result, None);
    }

    #[test]
    fn test_parse_lnk_rejects_invalid_magic() {
        // Create a temp file with wrong magic bytes
        let tmp = std::env::temp_dir().join("test_bad_magic.lnk");
        let data = vec![0u8; 100];
        std::fs::write(&tmp, &data).unwrap();
        let result = parse_lnk_target(&tmp);
        let _ = std::fs::remove_file(&tmp);
        assert_eq!(result, None);
    }
}
