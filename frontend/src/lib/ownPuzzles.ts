// Puzzles made from the player's own games: chances they missed and their best moves. They are private: accounts keep them in their own table on
// the server, guests keep them in this browser, and they never mix with the shared puzzle catalog.
import { Chess, type Square } from 'chess.js';
import { apiFetch } from './api';
import { REVIEW_DEPTH, analyseGame, type ReviewMove } from './classify';
import { ENGINE_NAME, evaluate, winChance } from './engine';
import { allGames, getGame, kvGet, kvSet } from './storage';
import { useStore } from './store';
import { dayKey } from './streak';
import type { Game, OwnPuzzle, OwnPuzzleKind } from './types';

export type Found = Pick<OwnPuzzle, 'ply' | 'fen' | 'moves' | 'themes' | 'mistake' | 'playedSan'>;

const MISSED: string[] = ['mistake', 'miss', 'blunder'];
const GOOD: string[] = ['brilliant', 'great'];
export const isMissed = (p: { mistake: OwnPuzzleKind }) => MISSED.includes(p.mistake);
/** The best move must beat the second by this many points of win chance (the same rule as a Great move). */
const MIN_GAP = 10;
/** Below this win chance even the best move is losing: nothing worth finding. */
const MIN_WIN = 40;
const MAX_PLAYER_MOVES = 3;
const MAX_PER_GAME = 3;
/** How many puzzles make a day's set. */
export const DAILY = 5;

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

/** The piece and square of the answer: two puzzles that share it teach the same thing. */
function ideaOf(f: Found): string {
  const c = new Chess(f.fen);
  c.move(uciMove(f.moves[0]));
  return `${c.get(f.moves[1].slice(0, 2) as Square)?.type}${f.moves[1].slice(2, 4)}`;
}

/** Whether the game went through `b` while playing out the line of `a`, a move the player found. */
const covers = (a: Found, b: Found) => a.mistake === 'found' && a.ply < b.ply && b.ply <= a.ply + a.moves.length - 2;
const sameIdea = (a: Found, b: Found) => ideaOf(a) === ideaOf(b) || covers(a, b) || covers(b, a);

/** The player's own checkmate as a puzzle, straight from the moves of the game. */
export function checkmatePuzzle(game: Game): Found | null {
  if (game.endReason !== 'mate') return null;
  try {
    const c = new Chess();
    c.loadPgn(game.pgn);
    const h = c.history({ verbose: true });
    const last = h[h.length - 1], before = h[h.length - 2];
    if (!before || last.color !== game.playerColor || !c.isCheckmate()) return null;
    return {
      ply: h.length - 1, fen: before.before, moves: [before.lan, last.lan],
      themes: ['mateIn1'], mistake: 'checkmate', playedSan: last.san,
    };
  } catch { return null; }
}

/**
 * Finds up to three puzzles in a reviewed game: missed chances with one clear answer first (the worst ones),
 * then the player's checkmate and the best moves they found. Null if stopped.
 * A checkmate alone is not kept: the player is asked instead.
 */
async function extract(game: Game, moves: ReviewMove[], alive: () => boolean, onProgress: (p: number) => void): Promise<Found[] | null> {
  const mine = moves
    .map((m, ply) => ({ m, ply, before: moves[ply - 1] }))
    .filter(({ m, before }) => m.color === game.playerColor && m.fenBefore && before?.fenBefore && before.uci);
  const missed = mine.filter(({ m }) => MISSED.includes(m.rating)).sort((a, b) => b.m.loss - a.m.loss);
  // Taking back on the same square is an only move too, but there is nothing to find.
  const good = mine
    .filter(({ m, before }) => GOOD.includes(m.rating) && !m.san.includes('#') && m.uci.slice(2, 4) !== before.uci.slice(2, 4))
    .sort((a, b) => Number(b.m.rating === 'brilliant') - Number(a.m.rating === 'brilliant') || b.ply - a.ply);
  const found: Found[] = [];
  const add = (f: Found) => { if (!found.some((x) => sameIdea(x, f))) found.push(f); };
  const total = missed.length + good.length;
  let checked = 0;
  const search = async (list: typeof mine, kind: 'missed' | 'found') => {
    for (const { m, ply, before } of list) {
      if (found.length >= MAX_PER_GAME) break;
      const s = await solve(m.fenBefore);
      if (!alive()) return false;
      // As in every Tempo puzzle, the board opens one move earlier and the opponent plays first.
      if (s && (kind === 'missed' || s.moves[0] === m.uci)) {
        add({
          ply, fen: before.fenBefore, moves: [before.uci, ...s.moves], themes: s.themes,
          mistake: kind === 'found' ? 'found' : m.rating as OwnPuzzleKind, playedSan: m.san,
        });
      }
      onProgress(++checked / total);
    }
    return true;
  };
  if (!await search(missed, 'missed')) return null;
  const mate = checkmatePuzzle(game);
  if (mate && found.length < MAX_PER_GAME) add(mate);
  if (!await search(good, 'found')) return null;
  if (found.length === 1 && found[0].mistake === 'checkmate') return [];
  return found.sort((a, b) => a.ply - b.ply);
}

