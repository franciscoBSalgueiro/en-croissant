use std::{
    fs::{File, OpenOptions},
    io::{self, BufRead, BufReader, Read, Seek, SeekFrom, Write},
    ops::Range,
    path::{Path, PathBuf},
    sync::Arc,
};

use crate::{error::Error, AppState};

const GAME_OFFSET_FREQ: usize = 100;

async fn edit_pgn(
    state: &AppState,
    file: &Path,
    edit: impl FnOnce() -> Result<(), Error>,
) -> Result<(), Error> {
    let key = writer_key(file);
    let writer = state.pgn_writers.entry(key.clone()).or_default().clone();
    let guard = writer.lock().await;
    let result = edit();
    state.pgn_offsets.remove(file.to_string_lossy().as_ref());
    drop(guard);
    drop(writer);
    state
        .pgn_writers
        .remove_if(&key, |_, lock| Arc::strong_count(lock) == 1);
    result
}

fn writer_key(file: &Path) -> PathBuf {
    file.canonicalize().unwrap_or_else(|_| {
        match (
            file.parent().and_then(|p| p.canonicalize().ok()),
            file.file_name(),
        ) {
            (Some(parent), Some(name)) => parent.join(name),
            _ => file.to_owned(),
        }
    })
}

struct PgnParser {
    reader: BufReader<File>,
    line: String,
    game: String,
    start: u64,
}

impl PgnParser {
    fn new(file: File) -> Self {
        let mut reader = BufReader::new(file);
        let start = ignore_bom(&mut reader).unwrap_or(0);
        Self {
            reader,
            line: String::new(),
            game: String::new(),
            start,
        }
    }

    fn position(&mut self) -> io::Result<u64> {
        self.reader.stream_position()
    }

    fn offset_by_index(&mut self, n: usize, state: &AppState, file: &String) -> io::Result<()> {
        let offset_index = n / GAME_OFFSET_FREQ;
        let n_left = n % GAME_OFFSET_FREQ;
        let wrapped_pgn_offsets = state.pgn_offsets.get(file);
        if wrapped_pgn_offsets.is_none() {
            self.reader.seek(SeekFrom::Start(self.start))?;
            self.skip_games(n)?;
            return Ok(());
        }
        let pgn_offsets = wrapped_pgn_offsets.unwrap();

        if offset_index == 0 || offset_index < pgn_offsets.len() {
            let offset = match offset_index {
                0 => self.start,
                _ => pgn_offsets[offset_index - 1],
            };

            self.reader.seek(SeekFrom::Start(offset))?;

            self.skip_games(n_left)?;
        } else {
            self.reader.seek(SeekFrom::Start(self.start))?;
            self.skip_games(n)?;
        }

        Ok(())
    }

    /// Skip n games, and return the number of bytes read
    fn skip_games(&mut self, n: usize) -> io::Result<usize> {
        let mut new_game = false;
        let mut skipped = 0;
        let mut count = 0;
        let mut in_comment = false;

        if n == 0 {
            return Ok(0);
        }

        let mut line = String::new();
        loop {
            let res = self.reader.read_line(&mut line);
            if res.is_err() {
                continue;
            }
            let bytes = res.unwrap();
            skipped += bytes;
            if bytes == 0 {
                break;
            }
            let is_header = !in_comment && line.starts_with('[');
            for c in line.chars() {
                match c {
                    '{' => in_comment = true,
                    '}' => in_comment = false,
                    _ => {}
                }
            }
            if is_header {
                if new_game {
                    count += 1;
                    if count == n {
                        self.reader.seek(SeekFrom::Current(-(bytes as i64)))?;
                        break;
                    }
                    new_game = false;
                }
            } else {
                new_game = true;
            }
            line.clear();
        }
        Ok(skipped)
    }

    fn read_game(&mut self) -> io::Result<String> {
        let mut new_game = false;
        let mut in_comment = false;
        self.game.clear();
        loop {
            let res = self.reader.read_line(&mut self.line);
            if res.is_err() {
                continue;
            }
            let bytes = res.unwrap();
            if bytes == 0 {
                break;
            }
            let is_header = !in_comment && self.line.starts_with('[');
            for c in self.line.chars() {
                match c {
                    '{' => in_comment = true,
                    '}' => in_comment = false,
                    _ => {}
                }
            }
            if is_header {
                if new_game {
                    break;
                }
            } else {
                new_game = true;
            }
            self.game.push_str(&self.line);
            self.line.clear();
        }
        Ok(self.game.clone())
    }
}

