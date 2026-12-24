// Puzzles made from the player's own mistakes. They are private: accounts keep them in their own table on
// the server, guests keep them in this browser, and they never mix with the shared puzzle catalog.
import { useEffect, useState } from 'react';
import { Chess } from 'chess.js';
import { apiFetch } from './api';
import { REVIEW_DEPTH, analyseGame, type ReviewMove } from './classify';
import { ENGINE_NAME, evaluate, winChance } from './engine';
import { allGames, getGame, kvGet, kvSet } from './storage';
import { useStore } from './store';
import type { Game, OwnPuzzle } from './types';

type Found = Pick<OwnPuzzle, 'ply' | 'fen' | 'moves' | 'themes' | 'mistake' | 'playedSan'>;

const MISTAKES = ['mistake', 'miss', 'blunder'];
/** The best move must beat the second by this many points of win chance (the same rule as a Great move). */
const MIN_GAP = 10;
/** Below this win chance even the best move is losing: nothing worth finding. */
const MIN_WIN = 40;
const MAX_PLAYER_MOVES = 3;
const MAX_PER_GAME = 6;

const uciMove = (u: string) => ({ from: u.slice(0, 2), to: u.slice(2, 4), promotion: u[4] });

/** The solution from `fen`: it goes on only while the player has a single good move. Null if there is none. */
async function solve(fen: string): Promise<{ moves: string[]; themes: string[] } | null> {
  const c = new Chess(fen);
  const moves: string[] = [];
  let reply: string | null = null;
  for (let n = 0; n < MAX_PLAYER_MOVES; n++) {
    const [best, second] = (await evaluate(c.fen(), REVIEW_DEPTH, 2)).lines;
    if (!best || (n === 0 && winChance(best.score) < MIN_WIN)) break;
    if (second && winChance(best.score) - winChance(second.score) < MIN_GAP) break;
    if (reply) moves.push(reply);
    moves.push(best.uci);
    c.move(uciMove(best.uci));
    if (c.isCheckmate()) return { moves, themes: [`mateIn${n + 1}`] };
    if (c.isGameOver()) break;
    reply = (await evaluate(c.fen(), REVIEW_DEPTH, 1)).lines[0]?.uci ?? null;
    if (!reply) break;
    c.move(uciMove(reply));
  }
  return moves.length ? { moves, themes: [] } : null;
}

/** Finds puzzles in a reviewed game: the player's worst mistakes that had one clear answer. Null if stopped. */
async function extract(moves: ReviewMove[], side: 'w' | 'b', alive: () => boolean, onProgress: (p: number) => void): Promise<Found[] | null> {
  const candidates = moves
    .map((m, ply) => ({ m, ply, before: moves[ply - 1] }))
    .filter(({ m, before }) => m.color === side && MISTAKES.includes(m.rating) && m.fenBefore && before?.fenBefore && before.uci)
    .sort((a, b) => b.m.loss - a.m.loss);
  const found: Found[] = [];
  for (const [i, { m, ply, before }] of candidates.entries()) {
    if (found.length >= MAX_PER_GAME) break;
    const s = await solve(m.fenBefore);
    if (!alive()) return null;
    // As in every Tempo puzzle, the board opens one move earlier and the opponent plays first.
    if (s) found.push({ ply, fen: before.fenBefore, moves: [before.uci, ...s.moves], themes: s.themes, mistake: m.rating as Found['mistake'], playedSan: m.san });
    onProgress((i + 1) / candidates.length);
  }
  return found.sort((a, b) => a.ply - b.ply);
}

const remote = () => useStore.getState().mode === 'remote';
/** Own puzzles are never rated; the shared puzzle type asks for a number. */
const unrated = (list: OwnPuzzle[]): OwnPuzzle[] => list.map((p) => ({ ...p, rating: 0 }));

const localPuzzles = async () => (await kvGet<OwnPuzzle[]>('ownPuzzles')) ?? [];
const localSearched = async () => (await kvGet<string[]>('ownPuzzleGames')) ?? [];

/** All the player's puzzles, and the reviewed games not searched yet. */
export async function loadOwnPuzzles(): Promise<{ puzzles: OwnPuzzle[]; pendingGames: string[] }> {
  if (remote()) {
    const r = await apiFetch<{ puzzles: OwnPuzzle[]; pendingGames: string[] }>('/own-puzzles');
    return { ...r, puzzles: unrated(r.puzzles) };
  }
  const [puzzles, searched, games] = await Promise.all([localPuzzles(), localSearched(), allGames()]);
  puzzles.sort((a, b) => b.playedAt.localeCompare(a.playedAt) || a.ply - b.ply);
  return { puzzles, pendingGames: games.filter((g) => g.review && !searched.includes(g.id)).map((g) => g.id) };
}

