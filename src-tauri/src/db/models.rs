use std::str::FromStr;

use serde::{Deserialize, Serialize};
use specta::Type;

#[derive(Debug, Clone, Serialize, Deserialize, Type)]
pub struct Puzzle {
    pub id: i32,
    pub fen: String,
    pub moves: String,
    pub rating: i32,
    pub rating_deviation: i32,
    pub popularity: i32,
    pub nb_plays: i32,
}

#[derive(Default, Debug, Serialize, Deserialize, Clone, Type)]
pub struct Player {
    pub name: Option<String>,
    pub elo: Option<i32>,
}

#[derive(Default, Debug, Serialize, Deserialize, Clone, Type)]
pub struct Event {
    pub name: Option<String>,
    pub games_count: i32,
}

#[derive(Debug, Serialize, Deserialize, Clone, Default, Type, Eq, PartialEq, Hash)]
pub enum Outcome {
    #[serde(rename = "1-0")]
    WhiteWin,
    #[serde(rename = "0-1")]
    BlackWin,
    #[serde(rename = "1/2-1/2")]
    Draw,
    #[serde(rename = "*")]
    #[default]
    Unknown,
}

impl FromStr for Outcome {
    type Err = String;

    fn from_str(s: &str) -> Result<Self, Self::Err> {
        match s {
            "1-0" => Ok(Outcome::WhiteWin),
            "0-1" => Ok(Outcome::BlackWin),
            "1/2-1/2" => Ok(Outcome::Draw),
            "*" => Ok(Outcome::Unknown),
            _ => Err(format!("Invalid outcome: {}", s)),
        }
    }
}

#[derive(Debug, Serialize, Deserialize, Clone, Type)]
pub struct NormalizedGame {
    pub id: i32,
    pub fen: String,
    pub event: String,
    pub site: String,
    #[specta(optional)]
    pub date: Option<String>,
    #[specta(optional)]
    pub time: Option<String>,
    #[specta(optional)]
    pub round: Option<String>,
    pub white: String,
    #[specta(optional)]
    pub white_elo: Option<i32>,
    pub black: String,
    #[specta(optional)]
    pub black_elo: Option<i32>,
    pub result: Outcome,
    #[specta(optional)]
    pub ply_count: Option<i32>,
    pub moves: String,
    #[specta(optional)]
    pub time_control: Option<String>,
    #[specta(optional)]
    pub other: Option<std::collections::HashMap<String, String>>,
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn outcome_serializes_with_chess_notation_rename() {
        assert_eq!(serde_json::to_string(&Outcome::WhiteWin).unwrap(), "\"1-0\"");
        assert_eq!(serde_json::to_string(&Outcome::BlackWin).unwrap(), "\"0-1\"");
        assert_eq!(serde_json::to_string(&Outcome::Draw).unwrap(), "\"1/2-1/2\"");
        assert_eq!(serde_json::to_string(&Outcome::Unknown).unwrap(), "\"*\"");
    }

    #[test]
    fn outcome_deserializes_from_chess_notation() {
        assert_eq!(serde_json::from_str::<Outcome>("\"1-0\"").unwrap(), Outcome::WhiteWin);
        assert_eq!(serde_json::from_str::<Outcome>("\"0-1\"").unwrap(), Outcome::BlackWin);
        assert_eq!(serde_json::from_str::<Outcome>("\"1/2-1/2\"").unwrap(), Outcome::Draw);
        assert_eq!(serde_json::from_str::<Outcome>("\"*\"").unwrap(), Outcome::Unknown);
    }

    #[test]
    fn outcome_from_str_parses_all_known_values() {
        assert_eq!("1-0".parse::<Outcome>().unwrap(), Outcome::WhiteWin);
        assert_eq!("0-1".parse::<Outcome>().unwrap(), Outcome::BlackWin);
        assert_eq!("1/2-1/2".parse::<Outcome>().unwrap(), Outcome::Draw);
        assert_eq!("*".parse::<Outcome>().unwrap(), Outcome::Unknown);
    }

