#![cfg_attr(
    all(not(debug_assertions), target_os = "windows"),
    windows_subsystem = "windows"
)]

mod chess;
mod db;
mod engine;
mod error;
mod game;
mod vision;

mod fs;
mod lexer;
#[cfg(target_os = "linux")]
mod linux_window;
mod oauth;
mod opening;
mod pgn;
mod progress;
mod puzzle;
mod sound;
#[cfg(target_os = "linux")]
mod linux_window_state;

use std::path::PathBuf;
use std::sync::{Arc, Mutex};

use chess::{BestMovesPayload, EngineProcess};
use dashmap::DashMap;
use db::{convert_legacy_database, convert_pgn, DatabaseProgress};
use derivative::Derivative;
use game::GameManager;
use progress::{clear_progress, get_progress, ProgressEvent, ProgressStore};

use log::LevelFilter;
use oauth::AuthState;
#[cfg(debug_assertions)]
use specta_typescript::{BigIntExportBehavior, Typescript};
use sysinfo::SystemExt;
use tauri::{Emitter, Manager, Window};
use tauri_plugin_log::{Target, TargetKind};

use crate::chess::{
    analyze_game, cancel_analysis, get_engine_config, get_engine_logs, kill_engine, kill_engines,
    stop_engine,
};
use crate::db::{
    compact_database, delete_database, delete_db_game, delete_empty_games, export_to_pgn,
    get_player, get_players_game_info, get_tournaments, search_position,
};
use crate::game::{
    abort_game, get_game_engine_logs, get_game_state, make_game_move, resign_game, start_game,
    take_back_game_move, ClockUpdateEvent, GameMoveEvent, GameOverEvent,
};

use crate::fs::set_file_as_executable;
use crate::lexer::lex_pgn;
use crate::oauth::authenticate;
use crate::pgn::{count_pgn_games, delete_game, read_games, write_game};
use crate::puzzle::{
    delete_puzzle_database, get_puzzle, get_puzzle_db_info, get_puzzle_themes,
    get_themes_for_puzzle,
};
use crate::sound::get_sound_server_port;
use crate::{
    chess::get_best_moves,
    db::{
        delete_duplicated_games, edit_db_info, get_db_info, get_games, get_players, merge_players,
        write_db_game,
    },
    fs::{download_file, file_exists, get_file_metadata},
    opening::{
        get_opening_from_fen, get_opening_from_fens, get_opening_from_name, search_opening_name,
    },
};

#[derive(Derivative)]
#[derivative(Default)]
pub struct AppState {
    duckdb_connection_pool:
        DashMap<String, Option<Arc<r2d2::Pool<duckdb::DuckdbConnectionManager>>>>,
    player_catalogs: DashMap<String, Arc<Mutex<Option<duckdb::Connection>>>>,
    aixchess_extension_path: Mutex<Option<PathBuf>>,
    position_caches: DashMap<String, Arc<Mutex<db::PositionCache>>>,
    pgn_offsets: DashMap<String, Vec<u64>>,
    pgn_writers: DashMap<PathBuf, Arc<tokio::sync::Mutex<()>>>,

    engine_processes: DashMap<(String, String), Arc<tokio::sync::Mutex<EngineProcess>>>,
    analysis_cancellations: DashMap<String, tokio::sync::oneshot::Sender<()>>,
    auth: AuthState,
    game_manager: GameManager,
    progress_state: ProgressStore,
}

#[tauri::command]
#[specta::specta]
async fn close_splashscreen(window: Window) -> Result<(), String> {
    let main_window = window
        .get_webview_window("main")
        .ok_or("no window labeled 'main' found")?;
    #[cfg(target_os = "linux")]
    linux_window_state::show(&main_window)?;
    #[cfg(not(target_os = "linux"))]
    main_window.show().map_err(|error| error.to_string())?;
    Ok(())
}

pub fn file_from_args(args: &[String], cwd: &str) -> Option<String> {
    let mut args = args.iter().skip(1);
    let first = args.next()?;
    let file = if first == "--" {
        args.next()?
    } else if first.starts_with('-') {
        return None;
    } else {
        first
    };
    if args.next().is_some() || file.to_ascii_lowercase().starts_with("encroissant:") {
        return None;
    }
    Some(
        std::path::Path::new(cwd)
            .join(file)
            .to_string_lossy()
            .into_owned(),
    )
}

