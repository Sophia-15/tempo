import type { Scenario } from '../lib/types';
import { fenAfter } from './openings';
import { lang } from '../lib/i18n';
import { SCENARIOS_PT } from './pt/scenarios';

export const SCENARIO_SETS: { id: string; icon: string; tint: string }[] = [
  { id: 'traps', icon: 'bN', tint: 'var(--berry-tint)' },
  { id: 'tactics', icon: 'wN', tint: 'var(--cobalt-tint)' },
  { id: 'mates', icon: 'bK', tint: 'var(--coral-tint)' },
  { id: 'endgames', icon: 'wP', tint: 'var(--sun-tint)' },
  { id: 'defence', icon: 'wR', tint: 'var(--teal-tint)' },
];

/** Solutions alternate: your move, the reply, your move... */
const BASE: Scenario[] = [
  // Opening traps
  {
    id: 'ck-smothered', set: 'traps', level: 'Beginner', title: 'Caro-Kann Smothered Mate',
    story: 'Black just played 5...Ngf6?? and forgot that the e7 pawn is pinned by your queen.',
    goal: 'Checkmate in 1', fen: fenAfter('e4 c6 d4 d5 Nc3 dxe4 Nxe4 Nd7 Qe2 Ngf6'), solution: ['Nd6#'],
    hint: 'Look for a check that leaves the king nowhere to go.',
  },
  {
    id: 'legal', set: 'traps', level: 'Intermediate', title: 'Legal’s Mate',
    story: 'Black pinned your knight to the queen with ...Bg4. The pin is not real: break it and offer the queen.',
    goal: 'Checkmate in 3', fen: fenAfter('e4 e5 Nf3 d6 Bc4 Bg4 Nc3 g6'), solution: ['Nxe5', 'Bxd1', 'Bxf7+', 'Ke7', 'Nd5#'],
    hint: 'Your knight on f3 is only pinned to the queen. What if you let the queen go?',
  },
  {
    id: 'blackburne', set: 'traps', level: 'Intermediate', title: 'Blackburne Shilling Gambit',
    story: 'White grabbed the e5 pawn and ignored your knight on d4. Punish the greed.',
    goal: 'Checkmate in 4', fen: fenAfter('e4 e5 Nf3 Nc6 Bc4 Nd4 Nxe5'), solution: ['Qg5', 'Nxf7', 'Qxg2', 'Rf1', 'Qxe4+', 'Be2', 'Nf3#'],
    hint: 'Your queen can hit the knight and the g2 pawn at once.',
  },
  {
    id: 'elephant', set: 'traps', level: 'Advanced', title: 'The Elephant Trap',
    story: 'White thinks your knight on f6 is pinned and grabbed d5. It is a trap.',
    goal: 'Win a piece', fen: fenAfter('d4 d5 c4 e6 Nc3 Nf6 Bg5 Nbd7 cxd5 exd5 Nxd5'), solution: ['Nxd5', 'Bxd8', 'Bb4+', 'Qd2', 'Bxd2+', 'Kxd2', 'Kxd8'],
    hint: 'Give up your queen: a check on the a5 to e1 diagonal wins it back with interest.',
  },
  // Tactics
  {
    id: 'royal-fork', set: 'tactics', level: 'Beginner', title: 'The Royal Fork',
    story: 'The black king and queen sit on squares a knight can hit together.',
    goal: 'Win the queen', fen: 'q3k3/8/8/1N6/8/8/8/4K3 w - - 0 1', solution: ['Nc7+', 'Kd7', 'Nxa8'],
    hint: 'Find a knight check that also attacks a8.',
  },
  {
    id: 'discovered', set: 'tactics', level: 'Beginner', title: 'Discovered Check',
    story: 'Your rook stares down the e-file, blocked only by your own knight.',
    goal: 'Win the queen', fen: '4k3/8/8/8/8/2q5/4N3/4R1K1 w - - 0 1', solution: ['Nxc3+'],
    hint: 'Move the knight with a capture: the rook gives the check.',
  },
  {
    id: 'skewer', set: 'tactics', level: 'Intermediate', title: 'The Skewer',
    story: 'King in front, rook behind, both on the same diagonal.',
    goal: 'Win the rook', fen: '8/8/5k2/8/8/2r5/8/1K4B1 w - - 0 1', solution: ['Bd4+', 'Ke6', 'Bxc3'],
    hint: 'Check the king along the diagonal that also passes through c3.',
  },
  // Checkmates
  {
    id: 'back-rank', set: 'mates', level: 'Beginner', title: 'Back-Rank Mate',
    story: 'Black castled and never gave the king an escape square.',
    goal: 'Checkmate in 1', fen: '6k1/pp3ppp/8/8/8/8/PP3PPP/4R1K1 w - - 0 1', solution: ['Re8#'],
    hint: 'The king is trapped behind its pawns.',
  },
  {
    id: 'arabian', set: 'mates', level: 'Beginner', title: 'Arabian Mate',
    story: 'A rook and a knight: one of the oldest mating patterns there is.',
    goal: 'Checkmate in 1', fen: '7k/7p/5N2/8/8/8/8/6RK w - - 0 1', solution: ['Rg8#'],
    hint: 'The knight on f6 guards g8.',
  },
  {
    id: 'philidor', set: 'mates', level: 'Advanced', title: 'Philidor’s Legacy',
    story: 'The famous smothered mate: double check, a queen sacrifice, and a knight finishes it.',
    goal: 'Checkmate in 3', fen: '5rk1/5Npp/8/8/8/1Q6/5PPP/6K1 w - - 0 1', solution: ['Nh6+', 'Kh8', 'Qg8+', 'Rxg8', 'Nf7#'],
    hint: 'Start with a double check.',
  },
  // Endgames
  {
    id: 'underpromote', set: 'endgames', level: 'Intermediate', title: 'Promote to a Knight',
    story: 'A new queen would be taken at once. A new knight forks the king and the queen.',
    goal: 'Win the queen', fen: '8/2q1P1k1/8/8/8/8/8/K7 w - - 0 1', solution: ['e8=N+', 'Kf7', 'Nxc7'],
    hint: 'Not every pawn wants to be a queen.',
  },
  {
    id: 'breakthrough', set: 'endgames', level: 'Advanced', title: 'The Pawn Breakthrough',
    story: 'Three pawns against three, and the kings are far away. A sacrifice opens the road.',
    goal: 'Make a new queen', fen: '8/ppp5/8/PPP5/8/8/8/k6K w - - 0 1', solution: ['b6', 'axb6', 'c6', 'bxc6', 'a6'],
    hint: 'Push the middle pawn first.',
  },
  // Defence
  {
    id: 'capture-checker', set: 'defence', level: 'Beginner', title: 'Capture the Checker',
    story: 'A knight jumped in with check. Of the three ways out of check, one wins a piece.',
    goal: 'Escape check and win a piece', fen: '4k3/8/8/8/8/5n2/8/3QK3 w - - 0 1', solution: ['Qxf3'],
    hint: 'Can anything take the knight?',
  },
  {
    id: 'stalemate', set: 'defence', level: 'Advanced', title: 'The Stalemate Trick',
    story: 'You are a queen down and your king cannot move. Get rid of your last piece and it is a draw.',
    goal: 'Save the draw by stalemate', fen: '7k/8/8/8/8/1q6/8/K5Q1 w - - 0 1', solution: ['Qg8+', 'Kxg8'],
    hint: 'Offer the queen with check.',
  },
];

export const SCENARIOS: Scenario[] = lang === 'pt' ? BASE.map((s) => ({ ...s, ...SCENARIOS_PT[s.id] })) : BASE;

export const scenarioById = (id: string) => SCENARIOS.find((s) => s.id === id);
