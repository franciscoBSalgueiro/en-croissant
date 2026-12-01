use serde::{Deserialize, Serialize};
use shakmaty::{
    fen::{Epd, Fen},
    san::SanPlus,
    uci::UciMove,
    CastlingMode, Chess, EnPassantMode,
};
use specta::Type;
use std::{
    collections::{HashMap, VecDeque},
    path::{Path, PathBuf},
    sync::{Arc, Mutex},
};

use crate::{db::models::*, error::Error, AppState};

use super::{duckdb_pool_key, get_duckdb_pool, Connection, GameQuery, Sides};

const POSITION_CACHE_CAPACITY: usize = 4096;

#[derive(Default)]
pub(crate) struct PositionCache {
    entries: HashMap<String, Vec<PositionStats>>,
    order: VecDeque<String>,
}

impl PositionCache {
    fn get_or_compute(
        &mut self,
        key: String,
        compute: impl FnOnce() -> Result<Vec<PositionStats>, Error>,
    ) -> Result<Vec<PositionStats>, Error> {
        if let Some(stats) = self.entries.get(&key) {
            return Ok(stats.clone());
        }
        let stats = compute()?;
        if self.entries.len() == POSITION_CACHE_CAPACITY {
            if let Some(oldest) = self.order.pop_front() {
                self.entries.remove(&oldest);
            }
        }
        self.order.push_back(key.clone());
        self.entries.insert(key, stats.clone());
        Ok(stats)
    }
}

pub(super) fn position_cache(state: &AppState, path: &Path) -> Arc<Mutex<PositionCache>> {
    state
        .position_caches
        .entry(duckdb_pool_key(path))
        .or_insert_with(|| Arc::new(Mutex::new(PositionCache::default())))
        .clone()
}

fn position_cache_key(position: &Chess, where_sql: &str) -> String {
    format!(
        "{}|{}",
        Epd::from_position(position, EnPassantMode::Legal),
        where_sql
    )
}

const INITIAL_FEN: &str = "rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR w KQkq - 0 1";

#[derive(Debug, Clone, Deserialize, Type, PartialEq, Eq, Hash)]
pub struct PositionQueryJs {
    pub fen: String,
    pub type_: String,
}

#[derive(Debug, Serialize, Deserialize, Clone, Type, PartialEq)]
pub struct PositionStats {
    #[serde(rename = "move")]
    pub move_: String,
    pub total: i32,
    pub white: i32,
    pub draw: i32,
    pub black: i32,
}

fn sql_literal(value: &str) -> String {
    format!("'{}'", value.replace('\'', "''"))
}

fn map_wanted_result_filter(value: &str) -> Option<&'static str> {
    match value {
        "whitewon" => Some("1-0"),
        "blackwon" => Some("0-1"),
        "draw" => Some("1/2-1/2"),
        _ => None,
    }
}

fn uci_to_san(uci_move: &str, position: &Chess) -> String {
    if uci_move == "*" {
        return uci_move.to_string();
    }

    let Ok(uci) = UciMove::from_ascii(uci_move.as_bytes()) else {
        return uci_move.to_string();
    };

    let Ok(chess_move) = uci.to_move(position) else {
        return uci_move.to_string();
    };

    SanPlus::from_move(position.clone(), chess_move).to_string()
}

