// Opening names from ECO data: API-first (/api/v1/eco/identify) with incremental local cache
// and static eco.json fallback only if backend is offline.
import { Chess } from 'chess.js';
import { apiFetch } from './api';

let db: Map<string, [string, string]> | null = null;
let fullLoaded = false;
let loading: Promise<void> | null = null;

function ensureCache() {
  db ??= new Map();
  return db;
}

export const epd = (fen: string) => {
  const p = fen.split(' ');
  return `${p[0]} ${p[1]} ${p[2]} -`;
};

/** Batch-identify FEN positions via the Go backend and hydrate the local cache. */
export async function identifyEcoFens(fens: string[]): Promise<{ eco: string; name: string } | null> {
  if (!fens.length) return null;
  if (fullLoaded) return openingOf(fens);
  try {
    const res = await apiFetch<{
      opening: { eco: string; name: string } | null;
      matched: Record<string, { eco: string; name: string }>;
    }>('/eco/identify', {
      method: 'POST',
      bodyJson: { fens: fens.slice(0, 400) },
    });
    const cache = ensureCache();
    for (const [k, v] of Object.entries(res.matched ?? {})) {
      cache.set(k, [v.eco, v.name]);
    }
    return res.opening;
  } catch {
    await loadEco();
    return openingOf(fens);
  }
}

export function loadEco(): Promise<void> {
  if (fullLoaded) return Promise.resolve();
  if (!loading) {
    loading = fetch('/openings/eco.json').then((r) => r.json()).then((j: Record<string, [string, string]>) => {
      const cache = ensureCache();
      for (const [k, v] of Object.entries(j)) cache.set(epd(k), v);
      fullLoaded = true;
    }).catch(() => { ensureCache(); });
  }
  return loading;
}
export const ecoReady = () => fullLoaded || (db !== null && db.size > 0);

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
