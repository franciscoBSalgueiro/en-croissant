use crate::error::Error;

pub struct SoundServerPort(pub u16);

fn parse_range(range_header: &str, total_len: usize) -> Option<(usize, usize)> {
    let range_str = range_header.strip_prefix("bytes=")?;
    let mut parts = range_str.splitn(2, '-');
    let start_str = parts.next()?.trim();
    let end_str = parts.next()?.trim();

    if start_str.is_empty() {
        // Suffix range: "bytes=-N" means the last N bytes.
        let suffix: usize = end_str.parse().ok()?;
        let start = total_len.saturating_sub(suffix);
        if start < total_len {
            Some((start, total_len.saturating_sub(1)))
        } else {
            None
        }
    } else {
        let start = start_str.parse().ok()?;
        let end = if end_str.is_empty() {
            total_len.saturating_sub(1)
        } else {
            end_str.parse::<usize>().ok()?.min(total_len.saturating_sub(1))
        };
        if start <= end && start < total_len {
            Some((start, end))
        } else {
            None
        }
    }
}

fn content_type_for(path: &std::path::Path) -> &'static str {
    match path.extension().and_then(|e| e.to_str()) {
        Some("mp3") => "audio/mpeg",
        Some("ogg") => "audio/ogg",
        Some("wav") => "audio/wav",
        Some("flac") => "audio/flac",
        _ => "application/octet-stream",
    }
}

#[cfg(target_os = "linux")]
mod server {
    use super::{content_type_for, parse_range};
    use axum::{
        extract::Path as AxumPath,
        http::{header, HeaderMap, StatusCode},
        response::IntoResponse,
        routing::get,
        Extension, Router,
    };
    use std::net::TcpListener;
    use std::path::PathBuf;

    async fn serve_sound(
        AxumPath(path): AxumPath<String>,
        headers: HeaderMap,
        Extension(sound_dir): Extension<PathBuf>,
    ) -> impl IntoResponse {
        let file_path = sound_dir.join(&path);

        let canonical = match file_path.canonicalize() {
            Ok(p) => p,
            Err(_) => return StatusCode::NOT_FOUND.into_response(),
        };
        let dir_canonical = match sound_dir.canonicalize() {
            Ok(p) => p,
            Err(_) => return StatusCode::INTERNAL_SERVER_ERROR.into_response(),
        };
        if !canonical.starts_with(&dir_canonical) {
            return StatusCode::FORBIDDEN.into_response();
        }

        let data = match tokio::fs::read(&canonical).await {
            Ok(d) => d,
            Err(_) => return StatusCode::NOT_FOUND.into_response(),
        };

        let total_len = data.len();
        let content_type = content_type_for(&canonical);

        if let Some(range_val) = headers.get(header::RANGE) {
            if let Ok(range_str) = range_val.to_str() {
                if let Some((start, end)) = parse_range(range_str, total_len) {
                    let chunk = data[start..=end].to_vec();
                    return (
                        StatusCode::PARTIAL_CONTENT,
                        [
                            (header::CONTENT_TYPE, content_type.to_string()),
                            (header::ACCEPT_RANGES, "bytes".to_string()),
                            (header::CONTENT_LENGTH, chunk.len().to_string()),
                            (
                                header::CONTENT_RANGE,
                                format!("bytes {start}-{end}/{total_len}"),
                            ),
                        ],
                        chunk,
                    )
                        .into_response();
                }
            }
        }

        (
            StatusCode::OK,
            [
                (header::CONTENT_TYPE, content_type.to_string()),
                (header::ACCEPT_RANGES, "bytes".to_string()),
                (header::CONTENT_LENGTH, total_len.to_string()),
            ],
            data,
        )
            .into_response()
    }

    pub fn start_sound_server(sound_dir: PathBuf) -> u16 {
        let listener = TcpListener::bind("127.0.0.1:0").expect("failed to bind sound server");
        let port = listener.local_addr().unwrap().port();

        let app = Router::new()
            .route("/*path", get(serve_sound))
            .layer(Extension(sound_dir));

        tauri::async_runtime::spawn(async move {
            axum::Server::from_tcp(listener)
                .expect("failed to create sound server")
                .serve(app.into_make_service())
                .await
                .expect("sound server error");
        });

        log::info!("Sound server started on port {port}");
        port
    }
}

#[cfg(target_os = "linux")]
pub use server::start_sound_server;

#[tauri::command]
#[specta::specta]
pub fn get_sound_server_port(
    state: tauri::State<'_, SoundServerPort>,
) -> Result<u16, Error> {
    Ok(state.0)
}

#[cfg(test)]
mod tests {
    use super::*;
    use tauri::Manager;

    #[test]
    fn parse_range_parses_a_bounded_range() {
        assert_eq!(parse_range("bytes=0-99", 1000), Some((0, 99)));
    }

    #[test]
    fn parse_range_parses_a_suffix_range() {
        assert_eq!(parse_range("bytes=-100", 1000), Some((900, 999)));
    }

    #[test]
    fn parse_range_parses_an_open_ended_range() {
        assert_eq!(parse_range("bytes=500-", 1000), Some((500, 999)));
    }

    #[test]
    fn parse_range_clamps_end_to_total_len() {
        assert_eq!(parse_range("bytes=0-5000", 1000), Some((0, 999)));
    }

    #[test]
    fn parse_range_rejects_garbage() {
        assert_eq!(parse_range("not-a-range", 1000), None);
        assert_eq!(parse_range("bytes=", 1000), None);
    }

    #[test]
    fn parse_range_rejects_start_past_end() {
        assert_eq!(parse_range("bytes=1000-1001", 1000), None);
    }

    #[test]
    fn content_type_for_maps_known_extensions() {
        assert_eq!(content_type_for(std::path::Path::new("a.mp3")), "audio/mpeg");
        assert_eq!(content_type_for(std::path::Path::new("a.ogg")), "audio/ogg");
        assert_eq!(content_type_for(std::path::Path::new("a.wav")), "audio/wav");
        assert_eq!(content_type_for(std::path::Path::new("a.flac")), "audio/flac");
    }

    #[test]
    fn content_type_for_falls_back_to_octet_stream() {
        assert_eq!(content_type_for(std::path::Path::new("a.txt")), "application/octet-stream");
        assert_eq!(content_type_for(std::path::Path::new("noext")), "application/octet-stream");
    }

    #[test]
    fn parse_range_rejects_zero_suffix() {
        // "bytes=-0" means the last 0 bytes — unsatisfiable, not a range.
        assert_eq!(parse_range("bytes=-0", 1000), None);
    }

    #[test]
    fn parse_range_rejects_start_greater_than_end() {
        // start > end is unsatisfiable even when the start is in range.
        assert_eq!(parse_range("bytes=500-400", 1000), None);
    }

    #[test]
    fn parse_range_handles_empty_file() {
        assert_eq!(parse_range("bytes=0-", 0), None);
    }

    #[test]
    fn get_sound_server_port_returns_managed_port() {
        let app = tauri::test::mock_app();
        app.manage(SoundServerPort(4321));
        let state = app.state::<SoundServerPort>();
        let port = get_sound_server_port(state).unwrap();
        assert_eq!(port, 4321);
    }
}
