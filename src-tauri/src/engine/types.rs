use serde::{Deserialize, Serialize};
use specta::Type;

#[derive(Deserialize, Serialize, Debug, Clone, Type, PartialEq, Eq)]
pub struct EngineOption {
    pub name: String,
    pub value: String,
}

#[derive(Deserialize, Serialize, Debug, Clone, Type, PartialEq, Eq)]
#[serde(tag = "t", content = "c")]
pub enum GoMode {
    PlayersTime(PlayersTime),
    Depth(u32),
    Time(u32),
    Nodes(u32),
    Infinite,
}

impl GoMode {
    pub fn to_uci_string(&self) -> String {
        match self {
            GoMode::Depth(d) => format!("go depth {}", d),
            GoMode::Time(t) => format!("go movetime {}", t),
            GoMode::Nodes(n) => format!("go nodes {}", n),
            GoMode::PlayersTime(pt) => {
                format!(
                    "go wtime {} btime {} winc {} binc {}",
                    pt.white, pt.black, pt.winc, pt.binc
                )
            }
            GoMode::Infinite => "go infinite".to_string(),
        }
    }
}

#[derive(Deserialize, Serialize, Debug, Clone, Type, PartialEq, Eq)]
pub struct PlayersTime {
    pub white: u32,
    pub black: u32,
    pub winc: u32,
    pub binc: u32,
}

impl PlayersTime {
    pub fn new(white: u32, black: u32, winc: u32, binc: u32) -> Self {
        Self {
            white,
            black,
            winc,
            binc,
        }
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn depth_serializes_to_t_c_shape() {
        let mode = GoMode::Depth(20);
        let json = serde_json::to_value(&mode).unwrap();
        assert_eq!(json, serde_json::json!({ "t": "Depth", "c": 20 }));
    }

    #[test]
    fn time_serializes_to_t_c_shape() {
        let mode = GoMode::Time(5000);
        let json = serde_json::to_value(&mode).unwrap();
        assert_eq!(json, serde_json::json!({ "t": "Time", "c": 5000 }));
    }

    #[test]
    fn nodes_serializes_to_t_c_shape() {
        let mode = GoMode::Nodes(100000);
        let json = serde_json::to_value(&mode).unwrap();
        assert_eq!(json, serde_json::json!({ "t": "Nodes", "c": 100000 }));
    }

    #[test]
    fn infinite_serializes_without_content() {
        let mode = GoMode::Infinite;
        let json = serde_json::to_value(&mode).unwrap();
        assert_eq!(json, serde_json::json!({ "t": "Infinite" }));
    }

    #[test]
    fn players_time_serializes_with_content_object() {
        let mode = GoMode::PlayersTime(PlayersTime::new(60000, 60000, 2000, 2000));
        let json = serde_json::to_value(&mode).unwrap();
        assert_eq!(
            json,
            serde_json::json!({ "t": "PlayersTime", "c": { "white": 60000, "black": 60000, "winc": 2000, "binc": 2000 } })
        );
    }

    #[test]
    fn deserializes_depth_time_nodes_infinite_and_players_time() {
        assert_eq!(
            serde_json::from_value::<GoMode>(serde_json::json!({ "t": "Depth", "c": 20 })).unwrap(),
            GoMode::Depth(20)
        );
        assert_eq!(
            serde_json::from_value::<GoMode>(serde_json::json!({ "t": "Time", "c": 5000 })).unwrap(),
            GoMode::Time(5000)
        );
        assert_eq!(
            serde_json::from_value::<GoMode>(serde_json::json!({ "t": "Nodes", "c": 100000 })).unwrap(),
            GoMode::Nodes(100000)
        );
        assert_eq!(
            serde_json::from_value::<GoMode>(serde_json::json!({ "t": "Infinite" })).unwrap(),
            GoMode::Infinite
        );
        assert_eq!(
            serde_json::from_value::<GoMode>(serde_json::json!({ "t": "PlayersTime", "c": { "white": 60, "black": 60, "winc": 2, "binc": 2 } })).unwrap(),
            GoMode::PlayersTime(PlayersTime::new(60, 60, 2, 2))
        );
    }

    #[test]
    fn round_trip_preserves_all_variants() {
        for mode in [
            GoMode::Depth(20),
            GoMode::Time(5000),
            GoMode::Nodes(100000),
            GoMode::Infinite,
            GoMode::PlayersTime(PlayersTime::new(1, 2, 3, 4)),
        ] {
            let json = serde_json::to_string(&mode).unwrap();
            let back: GoMode = serde_json::from_str(&json).unwrap();
            assert_eq!(back, mode);
        }
    }

    #[test]
    fn to_uci_string_depth() {
        assert_eq!(GoMode::Depth(20).to_uci_string(), "go depth 20");
        assert_eq!(GoMode::Depth(1).to_uci_string(), "go depth 1");
    }

    #[test]
    fn to_uci_string_time() {
        assert_eq!(GoMode::Time(5000).to_uci_string(), "go movetime 5000");
    }

    #[test]
    fn to_uci_string_nodes() {
        assert_eq!(GoMode::Nodes(100000).to_uci_string(), "go nodes 100000");
    }

    #[test]
    fn to_uci_string_players_time() {
        assert_eq!(
            GoMode::PlayersTime(PlayersTime::new(60000, 60000, 2000, 2000)).to_uci_string(),
            "go wtime 60000 btime 60000 winc 2000 binc 2000"
        );
    }

    #[test]
    fn to_uci_string_infinite() {
        assert_eq!(GoMode::Infinite.to_uci_string(), "go infinite");
    }

    #[test]
    fn players_time_new_assigns_all_fields() {
        let pt = PlayersTime::new(1, 2, 3, 4);
        assert_eq!(pt.white, 1);
        assert_eq!(pt.black, 2);
        assert_eq!(pt.winc, 3);
        assert_eq!(pt.binc, 4);
    }

    #[test]
    fn engine_option_round_trips_and_compares_by_value() {
        let option = EngineOption {
            name: "Threads".to_string(),
            value: "8".to_string(),
        };
        let json = serde_json::to_string(&option).unwrap();
        let back: EngineOption = serde_json::from_str(&json).unwrap();
        assert_eq!(back, option);
        assert_eq!(back, EngineOption { name: "Threads".to_string(), value: "8".to_string() });
        assert_ne!(back, EngineOption { name: "Threads".to_string(), value: "4".to_string() });
    }
}