fn ignore_bom(reader: &mut BufReader<File>) -> io::Result<u64> {
    let mut bom = [0; 3];
    reader.read_exact(&mut bom)?;
    if bom != [0xEF, 0xBB, 0xBF] {
        reader.seek(SeekFrom::Start(0))?;
        return Ok(0);
    }
    Ok(3)
}

#[tauri::command]
#[specta::specta]
pub async fn count_pgn_games(
    file: PathBuf,
    state: tauri::State<'_, AppState>,
) -> Result<i32, Error> {
    let files_string = file.to_string_lossy().to_string();

    let file = File::open(&file)?;

    let mut parser = PgnParser::new(file.try_clone()?);

    let mut offsets = Vec::new();

    let mut count = 0;

    while let Ok(skipped) = parser.skip_games(1) {
        if skipped == 0 {
            break;
        }
        count += 1;
        if count % GAME_OFFSET_FREQ as i32 == 0 {
            let cur_pos = parser.position()?;
            offsets.push(cur_pos);
        }
    }

    state.pgn_offsets.insert(files_string, offsets);
    Ok(count)
}

#[tauri::command]
#[specta::specta]
pub async fn read_games(
    file: PathBuf,
    start: i32,
    end: i32,
    state: tauri::State<'_, AppState>,
) -> Result<Vec<String>, Error> {
    let file_r = File::open(&file)?;

    let mut parser = PgnParser::new(file_r.try_clone()?);

    parser.offset_by_index(start as usize, &state, &file.to_string_lossy().to_string())?;

    let mut games: Vec<String> = Vec::with_capacity((end - start) as usize);

    for _ in start..=end {
        let game = parser.read_game()?;
        if game.is_empty() {
            break;
        }
        games.push(game);
    }
    Ok(games)
}

#[tauri::command]
#[specta::specta]
pub async fn delete_game(
    file: PathBuf,
    n: i32,
    state: tauri::State<'_, AppState>,
) -> Result<(), Error> {
    edit_pgn(&state, &file, || delete_game_at(&file, n, &state)).await
}

fn delete_game_at(file: &Path, n: i32, state: &AppState) -> Result<(), Error> {
    let file_r = File::open(file)?;

    let mut parser = PgnParser::new(file_r.try_clone()?);

    parser.offset_by_index(n as usize, state, &file.to_string_lossy().to_string())?;

    let starting_bytes = parser.position()?;

    parser.skip_games(1)?;

    let mut file_w = OpenOptions::new().write(true).open(file)?;

    file_w.seek(SeekFrom::Start(starting_bytes))?;

    write_to_end(&mut parser.reader, &mut file_w)?;
    Ok(())
}

#[tauri::command]
#[specta::specta]
pub async fn move_game(
    file: PathBuf,
    from: i32,
    to: i32,
    state: tauri::State<'_, AppState>,
) -> Result<(), Error> {
    let from = usize::try_from(from).map_err(|_| Error::GameNotFound(from.to_string()))?;
    let to = usize::try_from(to).map_err(|_| Error::GameNotFound(to.to_string()))?;

    edit_pgn(&state, &file, || move_game_in_file(&file, from, to)).await
}

/// Move the game at index `from` to index `to`, shifting the games in between
/// by one position.
///
/// The games keep their total size, so only the bytes from the start of the
/// first game involved to the end of the last one are rewritten, in place.
/// Only the moved game is kept in memory: the games in between are shifted in
/// chunks.
fn move_game_in_file(path: &Path, from: usize, to: usize) -> Result<(), Error> {
    if from == to {
        return Ok(());
    }
    let (first, last) = (from.min(to), from.max(to));

    // Find the byte ranges of the first and last game involved. Scanning from
    // the start (instead of using `pgn_offsets`) can't be misled by a stale cache.
    let mut parser = PgnParser::new(File::open(path)?);
    parser.skip_games(first)?;
    let first_start = parser.position()?;
    parser.skip_games(1)?;
    let first_end = parser.position()?;
    parser.skip_games(last - first - 1)?;
    let last_start = parser.position()?;
    if parser.skip_games(1)? == 0 {
        return Err(Error::GameNotFound(last.to_string()));
    }
    let last_end = parser.position()?;
    drop(parser);

    let mut file = OpenOptions::new().read(true).write(true).open(path)?;

    // The last game of the file may not end with a blank line. If it is moved
    // away from the end, it needs one to stay separate from the next game.
    let ends_file = last_end == file.metadata()?.len();
    let last_game = read_range(&mut file, last_start..last_end)?;
    let separator = if ends_file {
        missing_separator(&last_game)
    } else {
        b""
    };

    if from < to {
        // Moving down: the games after `from` shift back, `from` goes after them.
        let moved = read_range(&mut file, first_start..first_end)?;
        copy_within_file(&mut file, first_end..last_end, first_start)?;
        file.seek(SeekFrom::Start(first_start + (last_end - first_end)))?;
        file.write_all(separator)?;
        file.write_all(&moved)?;
    } else {
        // Moving up: the games before `from` shift forward, `from` goes before them.
        let shift = (last_game.len() + separator.len()) as u64;
        copy_within_file(&mut file, first_start..last_start, first_start + shift)?;
        file.seek(SeekFrom::Start(first_start))?;
        file.write_all(&last_game)?;
        file.write_all(separator)?;
    }
    Ok(())
}

