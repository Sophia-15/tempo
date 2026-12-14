import { Chess } from 'chess.js';
import type { Course } from '../lib/types';
import { lang } from '../lib/i18n';
import { COURSES_PT, PATH_PT } from './pt/courses';

/** Position after a space-separated list of SAN moves from the start. */
function after(moves: string): string {
  const c = new Chess();
  for (const m of moves.split(' ').filter(Boolean)) c.move(m);
  return c.fen();
}

const BASE: Course[] = [
  // ---- Step 1: Learn to play ----
  {
    id: 'pieces', title: 'How the pieces move', topic: 'Basics', minutes: 6, teacherId: 'otto', level: 'Beginner',
    pages: [
      { text: 'Welcome! Chess is played on 64 squares. White moves first, then the players take turns. Each piece moves in its own way.', fen: new Chess().fen() },
      { text: 'The rook moves in straight lines, as far as it likes. Capture the black pawn with your rook.', fen: '4k3/8/8/8/p7/8/8/R3K3 w - - 0 1', task: { moves: ['Rxa4'] } },
      { text: 'The bishop moves diagonally. Capture the knight with your bishop.', fen: '4k3/8/8/8/5n2/8/8/2B1K3 w - - 0 1', task: { moves: ['Bxf4'] } },
      { text: 'The knight jumps in an L: two squares one way, one square to the side. It can jump over pieces. Take the rook!', fen: '4k3/8/8/3r4/8/4N3/8/4K3 w - - 0 1', task: { moves: ['Nxd5'] } },
      { text: 'Check: the knight on b2 can win the rook. Find the jump.', fen: '4k3/8/8/8/2r5/8/1N6/4K3 w - - 0 1', task: { moves: ['Nxc4'] }, check: true },
    ],
  },
  {
    id: 'check-mate', title: 'Check and checkmate', topic: 'Basics', minutes: 8, teacherId: 'otto', level: 'Beginner',
    pages: [
      { text: 'A king that is attacked is in check. Give check with your rook.', fen: '4k3/8/8/8/8/8/8/R3K3 w - - 0 1', task: { moves: ['Ra8+'] } },
      { text: 'Out of check, three ways: move, block or capture. Here your king can capture the checking queen.', fen: '4k3/8/8/8/8/8/3q4/R3K3 w - - 0 1', task: { moves: ['Kxd2'] } },
      { text: 'Checkmate is check with no way out. The black king is stuck behind its own pawns. Mate it on the back rank.', fen: '6k1/5ppp/8/8/8/8/8/R5K1 w - - 0 1', task: { moves: ['Ra8#'] } },
      { text: 'Check: your king guards g7 and h7. Deliver checkmate with the queen.', fen: '7k/8/6K1/8/8/8/8/Q7 w - - 0 1', task: { moves: ['Qa8#'] }, check: true },
    ],
  },
  // ---- Step 2: Beginner ----
  {
    id: 'first-mates', title: 'Your first 10 checkmates', topic: 'Tactics', minutes: 10, teacherId: 'otto', level: 'Beginner',
    pages: [
      { text: 'The back-rank mate: the king is boxed in by its own pawns. Slide your rook to the last rank.', fen: '6k1/5ppp/8/8/8/8/5PPP/3R2K1 w - - 0 1', task: { moves: ['Rd8#'] } },
      { text: 'The queen kiss: put your queen right next to the king, protected by your own king.', fen: '7k/Q7/6K1/8/8/8/8/8 w - - 0 1', task: { moves: ['Qg7#'] } },
      { text: 'The ladder: two rooks take turns. First cut off the 7th rank with Ra7, then mate on the 8th.', fen: '6k1/8/8/8/8/8/R7/1R4K1 w - - 0 1', task: { moves: ['Ra7', 'Kf8', 'Rb8#'] } },
      { text: 'Check: the smothered mate. The king is surrounded by its own pieces. One knight jump finishes it.', fen: '6rk/6pp/8/6N1/8/8/8/6K1 w - - 0 1', task: { moves: ['Nf7#'] }, check: true },
    ],
  },
  {
    id: 'hanging', title: 'Stop hanging pieces', topic: 'Tactics', minutes: 8, teacherId: 'mo', level: 'Beginner',
    pages: [
      { text: 'Ribbit! A piece is hanging when it can be taken for free. Before every move, ask: what can my opponent take? The knight on d5 is hanging. Take it.', fen: '4k3/8/8/3n4/8/8/8/3QK3 w - - 0 1', task: { moves: ['Qxd5'] } },
      { text: 'Your bishop is attacked by a pawn. The best defence here is to capture the attacker, with check!', fen: '4k3/8/8/1p6/2B5/8/8/4K3 w - - 0 1', task: { moves: ['Bxb5+'] } },
      { text: 'Check: Black left a rook hanging. Grab it with the knight.', fen: '4k3/8/8/2r5/8/1N6/8/4K3 w - - 0 1', task: { moves: ['Nxc5'] }, check: true },
    ],
  },
  {
    id: 'traps', title: 'Five traps every beginner falls for', topic: 'Openings', minutes: 9, teacherId: 'juniper', level: 'Beginner',
    pages: [
      { text: 'Scholar’s Mate threat: the queen and bishop both aim at f7. As Black, block the queen with ...g6.', fen: after('e4 e5 Bc4 Nc6 Qh5'), task: { moves: ['g6'] } },
      { text: 'Legal’s Mate: Black pinned your knight to the queen. Break the pin with Nxe5! If Black takes the queen, three pieces mate.', fen: after('e4 e5 Nf3 d6 Bc4 Bg4 Nc3 g6'), task: { moves: ['Nxe5', 'Bxd1', 'Bxf7+', 'Ke7', 'Nd5#'] } },
      { text: 'Fool’s Mate: White weakened the e1 to h4 diagonal. As Black, mate in one.', fen: after('f3 e5 g4'), task: { moves: ['Qh4#'] } },
      { text: 'Check: Caro-Kann smothered mate. Black forgot that e7 is pinned by your queen.', fen: after('e4 c6 d4 d5 Nc3 dxe4 Nxe4 Nd7 Qe2 Ngf6'), task: { moves: ['Nd6#'] }, check: true },
    ],
  },
  {
    id: 'king-pawn', title: 'King and pawn endings', topic: 'Endgames', minutes: 14, teacherId: 'sage', level: 'Beginner',
    pages: [
      { text: 'Slowly now. A pawn that reaches the last rank becomes a queen. Promote it.', fen: '8/4P3/8/8/8/2k5/8/K7 w - - 0 1', task: { moves: ['e8=Q'] } },
      { text: 'Kings facing each other with one square between them: that is the opposition. The side that does not have to move holds it.', fen: '8/8/3k4/8/3K4/3P4/8/8 w - - 0 1', arrows: [{ from: 'd4', to: 'd6' }] },
      { text: 'The rule of the square: the black king is outside the pawn’s square, so it can never catch it. Push the pawn.', fen: '8/8/8/P7/8/8/6k1/K7 w - - 0 1', task: { moves: ['a6'] } },
      { text: 'Check: the pawn is one step away and the queening square is safe. Finish the job.', fen: '8/1P6/8/8/8/5k2/8/1K6 w - - 0 1', task: { moves: ['b8=Q'] }, check: true },
    ],
  },
  // ---- Step 3: Intermediate ----
  {
    id: 'forks', title: 'Forks', topic: 'Tactics', minutes: 10, teacherId: 'otto', level: 'Intermediate',
    pages: [
      { text: 'A fork attacks two things at once. Knights are the best forkers. Check the king and hit the queen!', fen: '4k3/8/8/1q6/4N3/8/8/4K3 w - - 0 1', task: { moves: ['Nd6+', 'Ke7', 'Nxb5'] } },
      { text: 'Pawns fork too. Push the pawn between the knight and the bishop.', fen: '4k3/8/8/2n1b3/8/3P4/8/4K3 w - - 0 1', task: { moves: ['d4'] } },
      { text: 'The queen forks along lines. Check the king and attack the rook at the same time.', fen: '4k3/8/8/8/7r/8/8/3QK3 w - - 0 1', task: { moves: ['Qa4+', 'Kf8', 'Qxh4'] } },
      { text: 'Check: find the knight fork of king and rook.', fen: '2r1k3/8/8/8/4N3/8/8/4K3 w - - 0 1', task: { moves: ['Nd6+', 'Kd7', 'Nxc8'] }, check: true },
    ],
  },
  {
    id: 'knights-bishops', title: 'Knights vs. bishops', topic: 'Strategy', minutes: 12, teacherId: 'rosa', level: 'Intermediate',
    pages: [
      { text: 'Bishops love open diagonals. Knights love outposts: squares no enemy pawn can attack. d5 is a perfect home for your knight, darling.', fen: '4k3/pp3ppp/3p4/8/4P3/2N5/PP3PPP/4K3 w - - 0 1', arrows: [{ from: 'c3', to: 'd5' }] },
      { text: 'Put the knight on its outpost.', fen: '4k3/pp3ppp/3p4/8/4P3/2N5/PP3PPP/4K3 w - - 0 1', task: { moves: ['Nd5'] } },
      { text: 'Check: a bishop on the long diagonal sees all the way across the board. Win the rook in the corner.', fen: 'r3k3/8/8/8/8/8/8/4K2B w - - 0 1', task: { moves: ['Bxa8'] }, check: true },
    ],
  },
  {
    id: 'caro-kann', title: 'The Caro-Kann in 10 minutes', topic: 'Openings', minutes: 10, teacherId: 'sable', level: 'Intermediate',
    pages: [
      { text: 'Against 1.e4, the Caro-Kann starts with ...c6, preparing ...d5 with a pawn behind it. Play it.', fen: after('e4'), task: { moves: ['c6'] } },
      { text: 'White grabbed the centre. Now strike it: ...d5.', fen: after('e4 c6 d4'), task: { moves: ['d5'] } },
      { text: 'The Advance Variation. Get your light-squared bishop out before ...e6 locks it in.', fen: after('e4 c6 d4 d5 e5'), task: { moves: ['Bf5'] } },
      { text: 'Check: the signature break. Hit the base of White’s pawn chain.', fen: after('e4 c6 d4 d5 e5 Bf5 Nf3 e6 Be2'), task: { moves: ['c5'] }, check: true },
    ],
  },
  // ---- Step 4: Advanced ----
  {
    id: 'attack-king', title: 'Attack the castled king', topic: 'Tactics', minutes: 15, teacherId: 'bruno', level: 'Intermediate',
    pages: [
      { text: 'Roar! A queen and a knight next to the king are deadly. Double check, then the queen sacrifice, then smothered mate.', fen: '5rk1/5Npp/8/8/8/1Q6/5PPP/6K1 w - - 0 1', task: { moves: ['Nh6+', 'Kh8', 'Qg8+', 'Rxg8', 'Nf7#'] } },
      { text: 'The rook on d8 is the only guard of the back rank. Take it and it is mate.', fen: '3r2k1/5ppp/8/8/8/8/5PPP/3Q2K1 w - - 0 1', task: { moves: ['Qxd8#'] } },
      { text: 'Check: the h-file is open and your rook guards it from behind. Mate in one.', fen: '6k1/5pp1/8/8/8/8/5PPQ/6KR w - - 0 1', task: { moves: ['Qh8#'] }, check: true },
    ],
  },
];

export const COURSES: Course[] = lang === 'pt'
  ? BASE.map((c) => {
    const tr = COURSES_PT[c.id];
    return tr ? { ...c, title: tr.title, pages: c.pages.map((p, i) => ({ ...p, text: tr.pages[i] ?? p.text })) } : c;
  })
  : BASE;

const PATH_BASE: { title: string; courses: string[] }[] = [
  { title: 'Learn to play', courses: ['pieces', 'check-mate'] },
  { title: 'Beginner', courses: ['first-mates', 'hanging', 'traps', 'king-pawn'] },
  { title: 'Intermediate', courses: ['forks', 'knights-bishops', 'caro-kann'] },
  { title: 'Advanced', courses: ['attack-king'] },
];
export const PATH = lang === 'pt' ? PATH_BASE.map((s, i) => ({ ...s, title: PATH_PT[i] ?? s.title })) : PATH_BASE;

export const courseById = (id: string) => COURSES.find((c) => c.id === id);
export const PATH_ORDER = PATH.flatMap((s) => s.courses);
