// SPDX-License-Identifier: MIT
// TIDEWALL — hand-in program for the make.fun "best maze game" bounty.
//
// The game itself is the static site under game/ (index.html plus vanilla ES
// modules, no build step, no network). This program's only job is to hand it
// in: copy game/ and screenshots/ from beside this file into the output
// directory and write dossier.json there with the vendored make.fun library,
// which summarises the screenshots and source for the judge.
//
// In the grader the output directory is /output, a mount, so it is created
// with mkdirSync and never removed. Outside the grader, MAKEFUN_OUTPUT_DIR
// stands in for it:
//   mkdir -p out && MAKEFUN_OUTPUT_DIR=out node main.ts
// Running it twice writes byte-identical output.

import { cpSync, existsSync, mkdirSync, readdirSync, statSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { buildDossier, DossierError, type DossierCaps } from './vendor/makefun-game.ts';

const repoRoot = fileURLToPath(new URL('.', import.meta.url));
const outputDir = process.env.MAKEFUN_OUTPUT_DIR ?? '/output';

// The gate's caps: dossier text is capped at 160 KiB, at most 4 screenshots of
// 256 KiB each, and game/ holds at most 993 entries / 48 MiB with paths of at
// most 1000 bytes, sharing /output's own entry cap with screenshots/ and
// dossier.json.
const caps: DossierCaps = {
  text_max_bytes: 163840,
  screenshots: { max: 4, max_bytes: 262144 },
  game_max_files: 993,
  game_max_bytes: 50331648,
  game_path_max_bytes: 1000,
};

// Preflight: fail loudly here, with the missing piece named, rather than
// handing the gate a half-copied entry. The gate re-checks everything, but
// a local run is where the maker reads the reason.
const entryPage = join(repoRoot, 'game', 'index.html');
if (!existsSync(entryPage)) {
  console.error('main.ts: game/index.html is missing — nothing to hand in.');
  process.exit(1);
}
const shotNames = existsSync(join(repoRoot, 'screenshots'))
  ? readdirSync(join(repoRoot, 'screenshots')).filter((name) => !name.startsWith('.')).sort()
  : [];
if (shotNames.length === 0) {
  console.error('main.ts: screenshots/ holds no image — the first by name is the cover.');
  process.exit(1);
}

mkdirSync(outputDir, { recursive: true });
cpSync(join(repoRoot, 'game'), join(outputDir, 'game'), { recursive: true });
mkdirSync(join(outputDir, 'screenshots'), { recursive: true });
cpSync(join(repoRoot, 'screenshots'), join(outputDir, 'screenshots'), { recursive: true });

try {
  const dossier = buildDossier(outputDir, caps);
  writeFileSync(join(outputDir, 'dossier.json'), dossier);
  const dossierBytes = Buffer.byteLength(dossier);
  const gameBytes = statSync(entryPage).size;
  console.log(
    `main.ts: handed in game/ (index.html ${gameBytes} bytes), `
    + `${shotNames.length} screenshots (${shotNames.join(', ')}), `
    + `dossier.json ${dossierBytes} bytes -> ${outputDir}`,
  );
} catch (err) {
  if (!(err instanceof DossierError)) throw err;
  // buildDossier stops at the first refusal it meets; surface its words so a
  // local run says exactly which cap or rule the entry broke.
  console.error(`main.ts: no dossier.json written: ${err.message}`);
  process.exitCode = 1;
}
