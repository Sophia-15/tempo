// Why a move is played, read off the position: threats, pins, development, the center,
// king safety. Generated text only (no authors' comments), so it stays general but true.
import { Chess, type Color, type Move, type PieceSymbol, type Square } from 'chess.js';
import { see } from './classify';
import { ecoAt, ecoReady } from './eco';
import { t } from '../content/strings';
import { openingName } from './openingNames';
import type { EvalResult } from './engine';
import type { MoveRating } from './types';

const W = t.openings.why;
const VAL: Record<PieceSymbol, number> = { p: 1, n: 3, b: 3, r: 5, q: 9, k: 100 };
const CENTER = ['d4', 'e4', 'd5', 'e5'];
const FILES = 'abcdefgh';
const DIRS: Record<string, [number, number][]> = {
  b: [[1, 1], [1, -1], [-1, 1], [-1, -1]],
  r: [[1, 0], [-1, 0], [0, 1], [0, -1]],
  q: [[1, 1], [1, -1], [-1, 1], [-1, -1], [1, 0], [-1, 0], [0, 1], [0, -1]],
};

const sqAt = (f: number, r: number) => (f >= 0 && f < 8 && r >= 0 && r < 8 ? (FILES[f] + (r + 1)) as Square : null);
const fileOf = (s: string) => FILES.indexOf(s[0]);
const rankOf = (s: string) => Number(s[1]) - 1;

function pieces(c: Chess, color: Color) {
  return c.board().flat().filter((p): p is NonNullable<typeof p> => !!p && p.color === color);
}
/** Squares a piece on `from` attacks. */
function reach(c: Chess, from: Square, color: Color): Square[] {
  const out: Square[] = [];
  for (let f = 0; f < 8; f++) for (let r = 0; r < 8; r++) {
    const s = sqAt(f, r)!;
    if (s !== from && c.attackers(s, color).includes(from)) out.push(s);
  }
  return out;
}
/** Is the piece on `sq` under real threat: hit by something cheaper, or hit and unguarded. */
function threatened(c: Chess, sq: Square): boolean {
  const p = c.get(sq);
  if (!p || p.type === 'k') return false;
  const foe: Color = p.color === 'w' ? 'b' : 'w';
  const hits = c.attackers(sq, foe);
  if (!hits.length) return false;
  return hits.some((a) => VAL[c.get(a)!.type] < VAL[p.type]) || c.attackers(sq, p.color).length === 0;
}
function rooksConnected(c: Chess, color: Color): boolean {
  const rooks = pieces(c, color).filter((p) => p.type === 'r' && rankOf(p.square) === (color === 'w' ? 0 : 7));
  if (rooks.length < 2) return false;
  const [a, b] = rooks.map((r) => fileOf(r.square)).sort((x, y) => x - y);
  for (let f = a + 1; f < b; f++) if (c.get(sqAt(f, rankOf(rooks[0].square))!)) return false;
  return true;
}

type Reason = { score: number; text: string };

