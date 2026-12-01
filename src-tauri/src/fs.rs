use std::{
    fs::create_dir_all,
    io::Cursor,
    path::{Path, PathBuf},
};

use log::info;
use reqwest::{header::HeaderMap, Client};
use specta::Type;

#[cfg(unix)]
use std::os::unix::fs::PermissionsExt;

use flate2::read::GzDecoder;
use futures_util::StreamExt;

use crate::error::Error;
use crate::progress::update_progress;
use crate::AppState;

#[tauri::command]
#[specta::specta]
pub async fn download_file(
    id: String,
    url: String,
    path: PathBuf,
    app: tauri::AppHandle,
    state: tauri::State<'_, AppState>,
    token: Option<String>,
    finalize: Option<bool>,
    total_size: Option<u32>,
) -> Result<(), Error> {
    let finalize = finalize.unwrap_or(true);
    info!("Downloading file from {}", url);
    let client = Client::new();

    let mut req = client.get(&url);
    // add Bearer if token is present
    if let Some(token) = token {
        let mut header_map = HeaderMap::new();
        header_map.insert("Authorization", format!("Bearer {token}").parse().unwrap());
        req = req.headers(header_map);
    }
    let res = req.send().await?;
    let total_size = if let Some(total_size) = total_size {
        Some(total_size as u64)
    } else {
        res.content_length()
    };

    let mut file: Vec<u8> = Vec::new();
    let mut downloaded: u64 = 0;
    let mut stream = res.bytes_stream();

    while let Some(item) = stream.next().await {
        let chunk = item?;
        file.extend_from_slice(&chunk);
        downloaded += chunk.len() as u64;
        if let Some(total_size) = total_size {
            let progress = ((downloaded as f32 / total_size as f32) * 100.0).min(100.0);
            update_progress(&state.progress_state, &app, id.clone(), progress, false)?;
        }
    }

    let path = Path::new(&path);

    info!("Downloaded file to {}", path.display());

    match archive_kind(&url) {
        Some(ArchiveKind::Zip) => unzip_file(path, file).await?,
        Some(ArchiveKind::Tar) => {
            let mut archive = tar::Archive::new(Cursor::new(file));
            archive.unpack(path)?;
        }
        Some(ArchiveKind::TarGz) => {
            unpack_tar_gz(path, file)?;
        }
        None => std::fs::write(path, file)?,
    }

    if finalize {
        update_progress(&state.progress_state, &app, id, 100.0, true)?;
    }
    // remove_file(&path).await;
    Ok(())
}

fn unpack_tar_gz(path: &Path, file: Vec<u8>) -> Result<(), Error> {
    let decoder = GzDecoder::new(Cursor::new(file));
    let mut archive = tar::Archive::new(decoder);
    archive.unpack(path)?;
    Ok(())
}

#[derive(Debug, PartialEq)]
enum ArchiveKind {
    Zip,
    Tar,
    TarGz,
}

fn archive_kind(url: &str) -> Option<ArchiveKind> {
    let path = url.split(['?', '#']).next().unwrap_or(url);

    if path.ends_with(".tar.gz") {
        Some(ArchiveKind::TarGz)
    } else if path.ends_with(".zip") {
        Some(ArchiveKind::Zip)
    } else if path.ends_with(".tar") {
        Some(ArchiveKind::Tar)
    } else {
        None
    }
}

pub async fn unzip_file(path: &Path, file: Vec<u8>) -> Result<(), Error> {
    let mut archive = zip::ZipArchive::new(Cursor::new(file))?;
    for i in 0..archive.len() {
        let mut file = archive.by_index(i)?;
        let outpath = path.join(file.mangled_name()?);
        if file.name()?.ends_with('/') {
            info!(
                "File {} extracted to \"{}\"",
                i,
                outpath.as_path().display()
            );
            create_dir_all(&outpath)?;
        } else {
            info!(
                "File {} extracted to \"{}\" ({} bytes)",
                i,
                outpath.as_path().display(),
                file.size()
            );
            if let Some(p) = outpath.parent() {
                if !p.exists() {
                    create_dir_all(p)?;
                }
            }
            let mut outfile = std::fs::File::create(&outpath)?;
            std::io::copy(&mut file, &mut outfile)?;
        }
    }
    Ok(())
}

#[tauri::command]
#[specta::specta]
pub async fn set_file_as_executable(_path: String) -> Result<(), Error> {
    #[cfg(unix)]
    {
        let path = Path::new(&_path);
        let metadata = std::fs::metadata(path)?;
        let mut permissions = metadata.permissions();
        permissions.set_mode(0o755);
        std::fs::set_permissions(path, permissions)?;
    }
    Ok(())
}

#[tauri::command]
#[specta::specta]
pub async fn file_exists(path: String) -> Result<bool, Error> {
    Ok(Path::new(&path).exists())
}

#[derive(Debug, Type, serde::Serialize)]
pub struct FileMetadata {
    pub last_modified: u32,
}

#[tauri::command]
#[specta::specta]
pub async fn get_file_metadata(path: String) -> Result<FileMetadata, Error> {
    let metadata = std::fs::metadata(path)?;
    let last_modified = metadata
        .modified()?
        .duration_since(std::time::SystemTime::UNIX_EPOCH)?;
    Ok(FileMetadata {
        last_modified: last_modified.as_secs() as u32,
    })
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn archive_kind_detects_tar_gz() {
        assert_eq!(
            archive_kind("https://example.com/file.tar.gz"),
            Some(ArchiveKind::TarGz)
        );
    }

    #[test]
    fn archive_kind_detects_zip() {
        assert_eq!(
            archive_kind("https://example.com/file.zip"),
            Some(ArchiveKind::Zip)
        );
    }

    #[test]
    fn archive_kind_detects_tar() {
        assert_eq!(
            archive_kind("https://example.com/file.tar"),
            Some(ArchiveKind::Tar)
        );
    }

    #[test]
    fn archive_kind_returns_none_for_plain_file() {
        assert_eq!(archive_kind("https://example.com/file.txt"), None);
    }

    #[test]
    fn archive_kind_ignores_query_string() {
        assert_eq!(
            archive_kind("https://example.com/file.zip?token=abc"),
            Some(ArchiveKind::Zip)
        );
        assert_eq!(
            archive_kind("https://example.com/file.tar.gz#frag"),
            Some(ArchiveKind::TarGz)
        );
    }

    #[tokio::test]
    async fn file_exists_returns_true_for_existing_file() {
        let tmp = std::env::temp_dir().join("fs_test_exists.tmp");
        std::fs::write(&tmp, b"data").unwrap();
        let result = file_exists(tmp.to_string_lossy().to_string())
            .await
            .unwrap();
        assert!(result);
        std::fs::remove_file(&tmp).ok();
    }

    #[tokio::test]
    async fn file_exists_returns_false_for_missing_file() {
        let result = file_exists("/nonexistent/path/file.tmp".to_string())
            .await
            .unwrap();
        assert!(!result);
    }

    #[tokio::test]
    async fn get_file_metadata_returns_last_modified() {
        let tmp = std::env::temp_dir().join("fs_test_metadata.tmp");
        std::fs::write(&tmp, b"data").unwrap();
        let meta = get_file_metadata(tmp.to_string_lossy().to_string())
            .await
            .unwrap();
        assert!(meta.last_modified > 0);
        std::fs::remove_file(&tmp).ok();
    }

    #[tokio::test]
    async fn get_file_metadata_errors_for_missing_file() {
        let result = get_file_metadata("/nonexistent/path/file.tmp".to_string()).await;
        assert!(result.is_err());
    }
}
