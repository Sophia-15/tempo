#!/usr/bin/env node
/**
 * Builds Tempo's own opening explorer from the Lichess open database (database.lichess.org).
 *
 * Streams one monthly dump (never saved to disk), keeps rated games where both players meet
 * --min-rating, replays the first --plies moves and counts which move was played in every
 * position and how those games ended. The result is written as small static JSON shards that
 * src/engine/localExplorer.ts reads in the browser.
 *
 *   node scripts/build-explorer.mjs --month 2026-11 --min-rating 2500 --games 100000
 *
 * Options (all optional):
 *   --month       YYYY-MM of the dump                       (default: last month)
 *   --min-rating  both players at least this rating          (default 2500)
 *   --games       stop after this many kept games            (default 100000)
 *   --plies       half-moves counted per game                (default 30)
 *   --min-count   drop positions reached fewer times         (default 2)
 *   --speeds      comma list: ultrabullet,bullet,blitz,rapid,classical (default blitz,rapid,classical)
 *   --out         output folder                              (default public/explorer/lichess)
 *   --file        read a local .pgn or .pgn.zst instead of downloading
 */
import { spawn } from 'node:child_process';
import { createInterface } from 'node:readline';
import { mkdirSync, rmSync, writeFileSync } from 'node:fs';
import { join, dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { Chess } from 'chess.js';

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..');
export const SHARDS = 1024;

const args = Object.fromEntries(
  process.argv.slice(2).reduce((acc, a, i, all) => {
    if (a.startsWith('--')) acc.push([a.slice(2), all[i + 1]]);
    return acc;
  }, [])
);
const lastMonth = (() => {
  const d = new Date();
  d.setUTCDate(1);
  d.setUTCMonth(d.getUTCMonth() - 1);
  return d.toISOString().slice(0, 7);
})();
const MONTH = args.month ?? lastMonth;
const MIN_RATING = Number(args['min-rating'] ?? 2500);
const TARGET = Number(args.games ?? 100000);
const PLIES = Number(args.plies ?? 30);
const MIN_COUNT = Number(args['min-count'] ?? 2);
const SPEEDS = new Set((args.speeds ?? 'blitz,rapid,classical').split(','));
const OUT = resolve(ROOT, args.out ?? 'public/explorer/lichess');

/** Same key and hash as src/engine/localExplorer.ts: FEN without the move counters. */
export const positionKey = (fen) => fen.split(' ').slice(0, 4).join(' ');
export function shardOf(key) {
  let h = 0x811c9dc5;
  for (let i = 0; i < key.length; i++) {
    h ^= key.charCodeAt(i);
    h = Math.imul(h, 0x01000193);
  }
  return (h >>> 0) % SHARDS;
}

function speedOf(tc) {
  if (!tc || tc === '-') return 'correspondence';
  const [base, inc] = tc.split('+').map(Number);
  const est = base + 40 * (inc || 0);
  if (est < 30) return 'ultrabullet';
  if (est < 180) return 'bullet';
  if (est < 480) return 'blitz';
  if (est < 1500) return 'rapid';
  return 'classical';
}

function sanList(movetext) {
  return movetext
    .replace(/\{[^}]*\}/g, ' ')
    .replace(/\([^)]*\)/g, ' ')
    .split(/\s+/)
    .filter((t) => t && !/^\d+\.+$/.test(t) && !/^(1-0|0-1|1\/2-1\/2|\*)$/.test(t) && !t.startsWith('$'))
    .map((t) => t.replace(/^\d+\.+/, '').replace(/[?!]+$/, ''))
    .filter(Boolean);
}

/** key -> Map(san -> [white, draws, black]) */
const stats = new Map();
let scanned = 0;
let kept = 0;
let bytes = 0;
const started = Date.now();

function addGame(sans, result) {
  const col = result === '1-0' ? 0 : result === '0-1' ? 2 : result === '1/2-1/2' ? 1 : -1;
  if (col < 0) return false;
  const chess = new Chess();
  for (let i = 0; i < Math.min(PLIES, sans.length); i++) {
    const key = positionKey(chess.fen());
    let mv;
    try {
      mv = chess.move(sans[i]);
    } catch {
      break;
    }
    let moves = stats.get(key);
    if (!moves) stats.set(key, (moves = new Map()));
    let row = moves.get(mv.san);
    if (!row) moves.set(mv.san, (row = [0, 0, 0]));
    row[col]++;
  }
  return true;
}

