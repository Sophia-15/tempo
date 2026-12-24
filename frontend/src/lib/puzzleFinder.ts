// Finds puzzles in the player's games by itself while a puzzle screen that shows them is open, newest game
// first, so there is something to solve before the player asks. A game the player picks jumps the queue.
import { useEffect } from 'react';
import { create } from 'zustand';
import { useAuth } from './auth';
import { loadOwnPuzzles, preparePuzzles } from './ownPuzzles';
import { useStore } from './store';
import type { OwnPuzzle } from './types';

/** With this many puzzles waiting, the search rests until some are solved: it keeps the processor busy. */
const ENOUGH = 20;

interface Finder {
  puzzles: OwnPuzzle[] | null;
  /** Games not checked yet, newest first. */
  unchecked: string[];
  current: { id: string; progress: number } | null;
  /** Games checked in this visit that gave nothing. */
  outcome: Record<string, 'none' | 'failed'>;
  failed: boolean;
}

const useFinder = create<Finder>(() => ({ puzzles: null, unchecked: [], current: null, outcome: {}, failed: false }));
const { getState: get, setState: set } = useFinder;

let users = 0;
let owner = '';
/** Changes with the account: whatever was running for the old one stops. */
let epoch = 0;
let loads = 0;
let running = false;
let wanted: string | null = null;

async function load(who: string): Promise<void> {
  if (who !== owner) {
    owner = who;
    epoch++;
    wanted = null;
    set({ puzzles: null, unchecked: [], current: null, outcome: {}, failed: false });
  } else if (running) return;
  const n = ++loads;
  try {
    const { puzzles, pendingGames } = await loadOwnPuzzles();
    if (n !== loads) return;
    const { outcome } = get();
    const pending = new Set(pendingGames);
    const games = useStore.getState().games;
    const listed = new Set(games.map((g) => g.id));
    const unchecked = [...games]
      .sort((a, b) => b.playedAt.localeCompare(a.playedAt))
      .filter((g) => pending.has(g.id) || (!g.review && !g.reviewSummary))
      .map((g) => g.id)
      .concat(pendingGames.filter((id) => !listed.has(id)))
      .filter((id) => !outcome[id]);
    set({ puzzles, unchecked, failed: false });
    void work();
  } catch {
    if (n === loads) set({ failed: true });
  }
}

async function work(): Promise<void> {
  if (running) return;
  running = true;
  const e = epoch;
  let errors = 0;
  while (users > 0 && epoch === e && get().puzzles) {
    const ready = get().puzzles!.filter((p) => !p.solved).length;
    const id: string | undefined = wanted ?? (ready < ENOUGH ? get().unchecked[0] : undefined);
    if (!id) break;
    const alive = () => users > 0 && epoch === e && (wanted === null || wanted === id);
    set({ current: { id, progress: 0 } });
    let found: OwnPuzzle[] | null = null;
    let broke = false;
    try {
      found = await preparePuzzles(id, alive, (progress) => { if (alive()) set({ current: { id, progress } }); });
    } catch { broke = true; }
    if (epoch !== e) break;
    // Stopped halfway: the positions already searched are cached, so going back to it is quick.
    if (!broke && !found && !alive()) continue;
    if (wanted === id) wanted = null;
    const { [id]: _, ...outcome } = get().outcome;
    if (!found?.length) outcome[id] = found ? 'none' : 'failed';
    set({
      outcome,
      unchecked: get().unchecked.filter((x) => x !== id),
      puzzles: found ? [...get().puzzles!.filter((p) => p.gameId !== id), ...found] : get().puzzles,
    });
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

/** Checks this game next. */
export function wantPuzzles(gameId: string): void {
  const { [gameId]: _, ...outcome } = get().outcome;
  set({ outcome, failed: false });
  wanted = gameId;
  void work();
}

/** Keeps the finder's copy in step with a try the player just made. */
export function markTried(id: string, solved: boolean): void {
  const { puzzles } = get();
  if (!puzzles) return;
  set({ puzzles: puzzles.map((p) => (p.id === id ? { ...p, attempts: p.attempts + 1, solved, lastAttemptAt: new Date().toISOString() } : p)) });
  void work();
}

/** The player's puzzles, with the search going on for as long as the screen is open. */
export function usePuzzleFinder(): Finder {
  const state = useFinder();
  const ready = useAuth((s) => s.status !== 'loading');
  const who = useStore((s) => `${s.mode}:${s.player.id}`);
  useEffect(() => {
    if (!ready) return;
    users++;
    void load(who);
    return () => { users--; };
  }, [ready, who]);
  return state;
}
