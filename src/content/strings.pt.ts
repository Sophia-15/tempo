// Portuguese (Brazil) UI copy. Typed against strings.en.ts, so a missing key fails the build.
// Moves stay in English SAN (N, B, R, Q, K) to match the board and the move lists.
import type { PieceSymbol } from 'chess.js';
import type { MoveRating } from '../lib/types';
import type { MoveInfo, Strings } from './strings.en';

const NAME: Record<PieceSymbol, string> = { p: 'peão', n: 'cavalo', b: 'bispo', r: 'torre', q: 'dama', k: 'rei' };
const FEM = (p: PieceSymbol) => p === 'r' || p === 'q';
/** With the article: "o cavalo", "a torre". */
const THE = (p: PieceSymbol) => `${FEM(p) ? 'a' : 'o'} ${NAME[p]}`;
/** "pelo cavalo", "pela torre". */
const BY = (p: PieceSymbol) => `${FEM(p) ? 'pela' : 'pelo'} ${NAME[p]}`;
const PLURAL: Record<PieceSymbol, string> = { p: 'os peões', n: 'os cavalos', b: 'os bispos', r: 'as torres', q: 'as damas', k: 'os reis' };
const SIDE = { w: 'Brancas', b: 'Pretas' } as const;
const WHO = { w: 'As brancas', b: 'As pretas' } as const;
const colorOf = (color: 'w' | 'b', p: PieceSymbol) => (color === 'w' ? (FEM(p) ? 'branca' : 'branco') : FEM(p) ? 'preta' : 'preto');
const n_ = (n: number, one: string, many: string) => `${n} ${n === 1 ? one : many}`;
const moves = (n: number) => n_(n, 'lance', 'lances');
const andList = (xs: string[]) => (xs.length < 2 ? xs.join('') : `${xs.slice(0, -1).join(', ')} e ${xs[xs.length - 1]}`);
const lower = (s: string) => s[0].toLowerCase() + s.slice(1);