const remote = () => useStore.getState().mode === 'remote';
/** Own puzzles are never rated; the shared puzzle type asks for a number. */
const unrated = (list: OwnPuzzle[]): OwnPuzzle[] => list.map((p) => ({ ...p, rating: 0 }));

const localPuzzles = async () => (await kvGet<OwnPuzzle[]>('ownPuzzles')) ?? [];
/** Guests' puzzles, with the facts of the game each one came from. */
const withGame = (list: OwnPuzzle[], games: Game[]): OwnPuzzle[] => {
  const byId = new Map(games.map((g) => [g.id, g]));
  return list.map((p) => {
    const g = byId.get(p.gameId);
    return g ? { ...p, result: g.result, endReason: g.endReason, source: g.imported ? g.imported.source ?? 'pgn' : 'tempo', timeClass: g.imported?.timeClass } : p;
  });
};
const localSearched = async () => (await kvGet<string[]>('ownPuzzleGames')) ?? [];

/** All the player's puzzles, and the reviewed games not searched yet. */
export async function loadOwnPuzzles(): Promise<{ puzzles: OwnPuzzle[]; pendingGames: string[] }> {
  if (remote()) {
    const r = await apiFetch<{ puzzles: OwnPuzzle[]; pendingGames: string[] }>('/own-puzzles');
    return { ...r, puzzles: unrated(r.puzzles) };
  }
  const [puzzles, searched, games] = await Promise.all([localPuzzles(), localSearched(), allGames()]);
  puzzles.sort((a, b) => b.playedAt.localeCompare(a.playedAt) || a.ply - b.ply);
  return { puzzles: withGame(puzzles, games), pendingGames: games.filter((g) => g.review && !searched.includes(g.id)).map((g) => g.id) };
}

export async function loadGamePuzzles(gameId: string): Promise<{ puzzles: OwnPuzzle[]; extracted: boolean }> {
  if (remote()) {
    const r = await apiFetch<{ puzzles: OwnPuzzle[]; extracted: boolean }>(`/own-puzzles/games/${encodeURIComponent(gameId)}`);
    return { ...r, puzzles: unrated(r.puzzles) };
  }
  const [puzzles, searched, game] = await Promise.all([localPuzzles(), localSearched(), getGame(gameId)]);
  const mine = puzzles.filter((p) => p.gameId === gameId).sort((a, b) => a.ply - b.ply);
  return { puzzles: withGame(mine, game ? [game] : []), extracted: searched.includes(gameId) };
}