fn build_position_where_clauses(query: &GameQuery, full_fen: Option<&str>) -> Vec<String> {
    let mut clauses = Vec::new();

    if let Some(outcome) = query.outcome.as_deref() {
        clauses.push(format!("result = {}", sql_literal(outcome)));
    }

    if let Some(wanted_result) = query
        .wanted_result
        .as_deref()
        .and_then(map_wanted_result_filter)
    {
        clauses.push(format!("result = {}", sql_literal(wanted_result)));
    }

    if let Some(start_date) = query.start_date.as_deref() {
        clauses.push(format!(
            "utc_timestamp >= strptime({}, '%Y.%m.%d')",
            sql_literal(start_date)
        ));
    }

    if let Some(end_date) = query.end_date.as_deref() {
        clauses.push(format!(
            "utc_timestamp < strptime({}, '%Y.%m.%d') + INTERVAL 1 DAY",
            sql_literal(end_date)
        ));
    }

    if let Some(tournament) = query.tournament.as_deref() {
        clauses.push(format!("event = {}", sql_literal(tournament)));
    }

    match query.sides.as_ref() {
        Some(Sides::WhiteBlack) => {
            if let Some(player1) = query.player1.as_deref() {
                clauses.push(format!("white = {}", sql_literal(player1)));
            }
            if let Some(player2) = query.player2.as_deref() {
                clauses.push(format!("black = {}", sql_literal(player2)));
            }
            if let Some(range1) = query.range1 {
                clauses.push(format!(
                    "white_rating BETWEEN {} AND {}",
                    range1.0, range1.1
                ));
            }
            if let Some(range2) = query.range2 {
                clauses.push(format!(
                    "black_rating BETWEEN {} AND {}",
                    range2.0, range2.1
                ));
            }
        }
        Some(Sides::BlackWhite) => {
            if let Some(player1) = query.player1.as_deref() {
                clauses.push(format!("black = {}", sql_literal(player1)));
            }
            if let Some(player2) = query.player2.as_deref() {
                clauses.push(format!("white = {}", sql_literal(player2)));
            }
            if let Some(range1) = query.range1 {
                clauses.push(format!(
                    "black_rating BETWEEN {} AND {}",
                    range1.0, range1.1
                ));
            }
            if let Some(range2) = query.range2 {
                clauses.push(format!(
                    "white_rating BETWEEN {} AND {}",
                    range2.0, range2.1
                ));
            }
        }
        Some(Sides::Any) => {
            let player1 = query.player1.as_deref();
            let player2 = query.player2.as_deref();

            match (player1, player2) {
                (Some(player1), Some(player2)) => {
                    let p1 = sql_literal(player1);
                    let p2 = sql_literal(player2);
                    clauses.push(format!(
                        "((white = {p1} AND black = {p2}) OR (white = {p2} AND black = {p1}))"
                    ));
                }
                (Some(player1), None) => {
                    let p1 = sql_literal(player1);
                    clauses.push(format!("(white = {p1} OR black = {p1})"));
                }
                (None, Some(player2)) => {
                    let p2 = sql_literal(player2);
                    clauses.push(format!("(white = {p2} OR black = {p2})"));
                }
                (None, None) => {}
            }

            if let (Some(range1), Some(range2)) = (query.range1, query.range2) {
                clauses.push(format!(
                    "((white_rating BETWEEN {} AND {}) OR (black_rating BETWEEN {} AND {}) OR (white_rating BETWEEN {} AND {}) OR (black_rating BETWEEN {} AND {}))",
                    range1.0,
                    range1.1,
                    range1.0,
                    range1.1,
                    range2.0,
                    range2.1,
                    range2.0,
                    range2.1,
                ));
            } else {
                if let Some(range1) = query.range1 {
                    clauses.push(format!(
                        "((white_rating BETWEEN {} AND {}) OR (black_rating BETWEEN {} AND {}))",
                        range1.0, range1.1, range1.0, range1.1,
                    ));
                }
                if let Some(range2) = query.range2 {
                    clauses.push(format!(
                        "((white_rating BETWEEN {} AND {}) OR (black_rating BETWEEN {} AND {}))",
                        range2.0, range2.1, range2.0, range2.1,
                    ));
                }
            }
        }
        None => {
            if let Some(player1) = query.player1.as_deref() {
                clauses.push(format!("white = {}", sql_literal(player1)));
            }
            if let Some(player2) = query.player2.as_deref() {
                clauses.push(format!("black = {}", sql_literal(player2)));
            }
            if let Some(range1) = query.range1 {
                clauses.push(format!(
                    "white_rating BETWEEN {} AND {}",
                    range1.0, range1.1
                ));
            }
            if let Some(range2) = query.range2 {
                clauses.push(format!(
                    "black_rating BETWEEN {} AND {}",
                    range2.0, range2.1
                ));
            }
        }
    }

    if let Some(full_fen) = full_fen.filter(|fen| {
        fen.split_whitespace().count() >= 2 && Fen::from_ascii(fen.as_bytes()).is_ok()
    }) {
        clauses.push(format!(
            "matches_fen(movedata, {}, COALESCE(fen, {}))",
            sql_literal(full_fen),
            sql_literal(INITIAL_FEN)
        ));
    }

    clauses
}

