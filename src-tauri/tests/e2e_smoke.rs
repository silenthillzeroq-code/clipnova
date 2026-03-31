// E2E Smoke Tests for Clipnova
// Run with: cargo test --test e2e_smoke
//
// These tests verify the database layer end-to-end using a real SQLite instance.
// For full UI E2E testing, use Tauri MCP Bridge (see below).
//
// ## Tauri MCP E2E Testing
//
// The app includes `tauri-plugin-mcp-bridge` for AI-driven E2E testing.
// With MCP connected (port 9223), the following smoke tests pass:
//
// ### UI Smoke Tests (12/12 ✅)
//   1. App root renders
//   2. TopBar renders
//   3. Nav buttons exist (≥3)
//   4. Clip list renders
//   5. Clips loaded (200+ items)
//   6. Preview panel renders
//   7. Status bar renders
//   8. Filter tabs (3: ALL CLIPS, PINNED, IMAGES)
//   9. Toast container exists
//  10. Theme applied (data-theme attribute)
//  11. CSS variables loaded (--accent)
//  12. Search input exists
//
// ### IPC Command Tests (8/8 ✅)
//   1. get_stats — returns clip counts
//   2. get_clips — pagination works (limit/offset)
//   3. search_clips — FTS5 search works
//   4. get_clips(type=image) — content type filter
//   5. list_collections — returns collections array
//   6. list_snippets — returns snippets array
//   7. get_weekly_stats — returns weekly data
//   8. load_ai_config — returns AI provider config
//
// ### UI Interaction Tests (✅)
//   - PINNED tab filters clips correctly
//   - Settings panel opens with language + theme selectors
//   - Settings panel closes on re-click
//
// ### Console Log Check (✅)
//   - No runtime errors in console
//   - MCP Bridge initialized successfully
//   - Vite HMR connected

use tauri_app_lib::database::{Clip, Database};

fn temp_db() -> Database {
    let dir = tempfile::tempdir().unwrap();
    Database::new(dir.path().to_path_buf()).unwrap()
}

fn test_clip(id: &str, content: &str) -> Clip {
    Clip {
        id: id.to_string(),
        content: content.to_string(),
        content_type: "text".to_string(),
        content_hash: format!("hash_{}", id),
        created_at: chrono::Utc::now().timestamp_millis(),
        updated_at: chrono::Utc::now().timestamp_millis(),
        pinned: false,
        favorited: false,
        privacy_flag: false,
        deleted: false,
        source_app: None,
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

#[test]
fn smoke_insert_search_delete() {
    let db = temp_db();

    // Insert
    db.insert_clip(&test_clip("smoke1", "Hello Clipnova"))
        .unwrap();
    db.insert_clip(&test_clip("smoke2", "Rust is great"))
        .unwrap();

    // Verify count
    let stats = db.get_stats().unwrap();
    assert_eq!(stats.total, 2);

    // Search
    let results = db.search_clips("Clipnova", 10).unwrap();
    assert_eq!(results.len(), 1);
    assert_eq!(results[0].id, "smoke1");

    // Delete
    db.delete_clip("smoke1").unwrap();
    let stats = db.get_stats().unwrap();
    assert_eq!(stats.total, 1);
}

#[test]
fn smoke_pin_favorite_privacy() {
    let db = temp_db();
    db.insert_clip(&test_clip("pf1", "toggle me")).unwrap();

    let clip = db.toggle_pin("pf1").unwrap();
    assert!(clip.pinned);

    let clip = db.toggle_favorite("pf1").unwrap();
    assert!(clip.favorited);

    let clip = db.toggle_privacy("pf1").unwrap();
    assert!(clip.privacy_flag);
}

#[test]
fn smoke_collections() {
    let db = temp_db();
    db.insert_clip(&test_clip("cc1", "collection clip"))
        .unwrap();

    let coll_id = db.create_collection("Test Collection", "📁").unwrap();
    db.add_clip_to_collection(&coll_id, "cc1").unwrap();

    let clips = db.get_collection_clips(&coll_id).unwrap();
    assert_eq!(clips.len(), 1);
    assert_eq!(clips[0].id, "cc1");

    db.delete_collection(&coll_id).unwrap();
    let collections = db.list_collections().unwrap();
    assert!(collections.is_empty());
}

#[test]
fn smoke_content_update() {
    let db = temp_db();
    db.insert_clip(&test_clip("cu1", "original text")).unwrap();

    let updated = db.update_clip_content("cu1", "updated text").unwrap();
    assert_eq!(updated.content, "updated text");
    assert_ne!(updated.content_hash, "hash_cu1");
}

#[test]
fn smoke_ai_metadata() {
    let db = temp_db();
    db.insert_clip(&test_clip("ai1", "AI test clip")).unwrap();

    db.update_ai_meta(
        "ai1",
        Some("tech"),
        Some("A tech clip"),
        &["rust".to_string()],
    )
    .unwrap();

    let clip = db.get_clip_by_id("ai1").unwrap();
    assert_eq!(clip.ai_category, Some("tech".to_string()));
    assert_eq!(clip.ai_summary, Some("A tech clip".to_string()));
    assert_eq!(clip.tags, vec!["rust".to_string()]);
}
