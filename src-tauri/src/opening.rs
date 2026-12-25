use std::collections::HashMap;

use log::info;
use serde::{Deserialize, Serialize};
use shakmaty::{
    fen::Fen, san::San, uci::UciMove, CastlingMode, Chess, EnPassantMode, Position, Setup,
};

use lazy_static::lazy_static;
use specta::Type;
use strsim::{jaro_winkler, sorensen_dice};

use crate::error::Error;

#[derive(Debug, Clone)]
struct Opening {
    eco: String,
    name: String,
    family: String,
    variant: Option<String>,
    moves: Vec<String>,
    setup: Setup,
    pgn: Option<String>,
}

#[derive(Debug, Clone, Type, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct OpeningCatalogEntry {
    pub id: String,
    pub eco: String,
    pub name: String,
    pub moves: Vec<String>,
    pub final_fen: String,
    pub family: String,
    pub variant: Option<String>,
}

#[derive(Debug, Clone, Type, Serialize)]
pub struct OutOpening {
    name: String,
    fen: String,
}

#[derive(Deserialize)]
struct OpeningRecord {
    eco: String,
    name: String,
    pgn: String,
}

const TSV_DATA: [&[u8]; 5] = [
    include_bytes!("../data/a.tsv"),
    include_bytes!("../data/b.tsv"),
    include_bytes!("../data/c.tsv"),
    include_bytes!("../data/d.tsv"),
    include_bytes!("../data/e.tsv"),
];

const FISCHER_RANDOM_DATA: &[u8] = include_bytes!("../data/frc.tsv");

#[derive(Deserialize)]
struct FischerRandomRecord {
    name: String,
    fen: String,
}

#[tauri::command]
#[specta::specta]
pub fn get_opening_from_fen(fen: &str) -> Result<String, Error> {
    let fen: Fen = fen.parse()?;
    get_opening_from_setup(fen.into_setup())
}

#[tauri::command]
#[specta::specta]
pub fn get_opening_from_name(name: &str) -> Result<String, Error> {
    OPENINGS
        .iter()
        .find(|o| o.name == name)
        .map(|o| o.pgn.clone().expect("opening without pgn"))
        .ok_or_else(|| Error::NoOpeningFound)
}

#[tauri::command]
#[specta::specta]
pub fn get_opening_catalog() -> Vec<OpeningCatalogEntry> {
    OPENING_CATALOG.clone()
}

#[tauri::command]
#[specta::specta]
pub fn get_opening_from_fens(fens: Vec<String>) -> Result<String, Error> {
    for fen in fens.into_iter().rev() {
        if let Ok(opening) = get_opening_from_fen(&fen) {
            return Ok(opening);
        }
    }
    Err(Error::NoOpeningFound)
}

pub fn get_opening_from_setup(setup: Setup) -> Result<String, Error> {
    OPENINGS
        .iter()
        .find(|o| o.setup == setup)
        .map(|o| o.name.clone())
        .ok_or_else(|| Error::NoOpeningFound)
}

#[tauri::command]
#[specta::specta]
pub async fn search_opening_name(query: String) -> Result<Vec<OutOpening>, Error> {
    let lower_query = query.to_lowercase();
    let scores = OPENINGS
        .iter()
        .map(|opening| {
            let lower_name = opening.name.to_lowercase();
            let sorenson_score = sorensen_dice(&lower_query, &lower_name);
            let jaro_score = jaro_winkler(&lower_query, &lower_name);
            let score = sorenson_score.max(jaro_score);
            (opening.clone(), score)
        })
        .collect::<Vec<_>>();
    let mut best_matches = scores
        .into_iter()
        .filter(|(_, score)| *score > 0.8)
        .collect::<Vec<_>>();

    best_matches.sort_by(|a, b| b.1.partial_cmp(&a.1).unwrap());

    let best_matches_names = best_matches
        .iter()
        .map(|(o, _)| o.clone())
        .take(15)
        .map(|o| OutOpening {
            name: o.name,
            fen: Fen::try_from_setup(o.setup.clone()).unwrap().to_string(),
        })
        .collect();
    Ok(best_matches_names)
}

