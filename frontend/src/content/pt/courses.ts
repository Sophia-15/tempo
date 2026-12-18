// Portuguese (Brazil) text for the lessons. Merged over courses.ts by id; `pages` follows the page order.
// Moves stay in English SAN (N, B, R, Q, K), as on the rest of the site.

export const COURSES_PT: Record<string, { title: string; pages: string[] }> = {
  pieces: {
    title: 'Como as peças se movem',
    pages: [
      'Boas-vindas! O xadrez é jogado em 64 casas. As brancas começam, e depois os jogadores se alternam. Cada peça se move do seu jeito.',
      'A torre anda em linha reta, quantas casas quiser. Capture o peão preto com a sua torre.',
      'O bispo anda na diagonal. Capture o cavalo com o seu bispo.',
      'O cavalo pula em L: duas casas para um lado e uma para o lado. Ele pode pular por cima das peças. Pegue a torre!',
      'Teste: o cavalo em b2 pode ganhar a torre. Encontre o pulo.',
    ],
  },
  'check-mate': {
    title: 'Xeque e xeque-mate',
    pages: [
      'Um rei atacado está em xeque. Dê xeque com a sua torre.',
      'Há três jeitos de sair do xeque: mover, bloquear ou capturar. Aqui o seu rei pode capturar a dama que dá xeque.',
      'Xeque-mate é um xeque sem saída. O rei preto está preso atrás dos próprios peões. Dê mate na última fileira.',
      'Teste: o seu rei protege g7 e h7. Dê xeque-mate com a dama.',
    ],
  },
  'first-mates': {
    title: 'Seus primeiros 10 xeque-mates',
    pages: [
      'O mate do corredor: o rei está fechado pelos próprios peões. Leve a torre até a última fileira.',
      'O beijo da dama: coloque a dama colada no rei, protegida pelo seu próprio rei.',
      'A escadinha: as duas torres se revezam. Primeiro corte a sétima fileira com Ra7, depois dê mate na oitava.',
      'Teste: o mate sufocado. O rei está cercado pelas próprias peças. Um pulo de cavalo resolve.',
    ],
  },
  hanging: {
    title: 'Pare de deixar peças soltas',
    pages: [
      'Croac! Uma peça está solta quando pode ser capturada de graça. Antes de cada lance, pergunte: o que meu adversário pode pegar? O cavalo em d5 está solto. Pegue.',
      'O seu bispo está atacado por um peão. A melhor defesa aqui é capturar quem ataca, com xeque!',
      'Teste: as pretas deixaram uma torre solta. Pegue com o cavalo.',
    ],
  },
  traps: {
    title: 'Cinco armadilhas em que todo iniciante cai',
    pages: [
      'Ameaça do Mate do Pastor: a dama e o bispo miram em f7. Com as pretas, bloqueie a dama com ...g6.',
      'Mate de Legal: as pretas cravaram o seu cavalo na dama. Quebre a cravada com Nxe5! Se as pretas pegarem a dama, três peças dão mate.',
      'Mate do Louco: as brancas enfraqueceram a diagonal de e1 a h4. Com as pretas, dê mate em um.',
      'Teste: mate sufocado na Caro-Kann. As pretas esqueceram que e7 está cravado pela sua dama.',
    ],
  },
  'king-pawn': {
    title: 'Finais de rei e peão',
    pages: [
      'Devagar agora. Um peão que chega à última fileira vira dama. Promova.',
      'Reis frente a frente com uma casa entre eles: isso é a oposição. Quem não precisa mover fica com ela.',
      'A regra do quadrado: o rei preto está fora do quadrado do peão, então nunca vai alcançá-lo. Avance o peão.',
      'Teste: o peão está a um passo e a casa de promoção é segura. Termine o serviço.',
    ],
  },
  forks: {
    title: 'Garfos',
    pages: [
      'Um garfo ataca duas coisas ao mesmo tempo. Os cavalos são os melhores nisso. Dê xeque no rei e ataque a dama!',
      'Peões também dão garfo. Avance o peão entre o cavalo e o bispo.',
      'A dama dá garfo pelas linhas. Dê xeque no rei e ataque a torre ao mesmo tempo.',
      'Teste: encontre o garfo de cavalo no rei e na torre.',
    ],
  },
  'knights-bishops': {
    title: 'Cavalos contra bispos',
    pages: [
      'Bispos adoram diagonais abertas. Cavalos adoram postos avançados: casas que nenhum peão inimigo pode atacar. d5 é a casa perfeita para o seu cavalo, meu bem.',
      'Coloque o cavalo no posto avançado.',
      'Teste: um bispo na diagonal longa enxerga o tabuleiro inteiro. Ganhe a torre no canto.',
    ],
  },
  'caro-kann': {
    title: 'A Caro-Kann em 10 minutos',
    pages: [
      'Contra 1.e4, a Caro-Kann começa com ...c6, preparando ...d5 com um peão por trás. Jogue.',
      'As brancas tomaram o centro. Agora ataque-o: ...d5.',
      'A Variante do Avanço. Tire o bispo das casas brancas antes que ...e6 o prenda.',
      'Teste: a ruptura típica. Ataque a base da cadeia de peões das brancas.',
    ],
  },
  'attack-king': {
    title: 'Ataque ao rei rocado',
    pages: [
      'Roar! Dama e cavalo perto do rei são mortais. Xeque duplo, depois o sacrifício de dama, depois mate sufocado.',
      'A torre em d8 é a única guarda da última fileira. Pegue-a e é mate.',
      'Teste: a coluna h está aberta e a sua torre a protege por trás. Mate em um.',
    ],
  },
};

export const PATH_PT = ['Aprenda a jogar', 'Iniciante', 'Intermediário', 'Avançado'];