#[allow(dead_code)]
#[derive(Clone, serde::Serialize)]
pub struct ProgressPayload {
    pub progress: f64,
    pub id: String,
    pub finished: bool,
}

#[tauri::command]
#[specta::specta]
pub async fn search_position(
    file: PathBuf,
    query: GameQuery,
    _tab_id: String,
    state: tauri::State<'_, AppState>,
) -> Result<(Vec<PositionStats>, Vec<NormalizedGame>), Error> {
    search_position_inner(file, query, &state).await
}

pub(crate) async fn search_position_inner(
    file: PathBuf,
    query: GameQuery,
    state: &AppState,
) -> Result<(Vec<PositionStats>, Vec<NormalizedGame>), Error> {
    let Some(position_query) = query.position.clone() else {
        return Ok((vec![], vec![]));
    };

    if position_query.type_ != "exact" {
        return Ok((vec![], vec![]));
    }

    let fen = Fen::from_ascii(position_query.fen.as_bytes())?;
    let setup = fen.into_setup();
    let castling_mode = CastlingMode::detect(&setup);
    let reference_position: Chess = setup.position(castling_mode)?;

    let db_pool = get_duckdb_pool(state, &file)?;
    let cache = position_cache(state, &file);

    let where_clauses = build_position_where_clauses(&query, None);

    let where_sql = if where_clauses.is_empty() {
        String::new()
    } else {
        format!("WHERE {}", where_clauses.join(" AND "))
    };

    let matching_positions = format!(
        "SELECT result, next_move_at_fen(movedata, {}, fen) AS next_move FROM games {where_sql}",
        sql_literal(&position_query.fen),
    );

    let key = position_cache_key(&reference_position, &where_sql);
    tokio::task::spawn_blocking(move || {
        let mut cache = cache
            .lock()
            .map_err(|_| std::io::Error::other("position cache mutex poisoned"))?;
        let openings = cache.get_or_compute(key, || {
            let db = db_pool.get()?;
            let openings = query_position_stats(&db, &matching_positions)?
                .into_iter()
                .map(|mut stat| {
                    stat.move_ = uci_to_san(&stat.move_, &reference_position);
                    stat
                })
                .collect();
            Ok(openings)
        })?;

        Ok((openings, vec![]))
    })
    .await
    .map_err(|err| std::io::Error::other(err.to_string()))?
}

fn query_position_stats(
    db: &Connection,
    matching_positions: &str,
) -> Result<Vec<PositionStats>, Error> {
    let sql = format!(
        "WITH matching_positions AS ({matching_positions})
        SELECT next_move,
            COUNT(*) AS total_games,
            SUM(CASE WHEN result = '1-0' THEN 1 ELSE 0 END) AS white_wins,
            SUM(CASE WHEN result = '0-1' THEN 1 ELSE 0 END) AS black_wins,
            SUM(CASE WHEN result = '1/2-1/2' THEN 1 ELSE 0 END) AS draws
        FROM matching_positions
        WHERE next_move IS NOT NULL
        GROUP BY next_move
        ORDER BY total_games DESC;"
    );
    let openings = db
        .prepare(&sql)?
        .query_map([], |row| {
            Ok(PositionStats {
                move_: row.get("next_move")?,
                total: row.get("total_games")?,
                white: row.get("white_wins")?,
                draw: row.get("draws")?,
                black: row.get("black_wins")?,
            })
        })?
        .collect::<Result<Vec<_>, _>>()?;
    Ok(openings)
}

