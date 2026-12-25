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
/** "seu cavalo" / "sua dama" (player's) or "meu cavalo" / "minha dama" (bot's). */
const OWN = (p: PieceSymbol, isPlayer: boolean) => `${isPlayer ? (FEM(p) ? 'sua' : 'seu') : (FEM(p) ? 'minha' : 'meu')} ${NAME[p]}`;
const IN_OWN = (p: PieceSymbol, isPlayer: boolean) => `${FEM(p) ? 'na' : 'no'} ${OWN(p, isPlayer)}`;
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
    lessons: 'Lições', openings: 'Aberturas', tactics: 'Táticas', endgames: 'Finais', analysis: 'Tabuleiro de análise',
    players: 'Jogadores', overview: 'Visão geral', settings: 'Configurações',
    menu: 'Abrir menu', close: 'Fechar menu',
  },
  common: {
    pages: 'Páginas', prevPage: 'Página anterior', nextPage: 'Próxima página', pageOf: (i, n) => `Página ${i} de ${n}`,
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
    material: 'Material', pointUnit: (n) => n === 1 ? 'ponto' : 'pontos',
    thinking: 'Pensando…',
    reviewGame: 'Analisar partida', again: 'Jogar de novo',
    youWon: 'Você venceu!', youLost: 'Você perdeu', draw: 'Empate',
    stalemate: 'Afogamento!', stalemateLabel: 'Afogamento',
    stalemateExplain: (opp) =>
      opp
        ? `${opp} não tem nenhum lance legal e o rei não está em xeque, por isso a partida termina empatada.`
        : 'Você não tem nenhum lance legal e seu rei não está em xeque, por isso a partida termina empatada.',
    stalemateCoach: (opp) =>
      opp
        ? `Afogamento! ${opp} não está em xeque, mas não tem nenhum lance legal. Isso é empate automático.`
        : 'Afogamento! Você não está em xeque, mas não tem nenhum lance legal. Isso é empate automático.',
    viewBoard: 'Ver o tabuleiro',
    reason: { mate: 'por xeque-mate', resign: 'por abandono', time: 'no tempo', stalemate: 'por afogamento', draw: 'por acordo', unfinished: 'não terminada' },
    ratingChange: (d) => `${d >= 0 ? '+' : ''}${d} de rating`,
    confirmResign: 'Abandonar esta partida?',
    practice: 'Posição de treino, sem rating',
    liveReview: 'Análise ao vivo', liveBadges: 'Ícones', liveTips: 'Dicas', liveEvalBar: 'Barra',
    tapMoveHint: 'Toque em um lance para saber o porquê.',
    bestWas: (san) => `Melhor: ${san}`,
    whyBad: {
      stalemate: 'Isso afoga a posição, transformando uma vitória em empate.',
      mateIn1: (ref) => `Isso leva direto a xeque-mate com ${ref}.`,
      mateIn: (n, ref) => `Isso permite mate forçado em ${n}, começando com ${ref}.`,
      missedMate1: (best, isPlayer) => `${isPlayer ? 'Você deixou' : 'Deixei'} passar xeque-mate em um com ${best}!`,
      missedMate: (n, best, isPlayer) => `${isPlayer ? 'Você deixou' : 'Deixei'} passar um mate forçado em ${n}, começando com ${best}.`,
      badCapture: (piece, sq, ref, isPlayer) =>
        `Capturar em ${sq} perde ${OWN(piece, isPlayer)} para ${ref}.`,
      hangingMoved: (piece, sq, ref, isPlayer) =>
        `Isso deixa ${OWN(piece, isPlayer)} em ${sq} solt${FEM(piece) ? 'a' : 'o'}, e ${ref} pode capturar.`,
      badTrade: (piece, sq, ref, isPlayer) =>
        `Isso coloca ${OWN(piece, isPlayer)} em ${sq} numa troca ruim. ${ref} ganha material.`,
      droppedDefender: (from, piece, sq, ref, isPlayer) =>
        `Sair de ${from} deixa ${OWN(piece, isPlayer)} em ${sq} sem defesa, e ${ref} captura.`,
      leftHanging: (piece, sq, ref, isPlayer) =>
        `Isso deixa ${OWN(piece, isPlayer)} em ${sq} sem defesa, e ${ref} ganha.`,
      underAttack: (piece, sq, ref, isPlayer) =>
        `${OWN(piece, isPlayer)[0].toUpperCase()}${OWN(piece, isPlayer).slice(1)} em ${sq} estava atacad${FEM(piece) ? 'a' : 'o'}, e ${ref} ganha.`,
      allowsFork: (ref, t1, t2, isPlayer) =>
        `Isso permite um garfo com ${ref}, atacando ${OWN(t1, isPlayer)} e ${OWN(t2, isPlayer)} ao mesmo tempo.`,
      allowsPin: (ref, a, sq, b, isPlayer) =>
        `Isso permite ${ref}, cravando ${OWN(a, isPlayer)} em ${sq} ${IN_OWN(b, isPlayer)}.`,
      allowsSkewer: (ref, a, b, isPlayer) =>
        `Isso permite ${ref}, dando um espeto ${IN_OWN(a, isPlayer)} e ${IN_OWN(b, isPlayer)}.`,
      checkWins: (ref) => `Isso leva o xeque ${ref} e acaba perdendo material.`,
      kingExposed: (ref) => `Isso deixa o rei exposto a ${ref}.`,
      attackWins: (ref, target, sq, isPlayer) =>
        `Isso deixa ${ref} atacar ${OWN(target, isPlayer)} em ${sq} e ganhar material.`,
      losesMaterial: (ref) => `Depois de ${ref}, acaba perdendo material.`,
      missedCapture: (best, captured, sq, isPlayer) =>
        `${isPlayer ? 'Você deixou' : 'Deixei'} passar ${best}, que ganhava ${THE(captured)} em ${sq}.`,
      missedFork: (best, t1, t2, isPlayer) =>
        `${isPlayer ? 'Você deixou' : 'Deixei'} passar um garfo com ${best}, atacando ${THE(t1)} e ${THE(t2)}.`,
      missedPin: (best, a, b, isPlayer) =>
        `${isPlayer ? 'Você deixou' : 'Deixei'} passar ${best}, cravando ${THE(a)} contra ${THE(b)}.`,
      dropsPawn: (sq, ref) => `Isso entrega o peão em ${sq} para ${ref}.`,
      strongerBecause: (best, reason) => `${best} era mais forte: ${lower(reason)}.`,
      letsReply: (ref) => `Isso deixa ${ref} tomar a vantagem.`,
      betterWas: (best) => `${best} era melhor.`,
      solidMove: (san, why) => (why ? `${san}: ${why}` : `${san} foi uma boa escolha aqui.`),
    },
  },
  review: {
    analysing: 'O Otto está estudando a partida…',
    accuracy: 'precisão', showBest: 'Mostrar melhor', hideBest: 'Esconder melhor', next: 'Próximo', finish: 'Concluir',
    equal: 'Igual', filters: 'Filtros', breakdown: 'Avaliações dos lances',
    performance: 'Rating da partida',
    performanceHint: 'O Tempo estima a força de cada jogador com base em pelo menos cinco lances, sem contar teoria e respostas forçadas. Seu rating não muda.',
    summary: 'Resumo', prev: 'Momento anterior', nextM: 'Próximo momento', last: 'Último momento',
    play: 'Reproduzir', pause: 'Pausar', pauseOnMoments: 'Pausar nos momentos-chave', keyMoment: 'Momento-chave',
    moveOf: (i, n) => `Lance ${i} de ${n}`,
    startPosition: 'Posição inicial', startHint: 'Toque em Reproduzir para assistir à partida ou use a seta para a direita para ver o primeiro lance.',
    prevMove: 'Lance anterior', nextMove: 'Próximo lance', lastMove: 'Último lance',
    counts: ['Brilhante', 'Ótimo', 'Melhor', 'Teórico', 'Erro', 'Capivarada'],
    notFound: 'Não foi possível encontrar essa partida.',
    pick: 'Escolha uma partida para analisar',
    noGames: 'Nenhuma partida para analisar ainda. Jogue com um personagem primeiro!',
    moment: (i, n) => `Momento ${i} de ${n}`,
    import: 'Importar partidas',
    importTitle: 'Importar partidas',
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
    title: { won: 'Você venceu!', lostOnTime: 'Você perdeu no tempo', lost: 'Você perdeu', draw: 'Empate', open: 'Partida não terminada' },
    story: (o) => {
      let s = o.mated && o.won ? `Xeque-mate em ${moves(o.n)}.` : o.how ? `Terminou ${o.how} depois de ${moves(o.n)}.` : `${moves(o.n)} até agora.`;
      if (!o.puzzles) return s;
      const { missed, good } = o.puzzles;
      if (missed) s += missed === 1 ? ' Uma chance escapou' : ` ${missed === 2 ? 'Duas' : missed} chances escaparam`;
      if (good) s += `${missed ? ', e ' : ' '}${good === 1 ? `${missed ? 'um' : 'Um'} dos seus lances merece` : `${good === 2 ? (missed ? 'dois' : 'Dois') : good} dos seus lances merecem`} ser lembrado${good === 1 ? '' : 's'}.`;
      else if (missed) s += missed === 1 ? '. Vale olhar de novo.' : '. Vale olhar de novo para elas.';
      return s;
    },
    movePlayed: (n, who, san) => (who ? `Lance ${n}, ${who} jogou ${san}` : `Lance ${n}, você jogou ${san}`),
    reviewGame: 'Analisar a partida', details: 'Detalhes',
    whichName: 'Qual destes é você?', sideUnknown: (n, total) => `${n} de ${total} partidas não têm esse nome. Elas vão aparecer do lado das brancas.`,
  },
  ratings: {
    book: 'Teórico', forced: 'Forçado', brilliant: 'Brilhante', great: 'Ótimo', best: 'Melhor', excellent: 'Excelente', good: 'Bom',
    inaccuracy: 'Imprecisão', mistake: 'Erro', miss: 'Chance perdida', blunder: 'Capivarada',
  } as Record<MoveRating, string>,
  coach: (m) => {
    if (m.san.includes('#')) return { title: `${m.san} é xeque-mate`, text: m.isPlayer ? 'Fim de jogo, e bem jogado. O rei não tem para onde ir.' : 'Fim de jogo. Volte aos lances anteriores para ver onde a rede se fechou.' };
    if (m.stalemate) {
      const threw = (m.rating === 'blunder' || m.rating === 'mistake' || m.rating === 'miss') && m.bestSan !== m.san;
      return {
        title: `${m.san} é afogamento`,
        text: threw
          ? `Afogamento! O outro lado não está em xeque, mas não tem nenhum lance legal, transformando uma partida ganha em empate. ${m.bestSan} mantinha a vitória.`
          : 'Afogamento! O outro lado não está em xeque, mas não tem nenhum lance legal, e a partida termina empatada.',
      };
    }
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
    themeChart: 'Resultados por tema', strength: 'Ponto forte',
    themeHint: 'Acertos sem dicas em todos os modos. Clique em qualquer ponto ou linha para treinar.',
    themeEmpty: 'Resolva problemas para ver seus pontos fortes e os temas que precisam de treino.',
    themeRadarNeed: 'Resolva problemas em 3 ou mais temas para liberar o gráfico radar.',
    themeAvg: (pct: number) => `Média ${pct}%`,
    themeInspect: 'Passe o mouse em um ponto',
    themeLegend: { strong: 'Forte (75%+)', steady: 'Médio (50–74%)', focus: 'Treinar (<50%)', few: 'Menos de 4' },
    allThemes: 'Mostrar todos os temas', lessThemes: 'Mostrar menos temas',
    activityTitle: (n) =>
      n === 1 ? '1 problema resolvido no último ano' : `${n.toLocaleString('pt-BR')} problemas resolvidos no último ano`,
    activityTitleYear: (n, year) =>
      n === 1 ? `1 problema resolvido em ${year}` : `${n.toLocaleString('pt-BR')} problemas resolvidos em ${year}`,
    activityLastYear: 'Último ano',
    activityPeriod: 'Escolher ano',
    activityDay: (n, date) =>
      n === 0 ? `Nenhum problema resolvido em ${date}` : n === 1 ? `1 problema resolvido em ${date}` : `${n} problemas resolvidos em ${date}`,
    activityStats: (days, best) =>
      `${days === 1 ? '1 dia ativo' : `${days} dias ativos`} · Melhor dia: ${best}`,
    activityEmpty: 'Resolva problemas para preencher seu calendário.',
    activityLess: 'Menos',
    activityMore: 'Mais',
    activityAria: 'Problemas resolvidos por dia no último ano',
    title: 'Problemas',
    rated: 'Valendo rating', ratedShort: 'Valendo', hintUnrated: 'Você usou uma dica. Este problema não vai alterar seu rating.',
    hintAfterMiss: 'Você errou antes de pedir a dica, então este problema ainda conta como derrota.',
    yourRating: 'Seu rating',
    ratingLine: (pct) => `rating de problemas${pct === null ? '' : ` · ${pct}% resolvidos`}`,
    diff: { standard: 'Normal', hard: 'Difícil', extra: 'Muito difícil', random: 'Aleatório' },
    daily: 'Diário', dailySub: 'Um problema por dia',
    rush: 'Corrida', rushSub: 'O máximo que conseguir, 3 vidas',
    custom: 'Personalizado', customSub: 'Escolha os temas, sem rating',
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
    turn: (side) => `${side} jogam`, aim: (mate) => (mate ? `Encontre o mate em ${mate}.` : 'Encontre o melhor lance.'),
    correct: ['Isso!', 'Continue.'],
    tryAgain: ['Esse não', 'Olhe de novo.'],
    wrong: 'Quase. Esse lance deixa escapar.',
    solved: 'Resolvido!', failed: 'Não foi desta vez',
    speed: { fast: 'Rápido como um raio', ok: 'Em bom tempo', slow: 'Certo, mas devagar' },
    timeTarget: (s) => `Tempo · meta ${s}`,
    nextPuzzle: 'Próximo problema', showSolution: 'Mostrar solução',
    afterSlip: 'Precisou olhar de novo.', afterHint: 'Com uma ajudinha.', praise: ['Mandou muito bem.', 'Que olhar afiado!', 'Era esse mesmo.', 'Fechou bonito.'], replay: 'Refazer', ratingDelta: (n) => `${n < 0 ? '−' : '+'}${Math.abs(n)}`,
    hintPiece: 'Olhe a peça destacada.',
    hintArrow: 'Este é o lance. Entende por quê?',
    rushTime: { '3': '3 min', '5': '5 min', survival: 'Sobrevivência' },
    rushStart: 'Começar corrida', rushOver: 'Fim da corrida!', rushScore: (n) => `${n} resolvidos`,
    rushBest: (n) => `Recorde: ${n}`,
    customTitle: 'Problemas personalizados', customThemeHint: 'Escolha um ou mais temas ou deixe todos desmarcados para praticar qualquer tema.',
    available: (n) => n === 1 ? 'problema disponível' : 'problemas disponíveis',
    unrated: 'Este treino não altera seu rating.', noMisses: 'Nenhum problema errado corresponde a estes temas.',
    customThemes: 'Temas', customRange: 'Faixa de rating', onlyWrong: 'Só problemas que errei',
    customStart: 'Começar', noneFound: 'Nenhum problema encontrado. Tente mais temas ou uma faixa maior.',
    dailyDone: 'Você resolveu o problema de hoje. Volte amanhã!',
    loading: 'Buscando problemas…',
    credit: 'Problemas do banco de problemas do Lichess (CC0).',
  },
  ownPuzzles: {
    title: 'Das suas partidas', sub: 'Suas chances perdidas e melhores lances',
    intro: 'Depois de cada partida, o Tempo transforma suas chances perdidas e seus melhores lances em problemas. Só você vê.',
    toSolve: (n) => (n === 1 ? 'problema para resolver' : 'problemas para resolver'),
    fresh: (n) => (n === 1 ? '1 problema para resolver' : `${n} problemas para resolver`),
    fromGame: (name, date) => `Da sua partida contra ${name}, ${date}.`,
    solveThem: () => 'Resolver',
    forToday: (n) => (n === 1 ? '1 problema para hoje' : `${n} problemas para hoje`),
    mix: 'Uma mistura das suas últimas partidas, com as chances perdidas primeiro.',
    todayDone: 'Por hoje já está ótimo!', todayDoneSub: (n) => (n === 1 ? 'Mais 1 problema espera por você quando quiser.' : `Mais ${n} problemas esperam por você quando quiser.`),
    allSolved: 'Você resolveu todos os problemas!', allSolvedSub: 'Sua próxima partida vai trazer novos.',
    comeBack: 'Nada mais por hoje', comeBackSub: 'Os problemas que você errou voltam amanhã.',
    again: 'Praticar de novo',
    searching: 'Analisando suas últimas partidas…',
    lookingFirst: 'Procurando seu primeiro problema…', lookingFirstSub: 'O Tempo está analisando suas partidas, das mais novas para as mais antigas.',
    noneAtAll: 'Nenhum problema ainda', noneAtAllSub: 'Suas partidas analisadas não tiveram um momento com uma única resposta clara.',
    empty: 'Jogue uma partida para ganhar seus primeiros problemas', emptySub: 'Você também pode importar partidas do Chess.com ou do Lichess.', playGame: 'Jogar uma partida',
    wonIn: (name, n) => `Você venceu ${name} em ${moves(n)}`,
    keepTitle: 'Comece pelo seu xeque-mate', keepText: 'Sua última partida não teve chance perdida para praticar, mas o jeito como você terminou é um bom problema. Quer guardar?',
    keepHereTitle: 'Guardar seu xeque-mate?', keepHere: 'Esta partida não teve chance perdida para praticar, mas o jeito como você terminou é um bom problema.',
    keep: 'Guardar como problema', pickAnother: 'Escolher outra partida',
    filters: { all: 'Todos', open: 'Para resolver', solved: 'Resolvidos' }, filterLabel: 'Quais problemas mostrar',
    noMatch: { open: 'Nada para resolver agora.', solved: 'Nenhum problema resolvido ainda.' },
    review: 'Analisar', older: 'Quer um de uma partida mais antiga?', pickGame: 'Escolha uma partida',
    move: (n) => `Lance ${n}`,
    kind: { missed: 'Uma chance que você perdeu', found: 'Você achou este lance', checkmate: 'Seu xeque-mate' },
    state: { new: 'Novo', solved: 'Resolvido', tomorrow: 'Volta amanhã', again: 'Tente de novo' },
    today: 'hoje',
    beat: (name) => `Você venceu ${name}`, lostTo: (name) => `Você perdeu para ${name}`,
    drewWith: (name) => `Você empatou com ${name}`, played: (name) => `Você jogou com ${name}`,
    timeClass: { ultrabullet: 'UltraBullet', bullet: 'Bullet', blitz: 'Blitz', rapid: 'Rápida', classical: 'Clássica', daily: 'Diária', correspondence: 'Correspondência' },
    count: (i, n) => `Problema ${i} de ${n}`,
    ask: {
      missed: (san) => `Você perdeu esta chance. O que era melhor que ${san}?`,
      found: 'Você achou este lance na partida. Consegue achar de novo?',
      checkmate: 'Você terminou a partida aqui. Encontre o seu xeque-mate.',
    },
    seeGame: 'Ver a partida',
    done: 'Tudo pronto!', doneSub: (a, b) => `Você resolveu ${a} de ${b} sem ajuda.`,
    doneBack: 'Os outros voltam amanhã.', finish: 'Concluir',
    solveMore: (n) => (n === 1 ? 'Resolver mais 1' : `Resolver mais ${n}`),
    preparing: 'Preparando os problemas desta partida…',
    fromThis: (n) => (n === 1 ? '1 problema desta partida' : `${n} problemas desta partida`),
    fromThisSub: (n) => (n === 1 ? 'Já está pronto. Toque nele para ver no tabuleiro.' : 'Já estão prontos. Toque em um para ver no tabuleiro.'),
    looking: 'Procurando problemas nesta partida…',
    none: 'Esta partida não rendeu problemas: nenhum momento tinha uma única resposta clara.',
    solveN: (n) => (n === 1 ? 'Resolver 1 problema' : `Resolver ${n} problemas`),
    isPuzzle: 'Este é um dos seus problemas', solveNow: 'Resolver agora', remove: 'Remover', removeLabel: (n) => `Remover o problema do lance ${n}`,
    removed: 'Problema removido.', undo: 'Desfazer', changeFailed: 'Não deu certo. Tente de novo daqui a pouco.',
    nextMoment: 'Próximo problema na partida',
    slipped: 'Aqui uma chance escapou. Havia um lance muito mais forte.',
    queue: {
      open: 'Fila', openN: (n) => `Fila (${n})`,
      title: 'Fila de problemas', intro: 'O Tempo procura problemas nestas partidas, uma de cada vez. A fila pausa quando você sai das telas de problemas e de análise.',
      now: 'Analisando agora', next: (n) => `A seguir (${n})`,
      cancel: 'Cancelar', cancelAll: 'Cancelar tudo', cancelGame: (title) => `Cancelar: ${title}`,
      cancelled: (n) => (n === 1 ? 'Partida cancelada. Toque em “Buscar problemas” na lista de partidas para analisar depois.' : `${n} partidas canceladas. Toque em “Buscar problemas” na lista de partidas para analisar depois.`),
      empty: 'A fila está vazia', emptySub: 'Partidas novas entram sozinhas. Para adicionar uma antiga, toque em “Buscar problemas” ao lado dela.',
      olderGame: 'Uma partida antiga',
    },
    puzzlesN: (n) => (n === 1 ? '1 problema' : `${n} problemas`),
    noFair: 'Sem problemas', checking: 'Analisando', waiting: 'Na fila', find: 'Buscar problemas',
    importedN: (g, p) => `${g === 1 ? '1 partida importada' : `${g} partidas importadas`}. ${p === 1 ? '1 problema' : `${p} problemas`} até agora.`,
    importedDone: (g, p) => `${g === 1 ? '1 partida importada' : `${g} partidas importadas`}. ${p === 1 ? '1 problema encontrado' : p ? `${p} problemas encontrados` : 'Nenhum problema encontrado'}.`,
    importedLooking: (g) => (g === 1 ? '1 partida importada.' : `${g} partidas importadas.`),
    importedStart: 'Procurando problemas, das partidas mais novas para as mais antigas.', importedMore: 'Ainda analisando as últimas. Você já pode começar com estes.',
    importedEnd: 'Para partidas antigas ou bullet, toque em “Buscar problemas”.',
    notSaved: 'Não foi possível salvar este resultado.',
    failed: 'Não foi possível carregar seus problemas. Tente de novo daqui a pouco.', interrupted: 'Não foi possível analisar algumas partidas.', retry: 'Tentar de novo',
  },
  profiles: {
    title: 'Jogadores', sub: 'Sabe o nome de perfil de alguém? Encontre o perfil aqui.',
    search: 'Buscar por nome de perfil', placeholder: '@nome_de_perfil', typeMore: 'Digite pelo menos 3 caracteres.',
    none: (q) => `Ninguém encontrado com @${q}.`, failed: 'Não foi possível carregar. Tente de novo daqui a pouco.',
    signIn: 'Entre na sua conta para encontrar outras pessoas e ter o seu próprio perfil.',
    noUsername: 'Você ainda não tem um nome de perfil, então ninguém consegue encontrar você.', pickUsername: 'Escolher meu nome de perfil',
    notFound: (u) => `Não existe ninguém com o nome @${u}.`,
    since: (d) => `No Tempo desde ${d}`,
    isMe: 'É assim que as outras pessoas veem você.', edit: 'Editar perfil',
    hidden: (name, list) => `${name} preferiu não mostrar: ${list}.`,
    sections: { photo: 'Foto', ratings: 'Ratings', games: 'Resultados das partidas', puzzles: 'Problemas resolvidos', streak: 'Sequência', awards: 'Medalhas' },
    best: (n) => `Melhor: ${n}`,
    games: 'Partidas', wdl: (w, d, l) => `${w} V · ${d} E · ${l} D`,
    puzzlesSolved: 'Problemas resolvidos', noAwards: 'Nenhuma medalha ainda.',
    settingsTitle: 'Perfil público',
    settingsSub: 'Escolha um nome de perfil para que outras pessoas encontrem você. Elas veem esse nome e o seu nome no Tempo, nunca o seu e-mail.',
    username: 'Nome de perfil', rules: 'De 3 a 20 caracteres: letras sem acento, números e _',
    save: 'Salvar', saved: 'Salvo.', taken: 'Este nome de perfil já está em uso.', invalid: 'Use de 3 a 20 letras sem acento, números ou _. Alguns nomes são reservados.',
    visible: 'O que as outras pessoas podem ver', visibleSub: 'Seu nome de perfil e seu nome sempre aparecem. O que você desligar fica escondido das outras pessoas.',
    view: 'Ver meu perfil',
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
      endgames: ['Finais', 'Jogue finais importantes contra o motor.'],
      analysis: ['Tabuleiro de análise', 'Cole um PGN ou FEN, monte qualquer posição.'],
      openings: ['Aberturas', 'Seu repertório, treinado com repetição espaçada.'],
    },
    check: 'Teste', pageOf: (i, n) => `${i} / ${n}`,
    yourTurn: 'Sua vez. Faça o lance no tabuleiro.',
    good: 'Boa. Continue.', wellDone: 'Muito bem!', tryAgain: 'Não é esse. Tente de novo.',
    courseDone: 'Curso concluído!', backToLearn: 'Voltar para Aprender', nextCourse: 'Próximo curso',
  },
  openings: {
    title: 'Suas aberturas',
    sub: (n) => `${n} aberturas, cada linha ordenada pela frequência com que jogadores reais a seguem.`,
    variation: 'Variação',
    variations: (n) => `${n} variações`,
    filters: { all: 'Todas', w: 'Brancas', b: 'Pretas' },
    search: 'Buscar aberturas',
    pages: 'Páginas', prevPage: 'Página anterior', nextPage: 'Próxima página', pageN: (n: number) => `Página ${n}`,
    loading: 'Carregando os repertórios…',
    add: 'Adicionar abertura', addTitle: 'Adicionar uma abertura', addName: 'Nome', addSide: 'Você joga com', addMoves: 'Lances (SAN, desde o lance 1)', addSave: 'Salvar abertura', addError: 'Esses lances não são legais a partir da posição inicial.',
    tier: 'Nível',
    track: 'Estilo do curso',
    tracks: { practical: 'Prático', theory: 'Teórico' },
    trackHint: {
      practical: 'O que você enfrenta de verdade online — respostas comuns e armadilhas.',
      theory: 'Linhas principais críticas e profundas de teoria e mestres.',
    },
    customLine: (i) => `Linha ${i}`, mainLine: 'Linha principal',
    playAs: (side) => `Jogue com as ${side.toLowerCase()}`,
    tiers: { essentials: 'Essencial', full: 'Completo' },
    tierHint: { essentials: 'Comece pelas linhas mais comuns nas partidas.', full: 'Pratique todas as linhas, incluindo as respostas menos comuns.' },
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
    targetDepth: 'Profundidade alvo',
    position: 'Carregar posição', moves: 'Lances', white: 'Brancas jogam', black: 'Pretas jogam',
    hint: 'Faça um lance ou carregue uma posição para explorar uma linha.', thinking: 'Avaliando…', unavailable: 'Motor indisponível',
    title: 'Tabuleiro de análise', paste: 'Cole um PGN ou FEN', load: 'Carregar', start: 'Posição inicial', flip: 'Girar tabuleiro',
    invalid: 'Isso não parece um PGN nem um FEN.', engine: 'Motor', best: 'Melhor linha',
    stalemate: 'Afogamento · Empate (1/2-1/2)', checkmate: 'Xeque-mate',
  },
  endgames: {
    title: 'Finais', sub: 'Mates básicos, corridas de peões, finais de torre e estudos clássicos para jogar contra o motor.', play: 'Jogar',
    filterLabel: 'Categoria de finais',
    categories: { all: 'Todos', mates: 'Mates básicos', pawns: 'Peões', rooks: 'Torres', pieces: 'Dama e peças' },
    list: [
      { title: 'Dama e rei', sub: 'Empurre o rei para a borda e dê mate sem afogar.' },
      { title: 'Torre e rei', sub: 'Use a torre para cortar o rei, uma fileira de cada vez.' },
      { title: 'Dois bispos', sub: 'Os bispos trabalham juntos em diagonais vizinhas.' },
      { title: 'Cavalo e bispo', sub: 'Leve o rei adversário para o canto da mesma cor do seu bispo.' },
      { title: 'Rei e peão (Oposição)', sub: 'Coloque o rei na frente do peão e tome a oposição.' },
      { title: 'Regra do quadrado', sub: 'Entre no quadrado do peão passado (Ke3) para alcançá-lo a tempo.' },
      { title: 'Ruptura de peões', sub: 'Sacrifique peões (1.g6!) para quebrar a barreira e coroar uma dama.' },
      { title: 'Peão passado distante', sub: 'Avance o peão de a para atrair o rei preto e limpe a ala do rei.' },
      { title: 'A posição de Lucena', sub: 'Construa uma ponte com a torre para abrigar o rei e promover.' },
      { title: 'A defesa Philidor', sub: 'Segure o empate: corte o rei na 3ª fileira e depois dê xeques por trás.' },
      { title: 'A defesa Vančura', sub: 'Defenda o peão de torre pelo lado com xeques laterais e pressão em a3.' },
      { title: 'O estudo de Saavedra', sub: 'Promova sob ataque — e subpromova para torre para evitar o afogamento.' },
      { title: 'Torre contra peão', sub: 'Use a torre para cortar o rei adversário e capturar o peão passado.' },
      { title: 'Dama contra peão na 7ª', sub: 'Dê xeques para forçar o rei inimigo a d1 e aproximar o seu rei.' },
    ],
  },
  tactics: {
    title: 'Táticas',
    sub: 'Padrões curtos e forçados que ganham material ou dão xeque-mate. Aprenda cada tema na prática e treine com problemas reais.',
    filterLabel: 'Categoria de táticas',
    categories: { all: 'Todas', fundamentals: 'Fundamentos', intermediate: 'Intermediário', finishing: 'Mates e promoção' },
    tryIt: 'Testar exemplo',
    spotTitle: 'Como identificar',
    finishIt: 'Boa! Agora conclua a combinação.',
    practice: (name) => `Praticar ${name}`,
  },
  a11y: {
    board: 'Tabuleiro de xadrez', mainNav: 'Principal', menu: 'Menu', home: 'Início do Tempo', prevMove: 'Lance anterior', nextMove: 'Próximo lance',
    opponent: 'Adversário', difficulty: 'Dificuldade', time: 'Tempo', timeLeft: 'Tempo restante',
    evaluation: 'Avaliação', evalGraph: 'Avaliação ao longo da partida', choosePiece: 'Escolha uma peça', checkmate: 'Xeque-mate', stalemate: 'Afogamento',
    evalText: (pct, score) => `Brancas com ${pct}% de chance de vencer, ${score}`,
    pieceAlt: (color, p) => { const s = `${NAME[p]} ${colorOf(color, p)}`; return s[0].toUpperCase() + s.slice(1); },
    promotionTitle: 'Promova seu peão', pieceNames: NAME,
    promoteTo: (p) => `Promover a ${NAME[p]}`,
    lastMove: (from, to) => `Último lance de ${from} para ${to}.`,
    selected: (sq) => `Casa ${sq} selecionada.`,
    focus: (sq, piece) => `Foco em ${sq}${piece ? `, ${piece}` : ', vazia'}.`,
    pieceLower: (color, p) => `${NAME[p]} ${colorOf(color, p)}`,
    keys: 'Use as setas para mover o foco e Enter para pegar e soltar uma peça.',
    tico: { hi: 'Tico dando oi', cheer: 'Tico comemorando', think: 'Tico pensando', oops: 'Tico dizendo opa', time: 'Tico fazendo tique-taque' },
    otto: 'Otto, a coruja', noMoves: 'Nenhum lance ainda.', keyPosition: (name) => `${name}: posição-chave`,
    boards: { analysis: 'Tabuleiro de análise', lesson: 'Tabuleiro da lição', training: 'Tabuleiro de treino', puzzle: 'Tabuleiro do problema', daily: 'Problema do dia', dailyPos: 'Posição do problema do dia', rush: 'Tabuleiro da corrida', preview: 'Prévia do tabuleiro' },
  },
  language: { en: 'English', pt: 'Português' },
  languageRegion: { en: 'United States', pt: 'Brasil' },
  settings: {
    title: 'Configurações',
    profile: 'Perfil',
    chessUser: 'Usuário do Chess.com', lichessUser: 'Usuário do Lichess', chessSetup: 'Definir usuário nas configurações', chessEdit: 'Alterar nas configurações',
    chessHint: 'Usado para importar partidas públicas para análise. Não precisa de senha.',
    chessSave: 'Salvar', chessSaved: 'Usuário salvo.', chessForget: 'Esquecer usuário',
    chessRemoved: 'Usuário removido. As partidas importadas continuam disponíveis.',
    chessInvalid: 'Use apenas letras, números, hífens e sublinhados.', chessError: 'Não foi possível acessar o armazenamento do navegador.',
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
    liveReview: 'Análise ao vivo',
    liveReviewSub: 'Feedback do motor em tempo real enquanto você joga com os personagens.',
    liveBadges: 'Ícones nos lances',
    liveBadgesSub: 'Mostra os selos de avaliação (!!, ★, ?!, ?, ??) no tabuleiro e na lista de lances.',
    liveTips: 'Dicas dos personagens',
    liveTipsSub: 'Os personagens explicam por que um lance foi imprecisão, erro ou capivarada, com uma opção melhor.',
    liveEvalBar: 'Barra de avaliação',
    liveEvalBarSub: 'Mostra a barra de vantagem ao vivo ao lado do tabuleiro.',
    board: 'Tabuleiro',
    boards: { wood: 'Madeira', green: 'Verde', ocean: 'Oceano', slate: 'Ardósia', lilac: 'Lilás', coral: 'Coral', comic: 'HQ' },
    theme: 'Tema do app',
    themes: { system: 'Sistema', light: 'Claro', dark: 'Escuro', midnight: 'Meia-noite', comic: 'HQ' },
    systemSub: 'Segue o seu aparelho',
    sound: 'Som',
  },
  empty: { title: 'Nada aqui ainda', games: 'Jogue uma partida e ela aparece aqui.' },
  loading: {
    appTitle: 'Arrumando o tabuleiro…',
    appSub: 'Preparando suas partidas, ratings e sequência.',
    pageTitle: 'Abrindo o tabuleiro…',
    pageSub: 'Só um instante — já estamos quase lá.',
    pages: {
      play: { title: 'Preparando a partida…', sub: 'Arrumando as peças e chamando seu adversário.' },
      puzzles: { title: 'Embaralhando as táticas…', sub: 'Separando posições afiadas para você.' },
      daily: { title: 'Abrindo o problema do dia…', sub: 'Montando o desafio de hoje.' },
      rush: { title: 'Preparando a Corrida…', sub: 'Empilhando uma leva fresquinha de táticas.' },
      openings: { title: 'Abrindo o caderno de aberturas…', sub: 'Reunindo seus repertórios e linhas.' },
      review: { title: 'Buscando sua partida…', sub: 'Preparando o tabuleiro e os lances.' },
      analysis: { title: 'Preparando o tabuleiro de análise…', sub: 'Trazendo o tabuleiro e a barra de avaliação.' },
      endgames: { title: 'Montando os finais…', sub: 'Posicionando reis e peões.' },
      characters: { title: 'Chamando a turma…', sub: 'Vendo quem está pronto para jogar.' },
      progress: { title: 'Somando seu progresso…', sub: 'Reunindo seus ratings, partidas e conquistas.' },
      settings: { title: 'Abrindo configurações…', sub: 'Carregando suas preferências.' },
    },
    puzzlesTitle: 'Escolhendo o próximo problema…',
    puzzlesSub: 'Posicionando as peças para você.',
    countingPuzzles: 'Contando problemas compatíveis…',
    engineTitle: 'Acordando o Stockfish…',
    engineSub: 'Na primeira vez leva alguns segundos — depois fica instantâneo.',
    engineShort: 'Acordando o Stockfish…',
    engineEval: 'Avaliando a posição…',
    engineFailed: 'O Stockfish não conseguiu responder agora.',
    tips: [
      'Dica: Controle o centro cedo para dar espaço às suas peças.',
      'Dica: Cavalos adoram casas fortes que nenhum peão inimigo pode atacar.',
      'Dica: Faça o roque cedo para proteger o rei e conectar as torres.',
      'Dica: Antes de jogar, procure xeques, capturas e ameaças.',
      'Dica: Torres brilham em colunas abertas e na sétima fileira.',
      'Dica: Com vantagem material, trocar peças simplifica a vitória.',
    ],
  },
};
