// Why a move is played, read off the position: threats, pins, development, the center,
// king safety. Generated text only (no authors' comments), so it stays general but true.
import { Chess, type Color, type PieceSymbol, type Square } from 'chess.js';
import { see } from './classify';
import { ecoAt, ecoReady } from './eco';
import { t } from '../content/strings';
import { openingName } from './openingNames';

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