pub async fn is_position_in_db(
    file: PathBuf,
    query: GameQuery,
    state: tauri::State<'_, AppState>,
) -> Result<bool, Error> {
    is_position_in_db_inner(file, query, &state).await
}

pub(crate) async fn is_position_in_db_inner(
    file: PathBuf,
    query: GameQuery,
    state: &AppState,
) -> Result<bool, Error> {
    let Some(position_query) = query.position.clone() else {
        return Ok(false);
    };

    if position_query.type_ != "exact" {
        return Ok(false);
    }

    let db_pool = get_duckdb_pool(state, &file)?;
    let db = db_pool.get()?;

    let where_clauses = build_position_where_clauses(&query, Some(&position_query.fen));

    let where_sql = if where_clauses.is_empty() {
        String::new()
    } else {
        format!("WHERE {}", where_clauses.join(" AND "))
    };

    let sql = format!(
        "SELECT EXISTS(SELECT 1 FROM games {where_clause} LIMIT 1);",
        where_clause = where_sql,
    );

    let exists = db.query_row(&sql, [], |row| row.get::<_, bool>(0))?;
    Ok(exists)
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::db::PositionQueryJs;
    use shakmaty::FromSetup;

    fn initial_fen() -> String {
        INITIAL_FEN.to_string()
    }

    fn stats(move_: &str, total: i32, white: i32, draw: i32, black: i32) -> PositionStats {
        PositionStats {
            move_: move_.to_string(),
            total,
            white,
            draw,
            black,
        }
    }

    fn query_with_position(fen: &str, type_: &str) -> GameQuery {
        GameQuery {
            position: Some(PositionQueryJs {
                fen: fen.to_string(),
                type_: type_.to_string(),
            }),
            ..Default::default()
        }
    }

    #[test]
    fn sql_literal_escapes_single_quotes() {
        assert_eq!(sql_literal("O'Brien"), "'O''Brien'");
        assert_eq!(sql_literal("no quotes"), "'no quotes'");
        assert_eq!(sql_literal(""), "''");
    }

    #[test]
    fn wanted_result_filter_maps_known_values() {
        assert_eq!(map_wanted_result_filter("whitewon"), Some("1-0"));
        assert_eq!(map_wanted_result_filter("blackwon"), Some("0-1"));
        assert_eq!(map_wanted_result_filter("draw"), Some("1/2-1/2"));
        assert_eq!(map_wanted_result_filter("anything-else"), None);
    }

    #[test]
    fn uci_to_san_passes_through_star_and_unparsable_input() {
        assert_eq!(uci_to_san("*", &Chess::default()), "*");
        assert_eq!(uci_to_san("not-a-move", &Chess::default()), "not-a-move");
    }

    #[test]
    fn uci_to_san_converts_legal_moves() {
        let position = Chess::default();
        assert_eq!(uci_to_san("e2e4", &position), "e4");
        assert_eq!(uci_to_san("g1f3", &position), "Nf3");

        let after_e4 = Chess::from_setup(
            Fen::from_ascii(
                "rnbqkbnr/pppppppp/8/8/4P3/8/PPPP1PPP/RNBQKBNR b KQkq e3 0 1".as_bytes(),
            )
            .unwrap()
            .into_setup(),
            CastlingMode::Chess960,
        )
        .unwrap();
        assert_eq!(uci_to_san("e7e5", &after_e4), "e5");
    }

    #[test]
    fn uci_to_san_passes_through_unplayable_moves() {
        // e2e5 is not a legal chess move from the initial position.
        assert_eq!(uci_to_san("e2e5", &Chess::default()), "e2e5");
    }

    #[test]
    fn position_cache_key_depends_on_position_and_where_sql() {
        let position = Chess::default();
        let a = position_cache_key(&position, "WHERE result = '1-0'");
        let b = position_cache_key(&position, "WHERE result = '0-1'");
        assert_ne!(a, b);
        assert_eq!(a, position_cache_key(&position, "WHERE result = '1-0'"));
    }

    #[test]
    fn where_clauses_empty_query_yields_nothing() {
        assert!(build_position_where_clauses(&GameQuery::default(), None).is_empty());
    }

    #[test]
    fn where_clauses_cover_outcome_wanted_result_dates_and_tournament() {
        let query = GameQuery {
            outcome: Some("1-0".to_string()),
            wanted_result: Some("whitewon".to_string()),
            start_date: Some("2024.01.01".to_string()),
            end_date: Some("2024.12.31".to_string()),
            tournament: Some("Tata Steel".to_string()),
            ..Default::default()
        };
        let clauses = build_position_where_clauses(&query, None);
        assert!(clauses.contains(&"result = '1-0'".to_string()));
        assert!(clauses.contains(&"result = '1-0'".to_string()));
        assert!(clauses
            .iter()
            .any(|c| c.contains("utc_timestamp >= strptime('2024.01.01'")));
        assert!(clauses
            .iter()
            .any(|c| c.contains("utc_timestamp < strptime('2024.12.31'")));
        assert!(clauses.contains(&"event = 'Tata Steel'".to_string()));
    }

    #[test]
    fn where_clauses_white_black_sides_use_white_and_black_columns() {
        let query = GameQuery {
            sides: Some(Sides::WhiteBlack),
            player1: Some("Alice".to_string()),
            player2: Some("Bob".to_string()),
            range1: Some((2000, 2500)),
            range2: Some((1500, 2200)),
            ..Default::default()
        };
        let clauses = build_position_where_clauses(&query, None);
        assert!(clauses.contains(&"white = 'Alice'".to_string()));
        assert!(clauses.contains(&"black = 'Bob'".to_string()));
        assert!(clauses.contains(&"white_rating BETWEEN 2000 AND 2500".to_string()));
        assert!(clauses.contains(&"black_rating BETWEEN 1500 AND 2200".to_string()));
    }

    #[test]
    fn where_clauses_black_white_sides_swap_columns() {
        let query = GameQuery {
            sides: Some(Sides::BlackWhite),
            player1: Some("Alice".to_string()),
            player2: Some("Bob".to_string()),
            range1: Some((2000, 2500)),
            range2: Some((1500, 2200)),
            ..Default::default()
        };
        let clauses = build_position_where_clauses(&query, None);
        assert!(clauses.contains(&"black = 'Alice'".to_string()));
        assert!(clauses.contains(&"white = 'Bob'".to_string()));
        assert!(clauses.contains(&"black_rating BETWEEN 2000 AND 2500".to_string()));
        assert!(clauses.contains(&"white_rating BETWEEN 1500 AND 2200".to_string()));
    }

    #[test]
    fn where_clauses_any_sides_match_either_color() {
        let query = GameQuery {
            sides: Some(Sides::Any),
            player1: Some("Alice".to_string()),
            player2: Some("Bob".to_string()),
            ..Default::default()
        };
        let clauses = build_position_where_clauses(&query, None);
        assert_eq!(
            clauses,
            vec![
                "((white = 'Alice' AND black = 'Bob') OR (white = 'Bob' AND black = 'Alice'))"
                    .to_string()
            ]
        );

        let only_first = GameQuery {
            sides: Some(Sides::Any),
            player1: Some("Alice".to_string()),
            ..Default::default()
        };
        assert_eq!(
            build_position_where_clauses(&only_first, None),
            vec!["(white = 'Alice' OR black = 'Alice')".to_string()]
        );

        let only_second = GameQuery {
            sides: Some(Sides::Any),
            player2: Some("Bob".to_string()),
            ..Default::default()
        };
        assert_eq!(
            build_position_where_clauses(&only_second, None),
            vec!["(white = 'Bob' OR black = 'Bob')".to_string()]
        );

        let neither = GameQuery {
            sides: Some(Sides::Any),
            ..Default::default()
        };
        assert!(build_position_where_clauses(&neither, None).is_empty());
    }

    #[test]
    fn where_clauses_any_sides_ranges_match_either_color() {
        let query = GameQuery {
            sides: Some(Sides::Any),
            range1: Some((2000, 2500)),
            range2: Some((1500, 2200)),
            ..Default::default()
        };
        let clauses = build_position_where_clauses(&query, None);
        assert_eq!(
            clauses,
            vec![
                "((white_rating BETWEEN 2000 AND 2500) OR (black_rating BETWEEN 2000 AND 2500) OR (white_rating BETWEEN 1500 AND 2200) OR (black_rating BETWEEN 1500 AND 2200))".to_string()
            ]
        );

        let only_first = GameQuery {
            sides: Some(Sides::Any),
            range1: Some((2000, 2500)),
            ..Default::default()
        };
        assert_eq!(
            build_position_where_clauses(&only_first, None),
            vec![
                "((white_rating BETWEEN 2000 AND 2500) OR (black_rating BETWEEN 2000 AND 2500))"
                    .to_string()
            ]
        );

        let only_second = GameQuery {
            sides: Some(Sides::Any),
            range2: Some((1500, 2200)),
            ..Default::default()
        };
        assert_eq!(
            build_position_where_clauses(&only_second, None),
            vec![
                "((white_rating BETWEEN 1500 AND 2200) OR (black_rating BETWEEN 1500 AND 2200))"
                    .to_string()
            ]
        );
    }

    #[test]
    fn where_clauses_without_sides_use_white_and_black_columns() {
        let query = GameQuery {
            player1: Some("Alice".to_string()),
            player2: Some("Bob".to_string()),
            range1: Some((2000, 2500)),
            range2: Some((1500, 2200)),
            ..Default::default()
        };
        let clauses = build_position_where_clauses(&query, None);
        assert_eq!(
            clauses,
            vec![
                "white = 'Alice'".to_string(),
                "black = 'Bob'".to_string(),
                "white_rating BETWEEN 2000 AND 2500".to_string(),
                "black_rating BETWEEN 1500 AND 2200".to_string(),
            ]
        );
    }

    #[test]
    fn where_clauses_add_matches_fen_for_valid_full_fen() {
        let clauses = build_position_where_clauses(&GameQuery::default(), Some(INITIAL_FEN));
        assert_eq!(
            clauses,
            vec![format!(
                "matches_fen(movedata, '{}', COALESCE(fen, '{}'))",
                INITIAL_FEN, INITIAL_FEN
            )]
        );

        assert!(build_position_where_clauses(&GameQuery::default(), Some("garbage")).is_empty());
        assert!(build_position_where_clauses(&GameQuery::default(), Some("too few")).is_empty());
    }

    #[test]
    fn position_cache_reuses_computed_stats() {
        let mut cache = PositionCache::default();
        let mut calls = 0;
        let computed = cache
            .get_or_compute("key".to_string(), || {
                calls += 1;
                Ok(vec![stats("e4", 1, 1, 0, 0)])
            })
            .unwrap();
        assert_eq!(calls, 1);
        assert_eq!(computed, vec![stats("e4", 1, 1, 0, 0)]);

        let cached = cache
            .get_or_compute("key".to_string(), || {
                calls += 1;
                Ok(vec![])
            })
            .unwrap();
        assert_eq!(calls, 1);
        assert_eq!(cached, computed);
    }

    #[test]
    fn position_cache_evicts_oldest_entry_at_capacity() {
        let mut cache = PositionCache::default();
        for i in 0..POSITION_CACHE_CAPACITY {
            cache
                .get_or_compute(format!("key-{i}"), || Ok(vec![stats("e4", 1, 1, 0, 0)]))
                .unwrap();
        }
        assert_eq!(cache.entries.len(), POSITION_CACHE_CAPACITY);

        cache
            .get_or_compute("new-key".to_string(), || Ok(vec![stats("e4", 1, 1, 0, 0)]))
            .unwrap();
        assert_eq!(cache.entries.len(), POSITION_CACHE_CAPACITY);
        assert!(!cache.entries.contains_key("key-0"));
        assert!(cache.entries.contains_key("new-key"));
    }

    #[test]
    fn query_position_stats_aggregates_matches() {
        let db = Connection::open_in_memory().unwrap();
        let matching = "SELECT result, next_move FROM (
                SELECT '1-0' AS result, 'e2e4' AS next_move
                UNION ALL
                SELECT '1/2-1/2', 'e2e4'
                UNION ALL
                SELECT '0-1', 'd2d4') t";
        let stats = query_position_stats(&db, matching).unwrap();
        assert_eq!(stats.len(), 2);
        let e4 = stats.iter().find(|s| s.move_ == "e2e4").unwrap();
        assert_eq!(e4.total, 2);
        assert_eq!(e4.white, 1);
        assert_eq!(e4.draw, 1);
        assert_eq!(e4.black, 0);
        let d4 = stats.iter().find(|s| s.move_ == "d2d4").unwrap();
        assert_eq!(d4.total, 1);
        assert_eq!(d4.black, 1);
    }

    #[tokio::test]
    async fn search_position_inner_without_position_returns_empty() {
        let state = AppState::default();
        let (stats, games) =
            search_position_inner(PathBuf::from("unused.duckdb"), GameQuery::default(), &state)
                .await
                .unwrap();
        assert!(stats.is_empty());
        assert!(games.is_empty());
    }

    #[tokio::test]
    async fn search_position_inner_rejects_non_exact_position_type() {
        let state = AppState::default();
        let (stats, games) = search_position_inner(
            PathBuf::from("unused.duckdb"),
            query_with_position(initial_fen().as_str(), "fuzzy"),
            &state,
        )
        .await
        .unwrap();
        assert!(stats.is_empty());
        assert!(games.is_empty());
    }

    #[tokio::test]
    async fn search_position_inner_rejects_invalid_fen() {
        let state = AppState::default();
        let result = search_position_inner(
            PathBuf::from("unused.duckdb"),
            query_with_position("not a fen", "exact"),
            &state,
        )
        .await;
        assert!(result.is_err());
    }

    #[tokio::test]
    async fn is_position_in_db_inner_without_position_returns_false() {
        let state = AppState::default();
        assert!(!is_position_in_db_inner(
            PathBuf::from("unused.duckdb"),
            GameQuery::default(),
            &state,
        )
        .await
        .unwrap());
    }

    #[tokio::test]
    async fn is_position_in_db_inner_rejects_non_exact_position_type() {
        let state = AppState::default();
        assert!(!is_position_in_db_inner(
            PathBuf::from("unused.duckdb"),
            query_with_position(initial_fen().as_str(), "fuzzy"),
            &state,
        )
        .await
        .unwrap());
    }

    #[tokio::test]
    async fn search_position_inner_finds_next_moves() {
        let directory = tempfile::tempdir().unwrap();
        let path = directory.path().join("games.duckdb");
        let state = AppState::default();
        let extension = PathBuf::from(env!("CARGO_MANIFEST_DIR"))
            .parent()
            .unwrap()
            .join("aixchess.duckdb_extension");
        *state.aixchess_extension_path.lock().unwrap() = Some(extension);

        {
            let pool = get_duckdb_pool(&state, &path).unwrap();
            let db = pool.get().unwrap();
            db.execute_batch(include_str!("init-database.sql")).unwrap();
            let game = crate::db::pgn::parse_single_game(
                "[Event \"Test\"]\n[White \"Alice\"]\n[Black \"Bob\"]\n[Result \"1/2-1/2\"]\n\n1. e4 e5 2. Nf3 Nc6 1/2-1/2",
            )
            .unwrap();
            let mut appender = crate::db::game_appender(&db).unwrap();
            appender
                .append_row(duckdb::appender_params_from_iter(game.database_values()))
                .unwrap();
            appender.flush().unwrap();
        }

        let query = query_with_position(INITIAL_FEN, "exact");
        let (stats, _) = search_position_inner(path.clone(), query, &state)
            .await
            .unwrap();
        assert_eq!(stats.len(), 1);
        assert_eq!(stats[0].move_, "e4");
        assert_eq!(stats[0].total, 1);
        assert_eq!(stats[0].draw, 1);

        assert!(
            is_position_in_db_inner(path, query_with_position(INITIAL_FEN, "exact"), &state,)
                .await
                .unwrap()
        );
    }
}

