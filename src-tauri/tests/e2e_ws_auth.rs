// e2e_ws_auth.rs — production-handler tests for the WS AUTH handshake
//
// These tests drive the real ws_bridge connection handler, not a duplicated
// miniature auth server. Each test spins up a temporary listener, injects a
// test-only bridge state with an isolated token, and asserts the protocol
// responses seen by a WebSocket client.

use futures_util::{SinkExt, StreamExt};
use std::sync::Arc;
use std::time::Duration;
use tauri_app_lib::database::Database;
use tauri_app_lib::ws_bridge::{handle_connection_for_test, test_state, WsState};
use tempfile::tempdir;
use tokio::net::{TcpListener, TcpStream};
use tokio_tungstenite::tungstenite::Message;

const TEST_TOKEN: &str = "test-secret-token-12345";

async fn spawn_bridge_server() -> (u16, Arc<Database>, WsState, tokio::task::JoinHandle<()>) {
    let temp_dir = tempdir().expect("tempdir");
    let app_data_dir = temp_dir.keep();

    let db = Arc::new(Database::new(app_data_dir.clone()).expect("database"));
    let state = test_state(&app_data_dir, TEST_TOKEN.to_string());

    let listener = TcpListener::bind("127.0.0.1:0").await.expect("bind");
    let port = listener.local_addr().expect("local addr").port();

    let db_clone = db.clone();
    let state_clone = state.clone();

    let server = tokio::spawn(async move {
        if let Ok((stream, _)) = listener.accept().await {
            let _ = handle_connection_for_test(stream, db_clone, state_clone).await;
        }
    });

    (port, db, state, server)
}

async fn ws_connect(
    port: u16,
) -> (
    futures_util::stream::SplitSink<
        tokio_tungstenite::WebSocketStream<tokio_tungstenite::MaybeTlsStream<TcpStream>>,
        Message,
    >,
    futures_util::stream::SplitStream<
        tokio_tungstenite::WebSocketStream<tokio_tungstenite::MaybeTlsStream<TcpStream>>,
    >,
) {
    let url = format!("ws://127.0.0.1:{port}");
    let (ws, _) = tokio_tungstenite::connect_async(&url)
        .await
        .expect("ws connect");
    ws.split()
}

async fn read_one(
    receiver: &mut futures_util::stream::SplitStream<
        tokio_tungstenite::WebSocketStream<tokio_tungstenite::MaybeTlsStream<TcpStream>>,
    >,
) -> serde_json::Value {
    match tokio::time::timeout(Duration::from_secs(3), receiver.next()).await {
        Ok(Some(Ok(Message::Text(text)))) => {
            serde_json::from_str(&text).unwrap_or_else(|_| serde_json::json!(null))
        }
        Ok(Some(Ok(_))) => serde_json::json!({ "error": "non_text_message" }),
        Ok(Some(Err(err))) => serde_json::json!({ "error": err.to_string() }),
        Ok(None) => serde_json::json!({ "error": "closed" }),
        Err(_) => serde_json::json!({ "error": "timeout" }),
    }
}

#[tokio::test]
async fn auth_happy_path_uses_real_handler() {
    let (port, _db, state, server) = spawn_bridge_server().await;
    let (mut sender, mut receiver) = ws_connect(port).await;

    let auth_msg = serde_json::json!({ "type": "AUTH", "token": TEST_TOKEN });
    sender
        .send(Message::Text(
            serde_json::to_string(&auth_msg).unwrap().into(),
        ))
        .await
        .unwrap();

    let welcome = read_one(&mut receiver).await;
    assert_eq!(
        welcome.get("type").and_then(|v| v.as_str()),
        Some("WELCOME")
    );
    assert_eq!(welcome.get("locale").and_then(|v| v.as_str()), Some("en"));

    let hello = serde_json::json!({ "type": "HELLO", "browser": "TestBrowser", "version": "1.0" });
    sender
        .send(Message::Text(serde_json::to_string(&hello).unwrap().into()))
        .await
        .unwrap();

    tokio::time::sleep(Duration::from_millis(50)).await;

    let bridge = state.lock().await;
    assert_eq!(bridge.browsers.len(), 1);
    assert_eq!(bridge.browsers[0].browser, "TestBrowser");
    assert_eq!(bridge.browsers[0].version, "1.0");
    drop(bridge);

    server.abort();
}

#[tokio::test]
async fn auth_wrong_token_returns_auth_failed() {
    let (port, _db, state, server) = spawn_bridge_server().await;
    let (mut sender, mut receiver) = ws_connect(port).await;

    let auth_msg = serde_json::json!({ "type": "AUTH", "token": "wrong-token" });
    sender
        .send(Message::Text(
            serde_json::to_string(&auth_msg).unwrap().into(),
        ))
        .await
        .unwrap();

    let response = read_one(&mut receiver).await;
    assert_eq!(
        response.get("type").and_then(|v| v.as_str()),
        Some("AUTH_FAILED")
    );

    let bridge = state.lock().await;
    assert_eq!(bridge.auth_failures, 1);
    drop(bridge);

    server.abort();
}

#[tokio::test]
async fn auth_invalid_json_returns_auth_failed() {
    let (port, _db, state, server) = spawn_bridge_server().await;
    let (mut sender, mut receiver) = ws_connect(port).await;

    sender
        .send(Message::Text("this is not json!!!".into()))
        .await
        .unwrap();

    let response = read_one(&mut receiver).await;
    assert_eq!(
        response.get("type").and_then(|v| v.as_str()),
        Some("AUTH_FAILED")
    );

    let bridge = state.lock().await;
    assert_eq!(bridge.auth_failures, 1);
    drop(bridge);

    server.abort();
}

#[tokio::test]
async fn auth_wrong_message_type_returns_auth_failed() {
    let (port, _db, state, server) = spawn_bridge_server().await;
    let (mut sender, mut receiver) = ws_connect(port).await;

    let msg = serde_json::json!({ "type": "HELLO", "browser": "Test", "version": "1.0" });
    sender
        .send(Message::Text(serde_json::to_string(&msg).unwrap().into()))
        .await
        .unwrap();

    let response = read_one(&mut receiver).await;
    assert_eq!(
        response.get("type").and_then(|v| v.as_str()),
        Some("AUTH_FAILED")
    );

    let bridge = state.lock().await;
    assert_eq!(bridge.auth_failures, 1);
    drop(bridge);

    server.abort();
}

#[tokio::test]
async fn auth_timeout_without_first_message_is_rejected() {
    let (port, _db, state, server) = spawn_bridge_server().await;
    let (_sender, mut receiver) = ws_connect(port).await;

    let response = match tokio::time::timeout(Duration::from_secs(7), receiver.next()).await {
        Ok(Some(Ok(Message::Text(text)))) => {
            serde_json::from_str(&text).unwrap_or_else(|_| serde_json::json!(null))
        }
        Ok(Some(Ok(_))) => serde_json::json!({ "error": "non_text_message" }),
        Ok(Some(Err(err))) => serde_json::json!({ "error": err.to_string() }),
        Ok(None) => serde_json::json!({ "error": "closed" }),
        Err(_) => serde_json::json!({ "error": "timeout" }),
    };
    let resp_type = response
        .get("type")
        .and_then(|v| v.as_str())
        .unwrap_or("closed");
    assert!(
        resp_type == "AUTH_FAILED" || response.get("error").is_some(),
        "Expected AUTH_FAILED or closed connection, got: {:?}",
        response
    );

    let _ = server.await;

    let bridge = state.lock().await;
    assert_eq!(bridge.auth_failures, 1);
    drop(bridge);
}
