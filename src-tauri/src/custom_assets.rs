use std::collections::HashMap;
use std::fs;
use std::path::{Path, PathBuf};

use serde::Serialize;
use tauri::{AppHandle, Manager};

/// Supported image extensions for custom pieces and boards.
/// Note: `.jxl` should be enabled here once WebView2 and WebKitGTK achieve native support.
const SUPPORTED_EXTENSIONS: &[&str] = &["svg", "png", "jpg", "jpeg", "webp", "avif"];

/// Maps standard Lichess piece file stems to CSS class pairs used by Chessground
/// and `PieceComponent` (`.{role}.{color}`).
const PIECE_FILES: &[(&str, &str)] = &[
    ("wP", "pawn.white"),
    ("wN", "knight.white"),
    ("wB", "bishop.white"),
    ("wR", "rook.white"),
    ("wQ", "queen.white"),
    ("wK", "king.white"),
    ("bP", "pawn.black"),
    ("bN", "knight.black"),
    ("bB", "bishop.black"),
    ("bR", "rook.black"),
    ("bQ", "queen.black"),
    ("bK", "king.black"),
];

#[derive(Debug, Clone, Serialize, specta::Type)]
pub struct CustomPieceSet {
    /// Folder name under `$APPDATA/pieces/` (also used as the display name).
    pub name: String,
    /// Map of CSS selector key (e.g. `"pawn.white"`) to absolute file path.
    pub files: HashMap<String, String>,
}

#[derive(Debug, Clone, Serialize, specta::Type)]
pub struct CustomBoard {
    /// Filename without its final extension (used for display).
    pub name: String,
    /// Full filename on disk (e.g. `"my.cool.board.png"`).
    pub file_name: String,
    /// Absolute path to the main board image.
    pub path: String,
    /// Absolute path to `<name>.thumbnail.<ext>` if present.
    pub thumbnail_path: Option<String>,
}

#[derive(Debug, Clone, Serialize, specta::Type)]
pub struct CustomAssets {
    pub pieces: Vec<CustomPieceSet>,
    pub boards: Vec<CustomBoard>,
}

fn is_supported_image(path: &Path) -> bool {
    path.extension()
        .and_then(|ext| ext.to_str())
        .map(|ext| SUPPORTED_EXTENSIONS.contains(&ext.to_ascii_lowercase().as_str()))
        .unwrap_or(false)
}

fn ensure_dir(path: &Path) -> Result<(), String> {
    if !path.exists() {
        fs::create_dir_all(path)
            .map_err(|e| format!("Failed to create directory {}: {e}", path.display()))?;
    }
    Ok(())
}

fn scan_pieces_dir(pieces_dir: &Path) -> Result<Vec<CustomPieceSet>, String> {
    ensure_dir(pieces_dir)?;
    let mut sets = Vec::new();

    let entries = fs::read_dir(pieces_dir)
        .map_err(|e| format!("Failed to read {}: {e}", pieces_dir.display()))?;

    for entry in entries.flatten() {
        let dir_path = entry.path();
        if !dir_path.is_dir() {
            continue;
        }

        let Some(name) = dir_path.file_name().and_then(|n| n.to_str()).map(String::from) else {
            continue;
        };

        let mut files = HashMap::new();

        if let Ok(piece_entries) = fs::read_dir(&dir_path) {
            for piece_entry in piece_entries.flatten() {
                let file_path = piece_entry.path();
                if !file_path.is_file() || !is_supported_image(&file_path) {
                    continue;
                }

                let Some(stem) = file_path.file_stem().and_then(|s| s.to_str()) else {
                    continue;
                };

                if let Some((_, selector)) = PIECE_FILES
                    .iter()
                    .find(|(expected, _)| expected.eq_ignore_ascii_case(stem))
                {
                    if let Some(path_str) = file_path.to_str() {
                        files.insert((*selector).to_string(), path_str.to_string());
                    }
                }
            }
        }

        // Only include folders that contain at least one recognized piece image.
        if !files.is_empty() {
            sets.push(CustomPieceSet { name, files });
        }
    }

    sets.sort_by(|a, b| a.name.to_lowercase().cmp(&b.name.to_lowercase()));
    Ok(sets)
}

fn find_thumbnail(boards_dir: &Path, stem: &str) -> Option<String> {
    for ext in SUPPORTED_EXTENSIONS {
        let candidate = boards_dir.join(format!("{stem}.thumbnail.{ext}"));
        if candidate.is_file() {
            return candidate.to_str().map(String::from);
        }
    }
    None
}

fn scan_boards_dir(boards_dir: &Path) -> Result<Vec<CustomBoard>, String> {
    ensure_dir(boards_dir)?;
    let mut boards = Vec::new();

    let entries = fs::read_dir(boards_dir)
        .map_err(|e| format!("Failed to read {}: {e}", boards_dir.display()))?;

    for entry in entries.flatten() {
        let file_path = entry.path();
        if !file_path.is_file() || !is_supported_image(&file_path) {
            continue;
        }

        let Some(file_name) = file_path.file_name().and_then(|n| n.to_str()) else {
            continue;
        };

        let Some(stem) = file_path.file_stem().and_then(|s| s.to_str()) else {
            continue;
        };

        // Ignore `*.thumbnail.*` files as standalone selectable boards.
        if stem.to_ascii_lowercase().ends_with(".thumbnail") {
            continue;
        }

        let Some(path_str) = file_path.to_str() else {
            continue;
        };

        boards.push(CustomBoard {
            name: stem.to_string(),
            file_name: file_name.to_string(),
            path: path_str.to_string(),
            thumbnail_path: find_thumbnail(boards_dir, stem),
        });
    }

    boards.sort_by(|a, b| a.name.to_lowercase().cmp(&b.name.to_lowercase()));
    Ok(boards)
}

fn app_assets_paths(app: &AppHandle) -> Result<(PathBuf, PathBuf), String> {
    let app_data = app
        .path()
        .app_data_dir()
        .map_err(|e| format!("Failed to resolve app data directory: {e}"))?;
    Ok((app_data.join("pieces"), app_data.join("boards")))
}

#[tauri::command]
#[specta::specta]
pub fn get_custom_assets(app: AppHandle) -> Result<CustomAssets, String> {
    let (pieces_dir, boards_dir) = app_assets_paths(&app)?;
    Ok(CustomAssets {
        pieces: scan_pieces_dir(&pieces_dir)?,
        boards: scan_boards_dir(&boards_dir)?,
    })
}

#[tauri::command]
#[specta::specta]
pub fn get_custom_pieces(app: AppHandle) -> Result<Vec<CustomPieceSet>, String> {
    let (pieces_dir, _) = app_assets_paths(&app)?;
    scan_pieces_dir(&pieces_dir)
}

#[tauri::command]
#[specta::specta]
pub fn get_custom_boards(app: AppHandle) -> Result<Vec<CustomBoard>, String> {
    let (_, boards_dir) = app_assets_paths(&app)?;
    scan_boards_dir(&boards_dir)
}