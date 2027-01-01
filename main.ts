// Glacier Bonspiel — deterministic make.fun program/v1 hand-in entrypoint (Node 22, stdlib only).
// Copies static offline curling simulation under game/ and real browser renders under screenshots/
// into /output (or MAKEFUN_OUTPUT_DIR), then writes canonical /output/dossier.json via buildDossier.

import { cpSync, existsSync, mkdirSync, readdirSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { buildDossier, DossierError, type DossierCaps } from './vendor/makefun-game.ts';

const repoRoot = fileURLToPath(new URL('.', import.meta.url));
const outputDir = process.env.MAKEFUN_OUTPUT_DIR ?? '/output';

const CURLING_DOSSIER_CAPS: DossierCaps = {
  text_max_bytes: 163840,
  screenshots: { max: 4, max_bytes: 262144 },
  game_max_files: 993,
  game_max_bytes: 50331648,
  game_path_max_bytes: 1000,
};

function copyGlacierBonspielArtifacts(srcRoot: string, destRoot: string): void {
  mkdirSync(destRoot, { recursive: true });
  cpSync(join(srcRoot, 'game'), join(destRoot, 'game'), { recursive: true });

  const destShots = join(destRoot, 'screenshots');
  mkdirSync(destShots, { recursive: true });
  const srcShots = join(srcRoot, 'screenshots');
  if (existsSync(srcShots)) {
    const names = readdirSync(srcShots).filter((n) => !n.startsWith('.')).sort();
    if (names.length < 3 || names.length > 4) {
      throw new DossierError(`screenshots/ must hold 3 or 4 browser renders (found ${names.length})`, 'screenshots.max');
    }
    for (const name of names) {
      cpSync(join(srcShots, name), join(destShots, name));
    }
  }
}

try {
  copyGlacierBonspielArtifacts(repoRoot, outputDir);
  const dossierBytes = buildDossier(outputDir, CURLING_DOSSIER_CAPS);
  writeFileSync(join(outputDir, 'dossier.json'), dossierBytes);
} catch (err) {
  if (err instanceof DossierError) {
    console.error(`Glacier Bonspiel dossier validation failed (${err.limit ?? 'input'}): ${err.message}`);
    process.exitCode = 1;
  } else {
    throw err;
  }
}
