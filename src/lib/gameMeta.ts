// Small helpers shared by Home, Progress, Play and Review. They live here, not in those pages,
// so the home screen can use them without loading the whole Play or Review screen at startup.
import { CHARACTERS } from '../content/characters';
import { t } from '../content/strings';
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
