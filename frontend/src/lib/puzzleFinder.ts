// Finds puzzles in the player's games by itself while a screen that shows them is open, newest game first,
// so there is something to solve before the player asks. A game the player picks jumps the queue.
import { useCallback, useEffect, useState } from 'react';
import { create } from 'zustand';
import { useAuth } from './auth';
import type { ReviewMove } from './classify';
import { deletePuzzle, loadGamePuzzles, loadOwnPuzzles, preparePuzzles, savePuzzles, searchGame, type Found } from './ownPuzzles';
import { useStore } from './store';
import type { Game, OwnPuzzle } from './types';

/** Of the imported games, only this many (the newest) are checked without being asked. */
const AUTO_IMPORTED = 20;

interface Finder {
  puzzles: OwnPuzzle[] | null;
  /** Games not checked yet, newest first. */
  unchecked: string[];
  /** The ones of those that are checked without being asked. */
  auto: string[];
  /** Games the player asked for, next in line. */
  wanted: string[];
  /** Games the player took out of the queue: only checked again when asked. */
  skipped: string[];
  current: { id: string; progress: number } | null;
  /** Games checked in this visit that gave nothing. */
  outcome: Record<string, 'none' | 'failed'>;
  failed: boolean;
  /** The games of the last import, for the news on the list of games. */
  imported: string[];
}

const EMPTY: Finder = { puzzles: null, unchecked: [], auto: [], wanted: [], skipped: [], current: null, outcome: {}, failed: false, imported: [] };
const useFinder = create<Finder>(() => EMPTY);
const { getState: get, setState: set } = useFinder;

let users = 0;
let owner = '';
/** Changes with the account: whatever was running for the old one stops. */
let epoch = 0;
let loads = 0;
let running = false;
/** Goes up when the copy changes, so an answer that left the server before the change is asked for again. */
let changes = 0;

const skipKey = () => `tempo.puzzleSkips:${owner}`;
function readSkips(): string[] {
  try {
    const ids: unknown = JSON.parse(localStorage.getItem(skipKey()) ?? '[]');
    return Array.isArray(ids) ? ids.filter((id) => typeof id === 'string') : [];
  } catch { return []; }
}
function setSkips(skipped: string[]): void {
  set({ skipped });
  try { localStorage.setItem(skipKey(), JSON.stringify(skipped)); } catch { /* storage blocked: lasts for this visit */ }
}

/** Bullet games are mostly slips of the clock, so they are only checked when asked. */
function isBullet(g: Game): boolean {
  const c = g.imported?.timeClass;
  if (c) return /bullet/i.test(c);
  const m = g.timeControl?.match(/^(\d+)(?:\+(\d+))?$/);
  return !!m && Number(m[1]) + 40 * Number(m[2] ?? 0) < 180;
}

/** Every game played on Tempo and the newest imported ones. */
function automatic(games: Game[]): Set<string> {
  const imported = games.filter((g) => g.imported && !isBullet(g)).slice(0, AUTO_IMPORTED);
  return new Set([...games.filter((g) => !g.imported), ...imported].map((g) => g.id));
}

async function load(who: string): Promise<void> {
  if (who !== owner) {
    owner = who;
    epoch++;
    set({ ...EMPTY, skipped: readSkips() });
  }
  const n = ++loads, c = changes;
  try {
    const { puzzles, pendingGames } = await loadOwnPuzzles();
    if (n !== loads) return;
    if (c !== changes) return void load(who);
    const { outcome, skipped } = get();
    const pending = new Set(pendingGames);
    const games = [...useStore.getState().games].sort((a, b) => b.playedAt.localeCompare(a.playedAt));
    const listed = new Set(games.map((g) => g.id));
    const unchecked = games
      .filter((g) => pending.has(g.id) || (!g.review && !g.reviewSummary))
      .map((g) => g.id)
      .concat(pendingGames.filter((id) => !listed.has(id)))
      .filter((id) => !outcome[id]);
    const auto = automatic(games);
    set({ puzzles, unchecked, auto: unchecked.filter((id) => auto.has(id) && !skipped.includes(id)), failed: false });
    void work();
  } catch {
    if (n === loads) set({ failed: true });
  }
}

