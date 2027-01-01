# Personal development branch

Keep master available for syncing with upstream. Use feature/full-practice for the source port.
Follow CONTRIBUTING.md for the build environment.

## Local customization

A fresh checkout works with the bundled themes. To enable Neo Classic locally, place a stylesheet
named neo.css and your own sound files in src/local-neo/ before starting Vite. The stylesheet
includes piece selectors and board styling. The audio filenames are self.wav, opponent.wav,
check.wav, capture.wav, castle.wav, promotion.wav, start.wav, win.wav, loss.wav and draw.wav.
Select Neo Classic in Settings. These files are ignored by Git but included in local builds.
Build from a clean checkout for redistribution.

## Practice data

The app reads EnCroissantPractice version 1 on startup and imports missing deck keys from
localStorage. Existing IndexedDB records take precedence. Keep a backup before testing against
a real profile. Oversized games in memory last only until the session ends. Repertoire files,
review records and installation specific checks remain outside the repository.

## Focused checks

Use Node 24 or newer to run the isolated storage and cue tests.

```sh
node --test tests/*.mjs
```

The storage test uses an in-memory stand-in. Before replacing an installed build, test migration,
review persistence after relaunch, tab switching, promotions and game results in a separate profile.
The animation uses Chessground's standard easing with a duration of 150 ms.

## Review and play

Enable a local Stockfish engine in Analysis to see live evaluations. Generate a report to
populate the accuracy cards and Key moves. Select a row to jump to its position. The percentage
on each row uses the same before and after scores as the report. A missing evaluation leaves it blank.
Best requires a match with the engine's first choice. Great and Brilliant use En Croissant's
generated ! and !! grades. Manual annotations are independent. Request multiple engine lines
so the report can compare the top two choices when grading exceptional moves.

Right click a square to toggle its highlight or drag with the right button to draw an arrow.
Settings controls piece speed, captured material, victory confetti and clock alerts.
The live clock warns at ten seconds and ticks for the final three seconds on human clocks.
