import { Chess } from 'chess.js';
import { Scenario, ScenarioCategory, ScenarioProgress } from '../types/chess';

const CUSTOM_SCENARIOS_KEY = 'chess_review_custom_scenarios_v1';
const SCENARIO_PROGRESS_KEY = 'chess_review_scenario_progress_v1';

export const SCENARIO_CATEGORY_META: Record<
  ScenarioCategory,
  { label: string; shortLabel: string; accent: string; description: string }
> = {
  opening_ideas: {
    label: 'Opening Ideas & Traps',
    shortLabel: 'Openings',
    accent: '#B48A5C',
    description: 'Signature tactical traps, pawn breaks, and middlegame plans straight from key openings.',
  },
  tactics: {
    label: 'Tactical Patterns',
    shortLabel: 'Tactics',
    accent: '#3D7BE8',
    description: 'Classic sacrifices, forcing checkmates, forks, pins, and deflections.',
  },
  endgames: {
    label: 'Essential Endgames',
    shortLabel: 'Endgames',
    accent: '#5BAE4C',
    description: 'Must-know theoretical positions like Lucena, Philidor, opposition, and mating nets.',
  },
  strategy: {
    label: 'Strategy & Structures',
    shortLabel: 'Strategy',
    accent: '#1BAFA6',
    description: 'Positional plans: minority attacks, outposts, good knight vs bad bishop, and pawn breaks.',
  },
  defense: {
    label: 'Defense & Survival',
    shortLabel: 'Defense',
    accent: '#EE8333',
    description: 'Stay calm under pressure, find perpetual checks, and neutralize fierce attacks.',
  },
};

