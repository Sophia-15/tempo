// Every piece of English UI copy. strings.pt.ts mirrors it key for key; import `t` from ./strings.
// Character lines, lessons and scenarios are translated in content/pt/.
import type { PieceSymbol } from 'chess.js';
import type { MoveRating } from '../lib/types';

const PIECE: Record<PieceSymbol, string> = { p: 'pawn', n: 'knight', b: 'bishop', r: 'rook', q: 'queen', k: 'king' };
const PIECES: Record<PieceSymbol, string> = { p: 'pawns', n: 'knights', b: 'bishops', r: 'rooks', q: 'queens', k: 'kings' };
const SIDE = { w: 'White', b: 'Black' } as const;
const moves = (n: number) => `${n} ${n === 1 ? 'move' : 'moves'}`;
const andList = (xs: string[]) => (xs.length < 2 ? xs.join('') : `${xs.slice(0, -1).join(', ')} and ${xs[xs.length - 1]}`);

/** Enough of a chess.js move to describe it. */
export interface MoveInfo { san: string; piece: PieceSymbol; color: 'w' | 'b'; to: string; captured?: PieceSymbol; promotion?: PieceSymbol }

export const strings = {
  app: { name: 'tempo' },
  nav: {
    home: 'Home', play: 'Play', puzzles: 'Puzzles', learn: 'Learn', progress: 'Progress',
    playCharacter: 'Play a character', characters: 'Characters', review: 'Game review',
    lessons: 'Lessons', openings: 'Openings', tactics: 'Tactics', endgames: 'Endgames', analysis: 'Analysis board',
    players: 'Players', overview: 'Overview', settings: 'Settings',
    menu: 'Open menu', close: 'Close menu',
  },
  common: {
    you: 'You', newGame: 'New game', next: 'Next', back: 'Back', reset: 'Reset', hint: 'Hint', best: 'Best',
    loading: 'Loading', yourMove: 'Your move', continue: 'Continue', start: 'Start', close: 'Close', retry: 'Try again',
    crashed: 'This screen hit a snag.', reload: 'Reload',
    white: 'White', black: 'Black', friend: 'friend',
    side: SIDE as Record<'w' | 'b', string>,
    piece: PIECE,
  },
  levels: {
    'New to chess': 'New to chess', Novice: 'Novice', Beginner: 'Beginner', Intermediate: 'Intermediate', 'Intermediate II': 'Intermediate II',
    Advanced: 'Advanced', Expert: 'Expert', Master: 'Master', Coach: 'Coach',
  } as Record<string, string>,
  welcome: {
    hi: "Hi! I'm Tico.",
    ask: 'I keep time around here. What should I call you?',
    placeholder: 'Your name',
    go: "Let's go",
  },
  home: {
    greeting: (part: 'morning' | 'afternoon' | 'evening', name: string) => `Good ${part}, ${name}`,
    streak: (n: number) => (n > 0 ? `Day ${n} in a row. A game, a puzzle, or some training?` : 'A game, a puzzle, or some training?'),
    reminder: 'Tick-tock! One game or three puzzles keeps your streak going today.',
    playLabel: 'Play',
    playWhy: (c: { first: string; rating: number }, you: number) =>
      c.rating > you ? `A good next step: ${c.rating - you} points above you.` : `The strongest of the bunch. Can you take a game off ${c.first}?`,
    play: 'Play',
    dailyLabel: 'Daily puzzle',
    solve: 'Solve',
    solvedToday: 'Solved today',
    learnLabel: 'Keep learning',
    lesson: (n: number, title: string) => `Lesson ${n}: ${title}`,
    allLessonsDone: 'Every lesson done!',
    lastGame: (verb: string, opp: string) => `Your last game: you ${verb} ${opp}`,
    lastNone: 'No games yet. Pip is waiting for you!',
    reviewIt: 'Review it',
    reviewLine: (acc: string, extra: string) => `${acc} accuracy${extra ? ` · ${extra}` : ''}`,
    reviewExtra: (br: number, gr: number, bl: number) =>
      br ? `${br === 1 ? 'one' : br} brilliant move${br > 1 ? 's' : ''}` : gr ? `${gr === 1 ? 'one' : gr} great move${gr > 1 ? 's' : ''}` : bl === 0 ? 'no blunders' : '',
    notReviewed: 'Not reviewed yet',
  },
  play: {
    who: 'Who do you want to play?',
    time: 'Time', playAs: 'Play as', white: 'White', random: 'Random', black: 'Black',
    casual: 'Casual', min: (n: number) => `${n} min`,
    go: (name: string) => `Play ${name}`,
    vs: (name: string) => `vs ${name}`,
    ready: 'Ready when you are',
    resign: 'Resign', hint: 'Hint', undo: 'Undo',
    hintLine: (san: string) => `Try ${san}. See why it works?`,
    material: 'Material', pointUnit: (n: number): string => n === 1 ? 'point' : 'points',
    thinking: 'Thinking…',
    reviewGame: 'Review game', again: 'Play again',
    youWon: 'You won!', youLost: 'You lost', draw: 'Draw',
    stalemate: 'Stalemate!', stalemateLabel: 'Stalemate',
    stalemateExplain: (opp: string | null) =>
      opp
        ? `${opp} has no legal moves and their king isn’t in check, so the game ends in a draw.`
        : 'You have no legal moves and your king isn’t in check, so the game ends in a draw.',
    stalemateCoach: (opp: string | null) =>
      opp
        ? `Stalemate! ${opp} isn’t in check, but has no legal moves. That’s an automatic draw.`
        : 'Stalemate! You’re not in check, but you have no legal moves. That’s an automatic draw.',
    viewBoard: 'Look at the board',
    reason: { mate: 'by checkmate', resign: 'by resignation', time: 'on time', stalemate: 'by stalemate', draw: 'by agreement', unfinished: 'unfinished' } as Record<string, string>,
    ratingChange: (d: number) => `${d >= 0 ? '+' : ''}${d} rating`,
    confirmResign: 'Resign this game?',
    practice: 'Practice position, unrated',
    liveReview: 'Live review', liveBadges: 'Badges', liveTips: 'Tips', liveEvalBar: 'Eval bar',
    tapMoveHint: 'Tap any move to hear why.',
    bestWas: (san: string) => `Best: ${san}`,
    whyBad: {
      stalemate: 'That stalemates the position, turning a win into a draw.',
      mateIn1: (ref: string) => `That walks straight into checkmate with ${ref}.`,
      mateIn: (n: number, ref: string) => `That allows forced checkmate in ${n}, starting with ${ref}.`,
      missedMate1: (best: string, isPlayer: boolean) => `${isPlayer ? 'You' : 'I'} missed checkmate in one with ${best}!`,
      missedMate: (n: number, best: string, isPlayer: boolean) => `${isPlayer ? 'You' : 'I'} missed a forced mate in ${n}, starting with ${best}.`,
      badCapture: (piece: PieceSymbol, sq: string, ref: string, isPlayer: boolean) =>
        `Taking on ${sq} loses ${isPlayer ? 'your' : 'my'} ${PIECE[piece]} to ${ref}.`,
      hangingMoved: (piece: PieceSymbol, sq: string, ref: string, isPlayer: boolean) =>
        `That leaves ${isPlayer ? 'your' : 'my'} ${PIECE[piece]} on ${sq} hanging, and ${ref} can take it.`,
      badTrade: (piece: PieceSymbol, sq: string, ref: string, isPlayer: boolean) =>
        `That puts ${isPlayer ? 'your' : 'my'} ${PIECE[piece]} on ${sq} into a losing trade. ${ref} wins material.`,
      droppedDefender: (from: string, piece: PieceSymbol, sq: string, ref: string, isPlayer: boolean) =>
        `Moving from ${from} stops defending ${isPlayer ? 'your' : 'my'} ${PIECE[piece]} on ${sq}, so ${ref} takes it.`,
      leftHanging: (piece: PieceSymbol, sq: string, ref: string, isPlayer: boolean) =>
        `That leaves ${isPlayer ? 'your' : 'my'} ${PIECE[piece]} on ${sq} undefended, and ${ref} wins it.`,
      underAttack: (piece: PieceSymbol, sq: string, ref: string, isPlayer: boolean) =>
        `${isPlayer ? 'Your' : 'My'} ${PIECE[piece]} on ${sq} was under fire, so ${ref} wins it.`,
      allowsFork: (ref: string, t1: PieceSymbol, t2: PieceSymbol, isPlayer: boolean) =>
        `That allows a fork with ${ref}, hitting ${isPlayer ? 'your' : 'my'} ${PIECE[t1]} and ${PIECE[t2]} at once.`,
      allowsPin: (ref: string, a: PieceSymbol, sq: string, b: PieceSymbol, isPlayer: boolean) =>
        `That allows ${ref}, pinning ${isPlayer ? 'your' : 'my'} ${PIECE[a]} on ${sq} to ${isPlayer ? 'your' : 'my'} ${PIECE[b]}.`,
      allowsSkewer: (ref: string, a: PieceSymbol, b: PieceSymbol, isPlayer: boolean) =>
        `That allows ${ref}, skewering ${isPlayer ? 'your' : 'my'} ${PIECE[a]} and ${PIECE[b]}.`,
      checkWins: (ref: string) => `That runs into ${ref} with check and loses material.`,
      kingExposed: (ref: string) => `That leaves the king exposed to ${ref}.`,
      attackWins: (ref: string, target: PieceSymbol, sq: string, isPlayer: boolean) =>
        `That lets ${ref} attack ${isPlayer ? 'your' : 'my'} ${PIECE[target]} on ${sq} and win material.`,
      losesMaterial: (ref: string) => `After ${ref}, that ends up losing material.`,
      missedCapture: (best: string, captured: PieceSymbol, sq: string, isPlayer: boolean) =>
        `${isPlayer ? 'You' : 'I'} missed ${best}, which won the ${PIECE[captured]} on ${sq}.`,
      missedFork: (best: string, t1: PieceSymbol, t2: PieceSymbol, isPlayer: boolean) =>
        `${isPlayer ? 'You' : 'I'} missed a fork with ${best}, hitting the ${PIECE[t1]} and ${PIECE[t2]}.`,
      missedPin: (best: string, a: PieceSymbol, b: PieceSymbol, isPlayer: boolean) =>
        `${isPlayer ? 'You' : 'I'} missed ${best}, pinning the ${PIECE[a]} to the ${PIECE[b]}.`,
      dropsPawn: (sq: string, ref: string) => `That drops the pawn on ${sq} to ${ref}.`,
      strongerBecause: (best: string, reason: string) => `${best} was stronger: it ${reason[0].toLowerCase()}${reason.slice(1)}.`,
      letsReply: (ref: string) => `That lets ${ref} take the edge.`,
      betterWas: (best: string) => `${best} was better.`,
      solidMove: (san: string, why: string) => (why ? `${san}: ${why}` : `${san} was a solid choice here.`),
    },
  },
  review: {
    draw: 'Draw on the board', drawHelp: 'Tap a square to highlight it or drag to draw an arrow. Right-click also works with the pencil off.',
    stopDrawing: 'Clear drawings and turn off the pencil',
    startReview: 'Start review', analysing: 'Otto is studying the game…',
    accuracy: 'accuracy', showBest: 'Show best', hideBest: 'Hide best', next: 'Next', finish: 'Finish',
    equal: 'Equal', filters: 'Filters', breakdown: 'Move ratings',
    performance: 'Game rating',
    performanceHint: 'Tempo estimates playing strength from at least five moves per player, excluding book moves and forced replies. Your rating stays unchanged.',
    summary: 'Summary', prev: 'Previous moment', nextM: 'Next moment', last: 'Last moment',
    play: 'Play', pause: 'Pause', pauseOnMoments: 'Pause on key moments', keyMoment: 'Key moment',
    moveOf: (i: number, n: number) => `Move ${i} of ${n}`,
    startPosition: 'Starting position', startHint: 'Press Play to watch the game or use the right arrow to see the first move.',
    prevMove: 'Previous move', nextMove: 'Next move', lastMove: 'Last move',
    counts: ['Brilliant', 'Great', 'Best', 'Book', 'Mistake', 'Blunder'],
    notFound: 'That game could not be found.',
    pick: 'Pick a game to review',
    noGames: 'No games to review yet. Play a character first!',
    moment: (i: number, n: number) => `Moment ${i} of ${n}`,
    import: 'Import games',
    importTitle: 'Import games',
    importSub: 'Paste a PGN from chess.com, Lichess or anywhere else, or upload a .pgn file.',
    upload: 'Upload .pgn',
    paste: 'PGN',
    whichSide: 'Which side were you?',
    yourName: 'Your username there',
    found: (n: number) => (n === 1 ? '1 game found' : `${n} games found`),
    importGo: (n: number) => (n > 1 ? `Import ${n} games` : 'Import and review'),
    importBad: "That doesn't look like a PGN with moves in it.",
    importSkipped: (n: number) => `${n} ${n === 1 ? 'game was' : 'games were'} skipped because they could not be read.`,
    imported: 'Imported',
    unrated: 'Imported games never change your Tempo rating.',
    verb: { played: 'played', drew: 'drew with', beat: 'beat', lost: 'lost to' },
    resultShort: { won: 'Won', draw: 'Draw', lost: 'Lost' },
    story: (o: { open: boolean; draw: boolean; won: boolean; opp: string; n: number; how: string; brilliant: string | null; blunders: number }) => {
      let s = o.open ? `An unfinished game with ${o.opp}, ${moves(o.n)} long.`
        : o.draw ? `A draw ${o.how} with ${o.opp} after ${moves(o.n)}.`
        : o.won ? `Hoo! You beat ${o.opp} ${o.how} in ${moves(o.n)}.`
        : `${o.opp} won ${o.how} after ${moves(o.n)}.`;
      if (o.brilliant) s += ` Your ${o.brilliant} was brilliant.`;
      else if (o.blunders === 0 && o.won) s += ' Not a single blunder.';
      else if (o.blunders > 0) s += ` ${o.blunders === 1 ? 'One blunder' : `${o.blunders} blunders`} to look at.`;
      return `${s} Let's see how it happened.`;
    },
  },
  ratings: {
    book: 'Book', forced: 'Forced', brilliant: 'Brilliant', great: 'Great', best: 'Best', excellent: 'Excellent', good: 'Good',
    inaccuracy: 'Inaccuracy', mistake: 'Mistake', miss: 'Miss', blunder: 'Blunder',
  } as Record<MoveRating, string>,
  /** Otto's line for one reviewed move. `mv` is "12.Nf3", `mateIn` is set when the best line mates for the mover. */
  coach: (m: { rating: MoveRating; san: string; bestSan: string; mv: string; isPlayer: boolean; mateIn: number | null; stalemate?: boolean }): { title: string; text: string } => {
    const who = m.isPlayer ? 'You' : 'They';
    if (m.san.includes('#')) return { title: `${m.san} is checkmate`, text: m.isPlayer ? 'Game over, and well played. The king has nowhere to go.' : 'Game over. Look back at the moves before it to see where the net closed.' };
    if (m.stalemate) {
      const threw = (m.rating === 'blunder' || m.rating === 'mistake' || m.rating === 'miss') && m.bestSan !== m.san;
      return {
        title: `${m.san} is stalemate`,
        text: threw
          ? `Stalemate! The other side isn’t in check, but has no legal moves, turning a winning game into a draw. ${m.bestSan} kept the win.`
          : 'Stalemate! The other side isn’t in check, but has no legal moves, so the game ends in a draw.',
      };
    }
    switch (m.rating) {
      case 'book': return { title: `${m.san} is a book move`, text: `${m.mv} is well-known opening theory. Good to know it!` };
      case 'forced': return { title: `${m.san} was forced`, text: 'It was the only legal move.' };
      case 'brilliant': return { title: `${m.san} is brilliant`, text: `${who} gave up material, and it works: the position after ${m.san} is even better. Hoo!` };
      case 'great': return { title: `${m.san} is great`, text: 'The only good move here. Every other move let the advantage slip.' };
      case 'best': return { title: `${m.san} is best`, text: m.mateIn ? `Exactly the engine's choice, and it leads to mate in ${m.mateIn}.` : "Exactly the engine's choice. Nothing better here." };
      case 'excellent': return { title: `${m.san} is excellent`, text: `Almost as good as ${m.bestSan}, the top move.` };
      case 'good': return { title: `${m.san} is good`, text: `A solid move. ${m.bestSan} was a little more precise.` };
      case 'inaccuracy': return { title: `${m.san} is an inaccuracy`, text: `${m.mv} gives away a bit. ${m.bestSan} was stronger.` };
      case 'mistake': return { title: `${m.san} is a mistake`, text: `${m.mv} lets the game turn. ${m.bestSan} was better.` };
      case 'miss': return { title: `${m.san} is a miss`, text: `The last move was an error, and ${m.bestSan} would have punished it. ${m.san} lets it go.` };
      case 'blunder': return { title: `${m.san} is a blunder`, text: `${m.mv} is a blunder. ${m.bestSan} was the way to keep the game.` };
    }
  },
  /** Coach text built from a move. */
  moves: {
    /** "Play the knight to f3", "Take on d5 with the pawn", "Castle kingside". */
    order: (m: MoveInfo) => {
      const check = m.san.includes('#') ? ', with mate' : m.san.includes('+') ? ', with check' : '';
      if (m.san.startsWith('O-O-O')) return `Castle queenside${check}.`;
      if (m.san.startsWith('O-O')) return `Castle kingside${check}.`;
      if (m.promotion) return `Promote the pawn on ${m.to} to a ${PIECE[m.promotion]}${check}.`;
      if (m.captured) return `Take on ${m.to} with the ${PIECE[m.piece]}${check}.`;
      if (m.piece === 'p') return `Push the pawn to ${m.to}${check}.`;
      return `Play the ${PIECE[m.piece]} to ${m.to}${check}.`;
    },
    /** "Black brought the knight to f6." */
    story: (m: MoveInfo) => {
      const who = SIDE[m.color];
      const check = m.san.includes('+') ? ', with check' : '';
      if (m.san.startsWith('O-O-O')) return `${who} castled queenside.`;
      if (m.san.startsWith('O-O')) return `${who} castled kingside.`;
      if (m.captured) return `${who} took on ${m.to} with the ${PIECE[m.piece]}${check}.`;
      if (m.piece === 'p') return `${who} pushed the pawn to ${m.to}${check}.`;
      return `${who} brought the ${PIECE[m.piece]} to ${m.to}${check}.`;
    },
  },
  puzzles: {
    themeChart: 'Puzzle results by theme', strength: 'Strength',
    themeHint: 'Solved without hints across all modes. Click any point or row to practise that theme.',
    themeEmpty: 'Solve puzzles to see which themes you handle well and which to practise next.',
    themeRadarNeed: 'Solve puzzles across 3 or more themes to unlock the radar view.',
    themeAvg: (pct: number) => `Avg ${pct}%`,
    themeInspect: 'Hover a point to inspect',
    themeLegend: { strong: 'Strong (75%+)', steady: 'Steady (50–74%)', focus: 'Focus (<50%)', few: 'Under 4 tries' },
    allThemes: 'Show all themes', lessThemes: 'Show fewer themes',
    title: 'Puzzles',
    rated: 'Rated', hintUnrated: 'You used a hint. This puzzle won’t affect your rating.',
    hintAfterMiss: 'Your mistake came before the hint, so this puzzle still counts as a loss.',
    yourRating: 'Your rating',
    ratingLine: (pct: number | null) => `puzzle rating${pct === null ? '' : ` · ${pct}% solved`}`,
    diff: { standard: 'Standard', hard: 'Hard', extra: 'Extra hard', random: 'Random' },
    daily: 'Daily', dailySub: 'One puzzle a day',
    rush: 'Rush', rushSub: 'As many as you can, 3 lives',
    custom: 'Custom', customSub: 'Pick themes, no rating',
    trail: (tier: string, n: number) => `${tier} · level ${n}`,
    points: (n: number) => `${n.toLocaleString('en')} points`,
    tiers: ['Sundial', 'Hourglass', 'Pendulum', 'Cuckoo', 'Stopwatch', 'Chronograph', 'Grandfather', 'Atomic'],
    pointParts: {
      withHelp: 'Solved with help', solved: 'Solved', inARow: (n: number) => `${n} in a row`, hardest: 'New hardest puzzle',
      fast: 'Under 10 seconds', third: 'Third puzzle today', total: (n: number) => `${n} solved`,
    },
    heading: (side: string, mate: number | null, theme: string | null) =>
      mate ? `${side} mates in ${mate}` : theme ? `${side} to move: ${theme.toLowerCase()}` : `${side} to move`,
    themes: {
      fork: 'Forks', pin: 'Pins', skewer: 'Skewers', discoveredAttack: 'Discovered attacks', doubleCheck: 'Double check',
      hangingPiece: 'Hanging pieces', trappedPiece: 'Trapped pieces', sacrifice: 'Sacrifices', deflection: 'Deflection',
      attraction: 'Attraction', clearance: 'Clearance', interference: 'Interference', intermezzo: 'In-between moves',
      quietMove: 'Quiet moves', xRayAttack: 'X-ray attacks', zugzwang: 'Zugzwang', capturingDefender: 'Removing the defender',
      backRankMate: 'Back-rank mates', smotheredMate: 'Smothered mates', mateIn1: 'Mate in 1', mateIn2: 'Mate in 2', mateIn3: 'Mate in 3',
      kingsideAttack: 'Kingside attack', queensideAttack: 'Queenside attack', defensiveMove: 'Defensive moves',
      advancedPawn: 'Advanced pawns', promotion: 'Promotion', exposedKing: 'Exposed king',
      endgame: 'Endgames', middlegame: 'Middlegame', opening: 'Opening', rookEndgame: 'Rook endgames', pawnEndgame: 'Pawn endgames',
    } as Record<string, string>,
    focus: 'Focus next',
    focusLine: (theme: string, pct: number) => `${theme}: ${pct}% solved`,
    focusSub: (best: string, pct: number) => `Your weakest theme. Your best is ${best.toLowerCase()} (${pct}%).`,
    focusEmpty: 'Solve a few more puzzles and Tico will spot your weakest theme.',
    practise: (t: string) => `Practise ${t.toLowerCase()}`,
    season: (n: number) => `Season ${n + 1}`,
    shortGoal: (side: string, mate: number | null) => mate ? `${side} to move · Mate in ${mate}` : `${side} to move`,
    goal: (side: string, mate: number | null) => (mate ? `${side} to move: find the mate in ${mate}` : `${side} to move: find the best move`),
    correct: 'Yes! Keep going.',
    tryAgain: 'Not that one. Look again.',
    solvedMissed: 'Solved, after a slip', noPoints: 'No points this time',
    wrong: 'Not quite. That move lets it slip.',
    solved: 'Solved!', failed: 'Not this time', withHelp: 'Solved with help',
    speed: { fast: 'Lightning fast', ok: 'In good time', slow: 'Correct, but slow' } as Record<string, string>,
    target: (s: string) => `target ${s}`,
    nextPuzzle: 'Next puzzle', showSolution: 'Show solution',
    pointsEarned: (n: number) => `+${n} points`,
    hintPiece: 'Look at the highlighted piece.',
    hintArrow: 'Here is the move. Can you see why?',
    rushTime: { '3': '3 min', '5': '5 min', survival: 'Survival' } as Record<string, string>,
    rushStart: 'Start rush', rushOver: 'Rush over!', rushScore: (n: number) => `${n} solved`,
    rushBest: (n: number) => `Best: ${n}`,
    customTitle: 'Custom puzzles', customThemeHint: 'Pick one or more themes, or leave all unselected to practice any theme.',
    available: (n: number): string => n === 1 ? 'puzzle available' : 'puzzles available',
    unrated: 'This practice won’t affect your rating.', noMisses: 'No missed puzzles match these themes.',
    customThemes: 'Themes', customRange: 'Rating range', onlyWrong: 'Only puzzles I got wrong',
    customStart: 'Start', noneFound: 'No puzzles match. Try more themes or a wider range.',
    dailyDone: 'You solved today’s puzzle. Come back tomorrow!',
    loading: 'Fetching puzzles…',
    credit: 'Puzzles from the Lichess puzzle database (CC0).',
  },
  ownPuzzles: {
    title: 'From your games', sub: 'Your own mistakes, now as puzzles',
    private: 'Only you can see these puzzles.',
    toSolve: (n: number): string => (n === 1 ? 'puzzle to solve' : 'puzzles to solve'),
    allSolved: 'All puzzles solved!',
    again: 'Practice again',
    empty: 'Play a game to find puzzles from your mistakes.', playGame: 'Play a game',
    lookingFirst: 'Looking for your first puzzle…',
    noneAtAll: 'No puzzles found so far.',
    checkingNow: 'Checking now', waiting: 'Game queue',
    checking: (name: string) => `Checking your game vs ${name}`,
    waitingSub: 'Games are checked automatically while Puzzles is open. Pick one to check it first. Some games have no puzzle.',
    paused: 'Solve a few puzzles to resume automatic checks, or pick a game now.',
    retry: 'Try again', interrupted: 'Some games couldn’t be checked.',
    openN: (n: number) => `${n} to solve`, solved: 'Solved',
    preparing: 'Getting this game’s puzzles ready…', meanwhile: 'You can solve another one while this finishes.',
    solveOther: (name: string) => `Solve the game vs ${name}`, nextGame: 'Next game',
    solveMore: (n: number): string => (n === 1 ? 'Solve 1 more' : `Solve ${n} more`),
    byGame: 'By game', versus: (name: string) => `vs ${name}`, solvedOf: (a: number, b: number) => `${a} of ${b} solved`,
    count: (i: number, n: number) => `Puzzle ${i} of ${n}`,
    played: (san: string) => `In the game you played ${san}. Find something better.`,
    playedShort: (san: string) => `You played ${san} in the game.`,
    seeInGame: 'See it in the game',
    done: 'All done!', doneSub: (a: number, b: number) => `You solved ${a} of ${b} without help.`, finish: 'Finish',
    inReview: 'Puzzles from this game', looking: 'Turning your mistakes into puzzles…',
    none: 'No puzzles here: no mistake of yours had a single clear answer.',
    solveN: (n: number) => (n === 1 ? 'Solve 1 puzzle' : `Solve ${n} puzzles`),
    more: 'Show more', notSaved: 'This result could not be saved.',
    failed: 'Could not load your puzzles. Try again in a moment.',
  },
  profiles: {
    title: 'Players', sub: 'Know someone’s username? Find their profile.',
    search: 'Search by username', placeholder: '@username', typeMore: 'Type at least 3 characters.',
    none: (q: string) => `Nobody found with @${q}.`, failed: 'Could not load this. Try again in a moment.',
    signIn: 'Sign in to find other players and have your own profile.',
    noUsername: 'You don’t have a username yet, so nobody can find you.', pickUsername: 'Choose my username',
    notFound: (u: string) => `There is no player called @${u}.`,
    since: (d: string) => `On Tempo since ${d}`,
    isMe: 'This is how other players see you.', edit: 'Edit profile',
    hidden: (name: string, list: string) => `${name} chose not to show: ${list}.`,
    sections: { photo: 'Photo', ratings: 'Ratings', games: 'Game results', puzzles: 'Puzzles solved', streak: 'Streak', awards: 'Achievements' },
    best: (n: number) => `Best: ${n}`,
    games: 'Games', wdl: (w: number, d: number, l: number) => `${w} won · ${d} drawn · ${l} lost`,
    puzzlesSolved: 'Puzzles solved', noAwards: 'No achievements yet.',
    settingsTitle: 'Public profile',
    settingsSub: 'Choose a username so other players can find you. They see it along with your name, never your email.',
    username: 'Username', rules: '3 to 20 characters: letters, numbers and _',
    save: 'Save', saved: 'Saved.', taken: 'This username is already taken.', invalid: 'Use 3 to 20 letters, numbers or _. Some names are reserved.',
    visible: 'What others can see', visibleSub: 'Your username and name always show. Anything you turn off stays hidden from other players.',
    view: 'See my profile',
  },
  learn: {
    title: 'Learn',
    path: 'Your path with Coach Otto',
    pathSub: 'Short lessons in order. Each one ends with a quick check.',
    step: (n: number) => `Step ${n}`,
    locked: 'Locked', done: 'Done',
    lessonOf: (i: number, n: number) => `Lesson ${i} of ${n}`,
    courses: 'Courses', train: 'Train',
    filters: { All: 'All', Openings: 'Openings', Strategy: 'Strategy', Tactics: 'Tactics', Endgames: 'Endgames' } as Record<string, string>,
    topics: { Openings: 'Openings', Strategy: 'Strategy', Tactics: 'Tactics', Endgames: 'Endgames', Basics: 'Basics' } as Record<string, string>,
    min: (n: number) => `${n} min`,
    withTeacher: (name: string, level: string) => `with ${name} · ${level}`,
    tools: {
      endgames: ['Endgames', 'Play key endings against the engine.'],
      analysis: ['Analysis board', 'Paste a PGN or FEN, set up any position.'],
      openings: ['Openings', 'Your repertoire, trained with spaced repetition.'],
    },
    check: 'Check', pageOf: (i: number, n: number) => `${i} / ${n}`,
    yourTurn: 'Your turn. Make the move on the board.',
    good: 'Good. Keep going.', wellDone: 'Well done!', tryAgain: 'Not that one. Try again.',
    courseDone: 'Course complete!', backToLearn: 'Back to Learn', nextCourse: 'Next course',
  },
  openings: {
    title: 'Your openings',
    sub: (n: number) => `${n} openings, every line ordered by how often real players go down it.`,
    variation: 'Variation',
    variations: (n: number) => `${n} variations`,
    filters: { all: 'All', w: 'White', b: 'Black' },
    search: 'Search openings',
    pages: 'Pages', prevPage: 'Previous page', nextPage: 'Next page', pageN: (n: number) => `Page ${n}`,
    loading: 'Loading the repertoires…',
    add: 'Add opening', addTitle: 'Add an opening', addName: 'Name', addSide: 'You play', addMoves: 'Moves (SAN, from move 1)', addSave: 'Save opening', addError: 'Those moves are not legal from the start position.',
    tier: 'Tier',
    track: 'Course style',
    tracks: { practical: 'Practical', theory: 'Theoretical' } as Record<string, string>,
    trackHint: {
      practical: 'What players actually face online — common replies and traps.',
      theory: 'Deep critical main lines built from engine and master play.',
    } as Record<string, string>,
    customLine: (i: number) => `Line ${i}`, mainLine: 'Main line',
    playAs: (side: string) => `Play as ${side}`,
    tiers: { essentials: 'Essentials', full: 'Full' } as Record<string, string>,
    tierHint: { essentials: 'Start with the lines you’re most likely to face.', full: 'Practice every line, including less common replies.' } as Record<string, string>,
    learned: (a: number, b: number) => `${a} / ${b} lines learned`,
    known: (n: number) => `${n} known`,
    modes: {
      learn: 'Learn', learnSub: (n: number) => (n ? `${n} new ${n === 1 ? 'line' : 'lines'}` : 'All lines learned'),
      puzzles: 'Puzzles', puzzlesSub: 'Tactics from games in this opening',
    },
    lines: 'Lines', freq: (pct: string) => `${pct} of games`,
    learnThis: 'Learn this line',
    status: { new: 'New', learning: 'Learning', known: 'Known' } as Record<string, string>,
    // Trainer
    lineOf: (a: number, b: number) => `Line ${a} of ${b}`,
    checking: 'Checking that move with the engine…',
    alsoGood: (san: string) => `Good move, but this repertoire plays ${san}. Try again.`,
    loses: (pawns: string, san: string) => `That move gives away about ${pawns} pawns. The repertoire plays ${san}. Try again.`,
    notThis: (san: string) => `Not this one. The repertoire plays ${san}. Try again.`,
    endWhite: 'The engine likes White here.', endBlack: 'The engine likes Black here.', endEqual: 'The position is about equal.',
    linePass: 'Line done! Clean run.',
    lineSoon: 'Line done. Close to clean.',
    lineFail: 'Line done. Run it again to make it stick.',
    nextLine: 'Next line', stop: 'Stop', finish: 'Finish',
    // Why a move is played (generated from the position, see lib/explainMove.ts)
    whyTitle: (move: string) => `Why ${move}`,
    why: {
      mate: 'Checkmate.',
      castleShort: 'Gets the king to safety and brings the rook toward the center',
      castleLong: 'Tucks the king away on the queenside and puts the rook on the d-file at once',
      recapture: (sq: string) => `Takes back on ${sq}, so the material stays level`,
      wins: (piece: PieceSymbol, sq: string) => `Wins the ${PIECE[piece]} on ${sq}`,
      wingForCenter: 'Trades a wing pawn for a center pawn, which gives more control of the middle',
      trade: (mine: PieceSymbol, theirs: PieceSymbol) => (mine === theirs ? `Trades ${PIECES[mine]}` : `Gives the ${PIECE[mine]} for the ${PIECE[theirs]}`),
      sac: 'Gives up material on purpose: the next moves show what it gets back',
      gambit: 'Offers a pawn: taking it costs time and the center',
      check: 'Gives check, so the opponent has to answer it first',
      attacks: (piece: PieceSymbol, sq: string) => `Attacks the ${PIECE[piece]} on ${sq}`,
      kicks: (piece: PieceSymbol, sq: string) => `Hits the ${PIECE[piece]} on ${sq}, which has to move`,
      strikes: (sq: string) => `Strikes at the pawn on ${sq} and challenges the center`,
      pins: (piece: PieceSymbol, sq: string, behind: PieceSymbol) => `Pins the ${PIECE[piece]} on ${sq} to the ${PIECE[behind]}`,
      pressure: (piece: PieceSymbol, sq: string, guarded: PieceSymbol, guardedSq: string) => `Puts pressure on the ${PIECE[piece]} on ${sq}, which guards the ${PIECE[guarded]} on ${guardedSq}`,
      escapes: (piece: PieceSymbol) => `Moves the ${PIECE[piece]} out of the attack`,
      protects: (piece: PieceSymbol, sq: string) => `Protects the ${PIECE[piece]} on ${sq}`,
      develops: (piece: PieceSymbol) => `Develops the ${PIECE[piece]}`,
      controls: (sqs: string[]) => ` and controls ${andList(sqs)}`,
      aimsAt: (sq: string, side: 'w' | 'b') => `Aims at ${sq}, the weak spot next to ${SIDE[side]}'s king`,
      fianchetto: 'Puts the bishop on the long diagonal, where it eyes the center',
      prepFianchetto: 'Makes room to put the bishop on the long diagonal',
      castleReady: 'Clears the way to castle',
      centerPawn: 'Takes space in the center',
      supportCenter: 'Supports the center',
      opensFor: (pieces: PieceSymbol[]) => `Opens a line for the ${andList(pieces.map((p) => PIECE[p]))}`,
      flank: (sqs: string[]) => `Fights for ${andList(sqs)} from the side`,
      prepPush: (sq: string) => `Prepares to push the pawn to ${sq}`,
      keepsOff: (sq: string) => `Keeps enemy pieces off ${sq}`,
      stopsPush: (sq: string) => `Stops the opponent's pawn from coming to ${sq}`,
      space: 'Gains space',
      openFile: (file: string) => `Puts the rook on the open ${file}-file`,
      halfOpen: (file: string) => `Puts the rook on the half-open ${file}-file`,
      connects: 'Connects the rooks',
      queenOut: 'Brings the queen into play',
      kingSafe: 'Steps the king to a safer square',
      outpost: (piece: PieceSymbol) => `Puts the ${PIECE[piece]} on a strong central square`,
      improves: (piece: PieceSymbol) => `Moves the ${PIECE[piece]} to a better square`,
      named: (name: string) => `This is the ${name}.`,
      /** Joins a second reason to the first: "It also gives check". */
      also: (text: string) => `It also ${text[0].toLowerCase()}${text.slice(1)}`,
      /** The opponent's move in one sentence: "It attacks the pawn on e4". */
      it: (text: string) => `It ${text[0].toLowerCase()}${text.slice(1)}`,
    },
  },
  characters: {
    title: 'Meet your opponents',
    sub: 'Eight characters, eight levels. Each one plays, and talks, in their own way.',
    host: 'Your host', hostName: 'Tico the Chess Clock',
    hostLine: 'The face of Tempo. Keeps your streak, cheers your wins and drops his flag when time runs out.',
    coach: 'Your coach', reviewGame: 'Review a game',
  },
  progress: {
    title: 'Your progress',
    rapid: 'Rapid', puzzles: 'Puzzles', streak: 'Streak',
    month: (d: number) => `${d >= 0 ? '+' : ''}${d} this month`,
    bestEver: (n: number) => `best ever ${n}`,
    days: (n: number) => `${n} ${n === 1 ? 'day' : 'days'}`,
    games: (n: number) => `${n} ${n === 1 ? 'game' : 'games'} played`,
    chart: 'Rapid rating, last 3 months',
    wdl: (w: number, d: number, l: number) => `${w} won · ${d} drawn · ${l} lost`,
    chartEmpty: 'Play a few games and your rating line appears here.',
    awards: 'Awards', achievements: 'Achievements', openingsPlayed: 'Openings played',
    noOpenings: 'Play an opening three times to earn its badge.',
    settings: 'Settings', name: 'Name', sound: 'Wooden sounds', on: 'On', off: 'Off', language: 'Language',
    earned: ', earned', notEarned: ', not earned yet',
    newAward: 'New award!',
  },
  awards: {
    names: {
      'first-win': 'First win', 'first-mate': 'First checkmate', 'first-brilliant': 'Brilliant move',
      'wins-10': 'Ten wins', 'wins-50': 'Fifty wins', 'wins-100': 'A hundred wins',
      'puz-1000': 'Puzzles 1000', 'puz-1300': 'Puzzles 1300', 'puz-1600': 'Puzzles 1600',
      'streak-7': 'One week', 'streak-17': 'Devoted', 'streak-30': 'One month', 'streak-100': 'A hundred days',
    } as Record<string, string>,
    beat: (name: string) => `Beat ${name}`,
  },
  analysis: {
    targetDepth: 'Target depth',
    position: 'Load position', moves: 'Moves', white: 'White to move', black: 'Black to move',
    hint: 'Make a move or load a position to explore a line.', thinking: 'Evaluating…', unavailable: 'Engine unavailable',
    title: 'Analysis board', paste: 'Paste a PGN or FEN', load: 'Load', start: 'Start position', flip: 'Flip board',
    invalid: 'That does not look like a PGN or FEN.', engine: 'Engine', best: 'Best line',
    stalemate: 'Stalemate · Draw (1/2-1/2)', checkmate: 'Checkmate',
  },
  endgames: {
    title: 'Endgames', sub: 'Essential checkmates, pawn races, rook endings, and classic studies to play out against the engine.', play: 'Play it',
    filterLabel: 'Endgame category',
    categories: { all: 'All', mates: 'Basic mates', pawns: 'Pawns', rooks: 'Rooks', pieces: 'Queen & pieces' } as Record<string, string>,
    list: [
      { title: 'Queen and king', sub: 'Push the king to the edge, then mate without stalemating.' },
      { title: 'Rook and king', sub: 'Use the rook to cut the king off, one rank at a time.' },
      { title: 'Two bishops', sub: 'The bishops work as a team on neighbouring diagonals.' },
      { title: 'Knight and bishop', sub: 'Drive the enemy king to the corner that matches your bishop’s color.' },
      { title: 'King and pawn (Opposition)', sub: 'Get your king in front of the pawn and seize the opposition.' },
      { title: 'Rule of the square', sub: 'Step inside the passed pawn’s square (Ke3) to catch it in time.' },
      { title: 'Pawn breakthrough', sub: 'Sacrifice pawns (1.g6!) to shatter the barrier and force a queen through.' },
      { title: 'Outside passed pawn', sub: 'Push the distant a-pawn to decoy Black’s king, then sweep up the kingside.' },
      { title: 'The Lucena position', sub: 'Build a bridge with your rook to shelter the king and promote.' },
      { title: 'The Philidor defense', sub: 'Hold the draw: cut off the king on the 3rd rank, then check from behind.' },
      { title: 'The Vančura defense', sub: 'Defend the rook pawn from the side with lateral checks and pressure on a3.' },
      { title: 'The Saavedra study', sub: 'Promote under fire—and underpromote to a rook to avoid stalemate and win.' },
      { title: 'Rook vs. pawn', sub: 'Use your rook to cut off the enemy king and round up the passed pawn.' },
      { title: 'Queen vs. 7th-rank pawn', sub: 'Give checks to force the enemy king onto d1 so your own king steps closer.' },
    ],
  },
  tactics: {
    title: 'Tactics',
    sub: 'Short forcing patterns that win material or force checkmate. Learn each motif interactively, then drill real puzzles.',
    filterLabel: 'Tactic category',
    categories: { all: 'All', fundamentals: 'Fundamentals', intermediate: 'Intermediate', finishing: 'Mates & promotion' } as Record<string, string>,
    tryIt: 'Try example',
    spotTitle: 'How to spot it',
    finishIt: 'Nice! Now finish the combination.',
    practice: (name: string) => `Practice ${name} puzzles`,
  },
  /** Screen-reader labels. */
  a11y: {
    board: 'Chess board', mainNav: 'Main', menu: 'Menu', home: 'Tempo home', prevMove: 'Previous move', nextMove: 'Next move',
    opponent: 'Opponent', difficulty: 'Difficulty', time: 'Time', timeLeft: 'Time left',
    evaluation: 'Evaluation', evalGraph: 'Evaluation over the game', choosePiece: 'Choose a piece', checkmate: 'Checkmate', stalemate: 'Stalemate',
    evalText: (pct: number, score: string) => `White ${pct}% to win, ${score}`,
    pieceAlt: (color: 'w' | 'b', p: PieceSymbol) => `${SIDE[color]} ${PIECE[p]}`,
    promotionTitle: 'Promote your pawn', pieceNames: PIECE,
    promoteTo: (p: PieceSymbol) => `Promote to ${PIECE[p]}`,
    lastMove: (from: string, to: string) => `Last move ${from} to ${to}.`,
    selected: (sq: string) => `Selected ${sq}.`,
    focus: (sq: string, piece: string | null) => `Focus ${sq}${piece ? `, ${piece}` : ', empty'}.`,
    pieceLower: (color: 'w' | 'b', p: PieceSymbol) => `${color === 'w' ? 'white' : 'black'} ${PIECE[p]}`,
    keys: 'Use arrow keys to move the focus and Enter to pick up and drop a piece.',
    tico: { hi: 'Tico says hi', cheer: 'Tico cheering', think: 'Tico thinking', oops: 'Tico saying oops', time: 'Tico ticking' },
    otto: 'Otto the owl', noMoves: 'No moves yet.', keyPosition: (name: string) => `${name} key position`,
    boards: { analysis: 'Analysis board', lesson: 'Lesson board', training: 'Training board', puzzle: 'Puzzle board', daily: 'Daily puzzle', dailyPos: 'Daily puzzle position', rush: 'Rush board', preview: 'Board preview' },
  },
  language: { en: 'English', pt: 'Português' },
  /** Where each language is spoken, under its name in the picker. */
  languageRegion: { en: 'United States', pt: 'Brasil' },
  settings: {
    title: 'Settings',
    profile: 'Profile',
    chessUser: 'Chess.com username', lichessUser: 'Lichess username', chessSetup: 'Set username in Settings', chessEdit: 'Change in Settings',
    chessHint: 'Used to import public games for review. No password needed.',
    chessSave: 'Save', chessSaved: 'Username saved.', chessForget: 'Forget username',
    chessRemoved: 'Username removed. Imported games are still available.',
    chessInvalid: 'Use only letters, numbers, hyphens and underscores.', chessError: 'Could not access browser storage.',
    languageSub: 'The app reloads in the language you pick.',
    pieces: 'Pieces',
    faces: 'Faces', facesSub: 'Little faces on every piece.',
    animations: 'Animations', animationsSub: 'Pieces blink and react to moves, captures, checks and wins.',
    tryIt: 'Tap a piece to see it react.',
    reactions: { select: 'Pick up', capture: 'Capture', fright: 'Fright', check: 'Check', win: 'Win', lose: 'Loss' },
    puzzleFx: 'Puzzle reactions',
    puzzleFxSub: 'A burst on the square, a sound and a reaction from Otto: a cheer for a right move, a wince for a wrong one.',
    puzzleFxModes: { every: 'Every move', last: 'Last move only', off: 'Off' },
    puzzleFxTry: 'Tap Otto to see it: right move, solved, wrong move.',
    liveReview: 'Live game review',
    liveReviewSub: 'Real-time engine feedback while you play against characters.',
    liveBadges: 'Move badges',
    liveBadgesSub: 'Show rating icons (!!, ★, ?!, ?, ??) on the board and move list.',
    liveTips: 'Character tips',
    liveTipsSub: 'Characters explain why a move was an inaccuracy, mistake or blunder, with a better option.',
    liveEvalBar: 'Evaluation bar',
    liveEvalBarSub: 'Show the live advantage bar next to the board.',
    board: 'Board',
    boards: { wood: 'Wood', green: 'Green', ocean: 'Ocean', slate: 'Slate', lilac: 'Lilac', coral: 'Coral', comic: 'Comic' },
    theme: 'App theme',
    themes: { system: 'System', light: 'Light', dark: 'Dark', midnight: 'Midnight', comic: 'Comic' },
    systemSub: 'Follows your device',
    sound: 'Sound',
  },
  empty: { title: 'Nothing here yet', games: 'Play a game and it shows up here.' },
  loading: {
    appTitle: 'Setting up the board…',
    appSub: 'Getting your games, ratings and streak ready.',
    pageTitle: 'Opening the board…',
    pageSub: 'Hang tight — just a moment.',
    pages: {
      play: { title: 'Setting up the match…', sub: 'Polishing the pieces and calling your opponent.' },
      puzzles: { title: 'Shuffling the tactics…', sub: 'Lining up sharp positions for you.' },
      daily: { title: 'Opening today’s puzzle…', sub: 'Setting up the daily challenge.' },
      rush: { title: 'Loading Puzzle Rush…', sub: 'Stacking a fresh batch of tactics.' },
      openings: { title: 'Opening the playbook…', sub: 'Gathering your repertoires and lines.' },
      review: { title: 'Pulling up your game…', sub: 'Getting the board and moves ready.' },
      analysis: { title: 'Preparing the analysis board…', sub: 'Bringing out the board and evaluation bar.' },
      endgames: { title: 'Setting up endgames…', sub: 'Placing the kings and pawns.' },
      characters: { title: 'Calling the crew…', sub: 'Checking who’s ready for a match.' },
      progress: { title: 'Tallying your progress…', sub: 'Gathering your ratings, games and awards.' },
      settings: { title: 'Opening settings…', sub: 'Loading your preferences.' },
    },
    puzzlesTitle: 'Picking your next puzzle…',
    puzzlesSub: 'Lining up the pieces for you.',
    countingPuzzles: 'Counting matching puzzles…',
    engineTitle: 'Waking up Stockfish…',
    engineSub: 'First load takes a few seconds — after that it’s instant.',
    engineShort: 'Waking up Stockfish…',
    engineEval: 'Evaluating position…',
    engineFailed: 'Stockfish couldn’t respond right now.',
    tips: [
      'Tip: Control the center early to give your pieces room to breathe.',
      'Tip: Knights love outposts — squares no enemy pawn can chase them from.',
      'Tip: Castle early to tuck your king away and connect your rooks.',
      'Tip: Before moving, check for checks, captures and threats.',
      'Tip: Rooks belong on open files and the seventh rank.',
      'Tip: When ahead in material, trading pieces makes the win simpler.',
    ],
  },
};

export type Strings = typeof strings;
