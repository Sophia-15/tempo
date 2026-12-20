/**
 * Builds public/openings/repertoires.json, the opening trainer's data, from:
 *   scripts/data/repertoire-source.json  repertoire lines (moves only)
 *   scripts/data/repertoire-stats.json   what Lichess players chose (scripts/build-repertoire-stats.mjs)
 *   public/openings/eco.json             opening names for the lines
 *   src/content/openings.ts              Tempo's own hand-written repertoires
 *
 * Each line gets a weight: the chance that real opponents play into it, the product of their
 * move frequencies along the line. Lines are ordered by weight, and the Essentials tier is the
 * top of that list. Opponent nodes keep their per-rating-band counts so the Arena can reply the
 * way people at the player's level do.
 *
 *   npx tsx scripts/build-repertoires.ts
 */
import { Chess } from 'chess.js';
import { existsSync, readFileSync, writeFileSync } from 'fs';
import { OPENINGS } from '../src/content/openings.ts';

type Counts = Record<string, number[]>;
const source: { id: string; name: string; side: 'w' | 'b'; lines: string[] }[] = JSON.parse(readFileSync('scripts/data/repertoire-source.json', 'utf8'));
const statsFile = 'scripts/data/repertoire-stats.json';
const stats: { games: number; month: string | null; bands: number[]; positions: Record<string, Counts> } = existsSync(statsFile)
  ? JSON.parse(readFileSync(statsFile, 'utf8'))
  : { games: 0, month: null, bands: [0, 1200, 1600, 2000], positions: {} };
const ecoPath = existsSync('../backend/seeddata/openings/eco.json')
  ? '../backend/seeddata/openings/eco.json'
  : 'public/openings/eco.json';
const outPath = existsSync('../backend/seeddata/openings')
  ? '../backend/seeddata/openings/repertoires.json'
  : 'public/openings/repertoires.json';
const eco = new Map<string, string>(Object.entries(JSON.parse(readFileSync(ecoPath, 'utf8')) as Record<string, [string, string]>)
  .map(([fen, v]) => [epd(fen), v[1]]));

for (const o of OPENINGS) if (!source.some((r) => r.id === o.id)) source.push({ id: o.id, name: o.name, side: o.side, lines: o.lines.map((l) => l.moves) });

const TINTS = ['var(--coral-tint)', 'var(--sun-tint)', 'var(--cobalt-tint)', 'var(--teal-tint)', 'var(--berry-tint)', 'var(--violet-tint)', 'var(--good-tint)'];
const ESSENTIAL_SHARE = 0.8, ESSENTIAL_MIN = 5, ESSENTIAL_MAX = 30;

function epd(fen: string) { const p = fen.split(' '); return `${p[0]} ${p[1]} ${p[2]} -`; }
const posKey = (fen: string) => fen.split(' ').slice(0, 4).join(' ');
function hash(s: string) { let h = 0x811c9dc5; for (let i = 0; i < s.length; i++) { h ^= s.charCodeAt(i); h = Math.imul(h, 0x01000193); } return (h >>> 0).toString(36); }
const moveLabel = (ply: number, san: string) => `${Math.floor(ply / 2) + 1}${ply % 2 === 0 ? '.' : '...'}${san}`;
const total = (c: Counts | undefined) => Object.values(c ?? {}).reduce((a, r) => a + r.reduce((x, y) => x + y, 0), 0);
const sum = (r: number[] | undefined) => (r ?? []).reduce((x, y) => x + y, 0);