fn main() {
    let specta_builder = tauri_specta::Builder::new()
        .commands(tauri_specta::collect_commands!(
            close_splashscreen,
            vision::recognize_chess_image,
            get_best_moves,
            analyze_game,
            cancel_analysis,
            stop_engine,
            kill_engine,
            kill_engines,
            get_engine_logs,
            memory_size,
            get_puzzle,
            search_opening_name,
            get_opening_from_fen,
            get_opening_from_fens,
            get_opening_from_name,
            get_players_game_info,
            get_engine_config,
            file_exists,
            get_file_metadata,
            merge_players,
            convert_pgn,
            convert_legacy_database,
            get_player,
            count_pgn_games,
            read_games,
            lex_pgn,
            is_bmi2_compatible,
            delete_game,
            delete_duplicated_games,
            delete_empty_games,
            compact_database,
            set_file_as_executable,
            edit_db_info,
            delete_db_game,
            write_db_game,
            delete_database,
            export_to_pgn,
            db::collection::collection_ids,
            db::collection::export_collection,
            db::collection::copy_collection,
            db::collection::delete_collection,
            authenticate,
            write_game,
            download_file,
            get_tournaments,
            get_db_info,
            get_games,
            search_position,
            get_players,
            get_puzzle_db_info,
            get_puzzle_themes,
            get_themes_for_puzzle,
            delete_puzzle_database,
            start_game,
            get_game_state,
            make_game_move,
            take_back_game_move,
            resign_game,
            abort_game,
            get_game_engine_logs,
            get_progress,
            clear_progress,
            get_sound_server_port
        ))
        .events(tauri_specta::collect_events!(
            BestMovesPayload,
            DatabaseProgress,
            ProgressEvent,
            GameMoveEvent,
            ClockUpdateEvent,
            GameOverEvent
        ));

    #[cfg(debug_assertions)]
    specta_builder
        .export(
            Typescript::default().bigint(BigIntExportBehavior::BigInt),
            "../src/bindings/generated.ts",
        )
        .expect("Failed to export types");

    #[cfg(debug_assertions)]
    let log_targets = [TargetKind::Stdout, TargetKind::Webview];

    #[cfg(not(debug_assertions))]
    let log_targets = [
        TargetKind::Stdout,
        TargetKind::LogDir {
            file_name: Some(String::from("en-croissant.log")),
        },
    ];

    tauri::Builder::default()
        .plugin(tauri_plugin_single_instance::init(|app, args, cwd| {
            if let Some(file) = file_from_args(&args, &cwd) {
                if let Err(err) = app.emit_to("main", "open-cli-file", file) {
                    log::error!("Failed to forward command-line file: {err}");
                }
            }
            if let Some(window) = app.get_webview_window("main") {
                let _ = window.show();
                let _ = window.unminimize();
                let _ = window.set_focus();
            }
        }))
        .plugin(tauri_plugin_deep_link::init())
        // Don't restore visibility: the window stays hidden until the frontend
        // has rendered (see close_splashscreen), avoiding a white flash.
        .plugin(
            tauri_plugin_window_state::Builder::new()
                .with_state_flags(
                    tauri_plugin_window_state::StateFlags::all()
                        & !tauri_plugin_window_state::StateFlags::VISIBLE,
                )
                .build(),
        )
        .plugin(tauri_plugin_process::init())
        .plugin(
            tauri_plugin_log::Builder::default()
                .targets(log_targets.map(Target::new))
                .level(LevelFilter::Info)
                .build(),
        )
        .invoke_handler(specta_builder.invoke_handler())
        .plugin(tauri_plugin_opener::init())
        .plugin(tauri_plugin_http::init())
        .plugin(tauri_plugin_fs::init())
        .plugin(tauri_plugin_dialog::init())
        .plugin(tauri_plugin_os::init())
        .manage(AppState::default())
        .setup(move |app| {
            log::info!("Setting up application");

            #[cfg(target_os = "linux")]
            if let Some(window) = app.get_webview_window("main") {
                linux_window::prepare_title_bar(&window.gtk_window()?);
            }

            let resource_dir = app
                .path()
                .resource_dir()
                .expect("failed to resolve application resource directory");
            let aixchess_extension_path = resource_dir.join("aixchess.duckdb_extension");
            // linuxdeploy rewrites ELF files under usr/lib, disturbing DuckDB's footer.
            #[cfg(target_os = "linux")]
            let aixchess_extension_path = if aixchess_extension_path.is_file() {
                aixchess_extension_path
            } else {
                resource_dir.join("../../libexec/en-croissant/aixchess.duckdb_extension")
            };
            let state = app.state::<AppState>();
            *state
                .aixchess_extension_path
                .lock()
                .expect("aixchess extension path mutex poisoned") = Some(aixchess_extension_path);

            #[cfg(any(target_os = "linux", windows))]
            {
                use tauri_plugin_deep_link::DeepLinkExt;

                if let Err(err) = app.deep_link().register_all() {
                    log::warn!("Failed to register deep-link protocols: {err}");
                }
            }

            // #[cfg(any(windows, target_os = "macos"))]
            // set_shadow(&app.get_webview_window("main").unwrap(), true).unwrap();

            specta_builder.mount_events(app);

            #[cfg(target_os = "linux")]
            {
                let sound_dir = app
                    .path()
                    .resolve("sound", tauri::path::BaseDirectory::Resource)
                    .expect("failed to resolve sound resource directory");
                let port = sound::start_sound_server(sound_dir);
                app.manage(sound::SoundServerPort(port));
            }
            #[cfg(not(target_os = "linux"))]
            app.manage(sound::SoundServerPort(0));

            #[cfg(desktop)]
            app.handle().plugin(tauri_plugin_cli::init())?;

            #[cfg(desktop)]
            app.handle()
                .plugin(tauri_plugin_updater::Builder::new().build())?;

            log::info!("Finished rust initialization");

            Ok(())
        })
        .build(tauri::generate_context!())
        .expect("error while building tauri application")
        .run(|app, event| {
            if let tauri::RunEvent::ExitRequested { .. } = event {
                let state = app.state::<AppState>();
                for entry in state.engine_processes.iter() {
                    if let Ok(mut process) = entry.value().try_lock() {
                        process.kill_sync();
                    }
                }
            }
        });
}

#[tauri::command]
#[specta::specta]
fn is_bmi2_compatible() -> bool {
    #[cfg(any(target_arch = "x86", target_arch = "x86_64"))]
    if is_x86_feature_detected!("bmi2") {
        return true;
    }
    false
}

#[tauri::command]
#[specta::specta]
fn memory_size() -> u32 {
    let total_bytes = sysinfo::System::new_all().total_memory();
    (total_bytes / 1024 / 1024) as u32
}
