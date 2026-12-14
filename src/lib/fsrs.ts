// FSRS-5 spaced repetition for opening lines (Free Spaced Repetition Scheduler, default weights).
// A card's stability S is the number of days until recall drops to 90%; difficulty D runs 1 to 10.
import { dayKey } from './streak';

export type Grade = 1 | 2 | 3 | 4; // again, hard, good, easy
export interface Card {
  s: number; d: number;
  /** Day the line is due, and the day it was last reviewed (YYYY-MM-DD). */
  due: string; last: string;
  reps: number; lapses: number;
  lastResult?: 'pass' | 'fail';
}

const W = [0.40255, 1.18385, 3.173, 15.69105, 7.1949, 0.5345, 1.4604, 0.0046, 1.54575, 0.1192, 1.01925, 1.9395, 0.11, 0.29605, 2.2698, 0.2315, 2.9898, 0.51655, 0.6621];
const DECAY = -0.5;
const FACTOR = 19 / 81;
const RETENTION = 0.9;
const MAX_DAYS = 365;

const clampD = (d: number) => Math.min(10, Math.max(1, d));
const initD = (g: Grade) => clampD(W[4] - Math.exp(W[5] * (g - 1)) + 1);
const daysBetween = (a: string, b: string) => Math.max(0, Math.round((new Date(b).getTime() - new Date(a).getTime()) / 86_400_000));

/** Chance of recalling a card `t` days after its last review. */
export function retrievability(t: number, s: number): number {
  return Math.pow(1 + FACTOR * t / s, DECAY);
}

function interval(s: number): number {
  return Math.min(MAX_DAYS, Math.max(1, Math.round((s / FACTOR) * (Math.pow(RETENTION, 1 / DECAY) - 1))));
}

/** Schedules a card after a review with grade `g`. A missing card is a first review. */
export function schedule(card: Card | undefined, g: Grade, now = new Date()): Card {
  const today = dayKey(now);
  let s: number, d: number;
  if (!card) {
    s = W[g - 1];
    d = initD(g);
  } else {
    const t = daysBetween(card.last, today);
    const delta = -W[6] * (g - 3);
    const dNext = card.d + delta * ((10 - card.d) / 9);
    d = clampD(W[7] * initD(4) + (1 - W[7]) * dNext);
    if (t === 0) {
      // Same-day review: short-term stability change
      s = card.s * Math.exp(W[17] * (g - 3 + W[18]));
    } else {
      const r = retrievability(t, card.s);
      if (g === 1) {
        s = Math.min(card.s, W[11] * Math.pow(card.d, -W[12]) * (Math.pow(card.s + 1, W[13]) - 1) * Math.exp(W[14] * (1 - r)));
      } else {
        const hard = g === 2 ? W[15] : 1;
        const easy = g === 4 ? W[16] : 1;
        s = card.s * (Math.exp(W[8]) * (11 - card.d) * Math.pow(card.s, -W[9]) * (Math.exp(W[10] * (1 - r)) - 1) * hard * easy + 1);
      }
    }
  }
  s = Math.max(0.1, s);
  const due = new Date(now);
  due.setDate(due.getDate() + (g === 1 ? 1 : interval(s)));
  return {
    s, d, due: dayKey(due), last: today,
    reps: (card?.reps ?? 0) + 1, lapses: (card?.lapses ?? 0) + (g === 1 && card ? 1 : 0),
    lastResult: g === 1 ? 'fail' : 'pass',
  };
}

/** Old Leitner entries ({ box, due }) become cards with a matching stability. */
export function migrate(v: unknown): Card | undefined {
  const o = v as Partial<Card> & { box?: number };
  if (!o || typeof o !== 'object') return undefined;
  if (typeof o.s === 'number') return o as Card;
  if (typeof o.box === 'number' && o.due) {
    const s = [0.5, 1, 3, 7, 16, 35][o.box] ?? 1;
    return { s, d: 5, due: o.due, last: o.due, reps: o.box, lapses: 0, lastResult: o.lastResult };
  }
  return undefined;
}

export type LineStatus = 'new' | 'learning' | 'known';
export function lineStatus(c?: Card): LineStatus {
  if (!c) return 'new';
  return c.s >= 7 && c.lastResult !== 'fail' ? 'known' : 'learning';
}
export const STATUS_COLOR: Record<LineStatus, string> = { new: 'var(--line)', learning: 'var(--sun)', known: 'var(--good)' };

export function isDue(c?: Card, today = dayKey()): boolean {
  return !!c && c.due <= today;
}