export const BUILTIN_SCENARIOS: Scenario[] = [
  // ==================== OPENING IDEAS & TRAPS ====================
  {
    id: 'sc-carokann-smothered-trap',
    title: 'Caro-Kann: Smothered Mate Trap',
    category: 'opening_ideas',
    difficulty: 'beginner',
    openingTag: 'Caro-Kann Defense',
    side: 'w',
    // After 1.e4 c6 2.d4 d5 3.Nc3 dxe4 4.Nxe4 Nd7 5.Qe2 Ngf6??
    fen: 'r1bqkb1r/pp1npppp/2p2n2/8/3PN3/8/PPP1QPPP/R1B1KBNR w KQkq - 2 6',
    goalType: 'sequence',
    goalLabel: 'Deliver checkmate in 1',
    description:
      'One of the most famous traps in the Caro-Kann! Black played 5...Ngf6?? forgetting that the e7 pawn is pinned by White’s queen on e2.',
    keyIdea:
      'Always watch the e-file pin in the 4...Nd7 Caro-Kann. If Black plays ...Ngf6 without ...e6 or ...Ndf6 first, Nd6 is instant smothered checkmate!',
    hint: 'The e7 pawn is pinned to Black’s king by your queen on e2. Where can the e4 knight jump?',
    solutionSan: ['Nd6#'],
    isBuiltIn: true,
  },
  {
    id: 'sc-carokann-advance-c5',
    title: 'Caro-Kann Advance: Breaking the Center',
    category: 'opening_ideas',
    difficulty: 'beginner',
    openingTag: 'Caro-Kann Defense',
    side: 'b',
    // After 1.e4 c6 2.d4 d5 3.e5 Bf5 4.Nf3 e6 5.Be2
    fen: 'rn1qkbnr/pp3ppp/2p1p3/3pPb2/3P4/5N2/PPP1BPPP/RNBQK2R b KQkq - 1 5',
    goalType: 'win',
    goalLabel: 'Strike the center & play out the middlegame',
    description:
      'White has built a space-gaining pawn chain on d4 and e5. You developed your light-squared bishop to f5 and locked in e6. Now launch the thematic pawn break!',
    keyIdea:
      'Attack the base of White’s pawn chain with ...c5! Follow up with ...Nc6, ...Qb6 (or ...Nge7-c6), pressuring d4 and gaining active piece play.',
    hint: 'Challenge White’s d4 pawn immediately with a queenside pawn push.',
    targetMoves: 6,
    isBuiltIn: true,
  },
  {
    id: 'sc-carokann-fantasy-punish',
    title: 'Caro-Kann Fantasy: Punish the Weakened Diagonal',
    category: 'opening_ideas',
    difficulty: 'intermediate',
    openingTag: 'Caro-Kann Defense',
    side: 'b',
    // After 1.e4 c6 2.d4 d5 3.f3 dxe4 4.fxe4 e5 5.Nf3 exd4 6.Qxd4?? -> Actually classic trap: 1.e4 c6 2.d4 d5 3.f3 e6 4.Nc3? No, let's use 1.e4 c6 2.d4 d5 3.f3 dxe4 4.fxe4 e5 5.dxe5?? Qh4+!
    fen: 'rnbqkbnr/pp3ppp/2p5/4P3/4P3/8/PPP3PP/RNBQKBNR b KQkq - 0 5',
    goalType: 'sequence',
    goalLabel: 'Punish 5. dxe5?? with a decisive fork',
    description:
      'In the Caro-Kann Fantasy Variation (3. f3), White greedily captured 5. dxe5?? leaving the e1-h4 diagonal wide open.',
    keyIdea:
      'When White plays f3/fxe4, the e1-h4 diagonal becomes fatally weak. 5...Qh4+ wins material or wrecks White’s king safety on the spot!',
    hint: 'Check White’s exposed king along the h4-e1 diagonal while eyeing the e4 pawn.',
    solutionSan: ['Qh4+', 'g3', 'Qxe4+'],
    isBuiltIn: true,
  },
  {
    id: 'sc-queens-gambit-trap',
    title: "Queen's Gambit: The Classic Elephant Trap",
    category: 'opening_ideas',
    difficulty: 'intermediate',
    openingTag: "Queen's Gambit Declined",
    side: 'b',
    // After 1.d4 d5 2.c4 e6 3.Nc3 Nf6 4.Bg5 Nbd7 5.cxd5 exd5 6.Nxd5??
    fen: 'r1bqkb1r/pppn1ppp/5n2/3N2B1/3P4/8/PP2PPPP/R2QKBNR b KQkq - 0 6',
    goalType: 'sequence',
    goalLabel: 'Win a full piece with a famous tactical refutation',
    description:
      'White thought the f6 knight was pinned to your queen and snatched the d5 pawn with 6. Nxd5?? Show why the pin is an illusion!',
    keyIdea:
      'Because White’s king sits on e1 and the d8 queen is guarded only once, 6...Nxd5! 7. Bxd8 Bb4+ forces 8. Qd2 Bxd2+ 9. Kxd2 Kxd8, leaving Black up a clean knight!',
    hint: 'Ignore the pin on f6! What happens if you take on d5 anyway?',
    solutionSan: ['Nxd5', 'Bxd8', 'Bb4+', 'Qd2', 'Bxd2+', 'Kxd2', 'Kxd8'],
    isBuiltIn: true,
  },

  // ==================== TACTICAL PATTERNS ====================
  {
    id: 'sc-greek-gift',
    title: 'The Greek Gift Sacrifice (Bxh7+)',
    category: 'tactics',
    difficulty: 'intermediate',
    side: 'w',
    // Classic Greek Gift setup: White Bd3, Nf3, Qd1, e5 pawn, Black castled king on g8 without Nf6
    fen: 'r1bq1rk1/pppn1ppp/4p3/3pP3/3P4/3B1N2/PPP2PPP/R1BQK2R w KQ - 1 8',
    goalType: 'sequence',
    goalLabel: 'Launch the Bxh7+ Ng5+ Qh5 mating attack',
    description:
      'All three conditions for the classic Greek Gift are present: your e5 pawn kicks away the f6 defender, your bishop aims at h7, and your knight + queen can immediately join the attack.',
    keyIdea:
      'Sacrifice with Bxh7+! After Kxh7, Ng5+ drags the king out (Kg8 -> Qh5 or Kg6 -> h4/Qd3+) for an unstoppable kingside attack.',
    hint: 'Sacrifice your light-squared bishop on h7 to rip open Black’s king shelter!',
    solutionSan: ['Bxh7+', 'Kxh7', 'Ng5+', 'Kg8', 'Qh5'],
    isBuiltIn: true,
  },
  {
    id: 'sc-back-rank-deflection',
    title: 'Back-Rank Deflection',
    category: 'tactics',
    difficulty: 'beginner',
    side: 'w',
    // White: Qa4, Rd1, Kg1; Black: Qd8, Re8, Kg8, pawns f7 g7 h7
    fen: '3qr1k1/5ppp/8/8/Q7/8/5PPP/3R2K1 w - - 0 1',
    goalType: 'sequence',
    goalLabel: 'Exploit the overloaded defender for mate',
    description:
      'Black’s king is trapped behind its own pawns on f7, g7, h7. Both Black’s queen and rook guard the back rank, but you can overload them!',
    keyIdea:
      'Sacrifice the queen on e8 (or deflect with Qxd8) to clear the d8/e8 defenders and deliver back-rank checkmate.',
    hint: 'Look at the e8 rook and d8 queen. Which capture forces checkmate?',
    solutionSan: ['Qxe8+', 'Qxe8', 'Rd8', 'Kf8', 'Rxe8+'],
    isBuiltIn: true,
  },
  {
    id: 'sc-smothered-mate-classic',
    title: 'Philidor’s Legacy (Smothered Mate)',
    category: 'tactics',
    difficulty: 'advanced',
    side: 'w',
    // Classic Philidor's Legacy: White Qb3, Nf7, Kg1; Black Kg8, Rf8, pawns g7 h7
    fen: '5rk1/5Npp/8/8/8/1Q6/5PPP/6K1 w - - 0 1',
    goalType: 'sequence',
    goalLabel: 'Execute the classic smothered checkmate',
    description:
      'The most famous queen sacrifice in chess history! Your queen on b3 pins the f7 knight’s diagonal to g8.',
    keyIdea:
      'Double check with Nh6+ forces Kh8, then Qg8+! forces Rxg8, trapping Black’s own king for Nf7# smothered mate!',
    hint: 'Start with a discovered double check using your knight!',
    solutionSan: ['Nh6+', 'Kh8', 'Qg8+', 'Rxg8', 'Nf7#'],
    isBuiltIn: true,
  },
  {
    id: 'sc-knight-royal-fork',
    title: 'Deflection into a Royal Fork',
    category: 'tactics',
    difficulty: 'beginner',
    side: 'w',
    // White: Kg1, Re1, Qg3, Nd5; Black: Kg8, Qd8, Re8, pawns f7 g7 h7
    // 1. Rxe8+ Qxe8 2. Nf6+! (g7 pawn is pinned by Qg3!) forks Kg8 and Qe8!
    fen: '3qr1k1/5ppp/8/3N4/8/6Q1/5PPP/4R1K1 w - - 0 1',
    goalType: 'sequence',
    goalLabel: 'Deflect the queen into a pinned royal fork',
    description:
      'Black’s rook on e8 is guarded by the queen on d8, and your queen on g3 pins the g7 pawn to Black’s king. Combine deflection with a royal knight fork!',
    keyIdea:
      'Trade rooks on e8 to lure Black’s queen onto the forkable e8 square, then jump Nf6+! Black cannot take with gxf6 because g7 is pinned by your queen on g3.',
    hint: 'Trade rooks on e8 first to pull Black’s queen onto e8, then look at your knight on d5!',
    solutionSan: ['Rxe8+', 'Qxe8', 'Nf6+', 'Kf8', 'Nxe8'],
    isBuiltIn: true,
  },

  // ==================== ESSENTIAL ENDGAMES ====================
  {
    id: 'sc-lucena-bridge',
    title: 'Lucena Position: Building the Bridge',
    category: 'endgames',
    difficulty: 'intermediate',
    side: 'w',
    // Classic Lucena: White Ke8, Pe7, Rc1; Black Kf6, Rd2 (White to move, cuts king off or builds bridge with Rc4!)
    // Standard Lucena: White Kd8, Pd7, Rf1; Black Kf7, Re2 -> 1. Rf4! (4th rank bridge!)
    fen: '3K4/3P1k2/8/8/8/8/4r3/5R2 w - - 0 1',
    goalType: 'win',
    goalLabel: 'Build the bridge and promote the d7 pawn',
    description:
      'The single most important rook endgame in chess! Your pawn is on the 7th rank, your king is in front of it, and Black’s king is cut off by one file.',
    keyIdea:
      'First lift your rook to the 4th rank (1. Rf4!). Then bring your king out (Kc7-Kc6-Kd5) and when Black checks from behind, block with your rook on d4 ("building the bridge")!',
    hint: 'Lift your rook to the 4th rank (Rf4!) before stepping your king out from d8.',
    isBuiltIn: true,
  },
  {
    id: 'sc-philidor-defense',
    title: 'Philidor Position: Drawing a Pawn-Down Rook Endgame',
    category: 'endgames',
    difficulty: 'intermediate',
    side: 'b',
    // Classic Philidor: White Ke5, Pe4, Rb7; Black Ke8, Ra6 (Black to move: 1...Ra6 is already on 6th! Let's put Black rook on a2 so Black must play 1...Ra6!)
    fen: '4k3/1R6/8/4K3/4P3/8/r7/8 b - - 0 1',
    goalType: 'draw',
    goalLabel: 'Hold the draw using the 6th-rank technique',
    description:
      'You are a pawn down in a rook endgame, but your king stands in front of the enemy pawn. Defend accurately to secure the theoretical draw!',
    keyIdea:
      'Keep your rook on the 6th rank (1...Ra6!) to prevent White’s king from ever advancing to d6/f6. The moment White pushes e5-e6, drop your rook to the 1st rank (...Ra1!) and check endlessly from behind!',
    hint: 'Place your rook on the 6th rank to wall off White’s king from the 6th rank.',
    targetMoves: 6,
    isBuiltIn: true,
  },
  {
    id: 'sc-kp-opposition',
    title: 'King & Pawn Endgame: Taking the Opposition',
    category: 'endgames',
    difficulty: 'beginner',
    side: 'w',
    // White Ke4, Pe3; Black Ke6 -> 1. Kf4? No: White Ke3, Pe2; Black Ke5 -> Better: White Kd4, Pe4; Black Kd6 -> 1. e5+ throws away! White Kf4, Pe4; Black Kf6
    // Standard key-square win: White Kd5, Pe4; Black Kd7 -> 1. Ke5! Ke7 2. Kf5 Kf7 3. e5 ...
    fen: '8/3k4/8/3K4/4P3/8/8/8 w - - 0 1',
    goalType: 'win',
    goalLabel: 'Use opposition to promote the pawn',
    description:
      'Your king is already ahead of your pawn! Avoid pushing the pawn prematurely. Use your king to seize key squares and force Black’s king back.',
    keyIdea:
      'Keep your king in front of the pawn and take direct opposition (kings facing each other with 1 square between). Push the pawn only when your king controls the promotion path.',
    hint: 'Don’t rush e5 yet! Step your king to e5 or c5 to outflank Black’s king.',
    isBuiltIn: true,
  },
  {
    id: 'sc-rook-king-mate',
    title: 'Basic Checkmate: King & Rook vs King',
    category: 'endgames',
    difficulty: 'beginner',
    side: 'w',
    fen: '8/8/4k3/8/8/4K3/8/R7 w - - 0 1',
    goalType: 'win',
    goalLabel: 'Force checkmate with Rook + King',
    description:
      'Master the box method (cutting off the enemy king rank by rank) to drive Black’s king to the edge of the board and deliver checkmate.',
    keyIdea:
      'Use your rook to cut off a rank or file, bring your king in opposition, and shrink the box until checkmate on the edge!',
    hint: 'Start by cutting off the 5th rank with Ra5 or bringing your king up.',
    isBuiltIn: true,
  },

  // ==================== STRATEGY & STRUCTURES ====================
  {
    id: 'sc-carlsbad-minority',
    title: 'Carlsbad Structure: The Queenside Minority Attack',
    category: 'strategy',
    difficulty: 'intermediate',
    openingTag: 'Caro-Kann / QGD',
    side: 'w',
    // Classic Carlsbad structure (mirrors Caro-Kann Exchange & QGD Exchange): White pawns a2,b2,d4 vs Black a6,b7,c6,d5
    fen: 'r2q1rk1/1p2bppp/p1p1pn2/3p2B1/3P4/2NBPN2/PP3PPP/R2Q1RK1 w - - 0 11',
    goalType: 'win',
    goalLabel: 'Execute the b4-b5 minority attack plan',
    description:
      'A classic Carlsbad pawn structure (arising from both the QGD Exchange and reversed Caro-Kann Exchange). White has a 2-vs-3 queenside pawn minority. Turn it into a permanent weakness in Black’s camp!',
    keyIdea:
      'Prepare b2-b4-b5 with Rab1 (or b4 directly) to trade your b-pawn for Black’s c6 pawn, leaving Black with a backward c6 pawn or an isolated d5 pawn.',
    hint: 'Prepare the queenside pawn march b4, then b5, by supporting the b-file with a rook or pushing b4.',
    targetMoves: 6,
    isBuiltIn: true,
  },
  {
    id: 'sc-good-knight-bad-bishop',
    title: 'Good Knight vs Bad Bishop',
    category: 'strategy',
    difficulty: 'advanced',
    side: 'w',
    // White: Kg1, Nd4, pawns a4,b4,d3,e4,f2,g2,h2; Black: Kg8, Bc8, pawns a6,b5,c6,d6,e5,f7,g7,h7
    fen: '2b3k1/5ppp/p1pp4/1p2p3/PP1NP3/3P4/5PPP/6K1 w - - 0 1',
    goalType: 'win',
    goalLabel: 'Convert your dominant knight into a winning endgame',
    description:
      'Black’s pawns on b5, c6, d6, e5 are fixed on light squares, turning their light-squared bishop into a tall pawn. Exploit your monster knight and queenside targets!',
    keyIdea:
      'Attack the weak c6 pawn, fix targets on light squares, create a passed pawn on the a-file, and invade with your king.',
    hint: 'Capture on b5 or target c6 with your knight to break open the queenside.',
    isBuiltIn: true,
  },

  // ==================== DEFENSE & SURVIVAL ====================
  {
    id: 'sc-perpetual-check-rescue',
    title: 'Perpetual Check Rescue',
    category: 'defense',
    difficulty: 'beginner',
    side: 'w',
    // White is down a rook and bishop, but Black's king on h8/g8 is wide open!
    // White: Kg1, Qe6; Black: Kh8, Qd2, Rb8, Bb7, pawns g7 h7 -> Qg8+? No, Rxg8.
    // Clean perpetual: White Kg1, Qg5; Black Kh8, Qd1+, Ra8, Bc8, pawns f7 g7? Wait:
    // White Kg1, Qe8+, Kh7, Qh5+, Kg8, Qe8+ -> exact unstoppable perpetual!
    fen: 'r1b3k1/5ppp/8/4Q3/8/8/1q3PPP/6K1 w - - 0 1',
    goalType: 'sequence',
    goalLabel: 'Save the lost position with perpetual check (or mate!)',
    description:
      'You are down a full rook and bishop and Black threatens mate on b1/c1. Look closely at Black’s back rank and exposed king!',
    keyIdea:
      'Never resign when your opponent’s king lacks luft! Here 1. Qe8# is actually instant back-rank checkmate. Always check forcing moves first!',
    hint: 'Is Black’s back rank actually defended?',
    solutionSan: ['Qe8#'],
    isBuiltIn: true,
  },
  {
    id: 'sc-perpetual-queen-save',
    title: 'Finding the Only Drawing Perpetual',
    category: 'defense',
    difficulty: 'intermediate',
    side: 'w',
    // White is down a Rook + Bishop and faces Qxg2# / Qd1# / Ra1#, but 1. Qc8+ Kh7 2. Qf5+ forces unstoppable perpetual!
    fen: '6k1/5pp1/7p/5Q2/b7/8/r2q2PP/7K w - - 0 1',
    goalType: 'draw',
    goalLabel: 'Force a draw against overwhelming material',
    description:
      'Black is up a full rook and bishop and threatens instant checkmate on g2, d1, and a1! You cannot give Black a single free tempo. Find the continuous checking net.',
    keyIdea:
      'Start with 1. Qc8+ Kh7 2. Qf5+! If 2...Kg8, repeat with Qc8+. If 2...g6, take 3. Qxf7+ Kh8 4. Qf8+ Kh7 5. Qf7+ for an unstoppable perpetual check!',
    hint: 'Check on the 8th rank with Qc8+, then bounce back to f5+!',
    targetMoves: 5,
    isBuiltIn: true,
  },
];