/** Adds puzzles to a game and marks it as searched. One that is already there stays as it is. Returns all of the game's puzzles. */
export async function savePuzzles(game: Game, found: Found[]): Promise<OwnPuzzle[]> {
  if (remote()) {
    const r = await apiFetch<{ puzzles: OwnPuzzle[] }>(`/own-puzzles/games/${encodeURIComponent(game.id)}`, { method: 'PUT', bodyJson: { puzzles: found.map(({ ply, fen, moves, themes, mistake, playedSan }) => ({ ply, fen, moves, themes, mistake, playedSan })) } });
    return unrated(r.puzzles);
  }
  const imported = game.imported && (game.playerColor === 'w' ? game.imported.black : game.imported.white);
  const mine: OwnPuzzle[] = found.map((f) => ({
    ...f, id: crypto.randomUUID(), rating: 0, gameId: game.id, opponentId: game.opponentId, opponentName: imported,
    playedAt: game.playedAt, attempts: 0, solved: false,
  }));
  const [puzzles, searched] = await Promise.all([localPuzzles(), localSearched()]);
  const has = new Set(puzzles.filter((p) => p.gameId === game.id).map((p) => p.ply));
  await kvSet('ownPuzzles', [...puzzles, ...mine.filter((p) => !has.has(p.ply))]);
  if (!searched.includes(game.id)) await kvSet('ownPuzzleGames', [...searched, game.id]);
  return (await loadGamePuzzles(game.id)).puzzles;
}

export async function deletePuzzle(id: string): Promise<void> {
  if (remote()) {
    await apiFetch(`/own-puzzles/${encodeURIComponent(id)}`, { method: 'DELETE' });
    return;
  }
  await kvSet('ownPuzzles', (await localPuzzles()).filter((p) => p.id !== id));
}

/** Searches one reviewed game and saves what it finds. Null if stopped halfway. */
export async function searchGame(game: Game, moves: ReviewMove[], alive: () => boolean, onProgress: (p: number) => void = () => {}) {
  const found = await extract(game, moves, alive, onProgress);
  return found && alive() ? savePuzzles(game, found) : null;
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

const triedToday = (p: OwnPuzzle) => !!p.lastAttemptAt && dayKey(new Date(p.lastAttemptAt)) === dayKey();

export type PuzzleState = 'new' | 'solved' | 'tomorrow' | 'again';
/** A puzzle that was not solved cleanly comes back the next day. */
export const stateOf = (p: OwnPuzzle): PuzzleState => (p.solved ? 'solved' : !p.attempts ? 'new' : triedToday(p) ? 'tomorrow' : 'again');
export const isDue = (p: OwnPuzzle) => !p.solved && !triedToday(p);

/** One game's puzzles to solve now. When none is due, the open ones; when all are solved, all again. */
export function practiceQueue(list: OwnPuzzle[]): OwnPuzzle[] {
  const due = list.filter(isDue), open = list.filter((p) => !p.solved);
  return [...(due.length ? due : open.length ? open : list)].sort((a, b) => a.ply - b.ply);
}

/** Up to `n` due puzzles from as many games as possible, newest games first, missed chances before the rest. */
export function mixedSet(list: OwnPuzzle[], n = DAILY): OwnPuzzle[] {
  const byGame = new Map<string, OwnPuzzle[]>();
  const missedFirst = (a: OwnPuzzle, b: OwnPuzzle) => Number(isMissed(b)) - Number(isMissed(a));
  for (const p of list.filter(isDue).sort((a, b) => b.playedAt.localeCompare(a.playedAt) || missedFirst(a, b) || a.ply - b.ply)) {
    byGame.set(p.gameId, [...(byGame.get(p.gameId) ?? []), p]);
  }
  const games = [...byGame.values()], set: OwnPuzzle[] = [];
  for (let round = 0; set.length < n && games.some((g) => g[round]); round++) {
    set.push(...games.flatMap((g) => g[round] ?? []).sort(missedFirst).slice(0, n - set.length));
  }
  return set.sort(missedFirst);
}

/** How many of today's set are left. */
export const leftToday = (list: OwnPuzzle[]) => Math.max(0, DAILY - list.filter(triedToday).length);

/** The position the player solves from: the opponent has just moved. */
export function puzzleStart(p: Pick<OwnPuzzle, 'fen' | 'moves'>): { fen: string; lastMove: { from: string; to: string }; side: 'w' | 'b' } {
  const c = new Chess(p.fen);
  const m = c.move(uciMove(p.moves[0]));
  return { fen: c.fen(), lastMove: { from: m.from, to: m.to }, side: c.turn() };
}

/** The number of the move the player has to find, as written in the game. */
export function puzzleMoveNo(p: Pick<OwnPuzzle, 'fen'>): number {
  const [, turn, , , , n] = p.fen.split(' ');
  return Number(n) + (turn === 'b' ? 1 : 0);
}
