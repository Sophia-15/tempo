import type { Award, Game, Player } from './types';
import { CHARACTERS } from '../content/characters';
import { t } from '../content/strings';
import { openingName } from './openingNames';

export interface AwardDef { id: string; label: string; mark: string; color: string; test: (s: AwardState) => boolean }
export interface AwardState { player: Player; games: Game[]; streakBest: number }

const wins = (s: AwardState) =>
  s.games.filter((g) => !g.imported && ((g.result === '1-0' && g.playerColor === 'w') || (g.result === '0-1' && g.playerColor === 'b')));

export const ACHIEVEMENTS: AwardDef[] = [
  { id: 'first-win', label: t.awards.names['first-win'], mark: '1', color: 'var(--coral)', test: (s) => wins(s).length >= 1 },
  { id: 'first-mate', label: t.awards.names['first-mate'], mark: '#', color: 'var(--ink)', test: (s) => wins(s).some((g) => g.endReason === 'mate') },
  {
    id: 'first-brilliant', label: t.awards.names['first-brilliant'], mark: '!!', color: 'var(--teal)',
    test: (s) => s.games.some((g) => !g.imported && g.review?.moves.some((m, i) => m.rating === 'brilliant' && moverColor(g, i) === g.playerColor)),
  },
  { id: 'wins-10', label: t.awards.names['wins-10'], mark: '10', color: 'var(--good)', test: (s) => wins(s).length >= 10 },
  { id: 'wins-50', label: t.awards.names['wins-50'], mark: '50', color: 'var(--good)', test: (s) => wins(s).length >= 50 },
  { id: 'wins-100', label: t.awards.names['wins-100'], mark: '100', color: 'var(--good)', test: (s) => wins(s).length >= 100 },
  { id: 'puz-1000', label: t.awards.names['puz-1000'], mark: '1000', color: 'var(--sun)', test: (s) => (s.player.puzzle.best ?? s.player.puzzle.value) >= 1000 && s.player.puzzle.history.length > 1 },
  { id: 'puz-1300', label: t.awards.names['puz-1300'], mark: '1300', color: 'var(--sun)', test: (s) => (s.player.puzzle.best ?? 0) >= 1300 },
  { id: 'puz-1600', label: t.awards.names['puz-1600'], mark: '1600', color: 'var(--sun)', test: (s) => (s.player.puzzle.best ?? 0) >= 1600 },
  { id: 'streak-7', label: t.awards.names['streak-7'], mark: '7', color: 'var(--coral)', test: (s) => s.streakBest >= 7 },
  { id: 'streak-17', label: t.awards.names['streak-17'], mark: '17', color: 'var(--coral)', test: (s) => s.streakBest >= 17 },
  { id: 'streak-30', label: t.awards.names['streak-30'], mark: '30', color: 'var(--coral)', test: (s) => s.streakBest >= 30 },
  { id: 'streak-100', label: t.awards.names['streak-100'], mark: '100', color: 'var(--coral)', test: (s) => s.streakBest >= 100 },
  ...CHARACTERS.map((c) => ({
    id: `beat-${c.id}`, label: t.awards.beat(c.first), mark: c.first[0], color: c.ink,
    test: (s: AwardState) => wins(s).some((g) => g.opponentId === c.id && !g.startFen),
  })),
];

/** The colour that made ply i (0-based) of a game. */
export function moverColor(g: Game, i: number): 'w' | 'b' {
  const startsBlack = g.startFen?.split(' ')[1] === 'b';
  const even = i % 2 === 0;
  return startsBlack ? (even ? 'b' : 'w') : even ? 'w' : 'b';
}

const FAMILY_COLORS = ['var(--coral)', 'var(--cobalt)', 'var(--berry)', 'var(--teal)', 'var(--violet)', 'var(--sun)', 'var(--good)'];

export function openingFamily(name: string): string {
  return name.split(':')[0].trim();
}

/** All awards with earnedAt filled in from the stored map. */
export function listAwards(earned: Record<string, string>, games: Game[]): Award[] {
  const ach: Award[] = ACHIEVEMENTS.map((a) => ({ id: a.id, kind: 'achievement', label: a.label, mark: a.mark, color: a.color, earnedAt: earned[a.id] }));
  const counts = new Map<string, number>();
  for (const g of games) if (g.opening) counts.set(openingFamily(g.opening.name), (counts.get(openingFamily(g.opening.name)) ?? 0) + 1);
  const ops: Award[] = [...counts.entries()]
    .filter(([, n]) => n >= 3)
    .sort((a, b) => b[1] - a[1])
    .map(([fam, n], i) => ({
      id: `op-${fam}`, kind: 'opening', label: openingName(fam), mark: String(n), color: FAMILY_COLORS[i % FAMILY_COLORS.length],
      earnedAt: earned[`op-${fam}`] ?? new Date().toISOString(),
    }));
  return [...ach, ...ops];
}

export function newlyEarned(state: AwardState, earned: Record<string, string>): string[] {
  return ACHIEVEMENTS.filter((a) => !earned[a.id] && a.test(state)).map((a) => a.id);
}
