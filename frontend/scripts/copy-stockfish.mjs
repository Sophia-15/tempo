// Copies the one Stockfish build the app uses (lite, single-threaded: see src/lib/engine.ts)
// from node_modules into public/stockfish. The other builds are left out: the full ones are
// about 95 MB each and would only make every deploy heavier.
import fs from 'node:fs';
import path from 'node:path';

const root = process.cwd();
const sfDir = path.join(root, 'node_modules', 'stockfish');
const outDir = path.join(root, 'public', 'stockfish');
const wanted = /^stockfish-\d+-lite-single\.(js|wasm)$/i;

if (!fs.existsSync(sfDir)) {
  console.log('[copy-stockfish] node_modules/stockfish not found yet, skipping.');
  process.exit(0);
}

const walk = (dir) => fs.readdirSync(dir, { withFileTypes: true })
  .flatMap((e) => (e.isDirectory() ? walk(path.join(dir, e.name)) : [path.join(dir, e.name)]));

fs.mkdirSync(outDir, { recursive: true });
const files = walk(sfDir).filter((f) => wanted.test(path.basename(f)));
if (!files.length) {
  console.warn('[copy-stockfish] No lite single-threaded Stockfish build found in', sfDir);
  process.exit(0);
}

for (const file of files) {
  const base = path.basename(file);
  const dest = path.join(outDir, base);
  const src = fs.statSync(file);
  const same = fs.existsSync(dest) && fs.statSync(dest).size === src.size && src.mtimeMs <= fs.statSync(dest).mtimeMs;
  if (same) console.log(`[copy-stockfish] Up to date: public/stockfish/${base}`);
  else {
    fs.copyFileSync(file, dest);
    console.log(`[copy-stockfish] Copied ${base} -> public/stockfish/${base}`);
  }
}

// Builds this script no longer copies, left over from earlier installs.
for (const name of fs.readdirSync(outDir)) {
  if (!wanted.test(name)) {
    fs.rmSync(path.join(outDir, name));
    console.log(`[copy-stockfish] Removed unused public/stockfish/${name}`);
  }
}
