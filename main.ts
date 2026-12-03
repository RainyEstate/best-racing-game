// Ember Circuit — hand-in entrypoint.
// Copies the finished game and its screenshots into the output directory and
// writes dossier.json there. Run by the grader as `node main.ts`; outside the
// grader, MAKEFUN_OUTPUT_DIR stands in for /output. Only the standard
// library is used, and running the program twice writes identical bytes.

import { buildDossier } from './vendor/makefun-game.ts';
import {
  chmodSync,
  cpSync,
  existsSync,
  mkdirSync,
  readdirSync,
  rmSync,
  writeFileSync,
} from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const repoRoot = dirname(fileURLToPath(import.meta.url));
const outDir = resolve(process.env.MAKEFUN_OUTPUT_DIR || '/output');

function listFiles(dir: string): string[] {
  if (!existsSync(dir)) return [];
  const out: string[] = [];
  for (const entry of readdirSync(dir, { withFileTypes: true })) {
    const full = join(dir, entry.name);
    if (entry.isDirectory()) out.push(...listFiles(full));
    else if (entry.isFile()) out.push(full);
  }
  return out.sort();
}

function main(): void {
  const gameDir = join(repoRoot, 'game');
  const shotsDir = join(repoRoot, 'screenshots');

  // Start from a clean output directory so a stale file can never leak in.
  // Clear only its contents: the directory itself may be a mount point the
  // program cannot remove (in the grader /output is one), so removing it
  // would throw and exit 1 before anything is written.
  mkdirSync(outDir, { recursive: true });
  for (const entry of readdirSync(outDir)) {
    rmSync(join(outDir, entry), { recursive: true, force: true });
  }
  mkdirSync(join(outDir, 'game'), { recursive: true });
  mkdirSync(join(outDir, 'screenshots'), { recursive: true });
  // The grader reads /output as another user, so the directories it
  // enters must be world-readable regardless of this process's umask.
  chmodSync(join(outDir, 'game'), 0o755);
  chmodSync(join(outDir, 'screenshots'), 0o755);

  cpSync(gameDir, join(outDir, 'game'), { recursive: true });
  cpSync(shotsDir, join(outDir, 'screenshots'), { recursive: true });

  const dossier = buildDossier(outDir, {
    text_max_bytes: 163840,
    screenshots: { max: 4, max_bytes: 262144 },
    game_max_files: 993,
    game_max_bytes: 50331648,
  });
  // buildDossier returns the dossier document as UTF-8 bytes; write them as-is.
  writeFileSync(join(outDir, 'dossier.json'), dossier);
  chmodSync(join(outDir, 'dossier.json'), 0o644);

  const gameFiles = listFiles(join(outDir, 'game'));
  const shotFiles = listFiles(join(outDir, 'screenshots'));
  console.log(
    `Ember Circuit: wrote ${gameFiles.length} game files and ${shotFiles.length} screenshots to ${outDir}`,
  );
}

main();
