// Interactive chess tactics motifs for the Learn > Tactics hub.
// Each motif pairs a clear explanation and a playable example with Tempo's Lichess CC0 puzzle theme.
import { lang } from '../lib/i18n';

export type TacticCategory = 'fundamentals' | 'intermediate' | 'finishing';

export interface TacticMotif {
  /** Matches Lichess puzzle theme ID (used for /puzzles/custom?theme=<id>). */
  id: string;
  category: TacticCategory;
  tint: string;
  accent: string;
  fen: string;
  /** SAN moves starting with White's move; Black replies play automatically. */
  moves: string[];
  title: string;
  tagline: string;
  explanation: string;
  spotTip: string;
  prompt: string;
  doneLine: string;
}

interface TacticRaw {
  id: string;
  category: TacticCategory;
  tint: string;
  accent: string;
  fen: string;
  moves: string[];
  en: Omit<TacticMotif, 'id' | 'category' | 'tint' | 'accent' | 'fen' | 'moves'>;
  pt: Omit<TacticMotif, 'id' | 'category' | 'tint' | 'accent' | 'fen' | 'moves'>;
}

const RAW_TACTICS: TacticRaw[] = [
  {
    id: 'fork',
    category: 'fundamentals',
    tint: 'var(--coral-tint)',
    accent: 'var(--coral)',
    fen: '4k3/ppp2ppp/q7/1N6/8/8/PPP2PPP/6K1 w - - 0 1',
    moves: ['Nc7+', 'Kd7', 'Nxa6'],
    en: {
      title: 'Fork',
      tagline: 'One piece attacks two targets at the same time.',
      explanation: 'A fork hits two (or more) valuable enemy pieces at once. Since your opponent can only rescue one piece per move, you win material on the next turn. Knights are the most dangerous forking pieces because their jump cannot be blocked.',
      spotTip: 'Look for an enemy king and queen (or rook) on the same color squares—a knight can often jump right between them.',
      prompt: 'Find the royal knight fork that attacks both Black’s king and queen.',
      doneLine: 'Boom! Nc7+ forces the king to move and wins the queen on a6.',
    },
    pt: {
      title: 'Garfo (Duplo)',
      tagline: 'Uma peça ataca dois alvos ao mesmo tempo.',
      explanation: 'No garfo, uma única peça ameaça duas (ou mais) peças adversárias simultaneamente. Como o adversário só consegue salvar uma por lance, você ganha material na jogada seguinte. Os cavalos são mestres nisso porque o salto deles não pode ser bloqueado.',
      spotTip: 'Procure o rei e a dama (ou torre) adversários em casas da mesma cor — muitas vezes um cavalo consegue dar um duplo nos dois.',
      prompt: 'Encontre o garfo real de cavalo atacando o rei e a dama pretas.',
      doneLine: 'Perfeito! Nc7+ obriga o rei a sair e captura a dama em a6.',
    },
  },
  {
    id: 'pin',
    category: 'fundamentals',
    tint: 'var(--cobalt-tint)',
    accent: 'var(--cobalt)',
    fen: '4k3/ppp2ppp/4q3/8/8/8/PPP2PPP/3R2K1 w - - 0 1',
    moves: ['Re1'],
    en: {
      title: 'Pin',
      tagline: 'Freeze a piece against a more valuable target behind it.',
      explanation: 'A pin traps an enemy piece on a file, rank, or diagonal in front of the king (an absolute pin, where moving is illegal) or a higher-value piece like the queen (a relative pin). Once pinned, the piece can be piled onto and won.',
      spotTip: 'Scan files, ranks, and diagonals whenever your opponent’s king and another piece line up.',
      prompt: 'Pin Black’s queen directly against the king on the e-file.',
      doneLine: 'Nice! With Re1, Black’s queen cannot legally step off the e-file and is lost.',
    },
    pt: {
      title: 'Cravada',
      tagline: 'Imobilize uma peça na frente de um alvo mais valioso.',
      explanation: 'A cravada prende uma peça adversária numa coluna, fileira ou diagonal na frente do rei (cravada absoluta, em que mover é ilegal) ou de uma peça mais valiosa como a dama (cravada relativa). Peça cravada é alvo fácil.',
      spotTip: 'Observe sempre que o rei adversário e outra peça ficarem alinhados na mesma coluna, fileira ou diagonal.',
      prompt: 'Crave a dama preta contra o rei na coluna e.',
      doneLine: 'Muito bem! Com Re1, a dama preta não pode sair da coluna e está perdida.',
    },
  },
  {
    id: 'skewer',
    category: 'fundamentals',
    tint: 'var(--sun-tint)',
    accent: 'var(--sun)',
    fen: '7q/6k1/8/8/8/8/3B4/6K1 w - - 0 1',
    moves: ['Bc3+', 'Kg8', 'Bxh8'],
    en: {
      title: 'Skewer',
      tagline: 'Attack the bigger piece first to win the one behind it.',
      explanation: 'A skewer is the reverse of a pin: you attack a high-value piece (usually the king or queen) standing in front of another piece on the same line. When the front piece is forced to step aside, you capture the piece hiding behind it.',
      spotTip: 'Watch for the enemy king standing in front of a queen or rook along an open diagonal, rank, or file.',
      prompt: 'Check the king along the long diagonal to skewer Black’s queen.',
      doneLine: 'Clean! Bc3+ forces the king off the diagonal and wins the queen on h8.',
    },
    pt: {
      title: 'Espeto (Raio-X)',
      tagline: 'Ataque a peça mais valiosa na frente para ganhar a de trás.',
      explanation: 'O espeto é o inverso da cravada: você ataca uma peça de maior valor (geralmente o rei ou a dama) alinhada na frente de outra. Quando a peça da frente é forçada a sair, você captura a que ficou atrás.',
      spotTip: 'Fique atento quando o rei inimigo estiver na frente de uma dama ou torre numa diagonal, fileira ou coluna aberta.',
      prompt: 'Dê xeque na grande diagonal para espetar o rei e a dama.',
      doneLine: 'Excelente! Bc3+ força o rei a sair da diagonal e captura a dama em h8.',
    },
  },
  {
    id: 'discoveredAttack',
    category: 'fundamentals',
    tint: 'var(--teal-tint)',
    accent: 'var(--teal)',
    fen: '4k3/ppp2ppp/8/q3B3/8/8/PPP2PPP/4R1K1 w - - 0 1',
    moves: ['Bc3+', 'Kd7', 'Bxa5'],
    en: {
      title: 'Discovered Attack',
      tagline: 'Move one piece away to unleash a hidden attack behind it.',
      explanation: 'When you move a piece off a line, it uncovers an attack from a rook, bishop, or queen sitting behind it. The deadliest form is a discovered check: the uncovered piece gives check while the moving piece freely attacks or captures something huge.',
      spotTip: 'Whenever your rook, bishop, or queen points toward the enemy king through one of your own pieces, look for a discovered check.',
      prompt: 'Move the bishop to attack Black’s queen while uncovering check from the rook.',
      doneLine: 'Devastating! Bc3+ uncovers check from Re1 while attacking the undefended queen on a5.',
    },
    pt: {
      title: 'Ataque Descoberto',
      tagline: 'Tire uma peça da frente para liberar o ataque escondido atrás.',
      explanation: 'Ao mover uma peça de uma linha, você revela o ataque de uma torre, bispo ou dama que estava atrás dela. A versão mais mortal é o xeque descoberto: a peça de trás dá xeque enquanto a peça que se move ataca livremente outro alvo.',
      spotTip: 'Sempre que sua torre, bispo ou dama estiver apontando para o rei adversário através de uma peça sua, procure um xeque descoberto.',
      prompt: 'Mova o bispo atacando a dama preta enquanto descobre o xeque da torre.',
      doneLine: 'Mortal! Bc3+ descobre o xeque de Re1 e ataca a dama indefesa em a5.',
    },
  },
  {
    id: 'hangingPiece',
    category: 'fundamentals',
    tint: 'var(--good-tint)',
    accent: 'var(--good)',
    fen: 'r1bqk2r/pppp1ppp/2n2n2/2b1p3/3QP3/2N2N2/PPP2PPP/R1B1KB1R w KQkq - 0 1',
    moves: ['Qxc5'],
    en: {
      title: 'Hanging Piece',
      tagline: 'Spot and win an undefended piece before it escapes.',
      explanation: 'A hanging piece is any enemy piece left completely unprotected (or attacked more times than it is defended). Before making a quiet developing move, always do a quick scan of your opponent’s loose pieces—free material is the easiest tactic in chess.',
      spotTip: 'After every opponent move, ask: “Did they leave a piece undefended, or stop guarding something?”',
      prompt: 'Black’s bishop on c5 has no defender. Capture it cleanly.',
      doneLine: 'Easy win! Qxc5 pockets a whole free bishop.',
    },
    pt: {
      title: 'Peça Pendurada',
      tagline: 'Encontre e capture uma peça indefesa antes que ela escape.',
      explanation: 'Uma peça pendurada é qualquer peça adversária sem proteção (ou atacada mais vezes do que defendida). Antes de fazer um lance tranquilo, sempre cheque as peças soltas do oponente — material grátis é a tática mais simples do xadrez.',
      spotTip: 'Depois de cada lance do adversário, pergunte: “Ele deixou alguma peça sem defesa ou parou de proteger algo?”',
      prompt: 'O bispo preto em c5 está sem proteção. Capture-o.',
      doneLine: 'Ponto fácil! Qxc5 ganha um bispo inteiro de graça.',
    },
  },
  {
    id: 'deflection',
    category: 'intermediate',
    tint: 'var(--violet-tint)',
    accent: 'var(--violet)',
    fen: '3r2k1/4qppp/8/8/5B2/8/5PPP/3R2K1 w - - 0 1',
    moves: ['Bd6', 'Qxd6', 'Rxd6'],
    en: {
      title: 'Deflection',
      tagline: 'Force an overloaded defender away from its key square.',
      explanation: 'When one enemy piece is doing critical defensive work—like guarding a rook or preventing checkmate—you can attack it or sacrifice to lure it off duty. Once the defender leaves, the target collapses.',
      spotTip: 'Look for a single enemy piece guarding two things at once, or holding the whole position together.',
      prompt: 'Attack Black’s queen on e7 to deflect it from guarding the rook on d8.',
      doneLine: 'Sharp! Bd6 attacks the queen while blocking the d-file—taking the bishop walks right into Rxd6, and retreating drops the rook on d8.',
    },
    pt: {
      title: 'Desvio',
      tagline: 'Force um defensor sobrecarregado a abandonar sua função.',
      explanation: 'Quando uma peça inimiga está segurando uma defesa vital — como proteger uma torre ou evitar um mate — você pode atacá-la ou sacrificar para tirá-la de lá. Sem o defensor, o alvo cai.',
      spotTip: 'Procure uma única peça adversária responsável por defender duas coisas ao mesmo tempo.',
      prompt: 'Ataque a dama preta em e7 para desviá-la da defesa da torre em d8.',
      doneLine: 'Afiado! Bd6 ataca a dama e corta a coluna d — se capturar o bispo cai em Rxd6; se fugir, perde a torre em d8.',
    },
  },
  {
    id: 'attraction',
    category: 'intermediate',
    tint: 'var(--berry-tint)',
    accent: 'var(--berry)',
    fen: '3q2k1/5pp1/8/6N1/8/8/5PP1/6KR w - - 0 1',
    moves: ['Rh8+', 'Kxh8', 'Nxf7+'],
    en: {
      title: 'Attraction (Decoy)',
      tagline: 'Lure the enemy king onto a fatal square.',
      explanation: 'Attraction (or decoy) uses a forcing sacrifice to pull the opponent’s king or queen onto a specific square where it walks straight into a fork, skewer, or checkmate.',
      spotTip: 'Ask yourself: “If their king were one square over, would I have a crushing fork or mate?” Then see if a sacrifice drags it there.',
      prompt: 'Sacrifice the rook to pull Black’s king onto h8, setting up a royal knight fork.',
      doneLine: 'Brilliant! Rh8+! forces Kxh8, walking straight into Nxf7+ forking king and queen.',
    },
    pt: {
      title: 'Atração (Isca)',
      tagline: 'Atraia o rei adversário para uma casa fatal.',
      explanation: 'A atração usa um sacrifício forçado para puxar o rei ou a dama do adversário até uma casa específica, onde ele cai direto num garfo, espeto ou xeque-mate.',
      spotTip: 'Pergunte-se: “Se o rei deles estivesse uma casa ao lado, eu teria um garfo ou mate?” Depois veja se um sacrifício o leva até lá.',
      prompt: 'Sacrifique a torre para atrair o rei preto para h8 e armar o garfo de cavalo.',
      doneLine: 'Brilhante! Rh8+! força Kxh8 e cai direto em Nxf7+, dando garfo no rei e na dama.',
    },
  },
  {
    id: 'clearance',
    category: 'intermediate',
    tint: 'var(--coral-tint)',
    accent: 'var(--coral)',
    fen: '5r1k/5ppN/8/8/8/7Q/2B2PPP/6K1 w - - 0 1',
    moves: ['Ng5+', 'Kg8', 'Qh7#'],
    en: {
      title: 'Clearance',
      tagline: 'Vacate a square or line with tempo so another piece breaks through.',
      explanation: 'Sometimes your own piece stands in the way of a winning square, file, or diagonal. A clearance tactic moves that piece out of the way with check or a big threat, opening the road for the decisive blow.',
      spotTip: 'If you wish one of your own pieces weren’t blocking a killer move, check whether you can move it away with check.',
      prompt: 'Clear the h-file with check so your queen can storm into h7 for mate.',
      doneLine: 'Checkmate! Ng5+ clears the h-file with tempo and Qh7# finishes the game.',
    },
    pt: {
      title: 'Liberação de Casa/Linha',
      tagline: 'Desocupe uma casa ou coluna com tempo para outra peça entrar.',
      explanation: 'Às vezes uma peça sua está no caminho de uma casa, coluna ou diagonal decisiva. A liberação tira essa peça com xeque ou grande ameaça, abrindo passagem para o golpe final.',
      spotTip: 'Se uma peça sua estiver atrapalhando um lance vencedor, veja se ela pode sair dando xeque.',
      prompt: 'Libere a coluna h com xeque para a dama entrar em h7 dando mate.',
      doneLine: 'Xeque-mate! Ng5+ libera a coluna h com tempo e Qh7# encerra a partida.',
    },
  },
  {
    id: 'intermezzo',
    category: 'intermediate',
    tint: 'var(--cobalt-tint)',
    accent: 'var(--cobalt)',
    fen: '4r1k1/5ppp/8/8/1q6/8/3Q1PPP/4R1K1 w - - 0 1',
    moves: ['Rxe8+', 'Qf8', 'Rxf8+'],
    en: {
      title: 'Intermezzo (Zwischenzug)',
      tagline: 'Slip in a forcing check before recapturing or trading.',
      explanation: 'An intermezzo (“in-between move”) breaks your opponent’s expected sequence. Instead of automatically trading queens or recapturing, you insert a surprise check or stronger threat first—changing the entire outcome.',
      spotTip: 'Never recapture on autopilot! Before trading pieces, always check if you have a forcing check first.',
      prompt: 'Black offered a queen trade on d2—ignore it and play the winning in-between check!',
      doneLine: 'Textbook intermezzo! Rxe8+! forces Qf8, winning a full rook instead of an equal queen trade.',
    },
    pt: {
      title: 'Lance Intermediário (Intermezzo)',
      tagline: 'Encaixe um xeque forçado antes de recapturar ou trocar.',
      explanation: 'O lance intermediário (ou Zwischenzug) quebra a sequência esperada pelo adversário. Em vez de trocar damas ou recapturar no automático, você encaixa primeiro um xeque ou ameaça mais forte — mudando tudo.',
      spotTip: 'Nunca recapture no piloto automático! Antes de trocar peças, sempre confira se existe um xeque primeiro.',
      prompt: 'As pretas ofereceram a troca de damas em d2 — ignore e jogue o xeque intermediário vencedor!',
      doneLine: 'Intermezzo de manual! Rxe8+! força Qf8 e ganha uma torre inteira em vez de uma troca igual.',
    },
  },
  {
    id: 'sacrifice',
    category: 'intermediate',
    tint: 'var(--sun-tint)',
    accent: 'var(--sun)',
    fen: 'r1bq1rk1/ppp2ppp/2n1p3/3pP3/3P4/2PB1N2/PP3PPP/R1BQ1RK1 w - - 0 1',
    moves: ['Bxh7+', 'Kxh7', 'Ng5+'],
    en: {
      title: 'Sacrifice (Greek Gift)',
      tagline: 'Give up material now to rip open the enemy king.',
      explanation: 'A tactical sacrifice trades material for speed, open lines, or a direct mating attack. The famous Greek Gift (Bxh7+!) tears away the h7 shelter when Black has no knight on f6, bringing White’s knight and queen crashing into the king.',
      spotTip: 'When your bishop aims at h7, your knight can jump to g5, your queen eyes h5, and Black has no f6-knight—calculate Bxh7+!',
      prompt: 'Launch the classic Greek Gift sacrifice on h7 and follow up with the knight check.',
      doneLine: 'Classic attack! Bxh7+! Kxh7 Ng5+ opens the door for Qh5 and a decisive kingside storm.',
    },
    pt: {
      title: 'Sacrifício (Presente de Grego)',
      tagline: 'Entregue material agora para escancarar o rei inimigo.',
      explanation: 'Um sacrifício tático troca material por velocidade, colunas abertas ou ataque direto de mate. O famoso Presente de Grego (Bxh7+!) destrói o escudo de h7 quando não há cavalo preto em f6, trazendo cavalo e dama para o ataque.',
      spotTip: 'Quando seu bispo mira h7, o cavalo salta para g5, a dama olha h5 e não existe cavalo preto em f6 — calcule Bxh7+!',
      prompt: 'Inicie o clássico Presente de Grego em h7 e siga com o xeque de cavalo.',
      doneLine: 'Ataque clássico! Bxh7+! Kxh7 Ng5+ abre caminho para Qh5 e uma ofensiva arrasadora.',
    },
  },
  {
    id: 'backRankMate',
    category: 'finishing',
    tint: 'var(--berry-tint)',
    accent: 'var(--berry)',
    fen: '6k1/5ppp/8/8/8/8/q4PPP/3R2K1 w - - 0 1',
    moves: ['Rd8#'],
    en: {
      title: 'Back-Rank Mate',
      tagline: 'Trap a castled king behind its own wall of pawns.',
      explanation: 'When a castled king stays boxed in by its own three pawns (f7, g7, h7) with no escape square (“luft”), a single rook or queen landing on the back rank delivers instant checkmate.',
      spotTip: 'Always check whether your opponent’s back rank is undefended—and remember to make luft (like h3/h6) to protect your own king!',
      prompt: 'Black’s queen wandered off the back rank. Deliver checkmate in one move.',
      doneLine: 'Checkmate! Rd8# traps the king behind its own f7-g7-h7 pawns.',
    },
    pt: {
      title: 'Mate do Corredor',
      tagline: 'Prenda o rei rocado atrás da própria parede de peões.',
      explanation: 'Quando o rei rocado fica trancado atrás dos três peões (f7, g7, h7) sem casa de fuga (“respiro”), uma única torre ou dama na última fileira dá xeque-mate imediato.',
      spotTip: 'Sempre verifique se a oitava fileira do adversário está indefesa — e lembre de criar um respiro (h3/h6) para proteger o seu rei!',
      prompt: 'A dama preta abandonou a oitava fileira. Dê xeque-mate em um lance.',
      doneLine: 'Xeque-mate! Rd8# prende o rei atrás dos próprios peões f7-g7-h7.',
    },
  },
  {
    id: 'promotion',
    category: 'finishing',
    tint: 'var(--good-tint)',
    accent: 'var(--good)',
    fen: '4r1k1/4Pppp/8/8/8/8/5PPP/3R2K1 w - - 0 1',
    moves: ['Rd8'],
    en: {
      title: 'Pawn Promotion',
      tagline: 'Force a passed pawn to the last rank to crown a new queen.',
      explanation: 'A passed pawn on the 7th rank is a monster: even if the enemy rook blockades it, tactical pins, deflections, or king support can clear the promotion square and win on the spot.',
      spotTip: 'When your pawn reaches the 7th rank, look for a pin or deflection against the enemy blockader.',
      prompt: 'Pin Black’s blockading rook on e8 so promotion becomes unstoppable.',
      doneLine: 'Unstoppable! Rd8 pins the rook to the back-rank mate, guaranteeing a new queen on e8.',
    },
    pt: {
      title: 'Promoção de Peão',
      tagline: 'Leve um peão passado até a última fileira para coroar uma nova dama.',
      explanation: 'Um peão passado na sétima fileira vale ouro: mesmo bloqueado por uma torre inimiga, cravadas, desvios ou apoio do rei limpam a casa de promoção e decidem o jogo na hora.',
      spotTip: 'Quando seu peão chegar à sétima fileira, procure cravadas ou desvios contra a peça que o bloqueia.',
      prompt: 'Crave a torre bloqueadora em e8 para tornar a promoção imparável.',
      doneLine: 'Imparável! Rd8 crava a torre contra o mate do corredor e garante uma nova dama em e8.',
    },
  },
];

export const TACTICS: TacticMotif[] = RAW_TACTICS.map(({ en, pt, ...rest }) => ({
  ...rest,
  ...(lang === 'pt' ? pt : en),
}));