export function loadCustomScenarios(): Scenario[] {
  try {
    const raw = localStorage.getItem(CUSTOM_SCENARIOS_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? parsed : [];
  } catch {
    return [];
  }
}

export function saveCustomScenarios(customs: Scenario[]): void {
  try {
    localStorage.setItem(CUSTOM_SCENARIOS_KEY, JSON.stringify(customs));
  } catch {
    // ignore
  }
}

export function loadAllScenarios(): Scenario[] {
  return [...loadCustomScenarios(), ...BUILTIN_SCENARIOS];
}

export function loadScenarioProgressMap(): Record<string, ScenarioProgress> {
  try {
    const raw = localStorage.getItem(SCENARIO_PROGRESS_KEY);
    if (!raw) return {};
    return JSON.parse(raw) || {};
  } catch {
    return {};
  }
}

export function saveScenarioProgress(
  scenarioId: string,
  solved: boolean,
  accuracy: number
): Record<string, ScenarioProgress> {
  const map = loadScenarioProgressMap();
  const prev = map[scenarioId];
  map[scenarioId] = {
    solved: Boolean(prev?.solved || solved),
    attempts: (prev?.attempts || 0) + 1,
    bestAccuracy: Math.max(prev?.bestAccuracy || 0, Math.round(accuracy)),
    lastPlayedAt: Date.now(),
  };
  try {
    localStorage.setItem(SCENARIO_PROGRESS_KEY, JSON.stringify(map));
  } catch {
    // ignore
  }
  return map;
}

export function validateScenarioFen(fen: string): { valid: boolean; side: 'w' | 'b'; error?: string } {
  try {
    const chess = new Chess(fen.trim());
    if (chess.isGameOver()) {
      return { valid: false, side: chess.turn(), error: 'This position is already game over.' };
    }
    return { valid: true, side: chess.turn() };
  } catch {
    return { valid: false, side: 'w', error: 'Invalid FEN string. Check piece placement and turn.' };
  }
}
