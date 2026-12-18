#!/usr/bin/env node
/**
 * Counts what real players choose in the positions of Tempo's opening repertoires, from the
 * Lichess open database (database.lichess.org, CC0). Streams one monthly dump (never saved),
 * keeps rated blitz/rapid/classical games, and for every position of a repertoire line where
 * it is the opponent's turn, counts each move played, split by the mover's rating band.
 *
 * The counts feed scripts/build-repertoires.ts: line order, the Essentials cut and the Arena's
 * human-like replies.
 *
 *   node scripts/build-repertoire-stats.mjs --month 2026-11 --games 1500000
 *
 * Options: --month YYYY-MM, --games (kept games, default 1500000), --file (local .pgn/.pgn.zst),
 *          --out (default scripts/data/repertoire-stats.json)
 */
import { spawn } from 'node:child_process';
import { createInterface } from 'node:readline';
import { readFileSync, writeFileSync } from 'node:fs';
import { join, dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { Chess } from 'chess.js';

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..');
const args = Object.fromEntries(process.argv.slice(2).reduce((acc, a, i, all) => {
  if (a.startsWith('--')) acc.push([a.slice(2), all[i + 1]]);
  return acc;
}, []));
const lastMonth = (() => { const d = new Date(); d.setUTCDate(1); d.setUTCMonth(d.getUTCMonth() - 1); return d.toISOString().slice(0, 7); })();
const MONTH = args.month ?? lastMonth;
const TARGET = Number(args.games ?? 1500000);
const OUT = resolve(ROOT, args.out ?? 'scripts/data/repertoire-stats.json');
const SPEEDS = new Set(['blitz', 'rapid', 'classical']);
/** Rating bands of the player making the move. */
export const BANDS = [0, 1200, 1600, 2000];
const bandOf = (elo) => { let b = 0; for (let i = 0; i < BANDS.length; i++) if (elo >= BANDS[i]) b = i; return b; };

const positionKey = (fen) => fen.split(' ').slice(0, 4).join(' ');

// Positions to watch: opponent-to-move positions of every repertoire line.
const source = JSON.parse(readFileSync(join(ROOT, 'scripts/data/repertoire-source.json'), 'utf8'));
const watch = new Set();
let maxPly = 0;
for (const r of source) for (const line of r.lines) {
  const c = new Chess();
  const sans = line.split(' ');
  maxPly = Math.max(maxPly, sans.length);
  for (const s of sans) { if (c.turn() !== r.side) watch.add(positionKey(c.fen())); c.move(s); }
}
console.log(`watching ${watch.size.toLocaleString()} positions, up to ply ${maxPly}`);

function speedOf(tc) {
  if (!tc || tc === '-') return 'correspondence';
  const [base, inc] = tc.split('+').map(Number);
  const est = base + 40 * (inc || 0);
  return est < 30 ? 'ultrabullet' : est < 180 ? 'bullet' : est < 480 ? 'blitz' : est < 1500 ? 'rapid' : 'classical';
}

function sanList(movetext) {
  return movetext.replace(/\{[^}]*\}/g, ' ').replace(/\([^)]*\)/g, ' ').split(/\s+/)
    .filter((t) => t && !/^\d+\.+$/.test(t) && !/^(1-0|0-1|1\/2-1\/2|\*)$/.test(t) && !t.startsWith('$'))
    .map((t) => t.replace(/^\d+\.+/, '').replace(/[?!]+$/, '')).filter(Boolean);
}

/** key -> Map(san -> counts per band) */
const stats = new Map();
let scanned = 0, kept = 0, bytes = 0;
const started = Date.now();

function addGame(sans, wElo, bElo) {
  const chess = new Chess();
  let inTree = true;
  for (let i = 0; i < Math.min(maxPly, sans.length) && inTree; i++) {
    const key = positionKey(chess.fen());
    const band = bandOf(chess.turn() === 'w' ? wElo : bElo);
    let mv;
    try { mv = chess.move(sans[i]); } catch { break; }
    if (watch.has(key)) {
      let moves = stats.get(key);
      if (!moves) stats.set(key, (moves = new Map()));
      let row = moves.get(mv.san);
      if (!row) moves.set(mv.san, (row = BANDS.map(() => 0)));
      row[band]++;
    }
    // Stop replaying once the game has left every repertoire for two plies: saves most of the work.
    if (i > 1 && !watch.has(positionKey(chess.fen())) && !watch.has(key)) inTree = false;
  }
}

function input() {
  if (args.file) {
    const cmd = args.file.endsWith('.zst') ? ['zstdcat', [args.file]] : ['cat', [args.file]];
    return spawn(cmd[0], cmd[1], { stdio: ['ignore', 'pipe', 'inherit'] });
  }
  const url = `https://database.lichess.org/standard/lichess_db_standard_rated_${MONTH}.pgn.zst`;
  console.log(`Streaming ${url}`);
  return spawn('sh', ['-c', `curl -sSfL '${url}' | zstd -dc`], { stdio: ['ignore', 'pipe', 'inherit'], detached: true });
}

const child = input();
const rl = createInterface({ input: child.stdout, crlfDelay: Infinity });
let headers = {};
let done = false;
const progress = setInterval(() => {
  const s = (Date.now() - started) / 1000;
  console.log(`${Math.round(s)}s  scanned ${scanned.toLocaleString()}  kept ${kept.toLocaleString()}/${TARGET.toLocaleString()}  read ${(bytes / 1e9).toFixed(2)} GB  positions ${stats.size.toLocaleString()}`);
}, 20000);

function stop() {
  if (done) return;
  done = true;
  rl.close();
  try { process.kill(-child.pid, 'SIGTERM'); } catch { child.kill('SIGTERM'); }
}

rl.on('line', (line) => {
  if (done) return;
  bytes += line.length + 1;
  if (line.charCodeAt(0) === 91) {
    const sp = line.indexOf(' ');
    const name = line.slice(1, sp);
    if (name === 'WhiteElo' || name === 'BlackElo' || name === 'TimeControl' || name === 'Variant' || name === 'FEN') headers[name] = line.slice(sp + 2, line.length - 2);
    return;
  }
  if (!line.trim()) return;
  scanned++;
  const h = headers;
  headers = {};
  if (h.Variant && h.Variant !== 'Standard') return;
  if (h.FEN) return;
  if (!SPEEDS.has(speedOf(h.TimeControl))) return;
  const w = Number(h.WhiteElo), b = Number(h.BlackElo);
  if (!w || !b) return;
  addGame(sanList(line), w, b);
  kept++;
  if (kept >= TARGET) stop();
});

rl.on('close', () => {
  clearInterval(progress);
  const out = { source: 'Lichess open database', month: args.file ? null : MONTH, games: kept, bands: BANDS, builtAt: new Date().toISOString(), positions: {} };
  for (const [key, moves] of stats) out.positions[key] = Object.fromEntries(moves);
  writeFileSync(OUT, JSON.stringify(out));
  console.log(`wrote ${OUT}: ${kept.toLocaleString()} games, ${stats.size.toLocaleString()} positions`);
  process.exit(0);
});
