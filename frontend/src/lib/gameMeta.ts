// Small helpers shared by Home, Progress, Play and Review. They live here, not in those pages,
// so the home screen can use them without loading the whole Play or Review screen at startup.
import { CHARACTERS } from '../content/characters';
import { t } from '../content/strings';
import { locale } from './i18n';
import type { Game } from './types';

/** The first opponent rated above the player (the strongest one if none is). */
export function recommendedId(rating: number): string {
  return (CHARACTERS.find((c) => c.rating > rating) ?? CHARACTERS[CHARACTERS.length - 1]).id;
}

export function resultWord(g: Game) {
  const open = g.result === '*';
  const draw = g.result === '1/2-1/2';
  const won = !draw && !open && (g.result === '1-0') === (g.playerColor === 'w');
  return { won, draw, open, verb: open ? t.review.verb.played : draw ? t.review.verb.drew : won ? t.review.verb.beat : t.review.verb.lost };
}

const SITES: Record<string, string> = { tempo: 'Tempo', chesscom: 'Chess.com', lichess: 'Lichess', pgn: 'PGN' };
export const sourceKey = (g: Game) => (g.imported ? g.imported.source ?? 'pgn' : 'tempo');
export const sourceName = (source: string) => SITES[source] ?? source;
/** "Rapid", "Blitz"... for the sites' own names of a format. */
export const formatName = (timeClass?: string) => (timeClass ? t.ownPuzzles.timeClass[timeClass.toLowerCase()] ?? timeClass : undefined);

/** "You beat Juniper", from the result and the side the player had. */
export function gameTitle(name: string, result: Game['result'] | undefined, side: 'w' | 'b'): string {
  const s = t.ownPuzzles;
  if (!result || result === '*') return s.played(name);
  if (result === '1/2-1/2') return s.drewWith(name);
  return (result === '1-0') === (side === 'w') ? s.beat(name) : s.lostTo(name);
}

/** "Dec 24", with the year when it is not this one. */
export function shortDate(iso: string): string {
  const d = new Date(iso);
  const year = d.getFullYear() === new Date().getFullYear() ? undefined : 'numeric';
  return d.toLocaleDateString(locale, { month: 'short', day: 'numeric', year });
}
