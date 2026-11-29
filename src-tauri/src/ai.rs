use std::time::Duration;

use log::info;
use reqwest::Client;
use serde::{Deserialize, Serialize};
use specta::Type;

use crate::error::Error;

/// Default request timeout in seconds when the frontend doesn't provide one.
const DEFAULT_TIMEOUT_SECS: u32 = 180;

/// A single chat message in the OpenAI chat-completions format.
#[derive(Debug, Clone, Type, Serialize, Deserialize)]
pub struct AiMessage {
    /// One of "system", "user" or "assistant"
    pub role: String,
    pub content: String,
}

#[derive(Debug, Deserialize)]
struct ChatCompletionResponse {
    choices: Vec<ChatCompletionChoice>,
}

#[derive(Debug, Deserialize)]
struct ChatCompletionChoice {
    message: ChatCompletionMessage,
}

#[derive(Debug, Deserialize)]
struct ChatCompletionMessage {
    content: Option<String>,
}

/// Normalizes the user-configured base URL into an OpenAI-compatible
/// `chat/completions` endpoint. Accepts `http://host:port`, `.../v1`
/// (with or without a trailing slash) or the full `.../chat/completions`
/// endpoint. Query strings (e.g. Azure's `?api-version=...`) are preserved.
pub fn chat_completions_url(base_url: &str) -> Result<String, Error> {
    let url = base_url.trim();
    if url.is_empty() {
        return Err(Error::Ai("No API URL configured.".into()));
    }
    if !url.starts_with("http://") && !url.starts_with("https://") {
        return Err(Error::Ai(
            "Invalid API URL. It should start with http:// or https://".into(),
        ));
    }

    let (base, query) = match url.split_once('?') {
        Some((base, query)) => (base, Some(query)),
        None => (url, None),
    };
    let base = base.trim_end_matches('/');

    if base.ends_with("/chat/completions") {
        return Ok(with_query(base, query));
    }

    Ok(with_query(&format!("{base}/chat/completions"), query))
}

fn with_query(base: &str, query: Option<&str>) -> String {
    match query {
        Some(query) if !query.is_empty() => format!("{base}?{query}"),
        _ => base.to_string(),
    }
}

/// Extracts the human-readable message from the error body most
/// OpenAI-compatible providers return: `{"error": {"message": "..."}}`
/// or `{"error": "..."}`.
fn provider_error_message(body: &str) -> Option<String> {
    let json: serde_json::Value = serde_json::from_str(body).ok()?;
    let error = json.get("error")?;
    if let Some(message) = error.get("message").and_then(|v| v.as_str()) {
        return Some(message.to_string());
    }
    error.as_str().map(|s| s.to_string())
}

fn friendly_http_error(status: reqwest::StatusCode, body: &str) -> Error {
    let code = status.as_u16();
    let provider = provider_error_message(body).unwrap_or_else(|| body.chars().take(300).collect());
    match code {
        401 | 403 => Error::Ai("Authentication failed. Check the API token in Settings.".into()),
        404 => Error::Ai(format!(
            "The provider doesn't recognize that model or endpoint: {provider}"
        )),
        429 => Error::Ai(
            "The AI provider is rate-limiting requests. Wait a moment and try again.".into(),
        ),
        400..=499 => Error::Ai(format!("The AI provider rejected the request: {provider}")),
        _ => Error::Ai(format!(
            "The AI provider returned an error (HTTP {code}): {provider}"
        )),
    }
}

