import { create } from 'zustand';
import type { Game, Player, PuzzleAttempt, Rating } from './types';
import { kvGet, kvSet, allGames, allAttempts, saveGame, addAttempt } from './storage';
import { newRating, glicko2 } from './rating';
import { type Activity, dayKey, dayCounts, extendStreak } from './streak';
import { newlyEarned } from './awards';
import { characterById } from '../content/characters';
import { sound } from './sound';
import type { OpeningDef } from '../content/openings';
import { migrate, type Card } from './fsrs';

export interface LessonState { page: number; done: boolean; doneAt?: string }

interface State {
  ready: boolean;
  player: Player;
  games: Game[];
  attempts: PuzzleAttempt[];
  activity: Activity;
  lessons: Record<string, LessonState>;
  scenarios: Record<string, string>;
  srs: Record<string, Card>;
  /** Arena rating per repertoire id. */
  arena: Record<string, Rating>;
  awards: Record<string, string>;
  customOpenings: OpeningDef[];
  /** Award ids earned since the last time the toast was shown. */
  freshAwards: string[];

  init: () => Promise<void>;
  updatePlayer: (fn: (p: Player) => Player) => void;
  recordGame: (g: Game) => Promise<Game>;
  /** Save games from a PGN: no rating, streak or award changes. */
  importGames: (gs: Game[]) => Promise<void>;
  updateGame: (g: Game) => Promise<void>;
  recordAttempt: (a: PuzzleAttempt, opts: { ratingFn?: (p: Player) => Player }) => Promise<void>;
  recordLesson: (courseId: string, page: number, done: boolean) => void;
  recordScenario: (id: string) => void;
  setSrs: (lineId: string, card: Card) => void;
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

export const useStore = create<State>((set, get) => {
  /** Count today's activity, extend the streak and check awards. */
  const bump = (kind: 'games' | 'puzzles' | 'lessons') => {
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
    checkAwards();
  };

  const checkAwards = () => {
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
    player: defaultPlayer(),
    games: [],
    attempts: [],
    activity: {},
    lessons: {},
    scenarios: {},
    srs: {},
    arena: {},
    awards: {},
    customOpenings: [],
    freshAwards: [],

    init: async () => {
      if (get().ready) return;
      const [player, games, attempts, activity, lessons, scenarios, srsRaw, awards, customOpenings, arena] = await Promise.all([
        kvGet<Player>('player'), allGames(), allAttempts(), kvGet<Activity>('activity'),
        kvGet<Record<string, LessonState>>('lessons'), kvGet<Record<string, string>>('scenarios'),
        kvGet<Record<string, unknown>>('srs'), kvGet<Record<string, string>>('awards'), kvGet<OpeningDef[]>('customOpenings'),
        kvGet<Record<string, Rating>>('arena'),
      ]);
      const srs: Record<string, Card> = {};
      for (const [k, v] of Object.entries(srsRaw ?? {})) { const c = migrate(v); if (c) srs[k] = c; }
      const p = player ?? defaultPlayer();
      if (!player) await persist.player(p);
      sound.enabled = p.settings.sound;
      set({
        ready: true, player: p, games, attempts, activity: activity ?? {}, lessons: lessons ?? {},
        scenarios: scenarios ?? {}, srs, arena: arena ?? {}, awards: awards ?? {}, customOpenings: customOpenings ?? [],
      });
    },

    updatePlayer: (fn) => {
      const player = fn(get().player);
      sound.enabled = player.settings.sound;
      set({ player });
      persist.player(player);
    },

    importGames: async (gs) => {
      for (const g of gs) await saveGame(g);
      const ids = new Set(gs.map((g) => g.id));
      const all = [...gs, ...get().games.filter((x) => !ids.has(x.id))];
      all.sort((a, b) => b.playedAt.localeCompare(a.playedAt));
      set({ games: all });
    },

    recordGame: async (g) => {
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
      bump('games');
      return g;
    },

    updateGame: async (g) => {
      await saveGame(g);
      set({ games: get().games.map((x) => (x.id === g.id ? g : x)) });
      checkAwards();
    },

    recordAttempt: async (a, { ratingFn }) => {
      await addAttempt(a);
      let player = get().player;
      if (ratingFn) player = ratingFn(player);
      player = { ...player, puzzlePoints: player.puzzlePoints + a.points };
      set({ attempts: [...get().attempts, a], player });
      persist.player(player);
      if (a.solved) bump('puzzles');
      else checkAwards();
    },

    recordLesson: (courseId, page, done) => {
      const prev = get().lessons[courseId];
      const wasDone = prev?.done;
      const lessons = { ...get().lessons, [courseId]: { page, done: done || !!wasDone, doneAt: done && !wasDone ? new Date().toISOString() : prev?.doneAt } };
      set({ lessons });
      kvSet('lessons', lessons);
      if (done && !wasDone) bump('lessons');
    },

    recordScenario: (id) => {
      if (get().scenarios[id]) return;
      const scenarios = { ...get().scenarios, [id]: new Date().toISOString() };
      set({ scenarios });
      kvSet('scenarios', scenarios);
    },

    setSrs: (lineId, card) => {
      const all = { ...get().srs, [lineId]: card };
      set({ srs: all });
      kvSet('srs', all);
    },

    setArena: (repId, r) => {
      const arena = { ...get().arena, [repId]: r };
      set({ arena });
      kvSet('arena', arena);
    },

    clearFreshAwards: () => set({ freshAwards: [] }),

    addOpening: (o) => {
      const customOpenings = [...get().customOpenings, o];
      set({ customOpenings });
      kvSet('customOpenings', customOpenings);
    },
  };
});
