// Portuguese (Brazil) text for the scenarios. Merged over scenarios.ts by id.
import type { Scenario } from '../../lib/types';

export const SCENARIOS_PT: Record<string, Pick<Scenario, 'title' | 'story' | 'goal' | 'hint'>> = {
  'ck-smothered': {
    title: 'Mate sufocado na Caro-Kann',
    story: 'As pretas acabaram de jogar 5...Ngf6?? e esqueceram que o peão de e7 está cravado pela sua dama.',
    goal: 'Xeque-mate em 1',
    hint: 'Procure um xeque que deixe o rei sem saída.',
  },
  legal: {
    title: 'Mate de Legal',
    story: 'As pretas cravaram o seu cavalo na dama com ...Bg4. A cravada não é de verdade: quebre-a e ofereça a dama.',
    goal: 'Xeque-mate em 3',
    hint: 'O cavalo em f3 só está cravado na dama. E se você deixar a dama ir?',
  },
  blackburne: {
    title: 'Gambito Blackburne Shilling',
    story: 'As brancas pegaram o peão de e5 e ignoraram o seu cavalo em d4. Castigue a gula.',
    goal: 'Xeque-mate em 4',
    hint: 'A sua dama pode atacar o cavalo e o peão de g2 ao mesmo tempo.',
  },
  elephant: {
    title: 'A Armadilha do Elefante',
    story: 'As brancas acham que o seu cavalo em f6 está cravado e pegaram em d5. É uma armadilha.',
    goal: 'Ganhe uma peça',
    hint: 'Entregue a dama: um xeque na diagonal de a5 a e1 a recupera com juros.',
  },
  'royal-fork': {
    title: 'O Garfo Real',
    story: 'O rei e a dama pretos estão em casas que um cavalo ataca ao mesmo tempo.',
    goal: 'Ganhe a dama',
    hint: 'Encontre um xeque de cavalo que também ataque a8.',
  },
  discovered: {
    title: 'Xeque descoberto',
    story: 'A sua torre encara a coluna e, bloqueada só pelo seu próprio cavalo.',
    goal: 'Ganhe a dama',
    hint: 'Mova o cavalo capturando: quem dá o xeque é a torre.',
  },
  skewer: {
    title: 'O Espeto',
    story: 'Rei na frente, torre atrás, os dois na mesma diagonal.',
    goal: 'Ganhe a torre',
    hint: 'Dê xeque no rei pela diagonal que também passa por c3.',
  },
  'back-rank': {
    title: 'Mate do corredor',
    story: 'As pretas rocaram e nunca abriram uma casa de fuga para o rei.',
    goal: 'Xeque-mate em 1',
    hint: 'O rei está preso atrás dos peões.',
  },
  arabian: {
    title: 'Mate árabe',
    story: 'Uma torre e um cavalo: um dos padrões de mate mais antigos que existem.',
    goal: 'Xeque-mate em 1',
    hint: 'O cavalo em f6 protege g8.',
  },
  philidor: {
    title: 'O Legado de Philidor',
    story: 'O famoso mate sufocado: xeque duplo, sacrifício de dama, e o cavalo termina.',
    goal: 'Xeque-mate em 3',
    hint: 'Comece com um xeque duplo.',
  },
  underpromote: {
    title: 'Promova a cavalo',
    story: 'Uma dama nova seria capturada na hora. Um cavalo novo dá garfo no rei e na dama.',
    goal: 'Ganhe a dama',
    hint: 'Nem todo peão quer virar dama.',
  },
  breakthrough: {
    title: 'A ruptura de peões',
    story: 'Três peões contra três, e os reis estão longe. Um sacrifício abre o caminho.',
    goal: 'Faça uma dama nova',
    hint: 'Avance primeiro o peão do meio.',
  },
  'capture-checker': {
    title: 'Capture quem dá xeque',
    story: 'Um cavalo entrou com xeque. Das três formas de sair do xeque, uma ganha uma peça.',
    goal: 'Saia do xeque e ganhe uma peça',
    hint: 'Alguma peça pode pegar o cavalo?',
  },
  stalemate: {
    title: 'O truque do afogamento',
    story: 'Você está com uma dama a menos e o seu rei não pode se mover. Livre-se da última peça e é empate.',
    goal: 'Salve o empate por afogamento',
    hint: 'Ofereça a dama com xeque.',
  },
};
