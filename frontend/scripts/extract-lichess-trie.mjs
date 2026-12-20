#!/usr/bin/env node
/**
 * Clean-room Stage 1: Streams rated blitz/rapid/classical games from the Lichess Open Database
 * (database.lichess.org, CC0 1.0 Public Domain) and extracts an opening move-frequency trie
 * split by rating band [0, 1200, 1600, 2000], up to ply 18.
 *
 * Usage:
 *   node scripts/extract-lichess-trie.mjs --month 2026-11 --games 2000000 --out /tmp/lichess-trie.json
 *   node scripts/extract-lichess-trie.mjs --file local.pgn.zst --games 2000000 --out /tmp/lichess-trie.json
 */
import { spawn } from 'node:child_process';
import { createInterface } from 'node:readline';
import { writeFileSync } from 'node:fs';
import { resolve } from 'node:path';

const args = Object.fromEntries(
  process.argv.slice(2).reduce((acc, a, i, all) => {
    if (a.startsWith('--')) acc.push([a.slice(2), all[i + 1]]);
    return acc;
  }, []),
);

const MONTH = args.month ?? '2026-11';
const TARGET = Number(args.games ?? 2000000);
const MAX_PLY = Number(args.plies ?? 18);
const OUT = resolve(args.out ?? 'scripts/data/lichess-trie.json');
const SPEEDS = new Set(['blitz', 'rapid', 'classical']);
const BANDS = [0, 1200, 1600, 2000];

const bandOf = (elo) => {
  let b = 0;
  for (let i = 0; i < BANDS.length; i++) if (elo >= BANDS[i]) b = i;
  return b;
};

function speedOf(tc) {
  if (!tc || tc === '-') return 'correspondence';
  const [base, inc] = tc.split('+').map(Number);
  const est = base + 40 * (inc || 0);
  return est < 30 ? 'ultrabullet' : est < 180 ? 'bullet' : est < 480 ? 'blitz' : est < 1500 ? 'rapid' : 'classical';
}

// Fast SAN extraction for the first MAX_PLY half-moves without constructing Chess instances.
function extractFirstMoves(movetext, maxPly) {
  const out = [];
  let inBrace = 0;
  let inParen = 0;
  let i = 0;
  const n = movetext.length;
  while (i < n && out.length < maxPly) {
    const ch = movetext.charCodeAt(i);
    if (ch === 123) { inBrace++; i++; continue; } // {
    if (ch === 125) { if (inBrace > 0) inBrace--; i++; continue; } // }
    if (inBrace > 0) { i++; continue; }
    if (ch === 40) { inParen++; i++; continue; } // (
    if (ch === 41) { if (inParen > 0) inParen--; i++; continue; } // )
    if (inParen > 0) { i++; continue; }
    if (ch <= 32) { i++; continue; }
    let j = i;
    while (j < n) {
      const c = movetext.charCodeAt(j);
      if (c <= 32 || c === 123 || c === 40 || c === 41 || c === 125) break;
      j++;
    }
    let tok = movetext.slice(i, j);
    i = j;
    if (tok.startsWith('$')) continue;
    if (tok === '1-0' || tok === '0-1' || tok === '1/2-1/2' || tok === '*') break;
    // Strip leading move numbers like "1." or "12..."
    if (tok.charCodeAt(0) >= 48 && tok.charCodeAt(0) <= 57) {
      const dot = tok.lastIndexOf('.');
      if (dot < 0) continue;
      tok = tok.slice(dot + 1);
      if (!tok) continue;
    }
    // Strip trailing annotations (!, ?)
    while (tok.length > 0) {
      const last = tok.charCodeAt(tok.length - 1);
      if (last === 33 || last === 63) tok = tok.slice(0, -1);
      else break;
    }
    if (tok) out.push(tok);
  }
  return out;
}

