// Heliopause: Deep Rim Survey — submission packager (Node 22, standard library only).
// Copies static game/ and screenshots/ from the repository root to MAKEFUN_OUTPUT_DIR
// (or /output inside the grader sandbox) and emits deterministic dossier.json bytes.

import { existsSync, lstatSync, mkdirSync, readdirSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { buildDossier, DossierError, type DossierCaps } from './vendor/makefun-game.ts';

const repoRoot = fileURLToPath(new URL('.', import.meta.url));
const outRoot = process.env.MAKEFUN_OUTPUT_DIR ?? '/output';

const GATE_CAPS: DossierCaps = {
  text_max_bytes: 163840,
  screenshots: { max: 4, max_bytes: 262144 },
  game_max_files: 993,
  game_max_bytes: 50331648,
  game_path_max_bytes: 1000,
};

function byCodeUnit(a: string, b: string): number {
  return a < b ? -1 : a > b ? 1 : 0;
}

/** Recursively copy regular files and directories in deterministic order with grader-safe permissions. */
function copyStaticTree(srcDir: string, dstDir: string): number {
  mkdirSync(dstDir, { recursive: true, mode: 0o755 });
  const entries = readdirSync(srcDir, { withFileTypes: true })
    .filter((entry) => !entry.name.startsWith('.'))
    .sort((a, b) => byCodeUnit(a.name, b.name));

  let copiedFiles = 0;
  for (const entry of entries) {
    const srcPath = join(srcDir, entry.name);
    const dstPath = join(dstDir, entry.name);
    const stat = lstatSync(srcPath);
    if (stat.isDirectory()) {
      copiedFiles += copyStaticTree(srcPath, dstPath);
    } else if (stat.isFile()) {
      const payload = readFileSync(srcPath);
      writeFileSync(dstPath, payload, { mode: 0o644 });
      copiedFiles += 1;
    } else {
      throw new Error(`Unsupported special file in static tree: ${srcPath}`);
    }
  }
  return copiedFiles;
}

function packageSubmission(): void {
  const gameSrc = join(repoRoot, 'game');
  const shotsSrc = join(repoRoot, 'screenshots');
  if (!existsSync(gameSrc)) {
    throw new Error(`Missing game/ directory at ${gameSrc}`);
  }
  if (!existsSync(shotsSrc)) {
    throw new Error(`Missing screenshots/ directory at ${shotsSrc}`);
  }

  mkdirSync(outRoot, { recursive: true, mode: 0o755 });
  const gameCount = copyStaticTree(gameSrc, join(outRoot, 'game'));
  const shotCount = copyStaticTree(shotsSrc, join(outRoot, 'screenshots'));

  const dossierBytes = buildDossier(outRoot, GATE_CAPS);
  const dossierText = Buffer.from(dossierBytes).toString('utf8');
  if (dossierText.includes('[Cut at ')) {
    throw new Error('Dossier text exceeded text_max_bytes and was truncated');
  }
  const parsed = JSON.parse(dossierText) as { text: string; images: { name: string; base64: string }[] };
  if (Buffer.byteLength(parsed.text, 'utf8') > 162000) {
    throw new Error('Dossier text exceeded 162000 byte safety limit');
  }
  if (parsed.images.length !== 4) {
    throw new Error(`Expected 4 screenshots, got ${parsed.images.length}`);
  }
  writeFileSync(join(outRoot, 'dossier.json'), dossierBytes, { mode: 0o644 });

  console.log(
    `Packaged Heliopause submission: ${gameCount} game files, ${shotCount} screenshots, dossier=${dossierBytes.byteLength} bytes`,
  );
}

try {
  packageSubmission();
} catch (error) {
  if (error instanceof DossierError) {
    console.error(`main.ts dossier check failed (${error.limit ?? 'input'}): ${error.message}`);
  } else {
    console.error(`main.ts failed: ${(error as Error).message}`);
  }
  process.exitCode = 1;
}