#[cfg(test)]
mod command_tests {
    use super::*;
    use tauri::Manager;

    fn query_with_position(fen: &str, type_: &str) -> GameQuery {
        GameQuery {
            position: Some(PositionQueryJs {
                fen: fen.to_string(),
                type_: type_.to_string(),
            }),
            ..Default::default()
        }
    }

    #[test]
    fn position_cache_returns_the_same_arc_per_path() {
        let state = AppState::default();
        let path = PathBuf::from("cache-identity.duckdb");
        let first = position_cache(&state, &path);
        let second = position_cache(&state, &path);
        assert!(Arc::ptr_eq(&first, &second));

        let other = position_cache(&state, &PathBuf::from("other.duckdb"));
        assert!(!Arc::ptr_eq(&first, &other));
    }

    async fn temp_db_with_game(state: &AppState) -> (tempfile::TempDir, PathBuf) {
        let directory = tempfile::tempdir().unwrap();
        let path = directory.path().join("games.duckdb");
        let extension = PathBuf::from(env!("CARGO_MANIFEST_DIR"))
            .parent()
            .unwrap()
            .join("aixchess.duckdb_extension");
        *state.aixchess_extension_path.lock().unwrap() = Some(extension);
        {
            let pool = get_duckdb_pool(state, &path).unwrap();
            let db = pool.get().unwrap();
            db.execute_batch(include_str!("init-database.sql")).unwrap();
            let game = crate::db::pgn::parse_single_game(
                "[Event \"Test\"]\n[White \"Alice\"]\n[Black \"Bob\"]\n[Result \"1/2-1/2\"]\n\n1. e4 e5 2. Nf3 Nc6 1/2-1/2",
            )
            .unwrap();
            let mut appender = crate::db::game_appender(&db).unwrap();
            appender
                .append_row(duckdb::appender_params_from_iter(game.database_values()))
                .unwrap();
            appender.flush().unwrap();
        }
        (directory, path)
    }

