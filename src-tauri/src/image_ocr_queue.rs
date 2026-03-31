use crate::commands;
use crate::database::{Clip, Database};
use std::collections::VecDeque;
use std::sync::{mpsc, Arc};
use std::thread;
use std::time::{Duration, Instant};
use tauri::{AppHandle, Emitter, Manager};

const OCR_IDLE_DELAY: Duration = Duration::from_secs(2);

enum ImageOcrQueueCommand {
    Enqueue(String),
    EnqueueBatch(Vec<String>),
}

pub struct ImageOcrQueueManager {
    sender: mpsc::Sender<ImageOcrQueueCommand>,
    db: Arc<Database>,
}

impl ImageOcrQueueManager {
    pub fn new(app: AppHandle, db: Arc<Database>) -> Self {
        let (sender, receiver) = mpsc::channel::<ImageOcrQueueCommand>();
        let worker_app = app.clone();
        let worker_db = db.clone();

        thread::spawn(move || {
            run_queue_loop(worker_app, worker_db, receiver);
        });

        Self { sender, db }
    }

    pub fn enqueue_clip(&self, clip_id: String) -> Result<(), String> {
        self.db.mark_clip_ocr_pending(&clip_id)?;
        self.sender
            .send(ImageOcrQueueCommand::Enqueue(clip_id))
            .map_err(|_| "Image OCR queue worker is unavailable".to_string())
    }

    pub fn enqueue_many(&self, clip_ids: Vec<String>) -> Result<usize, String> {
        if clip_ids.is_empty() {
            return Ok(0);
        }

        let count = self.db.mark_clips_ocr_pending(&clip_ids)?;
        if count == 0 {
            return Ok(0);
        }

        self.sender
            .send(ImageOcrQueueCommand::EnqueueBatch(clip_ids))
            .map_err(|_| "Image OCR queue worker is unavailable".to_string())?;
        Ok(count)
    }
}

fn run_queue_loop(
    app: AppHandle,
    db: Arc<Database>,
    receiver: mpsc::Receiver<ImageOcrQueueCommand>,
) {
    let mut pending = VecDeque::<String>::new();
    let mut last_enqueue_at: Option<Instant> = None;

    loop {
        let timeout = if pending.is_empty() {
            Duration::from_secs(60)
        } else {
            let remaining = last_enqueue_at
                .map(|last| OCR_IDLE_DELAY.saturating_sub(last.elapsed()))
                .unwrap_or(Duration::ZERO);
            remaining.max(Duration::from_millis(1))
        };

        match receiver.recv_timeout(timeout) {
            Ok(ImageOcrQueueCommand::Enqueue(clip_id)) => {
                pending.push_back(clip_id);
                last_enqueue_at = Some(Instant::now());
            }
            Ok(ImageOcrQueueCommand::EnqueueBatch(clip_ids)) => {
                for clip_id in clip_ids {
                    pending.push_back(clip_id);
                }
                last_enqueue_at = Some(Instant::now());
            }
            Err(mpsc::RecvTimeoutError::Timeout) => {
                if is_user_interacting(&app) {
                    last_enqueue_at = Some(Instant::now());
                    continue;
                }

                let Some(clip_id) = pending.pop_front() else {
                    continue;
                };

                last_enqueue_at = None;

                if let Err(error) = process_queued_clip(&app, &db, &clip_id) {
                    eprintln!("[Clipnova OCR] failed for {}: {}", clip_id, error);
                }
            }
            Err(mpsc::RecvTimeoutError::Disconnected) => break,
        }
    }
}

fn process_queued_clip(app: &AppHandle, db: &Arc<Database>, clip_id: &str) -> Result<(), String> {
    let clip = db.get_clip_by_id(clip_id)?;
    if !matches!(
        clip.ocr_status.as_deref(),
        None | Some("none") | Some("pending") | Some("processing")
    ) {
        return Ok(());
    }
    if clip.deleted {
        return Ok(());
    }
    if clip.content_type != "image" {
        let updated = db.save_clip_ocr_error(clip_id, "Clip is not an image")?;
        emit_clip_updated(app, &updated);
        return Ok(());
    }

    let _ = db.mark_clip_ocr_processing(clip_id)?;
    let data_uri =
        commands::resolve_image_clip_data_uri(&clip.content, &db.app_data_dir, Some(&clip.id))?;

    match commands::windows_ocr_fallback(&data_uri) {
        Ok(text) => {
            let updated = db.save_clip_ocr_text(clip_id, &text)?;
            emit_clip_updated(app, &updated);
            Ok(())
        }
        Err(error) => {
            let updated = db.save_clip_ocr_error(clip_id, &error)?;
            emit_clip_updated(app, &updated);
            Err(error)
        }
    }
}

fn emit_clip_updated(app: &AppHandle, clip: &Clip) {
    if let Err(error) = app.emit("clip:updated", clip) {
        eprintln!(
            "[Clipnova OCR] failed to emit clip:updated for {}: {}",
            clip.id, error
        );
    }
}

fn is_user_interacting(app: &AppHandle) -> bool {
    if crate::quick_paste_window::is_popup_open() || crate::tray_hub_window::is_popup_open() {
        return true;
    }

    let Some(main_window) = app.get_webview_window("main") else {
        return false;
    };

    main_window.is_focused().unwrap_or(false)
}
