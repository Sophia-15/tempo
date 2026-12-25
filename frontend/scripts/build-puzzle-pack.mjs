#!/usr/bin/env node
/**
 * Builds a compact, high-quality, rating-balanced puzzle pack (.tsv.gz) from the
 * Lichess Open Puzzle Database (CC0, https://database.lichess.org/#puzzles) and
 * tags matching official opening repertoires from backend/seeddata/openings/.
 *
 * Usage:
 *   node frontend/scripts/build-puzzle-pack.mjs --out backend/seeddata/packs/puzzles-250k.tsv.gz
 *   node frontend/scripts/build-puzzle-pack.mjs --file /tmp/lichess_db_puzzle.csv.zst --target 250000
 *
 * Output TSV columns: id\tfen\tmoves\trating\tthemes\trep_ids
 */
import { spawn } from 'node:child_process';
import { createInterface } from 'node:readline';
import { createWriteStream, mkdirSync, readFileSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { createGzip } from 'node:zlib';
import { Chess } from 'chess.js';

const SCRIPT_DIR = dirname(fileURLToPath(import.meta.url));
const REPO_ROOT = resolve(SCRIPT_DIR, '..', '..');

const argv = process.argv.slice(2);
const args = {};
for (let i = 0; i < argv.length; i++) {
  if (argv[i].startsWith('--')) {
    const key = argv[i].slice(2);
    const next = argv[i + 1];
    if (next && !next.startsWith('--')) {
      args[key] = next;
      i++;
    } else {
      args[key] = 'true';
    }
  }
}

const TARGET = Number(args.target ?? 250000);
const OUT_PATH = resolve(REPO_ROOT, args.out ?? `backend/seeddata/packs/puzzles-${Math.round(TARGET / 1000)}k.tsv.gz`);
const MIN_PLAYS = Number(args['min-plays'] ?? 100);
const MIN_POPULARITY = Number(args['min-pop'] ?? 75);

// 100-point rating bins from 400..2899 with weighted quotas summing to TARGET.
const BASE_WEIGHTS = [
  [400, 4000], [500, 4000],
  [600, 8000], [700, 8000],
  [800, 13500], [900, 13500], [1000, 13500], [1100, 13500],
  [1200, 13500], [1300, 13500], [1400, 13500], [1500, 13500],
  [1600, 13500], [1700, 13500], [1800, 13500], [1900, 13500],
  [2000, 13500], [2100, 13500],
  [2200, 7500], [2300, 7500], [2400, 7500], [2500, 7500],
  [2600, 2400], [2700, 2300], [2800, 2300],
];
const BASE_SUM = BASE_WEIGHTS.reduce((s, [, w]) => s + w, 0);
const BINS = BASE_WEIGHTS.map(([lo, w]) => ({
  lo,
  hi: lo + 100,
  cap: Math.max(50, Math.round((w / BASE_SUM) * TARGET)),
  rows: [],
  minScore: -Infinity,
}));

// Load ECO and all official repertoires to tag opening puzzles across all 188 repertoires.
const epd = (fen) => {
  const p = fen.split(' ');
  return `${p[0]} ${p[1]} ${p[2]} -`;
};
const ecoPath = join(REPO_ROOT, 'backend/seeddata/openings/eco.json');
const repsPath = join(REPO_ROOT, 'backend/seeddata/openings/repertoires.json');
const eco = new Map(
  Object.entries(JSON.parse(readFileSync(ecoPath, 'utf8'))).map(([f, v]) => [epd(f), v[1]]),
);

/** "Caro-Kann Defense: Advance Variation, Short" -> "Caro-Kann_Defense_Advance_Variation", matching Lichess tags. */
const tagOf = (name) => {
  const clean = (s) =>
    s
      .normalize('NFD')
      .replace(/[\u0300-\u036f]/g, '')
      .replace(/[’'.]/g, '')
      .trim()
      .replace(/[\s-]+/g, (m) => (m.includes('-') ? '-' : '_'));
  const [family, rest] = name.split(': ');
  return rest ? `${clean(family)}_${clean(rest.split(',')[0])}` : `${clean(family)}_Other_variations`;
};

const { repertoires } = JSON.parse(readFileSync(repsPath, 'utf8'));
const tagReps = new Map(); // lichessTag -> [{ id, side }]
for (const r of repertoires) {
  const tags = new Set();
  for (const l of r.lines) {
    const c = new Chess();
    const moves = l.moves.split(' ');
    for (let i = 0; i < moves.length; i++) {
      try {
        c.move(moves[i]);
      } catch {
        break;
      }
      if (i >= 2) {
        const n = eco.get(epd(c.fen()));
        if (n) tags.add(tagOf(n));
      }
    }
  }
  for (const tag of tags) {
    if (!tagReps.has(tag)) tagReps.set(tag, []);
    tagReps.get(tag).push({ id: r.id, side: r.side });
  }
}
console.error(`Loaded ${tagReps.size} opening variation tags across ${repertoires.length} repertoires`);

// Stream Lichess CSV (.zst) from local file or network.
const input = args.file
  ? spawn('zstdcat', [args.file], { stdio: ['ignore', 'pipe', 'inherit'] })
  : spawn('sh', ['-c', 'curl -sSfL https://database.lichess.org/lichess_db_puzzle.csv.zst | zstd -dc'], {
      stdio: ['ignore', 'pipe', 'inherit'],
    });

input.on('error', (err) => {
  console.error('Failed to spawn input stream:', err);
  process.exit(1);
});

const rl = createInterface({ input: input.stdout, crlfDelay: Infinity });

let scanned = 0;
let qualified = 0;
const startTs = Date.now();

function trimBin(bin) {
  bin.rows.sort((a, b) => b[0] - a[0]);
  if (bin.rows.length > bin.cap) {
    bin.rows.length = bin.cap;
  }
  bin.minScore = bin.rows.length >= bin.cap ? bin.rows[bin.rows.length - 1][0] : -Infinity;
}

rl.on('line', (line) => {
  if (scanned++ === 0) return; // header: PuzzleId,FEN,Moves,Rating,RatingDeviation,Popularity,NbPlays,Themes,GameUrl,OpeningTags
  if (scanned % 500000 === 0) {
    const secs = ((Date.now() - startTs) / 1000).toFixed(1);
    console.error(`  scanned ${(scanned - 1).toLocaleString()} rows (${qualified.toLocaleString()} qualified) in ${secs}s...`);
  }

  const parts = line.split(',');
  if (parts.length < 8) return;
  const id = parts[0];
  const fen = parts[1];
  const moves = parts[2];
  const rating = Number(parts[3]);
  const popularity = Number(parts[5]);
  const plays = Number(parts[6]);
  const themes = parts[7];
  const openingTags = parts[9] ?? '';

  if (rating < 400 || rating >= 2900) return;
  const binIdx = Math.floor((rating - 400) / 100);
  const bin = BINS[binIdx];
  if (!bin) return;

  // Slightly relax thresholds on extreme edge bins (400-499, 2700+) so they fill cleanly.
  const edge = rating < 500 || rating >= 2700;
  const minPlays = edge ? Math.min(MIN_PLAYS, 30) : MIN_PLAYS;
  const minPop = edge ? Math.min(MIN_POPULARITY, 60) : MIN_POPULARITY;
  if (plays < minPlays || popularity < minPop) return;

  qualified++;
  const score = popularity * 1e6 + Math.min(plays, 999999);
  if (bin.rows.length >= bin.cap && score <= bin.minScore) return;

  // Match official opening repertoires where solver plays the repertoire's side.
  let repIds = '';
  if (openingTags) {
    const sideToMove = fen.split(' ')[1];
    const solver = sideToMove === 'w' ? 'b' : 'w';
    const hits = new Set();
    for (const tag of openingTags.split(' ')) {
      const list = tagReps.get(tag);
      if (!list) continue;
      for (const rep of list) {
        if (rep.side === solver) hits.add(rep.id);
      }
    }
    if (hits.size > 0) repIds = [...hits].join(' ');
  }

  // Store compact TSV line directly to minimize V8 heap overhead.
  const tsvLine = repIds ? `${id}\t${fen}\t${moves}\t${rating}\t${themes}\t${repIds}` : `${id}\t${fen}\t${moves}\t${rating}\t${themes}`;
  bin.rows.push([score, tsvLine]);
  if (bin.rows.length >= Math.floor(bin.cap * 1.5)) {
    trimBin(bin);
  }
});

rl.on('close', () => {
  mkdirSync(dirname(OUT_PATH), { recursive: true });
  const gzip = createGzip({ level: 9 });
  const out = createWriteStream(OUT_PATH);
  gzip.pipe(out);

  gzip.write('# id\tfen\tmoves\trating\tthemes\trep_ids\n');

  let totalWritten = 0;
  let withOpening = 0;
  const themeCounts = new Map();

  for (const bin of BINS) {
    trimBin(bin);
    for (const [, line] of bin.rows) {
      gzip.write(line + '\n');
      totalWritten++;
      const cols = line.split('\t');
      if (cols.length >= 6 && cols[5]) withOpening++;
      for (const th of cols[4].split(' ')) {
        if (th) themeCounts.set(th, (themeCounts.get(th) ?? 0) + 1);
      }
    }
    console.error(`  bin ${bin.lo}-${bin.hi - 1}: ${bin.rows.length.toLocaleString()} / ${bin.cap.toLocaleString()}`);
  }

  gzip.end();
  out.on('finish', () => {
    const secs = ((Date.now() - startTs) / 1000).toFixed(1);
    console.error(`Done in ${secs}s!`);
    console.error(`Scanned ${(scanned - 1).toLocaleString()} Lichess puzzles -> wrote ${totalWritten.toLocaleString()} puzzles (${withOpening.toLocaleString()} tagged with openings) to ${OUT_PATH}`);
    const topThemes = [...themeCounts.entries()].sort((a, b) => b[1] - a[1]).slice(0, 12);
    console.error(`Top themes: ${topThemes.map(([k, v]) => `${k}=${v.toLocaleString()}`).join(', ')}`);
  });
});
