// Glicko-2 (Glickman 2012), one game or puzzle per rating period.
import type { Rating } from './types';

const SCALE = 173.7178;
const TAU = 0.5;
const EPS = 0.000001;
/** RD grows back while a player is away: from a settled 50 to the full 350 in about a year. */
const RD_PER_DAY = Math.sqrt((350 * 350 - 50 * 50) / 365);

/** Rating deviation after `days` without play. */
export function agedRd(rd: number, days: number): number {
  return Math.min(350, Math.sqrt(rd * rd + RD_PER_DAY * RD_PER_DAY * Math.max(0, days)));
}

export function newRating(value: number): Rating {
  return { value, rd: 350, vol: 0.06, history: [{ date: new Date().toISOString(), value }], best: value };
}

/** score: 1 win, 0.5 draw, 0 loss, or anything between (puzzles score by speed). Returns the updated rating (history appended). */
export function glicko2(r: Rating, oppRating: number, oppRd: number, score: number): Rating {
  const mu = (r.value - 1500) / SCALE;
  const last = r.history[r.history.length - 1]?.date;
  const days = last ? (Date.now() - new Date(last).getTime()) / 86_400_000 : 0;
  const phi = agedRd(r.rd, days) / SCALE;
  const muJ = (oppRating - 1500) / SCALE;
  const phiJ = oppRd / SCALE;

  const g = 1 / Math.sqrt(1 + (3 * phiJ * phiJ) / (Math.PI * Math.PI));
  const E = 1 / (1 + Math.exp(-g * (mu - muJ)));
  const v = 1 / (g * g * E * (1 - E));
  const delta = v * g * (score - E);

  // New volatility (Illinois algorithm)
  const a = Math.log(r.vol * r.vol);
  const f = (x: number) => {
    const ex = Math.exp(x);
    return (ex * (delta * delta - phi * phi - v - ex)) / (2 * Math.pow(phi * phi + v + ex, 2)) - (x - a) / (TAU * TAU);
  };
  let A = a;
  let B: number;
  if (delta * delta > phi * phi + v) B = Math.log(delta * delta - phi * phi - v);
  else {
    let k = 1;
    while (f(a - k * TAU) < 0) k++;
    B = a - k * TAU;
  }
  let fA = f(A), fB = f(B);
  for (let i = 0; i < 100 && Math.abs(B - A) > EPS; i++) {
    const C = A + ((A - B) * fA) / (fB - fA);
    const fC = f(C);
    if (fC * fB <= 0) { A = B; fA = fB; } else fA /= 2;
    B = C; fB = fC;
  }
  const vol = Math.exp(A / 2);

  const phiStar = Math.sqrt(phi * phi + vol * vol);
  const phiNew = 1 / Math.sqrt(1 / (phiStar * phiStar) + 1 / v);
  const muNew = mu + phiNew * phiNew * g * (score - E);

  const value = Math.max(100, Math.round(muNew * SCALE + 1500));
  const rd = Math.max(30, Math.min(350, phiNew * SCALE));
  const history = [...r.history, { date: new Date().toISOString(), value }].slice(-2000);
  return { value, rd, vol, history, best: Math.max(r.best ?? r.value, value) };
}