    #[tokio::test]
    async fn search_position_command_matches_inner_result() {
        let app = tauri::test::mock_app();
        app.manage(AppState::default());
        let state = app.state::<AppState>();
        let (_directory, path) = temp_db_with_game(&state).await;
        let query = query_with_position(INITIAL_FEN, "exact");
        let (command_stats, _) = search_position(
            path.clone(),
            query.clone(),
            "tab-1".to_string(),
            state.clone(),
        )
        .await
        .unwrap();
        let (inner_stats, _) = search_position_inner(path.clone(), query, &state)
            .await
            .unwrap();
        assert_eq!(command_stats.len(), inner_stats.len());
        assert_eq!(command_stats[0].move_, "e4");
        assert_eq!(command_stats[0].total, 1);
    }

    #[tokio::test]
    async fn is_position_in_db_command_returns_false_without_position() {
        let app = tauri::test::mock_app();
        app.manage(AppState::default());
        let state = app.state::<AppState>();
        let in_db = is_position_in_db(PathBuf::from("unused.duckdb"), GameQuery::default(), state)
            .await
            .unwrap();
        assert!(!in_db);
    }

    #[tokio::test]
    async fn is_position_in_db_command_matches_inner_result() {
        let app = tauri::test::mock_app();
        app.manage(AppState::default());
        let state = app.state::<AppState>();
        let (_directory, path) = temp_db_with_game(&state).await;
        let query = query_with_position(INITIAL_FEN, "exact");
        let command_result = is_position_in_db(path.clone(), query.clone(), state.clone())
            .await
            .unwrap();
        let inner_result = is_position_in_db_inner(path, query, &state).await.unwrap();
        assert_eq!(command_result, inner_result);
        assert!(command_result);
    }
}
