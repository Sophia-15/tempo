import fs from 'node:fs';
import path from 'node:path';

const root = process.cwd();
const sfDir = path.join(root, 'node_modules', 'stockfish');
const outDir = path.join(root, 'public', 'stockfish');

if (!fs.existsSync(sfDir)) {
  console.log('[copy-stockfish] node_modules/stockfish not found yet, skipping.');
  process.exit(0);
}

fs.mkdirSync(outDir, { recursive: true });

function walk(dir) {
  let results = [];
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) {
      results = results.concat(walk(full));
    } else {
      results.push(full);
    }
  }
  return results;
}

const allFiles = walk(sfDir);

// Match all 4 WASM flavors (full MT, full ST, lite MT, lite ST)
const flavors = {
  fullMulti: /^stockfish-\d+\.(js|wasm)$/i,
  fullSingle: /^stockfish-\d+-single\.(js|wasm)$/i,
  liteMulti: /^stockfish-\d+-lite\.(js|wasm)$/i,
  liteSingle: /^stockfish-\d+-lite-single\.(js|wasm)$/i,
};

const manifest = {
  // Backwards-compatible default workerFile
  workerFile: null,
  engines: {
    full: { multi: null, single: null },
    lite: { multi: null, single: null },
  },
};

function copyFlavor(regex, onJs) {
  const matches = allFiles.filter((f) => regex.test(path.basename(f)));
  for (const file of matches) {
    const base = path.basename(file);
    const dest = path.join(outDir, base);
    // Skip re-copying identical large wasm files if size & mtime match
    let shouldCopy = true;
    if (fs.existsSync(dest)) {
      const srcStat = fs.statSync(file);
      const dstStat = fs.statSync(dest);
      if (srcStat.size === dstStat.size && srcStat.mtimeMs <= dstStat.mtimeMs) {
        shouldCopy = false;
      }
    }
    if (shouldCopy) {
      fs.copyFileSync(file, dest);
      console.log(`[copy-stockfish] Copied ${base} -> public/stockfish/${base}`);
    } else {
      console.log(`[copy-stockfish] Up to date: public/stockfish/${base}`);
    }
    if (base.endsWith('.js')) {
      onJs(base);
    }
  }
}

copyFlavor(flavors.fullMulti, (js) => {
  manifest.engines.full.multi = js;
});
copyFlavor(flavors.fullSingle, (js) => {
  manifest.engines.full.single = js;
});
copyFlavor(flavors.liteMulti, (js) => {
  manifest.engines.lite.multi = js;
});
copyFlavor(flavors.liteSingle, (js) => {
  manifest.engines.lite.single = js;
});

manifest.workerFile =
  manifest.engines.full.multi ||
  manifest.engines.full.single ||
  manifest.engines.lite.multi ||
  manifest.engines.lite.single;

if (manifest.workerFile) {
  fs.writeFileSync(path.join(outDir, 'manifest.json'), JSON.stringify(manifest, null, 2));
  console.log('[copy-stockfish] Manifest written:', JSON.stringify(manifest.engines));
} else {
  console.warn('[copy-stockfish] No Stockfish WASM JS files found in', sfDir);
}