// Pin all opening root prefixes so even rare/deep gambit roots (e.g. Traxler, Sicilian Four Knights)
// always expand from the very first matching game.
const PINNED_ROOTS = [
  'c4', 'd4', 'e4', 'Nf3', 'b3', 'f4',
  'e4 c5 c3', 'e4 c5 Nc3', 'e4 c5 d4 cxd4 c3', 'e4 c5 Nf3 d6 Bb5+', 'e4 c5 Nf3 a6',
  'e4 c5 Nf3 e6 d4 cxd4 Nxd4 Nf6 Nc3 Nc6', 'e4 c5 Nf3 e6 d4 cxd4 Nxd4 a6',
  'e4 c5 Nf3 Nc6 Bb5', 'e4 c5 b3', 'e4 c5 Nf3 d6', 'e4 c5 Nf3 Nc6',
  'e4 e5 d4 exd4 Qxd4', 'e4 e5 Nf3 Nc6 Bc4 Bc5 b4', 'e4 e5 Nf3 Nc6 Nc3 Nf6 a3',
  'e4 e5 Nf3 Nc6 Bc4', 'e4 e5 Nf3 Nc6 d4 exd4 c3', 'e4 e5 f4', 'e4 e5 Nf3 Nc6 Bb5',
  'e4 e5 Nf3 Nc6 d4 exd4 Bc4', 'e4 e5 Nf3 Nc6 Nc3 Nf6 Bb5', 'e4 e5 Nc3 Nf6 f4',
  'e4 e5 Nc3', 'e4 e5 Nf3 Nf6', 'e4 e5 Nf3 Nc6 Bc4 Nf6 Ng5 Bc5',
  'e4 e5 Nf3 Nc6 d4', 'e4 e5 Nf3 Nc6 c3', 'e4 e5 d4 exd4 c3', 'e4 e5 Nf3 Nc6 Bb5 f5', 'e4 e5 Nf3 f5',
  'e4 c6 d4 d5 e5', 'e4 c6 d4 d5 exd5', 'e4 c6 Bc4', 'e4 c6',
  'e4 e6 d4 d5 Nc3', 'e4 e6 b3', 'e4 e6',
  'e4 d5 exd5', 'e4 d5 exd5 Qxd5 Nc3 Qd6', 'e4 d5 exd5 Nf6',
  'e4 Nf6',
  'd4 d5 c4 e6 Nf3 Nf6 g3', 'd4 d5 Nc3 Nf6 Bf4', 'd4 d5 Bf4', 'd4 Nf6 Bg5',
  'd4 d5 Nf3 Nf6 e3', 'd4 Nf6 c4 c5 d5 e6', 'd4 Nf6 Bf4 c5', 'd4 Nf6 c4 e5',
  'd4 Nf6 c4 g6 Nc3 d5', 'd4 Nf6 c4 g6 Nc3 Bg7', 'd4 d5 c4 dxc4', 'd4 d5 c4 e6',
  'd4 d5 c4 e6 Nc3 c5', 'd4 d5 c4 e5', 'd4 e5', 'd4 f5 c4 Nf6', 'd4 f5',
  // Modern viral & sharp gambits
  'e4 c6 d4 d5 Nc3 dxe4 Nxe4 Nf6 Ng5 h6 Nxf7 Kxf7',
  'e4 c6 d4 d5 Nd2 dxe4 Nxe4 Bf5 Ng5 Bg6 N1f3 h6 Ne6',
  'e4 c6 d4 d5 f3',
  'e4 e5 Nf3 Nf6 Nxe5 Nc6 Nxc6 dxc6',
  'e4 e5 Nf3 Nc6 Nc3 Nf6 Nxe5 Nxe5 d4',
  'e4 e5 Nf3 Nc6 Bc4 Nf6 d4 exd4 O-O Nxe4 Nc3',
  'e4 e5 Nf3 Nc6 Bc4 Nf6 Ng5 d5 exd5 Nxd5 Nxf7 Kxf7',
  'e4 d5 Nf3 dxe4 Ng5',
  'e4 e5 Nf3 Nc6 Bc4 f5',
  'd4 Nf6 c4 c5 d5 b5',
  'e4 e5 Nf3 Nc6 Bc4 Nf6 Ng5 d5 exd5 Na5',
];

function makeNode(pinned = false) {
  return { t: 0, p: pinned, c: Object.create(null) }; // t=total games, p=pinned, c=children: san -> { b: [b0,b1,b2,b3], n: node }
}

const root = makeNode(true);
for (const line of PINNED_ROOTS) {
  let cur = root;
  for (const san of line.split(' ')) {
    let edge = cur.c[san];
    if (!edge) {
      edge = { b: [0, 0, 0, 0], n: makeNode(true) };
      cur.c[san] = edge;
    } else {
      edge.n.p = true;
    }
    cur = edge.n;
  }
}

function minParentForDepth(depth) {
  if (depth <= 4) return 0;
  if (depth <= 7) return 3;
  if (depth <= 11) return 6;
  if (depth <= 14) return 10;
  return 15;
}