/// Calls the configured OpenAI-compatible chat-completions endpoint and
/// returns the assistant's reply. All failures are mapped to friendly,
/// user-facing messages.
#[tauri::command]
#[specta::specta]
pub async fn ai_chat(
    base_url: String,
    model: String,
    messages: Vec<AiMessage>,
    token: Option<String>,
    timeout_secs: Option<u32>,
) -> Result<String, Error> {
    let url = chat_completions_url(&base_url)?;
    let timeout = Duration::from_secs(timeout_secs.unwrap_or(DEFAULT_TIMEOUT_SECS).max(10) as u64);
    let client = Client::builder().timeout(timeout).build()?;

    let payload = serde_json::json!({
        "model": model,
        "messages": messages,
        "stream": false,
    });

    let mut req = client.post(&url);
    if let Some(token) = token.as_deref().map(str::trim).filter(|t| !t.is_empty()) {
        req = req.bearer_auth(token);
    }

    info!(
        "AI chat request to {url} (model {model}, {} messages)",
        messages.len()
    );

    let res = match req.json(&payload).send().await {
        Ok(res) => res,
        Err(err) if err.is_timeout() => {
            return Err(Error::Ai(
                "The AI took too long to respond. Try again, or use a faster model.".into(),
            ))
        }
        Err(err) => {
            let host = url
                .split("://")
                .nth(1)
                .and_then(|rest| rest.split('/').next())
                .unwrap_or(&base_url);
            let local = matches!(
                host.split(':').next(),
                Some("localhost") | Some("127.0.0.1") | Some("[::1]")
            );
            let hint = if local {
                "Is the server (Ollama, LM Studio, ...) running?"
            } else {
                "Check the API URL in Settings."
            };
            return Err(Error::Ai(format!(
                "Can't reach the AI at {host}. {hint} ({err})"
            )));
        }
    };

    let status = res.status();
    if !status.is_success() {
        let body = res.text().await.unwrap_or_default();
        log::warn!("AI request failed with {status}: {body}");
        return Err(friendly_http_error(status, &body));
    }

    let response: ChatCompletionResponse = match res.json().await {
        Ok(response) => response,
        Err(err) => {
            return Err(Error::Ai(format!(
                "The AI provider returned an invalid response: {err}"
            )))
        }
    };

    let content = response
        .choices
        .first()
        .and_then(|choice| choice.message.content.as_deref())
        .map(str::trim)
        .unwrap_or("")
        .to_string();

    if content.is_empty() {
        return Err(Error::Ai("The model returned an empty response.".into()));
    }

    Ok(content)
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn normalizes_base_urls() {
        assert_eq!(
            chat_completions_url("https://api.openai.com/v1").unwrap(),
            "https://api.openai.com/v1/chat/completions"
        );
        assert_eq!(
            chat_completions_url("http://localhost:11434").unwrap(),
            "http://localhost:11434/chat/completions"
        );
        assert_eq!(
            chat_completions_url("http://localhost:11434/v1/").unwrap(),
            "http://localhost:11434/v1/chat/completions"
        );
        assert_eq!(
            chat_completions_url("https://host.example/v1/chat/completions").unwrap(),
            "https://host.example/v1/chat/completions"
        );
        assert_eq!(
            chat_completions_url("https://host.example/v1?api-version=2024-02-01").unwrap(),
            "https://host.example/v1/chat/completions?api-version=2024-02-01"
        );
        assert_eq!(
            chat_completions_url(" https://host.example/v1 ").unwrap(),
            "https://host.example/v1/chat/completions"
        );
    }

    #[test]
    fn rejects_invalid_base_urls() {
        assert!(chat_completions_url("").is_err());
        assert!(chat_completions_url("   ").is_err());
        assert!(chat_completions_url("api.openai.com/v1").is_err());
        assert!(chat_completions_url("ftp://host.example").is_err());
    }

    #[test]
    fn extracts_provider_error_messages() {
        assert_eq!(
            provider_error_message(r#"{"error": {"message": "invalid api key"}}"#).as_deref(),
            Some("invalid api key")
        );
        assert_eq!(
            provider_error_message(r#"{"error": "model not found"}"#).as_deref(),
            Some("model not found")
        );
        assert_eq!(provider_error_message("not json"), None);
        assert_eq!(provider_error_message(r#"{"foo": 1}"#), None);
    }
}
