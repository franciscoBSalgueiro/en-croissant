use std::time::Duration;

use log::info;
use reqwest::Client;
use serde::{Deserialize, Serialize};
use specta::Type;

use crate::error::Error;

/// Default request timeout in seconds when the frontend doesn't provide one.
const DEFAULT_TIMEOUT_SECS: u32 = 180;
/// Anthropic requests are non-streaming and may write long summaries.
const DEFAULT_ANTHROPIC_TIMEOUT_SECS: u32 = 600;

/// Official Anthropic API host, used when no URL is configured.
const DEFAULT_ANTHROPIC_URL: &str = "https://api.anthropic.com";
/// Required `anthropic-version` header value.
const ANTHROPIC_VERSION: &str = "2023-06-01";
/// Upper bound on the reply length (billing is for what is actually written).
const ANTHROPIC_MAX_TOKENS: u32 = 16000;

/// A single chat message ("system", "user" or "assistant"). Sent as-is to
/// OpenAI-compatible endpoints and converted for the Anthropic Messages API.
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

#[derive(Debug, Deserialize)]
struct AnthropicResponse {
    #[serde(default)]
    content: Vec<AnthropicBlock>,
    #[serde(default)]
    stop_reason: Option<String>,
}

#[derive(Debug, Deserialize)]
struct AnthropicBlock {
    #[serde(rename = "type")]
    kind: String,
    #[serde(default)]
    text: Option<String>,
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

fn friendly_http_error(kind: Provider, status: reqwest::StatusCode, body: &str) -> Error {
    let code = status.as_u16();
    let provider = provider_error_message(body).unwrap_or_else(|| body.chars().take(300).collect());
    if kind == Provider::Anthropic {
        match code {
            401 => {
                return Error::Ai(
                    "Anthropic rejected that API key. Check it in Settings (it should start with \
                     sk-ant-), or create a new one at console.anthropic.com."
                        .into(),
                )
            }
            403 => {
                return Error::Ai(format!(
                    "That API key isn't allowed to make this request: {provider}"
                ))
            }
            404 => {
                return Error::Ai(format!(
                    "Anthropic doesn't recognize that model or endpoint. Check the model name in \
                     Settings (e.g. claude-sonnet-5-5): {provider}"
                ))
            }
            529 => {
                return Error::Ai(
                    "The Anthropic API is overloaded right now. Wait a moment and try again."
                        .into(),
                )
            }
            _ => {}
        }
    }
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

/// Normalizes the user-configured base URL into the Anthropic Messages API
/// endpoint. Accepts `https://api.anthropic.com`, `.../v1` or the full
/// `.../v1/messages` endpoint. An empty URL means the official API.
pub fn anthropic_messages_url(base_url: &str) -> Result<String, Error> {
    let url = base_url.trim();
    if url.is_empty() {
        return Ok(format!("{DEFAULT_ANTHROPIC_URL}/v1/messages"));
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

    let full = if base.ends_with("/messages") {
        base.to_string()
    } else if base.ends_with("/v1") {
        format!("{base}/messages")
    } else {
        format!("{base}/v1/messages")
    };
    Ok(with_query(&full, query))
}

/// Which wire protocol to speak.
#[derive(Debug, Clone, Copy, PartialEq, Eq)]
enum Provider {
    /// OpenAI chat-completions (OpenAI, Ollama, LM Studio, OpenRouter, ...)
    OpenAi,
    /// Anthropic Messages API (Claude, with an sk-ant- API key)
    Anthropic,
    /// The locally installed `claude` CLI (Claude Code), signed in with a
    /// Claude subscription: no API key needed.
    ClaudeCode,
}

impl Provider {
    fn parse(provider: Option<&str>) -> Self {
        match provider.map(|p| p.trim().to_ascii_lowercase()).as_deref() {
            Some("anthropic") | Some("claude") => Provider::Anthropic,
            Some("claude-code") | Some("claude-cli") => Provider::ClaudeCode,
            _ => Provider::OpenAi,
        }
    }
}

// ---------------------------------------------------------------------------
// Claude subscription via the `claude` CLI (headless `claude -p`)
// ---------------------------------------------------------------------------

#[derive(Debug, Deserialize)]
struct ClaudeCliResult {
    #[serde(default)]
    result: Option<String>,
    #[serde(default)]
    is_error: bool,
    #[serde(default)]
    subtype: Option<String>,
}

const CLAUDE_LOGIN_HINT: &str = "The `claude` CLI on this computer isn't signed in. Open a \
     terminal, run `claude` once and log in with your Claude account, then try again.";

const CLAUDE_NOT_FOUND: &str = "Can't find the `claude` CLI (Claude Code). Install it, or put \
     the full path to the `claude` executable in the API URL field in Settings.";

/// Locates the `claude` executable: an explicit path from Settings wins,
/// otherwise PATH plus the usual install locations (a desktop app often
/// doesn't inherit the shell's PATH, so ~/.local/bin may be missing).
fn find_claude(configured: &str) -> Option<std::path::PathBuf> {
    use std::path::PathBuf;

    let configured = configured.trim();
    if !configured.is_empty() && !configured.starts_with("http") {
        let path = PathBuf::from(configured);
        return path.is_file().then_some(path);
    }

    let names: &[&str] = if cfg!(windows) {
        &["claude.exe", "claude.cmd", "claude"]
    } else {
        &["claude"]
    };

    let mut dirs: Vec<PathBuf> = std::env::var_os("PATH")
        .map(|p| std::env::split_paths(&p).collect())
        .unwrap_or_default();
    if let Some(home) = std::env::var_os("HOME").or_else(|| std::env::var_os("USERPROFILE")) {
        let home = PathBuf::from(home);
        dirs.push(home.join(".local/bin"));
        dirs.push(home.join(".claude/local"));
        dirs.push(home.join(".npm-global/bin"));
        dirs.push(home.join("AppData/Roaming/npm"));
    }
    dirs.push(PathBuf::from("/usr/local/bin"));
    dirs.push(PathBuf::from("/opt/homebrew/bin"));

    dirs.iter()
        .flat_map(|dir| names.iter().map(move |name| dir.join(name)))
        .find(|candidate| candidate.is_file())
}

/// Turns what a person might type ("Opus 5.5", "sonnet-5.5", "Claude Haiku
/// 5.5") into a model id Claude accepts ("claude-opus-5-5"). Aliases such as
/// "opus" or "sonnet" and full ids pass through unchanged.
fn normalize_claude_model(model: &str) -> String {
    let lowered = model.trim().to_lowercase();
    let mut id = String::new();
    for c in lowered.chars() {
        let c = if c.is_whitespace() || c == '.' || c == '_' { '-' } else { c };
        if c == '-' && (id.is_empty() || id.ends_with('-')) {
            continue;
        }
        id.push(c);
    }
    let id = id.trim_end_matches('-').to_string();

    const FAMILIES: [&str; 4] = ["opus-", "sonnet-", "haiku-", "fable-"];
    if FAMILIES.iter().any(|f| id.starts_with(f)) {
        format!("claude-{id}")
    } else {
        id
    }
}

/// `claude -p` takes a single prompt, so a multi-turn chat is flattened into
/// one transcript ending with the latest question. Returns
/// `(system_prompt, prompt)`.
fn claude_cli_prompt(messages: &[AiMessage]) -> (String, String) {
    let system = messages
        .iter()
        .filter(|m| m.role == "system")
        .map(|m| m.content.as_str())
        .collect::<Vec<_>>()
        .join("\n\n");
    let turns: Vec<&AiMessage> = messages.iter().filter(|m| m.role != "system").collect();

    let prompt = match turns.split_last() {
        None => String::new(),
        Some((last, [])) => last.content.clone(),
        Some((last, earlier)) => {
            let mut out = String::from("Conversation so far:\n\n");
            for m in earlier {
                let who = if m.role == "assistant" { "Coach" } else { "Player" };
                out.push_str(&format!("{who}: {}\n\n", m.content));
            }
            out.push_str("Now reply, as the coach, to the player's latest message:\n\n");
            out.push_str(&last.content);
            out
        }
    };
    (system, prompt)
}

/// Turns a `claude -p` failure into a user-facing message.
fn claude_cli_error(output: &str) -> Error {
    let lower = output.to_lowercase();
    if lower.contains("unrecognized_model") || lower.contains("model not found") {
        return Error::Ai(
            "Claude doesn't recognize that model name. In Settings, leave Model blank for the \
             default, or use opus, sonnet, haiku or a full id such as claude-opus-5-5."
                .into(),
        );
    }
    if lower.trim() == "/login"
        || ["not logged in", "please run /login", "invalid api key", "authentication", "401"]
            .iter()
            .any(|m| lower.contains(m))
    {
        return Error::Ai(CLAUDE_LOGIN_HINT.into());
    }
    if ["usage limit", "rate limit", "limit reached", "quota"]
        .iter()
        .any(|m| lower.contains(m))
    {
        return Error::Ai(
            "Your Claude subscription usage limit has been reached. Wait for it to reset and \
             try again."
                .into(),
        );
    }
    let detail: String = output.trim().chars().take(300).collect();
    Error::Ai(format!("The `claude` CLI failed: {detail}"))
}

/// Runs the chat through the signed-in `claude` CLI with no tools, no MCP
/// servers and no saved session: the prompt already carries every fact.
async fn claude_cli_chat(
    claude_path: &str,
    model: &str,
    messages: &[AiMessage],
    timeout: Duration,
) -> Result<String, Error> {
    use std::process::Stdio;
    use tokio::io::AsyncWriteExt;

    let claude = find_claude(claude_path).ok_or_else(|| Error::Ai(CLAUDE_NOT_FOUND.into()))?;
    let (system, prompt) = claude_cli_prompt(messages);
    if prompt.trim().is_empty() {
        return Err(Error::Ai("Nothing to send to Claude.".into()));
    }

    let mut cmd = tokio::process::Command::new(&claude);
    cmd.args([
        "-p",
        "--output-format",
        "json",
        "--tools",
        "",
        "--strict-mcp-config",
        "--no-session-persistence",
        "--setting-sources",
        "",
    ]);

    // The system prompt goes through a file: it can be long, and argv has
    // per-argument size limits.
    let system_file = if system.trim().is_empty() {
        None
    } else {
        let mut file = tempfile::NamedTempFile::new()?;
        std::io::Write::write_all(&mut file, system.as_bytes())?;
        cmd.arg("--system-prompt-file").arg(file.path());
        Some(file)
    };

    let model = normalize_claude_model(model);
    let model = model.as_str();
    if !model.is_empty() {
        cmd.args(["--model", model]);
    }

    // A stray ANTHROPIC_API_KEY would make the CLI bill that key (or fail
    // with 401) instead of using the subscription login. Run from the temp
    // dir so no project CLAUDE.md is picked up.
    cmd.env_remove("ANTHROPIC_API_KEY")
        .current_dir(std::env::temp_dir())
        .stdin(Stdio::piped())
        .stdout(Stdio::piped())
        .stderr(Stdio::piped())
        .kill_on_drop(true);
    #[cfg(windows)]
    cmd.creation_flags(0x0800_0000); // CREATE_NO_WINDOW

    info!(
        "AI chat via {} (model {}, {} messages)",
        claude.display(),
        if model.is_empty() { "default" } else { model },
        messages.len()
    );

    let mut child = cmd
        .spawn()
        .map_err(|err| Error::Ai(format!("Couldn't start `{}`: {err}", claude.display())))?;
    if let Some(mut stdin) = child.stdin.take() {
        stdin.write_all(prompt.as_bytes()).await?;
        drop(stdin);
    }

    let output = match tokio::time::timeout(timeout, child.wait_with_output()).await {
        Ok(output) => output?,
        Err(_) => {
            return Err(Error::Ai(
                "Claude took too long to respond. Try again, or pick a faster model.".into(),
            ))
        }
    };
    drop(system_file);

    let stdout = String::from_utf8_lossy(&output.stdout);
    let stderr = String::from_utf8_lossy(&output.stderr);
    let parsed: Option<ClaudeCliResult> = serde_json::from_str(stdout.trim()).ok();

    let Some(parsed) = parsed else {
        log::warn!("claude CLI failed ({}): {stderr} {stdout}", output.status);
        return Err(claude_cli_error(&format!("{stderr}\n{stdout}")));
    };
    let answer = parsed.result.unwrap_or_default().trim().to_string();

    // Not signed in: headless mode just answers with the `/login` command
    if answer == "/login" {
        return Err(Error::Ai(CLAUDE_LOGIN_HINT.into()));
    }
    if parsed.is_error
        || !output.status.success()
        || !matches!(parsed.subtype.as_deref(), None | Some("success"))
    {
        log::warn!("claude CLI error ({}): {stderr} {stdout}", output.status);
        return Err(claude_cli_error(&format!("{answer}\n{stderr}")));
    }
    if answer.is_empty() {
        return Err(Error::Ai("Claude returned an empty reply. Try again.".into()));
    }
    Ok(answer)
}

/// Builds the Anthropic Messages request body. The Messages API takes the
/// system prompt as a top-level field instead of a "system" role message, so
/// those are pulled out and joined; the rest stay as user/assistant turns.
fn anthropic_payload(model: &str, messages: &[AiMessage]) -> serde_json::Value {
    let system: Vec<&str> = messages
        .iter()
        .filter(|m| m.role == "system")
        .map(|m| m.content.as_str())
        .collect();

    // The API requires alternating roles, so consecutive turns from the same
    // role are merged.
    let mut turns: Vec<serde_json::Value> = Vec::new();
    for m in messages.iter().filter(|m| m.role != "system") {
        let role = if m.role == "assistant" { "assistant" } else { "user" };
        if let Some(last) = turns.last_mut() {
            if last["role"] == role {
                let merged = format!("{}\n\n{}", last["content"].as_str().unwrap_or(""), m.content);
                last["content"] = serde_json::Value::String(merged);
                continue;
            }
        }
        turns.push(serde_json::json!({ "role": role, "content": m.content }));
    }

    let mut payload = serde_json::json!({
        "model": model,
        "max_tokens": ANTHROPIC_MAX_TOKENS,
        "messages": turns,
    });
    if !system.is_empty() {
        payload["system"] = serde_json::Value::String(system.join("\n\n"));
    }
    payload
}

/// The assistant's prose from a Messages response: only `text` blocks
/// (thinking or other block types are skipped).
fn anthropic_text(response: &AnthropicResponse) -> String {
    response
        .content
        .iter()
        .filter(|b| b.kind == "text")
        .filter_map(|b| b.text.as_deref())
        .collect::<Vec<_>>()
        .join("\n")
        .trim()
        .to_string()
}

/// Calls the configured AI provider and returns the assistant's reply.
/// `provider` is "anthropic" for the Claude Messages API; anything else
/// (or null) uses an OpenAI-compatible chat-completions endpoint. All
/// failures are mapped to friendly, user-facing messages.
#[tauri::command]
#[specta::specta]
pub async fn ai_chat(
    provider: Option<String>,
    base_url: String,
    model: String,
    messages: Vec<AiMessage>,
    token: Option<String>,
    timeout_secs: Option<u32>,
) -> Result<String, Error> {
    let provider = Provider::parse(provider.as_deref());
    if provider == Provider::ClaudeCode {
        let timeout = Duration::from_secs(
            timeout_secs.unwrap_or(DEFAULT_ANTHROPIC_TIMEOUT_SECS).max(10) as u64,
        );
        return claude_cli_chat(&base_url, &model, &messages, timeout).await;
    }
    let token = token
        .as_deref()
        .map(str::trim)
        .filter(|t| !t.is_empty())
        .map(str::to_string);

    let url = match provider {
        Provider::OpenAi => chat_completions_url(&base_url)?,
        Provider::Anthropic | Provider::ClaudeCode => anthropic_messages_url(&base_url)?,
    };
    let default_timeout = match provider {
        Provider::OpenAi => DEFAULT_TIMEOUT_SECS,
        Provider::Anthropic | Provider::ClaudeCode => DEFAULT_ANTHROPIC_TIMEOUT_SECS,
    };
    let timeout = Duration::from_secs(timeout_secs.unwrap_or(default_timeout).max(10) as u64);
    let client = Client::builder().timeout(timeout).build()?;

    let (req, payload) = match provider {
        Provider::OpenAi | Provider::ClaudeCode => {
            let mut req = client.post(&url);
            if let Some(token) = token.as_deref() {
                req = req.bearer_auth(token);
            }
            let payload = serde_json::json!({
                "model": model,
                "messages": messages,
                "stream": false,
            });
            (req, payload)
        }
        Provider::Anthropic => {
            let Some(token) = token.as_deref() else {
                return Err(Error::Ai(
                    "No Anthropic API key configured. Add one in Settings (it starts with sk-ant-)."
                        .into(),
                ));
            };
            let req = client
                .post(&url)
                .header("x-api-key", token)
                .header("anthropic-version", ANTHROPIC_VERSION);
            (req, anthropic_payload(&normalize_claude_model(&model), &messages))
        }
    };

    info!(
        "AI chat request to {url} ({provider:?}, model {model}, {} messages)",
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
        return Err(friendly_http_error(provider, status, &body));
    }

    if provider == Provider::Anthropic {
        let response: AnthropicResponse = match res.json().await {
            Ok(response) => response,
            Err(err) => {
                return Err(Error::Ai(format!(
                    "The Anthropic API returned an invalid response: {err}"
                )))
            }
        };
        if response.stop_reason.as_deref() == Some("refusal") {
            return Err(Error::Ai(
                "Claude declined to answer that one. Try rephrasing the question.".into(),
            ));
        }
        let content = anthropic_text(&response);
        if content.is_empty() {
            return Err(Error::Ai(format!(
                "Claude ({model}) returned an empty reply. Try again."
            )));
        }
        return Ok(content);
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
    fn normalizes_anthropic_urls() {
        let expected = "https://api.anthropic.com/v1/messages";
        assert_eq!(anthropic_messages_url("").unwrap(), expected);
        assert_eq!(anthropic_messages_url("https://api.anthropic.com").unwrap(), expected);
        assert_eq!(anthropic_messages_url("https://api.anthropic.com/").unwrap(), expected);
        assert_eq!(anthropic_messages_url("https://api.anthropic.com/v1").unwrap(), expected);
        assert_eq!(anthropic_messages_url(expected).unwrap(), expected);
        assert!(anthropic_messages_url("api.anthropic.com").is_err());
    }

    #[test]
    fn parses_provider() {
        assert_eq!(Provider::parse(Some("anthropic")), Provider::Anthropic);
        assert_eq!(Provider::parse(Some("Claude")), Provider::Anthropic);
        assert_eq!(Provider::parse(Some("openai")), Provider::OpenAi);
        assert_eq!(Provider::parse(Some("local")), Provider::OpenAi);
        assert_eq!(Provider::parse(None), Provider::OpenAi);
        assert_eq!(Provider::parse(Some("claude-code")), Provider::ClaudeCode);
    }

    #[test]
    fn flattens_chat_for_claude_cli() {
        let msg = |role: &str, content: &str| AiMessage {
            role: role.into(),
            content: content.into(),
        };
        let (system, prompt) = claude_cli_prompt(&[msg("user", "only question")]);
        assert_eq!(system, "");
        assert_eq!(prompt, "only question");

        let (system, prompt) = claude_cli_prompt(&[
            msg("system", "coach"),
            msg("user", "q1"),
            msg("assistant", "a1"),
            msg("user", "q2"),
        ]);
        assert_eq!(system, "coach");
        assert!(prompt.contains("Player: q1"));
        assert!(prompt.contains("Coach: a1"));
        assert!(prompt.ends_with("q2"));
    }

    #[test]
    fn normalizes_claude_model_names() {
        assert_eq!(normalize_claude_model("Opus 5.5"), "claude-opus-5-5");
        assert_eq!(normalize_claude_model(" opus-5.5 "), "claude-opus-5-5");
        assert_eq!(normalize_claude_model("Claude Sonnet 5.5"), "claude-sonnet-5-5");
        assert_eq!(normalize_claude_model("claude-haiku-5-5"), "claude-haiku-5-5");
        assert_eq!(normalize_claude_model("opus"), "opus");
        assert_eq!(normalize_claude_model("Sonnet"), "sonnet");
        assert_eq!(normalize_claude_model(""), "");
    }

    #[test]
    fn maps_claude_cli_errors() {
        let msg = |e: Error| match e {
            Error::Ai(m) => m,
            _ => unreachable!(),
        };
        assert_eq!(msg(claude_cli_error("/login")), CLAUDE_LOGIN_HINT);
        assert!(msg(claude_cli_error("Claude usage limit reached")).contains("usage limit"));
        assert!(msg(claude_cli_error("boom")).contains("boom"));
        assert!(msg(claude_cli_error(
            r#"[claude-code:unrecognized_model] {"model":"Opes 5.5"}"#
        ))
        .contains("doesn't recognize that model"));
    }

    /// Real call through the signed-in `claude` CLI (uses the subscription):
    /// `cargo test ai::tests::claude_cli_live -- --ignored`
    #[tokio::test]
    #[ignore]
    async fn claude_cli_live() {
        let messages = vec![
            AiMessage {
                role: "system".into(),
                content: "Reply with exactly one word.".into(),
            },
            AiMessage {
                role: "user".into(),
                content: "Say the word pong.".into(),
            },
        ];
        let answer = ai_chat(
            Some("claude-code".into()),
            String::new(),
            "Opus 5.5".into(),
            messages,
            None,
            Some(120),
        )
        .await
        .unwrap();
        assert!(answer.to_lowercase().contains("pong"), "{answer}");
    }

    #[test]
    fn builds_anthropic_payload() {
        let msg = |role: &str, content: &str| AiMessage {
            role: role.into(),
            content: content.into(),
        };
        let payload = anthropic_payload(
            "claude-sonnet-5-5",
            &[
                msg("system", "You are a chess coach."),
                msg("user", "a"),
                msg("assistant", "b"),
                msg("user", "c"),
                msg("user", "d"),
            ],
        );
        assert_eq!(payload["model"], "claude-sonnet-5-5");
        assert_eq!(payload["system"], "You are a chess coach.");
        assert_eq!(payload["max_tokens"], ANTHROPIC_MAX_TOKENS);
        let turns = payload["messages"].as_array().unwrap();
        assert_eq!(turns.len(), 3);
        assert_eq!(turns[0]["role"], "user");
        assert_eq!(turns[1]["role"], "assistant");
        assert_eq!(turns[2]["content"], "c\n\nd");

        let no_system = anthropic_payload("m", &[msg("user", "q")]);
        assert!(no_system.get("system").is_none());
    }

    #[test]
    fn extracts_anthropic_text() {
        let response: AnthropicResponse = serde_json::from_str(
            r#"{"content":[{"type":"thinking","thinking":""},{"type":"text","text":" One. "},{"type":"text","text":"Two."}],"stop_reason":"end_turn"}"#,
        )
        .unwrap();
        assert_eq!(anthropic_text(&response), "One. \nTwo.");
    }

    #[test]
    fn extracts_provider_error_messages() {
        assert_eq!(
            provider_error_message(
                r#"{"type":"error","error":{"type":"authentication_error","message":"invalid x-api-key"}}"#
            )
            .as_deref(),
            Some("invalid x-api-key")
        );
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