lazy_static! {
    static ref OPENINGS: Vec<Opening> = {
        info!("Initializing openings table...");

        let mut positions = vec![
            Opening {
                eco: "Extra".to_string(),
                name: "Starting Position".to_string(),
                family: "Starting Position".to_string(),
                variant: None,
                moves: Vec::new(),
                setup: Setup::default(),
                pgn: None,
            },
            Opening {
                eco: "Extra".to_string(),
                name: "Empty Board".to_string(),
                family: "Empty Board".to_string(),
                variant: None,
                moves: Vec::new(),
                setup: Setup::empty(),
                pgn: None,
            },
        ];

        for tsv in TSV_DATA {
            let mut rdr = csv::ReaderBuilder::new().delimiter(b'\t').from_reader(tsv);
            for result in rdr.deserialize() {
                let record: OpeningRecord = result.expect("Failed to deserialize opening");
                let mut pos = Chess::default();
                let mut moves = Vec::new();
                for token in record.pgn.split_whitespace() {
                    if let Ok(san) = token.parse::<San>() {
                        let mv = san.to_move(&pos).expect("legal move");
                        moves.push(
                            UciMove::from_move(mv.clone(), CastlingMode::Standard).to_string(),
                        );
                        pos.play_unchecked(mv);
                    }
                }
                let (family, variant) = record
                    .name
                    .split_once(": ")
                    .map(|(family, variant)| {
                        (family.trim().to_string(), Some(variant.trim().to_string()))
                    })
                    .unwrap_or_else(|| (record.name.clone(), None));
                positions.push(Opening {
                    eco: record.eco,
                    name: record.name,
                    family,
                    variant,
                    moves,
                    setup: pos.to_setup(EnPassantMode::Legal),
                    pgn: Some(record.pgn),
                });
            }
        }
        let mut rdr = csv::ReaderBuilder::new()
            .delimiter(b'\t')
            .from_reader(FISCHER_RANDOM_DATA);
        for result in rdr.deserialize() {
            let record: FischerRandomRecord = result.expect("Failed to deserialize opening");
            let fen: Fen = record.fen.parse().expect("Failed to parse fen");
            positions.push(Opening {
                eco: "FRC".to_string(),
                name: record.name,
                family: "Fischer Random".to_string(),
                variant: None,
                moves: Vec::new(),
                setup: fen.into_setup(),
                pgn: None,
            });
        }
        positions
    };
    static ref OPENING_CATALOG: Vec<OpeningCatalogEntry> = {
        let mut id_counts = HashMap::new();
        OPENINGS
            .iter()
            .filter(|opening| opening.pgn.is_some() && opening.eco != "FRC")
            .map(|opening| {
                let final_fen = Fen::try_from_setup(opening.setup.clone())
                    .expect("valid opening setup")
                    .to_string();
                let base_id = format!("{}:{}", opening.eco, opening.name);
                let count = id_counts.entry(base_id.clone()).or_insert(0);
                *count += 1;
                OpeningCatalogEntry {
                    id: if *count == 1 {
                        base_id
                    } else {
                        format!("{base_id}#{count}")
                    },
                    eco: opening.eco.clone(),
                    name: opening.name.clone(),
                    moves: opening.moves.clone(),
                    final_fen,
                    family: opening.family.clone(),
                    variant: opening.variant.clone(),
                }
            })
            .collect()
    };
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn test_get_opening() {
        let opening =
            get_opening_from_fen("rnbqkbnr/pppp1ppp/8/4p3/4P3/8/PPPPKPPP/RNBQ1BNR b kq - 1 2")
                .unwrap();
        assert_eq!(opening, "Bongcloud Attack");
    }

    #[test]
    fn opening_catalog_loads_standard_eco_entries_once() {
        assert_eq!(get_opening_catalog().len(), OPENING_CATALOG.len());
        assert!(!OPENING_CATALOG.is_empty());
    }

    #[test]
    fn opening_catalog_contains_known_eco_and_final_fen() {
        let sicilian = OPENING_CATALOG
            .iter()
            .find(|opening| opening.name == "Sicilian Defense")
            .unwrap();

        assert_eq!(sicilian.eco, "B20");
        assert_eq!(sicilian.moves, ["e2e4", "c7c5"]);
        assert_eq!(
            sicilian.final_fen,
            "rnbqkbnr/pp1ppppp/8/2p5/4P3/8/PPPP1PPP/RNBQKBNR w KQkq - 0 2"
        );
    }

    #[test]
    fn opening_catalog_splits_family_and_variant_from_names() {
        let family = OPENING_CATALOG
            .iter()
            .find(|opening| opening.name == "Sicilian Defense")
            .unwrap();
        let variant = OPENING_CATALOG
            .iter()
            .find(|opening| opening.name == "Sicilian Defense: Najdorf Variation")
            .unwrap();

        assert_eq!(family.family, "Sicilian Defense");
        assert_eq!(family.variant, None);
        assert_eq!(variant.family, "Sicilian Defense");
        assert_eq!(variant.variant.as_deref(), Some("Najdorf Variation"));
    }

    #[test]
    fn opening_catalog_excludes_fischer_random_positions() {
        assert!(OPENING_CATALOG.iter().all(|opening| opening.eco != "FRC"));
    }

    #[test]
    fn opening_catalog_ids_are_unique_for_repeated_eco_names() {
        let ids = OPENING_CATALOG
            .iter()
            .map(|opening| opening.id.as_str())
            .collect::<std::collections::HashSet<_>>();
        assert_eq!(ids.len(), OPENING_CATALOG.len());
    }
}