let nodeCount = 1;
const MAX_NODES = 350000;

function addGame(moves, wElo, bElo) {
  let cur = root;
  cur.t++;
  const len = Math.min(moves.length, MAX_PLY);
  for (let i = 0; i < len; i++) {
    const san = moves[i];
    const band = bandOf(i % 2 === 0 ? wElo : bElo);
    let edge = cur.c[san];
    if (!edge) {
      if (!cur.p && (nodeCount >= MAX_NODES || cur.t < minParentForDepth(i))) break;
      edge = { b: [0, 0, 0, 0], n: makeNode(false) };
      cur.c[san] = edge;
      nodeCount++;
    }
    edge.b[band]++;
    edge.n.t++;
    cur = edge.n;
  }
}

// Compact serialization: drop low-count unpinned leaves (< minGames) to keep file small and clean.
function serialize(node, depth = 0) {
  const out = {};
  for (const [san, edge] of Object.entries(node.c)) {
    const sum = edge.b[0] + edge.b[1] + edge.b[2] + edge.b[3];
    if (!edge.n.p && sum < (depth < 6 ? 2 : 3)) continue;
    const child = depth + 1 < MAX_PLY ? serialize(edge.n, depth + 1) : {};
    const hasChild = Object.keys(child).length > 0;
    out[san] = hasChild ? [edge.b, child] : [edge.b];
  }
  return out;
}

function openInput() {
  if (args.file) {
    return args.file.endsWith('.zst')
      ? spawn('zstdcat', [args.file], { stdio: ['ignore', 'pipe', 'inherit'] })
      : spawn('cat', [args.file], { stdio: ['ignore', 'pipe', 'inherit'] });
  }
  const url = `https://database.lichess.org/standard/lichess_db_standard_rated_${MONTH}.pgn.zst`;
  console.log(`Streaming ${url} (target ${TARGET.toLocaleString()} rated games, maxPly=${MAX_PLY})`);
  return spawn('sh', ['-c', `curl -sSfL '${url}' | zstd -dc`], { stdio: ['ignore', 'pipe', 'inherit'], detached: true });
}

const child = openInput();
const rl = createInterface({ input: child.stdout, crlfDelay: Infinity });

let headers = {};
let scanned = 0;
let kept = 0;
let done = false;
const started = Date.now();

const progress = setInterval(() => {
  const s = Math.round((Date.now() - started) / 1000);
  console.log(`${s}s  scanned ${scanned.toLocaleString()}  kept ${kept.toLocaleString()}/${TARGET.toLocaleString()}  nodes ${nodeCount.toLocaleString()}`);
}, 10000);

function stop() {
  if (done) return;
  done = true;
  rl.close();
  try { process.kill(-child.pid, 'SIGTERM'); } catch { child.kill('SIGTERM'); }
}

rl.on('line', (line) => {
  if (done) return;
  if (line.length === 0) return;
  if (line.charCodeAt(0) === 91) {
    const sp = line.indexOf(' ');
    if (sp > 1) {
      const name = line.slice(1, sp);
      if (name === 'WhiteElo' || name === 'BlackElo' || name === 'TimeControl' || name === 'Variant' || name === 'FEN') {
        headers[name] = line.slice(sp + 2, line.length - 2);
      }
    }
    return;
  }
  scanned++;
  const h = headers;
  headers = {};
  if (h.Variant && h.Variant !== 'Standard') return;
  if (h.FEN) return;
  if (!SPEEDS.has(speedOf(h.TimeControl))) return;
  const w = Number(h.WhiteElo);
  const b = Number(h.BlackElo);
  if (!w || !b) return;
  const moves = extractFirstMoves(line, MAX_PLY);
  if (moves.length >= 2) {
    addGame(moves, w, b);
    kept++;
    if (kept >= TARGET) stop();
  }
});

rl.on('close', () => {
  clearInterval(progress);
  const trie = serialize(root, 0);
  const payload = {
    source: 'Lichess open database (CC0 1.0)',
    month: args.file ? null : MONTH,
    games: kept,
    bands: BANDS,
    maxPly: MAX_PLY,
    builtAt: new Date().toISOString(),
    trie,
  };
  writeFileSync(OUT, JSON.stringify(payload));
  const elapsed = ((Date.now() - started) / 1000).toFixed(1);
  console.log(`Done in ${elapsed}s: kept ${kept.toLocaleString()} games, wrote ${OUT}`);
  process.exit(0);
});
