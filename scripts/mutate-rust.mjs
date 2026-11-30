import { spawnSync } from "node:child_process";
import { cpSync, mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { basename, dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";

const root = fileURLToPath(new URL("../", import.meta.url));
const crate = join(root, "src-tauri");
const target = resolve(root, process.env.CARGO_TARGET_DIR ?? "src-tauri/target/mutants");
const scratch = mkdtempSync(join(tmpdir(), "en-croissant-mutants-"));
const stagedCrate = join(scratch, "src-tauri");
const cargoArgs = process.argv.slice(2);

function run(command, args, options) {
  const result = spawnSync(command, args, { stdio: "inherit", ...options });
  if (result.error) throw result.error;
  return result.status ?? 1;
}

try {
  const needsBuild = !cargoArgs.some((arg) =>
    ["--list", "--list-files", "--help", "-h", "--version", "-V"].includes(arg),
  );
  if (needsBuild) {
    process.exitCode = run(process.execPath, [join(root, "scripts/prepare-aix-extension.mjs")]);
    if (process.exitCode === 0) {
      cpSync(join(root, "aixchess.duckdb_extension"), join(scratch, "aixchess.duckdb_extension"));
      cpSync(join(root, "sound"), join(scratch, "sound"), { recursive: true });
    }
  }

  if (!process.exitCode) {
    cpSync(crate, stagedCrate, {
      recursive: true,
      filter: (path) =>
        dirname(path) !== crate ||
        !["target", "gen", "mutants.out", "mutants.out.old"].includes(basename(path)),
    });
    process.exitCode = run(
      "cargo",
      [
        "mutants",
        "--dir",
        stagedCrate,
        "--in-place",
        "--no-default-features",
        "-C=--locked",
        ...cargoArgs,
      ],
      {
        cwd: stagedCrate,
        env: {
          ...process.env,
          CARGO_TARGET_DIR: target,
          CARGO_MUTANTS_OUTPUT: resolve(root, process.env.CARGO_MUTANTS_OUTPUT ?? "."),
        },
      },
    );
  }
} finally {
  rmSync(scratch, { recursive: true, force: true });
}