const without = (list: string[], id: string) => list.filter((x) => x !== id);

/** Puts what is known about one game's puzzles in the finder's copy. */
function adopt(gameId: string, puzzles: OwnPuzzle[]): void {
  changes++;
  const all = get().puzzles;
  set({
    unchecked: without(get().unchecked, gameId), auto: without(get().auto, gameId),
    ...(all && { puzzles: [...all.filter((p) => p.gameId !== gameId), ...puzzles] }),
  });
}

async function work(): Promise<void> {
  if (running) return;
  running = true;
  const e = epoch;
  let errors = 0;
  while (users > 0 && epoch === e && get().puzzles) {
    const id: string | undefined = get().wanted[0] ?? get().auto[0];
    if (!id) break;
    const alive = () => users > 0 && epoch === e && !get().skipped.includes(id) && (!get().wanted.length || get().wanted[0] === id);
    set({ current: { id, progress: 0 } });
    let found: OwnPuzzle[] | null = null;
    let broke = false;
    try {
      found = await preparePuzzles(id, alive, (progress) => { if (alive()) set({ current: { id, progress } }); });
    } catch { broke = true; }
    if (epoch !== e) break;
    // Stopped halfway: the positions already searched are cached, so going back to it is quick.
    if (!found && (get().skipped.includes(id) || (!broke && !alive()))) continue;
    const { [id]: _, ...outcome } = get().outcome;
    if (!found?.length) outcome[id] = found ? 'none' : 'failed';
    set({ outcome, wanted: without(get().wanted, id) });
    if (found) adopt(id, found);
    else set({ unchecked: without(get().unchecked, id), auto: without(get().auto, id) });
    errors = found ? 0 : errors + 1;
    if (errors >= 3) { set({ failed: true }); break; }
  }
  running = false;
  if (epoch === e) set({ current: null });
  else if (users > 0) void work();
}

export function retrySearch(): void {
  const outcome = Object.fromEntries(Object.entries(get().outcome).filter(([, result]) => result !== 'failed'));
  set({ outcome, failed: false });
  void load(owner);
}

/** Checks this game before the automatic ones; with `first`, before any other the player asked for. */
export function wantPuzzles(gameId: string, first = false): void {
  const { [gameId]: _, ...outcome } = get().outcome;
  const rest = without(get().wanted, gameId);
  if (get().skipped.includes(gameId)) setSkips(without(get().skipped, gameId));
  set({ outcome, failed: false, wanted: first ? [gameId, ...rest] : [...rest, gameId] });
  void work();
}

/** The game being checked and the ones after it, in order. */
export function queueOf(f: Finder): { now: string | null; next: string[] } {
  const now = f.current?.id ?? null;
  return { now, next: [...new Set([...f.wanted, ...f.auto])].filter((id) => id !== now) };
}

/** Takes games out of the queue, also the one being checked. Returns how to put them back. */
export function cancelChecks(ids: string[]): () => void {
  const gone = new Set(ids);
  const { wanted, auto, skipped, current } = get();
  const wasWanted = wanted.filter((id) => gone.has(id)), wasAuto = new Set(auto.filter((id) => gone.has(id)));
  const who = owner;
  setSkips([...skipped.filter((id) => !gone.has(id)), ...ids]);
  set({
    wanted: wanted.filter((id) => !gone.has(id)), auto: auto.filter((id) => !gone.has(id)),
    ...(current && gone.has(current.id) && { current: null }),
  });
  return () => {
    if (owner !== who) return;
    setSkips(get().skipped.filter((id) => !gone.has(id)));
    const { wanted: w, auto: a, unchecked } = get();
    set({
      wanted: [...wasWanted, ...w.filter((id) => !wasWanted.includes(id))],
      auto: unchecked.filter((id) => wasAuto.has(id) || a.includes(id)),
    });
    void work();
  };
}

/** Games just came in: look at them, and remember them for the news on the list. */
export function gamesImported(ids: string[]): void {
  if (!ids.length) return;
  set({ imported: ids });
  void load(owner);
}

