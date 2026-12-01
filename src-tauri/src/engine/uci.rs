use shakmaty::{fen::Fen, uci::UciMove, CastlingMode, Chess, Position};

use crate::error::Error;

pub fn parse_fen_to_position(fen: &str) -> Result<Chess, Error> {
    let fen: Fen = fen.parse()?;
    let setup = fen.as_setup().clone();
    let castling_mode = CastlingMode::detect(&setup);
    match setup.position(castling_mode) {
        Ok(p) => Ok(p),
        Err(e) => Ok(e.ignore_too_much_material()?),
    }
}

pub fn apply_uci_moves(pos: &mut Chess, moves: &[String]) -> Result<(), Error> {
    for m in moves {
        let uci = UciMove::from_ascii(m.as_bytes())?;
        let mv = uci.to_move(pos)?;
        pos.play_unchecked(mv);
    }
    Ok(())
}

pub fn parse_fen_and_apply_moves(fen: &str, moves: &[String]) -> Result<Chess, Error> {
    let mut pos = parse_fen_to_position(fen)?;
    apply_uci_moves(&mut pos, moves)?;
    Ok(pos)
}

pub fn normalize_uci_moves_for_fen(fen: &str, moves: &[String]) -> Result<Vec<String>, Error> {
    let fen: Fen = fen.parse()?;
    let setup = fen.as_setup().clone();
    let castling_mode = CastlingMode::detect(&setup);
    let mut pos = match setup.position(castling_mode) {
        Ok(p) => p,
        Err(e) => e.ignore_too_much_material()?,
    };

    let mut normalized_moves = Vec::with_capacity(moves.len());

    for m in moves {
        let uci = UciMove::from_ascii(m.as_bytes())?;
        let mv = uci.to_move(&pos)?;
        normalized_moves.push(UciMove::from_move(mv, castling_mode).to_string());
        pos.play_unchecked(mv);
    }

    Ok(normalized_moves)
}

#[cfg(test)]
mod tests {
    use super::*;
    use shakmaty::fen::Fen;
    use shakmaty::{EnPassantMode, Position};

    const START_FEN: &str = "rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR w KQkq - 0 1";

    fn fen_of(pos: &Chess) -> String {
        Fen::from_position(pos, EnPassantMode::Legal).to_string()
    }

    #[test]
    fn parse_fen_to_position_accepts_standard_startpos() {
        let pos = parse_fen_to_position(START_FEN).unwrap();
        assert_eq!(pos.turn(), shakmaty::Color::White);
        assert_eq!(pos.fullmoves().get(), 1);
    }

    #[test]
    fn parse_fen_to_position_rejects_garbage_fen() {
        let err = parse_fen_to_position("not-a-fen").unwrap_err();
        assert!(matches!(err, Error::Fen(_)));
    }

    #[test]
    fn parse_fen_to_position_recovers_from_too_much_material() {
        // Nine white pawns trigger TOO_MUCH_MATERIAL, which the caller
        // recovers from via ignore_too_much_material().
        let pos = parse_fen_to_position("8/8/P7/8/8/8/PPPPPPPP/K6k w - - 0 1").unwrap();
        assert_eq!(pos.turn(), shakmaty::Color::White);
    }

    #[test]
    fn apply_uci_moves_plays_moves_in_order() {
        let mut pos = parse_fen_to_position(START_FEN).unwrap();
        apply_uci_moves(&mut pos, &["e2e4".to_string(), "e7e5".to_string()]).unwrap();
        assert_eq!(fen_of(&pos), "rnbqkbnr/pppp1ppp/8/4p3/4P3/8/PPPP1PPP/RNBQKBNR w KQkq - 0 2");
    }

    #[test]
    fn apply_uci_moves_rejects_illegal_move() {
        let mut pos = parse_fen_to_position(START_FEN).unwrap();
        let err = apply_uci_moves(&mut pos, &["e2e5".to_string()]).unwrap_err();
        assert!(matches!(err, Error::ParseUciMove(_) | Error::IllegalUciMove(_)));
    }

    #[test]
    fn parse_fen_and_apply_moves_combines_parse_and_play() {
        let pos = parse_fen_and_apply_moves(START_FEN, &["g1f3".to_string()]).unwrap();
        assert_eq!(fen_of(&pos), "rnbqkbnr/pppppppp/8/8/8/5N2/PPPPPPPP/RNBQKB1R b KQkq - 1 1");
    }

    #[test]
    fn normalize_uci_moves_for_fen_rewrites_legal_moves() {
        let moves = normalize_uci_moves_for_fen(START_FEN, &["e2e4".to_string(), "e7e5".to_string()]).unwrap();
        assert_eq!(moves, vec!["e2e4".to_string(), "e7e5".to_string()]);
    }

    #[test]
    fn normalize_uci_moves_for_fen_disambiguates_promotions() {
        // After promotion the pawn becomes a queen; the move list must reflect
        // the post-promotion position, so a legal second move must still parse.
        let moves = normalize_uci_moves_for_fen(
            "8/P7/8/8/8/8/8/K6k w - - 0 1",
            &["a7a8q".to_string(), "h1h2".to_string()],
        ).unwrap();
        assert_eq!(moves, vec!["a7a8q".to_string(), "h1h2".to_string()]);
    }

    #[test]
    fn normalize_uci_moves_for_fen_rejects_garbage_fen() {
        assert!(normalize_uci_moves_for_fen("bogus", &[]).is_err());
    }
}