function reasons(fenBefore: string, san: string, prev?: { to: string; captured?: string }): { list: Reason[]; mate: boolean; fen: string } {
  const before = new Chess(fenBefore);
  const c = new Chess(fenBefore);
  const m = c.move(san);
  const me = m.color;
  const them: Color = me === 'w' ? 'b' : 'w';
  const out: Reason[] = [];
  const add = (score: number, text: string) => out.push({ score, text });
  const name = m.piece;
  const home = me === 'w' ? 0 : 7;
  if (c.isCheckmate()) return { list: [], mate: true, fen: c.fen() };

  // Castling
  if (m.flags.includes('k')) add(100, W.castleShort);
  if (m.flags.includes('q')) add(100, W.castleLong);

  // Captures, and moves that leave the piece en prise on purpose
  const lostBack = see(c.fen(), m.to);
  if (m.captured) {
    const net = VAL[m.captured] - lostBack;
    if (prev?.captured && prev.to === m.to) add(90, W.recapture(m.to));
    else if (m.piece === 'p' && m.captured === 'p' && 'cf'.includes(m.from[0]) && 'de'.includes(m.to[0])) add(86, W.wingForCenter);
    else if (net >= 1) add(90, W.wins(m.captured, m.to));
    else if (net < 0) add(85, W.sac);
    else add(70, W.trade(name, m.captured));
  } else if (m.piece === 'p' ? lostBack > 0 && c.attackers(m.to, me).length === 0 : lostBack >= 2) {
    add(85, m.piece === 'p' ? W.gambit : W.sac);
  }

  if (c.inCheck()) add(60, W.check);

  // What the moved piece hits now
  let best: Reason | null = null;
  const hit = reach(c, m.to, me);
  for (const s of hit) {
    const p = c.get(s);
    if (!p || p.color !== them || p.type === 'k') continue;
    const guarded = c.attackers(s, them).length > 0;
    let r: Reason | null = null;
    if (m.piece === 'p' && p.type !== 'p') r = { score: 88, text: W.kicks(p.type, s) };
    else if (m.piece === 'p' && !m.captured) r = { score: 75, text: W.strikes(s) };
    else if (VAL[p.type] > VAL[m.piece] || !guarded) r = { score: 78 + VAL[p.type] / 10, text: W.attacks(p.type, s) };
    else {
      // The target guards something else of theirs that is already under fire.
      const guards = reach(c, s, them).find((y) => {
        const q = c.get(y);
        return q && q.color === them && q.type !== 'k' && y !== m.to && c.attackers(y, me).length > 0;
      });
      if (guards) r = { score: 76, text: W.pressure(p.type, s, c.get(guards)!.type, guards) };
    }
    if (r && (!best || r.score > best.score)) best = r;
  }
  if (best) add(best.score, best.text);

  // Pins along the moved piece's lines
  for (const [df, dr] of DIRS[m.piece] ?? []) {
    let f = fileOf(m.to) + df, r = rankOf(m.to) + dr;
    const seen: { sq: Square; type: PieceSymbol; color: Color }[] = [];
    while (seen.length < 2) {
      const s = sqAt(f, r);
      if (!s) break;
      const p = c.get(s);
      if (p) seen.push({ sq: s, type: p.type, color: p.color });
      f += df; r += dr;
    }
    const [a, b] = seen;
    if (a && b && a.color === them && b.color === them && a.type !== 'k' && 'kqr'.includes(b.type) && VAL[b.type] > VAL[a.type]) {
      add(83, W.pins(a.type, a.sq, b.type));
    }
  }

  // Getting out of trouble, or guarding a friend
  if (!m.captured && m.piece !== 'k' && threatened(before, m.from)) add(m.piece === 'p' ? 60 : 87, W.escapes(name));
  for (const p of pieces(c, me)) {
    if (p.square === m.to || p.type === 'k') continue;
    if (threatened(before, p.square) && c.attackers(p.square, me).includes(m.to)) { add(84, W.protects(p.type, p.square)); break; }
  }

  // Development and piece play
  const ctrl = CENTER.filter((s) => c.get(s as Square)?.color !== me && c.attackers(s as Square, me).includes(m.to));
  if ((m.piece === 'n' || m.piece === 'b') && rankOf(m.from) === home) {
    if (m.piece === 'b' && ['g2', 'b2', 'g7', 'b7'].includes(m.to)) add(72, W.fianchetto);
    else add(70, W.develops(name) + (ctrl.length ? W.controls(ctrl) : ''));
    const weak = me === 'w' ? 'f7' : 'f2';
    if (m.piece === 'b' && hit.includes(weak as Square)) add(74, W.aimsAt(weak, them));
  } else if (m.piece === 'n' || m.piece === 'b') {
    if (CENTER.includes(m.to)) add(55, W.outpost(name));
    else add(30, W.improves(name));
  }
  if (m.piece === 'r') {
    const fl = m.to[0];
    const onFile = [...c.board().flat()].filter((p) => p && p.type === 'p' && p.square[0] === fl);
    if (!onFile.length) add(70, W.openFile(fl));
    else if (!onFile.some((p) => p!.color === me)) add(68, W.halfOpen(fl));
  }
  if (m.piece === 'q') add(50, W.queenOut + (ctrl.length ? W.controls(ctrl) : ''));
  if (m.piece === 'k' && !m.flags.match(/[kq]/)) add(50, W.kingSafe);
  if (!rooksConnected(before, me) && rooksConnected(c, me) && m.piece !== 'r') add(62, W.connects);

  // Clearing the way to castle
  const rights = fenBefore.split(' ')[2];
  const lanes: [string, string[]][] = me === 'w' ? [['K', ['f1', 'g1']], ['Q', ['b1', 'c1', 'd1']]] : [['k', ['f8', 'g8']], ['q', ['b8', 'c8', 'd8']]];
  if (m.piece !== 'k' && lanes.some(([r, sqs]) => rights.includes(r) && sqs.some((s) => before.get(s as Square)) && sqs.every((s) => !c.get(s as Square)))) {
    add(65, W.castleReady);
  }

  // Pawn moves
  if (m.piece === 'p' && !m.captured) {
    const fl = m.to[0];
    const rk = rankOf(m.to);
    const adv = me === 'w' ? rk : 7 - rk; // 2 = third rank, 3 = fourth
    if ('de'.includes(fl)) add(adv >= 3 ? 72 : 66, adv >= 3 ? W.centerPawn : W.supportCenter);
    const prep = me === 'w' ? (m.to === 'c3' && !c.get('d4') && c.get('d2')?.type === 'p' ? 'd4' : null)
      : (m.to === 'c6' && !c.get('d5') && c.get('d7')?.type === 'p' ? 'd5' : null);
    if (prep) add(73, W.prepPush(prep));
    const pawnCtrl = CENTER.filter((s) => c.attackers(s as Square, me).includes(m.to));
    if ('cf'.includes(fl) && pawnCtrl.length) add(71, W.flank(pawnCtrl));
    const fian: Record<string, [string, string]> = { g3: ['f1', 'g2'], b3: ['c1', 'b2'], g6: ['f8', 'g7'], b6: ['c8', 'b7'] };
    const fi = fian[m.to];
    if (fi && c.get(fi[0] as Square)?.type === 'b' && c.get(fi[0] as Square)?.color === me) add(72, W.prepFianchetto);
    const keep: Record<string, string> = { h3: 'g4', a3: 'b4', h6: 'g5', a6: 'b5' };
    if (keep[m.to]) add(69, W.keepsOff(keep[m.to]));
    const stop = me === 'w' ? (m.to === 'a4' ? 'b5' : null) : (m.to === 'a5' ? 'b4' : null);
    if (stop && c.board().flat().some((p) => p?.type === 'p' && p.color === them && p.square[0] === 'b')) add(69, W.stopsPush(stop));
    // Lines opened for the bishops and queen
    const opened = pieces(c, me).filter((p) => 'bq'.includes(p.type) && reach(c, p.square, me).length >= reach(before, p.square, me).length + 2);
    if (opened.length) add(64, W.opensFor([...new Set(opened.map((p) => p.type))]));
    add(20, W.space);
  }

  return { list: out.sort((a, b) => b.score - a.score), mate: false, fen: c.fen() };
}

