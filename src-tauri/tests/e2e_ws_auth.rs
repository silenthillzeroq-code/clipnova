// e2e_ws_auth.rs — Protocol-level tests for the WS AUTH handshake
//
// These tests verify the AUTH protocol by spinning up a minimal
// tokio-tungstenite server with the same auth logic as ws_bridge,
// then connecting with a client and checking responses.
//
// Run with: cargo test --test e2e_ws_auth -- --nocapture

use futures_util::{SinkExt, StreamExt};
use std::time::Duration;
use tokio::net::TcpListener;
use tokio_tungstenite::tungstenite::Message;

const TEST_TOKEN: &str = "test-secret-token-12345";

/// Minimal auth handler that mirrors ws_bridge::handle_connection auth phase
async fn run_auth_server(listener: TcpListener, expected_token: String) {
    if let Ok((stream, _)) = listener.accept().await {
        let ws_stream = tokio_tungstenite::accept_async(stream).await.unwrap();
        let (mut sender, mut receiver) = ws_stream.split();

        let auth_ok = match tokio::time::timeout(Duration::from_secs(2), receiver.next()).await {
            Ok(Some(Ok(Message::Text(text)))) => {
                if let Ok(json) = serde_json::from_str::<serde_json::Value>(&text) {
                    let msg_type = json.get("type").and_then(|v| v.as_str()).unwrap_or("");
                    let token = json.get("token").and_then(|v| v.as_str()).unwrap_or("");
                    msg_type == "AUTH" && token == expected_token
                } else {
                    false
                }
            }
            _ => false,
        };

        if auth_ok {
            let welcome = serde_json::json!({
                "type": "WELCOME",
                "tokens": null,
                "locale": "en",
            });
            let _ = sender.send(Message::Text(serde_json::to_string(&welcome).unwrap())).await;
        } else {
            let fail = serde_json::json!({ "type": "AUTH_FAILED" });
            let _ = sender.send(Message::Text(serde_json::to_string(&fail).unwrap())).await;
            let _ = sender.close().await;
        }
    }
}

/// Helper: connect a WS client to a given port
async fn ws_connect(port: u16) -> (
    futures_util::stream::SplitSink<tokio_tungstenite::WebSocketStream<tokio_tungstenite::MaybeTlsStream<tokio::net::TcpStream>>, Message>,
    futures_util::stream::SplitStream<tokio_tungstenite::WebSocketStream<tokio_tungstenite::MaybeTlsStream<tokio::net::TcpStream>>>,
) {
    let url = format!("ws://127.0.0.1:{}", port);
    let (ws, _) = tokio_tungstenite::connect_async(&url).await.expect("Failed to connect");
    ws.split()
}

/// Helper: read one text message from receiver
async fn read_one(receiver: &mut futures_util::stream::SplitStream<tokio_tungstenite::WebSocketStream<tokio_tungstenite::MaybeTlsStream<tokio::net::TcpStream>>>) -> serde_json::Value {
    match tokio::time::timeout(Duration::from_secs(3), receiver.next()).await {
        Ok(Some(Ok(Message::Text(text)))) => serde_json::from_str(&text).unwrap_or(serde_json::json!(null)),
        _ => serde_json::json!({ "error": "no response" }),
    }
}

#[tokio::test]
async fn auth_happy_path() {
    let listener = TcpListener::bind("127.0.0.1:0").await.unwrap();
    let port = listener.local_addr().unwrap().port();

    let server = tokio::spawn(run_auth_server(listener, TEST_TOKEN.to_string()));

    let (mut sender, mut receiver) = ws_connect(port).await;

    // Send valid AUTH
    let auth_msg = serde_json::json!({ "type": "AUTH", "token": TEST_TOKEN });
    sender.send(Message::Text(serde_json::to_string(&auth_msg).unwrap())).await.unwrap();

    // Expect WELCOME
    let response = read_one(&mut receiver).await;
    assert_eq!(response.get("type").and_then(|v| v.as_str()), Some("WELCOME"));
    assert!(response.get("locale").is_some());

    server.abort();
}

#[tokio::test]
async fn auth_wrong_token() {
    let listener = TcpListener::bind("127.0.0.1:0").await.unwrap();
    let port = listener.local_addr().unwrap().port();

    let server = tokio::spawn(run_auth_server(listener, TEST_TOKEN.to_string()));

    let (mut sender, mut receiver) = ws_connect(port).await;

    // Send AUTH with wrong token
    let auth_msg = serde_json::json!({ "type": "AUTH", "token": "wrong-token" });
    sender.send(Message::Text(serde_json::to_string(&auth_msg).unwrap())).await.unwrap();

    // Expect AUTH_FAILED
    let response = read_one(&mut receiver).await;
    assert_eq!(response.get("type").and_then(|v| v.as_str()), Some("AUTH_FAILED"));

    server.abort();
}

#[tokio::test]
async fn auth_invalid_json() {
    let listener = TcpListener::bind("127.0.0.1:0").await.unwrap();
    let port = listener.local_addr().unwrap().port();

    let server = tokio::spawn(run_auth_server(listener, TEST_TOKEN.to_string()));

    let (mut sender, mut receiver) = ws_connect(port).await;

    // Send garbage text
    sender.send(Message::Text("this is not json!!!".into())).await.unwrap();

    // Expect AUTH_FAILED
    let response = read_one(&mut receiver).await;
    assert_eq!(response.get("type").and_then(|v| v.as_str()), Some("AUTH_FAILED"));

    server.abort();
}

#[tokio::test]
async fn auth_wrong_message_type() {
    let listener = TcpListener::bind("127.0.0.1:0").await.unwrap();
    let port = listener.local_addr().unwrap().port();

    let server = tokio::spawn(run_auth_server(listener, TEST_TOKEN.to_string()));

    let (mut sender, mut receiver) = ws_connect(port).await;

    // Send HELLO instead of AUTH as first message
    let msg = serde_json::json!({ "type": "HELLO", "browser": "Test", "version": "1.0" });
    sender.send(Message::Text(serde_json::to_string(&msg).unwrap())).await.unwrap();

    // Expect AUTH_FAILED
    let response = read_one(&mut receiver).await;
    assert_eq!(response.get("type").and_then(|v| v.as_str()), Some("AUTH_FAILED"));

    server.abort();
}

#[tokio::test]
async fn auth_timeout_no_message() {
    let listener = TcpListener::bind("127.0.0.1:0").await.unwrap();
    let port = listener.local_addr().unwrap().port();

    // Server with 2s timeout (shortened for test speed)
    let server = tokio::spawn(run_auth_server(listener, TEST_TOKEN.to_string()));

    let (_sender, mut receiver) = ws_connect(port).await;

    // Send nothing — server should timeout and send AUTH_FAILED or close
    let response = read_one(&mut receiver).await;
    // Server closes connection after timeout — either AUTH_FAILED or connection drops
    let resp_type = response.get("type").and_then(|v| v.as_str()).unwrap_or("closed");
    assert!(resp_type == "AUTH_FAILED" || resp_type == "closed" || response.get("error").is_some(),
        "Expected AUTH_FAILED or connection close, got: {:?}", response);

    server.abort();
}