fn read_range(file: &mut File, range: Range<u64>) -> io::Result<Vec<u8>> {
    let mut buf = vec![0; (range.end - range.start) as usize];
    file.seek(SeekFrom::Start(range.start))?;
    file.read_exact(&mut buf)?;
    Ok(buf)
}

/// Copy the bytes in `src` to the position `dst` of the same file. Like
/// `slice::copy_within`, it works even when the two ranges overlap.
fn copy_within_file(file: &mut File, src: Range<u64>, dst: u64) -> io::Result<()> {
    const CHUNK_SIZE: u64 = 64 * 1024;
    let len = src.end - src.start;
    let mut buf = vec![0; CHUNK_SIZE.min(len) as usize];
    let mut copied = 0;
    while copied < len {
        let n = CHUNK_SIZE.min(len - copied);
        // When moving forward, copy from the end, so that no byte is
        // overwritten before it has been read.
        let offset = if dst <= src.start {
            copied
        } else {
            len - copied - n
        };
        let chunk = &mut buf[..n as usize];
        file.seek(SeekFrom::Start(src.start + offset))?;
        file.read_exact(chunk)?;
        file.seek(SeekFrom::Start(dst + offset))?;
        file.write_all(chunk)?;
        copied += n;
    }
    Ok(())
}

/// The line breaks to append to a game so that it ends with a blank line,
/// using the game's own line ending.
fn missing_separator(game: &[u8]) -> &'static [u8] {
    let crlf = game.windows(2).any(|w| w == b"\r\n");
    if game.ends_with(b"\n\n") || game.ends_with(b"\r\n\r\n") {
        b""
    } else if crlf && game.ends_with(b"\r\n") {
        b"\r\n"
    } else if crlf {
        b"\r\n\r\n"
    } else if game.ends_with(b"\n") {
        b"\n"
    } else {
        b"\n\n"
    }
}

fn write_to_end<R: Read>(reader: &mut R, writer: &mut File) -> io::Result<()> {
    io::copy(reader, writer)?;
    let end = writer.stream_position()?;
    writer.set_len(end)?;
    Ok(())
}

#[tauri::command]
#[specta::specta]
pub async fn write_game(
    file_path: String,
    n: i32,
    pgn: String,
    state: tauri::State<'_, AppState>,
) -> Result<(), Error> {
    let file = PathBuf::from(file_path);
    edit_pgn(&state, &file, || write_game_at(&file, n, &pgn, &state)).await
}

fn write_game_at(file: &Path, n: i32, pgn: &str, state: &AppState) -> Result<(), Error> {
    if !file.exists() {
        File::create(file)?;
    }

    let mut file_r = File::open(file)?;
    let mut file_w = OpenOptions::new().write(true).open(file)?;

    let mut tmpf = tempfile::tempfile()?;
    io::copy(&mut file_r.try_clone()?, &mut tmpf)?;

    file_r.seek(SeekFrom::Start(0))?;
    let mut parser = PgnParser::new(file_r.try_clone()?);

    parser.offset_by_index(n as usize, state, &file.to_string_lossy().to_string())?;

    tmpf.seek(SeekFrom::Start(parser.position()?))?;
    tmpf.write_all(pgn.as_bytes())?;

    parser.skip_games(1)?;

    write_to_end(&mut parser.reader, &mut tmpf)?;

    tmpf.seek(SeekFrom::Start(0))?;

    write_to_end(&mut tmpf, &mut file_w)?;

    Ok(())
}

