# Mutation testing

## Running locally

Use the same native prerequisites as the regular Tauri build. The Rust command
prepares the Aix DuckDB extension, stages the Rust crate and its runtime assets
in a temporary directory, and runs [cargo-mutants](https://mutants.rs/) there.
The build uses the committed Cargo lockfile and skips the frontend bundle by
disabling the Tauri custom-protocol feature. The Rust crate and working files
stay in place while cargo-mutants edits the temporary copy.

```sh
pnpm install --frozen-lockfile
cargo install cargo-mutants --version 27.0.0 --locked

pnpm test:mutation:tabs
pnpm test:mutation:ui
pnpm test:mutation:rust --list
pnpm test:mutation:rust --file src/db/annotations.rs -- db::annotations::tests
pnpm test:mutation:rust --file src/lexer.rs -- lexer::tests
pnpm test:mutation:rust
```

The last command mutates the entire Rust crate. File filters select mutations.
Arguments after `--` select which Rust tests run against each mutant. For the
full crate, omit the test filter. Database tests that initialize the OAuth
callback listener require local socket access.

The Rust report is written to `mutants.out/` and can be redirected with
`--output`. Read `missed.txt` for survivors and `outcomes.json` for the result
and log of each mutation. The Rust runner retains Cargo build artifacts in
`src-tauri/target/mutants` by default. Set `CARGO_TARGET_DIR` to use a different
cache.

[Stryker](https://stryker-mutator.io/docs/stryker-js/vitest-runner/) writes the
tab report to `reports/mutation/mutation.html` and `mutation.json`. Its sandbox
omits the root `tsconfig.json` because Stryker 10.1.1 relies on a TypeScript
compiler API unavailable in TypeScript 7. Vite resolves the test imports, and
the regular `pnpm lint:ci` command checks the real TypeScript configuration.
Stryker workers need local socket access for logging.
On tab or session PRs, run the tab campaign and review the survivor diff
against the [file-opening baseline](./mutation-baselines/tabs.json). Classify
equivalent mutants and reject new non-equivalent survivors. Stryker runs locally
and tab scores are advisory.

The file-opening checkpoint killed 335 of 343 scored mutants (97.67%).
The eight survivors were equivalent, and five invalid Zod discriminator
mutations failed at import time. There were no uncovered mutants or timeouts.

## Tab utilities before the application-layer migration

Stryker 10.1.1 initially killed 224 of 258 scored mutants (86.82%), with 33
survivors and one uncovered mutant. Filename handling, tab restoration,
temporary paths, and PGN save assertions increased the result to 247 of 254
scored mutants (97.24%). The unreachable filename fallback was removed. Both
runs also produced five import-time errors outside of tests when mutations
invalidated the Zod discriminator or removed a variant's discriminator field.
Stryker reports those errors separately from the score. The final run had no
uncovered mutants or timeouts.

| ID  | Mutation                                                            | Why it survives                                                                                                                                       |
| --- | ------------------------------------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------- |
| 0   | Replace runs of invalid filename characters one character at a time | The next replacement collapses adjacent whitespace, yielding the same filename.                                                                       |
| 13  | Treat any base-name length as valid                                 | For an empty base name, either arm yields an empty string. The `Unknown` check still applies.                                                         |
| 14  | Accept base-name length zero                                        | The selected filename is empty either way, so date selection and fallback are identical.                                                              |
| 70  | Always take the file-origin branch in `getTabFile`                  | For a valid `none` or `database` origin the `file` property is absent, so both paths return `undefined`. The persisted schema strips extra fields.    |
| 135 | Skip the empty-tab-list special case                                | Appending to an empty array yields the same one-element array.                                                                                        |
| 233 | Use `isTempFile \|\| fileOrigin` for the save-as copy               | An existing permanent PGN takes the in-place write path. Inside the save-as branch, a file origin is present exactly when the original was temporary. |
| 237 | Use `isTempFile \|\| fileOrigin` for the promoted file's game count | The same save-as invariant makes the conjunction and disjunction equivalent.                                                                          |

## Rust PGN code

The scoped campaigns used cargo-mutants 27.0.0. The crate-wide inventory
listed 1,328 candidates. The results below cover the PGN annotation module
and lexer.

| Scope               | Generated | Caught | Survived | Unviable |  Score |
| ------------------- | --------: | -----: | -------: | -------: | -----: |
| `db/annotations.rs` |        27 |     26 |        1 |        0 | 96.30% |
| `lexer.rs`          |        34 |      1 |        0 |       33 |   100% |

For `db/annotations.rs:114:25`, changing the first `||` to `&&` leaves the
predicate equivalent. `(` and `)` cannot both match, and each already
satisfies `!token.ends_with('.')`. The mutant remains visible in the report.
cargo-mutants exits with status 2 for this run because it finds that survivor.

The lexer scored only one executable mutant. The other 33 replacements fail
to compile because they require constructors or `Default` implementations
unavailable on `ControlFlow`, `Result`, or `Token`. Neither Rust campaign had
a timeout.