const out = [];
let tintI = 0;
for (const r of source) {
  const lines = r.lines.map((m) => m.split(' '));
  // Repertoire continuations at every opponent node: which moves lead on into some line
  const cont = new Map<string, Set<string>>();
  for (const l of lines) {
    const c = new Chess();
    for (const san of l) {
      if (c.turn() !== r.side) { const k = posKey(c.fen()); if (!cont.has(k)) cont.set(k, new Set()); cont.get(k)!.add(san); }
      c.move(san);
    }
  }
  const built = lines.map((l) => {
    const c = new Chess();
    let weight = 1;
    let name = '';
    for (const san of l) {
      if (c.turn() !== r.side) {
        const k = posKey(c.fen());
        const counts = stats.positions[k];
        const n = total(counts), kRep = cont.get(k)!.size;
        weight *= (sum(counts?.[san]) + 0.5) / (n + 0.5 * kRep);
      }
      c.move(san);
      name = eco.get(epd(c.fen())) ?? name;
    }
    const moves = l.join(' ');
    return { id: `${r.id}-${hash(moves)}`, name: name.includes(': ') ? name.slice(name.indexOf(': ') + 2) : name || r.name, moves, weight };
  });
  built.sort((a, b) => b.weight - a.weight);
  // Same name: tell them apart by the first move where they leave the earlier line
  const byName = new Map<string, typeof built>();
  for (const l of built) { const g = byName.get(l.name) ?? []; g.push(l); byName.set(l.name, g); }
  const divergence = (m: string[], other: string) => {
    const o = other.split(' ');
    let i = 0; while (i < m.length && m[i] === o[i]) i++;
    return moveLabel(i, m[Math.min(i, m.length - 1)]);
  };
  for (const g of byName.values()) if (g.length > 1) {
    const taken = new Map<string, string>([[g[0].name, g[0].moves]]);
    for (const l of g.slice(1)) {
      const m = l.moves.split(' ');
      let name = `${l.name} · ${divergence(m, g[0].moves)}`;
      // Still taken: add where it leaves the line holding that name
      for (let guard = 0; taken.has(name) && guard < 6; guard++) name = `${name}, ${divergence(m, taken.get(name)!)}`;
      l.name = name;
      taken.set(name, l.moves);
    }
  }
  const all = built.reduce((a, l) => a + l.weight, 0);
  let acc = 0, nEss = 0;
  for (const l of built) { if (acc >= ESSENTIAL_SHARE * all && nEss >= ESSENTIAL_MIN) break; acc += l.weight; nEss++; }
  nEss = Math.min(built.length, ESSENTIAL_MAX, Math.max(ESSENTIAL_MIN, nEss));
  // Key position: the moves every line shares, up to 8 plies
  let keyLen = 0;
  while (keyLen < 8 && lines.every((l) => l[keyLen] && l[keyLen] === lines[0][keyLen])) keyLen++;
  const replies: Record<string, (string | number)[][]> = {};
  for (const [k, sans] of cont) replies[k] = [...sans].map((san) => [san, ...(stats.positions[k]?.[san] ?? stats.bands.map(() => 0))]);
  out.push({
    id: r.id, name: r.name, side: r.side, tint: TINTS[tintI++ % TINTS.length], key: lines[0].slice(0, Math.max(1, keyLen)).join(' '),
    lines: built.map((l, i) => ({ id: l.id, name: l.name, moves: l.moves, weight: Number((l.weight / all).toPrecision(3)), essential: i < nEss })),
    replies,
  });
}
out.sort((a, b) => (a.side === b.side ? a.name.localeCompare(b.name) : a.side === 'w' ? -1 : 1));
const ids = new Set<string>();
for (const r of out) for (const l of r.lines) { if (ids.has(l.id)) throw new Error('duplicate id ' + l.id); ids.add(l.id); }
writeFileSync(outPath, JSON.stringify({ builtAt: new Date().toISOString(), stats: { games: stats.games, month: stats.month }, bands: stats.bands, repertoires: out }));
console.log(`${out.length} repertoires, ${ids.size} lines, stats from ${stats.games.toLocaleString()} games`);
for (const r of out) console.log(r.side, r.name.padEnd(26), String(r.lines.length).padStart(4), 'lines,', r.lines.filter((l) => l.essential).length, 'essential');
