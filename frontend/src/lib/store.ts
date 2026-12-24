import { create } from 'zustand';
import type { Game, OwnPuzzle, Player, PuzzleAttempt, Rating } from './types';
import { kvGet, kvSet, allGames, allAttempts, saveGame, addAttempt } from './storage';
import { apiFetch } from './api';
import { newRating, glicko2 } from './rating';
import { type Activity, dayKey, dayCounts, extendStreak } from './streak';
import { newlyEarned } from './awards';
import { characterById } from '../content/characters';
import { sound } from './sound';
import type { OpeningDef } from '../content/openings';
import { migrate, type Card, type Grade } from './fsrs';

export interface LessonState { page: number; done: boolean; doneAt?: string }
export interface ThemeStatRow { theme: string; solved: number; n: number; pct: number }

interface BootstrapResponse {
  profile: {
    id: string;
    displayName: string;
    createdAt: string;
    rapid: Rating;
    puzzle: Rating;
    streak: Player['streak'];
    puzzlePoints: number;
    puzzleBest?: number;
    season: number;
    rushBest?: Record<string, number>;
  };
  preferences: {
    difficulty: Player['settings']['difficulty'];
    sound: boolean;
  };
  activity: Activity;
  lessons: Record<string, LessonState>;
  srs: Record<string, Card>;
  arena: Record<string, Rating>;
  awards: Record<string, string>;
  customOpenings: OpeningDef[];
  themeStats: ThemeStatRow[];
  dailyPuzzleIds: string[];
}

interface State {
  ready: boolean;
  mode: 'local' | 'remote';
  player: Player;
  games: Game[];
  attempts: PuzzleAttempt[];
  activity: Activity;
  lessons: Record<string, LessonState>;
  srs: Record<string, Card>;
  /** Arena rating per repertoire id. */
  arena: Record<string, Rating>;
  awards: Record<string, string>;
  customOpenings: OpeningDef[];
  /** Pre-aggregated theme stats from SQLite when authenticated. */
  remoteThemeStats: ThemeStatRow[] | null;
  /** Award ids earned since the last time the toast was shown. */
  freshAwards: string[];

  init: () => Promise<void>;
  hydrateFromRemote: () => Promise<void>;
  resetToLocal: () => Promise<void>;
  updatePlayer: (fn: (p: Player) => Player) => void;
  recordGame: (g: Game) => Promise<Game>;
  /** Save games from a PGN: no rating, streak or award changes. */
  importGames: (gs: Game[]) => Promise<void>;
  updateGame: (g: Game) => Promise<void>;
  recordAttempt: (a: PuzzleAttempt, opts: { ratingFn?: (p: Player) => Player; mode?: string; missed?: boolean; hintAfterMiss?: boolean; correctMoves?: number }) => Promise<void>;
  /** Practice on a puzzle from the player's own games: no rating or points, but it counts for the streak. */
  recordOwnPuzzle: (p: OwnPuzzle, r: { solved: boolean; usedHint: boolean }) => Promise<void>;
  recordLesson: (courseId: string, page: number, done: boolean) => void;
  setSrs: (lineId: string, card: Card, grade?: Grade) => void;
  setArena: (repId: string, r: Rating) => void;
  clearFreshAwards: () => void;
  addOpening: (o: OpeningDef) => void;
}

function defaultPlayer(): Player {
  return {
    id: crypto.randomUUID(),
    name: '',
    createdAt: new Date().toISOString(),
    rapid: newRating(800),
    puzzle: newRating(1000),
    streak: { current: 0, best: 0, lastDay: '' },
    puzzlePoints: 0,
    settings: { difficulty: 'standard', sound: true },
  };
}

const persist = {
  player: (p: Player) => kvSet('player', p),
  activity: (a: Activity) => kvSet('activity', a),
};

async function loadLocalState() {
  const [player, games, attempts, activity, lessons, srsRaw, awards, customOpenings, arena] = await Promise.all([
    kvGet<Player>('player'), allGames(), allAttempts(), kvGet<Activity>('activity'),
    kvGet<Record<string, LessonState>>('lessons'),
    kvGet<Record<string, unknown>>('srs'), kvGet<Record<string, string>>('awards'), kvGet<OpeningDef[]>('customOpenings'),
    kvGet<Record<string, Rating>>('arena'),
  ]);
  const srs: Record<string, Card> = {};
  for (const [k, v] of Object.entries(srsRaw ?? {})) {
    const c = migrate(v);
    if (c) srs[k] = c;
  }
  const p = player ?? defaultPlayer();
  if (!player) await persist.player(p);
  return {
    player: p,
    games,
    attempts,
    activity: activity ?? {},
    lessons: lessons ?? {},
    srs,
    arena: arena ?? {},
    awards: awards ?? {},
    customOpenings: customOpenings ?? [],
  };
}