    #[test]
    fn outcome_from_str_rejects_unknown_values() {
        let err = "weird".parse::<Outcome>().unwrap_err();
        assert!(err.contains("weird"));
    }

    #[test]
    fn outcome_default_is_unknown() {
        assert_eq!(Outcome::default(), Outcome::Unknown);
    }

    #[test]
    fn puzzle_round_trips_through_json() {
        let puzzle = Puzzle {
            id: 7,
            fen: "rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR w KQkq - 0 1".to_string(),
            moves: "e2e4 e7e5".to_string(),
            rating: 1600,
            rating_deviation: 100,
            popularity: 50,
            nb_plays: 12,
        };
        let json = serde_json::to_string(&puzzle).unwrap();
        let back: Puzzle = serde_json::from_str(&json).unwrap();
        assert_eq!(back.id, 7);
        assert_eq!(back.fen, puzzle.fen);
        assert_eq!(back.rating, 1600);
        assert_eq!(back.nb_plays, 12);
    }

    #[test]
    fn player_round_trips_with_optional_fields_absent() {
        let player = Player { name: None, elo: None };
        let json = serde_json::to_string(&player).unwrap();
        let back: Player = serde_json::from_str(&json).unwrap();
        assert_eq!(back.name, None);
        assert_eq!(back.elo, None);
    }

    #[test]
    fn event_round_trips_through_json() {
        let event = Event { name: Some("Tata Steel 2024".to_string()), games_count: 42 };
        let json = serde_json::to_string(&event).unwrap();
        let back: Event = serde_json::from_str(&json).unwrap();
        assert_eq!(back.name, Some("Tata Steel 2024".to_string()));
        assert_eq!(back.games_count, 42);
    }

    #[test]
    fn normalized_game_round_trips_with_optional_fields_absent() {
        let game = NormalizedGame {
            id: 1,
            fen: "8/8/8/8/8/8/8/K6k w - - 0 1".to_string(),
            event: "".to_string(),
            site: "".to_string(),
            date: None,
            time: None,
            round: None,
            white: "alice".to_string(),
            white_elo: None,
            black: "bob".to_string(),
            black_elo: None,
            result: Outcome::Draw,
            ply_count: None,
            moves: "e2e4".to_string(),
            time_control: None,
            other: None,
        };
        let json = serde_json::to_string(&game).unwrap();
        let back: NormalizedGame = serde_json::from_str(&json).unwrap();
        assert_eq!(back.id, 1);
        assert_eq!(back.result, Outcome::Draw);
        assert_eq!(back.date, None);
        assert_eq!(back.other, None);
    }

    #[test]
    fn normalized_game_round_trips_with_all_optional_fields_present() {
        let mut other = std::collections::HashMap::new();
        other.insert("opening".to_string(), "Ruy Lopez".to_string());
        let game = NormalizedGame {
            id: 2,
            fen: "8/8/8/8/8/8/8/K6k w - - 0 1".to_string(),
            event: "Candidates".to_string(),
            site: "X1".to_string(),
            date: Some("2024.01.01".to_string()),
            time: Some("12:00".to_string()),
            round: Some("1".to_string()),
            white: "alice".to_string(),
            white_elo: Some(2600),
            black: "bob".to_string(),
            black_elo: Some(2500),
            result: Outcome::WhiteWin,
            ply_count: Some(40),
            moves: "e2e4".to_string(),
            time_control: Some("90+30".to_string()),
            other: Some(other),
        };
        let json = serde_json::to_string(&game).unwrap();
        let back: NormalizedGame = serde_json::from_str(&json).unwrap();
        assert_eq!(back.white_elo, Some(2600));
        assert_eq!(back.ply_count, Some(40));
        assert_eq!(back.other.unwrap().get("opening"), Some(&"Ruy Lopez".to_string()));
    }
}
