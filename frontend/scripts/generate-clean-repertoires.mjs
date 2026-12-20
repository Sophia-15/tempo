#!/usr/bin/env node
/**
 * Clean-room Stage 2: Generates opening repertoires purely from:
 *   1. Lichess Open Database (CC0 1.0) human opponent move frequencies (from extract-lichess-trie.mjs)
 *   2. Stockfish 19 Lite (GPLv3) engine evaluations (MultiPV 3)
 *   3. Standard public chess opening prefixes (ECO)
 *
 * Supports two complementary co-existing tracks:
 *   --mode practical  (default) Club-to-expert human replies (1200-2000+), common traps, ~7-8 moves deep
 *   --mode theory     Deep master/engine critical lines (2000+ & Stockfish-filtered opponent replies), ~10-11 moves deep
 *
 * Usage:
 *   node scripts/generate-clean-repertoires.mjs --mode practical --trie /path/to/lichess-trie.json --write
 *   node scripts/generate-clean-repertoires.mjs --mode theory --trie /path/to/lichess-trie.json --write
 *   node scripts/generate-clean-repertoires.mjs --mode theory --trie /path/to/lichess-trie.json --only vienna-gambit
 */
import { spawn } from 'node:child_process';
import { existsSync, readFileSync, writeFileSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { Chess } from 'chess.js';

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..');
const args = Object.fromEntries(
  process.argv.slice(2).reduce((acc, a, i, all) => {
    if (a.startsWith('--')) {
      const next = all[i + 1];
      acc.push([a.slice(2), !next || next.startsWith('--') ? 'true' : next]);
    }
    return acc;
  }, []),
);

const MODE = args.mode === 'theory' ? 'theory' : 'practical';
const USE_MASTERS = args.masters === 'true';
const MASTERS_CACHE_PATH = args.mastersCache ? resolve(args.mastersCache) : null;
const THEORY_SUFFIX = '--theory';
const TRIE_PATH = resolve(args.trie ?? join(ROOT, 'scripts/data/lichess-trie.json'));
const CACHE_PATH = args.cache ? resolve(args.cache) : null;
const DEPTH = Number(args.depth ?? 11);
const OPP_DEPTH = Number(args.oppDepth ?? Math.max(9, DEPTH - 1));
const WORKERS = Number(args.workers ?? 7);
const ONLY = args.only ? new Set(args.only.split(',').map((s) => s.trim()).filter(Boolean)) : null;
const WRITE = args.write === 'true';

const SF_SCRIPT = join(ROOT, 'node_modules/stockfish/bin/stockfish-19-lite-single.js');
const posKey = (fen) => fen.split(' ').slice(0, 4).join(' ');

// ---------------------------------------------------------------------------
// Clean-room opening definitions (standard public ECO roots + identity moves)
// First 46: core openings (used in both practical & theory modes).
// Remaining 29: additional openings (theory mode creates <id>--theory companions).
// ---------------------------------------------------------------------------
const CORE_SPECS = [
  // ---- White (27) ----
  {
    id: 'english', name: 'English Opening', side: 'w',
    roots: ['c4'],
    forced: { 'c4 e5': 'Nc3', 'c4 Nf6': 'Nc3', 'c4 c5': 'Nc3', 'c4 e6': 'Nc3' },
    maxLines: 28, maxPly: 15, theoryLines: 16, theoryPly: 21,
  },
  {
    id: 'd4-c4', name: '1.d4 and 2.c4', side: 'w',
    roots: ['d4'],
    forced: {
      'd4 d5': 'c4', 'd4 Nf6': 'c4', 'd4 e6': 'c4',
      'd4 f5': 'c4', 'd4 d6': 'c4', 'd4 g6': 'c4', 'd4 c5': 'd5',
    },
    maxLines: 28, maxPly: 15, theoryLines: 16, theoryPly: 21,
  },
  { id: 'alapin', name: 'Alapin Sicilian', side: 'w', roots: ['e4 c5 c3'], maxLines: 26, maxPly: 15, theoryLines: 15, theoryPly: 21 },
  { id: 'catalan', name: 'Catalan', side: 'w', roots: ['d4 d5 c4 e6 Nf3 Nf6 g3'], maxLines: 22, maxPly: 17, theoryLines: 14, theoryPly: 21 },
  { id: 'center-game', name: 'Center Game', side: 'w', roots: ['e4 e5 d4 exd4 Qxd4'], maxLines: 22, maxPly: 15, theoryLines: 12, theoryPly: 19 },
  { id: 'vs-caro-kann', name: 'Against the Caro-Kann', side: 'w', roots: ['e4 c6 d4 d5 e5'], maxLines: 24, maxPly: 15, theoryLines: 14, theoryPly: 21 },
  { id: 'vs-french', name: 'Against the French', side: 'w', roots: ['e4 e6 d4 d5 Nc3'], maxLines: 24, maxPly: 15, theoryLines: 14, theoryPly: 21 },
  { id: 'vs-scandinavian', name: 'Against the Scandinavian', side: 'w', roots: ['e4 d5 exd5'], maxLines: 26, maxPly: 15, theoryLines: 14, theoryPly: 19 },
  { id: 'evans', name: 'Evans Gambit', side: 'w', roots: ['e4 e5 Nf3 Nc6 Bc4 Bc5 b4'], maxLines: 22, maxPly: 17, theoryLines: 12, theoryPly: 21 },
  { id: 'four-knights-a3', name: 'Four Knights: 4.a3', side: 'w', roots: ['e4 e5 Nf3 Nc6 Nc3 Nf6 a3'], maxLines: 20, maxPly: 17, theoryLines: 12, theoryPly: 21 },
  {
    id: 'italian', name: 'Italian Game', side: 'w',
    roots: ['e4 e5 Nf3 Nc6 Bc4'],
    avoid: { 'e4 e5 Nf3 Nc6 Bc4 Bc5': ['b4'] },
    maxLines: 30, maxPly: 15, theoryLines: 18, theoryPly: 21,
  },
  {
    id: 'grand-prix', name: 'Grand Prix Attack', side: 'w',
    roots: ['e4 c5 Nc3'],
    forced: {
      'e4 c5 Nc3 Nc6': 'f4', 'e4 c5 Nc3 d6': 'f4',
      'e4 c5 Nc3 e6': 'f4', 'e4 c5 Nc3 g6': 'f4', 'e4 c5 Nc3 a6': 'f4',
    },
    maxLines: 24, maxPly: 15, theoryLines: 14, theoryPly: 19,
  },
  { id: 'goring', name: 'Göring Gambit', side: 'w', roots: ['e4 e5 Nf3 Nc6 d4 exd4 c3'], maxLines: 20, maxPly: 17, theoryLines: 12, theoryPly: 21 },
  { id: 'jobava', name: 'Jobava London', side: 'w', roots: ['d4 d5 Nc3 Nf6 Bf4'], maxLines: 22, maxPly: 15, theoryLines: 14, theoryPly: 19 },
  { id: 'kings-gambit', name: 'King’s Gambit', side: 'w', roots: ['e4 e5 f4'], maxLines: 26, maxPly: 15, theoryLines: 14, theoryPly: 21 },
  { id: 'london', name: 'London System', side: 'w', roots: ['d4 d5 Bf4'], maxLines: 26, maxPly: 15, theoryLines: 16, theoryPly: 21 },
  { id: 'moscow', name: 'Moscow Variation', side: 'w', roots: ['e4 c5 Nf3 d6 Bb5+'], maxLines: 18, maxPly: 15, theoryLines: 12, theoryPly: 21 },
  {
    id: 'nimzo-larsen', name: 'Nimzo-Larsen Attack', side: 'w',
    roots: ['b3'],
    forced: {
      'b3 e5': 'Bb2', 'b3 d5': 'Bb2', 'b3 Nf6': 'Bb2',
      'b3 c5': 'Bb2', 'b3 g6': 'Bb2', 'b3 e6': 'Bb2',
    },
    maxLines: 24, maxPly: 15, theoryLines: 14, theoryPly: 19,
  },
  { id: 'ruy-lopez', name: 'Ruy Lopez', side: 'w', roots: ['e4 e5 Nf3 Nc6 Bb5'], maxLines: 30, maxPly: 17, theoryLines: 18, theoryPly: 21 },
  {
    id: 'reti', name: 'Réti Opening', side: 'w',
    roots: ['Nf3'],
    forced: {
      'Nf3 d5': 'g3', 'Nf3 Nf6': 'g3', 'Nf3 c5': 'g3',
      'Nf3 Nc6': 'g3', 'Nf3 e6': 'g3',
    },
    maxLines: 24, maxPly: 15, theoryLines: 14, theoryPly: 19,
  },
  { id: 'scotch-gambit', name: 'Scotch Gambit', side: 'w', roots: ['e4 e5 Nf3 Nc6 d4 exd4 Bc4'], maxLines: 22, maxPly: 17, theoryLines: 14, theoryPly: 21 },
  { id: 'smith-morra', name: 'Smith-Morra Gambit', side: 'w', roots: ['e4 c5 d4 cxd4 c3'], maxLines: 24, maxPly: 15, theoryLines: 14, theoryPly: 21 },
  { id: 'spanish-four-knights', name: 'Spanish Four Knights', side: 'w', roots: ['e4 e5 Nf3 Nc6 Nc3 Nf6 Bb5'], maxLines: 24, maxPly: 17, theoryLines: 14, theoryPly: 21 },
  { id: 'trompowsky', name: 'Trompowsky Attack', side: 'w', roots: ['d4 Nf6 Bg5'], maxLines: 24, maxPly: 15, theoryLines: 14, theoryPly: 19 },
  { id: 'vienna-gambit', name: 'Vienna Gambit', side: 'w', roots: ['e4 e5 Nc3 Nf6 f4'], maxLines: 28, maxPly: 15, theoryLines: 16, theoryPly: 21 },
  {
    id: 'vienna-game', name: 'Vienna Game', side: 'w',
    roots: ['e4 e5 Nc3'],
    forced: { 'e4 e5 Nc3 Nf6': 'Bc4', 'e4 e5 Nc3 Nc6': 'Bc4', 'e4 e5 Nc3 d6': 'Bc4', 'e4 e5 Nc3 Bc5': 'Nf3' },
    avoid: { 'e4 e5 Nc3 Nf6': ['f4'] },
    maxLines: 26, maxPly: 15, theoryLines: 14, theoryPly: 21,
  },
  { id: 'zukertort', name: 'Zukertort System', side: 'w', roots: ['d4 d5 Nf3 Nf6 e3'], maxLines: 22, maxPly: 15, theoryLines: 12, theoryPly: 19 },

  // ---- Black (19) ----
  {
    id: 'e5', name: 'Open Games: 1...e5', side: 'b',
    roots: ['e4 e5'],
    forced: { 'e4 e5 Nf3': 'Nc6', 'e4 e5 Bc4': 'Nf6', 'e4 e5 Nc3': 'Nf6', 'e4 e5 d4': 'exd4', 'e4 e5 f4': 'd5' },
    maxLines: 30, maxPly: 16, theoryLines: 18, theoryPly: 22,
  },
  { id: 'alekhine', name: 'Alekhine Defense', side: 'b', roots: ['e4 Nf6'], maxLines: 26, maxPly: 16, theoryLines: 14, theoryPly: 20 },
  { id: 'benoni', name: 'Benoni Defense', side: 'b', roots: ['d4 Nf6 c4 c5 d5 e6'], maxLines: 22, maxPly: 16, theoryLines: 12, theoryPly: 20 },
  {
    id: 'caro-kann', name: 'Caro-Kann', side: 'b',
    roots: ['e4 c6'],
    forced: {
      'e4 c6 d4': 'd5',
      'e4 c6 d4 d5 e5': 'c5',
      'e4 c6 d4 d5 Nc3 dxe4 Nxe4': 'Nf6',
      'e4 c6 d4 d5 Nd2 dxe4 Nxe4': 'Nf6',
    },
    maxLines: 28, maxPly: 16, theoryLines: 16, theoryPly: 22,
  },
  { id: 'vs-london', name: 'Against the London', side: 'b', roots: ['d4 Nf6 Bf4 c5'], maxLines: 22, maxPly: 16, theoryLines: 12, theoryPly: 20 },
  {
    id: 'vs-vienna', name: 'Against the Vienna', side: 'b',
    roots: ['e4 e5 Nc3 Nf6'],
    forced: { 'e4 e5 Nc3 Nf6 f4': 'd5' },
    maxLines: 22, maxPly: 16, theoryLines: 14, theoryPly: 20,
  },
  { id: 'budapest', name: 'Budapest Gambit', side: 'b', roots: ['d4 Nf6 c4 e5'], maxLines: 22, maxPly: 16, theoryLines: 12, theoryPly: 20 },
  {
    id: 'french', name: 'French Defense', side: 'b',
    roots: ['e4 e6'],
    forced: { 'e4 e6 d4': 'd5' },
    maxLines: 28, maxPly: 16, theoryLines: 16, theoryPly: 22,
  },
  { id: 'grunfeld', name: 'Grünfeld Defense', side: 'b', roots: ['d4 Nf6 c4 g6 Nc3 d5'], maxLines: 22, maxPly: 16, theoryLines: 14, theoryPly: 22 },
  { id: 'kings-indian', name: 'King’s Indian Defense', side: 'b', roots: ['d4 Nf6 c4 g6 Nc3 Bg7'], maxLines: 26, maxPly: 16, theoryLines: 16, theoryPly: 22 },
  { id: 'okelly', name: 'O’Kelly Sicilian', side: 'b', roots: ['e4 c5 Nf3 a6'], maxLines: 22, maxPly: 16, theoryLines: 12, theoryPly: 20 },
  { id: 'petroff', name: 'Petroff Defense', side: 'b', roots: ['e4 e5 Nf3 Nf6'], maxLines: 26, maxPly: 16, theoryLines: 14, theoryPly: 22 },
  { id: 'qga', name: 'Queen’s Gambit Accepted', side: 'b', roots: ['d4 d5 c4 dxc4'], maxLines: 22, maxPly: 16, theoryLines: 14, theoryPly: 20 },
  {
    id: 'qgd', name: 'Queen’s Gambit Declined', side: 'b',
    roots: ['d4 d5 c4 e6'],
    avoid: { 'd4 d5 c4 e6 Nc3': ['c5'], 'd4 d5 c4 e6 Nf3': ['c5'] },
    maxLines: 26, maxPly: 16, theoryLines: 16, theoryPly: 22,
  },
  { id: 'scandinavian', name: 'Scandinavian Defense', side: 'b', roots: ['e4 d5 exd5 Qxd5 Nc3 Qd6'], maxLines: 22, maxPly: 16, theoryLines: 12, theoryPly: 20 },
  { id: 'sicilian-four-knights', name: 'Sicilian Four Knights', side: 'b', roots: ['e4 c5 Nf3 e6 d4 cxd4 Nxd4 Nf6 Nc3 Nc6'], maxLines: 20, maxPly: 18, theoryLines: 12, theoryPly: 22 },
  { id: 'kan', name: 'Sicilian Kan', side: 'b', roots: ['e4 c5 Nf3 e6 d4 cxd4 Nxd4 a6'], maxLines: 22, maxPly: 18, theoryLines: 14, theoryPly: 22 },
  { id: 'tarrasch', name: 'Tarrasch Defense', side: 'b', roots: ['d4 d5 c4 e6 Nc3 c5'], maxLines: 20, maxPly: 16, theoryLines: 12, theoryPly: 20 },
  { id: 'traxler', name: 'Traxler Counterattack', side: 'b', roots: ['e4 e5 Nf3 Nc6 Bc4 Nf6 Ng5 Bc5'], maxLines: 18, maxPly: 18, theoryLines: 10, theoryPly: 22 },

  // ---- Modern Viral & Sharp Gambits (10) ----
  { id: 'alien-gambit', name: 'Alien Gambit', side: 'w', roots: ['e4 c6 d4 d5 Nc3 dxe4 Nxe4 Nf6 Ng5 h6 Nxf7 Kxf7'], maxLines: 16, maxPly: 19, theoryLines: 10, theoryPly: 23 },
  { id: 'martian-gambit', name: 'Martian Gambit', side: 'w', roots: ['e4 c6 d4 d5 Nd2 dxe4 Nxe4 Bf5 Ng5 Bg6 N1f3 h6 Ne6'], maxLines: 14, maxPly: 21, theoryLines: 10, theoryPly: 25 },
  { id: 'caro-kann-fantasy', name: 'Caro-Kann: Fantasy Variation', side: 'w', roots: ['e4 c6 d4 d5 f3'], maxLines: 20, maxPly: 15, theoryLines: 12, theoryPly: 21 },
  { id: 'stafford-gambit', name: 'Stafford Gambit', side: 'b', roots: ['e4 e5 Nf3 Nf6 Nxe5 Nc6 Nxc6 dxc6'], maxLines: 20, maxPly: 16, theoryLines: 12, theoryPly: 20 },
  { id: 'halloween-gambit', name: 'Halloween Gambit', side: 'w', roots: ['e4 e5 Nf3 Nc6 Nc3 Nf6 Nxe5 Nxe5 d4'], maxLines: 18, maxPly: 17, theoryLines: 10, theoryPly: 21 },
  { id: 'nakhmanson-gambit', name: 'Nakhmanson Gambit', side: 'w', roots: ['e4 e5 Nf3 Nc6 Bc4 Nf6 d4 exd4 O-O Nxe4 Nc3'], maxLines: 16, maxPly: 19, theoryLines: 10, theoryPly: 23 },
  { id: 'fried-liver', name: 'Fried Liver Attack', side: 'w', roots: ['e4 e5 Nf3 Nc6 Bc4 Nf6 Ng5 d5 exd5 Nxd5 Nxf7 Kxf7'], maxLines: 16, maxPly: 19, theoryLines: 10, theoryPly: 23 },
  { id: 'tennison-gambit', name: 'Tennison Gambit', side: 'w', roots: ['e4 d5 Nf3 dxe4 Ng5'], maxLines: 18, maxPly: 15, theoryLines: 10, theoryPly: 19 },
  { id: 'rousseau-gambit', name: 'Rousseau Gambit', side: 'b', roots: ['e4 e5 Nf3 Nc6 Bc4 f5'], maxLines: 18, maxPly: 16, theoryLines: 10, theoryPly: 20 },
  { id: 'benko-gambit', name: 'Benko Gambit', side: 'b', roots: ['d4 Nf6 c4 c5 d5 b5'], maxLines: 20, maxPly: 16, theoryLines: 12, theoryPly: 22 },

  // ---- Refutations: Fighting Against Modern Gambits (8) ----
  { id: 'vs-alien-gambit', name: 'Against the Alien Gambit', side: 'b', roots: ['e4 c6 d4 d5 Nc3 dxe4 Nxe4 Nf6 Ng5 h6 Nxf7 Kxf7'], maxLines: 14, maxPly: 20, theoryLines: 10, theoryPly: 24 },
  { id: 'vs-martian-gambit', name: 'Against the Martian Gambit', side: 'b', roots: ['e4 c6 d4 d5 Nd2 dxe4 Nxe4 Bf5 Ng5 Bg6 N1f3 h6 Ne6'], maxLines: 12, maxPly: 22, theoryLines: 10, theoryPly: 26 },
  { id: 'vs-fried-liver', name: 'Against the Fried Liver (5...Na5)', side: 'b', roots: ['e4 e5 Nf3 Nc6 Bc4 Nf6 Ng5 d5 exd5 Na5'], maxLines: 18, maxPly: 18, theoryLines: 12, theoryPly: 22 },
  { id: 'vs-nakhmanson-gambit', name: 'Against the Nakhmanson Gambit', side: 'b', roots: ['e4 e5 Nf3 Nc6 Bc4 Nf6 d4 exd4 O-O Nxe4 Nc3'], maxLines: 14, maxPly: 20, theoryLines: 10, theoryPly: 24 },
  { id: 'vs-halloween-gambit', name: 'Against the Halloween Gambit', side: 'b', roots: ['e4 e5 Nf3 Nc6 Nc3 Nf6 Nxe5 Nxe5 d4'], maxLines: 16, maxPly: 18, theoryLines: 10, theoryPly: 22 },
  { id: 'vs-tennison-gambit', name: 'Against the Tennison Gambit', side: 'b', roots: ['e4 d5 Nf3 dxe4 Ng5'], maxLines: 16, maxPly: 16, theoryLines: 10, theoryPly: 20 },
  { id: 'vs-stafford-gambit', name: 'Against the Stafford Gambit', side: 'w', roots: ['e4 e5 Nf3 Nf6 Nxe5 Nc6 Nxc6 dxc6'], maxLines: 18, maxPly: 17, theoryLines: 12, theoryPly: 21 },
  { id: 'vs-rousseau-gambit', name: 'Against the Rousseau Gambit', side: 'w', roots: ['e4 e5 Nf3 Nc6 Bc4 f5'], maxLines: 16, maxPly: 15, theoryLines: 10, theoryPly: 19 },
];

// Additional 29 openings (theory companions so every official opening in Tempo has both Practical & Theoretical)
const EXTRA_THEORY_SPECS = [
  { id: 'rossolimo', name: 'Rossolimo Variation', side: 'w', roots: ['e4 c5 Nf3 Nc6 Bb5'], theoryLines: 12, theoryPly: 21 },
  { id: 'scotch', name: 'Scotch Game', side: 'w', roots: ['e4 e5 Nf3 Nc6 d4 exd4 Nxd4'], theoryLines: 14, theoryPly: 21 },
  { id: 'ponziani', name: 'Ponziani Opening', side: 'w', roots: ['e4 e5 Nf3 Nc6 c3'], theoryLines: 12, theoryPly: 19 },
  { id: 'danish-gambit', name: 'Danish Gambit', side: 'w', roots: ['e4 e5 d4 exd4 c3 dxc3 Bc4'], theoryLines: 10, theoryPly: 21 },
  { id: 'kings-knight', name: 'King’s Knight Opening', side: 'w', roots: ['e4 e5 Nf3'], theoryLines: 14, theoryPly: 19 },
  { id: 'exchange-caro-kann', name: 'Caro-Kann: Exchange Variation', side: 'w', roots: ['e4 c6 d4 d5 exd5 cxd5'], theoryLines: 12, theoryPly: 21 },
  { id: 'hillbilly-attack', name: 'Caro-Kann: Hillbilly Attack', side: 'w', roots: ['e4 c6 Bc4 d5 Bb3'], theoryLines: 10, theoryPly: 19 },
  { id: 'sicilian-snyder', name: 'Sicilian Defense: Snyder Variation', side: 'w', roots: ['e4 c5 b3'], theoryLines: 10, theoryPly: 19 },
  { id: 'french-b3', name: 'French Defense: 2.b3', side: 'w', roots: ['e4 e6 b3 d5 Bb2'], theoryLines: 10, theoryPly: 19 },
  { id: 'bird', name: 'Bird’s Opening', side: 'w', roots: ['f4'], theoryLines: 12, theoryPly: 19 },
  {
    id: 'caro-kann-classical', name: 'Caro-Kann: Classical Variation', side: 'b',
    roots: ['e4 c6 d4 d5'],
    forced: { 'e4 c6 d4 d5 e5': 'Bf5', 'e4 c6 d4 d5 Nc3 dxe4 Nxe4': 'Bf5', 'e4 c6 d4 d5 Nd2 dxe4 Nxe4': 'Bf5' },
    theoryLines: 14, theoryPly: 22,
  },
  { id: 'sicilian-dragon', name: 'Sicilian Dragon', side: 'b', roots: ['e4 c5 Nf3 d6 d4 cxd4 Nxd4 Nf6 Nc3 g6'], theoryLines: 14, theoryPly: 22 },
  { id: 'kalashnikov', name: 'Kalashnikov Sicilian', side: 'b', roots: ['e4 c5 Nf3 Nc6 d4 cxd4 Nxd4 e5'], theoryLines: 12, theoryPly: 22 },
  { id: 'anti-sicilians-black', name: 'Against Anti-Sicilians', side: 'b', roots: ['e4 c5'], avoid: { 'e4 c5 Nf3': ['d6', 'e6', 'Nc6'] }, theoryLines: 14, theoryPly: 20 },
  { id: 'scandinavian-qa5', name: 'Scandinavian Defense: 3...Qa5', side: 'b', roots: ['e4 d5 exd5 Qxd5 Nc3 Qa5'], theoryLines: 12, theoryPly: 20 },
  { id: 'portuguese-gambit', name: 'Portuguese Gambit', side: 'b', roots: ['e4 d5 exd5 Nf6 d4 Bg4'], theoryLines: 10, theoryPly: 20 },
  { id: 'jaenisch-gambit', name: 'Ruy Lopez: Schliemann Defense', side: 'b', roots: ['e4 e5 Nf3 Nc6 Bb5 f5'], theoryLines: 12, theoryPly: 22 },
  { id: 'latvian-gambit', name: 'Latvian Gambit', side: 'b', roots: ['e4 e5 Nf3 f5'], theoryLines: 10, theoryPly: 20 },
  { id: 'modern-defense', name: 'Modern Defense', side: 'b', roots: ['e4 g6 d4 Bg7'], theoryLines: 14, theoryPly: 20 },
  { id: 'owen-defense', name: 'Owen’s Defense', side: 'b', roots: ['e4 b6 d4 Bb7'], theoryLines: 12, theoryPly: 20 },
  { id: 'qgd-janowski', name: 'Queen’s Gambit Declined: Janowski', side: 'b', roots: ['d4 d5 c4 e6 Nc3 a6'], theoryLines: 12, theoryPly: 20 },
  { id: 'albin-countergambit', name: 'Albin Countergambit', side: 'b', roots: ['d4 d5 c4 e5 dxe5 d4'], theoryLines: 10, theoryPly: 20 },
  { id: 'czech-benoni', name: 'Czech Benoni Defense', side: 'b', roots: ['d4 Nf6 c4 c5 d5 e5'], theoryLines: 10, theoryPly: 20 },
  { id: 'englund-gambit', name: 'Englund Gambit', side: 'b', roots: ['d4 e5 dxe5 Nc6'], theoryLines: 10, theoryPly: 20 },
  { id: 'beefeater', name: 'Beefeater Defense', side: 'b', roots: ['d4 Nf6 c4 c5 d5 e6 Nc3 exd5 cxd5 d6 e4 g6'], theoryLines: 10, theoryPly: 22 },
  { id: 'stonewall-dutch', name: 'Stonewall Dutch', side: 'b', roots: ['d4 f5 g3 Nf6 Bg2 e6 Nf3 d5'], theoryLines: 10, theoryPly: 22 },
  { id: 'leningrad-dutch', name: 'Leningrad Dutch', side: 'b', roots: ['d4 f5 c4 Nf6 g3 g6 Bg2 Bg7'], theoryLines: 10, theoryPly: 22 },
  { id: 'dutch-sidelines', name: 'Dutch Defense: Sidelines', side: 'b', roots: ['d4 f5'], theoryLines: 12, theoryPly: 20 },
  { id: 'vs-d4-sidelines', name: 'Against 1.d4: Sidelines', side: 'b', roots: ['d4 d5'], theoryLines: 14, theoryPly: 20 },
  { id: 'najdorf', name: 'Sicilian Najdorf', side: 'b', roots: ['e4 c5 Nf3 d6 d4 cxd4 Nxd4 Nf6 Nc3 a6'], theoryLines: 16, theoryPly: 22 },
];

const SPECS = MODE === 'theory' ? [...CORE_SPECS, ...EXTRA_THEORY_SPECS] : CORE_SPECS;

// ---------------------------------------------------------------------------
// Stockfish 19 Lite UCI Worker Pool
// ---------------------------------------------------------------------------
class EngineWorker {
  constructor() {
    this.proc = spawn(process.execPath, [SF_SCRIPT], { stdio: ['pipe', 'pipe', 'pipe'] });
    this.buf = '';
    this.ready = new Promise((res) => { this._onReady = res; });
    this.current = null;

    this.proc.stdout.on('data', (chunk) => {
      this.buf += chunk.toString();
      let nl;
      while ((nl = this.buf.indexOf('\n')) >= 0) {
        const line = this.buf.slice(0, nl).trim();
        this.buf = this.buf.slice(nl + 1);
        this.onLine(line);
      }
    });
    this.proc.stdin.write('uci\n');
  }

  onLine(line) {
    if (line === 'uciok') {
      this.proc.stdin.write('setoption name Hash value 32\n');
      this.proc.stdin.write('setoption name MultiPV value 3\n');
      this.proc.stdin.write('isready\n');
      return;
    }
    if (line === 'readyok') {
      if (this._onReady) { const r = this._onReady; this._onReady = null; r(); }
      return;
    }
    if (!this.current) return;
    if (line.startsWith('info ') && line.includes(' multipv ') && line.includes(' pv ')) {
      const mpv = Number(line.match(/\bmultipv (\d+)/)?.[1] ?? 1);
      const pvMove = line.match(/\bpv ([a-h][1-8][a-h][1-8][qrbn]?)/)?.[1];
      const mateM = line.match(/\bscore mate (-?\d+)/);
      const cpM = line.match(/\bscore cp (-?\d+)/);
      if (pvMove && (mateM || cpM)) {
        const mate = mateM ? Number(mateM[1]) : null;
        const cp = mate !== null ? (mate > 0 ? 10000 - mate * 10 : -10000 - mate * 10) : Number(cpM[1]);
        this.current.pvs.set(mpv, { uci: pvMove, cp, mate });
      }
    } else if (line.startsWith('bestmove ')) {
      const job = this.current;
      this.current = null;
      const list = [...job.pvs.entries()].sort((a, b) => a[0] - b[0]).map(([, v]) => v);
      if (!list.length) {
        const bm = line.split(' ')[1];
        if (bm && bm !== '(none)') list.push({ uci: bm, cp: 0, mate: null });
      }
      job.resolve(list);
    }
  }

  async evalFen(fen, depth) {
    await this.ready;
    return new Promise((resolve) => {
      this.current = { pvs: new Map(), resolve };
      this.proc.stdin.write(`position fen ${fen}\ngo depth ${depth}\n`);
    });
  }

  close() {
    try { this.proc.stdin.write('quit\n'); } catch { /* ignore */ }
    setTimeout(() => { try { this.proc.kill(); } catch { /* ignore */ } }, 200);
  }
}

class EnginePool {
  constructor(size, initialCache) {
    this.workers = Array.from({ length: size }, () => new EngineWorker());
    this.idle = [...this.workers];
    this.waiters = [];
    this.cache = new Map(Object.entries(initialCache ?? {}));
    this.inFlight = new Map();
    this.evalCount = 0;
  }

  async evalFen(fen, depth) {
    const k = `${posKey(fen)}@${depth}`;
    if (this.cache.has(k)) return this.cache.get(k);
    if (this.inFlight.has(k)) return this.inFlight.get(k);

    const p = (async () => {
      const w = await this.acquire();
      try {
        const res = await w.evalFen(fen, depth);
        this.evalCount++;
        this.cache.set(k, res);
        return res;
      } finally {
        this.release(w);
        this.inFlight.delete(k);
      }
    })();
    this.inFlight.set(k, p);
    return p;
  }

  acquire() {
    if (this.idle.length) return Promise.resolve(this.idle.pop());
    return new Promise((res) => this.waiters.push(res));
  }

  release(w) {
    if (this.waiters.length) this.waiters.shift()(w);
    else this.idle.push(w);
  }

  exportCache() {
    return Object.fromEntries(this.cache.entries());
  }

  close() {
    for (const w of this.workers) w.close();
  }
}

// ---------------------------------------------------------------------------
// Lichess CC0 Trie helpers
// ---------------------------------------------------------------------------
function lookupTrieChildren(trieRoot, moves) {
  let node = trieRoot;
  for (const san of moves) {
    const entry = node?.[san];
    if (!entry || !entry[1]) return null;
    node = entry[1];
  }
  return node;
}

function practicalWeight(bands) {
  return 0.35 * bands[0] + bands[1] + 1.2 * bands[2] + 1.4 * bands[3];
}

function masterWeight(bands) {
  // Strongly favor 2000+ Lichess master/expert games (band 3), with mild weight on 1600-1999 (band 2)
  return 0.05 * bands[1] + 0.35 * bands[2] + 3.0 * bands[3];
}

function totalCount(bands) {
  return bands[0] + bands[1] + bands[2] + bands[3];
}

function uciToSan(fen, uci) {
  const c = new Chess(fen);
  const m = c.move({ from: uci.slice(0, 2), to: uci.slice(2, 4), promotion: uci[4] });
  return m?.san ?? null;
}

// ---------------------------------------------------------------------------
// Polite, cached FIDE OTB Masters Explorer client (explorer.lichess.ovh/masters)
// ---------------------------------------------------------------------------
class MastersClient {
  constructor(enabled, initialCache) {
    this.enabled = enabled;
    this.cache = new Map(Object.entries(initialCache ?? {}));
    this.inFlight = new Map();
    this.lastReqAt = 0;
    this.queue = Promise.resolve();
    this.fetchCount = 0;
    this.disabledDueToError = false;
  }

  async lookup(fen) {
    if (!this.enabled || this.disabledDueToError) return null;
    const pk = posKey(fen);
    if (this.cache.has(pk)) return this.cache.get(pk);
    if (this.inFlight.has(pk)) return this.inFlight.get(pk);

    const p = (this.queue = this.queue.then(async () => {
      if (this.cache.has(pk)) return this.cache.get(pk);
      const wait = Math.max(0, 140 - (Date.now() - this.lastReqAt));
      if (wait > 0) await new Promise((r) => setTimeout(r, wait));

      let delay = 1500;
      for (let attempt = 0; attempt < 4; attempt++) {
        this.lastReqAt = Date.now();
        try {
          const url = `https://explorer.lichess.ovh/masters?fen=${encodeURIComponent(fen)}&topGames=0&recentGames=0&moves=10`;
          const res = await fetch(url, {
            headers: { Accept: 'application/json', 'User-Agent': 'Tempo/1.0 (chess study app)' },
            signal: AbortSignal.timeout(15000),
          });
          if (res.status === 429) {
            await new Promise((r) => setTimeout(r, delay));
            delay *= 2;
            continue;
          }
          if (!res.ok) return null;
          const j = await res.json();
          const total = (j.white ?? 0) + (j.draws ?? 0) + (j.black ?? 0);
          const moves = (j.moves ?? []).map((m) => ({
            san: m.san,
            total: (m.white ?? 0) + (m.draws ?? 0) + (m.black ?? 0),
            w: m.white ?? 0,
            d: m.draws ?? 0,
            b: m.black ?? 0,
          }));
          const rec = { total, moves };
          this.cache.set(pk, rec);
          this.fetchCount++;
          return rec;
        } catch {
          if (attempt === 0) {
            await new Promise((r) => setTimeout(r, 800));
            continue;
          }
          return null;
        }
      }
      return null;
    }));
    this.inFlight.set(pk, p);
    try {
      return await p;
    } finally {
      this.inFlight.delete(pk);
    }
  }

  exportCache() {
    return Object.fromEntries(this.cache.entries());
  }
}

// ---------------------------------------------------------------------------
// Clean-room Repertoire Tree Builder (supports both 'practical' and 'theory')
// ---------------------------------------------------------------------------
async function buildRepertoire(spec, trieRoot, pool, mode, masters) {
  const isTheory = mode === 'theory';
  const maxLines = isTheory ? Math.min(12, spec.theoryLines ?? 12) : (spec.maxLines ?? 24);
  const maxPly = isTheory
    ? Math.min(spec.side === 'w' ? 19 : 20, spec.theoryPly ?? (spec.side === 'w' ? 19 : 20))
    : (spec.maxPly ?? (spec.side === 'w' ? 15 : 16));
  const playerChoice = new Map(); // posKey -> san (strictly 1 move per position)

  async function pickPlayerMove(moves, chess, masterKnownTotal = 999) {
    const lineKey = moves.join(' ');
    const pk = posKey(chess.fen());

    // 1. Opening-identity forced move (public ECO definition)
    if (spec.forced?.[lineKey]) {
      const san = spec.forced[lineKey];
      playerChoice.set(pk, san);
      return { san, cp: 0, mate: null, masterTotal: masterKnownTotal };
    }

    // 2. Consistent transposition reuse
    if (playerChoice.has(pk)) {
      const san = playerChoice.get(pk);
      const legal = chess.moves();
      if (legal.includes(san)) {
        const evals = await pool.evalFen(chess.fen(), DEPTH);
        const top = evals[0] ?? { cp: 0, mate: null };
        return { san, cp: top.cp, mate: top.mate, masterTotal: masterKnownTotal };
      }
    }

    // 3. Stockfish 19 Lite MultiPV 3 + blended FIDE Masters & Lichess CC0 tiebreak
    const [evals, masterData] = await Promise.all([
      pool.evalFen(chess.fen(), DEPTH),
      isTheory && masterKnownTotal >= 5 ? masters.lookup(chess.fen()) : Promise.resolve(null),
    ]);
    const avoidSet = new Set(spec.avoid?.[lineKey] ?? []);
    const candidates = [];
    for (const ev of evals) {
      const san = uciToSan(chess.fen(), ev.uci);
      if (san && !avoidSet.has(san)) {
        candidates.push({ san, cp: ev.cp, mate: ev.mate });
      }
    }
    if (!candidates.length) {
      const fallback = chess.moves()[0];
      if (!fallback) return null;
      playerChoice.set(pk, fallback);
      return { san: fallback, cp: 0, mate: null, masterTotal: masterData?.total ?? 0 };
    }

    const best = candidates[0];
    let chosen = best;
    const masterMap = new Map((masterData?.moves ?? []).map((m) => [m.san, m]));
    if (!(best.mate !== null && best.mate > 0)) {
      const trieChildren = lookupTrieChildren(trieRoot, moves);
      // In blended theory mode: allow up to 22cp tolerance when real OTB FIDE Masters strongly favor a classical main line,
      // or 12cp when blending with Lichess 2000+. Practical mode uses 25cp with Lichess human popularity.
      const hasMasters = isTheory && (masterData?.total ?? 0) >= 8;
      const cpTol = isTheory ? (hasMasters ? 22 : 12) : 25;
      const nearBest = candidates.filter((c) => best.cp - c.cp <= cpTol && !(c.mate !== null && c.mate < 0));
      let bestScore = -1;
      for (const cand of nearBest) {
        const mInfo = masterMap.get(cand.san);
        const edge = trieChildren?.[cand.san];
        if (isTheory) {
          const mGames = mInfo?.total ?? 0;
          const online2000 = edge ? masterWeight(edge[0]) : 0;
          // Blend OTB FIDE Masters (strong priority) + Lichess 2000+ online games
          const blended = mGames * 20 + online2000;
          const minThreshold = hasMasters ? 60 : 8; // >= 3 master games or >= 8 weighted online 2000+
          if (blended >= minThreshold && blended > bestScore) {
            bestScore = blended;
            chosen = cand;
          }
        } else if (edge) {
          const pop = practicalWeight(edge[0]);
          if (pop >= 15 && pop > bestScore) {
            bestScore = pop;
            chosen = cand;
          }
        }
      }
    }

    playerChoice.set(pk, chosen.san);
    const nextMasterTotal = masterMap.get(chosen.san)?.total ?? 0;
    return { ...chosen, masterTotal: nextMasterTotal };
  }

  async function pickOpponentReplies(moves, chess, maxBranches, ply, rootLen, masterKnownTotal = 999) {
    const legalSet = new Set(chess.moves());
    const trieChildren = lookupTrieChildren(trieRoot, moves);
    const relPly = Math.max(0, ply - rootLen);

    if (isTheory) {
      // Query FIDE OTB Masters (when parent still had >= 6 master games) AND Stockfish criticality in parallel.
      const masterData = masterKnownTotal >= 6 ? await masters.lookup(chess.fen()) : null;
      const masterMoves = (masterData?.moves ?? []).filter((m) => legalSet.has(m.san));
      const masterTotal = masterData?.total ?? 0;

      // Fast path past relPly >= 4: if FIDE Masters have clear consensus (>=55% share, >=12 games),
      // OR Lichess 2000+ has clear consensus (>=55% share, >=10 games) when Masters ran out, take it directly.
      if (relPly >= 4 && maxBranches === 1) {
        if (masterTotal >= 12 && masterMoves.length && masterMoves[0].total / masterTotal >= 0.55) {
          return {
            picked: [{ san: masterMoves[0].san, share: 1, raw: masterMoves[0].total, masterTotal: masterMoves[0].total }],
            totalRaw: masterTotal,
            relPly,
          };
        }
        if (masterTotal < 6 && trieChildren) {
          const onlineRows = [];
          let mTotal = 0;
          for (const [san, entry] of Object.entries(trieChildren)) {
            if (!legalSet.has(san)) continue;
            const m2000 = entry[0][3];
            if (m2000 > 0) { onlineRows.push({ san, m2000, raw: totalCount(entry[0]) }); mTotal += m2000; }
          }
          onlineRows.sort((a, b) => b.m2000 - a.m2000);
          if (onlineRows.length && onlineRows[0].m2000 >= 10 && onlineRows[0].m2000 / mTotal >= 0.55) {
            return {
              picked: [{ san: onlineRows[0].san, share: 1, raw: onlineRows[0].raw, masterTotal: 0 }],
              totalRaw: mTotal,
              relPly,
            };
          }
        }
      }

      // Evaluate opponent defenses with Stockfish to filter out unsound club blunders.
      const evals = await pool.evalFen(chess.fen(), OPP_DEPTH);
      const sfBest = evals[0]?.cp ?? 0;
      const sfBySan = new Map();
      for (const ev of evals) {
        const san = uciToSan(chess.fen(), ev.uci);
        if (san && legalSet.has(san)) sfBySan.set(san, ev);
      }

      const masterMap = new Map(masterMoves.map((m) => [m.san, m.total]));
      const poolSans = new Set([...sfBySan.keys()]);
      // Also include top FIDE Master moves (with >= 8% share and >= 5 master games) if not blundering
      for (const mm of masterMoves.slice(0, 4)) {
        if (masterTotal >= 10 && mm.total >= 5 && mm.total / masterTotal >= 0.08) {
          poolSans.add(mm.san);
        }
      }

      const candidates = [];
      for (const san of poolSans) {
        const ev = sfBySan.get(san);
        const mGames = masterMap.get(san) ?? 0;
        const edge = trieChildren?.[san];
        const onlineW = edge ? masterWeight(edge[0]) : 0;
        const raw = edge ? totalCount(edge[0]) : 0;

        // If Stockfish evaluated it and it's a clear mistake (> 80cp worse than best defense),
        // only keep it if it's a major FIDE Master main line (>= 15% of >= 20 master games).
        if (ev && sfBest - ev.cp > 80 && !(masterTotal >= 20 && mGames / masterTotal >= 0.15)) continue;
        if (ev && ev.mate !== null && ev.mate < 0 && sfBySan.size > 1) continue;

        const cpPenalty = ev ? Math.max(0, sfBest - ev.cp) : 25;
        // Blend: FIDE OTB Masters (strongest signal) + Lichess 2000+ online + engine soundness
        const mShare = masterTotal >= 8 ? mGames / masterTotal : 0;
        const score = (mGames > 0 ? Math.log1p(mGames) * 28 + mShare * 80 : 0)
          + (onlineW > 0 ? Math.log1p(onlineW) * 14 : 0)
          - cpPenalty * 0.8;
        candidates.push({ san, score, mGames, raw });
      }

      candidates.sort((a, b) => b.score - a.score);
      const cap = relPly <= 2 ? Math.min(3, maxBranches) : relPly <= 5 ? Math.min(2, maxBranches) : 1;
      const top = candidates.slice(0, cap);
      const picked = top.map((c, idx) => ({
        san: c.san,
        share: masterTotal >= 10 && c.mGames > 0
          ? Math.max(0.08, c.mGames / masterTotal)
          : (idx === 0 ? 0.55 : 0.45 / Math.max(1, top.length - 1)),
        raw: c.raw,
        masterTotal: c.mGames,
      }));
      return { picked, totalRaw: 999, relPly };
    }

    // Practical mode: real human frequencies from Lichess CC0
    const rows = [];
    let totalW = 0;
    let totalRaw = 0;
    if (trieChildren) {
      for (const [san, entry] of Object.entries(trieChildren)) {
        if (!legalSet.has(san)) continue;
        const raw = totalCount(entry[0]);
        const w = practicalWeight(entry[0]);
        if (raw <= 0) continue;
        rows.push({ san, raw, w });
        totalW += w;
        totalRaw += raw;
      }
    }
    rows.sort((a, b) => b.w - a.w);

    const minShare = relPly <= 2 ? 0.025 : relPly <= 5 ? 0.06 : 0.12;
    const minRaw = relPly <= 2 ? 3 : relPly <= 5 ? 5 : 8;

    const picked = [];
    let accShare = 0;
    for (const r of rows) {
      const share = totalW > 0 ? r.w / totalW : 0;
      if (picked.length >= maxBranches) break;
      if (picked.length > 0 && (share < minShare || r.raw < minRaw || accShare >= 0.88)) break;
      if (picked.length === 0 && r.raw < 3 && relPly >= 6) break;
      picked.push({ san: r.san, share: Math.max(share, 0.01), raw: r.raw, masterTotal: 0 });
      accShare += share;
    }

    if (!picked.length && relPly < 6) {
      const evals = await pool.evalFen(chess.fen(), DEPTH);
      const wantSf = relPly <= 2 ? Math.min(2, maxBranches) : 1;
      for (const ev of evals.slice(0, wantSf)) {
        const san = uciToSan(chess.fen(), ev.uci);
        if (san && legalSet.has(san)) {
          picked.push({ san, share: 1 / wantSf, raw: 0, masterTotal: 0 });
        }
      }
    }

    return { picked, totalRaw, relPly };
  }

  const leaves = [];
  for (const r of spec.roots) {
    const ms = r.split(' ').filter(Boolean);
    const c = new Chess();
    for (const m of ms) c.move(m);
    leaves.push({ moves: ms, reach: 1 / spec.roots.length, done: false, rootLen: ms.length, masterTotal: 999 });
  }

  async function advancePlayerTurn(leaf) {
    const c = new Chess();
    for (const m of leaf.moves) c.move(m);
    if (c.isGameOver()) { leaf.done = true; return; }
    if (c.turn() !== spec.side) return;

    const pick = await pickPlayerMove(leaf.moves, c, leaf.masterTotal);
    if (!pick) { leaf.done = true; return; }
    c.move(pick.san);
    leaf.moves.push(pick.san);
    leaf.masterTotal = pick.masterTotal ?? 0;

    const stopWinningPly = isTheory ? 16 : 12;
    if (
      c.isGameOver() ||
      leaf.moves.length >= maxPly ||
      (leaf.moves.length >= stopWinningPly && (pick.cp >= 400 || (pick.mate !== null && pick.mate > 0)))
    ) {
      leaf.done = true;
    }
  }

  for (const leaf of leaves) await advancePlayerTurn(leaf);

  let guard = 0;
  while (guard++ < 500) {
    let bestIdx = -1;
    let bestScore = -1;
    for (let i = 0; i < leaves.length; i++) {
      const l = leaves[i];
      if (l.done) continue;
      const score = l.reach * (1 + 2 / (l.moves.length + 1));
      if (score > bestScore) { bestScore = score; bestIdx = i; }
    }
    if (bestIdx < 0) break;

    const leaf = leaves[bestIdx];
    const c = new Chess();
    for (const m of leaf.moves) c.move(m);
    if (c.isGameOver() || leaf.moves.length >= maxPly) {
      leaf.done = true;
      continue;
    }

    if (c.turn() === spec.side) {
      await advancePlayerTurn(leaf);
      continue;
    }

    const remainingBudget = Math.max(0, maxLines - leaves.length);
    const ply = leaf.moves.length;
    const relPly = Math.max(0, ply - leaf.rootLen);
    const depthCap = isTheory ? (relPly <= 2 ? 3 : relPly <= 5 ? 2 : 1) : (relPly <= 2 ? 5 : relPly <= 5 ? 3 : 2);
    const maxBranches = Math.min(depthCap, 1 + remainingBudget);

    const { picked, totalRaw } = await pickOpponentReplies(leaf.moves, c, maxBranches, ply, leaf.rootLen, leaf.masterTotal);
    if (!picked.length || (!isTheory && relPly >= 6 && totalRaw < 4)) {
      leaf.done = true;
      continue;
    }

    const children = picked.map((p) => ({
      moves: [...leaf.moves, p.san],
      reach: leaf.reach * p.share,
      done: false,
      rootLen: leaf.rootLen,
      masterTotal: p.masterTotal ?? 0,
    }));
    leaves.splice(bestIdx, 1, ...children);

    await Promise.all(children.map((ch) => advancePlayerTurn(ch)));
  }

  for (const leaf of leaves) {
    const c = new Chess();
    for (const m of leaf.moves) c.move(m);
    if (!c.isGameOver() && c.turn() === spec.side) {
      await advancePlayerTurn(leaf);
    }
  }

  const uniq = [...new Set(leaves.map((l) => l.moves.join(' ')))];
  uniq.sort((a, b) => b.length - a.length);
  const kept = [];
  for (const line of uniq) {
    if (kept.some((longer) => longer.startsWith(line + ' '))) continue;
    kept.push(line);
  }
  kept.reverse();

  // Strict invariant check (legality + 1 player move per position)
  const checkMine = new Map();
  for (const line of kept) {
    const c = new Chess();
    for (const san of line.split(' ')) {
      const pk = posKey(c.fen());
      const turn = c.turn();
      const mv = c.move(san);
      if (turn === spec.side) {
        const prev = checkMine.get(pk);
        if (prev && prev !== mv.san) {
          throw new Error(`Consistency violation in ${spec.id} (${mode}): ${prev} vs ${mv.san} at ${pk}`);
        }
        checkMine.set(pk, mv.san);
      }
    }
  }

  return kept;
}

// ---------------------------------------------------------------------------
// Rebuild repertoire-stats.json from the Lichess CC0 trie for ALL repertoires
// ---------------------------------------------------------------------------
function buildStatsFromTrie(allRepertoires, triePayload) {
  const trieRoot = triePayload.trie;
  const bands = triePayload.bands;
  const positions = new Map();
  const visitedPaths = new Set();

  for (const r of allRepertoires) {
    for (const line of r.lines) {
      const sans = line.split(' ');
      const c = new Chess();
      for (let i = 0; i < sans.length; i++) {
        if (c.turn() !== r.side) {
          const pathKey = sans.slice(0, i).join(' ');
          if (!visitedPaths.has(pathKey)) {
            visitedPaths.add(pathKey);
            const pk = posKey(c.fen());
            const children = lookupTrieChildren(trieRoot, sans.slice(0, i));
            if (children) {
              let posMap = positions.get(pk);
              if (!posMap) { posMap = new Map(); positions.set(pk, posMap); }
              for (const [moveSan, entry] of Object.entries(children)) {
                const prev = posMap.get(moveSan) ?? bands.map(() => 0);
                for (let b = 0; b < bands.length; b++) prev[b] += entry[0][b];
                posMap.set(moveSan, prev);
              }
            }
          }
        }
        c.move(sans[i]);
      }
    }
  }

  const outPositions = {};
  for (const [pk, m] of positions) {
    outPositions[pk] = Object.fromEntries(m.entries());
  }
  return {
    source: triePayload.source,
    month: triePayload.month,
    games: triePayload.games,
    bands,
    builtAt: new Date().toISOString(),
    positions: outPositions,
  };
}

// ---------------------------------------------------------------------------
// Main
// ---------------------------------------------------------------------------
async function main() {
  if (!existsSync(TRIE_PATH)) {
    console.error(`Trie not found at ${TRIE_PATH}. Run extract-lichess-trie.mjs first.`);
    process.exit(1);
  }
  const triePayload = JSON.parse(readFileSync(TRIE_PATH, 'utf8'));
  console.log(`Loaded Lichess CC0 trie (${triePayload.games.toLocaleString()} games, month ${triePayload.month}) | mode=${MODE} depth=${DEPTH}`);

  const initialCache = CACHE_PATH && existsSync(CACHE_PATH) ? JSON.parse(readFileSync(CACHE_PATH, 'utf8')) : {};
  const initialMasters = MASTERS_CACHE_PATH && existsSync(MASTERS_CACHE_PATH) ? JSON.parse(readFileSync(MASTERS_CACHE_PATH, 'utf8')) : {};
  const pool = new EnginePool(WORKERS, initialCache);
  const masters = new MastersClient(USE_MASTERS && MODE === 'theory', initialMasters);
  const started = Date.now();

  const targetSpecs = ONLY ? SPECS.filter((s) => ONLY.has(s.id)) : SPECS;
  const generated = new Map();

  for (let i = 0; i < targetSpecs.length; i++) {
    const spec = targetSpecs[i];
    const t0 = Date.now();
    const lines = await buildRepertoire(spec, triePayload.trie, pool, MODE, masters);
    const outId = MODE === 'theory' ? `${spec.id}${THEORY_SUFFIX}` : spec.id;
    generated.set(outId, { id: outId, name: spec.name, side: spec.side, lines });
    const dt = ((Date.now() - t0) / 1000).toFixed(1);
    console.log(`[${String(i + 1).padStart(2)}/${targetSpecs.length}] ${spec.side} ${outId.padEnd(32)} ${String(lines.length).padStart(2)} lines  (${dt}s, sf=${pool.evalCount}, masters=${masters.fetchCount})`);
    // Persist caches periodically so long runs are resumable
    if ((i + 1) % 10 === 0) {
      if (CACHE_PATH) writeFileSync(CACHE_PATH, JSON.stringify(pool.exportCache()));
      if (MASTERS_CACHE_PATH) writeFileSync(MASTERS_CACHE_PATH, JSON.stringify(masters.exportCache()));
    }
  }

  if (CACHE_PATH) {
    writeFileSync(CACHE_PATH, JSON.stringify(pool.exportCache()));
  }
  if (MASTERS_CACHE_PATH) {
    writeFileSync(MASTERS_CACHE_PATH, JSON.stringify(masters.exportCache()));
  }
  pool.close();

  const sourcePath = join(ROOT, 'scripts/data/repertoire-source.json');
  const existing = JSON.parse(readFileSync(sourcePath, 'utf8'));
  const byId = new Map(existing.map((e) => [e.id, e]));
  for (const [id, entry] of generated) {
    byId.set(id, entry);
  }
  const updated = [...byId.values()];

  if (WRITE) {
    writeFileSync(sourcePath, JSON.stringify(updated, null, 2) + '\n');
    console.log(`Updated ${sourcePath} (${updated.length} total repertoires)`);

    const statsPath = join(ROOT, 'scripts/data/repertoire-stats.json');
    const stats = buildStatsFromTrie(updated, triePayload);
    writeFileSync(statsPath, JSON.stringify(stats));
    console.log(`Updated ${statsPath} (${Object.keys(stats.positions).length.toLocaleString()} opponent positions)`);
  } else {
    for (const [id, entry] of generated) {
      console.log(`\n=== ${id} (${entry.lines.length} lines) ===`);
      entry.lines.forEach((l, idx) => console.log(`${String(idx + 1).padStart(2)}. ${l}`));
    }
  }

  console.log(`All done in ${((Date.now() - started) / 1000).toFixed(1)}s (${pool.evalCount} Stockfish evals).`);
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