export const useStore = create<State>((set, get) => {
  const pushAwards = (ids?: string[]) => {
    if (!ids?.length) return;
    const now = new Date().toISOString();
    const next = { ...get().awards };
    ids.forEach((id) => { next[id] = next[id] ?? now; });
    set({ awards: next, freshAwards: [...get().freshAwards, ...ids] });
  };

  /** Count today's activity, extend the streak and check awards (local Guest mode). */
  const bumpLocal = (kind: 'games' | 'puzzles' | 'lessons') => {
    const today = dayKey();
    const activity = { ...get().activity };
    const t = activity[today] ? { ...activity[today] } : { games: 0, puzzles: 0, lessons: 0 };
    t[kind] += 1;
    activity[today] = t;
    let player = get().player;
    if (dayCounts(t)) {
      const streak = extendStreak(player.streak, today);
      if (streak !== player.streak) player = { ...player, streak };
    }
    set({ activity, player });
    persist.activity(activity);
    persist.player(player);
    checkAwardsLocal();
  };

  const checkAwardsLocal = () => {
    const { player, games, awards } = get();
    const ids = newlyEarned({ player, games, streakBest: player.streak.best }, awards);
    if (!ids.length) return;
    const now = new Date().toISOString();
    const next = { ...awards };
    ids.forEach((id) => (next[id] = now));
    set({ awards: next, freshAwards: [...get().freshAwards, ...ids] });
    kvSet('awards', next);
  };

  return {
    ready: false,
    mode: 'local',
    player: defaultPlayer(),
    games: [],
    attempts: [],
    activity: {},
    lessons: {},
    srs: {},
    arena: {},
    awards: {},
    customOpenings: [],
    remoteThemeStats: null,
    freshAwards: [],

    init: async () => {
      if (get().ready) return;
      const local = await loadLocalState();
      sound.enabled = local.player.settings.sound;
      set({ ready: true, mode: 'local', remoteThemeStats: null, ...local });
    },

    hydrateFromRemote: async () => {
      const [boot, gameList] = await Promise.all([
        apiFetch<BootstrapResponse>('/me/bootstrap'),
        apiFetch<{ games: Game[]; nextCursor: string }>('/games?limit=100'),
      ]);
      const p: Player = {
        id: boot.profile.id,
        name: boot.profile.displayName,
        createdAt: boot.profile.createdAt,
        rapid: {
          ...boot.profile.rapid,
          history: boot.profile.rapid.history?.length
            ? boot.profile.rapid.history
            : [{ date: boot.profile.createdAt, value: boot.profile.rapid.value }],
        },
        puzzle: {
          ...boot.profile.puzzle,
          history: boot.profile.puzzle.history?.length
            ? boot.profile.puzzle.history
            : [{ date: boot.profile.createdAt, value: boot.profile.puzzle.value }],
        },
        streak: boot.profile.streak,
        puzzlePoints: boot.profile.puzzlePoints,
        puzzleBest: boot.profile.puzzleBest,
        season: boot.profile.season,
        rushBest: boot.profile.rushBest ?? {},
        settings: {
          difficulty: boot.preferences.difficulty,
          sound: boot.preferences.sound,
        },
      };
      sound.enabled = p.settings.sound;
      const dailyAttempts: PuzzleAttempt[] = (boot.dailyPuzzleIds ?? []).map((puzzleId) => ({
        puzzleId,
        mode: 'daily',
        solved: true,
        usedHint: false,
        seconds: 0,
        ratingDelta: 0,
        points: 0,
        at: new Date().toISOString(),
      }));
      set({
        ready: true,
        mode: 'remote',
        player: p,
        games: gameList.games ?? [],
        attempts: dailyAttempts,
        activity: boot.activity ?? {},
        lessons: boot.lessons ?? {},
        srs: boot.srs ?? {},
        arena: boot.arena ?? {},
        awards: boot.awards ?? {},
        customOpenings: boot.customOpenings ?? [],
        remoteThemeStats: boot.themeStats ?? [],
      });
    },

    resetToLocal: async () => {
      const local = await loadLocalState();
      sound.enabled = local.player.settings.sound;
      set({ ready: true, mode: 'local', remoteThemeStats: null, ...local });
    },

    updatePlayer: (fn) => {
      const player = fn(get().player);
      sound.enabled = player.settings.sound;
      set({ player });
      if (get().mode === 'local') persist.player(player);
    },

    importGames: async (gs) => {
      if (get().mode === 'remote') {
        await apiFetch('/games/import/pgn', { method: 'POST', bodyJson: { games: gs } });
        const refreshed = await apiFetch<{ games: Game[] }>('/games?limit=100');
        set({ games: refreshed.games ?? [] });
        return;
      }
      for (const g of gs) await saveGame(g);
      const ids = new Set(gs.map((g) => g.id));
      const all = [...gs, ...get().games.filter((x) => !ids.has(x.id))];
      all.sort((a, b) => b.playedAt.localeCompare(a.playedAt));
      set({ games: all });
    },

    recordGame: async (g) => {
      if (get().mode === 'remote') {
        const res = await apiFetch<{
          game: Game;
          rapidValue: number;
          rapidRd: number;
          rapidVol: number;
          rapidBest: number;
          freshAwards: string[];
        }>('/games', { method: 'POST', bodyJson: g });
        const cur = get().player;
        const rapid: Rating = {
          value: res.rapidValue,
          rd: res.rapidRd,
          vol: res.rapidVol,
          best: res.rapidBest,
          history: [...cur.rapid.history, { date: res.game.playedAt, value: res.rapidValue }].slice(-2000),
        };
        const today = dayKey();
        const activity = { ...get().activity };
        const day = activity[today] ? { ...activity[today] } : { games: 0, puzzles: 0, lessons: 0 };
        day.games += 1;
        activity[today] = day;
        const streak = dayCounts(day) ? extendStreak(cur.streak, today) : cur.streak;
        set({
          player: { ...cur, rapid, streak },
          activity,
          games: [res.game, ...get().games.filter((x) => x.id !== res.game.id)],
        });
        pushAwards(res.freshAwards);
        return res.game;
      }

      let player = get().player;
      // Rated: games against a character from the normal start position.
      if (!g.startFen) {
        const c = characterById(g.opponentId);
        const score = g.result === '1/2-1/2' ? 0.5 : (g.result === '1-0') === (g.playerColor === 'w') ? 1 : 0;
        const before = player.rapid.value;
        const rapid = glicko2(player.rapid, c.rating, 50, score);
        player = { ...player, rapid };
        g = { ...g, ratingAfter: rapid.value, ratingDelta: rapid.value - before };
      }
      await saveGame(g);
      set({ player, games: [g, ...get().games.filter((x) => x.id !== g.id)] });
      persist.player(player);
      bumpLocal('games');
      return g;
    },

    updateGame: async (g) => {
      if (get().mode === 'remote') {
        if (g.review) {
          const res = await apiFetch<{ saved: boolean; freshAwards: string[] }>(
            `/games/${encodeURIComponent(g.id)}/review`,
            { method: 'PUT', bodyJson: g.review },
          );
          pushAwards(res.freshAwards);
        }
        set({ games: get().games.map((x) => (x.id === g.id ? g : x)) });
        return;
      }
      await saveGame(g);
      set({ games: get().games.map((x) => (x.id === g.id ? g : x)) });
      checkAwardsLocal();
    },

    recordAttempt: async (a, { ratingFn, mode, missed, hintAfterMiss, correctMoves }) => {
      if (get().mode === 'remote') {
        const res = await apiFetch<{
          attempt: PuzzleAttempt;
          ratingDelta: number;
          puzzleValue: number;
          puzzleRd: number;
          puzzleVol: number;
          puzzleBest: number;
          hardestBest?: number;
          puzzlePoints: number;
          freshAwards: string[];
        }>(`/puzzles/${encodeURIComponent(a.puzzleId)}/attempts`, {
          method: 'POST',
          bodyJson: {
            mode: mode ?? a.mode,
            solved: a.solved,
            usedHint: a.usedHint,
            missed: !!missed,
            hintAfterMiss: !!hintAfterMiss,
            seconds: a.seconds,
            correctMoves: correctMoves ?? 1,
          },
        });
        const cur = get().player;
        const puzzleRating: Rating = {
          value: res.puzzleValue,
          rd: res.puzzleRd,
          vol: res.puzzleVol,
          best: res.puzzleBest,
          history:
            res.attempt.mode === 'rated'
              ? [...cur.puzzle.history, { date: res.attempt.at, value: res.puzzleValue }].slice(-2000)
              : cur.puzzle.history,
        };
        const today = dayKey();
        const activity = { ...get().activity };
        let streak = cur.streak;
        if (a.solved) {
          const day = activity[today] ? { ...activity[today] } : { games: 0, puzzles: 0, lessons: 0 };
          day.puzzles += 1;
          activity[today] = day;
          if (dayCounts(day)) streak = extendStreak(streak, today);
        }
        set({
          attempts: [...get().attempts, res.attempt],
          activity,
          player: {
            ...cur,
            puzzle: puzzleRating,
            puzzlePoints: res.puzzlePoints,
            puzzleBest: res.hardestBest ?? cur.puzzleBest,
            streak,
          },
        });
        pushAwards(res.freshAwards);
        // Refresh pre-aggregated theme stats in background.
        void apiFetch<{ themes: ThemeStatRow[] }>('/puzzles/stats/themes?min=1')
          .then((r) => set({ remoteThemeStats: r.themes }))
          .catch(() => {});
        return;
      }

      await addAttempt(a);
      let player = get().player;
      if (ratingFn) player = ratingFn(player);
      player = { ...player, puzzlePoints: player.puzzlePoints + a.points };
      set({ attempts: [...get().attempts, a], player });
      persist.player(player);
      if (a.solved) bumpLocal('puzzles');
      else checkAwardsLocal();
    },

    recordOwnPuzzle: async (p, { solved, usedHint }) => {
      if (get().mode === 'remote') {
        const res = await apiFetch<{ freshAwards: string[] }>(`/own-puzzles/${encodeURIComponent(p.id)}/attempts`, {
          method: 'POST', bodyJson: { solved, usedHint },
        });
        if (solved) {
          const today = dayKey();
          const day = { ...(get().activity[today] ?? { games: 0, puzzles: 0, lessons: 0 }) };
          day.puzzles += 1;
          const player = get().player;
          set({
            activity: { ...get().activity, [today]: day },
            player: dayCounts(day) ? { ...player, streak: extendStreak(player.streak, today) } : player,
          });
        }
        pushAwards(res.freshAwards);
        return;
      }
      const all = (await kvGet<OwnPuzzle[]>('ownPuzzles')) ?? [];
      await kvSet('ownPuzzles', all.map((x) => (x.id === p.id
        ? { ...x, attempts: x.attempts + 1, solved: solved && !usedHint, lastAttemptAt: new Date().toISOString() } : x)));
      if (solved) bumpLocal('puzzles');
    },

    recordLesson: (courseId, page, done) => {
      const prev = get().lessons[courseId];
      const wasDone = prev?.done;
      const nextLesson: LessonState = {
        page,
        done: done || !!wasDone,
        doneAt: done && !wasDone ? new Date().toISOString() : prev?.doneAt,
      };
      const lessons = { ...get().lessons, [courseId]: nextLesson };
      set({ lessons });
      if (get().mode === 'remote') {
        void apiFetch<{ lesson: LessonState; freshAwards: string[] }>(
          `/lessons/${encodeURIComponent(courseId)}/progress`,
          { method: 'PUT', bodyJson: { page, done } },
        )
          .then((res) => pushAwards(res.freshAwards))
          .catch(() => {});
        return;
      }
      kvSet('lessons', lessons);
      if (done && !wasDone) bumpLocal('lessons');
    },

    setSrs: (lineId, card, grade) => {
      const all = { ...get().srs, [lineId]: card };
      set({ srs: all });
      if (get().mode === 'remote' && grade) {
        void apiFetch<{ lineId: string; card: Card }>(
          `/openings/lines/${encodeURIComponent(lineId)}/review`,
          { method: 'POST', bodyJson: { grade } },
        )
          .then((res) => set({ srs: { ...get().srs, [res.lineId]: res.card } }))
          .catch(() => {});
        return;
      }
      if (get().mode === 'local') kvSet('srs', all);
    },

    setArena: (repId, r) => {
      const arena = { ...get().arena, [repId]: r };
      set({ arena });
      if (get().mode === 'local') kvSet('arena', arena);
    },

    clearFreshAwards: () => set({ freshAwards: [] }),

    addOpening: (o) => {
      if (get().mode === 'remote') {
        void apiFetch<OpeningDef>('/openings/custom', { method: 'POST', bodyJson: o })
          .then((created) => set({ customOpenings: [...get().customOpenings, created] }))
          .catch(() => {});
        return;
      }
      const customOpenings = [...get().customOpenings, o];
      set({ customOpenings });
      kvSet('customOpenings', customOpenings);
    },
  };
});