/** Keeps the finder's copy in step with a try the player just made. */
export function markTried(id: string, solved: boolean): void {
  changes++;
  const { puzzles } = get();
  if (!puzzles) return;
  set({ puzzles: puzzles.map((p) => (p.id === id ? { ...p, attempts: p.attempts + 1, solved, lastAttemptAt: new Date().toISOString() } : p)) });
}

/** Adds a puzzle the player chose to keep. Returns all of the game's puzzles. */
export async function keepPuzzle(game: Game, found: Found): Promise<OwnPuzzle[]> {
  const puzzles = await savePuzzles(game, [found]);
  adopt(game.id, puzzles);
  return puzzles;
}

export async function removePuzzle(p: OwnPuzzle): Promise<void> {
  await deletePuzzle(p.id);
  changes++;
  const { puzzles } = get();
  if (puzzles) set({ puzzles: puzzles.filter((x) => x.id !== p.id) });
}

export type GameCheck = { is: 'ready'; puzzles: OwnPuzzle[] } | { is: 'checking' | 'waiting' | 'none' | 'ask' };

/** What the list of games says about each game's puzzles. Null while that is not known yet. */
export function checkOf(f: Finder, byGame: Map<string, OwnPuzzle[]>, id: string): GameCheck | null {
  if (!f.puzzles) return null;
  const puzzles = byGame.get(id);
  if (puzzles?.length) return { is: 'ready', puzzles };
  if (f.current?.id === id) return { is: 'checking' };
  if (f.outcome[id] === 'failed') return { is: 'ask' };
  if (f.wanted.includes(id) || (f.auto.includes(id) && !f.failed)) return { is: 'waiting' };
  return { is: f.unchecked.includes(id) ? 'ask' : 'none' };
}

/** Runs the search for as long as the screen is open. `gameId` is checked first. */
function useSearch(on: boolean, gameId?: string) {
  const ready = useAuth((s) => s.status !== 'loading');
  const who = useStore((s) => `${s.mode}:${s.player.id}`);
  useEffect(() => {
    if (!ready || !on) return;
    users++;
    void load(who);
    if (gameId) wantPuzzles(gameId, true);
    return () => { users--; };
  }, [ready, who, on, gameId]);
}

/** The player's puzzles, with the search going on for as long as the screen is open. */
export function usePuzzleFinder(): Finder {
  useSearch(true);
  return useFinder();
}

/** Starts on a game right after its last move, so its puzzles are there when the summary opens. */
export function usePrepareGame(gameId: string | undefined): void {
  useSearch(!!gameId, gameId);
}

export interface GamePuzzles {
  status: 'searching' | 'ready' | 'failed'; puzzles: OwnPuzzle[]; progress: number;
  remove: (p: OwnPuzzle) => Promise<void>;
  keep: (f: Found) => Promise<void>;
}

/** The puzzles of the game under review. The first time, it looks for them once the review is done. */
export function useGamePuzzles(game: Game | null | undefined, moves: ReviewMove[] | null): GamePuzzles {
  const [state, setState] = useState<Pick<GamePuzzles, 'status' | 'puzzles' | 'progress'>>({ status: 'searching', puzzles: [], progress: 0 });
  useEffect(() => {
    if (!game || !moves) return;
    let on = true;
    const run = async () => {
      const known = await loadGamePuzzles(game.id);
      if (known.extracted) return known.puzzles;
      const found = await searchGame(game, moves, () => on, (progress) => { if (on) setState((s) => ({ ...s, progress })); });
      if (found) adopt(game.id, found);
      return found;
    };
    run()
      .then((puzzles) => { if (on && puzzles) setState({ status: 'ready', puzzles, progress: 1 }); })
      .catch(() => { if (on) setState((s) => ({ ...s, status: 'failed' })); });
    return () => { on = false; };
  }, [game, moves]);
  const remove = useCallback(async (p: OwnPuzzle) => {
    await removePuzzle(p);
    setState((s) => ({ ...s, puzzles: s.puzzles.filter((x) => x.id !== p.id) }));
  }, []);
  const keep = useCallback(async (f: Found) => {
    if (!game) return;
    const puzzles = await keepPuzzle(game, f);
    setState((s) => ({ ...s, puzzles }));
  }, [game]);
  return { ...state, remove, keep };
}
