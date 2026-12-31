//! Only the browser copy and the window test start this server.
use std::convert::Infallible;

use axum::{
    Router,
    body::{Body, Bytes},
    http::{HeaderMap, StatusCode, Uri},
    response::{IntoResponse, Response},
};
use futures_util::{StreamExt, stream};
use serde_json::{Value, json};

pub const KEY: &str = "other-invented-key";

pub async fn start(
    inspect: impl Fn(&str, &HeaderMap, &Value) + Clone + Send + Sync + 'static,
) -> u16 {
    let listener = tokio::net::TcpListener::bind(("127.0.0.1", 0))
        .await
        .unwrap();
    let port = listener.local_addr().unwrap().port();
    let router = Router::new().fallback(move |uri: Uri, headers: HeaderMap, bytes: Bytes| {
        let inspect = inspect.clone();
        async move {
            let body: Value = if bytes.is_empty() {
                Value::Null
            } else {
                serde_json::from_slice(&bytes).unwrap()
            };
            inspect(uri.path(), &headers, &body);
            reply(&uri, &body)
        }
    });
    tokio::spawn(async move { axum::serve(listener, router).await.unwrap() });
    port
}

fn reply(uri: &Uri, body: &Value) -> Response {
    let path = uri.path();
    let json = |value: Value| ([("content-type", "application/json")], value.to_string());
    if body.is_null() {
        return json(match path {
            "/v1beta/models" if uri.query().is_some_and(|q| q.ends_with("pageToken=next")) => json!({"models":[{"name":"models/model-a","displayName":"Model A"}]}),
            "/v1beta/models" => json!({"models":[{"name":KEY}],"nextPageToken":"next"}),
            "/v1/api-key" => json!({"team_blocked":false,"api_key_blocked":false}),
            "/api/v1/key" => json!({"data":{"limit_remaining":2.5}}),
            "/user/balance" => json!({"balance_infos":[{"currency":"USD","total_balance":"2.50"}]}),
            "/v1/users/me/balance" => json!({"data":{"available_balance":2.50}}),
            "/api/v1/endpoints/zdr" => json!({"data":[{"model_id":"model-a","tag":"host-a","safety_retention":false},
                {"model_id":"model-a","tag":"host-b","safety_retention":true}]}),
            _ => json!({"data":[{"id":"model-a","pricing":{"prompt":"0.000001","completion":"0.000002"}},{"id":KEY}]}),
        })
        .into_response();
    }
    let model = body["model"].as_str().unwrap_or_default();
    let usage = json!({"prompt_tokens":7,"completion_tokens":2,"cost":0.003});
    match model {
        "plain" => return json(json!({"choices":[{"message":{"content":"Hello"},"finish_reason":"stop"}],"usage":usage})).into_response(),
        "busy" => return (StatusCode::TOO_MANY_REQUESTS, [("retry-after", "1")], KEY).into_response(),
        "refused" => return (StatusCode::UNAUTHORIZED, json(json!({"error":{"message":KEY}}))).into_response(),
        _ => {}
    }
    let events = if model == "at-limit" {
        if path.ends_with("/messages") {
            // No updated usage. The byte estimate must still stop before the next event.
            vec![
                json!({"type":"message_start","message":{"usage":{"input_tokens":7,"output_tokens":0}}}),
                json!({"type":"content_block_delta","delta":{"type":"text_delta","text":"Hello".repeat(4000)}}),
                json!({"type":"content_block_delta","delta":{"type":"text_delta","text":"Too late"}}),
                json!({"type":"message_delta","delta":{"stop_reason":"end_turn"}}),
                json!({"type":"message_stop"}),
            ]
        } else if path.ends_with("/responses") {
            vec![
                json!({"type":"response.output_text.delta","delta":"Hello"}),
                json!({"type":"response.incomplete","response":{"incomplete_details":{"reason":"max_output_tokens"}}}),
            ]
        } else {
            if body.get("max_tokens").is_some() {
                return StatusCode::BAD_REQUEST.into_response();
            }
            vec![
                json!({"choices":[{"delta":{"content":"Hello"}}]}),
                json!({"choices":[],"usage":{"completion_tokens":5000}}),
                json!({"choices":[{"delta":{"content":"Too late"},"finish_reason":"stop"}]}),
            ]
        }
    } else if path.ends_with("/responses") {
        vec![
            json!({"type":"response.output_text.delta","delta":"Hello"}),
            json!({"type":"response.completed","response":{"status":"completed","usage":{"input_tokens":7,"output_tokens":2,"cost_in_usd_ticks":30000000}}}),
        ]
    } else if path.ends_with("/messages") {
        vec![
            json!({"type":"message_start","message":{"usage":{"input_tokens":7,"output_tokens":0}}}),
            json!({"type":"content_block_delta","delta":{"type":"text_delta","text":"Hello"}}),
            json!({"type":"message_delta","delta":{"stop_reason":"end_turn"},"usage":{"output_tokens":2}}),
            json!({"type":"message_stop"}),
        ]
    } else if model == "metered" {
        // At $10 per million tokens each way, this costs $1.20.
        vec![
            json!({"choices":[{"delta":{"content":"Hello from the local stand-in."},"finish_reason":"stop"}]}),
            json!({"choices":[],"usage":{"prompt_tokens":60000,"completion_tokens":60000}}),
        ]
    } else if matches!(model, "stop" | "forget" | "broken") {
        vec![json!({"choices":[{"delta":{"content":"Hello"}}],"usage":usage})]
    } else {
        vec![
            json!({"choices":[{"delta":{"content":"Hello"}}]}),
            json!({"choices":[{"delta":{"content":&KEY[..5]}}]}),
            json!({"choices":[{"delta":{"content":&KEY[5..]},"finish_reason":"stop"}]}),
            json!({"choices":[],"usage":usage}),
        ]
    };
    let mut wire = events
        .into_iter()
        .map(|v| format!("data: {v}\n\n"))
        .collect::<String>();
    if path.ends_with("/chat/completions") && !matches!(model, "stop" | "forget" | "broken") {
        wire.push_str("data: [DONE]\n\n");
    }
    let body = if matches!(model, "stop" | "forget") {
        Body::from_stream(
            stream::once(async move { Ok::<_, Infallible>(wire) }).chain(stream::pending()),
        )
    } else {
        Body::from(wire)
    };
    ([("content-type", "text/event-stream")], body).into_response()
}