#[cfg(test)]
mod tests {
    use super::*;

    fn game(n: usize) -> String {
        format!("[Event \"Game {n}\"]\n[Result \"*\"]\n\n1. e4 e5 *\n\n")
    }

    fn pgn_file(content: &str) -> tempfile::NamedTempFile {
        let mut file = tempfile::NamedTempFile::new().unwrap();
        file.write_all(content.as_bytes()).unwrap();
        file
    }

    fn read(file: &tempfile::NamedTempFile) -> String {
        std::fs::read_to_string(file.path()).unwrap()
    }

    /// Move a game in a file of `count` games and check the result against
    /// the same move done on a list.
    fn check_move(count: usize, from: usize, to: usize) {
        let mut games: Vec<String> = (0..count).map(game).collect();
        let file = pgn_file(&games.concat());

        move_game_in_file(file.path(), from, to).unwrap();

        let moved = games.remove(from);
        games.insert(to, moved);
        assert_eq!(read(&file), games.concat(), "move {from} -> {to}");
    }

    #[test]
    fn moves_games_down_and_up() {
        check_move(5, 0, 4);
        check_move(5, 4, 0);
        check_move(5, 1, 3);
        check_move(5, 3, 1);
    }

    #[test]
    fn moves_adjacent_games() {
        check_move(3, 0, 1);
        check_move(3, 1, 0);
        check_move(3, 1, 2);
        check_move(3, 2, 1);
    }

    #[test]
    fn moving_a_game_to_its_own_position_changes_nothing() {
        check_move(3, 1, 1);
    }

    #[test]
    fn moves_games_across_many_copy_chunks() {
        // About 75 KB per 2000 games, more than one 64 KB chunk.
        check_move(2000, 0, 1999);
        check_move(2000, 1999, 0);
        check_move(2000, 10, 1500);
        check_move(2000, 1500, 10);
    }

    #[test]
    fn adds_a_blank_line_after_the_last_game_when_moved_up() {
        let file = pgn_file(&format!(
            "{}{}[Event \"Last\"]\n\n1. d4 *",
            game(0),
            game(1)
        ));

        move_game_in_file(file.path(), 2, 0).unwrap();

        let expected = format!("[Event \"Last\"]\n\n1. d4 *\n\n{}{}", game(0), game(1));
        assert_eq!(read(&file), expected);
    }

    #[test]
    fn adds_a_blank_line_after_the_last_game_when_moved_down() {
        let file = pgn_file(&format!(
            "{}{}[Event \"Last\"]\n\n1. d4 *\n",
            game(0),
            game(1)
        ));

        move_game_in_file(file.path(), 0, 2).unwrap();

        let expected = format!("{}[Event \"Last\"]\n\n1. d4 *\n\n{}", game(1), game(0));
        assert_eq!(read(&file), expected);
    }

    #[test]
    fn keeps_windows_line_endings() {
        let first = "[Event \"First\"]\r\n\r\n1. e4 *\r\n\r\n";
        let last = "[Event \"Last\"]\r\n\r\n1. d4 *";
        let file = pgn_file(&format!("{first}{last}"));

        move_game_in_file(file.path(), 1, 0).unwrap();

        assert_eq!(read(&file), format!("{last}\r\n\r\n{first}"));
    }

    #[test]
    fn keeps_the_bom_at_the_start_of_the_file() {
        let file = pgn_file(&format!("\u{feff}{}{}", game(0), game(1)));

        move_game_in_file(file.path(), 1, 0).unwrap();

        assert_eq!(read(&file), format!("\u{feff}{}{}", game(1), game(0)));
    }

    #[test]
    fn ignores_brackets_inside_comments() {
        let commented = "[Event \"Commented\"]\n\n1. e4 {a comment\n[not a header]\n} *\n\n";
        let file = pgn_file(&format!("{}{commented}{}", game(0), game(2)));

        move_game_in_file(file.path(), 1, 2).unwrap();

        assert_eq!(read(&file), format!("{}{}{commented}", game(0), game(2)));
    }

    #[test]
    fn fails_without_changes_when_an_index_is_out_of_range() {
        let content = format!("{}{}{}", game(0), game(1), game(2));
        let file = pgn_file(&content);

        assert!(move_game_in_file(file.path(), 0, 3).is_err());
        assert!(move_game_in_file(file.path(), 5, 1).is_err());
        assert_eq!(read(&file), content);
    }
}