export async function loadGamePuzzles(gameId: string): Promise<{ puzzles: OwnPuzzle[]; extracted: boolean }> {
  if (remote()) {
    const r = await apiFetch<{ puzzles: OwnPuzzle[]; extracted: boolean }>(`/own-puzzles/games/${encodeURIComponent(gameId)}`);
    return { ...r, puzzles: unrated(r.puzzles) };
  }
  const [puzzles, searched] = await Promise.all([localPuzzles(), localSearched()]);
  return { puzzles: puzzles.filter((p) => p.gameId === gameId).sort((a, b) => a.ply - b.ply), extracted: searched.includes(gameId) };
}

async function save(game: Game, found: Found[]): Promise<OwnPuzzle[]> {
  if (remote()) {
    const r = await apiFetch<{ puzzles: OwnPuzzle[] }>(`/own-puzzles/games/${encodeURIComponent(game.id)}`, { method: 'PUT', bodyJson: { puzzles: found } });
    return unrated(r.puzzles);
  }
  const imported = game.imported && (game.playerColor === 'w' ? game.imported.black : game.imported.white);
  const mine: OwnPuzzle[] = found.map((f) => ({
    ...f, id: crypto.randomUUID(), rating: 0, gameId: game.id, opponentId: game.opponentId, opponentName: imported,
    playedAt: game.playedAt, attempts: 0, solved: false,
  }));
  const [puzzles, searched] = await Promise.all([localPuzzles(), localSearched()]);
  if (searched.includes(game.id)) return puzzles.filter((p) => p.gameId === game.id);
  await kvSet('ownPuzzles', [...puzzles, ...mine]);
  await kvSet('ownPuzzleGames', [...searched, game.id]);
  return mine;
}

/** Searches one reviewed game and saves what it finds. Null if stopped halfway. */
async function searchGame(game: Game, moves: ReviewMove[], alive: () => boolean, onProgress: (p: number) => void = () => {}) {
  const found = await extract(moves, game.playerColor, alive, onProgress);
  return found && alive() ? save(game, found) : null;
}

/** Puzzles for a game the player picked. Reviews the game first if needed. Null if stopped or the game is gone. */
export async function preparePuzzles(gameId: string, alive: () => boolean, onProgress: (p: number) => void): Promise<OwnPuzzle[] | null> {
  const known = await loadGamePuzzles(gameId);
  if (known.extracted) return known.puzzles;
  const game = remote() ? await apiFetch<Game>(`/games/${encodeURIComponent(gameId)}`) : await getGame(gameId);
  if (!game || !alive()) return null;
  let moves = game.review?.moves as ReviewMove[] | undefined;
  if (!moves) {
    const stopped = new Error('stopped');
    try {
      const r = await analyseGame(game, (p) => {
        if (!alive()) throw stopped; // leaving the page frees the engine
        onProgress(p * 0.9);
      });
      moves = r.moves;
      if (moves.length) {
        await useStore.getState().updateGame({ ...game, review: { ...r, engine: ENGINE_NAME, targetDepth: REVIEW_DEPTH } });
      }
    } catch (err) {
      if (err === stopped) return null;
      throw err;
    }
  }
  return searchGame(game, moves, alive, (p) => onProgress(0.9 + p * 0.1));
}

export interface GamePuzzles { status: 'searching' | 'ready' | 'failed'; puzzles: OwnPuzzle[]; progress: number }

/** The puzzles of the game under review. The first time, it looks for them once the review is done. */
export function useGamePuzzles(game: Game | null | undefined, moves: ReviewMove[] | null): GamePuzzles {
  const [state, setState] = useState<GamePuzzles>({ status: 'searching', puzzles: [], progress: 0 });
  useEffect(() => {
    if (!game || !moves) return;
    let on = true;
    const run = async () => {
      const known = await loadGamePuzzles(game.id);
      if (known.extracted) return known.puzzles;
      return searchGame(game, moves, () => on, (progress) => { if (on) setState((s) => ({ ...s, progress })); });
    };
    run()
      .then((puzzles) => { if (on && puzzles) setState({ status: 'ready', puzzles, progress: 1 }); })
      .catch(() => { if (on) setState((s) => ({ ...s, status: 'failed' })); });
    return () => { on = false; };
  }, [game, moves]);
  return state;
}

/** What to solve next: puzzles still open first (never tried, then the oldest try). If all are solved, all again. */
export function practiceQueue(list: OwnPuzzle[]): OwnPuzzle[] {
  const open = list.filter((p) => !p.solved);
  return [...(open.length ? open : list)].sort((a, b) => (a.lastAttemptAt ?? '').localeCompare(b.lastAttemptAt ?? ''));
}