/** Two or three sentences on why `san` is played from `fenBefore`. */
export function explainMove(fenBefore: string, san: string, prev?: { to: string; captured?: string }): string {
  const { list: rs, mate, fen } = reasons(fenBefore, san, prev);
  if (mate) return W.mate;
  const uniq = rs.filter((r, i) => rs.findIndex((x) => x.text === r.text) === i);
  const parts: string[] = [];
  if (uniq[0]) parts.push(`${uniq[0].text}.`);
  if (uniq[1] && uniq[1].score >= 50) parts.push(`${W.also(uniq[1].text)}.`);
  if (ecoReady()) {
    const now = ecoAt(fen)?.name;
    if (now && now !== ecoAt(fenBefore)?.name) parts.push(W.named(openingName(now)));
  }
  return parts.join(' ');
}

/** One sentence, for the opponent's move: "It attacks the pawn on e4." */
export function explainShort(fenBefore: string, san: string, prev?: { to: string; captured?: string }): string {
  const { list: rs, mate } = reasons(fenBefore, san, prev);
  if (mate) return W.mate;
  return rs[0] && rs[0].score >= 50 ? `${W.it(rs[0].text)}.` : '';
}

const WEAK = new Set<MoveRating>(['inaccuracy', 'mistake', 'miss', 'blunder']);