function source() {
  if (args.file) {
    const cmd = args.file.endsWith('.zst') ? ['zstdcat', [args.file]] : ['cat', [args.file]];
    return spawn(cmd[0], cmd[1], { stdio: ['ignore', 'pipe', 'inherit'] });
  }
  const url = `https://database.lichess.org/standard/lichess_db_standard_rated_${MONTH}.pgn.zst`;
  console.log(`Streaming ${url}`);
  return spawn('sh', ['-c', `curl -sSfL '${url}' | zstd -dc`], { stdio: ['ignore', 'pipe', 'inherit'], detached: true });
}

const child = source();
const rl = createInterface({ input: child.stdout, crlfDelay: Infinity });
let headers = {};
let done = false;

const progress = setInterval(() => {
  const s = (Date.now() - started) / 1000;
  console.log(
    `${Math.round(s)}s  scanned ${scanned.toLocaleString()}  kept ${kept.toLocaleString()}/${TARGET.toLocaleString()}  ` +
      `read ${(bytes / 1e9).toFixed(2)} GB  positions ${stats.size.toLocaleString()}`
  );
}, 15000);

function stop() {
  if (done) return;
  done = true;
  rl.close();
  try {
    process.kill(-child.pid, 'SIGTERM');
  } catch {
    child.kill('SIGTERM');
  }
}

rl.on('line', (line) => {
  if (done) return;
  bytes += line.length + 1;
  if (line.charCodeAt(0) === 91 /* [ */) {
    // Only the few headers the filter needs; skipping the regex keeps up with the download
    const sp = line.indexOf(' ');
    const name = line.slice(1, sp);
    if (name === 'WhiteElo' || name === 'BlackElo' || name === 'TimeControl' || name === 'Result' || name === 'Variant' || name === 'FEN') {
      headers[name] = line.slice(sp + 2, line.length - 2);
    }
    return;
  }
  if (!line.trim()) return;
  // movetext line: one game finished
  scanned++;
  const h = headers;
  headers = {};
  if ((h.Variant && h.Variant !== 'Standard') || h.FEN) return;
  if (!(Number(h.WhiteElo) >= MIN_RATING && Number(h.BlackElo) >= MIN_RATING)) return;
  if (!SPEEDS.has(speedOf(h.TimeControl))) return;
  if (addGame(sanList(line), h.Result)) kept++;
  if (kept >= TARGET) stop();
});

rl.on('close', () => {
  clearInterval(progress);
  done = true;
  write();
});

function write() {
  console.log(`Writing: ${kept.toLocaleString()} games from ${scanned.toLocaleString()} scanned`);
  const shards = Array.from({ length: SHARDS }, () => ({}));
  let positions = 0;
  for (const [key, moves] of stats) {
    let total = 0;
    for (const r of moves.values()) total += r[0] + r[1] + r[2];
    if (total < MIN_COUNT) continue;
    const rows = [...moves.entries()]
      .map(([san, r]) => [san, r[0], r[1], r[2]])
      .sort((a, b) => b[1] + b[2] + b[3] - (a[1] + a[2] + a[3]));
    shards[shardOf(key)][key] = rows;
    positions++;
  }
  rmSync(OUT, { recursive: true, force: true });
  mkdirSync(OUT, { recursive: true });
  shards.forEach((s, i) => writeFileSync(join(OUT, `${i}.json`), JSON.stringify(s)));
  const meta = {
    source: 'Lichess open database',
    month: args.file ? null : MONTH,
    minRating: MIN_RATING,
    speeds: [...SPEEDS],
    plies: PLIES,
    games: kept,
    positions,
    shards: SHARDS,
    builtAt: new Date().toISOString(),
  };
  writeFileSync(join(OUT, 'meta.json'), JSON.stringify(meta, null, 2));
  console.log(`Done: ${positions.toLocaleString()} positions in ${OUT}`);
  process.exit(0);
}
