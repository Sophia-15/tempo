// Opening names from ECO data (public/openings/eco.json, keyed by position).
import { Chess } from 'chess.js';

let db: Map<string, [string, string]> | null = null;
let loading: Promise<void> | null = null;

export const epd = (fen: string) => {
  const p = fen.split(' ');
  return `${p[0]} ${p[1]} ${p[2]} -`;
};

export function loadEco(): Promise<void> {
  if (db) return Promise.resolve();
  if (!loading) {
    loading = fetch('/openings/eco.json').then((r) => r.json()).then((j: Record<string, [string, string]>) => {
      db = new Map(Object.entries(j).map(([k, v]) => [epd(k), v]));
    }).catch(() => { db = new Map(); });
  }
  return loading;
}
export const ecoReady = () => !!db;

export function ecoAt(fen: string): { eco: string; name: string } | null {
  const v = db?.get(epd(fen));
  return v ? { eco: v[0], name: v[1] } : null;
}

/** Deepest named opening reached by a list of FENs (positions after each move). */
export function openingOf(fens: string[]): { eco: string; name: string } | null {
  let found: { eco: string; name: string } | null = null;
  for (const f of fens) { const o = ecoAt(f); if (o) found = o; }
  return found;
}

/** Legal moves from `fen` that reach a named position. */
export function bookMoves(fen: string): string[] {
  if (!db) return [];
  const c = new Chess(fen);
  const out: string[] = [];
  for (const m of c.moves({ verbose: true })) {
    c.move(m);
    if (db.has(epd(c.fen()))) out.push(m.san);
    c.undo();
  }
  return out;
}