export const strings: Strings = {
  app: { name: 'tempo' },
  nav: {
    home: 'Início', play: 'Jogar', puzzles: 'Problemas', learn: 'Aprender', progress: 'Progresso',
    playCharacter: 'Jogar com um personagem', characters: 'Personagens', review: 'Análise de partida',
    lessons: 'Lições', openings: 'Aberturas', scenarios: 'Cenários',
    overview: 'Visão geral', settings: 'Configurações',
    menu: 'Abrir menu', close: 'Fechar menu',
  },
  common: {
    you: 'Você', newGame: 'Nova partida', next: 'Próximo', back: 'Voltar', reset: 'Recomeçar', hint: 'Dica', best: 'Melhor',
    loading: 'Carregando', yourMove: 'Sua vez', continue: 'Continuar', start: 'Começar', close: 'Fechar', retry: 'Tentar de novo',
    crashed: 'Esta tela travou.', reload: 'Recarregar',
    white: 'Brancas', black: 'Pretas', friend: 'xadrezista',
    side: SIDE,
    piece: NAME,
  },
  levels: {
    'New to chess': 'Primeiros passos', Novice: 'Novato', Beginner: 'Iniciante', Intermediate: 'Intermediário', 'Intermediate II': 'Intermediário II',
    Advanced: 'Avançado', Expert: 'Especialista', Master: 'Mestre', Coach: 'Coach',
  },
  welcome: {
    hi: 'Oi! Eu sou o Tico.',
    ask: 'Eu marco o tempo por aqui. Como posso te chamar?',
    placeholder: 'Seu nome',
    go: 'Vamos lá',
  },
  home: {
    greeting: (part, name) => `${{ morning: 'Bom dia', afternoon: 'Boa tarde', evening: 'Boa noite' }[part]}, ${name}`,
    streak: (n) => (n > 0 ? `Dia ${n} seguido. Uma partida, um problema ou um treino?` : 'Uma partida, um problema ou um treino?'),
    reminder: 'Tique-taque! Uma partida ou três problemas mantêm sua sequência hoje.',
    playLabel: 'Jogar',
    playWhy: (c, you) =>
      c.rating > you ? `Um bom próximo passo: ${c.rating - you} pontos acima de você.` : `O mais forte da turma. Consegue tirar uma partida de ${c.first}?`,
    play: 'Jogar',
    dailyLabel: 'Problema do dia',
    solve: 'Resolver',
    solvedToday: 'Resolvido hoje',
    learnLabel: 'Continue aprendendo',
    lesson: (n, title) => `Lição ${n}: ${title}`,
    allLessonsDone: 'Todas as lições concluídas!',
    lastGame: (verb, opp) => `Sua última partida: você ${verb} ${opp}`,
    lastNone: 'Nenhuma partida ainda. O Pip está esperando por você!',
    reviewIt: 'Analisar',
    reviewLine: (acc, extra) => `${acc} de precisão${extra ? ` · ${extra}` : ''}`,
    reviewExtra: (br, gr, bl) =>
      br ? (br === 1 ? 'um lance brilhante' : `${br} lances brilhantes`)
        : gr ? (gr === 1 ? 'um lance ótimo' : `${gr} lances ótimos`)
        : bl === 0 ? 'nenhuma capivarada' : '',
    notReviewed: 'Ainda não analisada',
  },
  play: {
    who: 'Contra quem você quer jogar?',
    time: 'Tempo', playAs: 'Jogar com', white: 'Brancas', random: 'Sorteio', black: 'Pretas',
    casual: 'Sem relógio', min: (n) => `${n} min`,
    go: (name) => `Jogar com ${name}`,
    vs: (name) => `contra ${name}`,
    ready: 'Quando você quiser',
    resign: 'Abandonar', hint: 'Dica', undo: 'Desfazer',
    hintLine: (san) => `Tente ${san}. Percebe por que funciona?`,
    thinking: 'Pensando…',
    reviewGame: 'Analisar partida', again: 'Jogar de novo',
    youWon: 'Você venceu!', youLost: 'Você perdeu', draw: 'Empate',
    reason: { mate: 'por xeque-mate', resign: 'por abandono', time: 'no tempo', stalemate: 'por afogamento', draw: 'por acordo', unfinished: 'não terminada' },
    ratingChange: (d) => `${d >= 0 ? '+' : ''}${d} de rating`,
    confirmResign: 'Abandonar esta partida?',
    practice: 'Posição de treino, sem rating',
  },
  review: {
    startReview: 'Começar análise', analysing: (p) => `O Otto está estudando a partida… ${p}%`,
    accuracy: 'precisão', showBest: 'Mostrar melhor', hideBest: 'Esconder melhor', next: 'Próximo', finish: 'Concluir',
    summary: 'Resumo', prev: 'Momento anterior', nextM: 'Próximo momento', last: 'Último momento',
    counts: ['Brilhante', 'Ótimo', 'Melhor', 'Teórico', 'Erro', 'Capivarada'],
    notFound: 'Não foi possível encontrar essa partida.',
    pick: 'Escolha uma partida para analisar',
    noGames: 'Nenhuma partida para analisar ainda. Jogue com um personagem primeiro!',
    moment: (i, n) => `Momento ${i} de ${n}`,
    import: 'Importar PGN',
    importTitle: 'Importar uma partida',
    importSub: 'Cole um PGN do chess.com, do Lichess ou de qualquer lugar, ou envie um arquivo .pgn.',
    upload: 'Enviar .pgn',
    paste: 'PGN',
    whichSide: 'Com que cor você jogou?',
    yourName: 'Seu nome de usuário lá',
    found: (n) => (n === 1 ? '1 partida encontrada' : `${n} partidas encontradas`),
    importGo: (n) => (n > 1 ? `Importar ${n} partidas` : 'Importar e analisar'),
    importBad: 'Isso não parece um PGN com lances.',
    importSkipped: (n) => (n === 1 ? '1 partida foi ignorada porque não pôde ser lida.' : `${n} partidas foram ignoradas porque não puderam ser lidas.`),
    imported: 'Importada',
    unrated: 'Partidas importadas nunca mudam o seu rating no Tempo.',
    verb: { played: 'jogou com', drew: 'empatou com', beat: 'venceu', lost: 'perdeu para' },
    resultShort: { won: 'Vitória', draw: 'Empate', lost: 'Derrota' },
    story: (o) => {
      let s = o.open ? `Uma partida não terminada contra ${o.opp}, com ${moves(o.n)}.`
        : o.draw ? `Um empate com ${o.opp} depois de ${moves(o.n)}.`
        : o.won ? `Huu! Você venceu ${o.opp} ${o.how} em ${moves(o.n)}.`
        : `${o.opp} venceu ${o.how} depois de ${moves(o.n)}.`;
      if (o.brilliant) s += ` O seu ${o.brilliant} foi brilhante.`;
      else if (o.blunders === 0 && o.won) s += ' Nenhuma capivarada.';
      else if (o.blunders > 0) s += o.blunders === 1 ? ' Uma capivarada para olhar.' : ` ${o.blunders} capivaradas para olhar.`;
      return `${s} Vamos ver como aconteceu.`;
    },
  },
  ratings: {
    book: 'Teórico', forced: 'Forçado', brilliant: 'Brilhante', great: 'Ótimo', best: 'Melhor', excellent: 'Excelente', good: 'Bom',
    inaccuracy: 'Imprecisão', mistake: 'Erro', miss: 'Chance perdida', blunder: 'Capivarada',
  } as Record<MoveRating, string>,
  coach: (m) => {
    if (m.san.includes('#')) return { title: `${m.san} é xeque-mate`, text: m.isPlayer ? 'Fim de jogo, e bem jogado. O rei não tem para onde ir.' : 'Fim de jogo. Volte aos lances anteriores para ver onde a rede se fechou.' };
    switch (m.rating) {
      case 'book': return { title: `${m.san} é teoria`, text: `${m.mv} é teoria de abertura conhecida. Bom saber!` };
      case 'forced': return { title: `${m.san} era forçado`, text: 'Era o único lance legal.' };
      case 'brilliant': return { title: `${m.san} é brilhante`, text: `${m.isPlayer ? 'Você entregou' : 'O adversário entregou'} material, e funciona: a posição depois de ${m.san} é ainda melhor. Huu!` };
      case 'great': return { title: `${m.san} é ótimo`, text: 'O único lance bom aqui. Qualquer outro deixava a vantagem escapar.' };
      case 'best': return { title: `${m.san} é o melhor`, text: m.mateIn ? `Exatamente a escolha do motor, e leva a mate em ${m.mateIn}.` : 'Exatamente a escolha do motor. Não havia nada melhor.' };
      case 'excellent': return { title: `${m.san} é excelente`, text: `Quase tão bom quanto ${m.bestSan}, o melhor lance.` };
      case 'good': return { title: `${m.san} é bom`, text: `Um lance sólido. ${m.bestSan} era um pouco mais preciso.` };
      case 'inaccuracy': return { title: `${m.san} é uma imprecisão`, text: `${m.mv} cede um pouco. ${m.bestSan} era mais forte.` };
      case 'mistake': return { title: `${m.san} é um erro`, text: `${m.mv} deixa a partida virar. ${m.bestSan} era melhor.` };
      case 'miss': return { title: `${m.san} é uma chance perdida`, text: `O lance anterior foi um erro, e ${m.bestSan} teria punido. ${m.san} deixa passar.` };
      case 'blunder': return { title: `${m.san} é uma capivarada`, text: `${m.mv} é uma capivarada. ${m.bestSan} era o caminho para manter a partida.` };
    }
  },
  moves: {
    order: (m: MoveInfo) => {
      const check = m.san.includes('#') ? ', com mate' : m.san.includes('+') ? ', com xeque' : '';
      if (m.san.startsWith('O-O-O')) return `Faça o roque grande${check}.`;
      if (m.san.startsWith('O-O')) return `Faça o roque pequeno${check}.`;
      if (m.promotion) return `Promova o peão em ${m.to} a ${NAME[m.promotion]}${check}.`;
      if (m.captured) return `Capture em ${m.to} com ${THE(m.piece)}${check}.`;
      if (m.piece === 'p') return `Avance o peão para ${m.to}${check}.`;
      return `Leve ${THE(m.piece)} para ${m.to}${check}.`;
    },
    story: (m: MoveInfo) => {
      const who = WHO[m.color];
      const check = m.san.includes('+') ? ', com xeque' : '';
      if (m.san.startsWith('O-O-O')) return `${who} fizeram o roque grande.`;
      if (m.san.startsWith('O-O')) return `${who} fizeram o roque pequeno.`;
      if (m.captured) return `${who} capturaram em ${m.to} com ${THE(m.piece)}${check}.`;
      if (m.piece === 'p') return `${who} avançaram o peão para ${m.to}${check}.`;
      return `${who} levaram ${THE(m.piece)} para ${m.to}${check}.`;
    },
  },
  puzzles: {
    title: 'Problemas',
    ratingLine: (pct) => `rating de problemas${pct === null ? '' : ` · ${pct}% resolvidos`}`,
    diff: { standard: 'Normal', hard: 'Difícil', extra: 'Muito difícil', random: 'Aleatório' },
    daily: 'Diário', dailySub: 'Um problema por dia',
    rush: 'Corrida', rushSub: 'O máximo que conseguir, 3 vidas',
    custom: 'Personalizado', customSub: 'Escolha os temas, sem rating',
    trail: (tier, n) => `${tier} · nível ${n}`,
    points: (n) => `${n.toLocaleString('pt-BR')} pontos`,
    tiers: ['Relógio de sol', 'Ampulheta', 'Pêndulo', 'Cuco', 'Cronômetro', 'Cronógrafo', 'Carrilhão', 'Atômico'],
    pointParts: {
      withHelp: 'Resolvido com ajuda', solved: 'Resolvido', inARow: (n) => `${n} seguidos`, hardest: 'Novo problema mais difícil',
      fast: 'Menos de 10 segundos', third: 'Terceiro problema de hoje', total: (n) => `${n} resolvidos`,
    },
    heading: (side, mate, theme) =>
      mate ? `${side} dão mate em ${mate}` : theme ? `${side} jogam: ${theme.toLowerCase()}` : `${side} jogam`,
    themes: {
      fork: 'Garfos', pin: 'Cravadas', skewer: 'Espetos', discoveredAttack: 'Ataques descobertos', doubleCheck: 'Xeque duplo',
      hangingPiece: 'Peças soltas', trappedPiece: 'Peças presas', sacrifice: 'Sacrifícios', deflection: 'Desvio',
      attraction: 'Atração', clearance: 'Liberação', interference: 'Interferência', intermezzo: 'Lances intermediários',
      quietMove: 'Lances silenciosos', xRayAttack: 'Ataques em raio X', zugzwang: 'Zugzwang', capturingDefender: 'Eliminação do defensor',
      backRankMate: 'Mates do corredor', smotheredMate: 'Mates sufocados', mateIn1: 'Mate em 1', mateIn2: 'Mate em 2', mateIn3: 'Mate em 3',
      kingsideAttack: 'Ataque na ala do rei', queensideAttack: 'Ataque na ala da dama', defensiveMove: 'Lances defensivos',
      advancedPawn: 'Peões avançados', promotion: 'Promoção', exposedKing: 'Rei exposto',
      endgame: 'Finais', middlegame: 'Meio-jogo', opening: 'Abertura', rookEndgame: 'Finais de torre', pawnEndgame: 'Finais de peões',
    },
    focus: 'Foco agora',
    focusLine: (theme, pct) => `${theme}: ${pct}% resolvidos`,
    focusSub: (best, pct) => `Seu tema mais fraco. O seu melhor é ${best.toLowerCase()} (${pct}%).`,
    focusEmpty: 'Resolva mais alguns problemas e o Tico vai descobrir o seu tema mais fraco.',
    practise: (th) => `Treinar ${th.toLowerCase()}`,
    season: (n) => `Temporada ${n + 1}`,
    goal: (side, mate) => (mate ? `${side} jogam: encontre o mate em ${mate}` : `${side} jogam: encontre o melhor lance`),
    correct: 'Isso! Continue.',
    tryAgain: 'Esse não. Olhe de novo.',
    solvedMissed: 'Resolvido, depois de um deslize', noPoints: 'Sem pontos desta vez',
    wrong: 'Quase. Esse lance deixa escapar.',
    solved: 'Resolvido!', failed: 'Não foi desta vez', withHelp: 'Resolvido com ajuda',
    speed: { fast: 'Rápido como um raio', ok: 'Em bom tempo', slow: 'Certo, mas devagar' },
    target: (s) => `meta ${s}`,
    nextPuzzle: 'Próximo problema', showSolution: 'Mostrar solução',
    pointsEarned: (n) => `+${n} pontos`,
    hintPiece: 'Olhe a peça destacada.',
    hintArrow: 'Aqui está o lance. Consegue ver por quê?',
    rushTime: { '3': '3 min', '5': '5 min', survival: 'Sobrevivência' },
    rushStart: 'Começar corrida', rushOver: 'Fim da corrida!', rushScore: (n) => `${n} resolvidos`,
    rushBest: (n) => `Recorde: ${n}`,
    customThemes: 'Temas', customRange: 'Faixa de rating', onlyWrong: 'Só problemas que errei',
    customStart: 'Começar', noneFound: 'Nenhum problema encontrado. Tente mais temas ou uma faixa maior.',
    dailyDone: 'Você resolveu o problema de hoje. Volte amanhã!',
    loading: 'Buscando problemas…',
    credit: 'Problemas do banco de problemas do Lichess (CC0).',
  },
  learn: {
    title: 'Aprender',
    path: 'Sua trilha com o Otto',
    pathSub: 'Lições curtas, em ordem. Cada uma termina com um teste rápido.',
    step: (n) => `Etapa ${n}`,
    locked: 'Bloqueada', done: 'Concluída',
    lessonOf: (i, n) => `Lição ${i} de ${n}`,
    courses: 'Cursos', train: 'Treinar',
    filters: { All: 'Todos', Openings: 'Aberturas', Strategy: 'Estratégia', Tactics: 'Tática', Endgames: 'Finais' },
    topics: { Openings: 'Aberturas', Strategy: 'Estratégia', Tactics: 'Tática', Endgames: 'Finais', Basics: 'Básico' },
    min: (n) => `${n} min`,
    withTeacher: (name, level) => `com ${name} · ${level}`,
    tools: {
      scenarios: ['Cenários', 'Posições reais com uma ideia para encontrar.'],
      endgames: ['Finais', 'Jogue finais importantes contra o motor.'],
      analysis: ['Tabuleiro de análise', 'Cole um PGN ou FEN, monte qualquer posição.'],
      openings: ['Aberturas', 'Seu repertório, treinado com repetição espaçada.'],
    },
    check: 'Teste', pageOf: (i, n) => `${i} / ${n}`,
    yourTurn: 'Sua vez. Faça o lance no tabuleiro.',
    wellDone: 'Muito bem!', tryAgain: 'Não é esse. Tente de novo.',
    courseDone: 'Curso concluído!', backToLearn: 'Voltar para Aprender', nextCourse: 'Próximo curso',
  },
  openings: {
    title: 'Suas aberturas',
    sub: (n) => `${n} repertórios, cada linha ordenada pela frequência com que jogadores reais a seguem.`,
    filters: { all: 'Todas', w: 'Brancas', b: 'Pretas' },
    search: 'Buscar aberturas',
    pages: 'Páginas', prevPage: 'Página anterior', nextPage: 'Próxima página', pageN: (n: number) => `Página ${n}`,
    loading: 'Carregando os repertórios…',
    add: 'Adicionar abertura', addTitle: 'Adicionar uma abertura', addName: 'Nome', addSide: 'Você joga com', addMoves: 'Lances (SAN, desde o lance 1)', addSave: 'Salvar abertura', addError: 'Esses lances não são legais a partir da posição inicial.',
    all: '← Todas as aberturas', back: (name) => `← ${name}`, tier: 'Nível',
    customLine: (i) => `Linha ${i}`, mainLine: 'Linha principal',
    playAs: (side) => `Jogue com as ${side.toLowerCase()}`,
    tiers: { essentials: 'Essencial', full: 'Completo' },
    tierHint: { essentials: 'As linhas mais prováveis: comece por aqui.', full: 'Todas as linhas do repertório.' },
    learned: (a, b) => `${a} / ${b} linhas aprendidas`,
    known: (n) => `${n} sabidas`,
    modes: {
      learn: 'Aprender', learnSub: (n) => (n ? (n === 1 ? '1 linha nova' : `${n} linhas novas`) : 'Todas as linhas aprendidas'),
      puzzles: 'Problemas', puzzlesSub: 'Táticas de partidas nesta abertura',
    },
    lines: 'Linhas', freq: (pct) => `${pct} das partidas`,
    learnThis: 'Aprender esta linha',
    status: { new: 'Nova', learning: 'Aprendendo', known: 'Sabida' },
    lineOf: (a, b) => `Linha ${a} de ${b}`,
    checking: 'Conferindo esse lance com o motor…',
    alsoGood: (san) => `Bom lance, mas este repertório joga ${san}. Tente de novo.`,
    loses: (pawns, san) => `Esse lance cede cerca de ${pawns} peões. O repertório joga ${san}. Tente de novo.`,
    notThis: (san) => `Não é esse. O repertório joga ${san}. Tente de novo.`,
    endWhite: 'O motor prefere as brancas aqui.', endBlack: 'O motor prefere as pretas aqui.', endEqual: 'A posição está mais ou menos igual.',
    linePass: 'Linha concluída! Sem erros.',
    lineSoon: 'Linha concluída. Quase sem erros.',
    lineFail: 'Linha concluída. Repita para fixar.',
    nextLine: 'Próxima linha', stop: 'Parar', finish: 'Concluir',
    whyTitle: (move) => `Por que ${move}`,
    why: {
      mate: 'Xeque-mate.',
      castleShort: 'Coloca o rei em segurança e traz a torre para o centro',
      castleLong: 'Abriga o rei na ala da dama e já coloca a torre na coluna d',
      recapture: (sq) => `Recaptura em ${sq}, e o material fica igual`,
      wins: (piece, sq) => `Ganha ${THE(piece)} em ${sq}`,
      wingForCenter: 'Troca um peão da ala por um peão central, o que dá mais controle do centro',
      trade: (mine, theirs) => (mine === theirs ? `Troca ${PLURAL[mine]}` : `Entrega ${THE(mine)} ${BY(theirs)}`),
      sac: 'Entrega material de propósito: os próximos lances mostram o que vem em troca',
      gambit: 'Oferece um peão: pegá-lo custa tempo e o centro',
      check: 'Dá xeque, e o adversário precisa responder primeiro',
      attacks: (piece, sq) => `Ataca ${THE(piece)} em ${sq}`,
      kicks: (piece, sq) => `Ameaça ${THE(piece)} em ${sq}, que precisa sair`,
      strikes: (sq) => `Ataca o peão em ${sq} e disputa o centro`,
      pins: (piece, sq, behind) => `Crava ${THE(piece)} em ${sq} contra ${THE(behind)}`,
      pressure: (piece, sq, guarded, guardedSq) => `Pressiona ${THE(piece)} em ${sq}, que protege ${THE(guarded)} em ${guardedSq}`,
      escapes: (piece) => `Tira ${THE(piece)} do ataque`,
      protects: (piece, sq) => `Protege ${THE(piece)} em ${sq}`,
      develops: (piece) => `Desenvolve ${THE(piece)}`,
      controls: (sqs) => ` e controla ${andList(sqs)}`,
      aimsAt: (sq, side) => `Mira em ${sq}, o ponto fraco ao lado do rei ${side === 'w' ? 'branco' : 'preto'}`,
      fianchetto: 'Coloca o bispo na diagonal longa, de onde ele vigia o centro',
      prepFianchetto: 'Abre espaço para colocar o bispo na diagonal longa',
      castleReady: 'Libera o caminho para o roque',
      centerPawn: 'Ganha espaço no centro',
      supportCenter: 'Apoia o centro',
      opensFor: (pieces) => `Abre uma linha para ${andList(pieces.map(THE))}`,
      flank: (sqs) => `Disputa ${andList(sqs)} pelo lado`,
      prepPush: (sq) => `Prepara o avanço do peão para ${sq}`,
      keepsOff: (sq) => `Impede que peças inimigas venham para ${sq}`,
      stopsPush: (sq) => `Impede o peão adversário de chegar a ${sq}`,
      space: 'Ganha espaço',
      openFile: (file) => `Coloca a torre na coluna ${file}, que está aberta`,
      halfOpen: (file) => `Coloca a torre na coluna ${file}, que está semiaberta`,
      connects: 'Conecta as torres',
      queenOut: 'Coloca a dama em jogo',
      kingSafe: 'Leva o rei para uma casa mais segura',
      outpost: (piece) => `Coloca ${THE(piece)} numa casa central forte`,
      improves: (piece) => `Leva ${THE(piece)} para uma casa melhor`,
      named: (name) => `Abertura: ${name}.`,
      also: (text) => `Também ${lower(text)}`,
      it: (text) => text,
    },
  },
  scenarios: {
    title: 'Cenários',
    solved: (a, b) => `${a} / ${b} resolvidos`,
    youPlay: (side) => `Você joga com as ${side.toLowerCase()}`,
    start: 'Sua vez! Procure um lance forçante.',
    good: 'Boa. Continue.',
    wrong: 'Quase. Recomece e olhe de novo.',
    done: 'Xeque-mate!', solvedIt: 'Resolvido!',
    next: 'Próximo cenário',
    sets: { traps: 'Armadilhas de abertura', tactics: 'Tática', mates: 'Xeque-mates', endgames: 'Finais', defence: 'Defesa' },
  },
  characters: {
    title: 'Conheça seus adversários',
    sub: 'Oito personagens, oito níveis. Cada um joga, e fala, do seu jeito.',
    host: 'Seu anfitrião', hostName: 'Tico, o Relógio de Xadrez',
    hostLine: 'O rosto do Tempo. Cuida da sua sequência, comemora suas vitórias e deixa a bandeirinha cair quando o tempo acaba.',
    coach: 'Seu coach', reviewGame: 'Analisar uma partida',
  },
  progress: {
    title: 'Seu progresso',
    rapid: 'Rápida', puzzles: 'Problemas', streak: 'Sequência',
    month: (d) => `${d >= 0 ? '+' : ''}${d} este mês`,
    bestEver: (n) => `recorde ${n}`,
    days: (n) => n_(n, 'dia', 'dias'),
    games: (n) => n_(n, 'partida jogada', 'partidas jogadas'),
    chart: 'Rating de rápidas, últimos 3 meses',
    wdl: (w, d, l) => `${n_(w, 'vitória', 'vitórias')} · ${n_(d, 'empate', 'empates')} · ${n_(l, 'derrota', 'derrotas')}`,
    chartEmpty: 'Jogue algumas partidas e a linha do seu rating aparece aqui.',
    awards: 'Conquistas', achievements: 'Medalhas', openingsPlayed: 'Aberturas jogadas',
    noOpenings: 'Jogue uma abertura três vezes para ganhar o selo dela.',
    settings: 'Configurações', name: 'Nome', sound: 'Sons de madeira', on: 'Ligado', off: 'Desligado', language: 'Idioma',
    earned: ', conquistada', notEarned: ', ainda não conquistada',
    newAward: 'Nova conquista!',
  },
  awards: {
    names: {
      'first-win': 'Primeira vitória', 'first-mate': 'Primeiro xeque-mate', 'first-brilliant': 'Lance brilhante',
      'wins-10': 'Dez vitórias', 'wins-50': 'Cinquenta vitórias', 'wins-100': 'Cem vitórias',
      'puz-1000': 'Problemas 1000', 'puz-1300': 'Problemas 1300', 'puz-1600': 'Problemas 1600',
      'streak-7': 'Uma semana', 'streak-17': 'Dedicação', 'streak-30': 'Um mês', 'streak-100': 'Cem dias',
    } as Record<string, string>,
    beat: (name: string) => `Venceu ${name}`,
  },
  analysis: {
    title: 'Tabuleiro de análise', paste: 'Cole um PGN ou FEN', load: 'Carregar', start: 'Posição inicial', flip: 'Girar tabuleiro',
    invalid: 'Isso não parece um PGN nem um FEN.', engine: 'Motor', best: 'Melhor linha',
  },
  endgames: {
    title: 'Finais', sub: 'Finais importantes para jogar contra o motor.', play: 'Jogar',
    list: [
      { title: 'Dama e rei', sub: 'Empurre o rei para a borda, depois dê mate.' },
      { title: 'Torre e rei', sub: 'Use a torre para cortar o rei, uma fileira de cada vez.' },
      { title: 'Dois bispos', sub: 'Os bispos trabalham juntos em diagonais vizinhas.' },
      { title: 'Rei e peão', sub: 'Coloque o rei na frente do peão e tome a oposição.' },
      { title: 'A posição de Lucena', sub: 'Construa uma ponte com a torre para abrigar o rei.' },
    ],
  },
  a11y: {
    board: 'Tabuleiro de xadrez', mainNav: 'Principal', menu: 'Menu', home: 'Início do Tempo', prevMove: 'Lance anterior', nextMove: 'Próximo lance',
    opponent: 'Adversário', difficulty: 'Dificuldade', time: 'Tempo', timeLeft: 'Tempo restante', scenarioSets: 'Grupos de cenários',
    evaluation: 'Avaliação', evalGraph: 'Avaliação ao longo da partida', choosePiece: 'Escolha uma peça', checkmate: 'Xeque-mate',
    evalText: (pct, score) => `Brancas com ${pct}% de chance de vencer, ${score}`,
    pieceAlt: (color, p) => { const s = `${NAME[p]} ${colorOf(color, p)}`; return s[0].toUpperCase() + s.slice(1); },
    promoteTo: (p) => `Promover a ${NAME[p]}`,
    lastMove: (from, to) => `Último lance de ${from} para ${to}.`,
    selected: (sq) => `Casa ${sq} selecionada.`,
    focus: (sq, piece) => `Foco em ${sq}${piece ? `, ${piece}` : ', vazia'}.`,
    pieceLower: (color, p) => `${NAME[p]} ${colorOf(color, p)}`,
    keys: 'Use as setas para mover o foco e Enter para pegar e soltar uma peça.',
    tico: { hi: 'Tico dando oi', cheer: 'Tico comemorando', think: 'Tico pensando', oops: 'Tico dizendo opa', time: 'Tico fazendo tique-taque' },
    otto: 'Otto, a coruja', noMoves: 'Nenhum lance ainda.', keyPosition: (name) => `${name}: posição-chave`,
    boards: { analysis: 'Tabuleiro de análise', lesson: 'Tabuleiro da lição', training: 'Tabuleiro de treino', puzzle: 'Tabuleiro do problema', daily: 'Problema do dia', dailyPos: 'Posição do problema do dia', rush: 'Tabuleiro da corrida', scenario: 'Tabuleiro do cenário', preview: 'Prévia do tabuleiro' },
  },
  language: { en: 'English', pt: 'Português' },
  languageRegion: { en: 'United States', pt: 'Brasil' },
  settings: {
    title: 'Configurações',
    profile: 'Perfil',
    languageSub: 'O app recarrega no idioma escolhido.',
    pieces: 'Peças',
    faces: 'Carinhas', facesSub: 'Uma carinha em cada peça.',
    animations: 'Animações', animationsSub: 'As peças piscam e reagem a lances, capturas, xeques e vitórias.',
    tryIt: 'Toque numa peça para ver a reação.',
    reactions: { select: 'Selecionar', capture: 'Capturar', fright: 'Susto', check: 'Xeque', win: 'Vitória', lose: 'Derrota' },
    puzzleFx: 'Reações nos problemas',
    puzzleFxSub: 'Um brilho na casa, um som e uma reação do Otto: festa no lance certo, careta no errado.',
    puzzleFxModes: { every: 'Todo lance', last: 'Só o último lance', off: 'Desligado' },
    puzzleFxTry: 'Toque no Otto para ver: lance certo, resolvido, lance errado.',
    board: 'Tabuleiro',
    boards: { wood: 'Madeira', green: 'Verde', ocean: 'Oceano', slate: 'Ardósia', lilac: 'Lilás', coral: 'Coral' },
    theme: 'Tema do app',
    themes: { system: 'Sistema', light: 'Claro', dark: 'Escuro', midnight: 'Meia-noite' },
    systemSub: 'Segue o seu aparelho',
    sound: 'Som',
  },
  empty: { title: 'Nada aqui ainda', games: 'Jogue uma partida e ela aparece aqui.' },
};