function tryUci(c: Chess, uci: string): Move | null {
  if (!uci || uci.length < 4) return null;
  try {
    return c.move({ from: uci.slice(0, 2) as Square, to: uci.slice(2, 4) as Square, promotion: uci[4] as PieceSymbol | undefined });
  } catch { return null; }
}

/** Conventional piece points, positive when the given side is ahead. */
export function materialBalance(c: Chess, color: Color): number {
  let sum = 0;
  for (const p of c.board().flat()) {
    if (p && p.type !== 'k') sum += p.color === color ? VAL[p.type] : -VAL[p.type];
  }
  return sum;
}

/** Net material lost by `mover` over the first few plies of the opponent's PV. */
function pvMaterialLoss(fenAfter: string, pv: string[], mover: Color): number {
  const c = new Chess(fenAfter);
  const them: Color = mover === 'w' ? 'b' : 'w';
  const startDiff = materialBalance(c, mover);
  let last: Move | null = null;
  for (const u of pv.slice(0, 4)) {
    const mv = tryUci(c, u);
    if (!mv) break;
    last = mv;
  }
  let endDiff = materialBalance(c, mover);
  // If the truncated line ends on an opponent capture that can be immediately recaptured, credit it back.
  if (last && last.color === them) endDiff += see(c.fen(), last.to);
  return startDiff - endDiff;
}

/** Valuable enemy pieces forked by the piece on `from`. */
function forkTargets(c: Chess, from: Square, attackerColor: Color): { sq: Square; type: PieceSymbol }[] {
  const p = c.get(from);
  if (!p) return [];
  if (!c.inCheck() && see(c.fen(), from) >= VAL[p.type]) return [];
  const foe: Color = attackerColor === 'w' ? 'b' : 'w';
  const hits: { sq: Square; type: PieceSymbol }[] = [];
  for (const sq of reach(c, from, attackerColor)) {
    const q = c.get(sq);
    if (!q || q.color !== foe) continue;
    if (q.type === 'k' || VAL[q.type] > VAL[p.type] || (q.type !== 'p' && c.attackers(sq, foe).length === 0)) {
      hits.push({ sq, type: q.type });
    }
  }
  hits.sort((a, b) => VAL[b.type] - VAL[a.type]);
  return hits;
}

/** Pin or skewer created by a sliding piece on `from`. */
function pinOrSkewer(c: Chess, from: Square, attackerColor: Color): { kind: 'pin' | 'skewer'; a: { sq: Square; type: PieceSymbol }; b: { sq: Square; type: PieceSymbol } } | null {
  const p = c.get(from);
  if (!p || !DIRS[p.type]) return null;
  const foe: Color = attackerColor === 'w' ? 'b' : 'w';
  for (const [df, dr] of DIRS[p.type]) {
    let f = fileOf(from) + df, r = rankOf(from) + dr;
    const seen: { sq: Square; type: PieceSymbol; color: Color }[] = [];
    while (seen.length < 2) {
      const s = sqAt(f, r);
      if (!s) break;
      const q = c.get(s);
      if (q) seen.push({ sq: s, type: q.type, color: q.color });
      f += df; r += dr;
    }
    const [a, b] = seen;
    if (!a || !b || a.color !== foe || b.color !== foe) continue;
    if (a.type !== 'k' && VAL[b.type] > VAL[a.type] && 'kqr'.includes(b.type)) return { kind: 'pin', a, b };
    if ('kq'.includes(a.type) && VAL[b.type] >= 3 && VAL[a.type] > VAL[b.type]) return { kind: 'skewer', a, b };
  }
  return null;
}

