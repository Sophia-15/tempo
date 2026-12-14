#!/usr/bin/env node
/**
 * Picks puzzles for each opening repertoire from the Lichess puzzle database (CC0,
 * database.lichess.org). A puzzle belongs to a repertoire when its game went down one of the
 * repertoire's named variations and the solver plays the repertoire's side.
 *
 *   node scripts/build-opening-puzzles.mjs --file lichess_db_puzzle.csv.zst
 *   (without --file it streams https://database.lichess.org/lichess_db_puzzle.csv.zst)
 *
 * Writes public/openings/puzzles.json: { [repertoireId]: [id, fen, moves, rating, themes][] }
 */
import { spawn } from 'node:child_process';
import { createInterface } from 'node:readline';
import { readFileSync, writeFileSync } from 'node:fs';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import { Chess } from 'chess.js';

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..');
const args = Object.fromEntries(process.argv.slice(2).reduce((acc, a, i, all) => { if (a.startsWith('--')) acc.push([a.slice(2), all[i + 1]]); return acc; }, []));
const PER_BIN = 8;                      // puzzles per 200-point rating bin
const BINS = [600, 800, 1000, 1200, 1400, 1600, 1800, 2000, 2200];
const MIN_PLAYS = 300, MIN_POPULARITY = 70;

const epd = (fen) => { const p = fen.split(' '); return `${p[0]} ${p[1]} ${p[2]} -`; };
const eco = new Map(Object.entries(JSON.parse(readFileSync(join(ROOT, 'public/openings/eco.json'), 'utf8'))).map(([f, v]) => [epd(f), v[1]]));
/** "Caro-Kann Defense: Advance Variation, Short" -> "Caro-Kann_Defense_Advance_Variation", as Lichess tags puzzles. */
const tagOf = (name) => {
  const clean = (s) => s.normalize('NFD').replace(/[̀-ͯ]/g, '').replace(/[’'.]/g, '').trim().replace(/[\s-]+/g, (m) => (m.includes('-') ? '-' : '_'));
  const [family, rest] = name.split(': ');
  return rest ? `${clean(family)}_${clean(rest.split(',')[0])}` : `${clean(family)}_Other_variations`;
};

// Variation tags reached by each repertoire's lines (skipping the first two plies' broad names)
const { repertoires } = JSON.parse(readFileSync(join(ROOT, 'public/openings/repertoires.json'), 'utf8'));
const tagReps = new Map();   // tag -> [{ id, side }]
for (const r of repertoires) {
  const tags = new Set();
  for (const l of r.lines) {
    const c = new Chess();
    l.moves.split(' ').forEach((san, i) => { c.move(san); const n = eco.get(epd(c.fen())); if (n && i >= 2) tags.add(tagOf(n)); });
  }
  for (const tag of tags) { if (!tagReps.has(tag)) tagReps.set(tag, []); tagReps.get(tag).push({ id: r.id, side: r.side }); }
}
console.log(`${tagReps.size} variation tags across ${repertoires.length} repertoires`);

/** repId -> bin -> rows (best by popularity kept) */
const picked = new Map(repertoires.map((r) => [r.id, BINS.map(() => [])]));
const input = args.file
  ? spawn('zstdcat', [args.file], { stdio: ['ignore', 'pipe', 'inherit'] })
  : spawn('sh', ['-c', `curl -sSfL https://database.lichess.org/lichess_db_puzzle.csv.zst | zstd -dc`], { stdio: ['ignore', 'pipe', 'inherit'] });
const rl = createInterface({ input: input.stdout, crlfDelay: Infinity });
let n = 0;
rl.on('line', (line) => {
  if (n++ === 0) return;
  const [id, fen, moves, rating, , popularity, plays, themes, , tags] = line.split(',');
  if (!tags || Number(plays) < MIN_PLAYS || Number(popularity) < MIN_POPULARITY) return;
  const r = Number(rating);
  const bin = BINS.findLastIndex((lo) => r >= lo);
  if (bin < 0 || r >= 2400) return;
  const solver = fen.split(' ')[1] === 'w' ? 'b' : 'w';
  const hit = new Set();
  for (const tag of tags.split(' ')) for (const rep of tagReps.get(tag) ?? []) if (rep.side === solver) hit.add(rep.id);
  for (const repId of hit) {
    const b = picked.get(repId)[bin];
    b.push([Number(popularity) * 1e6 + Number(plays), [id, fen, moves, r, themes]]);
    if (b.length > PER_BIN * 4) { b.sort((x, y) => y[0] - x[0]); b.length = PER_BIN * 2; }
  }
});
rl.on('close', () => {
  const out = {};
  for (const [repId, bins] of picked) out[repId] = bins.flatMap((b) => b.sort((x, y) => y[0] - x[0]).slice(0, PER_BIN).map((x) => x[1]));
  writeFileSync(join(ROOT, 'public/openings/puzzles.json'), JSON.stringify(out));
  for (const r of repertoires) console.log(r.side, r.name.padEnd(26), out[r.id].length);
  console.log(`scanned ${(n - 1).toLocaleString()} puzzles`);
});