/**
 * Plain-language explanation of why a rated move got its badge (`??`, `?`, `?!`, or a good move).
 * Used in real-time play so characters can explain concrete tactics (hanging pieces, forks, pins,
 * missed captures/mates, or stronger positional alternatives) instead of generic reactions.
 */
export function explainRatedMove(
  fenBefore: string,
  uci: string,
  evBefore: EvalResult | undefined,
  evAfter: EvalResult | undefined,
  rating: MoveRating,
  isPlayer: boolean,
): { text: string; bestSan: string | null } {
  const B = t.play.whyBad;
  const before = new Chess(fenBefore);
  const after = new Chess(fenBefore);
  const m = tryUci(after, uci);
  if (!m) return { text: '', bestSan: null };

  if (!WEAK.has(rating)) {
    const why = explainMove(fenBefore, m.san);
    return { text: B.solidMove(m.san, why), bestSan: null };
  }

  const me = m.color;
  const them: Color = me === 'w' ? 'b' : 'w';
  const bestLine = evBefore?.lines[0];
  const refLine = evAfter?.lines[0];
  const bestSan = bestLine && bestLine.uci !== uci ? bestLine.san : null;
  const refSan = refLine?.san ?? null;

  const afterRef = new Chess(after.fen());
  const refMove = refLine ? tryUci(afterRef, refLine.uci) : null;
  const afterBest = new Chess(fenBefore);
  const bestMove = bestLine && bestLine.uci !== uci ? tryUci(afterBest, bestLine.uci) : null;

  const withBest = (msg: string) => (bestSan ? `${msg} ${B.betterWas(bestSan)}` : msg);

  // 1. Stalemated a winning position
  if (after.isStalemate()) return { text: withBest(B.stalemate), bestSan };

  // 2. Walked into forced checkmate
  const oppMates = refLine?.mate != null && (them === 'w' ? refLine.mate > 0 : refLine.mate < 0);
  const wasAlreadyMated = bestLine?.mate != null && (them === 'w' ? bestLine.mate > 0 : bestLine.mate < 0);
  if (oppMates && !wasAlreadyMated && refSan) {
    const n = Math.abs(refLine!.mate!);
    if (refSan.includes('#') || n === 1) return { text: withBest(B.mateIn1(refSan)), bestSan };
    if (n <= 6) return { text: withBest(B.mateIn(n, refSan)), bestSan };
  }

  // 3. Missed a forced checkmate
  const hadMate = bestLine?.mate != null && (me === 'w' ? bestLine.mate > 0 : bestLine.mate < 0);
  const stillMates = refLine?.mate != null && (me === 'w' ? refLine.mate > 0 : refLine.mate < 0);
  if (hadMate && !stillMates && bestSan) {
    const n = Math.abs(bestLine!.mate!);
    if (bestSan.includes('#') || n === 1) return { text: B.missedMate1(bestSan, isPlayer), bestSan };
    if (n <= 6) return { text: B.missedMate(n, bestSan, isPlayer), bestSan };
  }

  // 4. Moved piece is immediately captured with material loss
  if (refMove && refMove.to === m.to && refMove.captured && refSan) {
    const lost = see(after.fen(), m.to);
    const gained = m.captured ? VAL[m.captured] : 0;
    if (lost - gained >= 1) {
      if (m.captured) return { text: withBest(B.badCapture(m.piece, m.to, refSan, isPlayer)), bestSan };
      if (after.attackers(m.to, me).length === 0) return { text: withBest(B.hangingMoved(m.piece, m.to, refSan, isPlayer)), bestSan };
      return { text: withBest(B.badTrade(m.piece, m.to, refSan, isPlayer)), bestSan };
    }
  }

  // 5. Left another piece hanging (or dropped its defender)
  if (refMove && refMove.captured && refMove.to !== m.to && refSan) {
    const lost = see(after.fen(), refMove.to);
    if (lost >= 1 && (refMove.captured !== 'p' || lost >= 2)) {
      if (before.attackers(refMove.to, me).includes(m.from)) {
        return { text: withBest(B.droppedDefender(m.from, refMove.captured, refMove.to, refSan, isPlayer)), bestSan };
      }
      if (after.attackers(refMove.to, me).length === 0) {
        return { text: withBest(B.leftHanging(refMove.captured, refMove.to, refSan, isPlayer)), bestSan };
      }
      return { text: withBest(B.underAttack(refMove.captured, refMove.to, refSan, isPlayer)), bestSan };
    }
  }

  // 6. Allowed a fork
  if (refMove && refSan) {
    const targets = forkTargets(afterRef, refMove.to, them);
    if (targets.length >= 2) {
      return { text: withBest(B.allowsFork(refSan, targets[0].type, targets[1].type, isPlayer)), bestSan };
    }
  }

  // 7. Allowed a pin or skewer
  if (refMove && refSan) {
    const ps = pinOrSkewer(afterRef, refMove.to, them);
    if (ps) {
      const msg = ps.kind === 'pin'
        ? B.allowsPin(refSan, ps.a.type, ps.a.sq, ps.b.type, isPlayer)
        : B.allowsSkewer(refSan, ps.a.type, ps.b.type, isPlayer);
      return { text: withBest(msg), bestSan };
    }
  }

  // 8. Allowed a tactical refutation (check or attack winning material in the PV)
  const pvLoss = refLine?.pv?.length ? pvMaterialLoss(after.fen(), refLine.pv, me) : 0;
  if (refMove && refSan) {
    if (refSan.includes('+') && pvLoss >= 2) return { text: withBest(B.checkWins(refSan)), bestSan };
    if (pvLoss >= 2) {
      const hitTarget = reach(afterRef, refMove.to, them)
        .map((sq) => ({ sq, p: afterRef.get(sq) }))
        .filter((x): x is { sq: Square; p: NonNullable<typeof x.p> } => !!x.p && x.p.color === me && x.p.type !== 'k' && VAL[x.p.type] >= 3)
        .sort((a, b) => VAL[b.p.type] - VAL[a.p.type])[0];
      if (hitTarget) return { text: withBest(B.attackWins(refSan, hitTarget.p.type, hitTarget.sq, isPlayer)), bestSan };
      return { text: withBest(B.losesMaterial(refSan)), bestSan };
    }
  }

  // 9. Missed a free capture or tactic on the best move
  if (bestMove && bestSan) {
    if (bestMove.captured) {
      const gain = VAL[bestMove.captured] - see(afterBest.fen(), bestMove.to);
      if (gain >= 1) return { text: B.missedCapture(bestSan, bestMove.captured, bestMove.to, isPlayer), bestSan };
    }
    const missedFork = forkTargets(afterBest, bestMove.to, me);
    if (missedFork.length >= 2) return { text: B.missedFork(bestSan, missedFork[0].type, missedFork[1].type, isPlayer), bestSan };
    const missedPin = pinOrSkewer(afterBest, bestMove.to, me);
    if (missedPin && missedPin.kind === 'pin') return { text: B.missedPin(bestSan, missedPin.a.type, missedPin.b.type, isPlayer), bestSan };
  }

  // 10. Dropped a pawn or exposed the king to check
  if (refMove && refMove.captured === 'p' && refSan && see(after.fen(), refMove.to) >= 1) {
    return { text: withBest(B.dropsPawn(refMove.to, refSan)), bestSan };
  }
  if (refMove && refSan && refSan.includes('+') && rating === 'blunder') {
    return { text: withBest(B.kingExposed(refSan)), bestSan };
  }

  // 11. Positional explanation: explain why the best move was stronger
  if (bestSan) {
    const bestReasons = reasons(fenBefore, bestSan).list;
    if (bestReasons[0] && bestReasons[0].score >= 50) {
      return { text: B.strongerBecause(bestSan, bestReasons[0].text), bestSan };
    }
  }
  if (refSan) return { text: withBest(B.letsReply(refSan)), bestSan };
  return { text: bestSan ? B.betterWas(bestSan) : '', bestSan };
}
