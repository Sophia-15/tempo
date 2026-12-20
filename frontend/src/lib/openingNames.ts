// Opening names in Portuguese, translated by rule from the English ECO-style names
// ("Sicilian Defense: Najdorf Variation, English Attack" → "Defesa Siciliana: Variante Najdorf, Ataque Inglês").
// Proper names (players, places, moves) pass through; the chess vocabulary is translated and
// reordered: head noun first, then names, adjectives agreeing in gender, "do/da" phrases, participles.
import { lang } from './i18n';

type G = 'm' | 'f';
type Noun = { pt: string; g: G; pl?: boolean };

/** Head nouns: the kind of thing the name is. */
const HEADS: Record<string, Noun> = {
  Variation: { pt: 'Variante', g: 'f' }, Variations: { pt: 'Variantes', g: 'f', pl: true },
  Defense: { pt: 'Defesa', g: 'f' }, Defence: { pt: 'Defesa', g: 'f' }, Defenses: { pt: 'Defesas', g: 'f', pl: true },
  Gambit: { pt: 'Gambito', g: 'm' }, Countergambit: { pt: 'Contragambito', g: 'm' },
  Attack: { pt: 'Ataque', g: 'm' }, Counterattack: { pt: 'Contra-ataque', g: 'm' }, Counterthrust: { pt: 'Contragolpe', g: 'm' },
  Line: { pt: 'Linha', g: 'f' }, System: { pt: 'Sistema', g: 'm' }, Opening: { pt: 'Abertura', g: 'f' },
  Game: { pt: 'Partida', g: 'f' }, Games: { pt: 'Partidas', g: 'f', pl: true }, Formation: { pt: 'Formação', g: 'f' },
  Trap: { pt: 'Armadilha', g: 'f' }, Sacrifice: { pt: 'Sacrifício', g: 'm' }, Plan: { pt: 'Plano', g: 'm' },
  Mate: { pt: 'Mate', g: 'm' }, Offer: { pt: 'Oferta', g: 'f' }, Refutation: { pt: 'Refutação', g: 'f' },
  Deviations: { pt: 'Desvios', g: 'm', pl: true }, Sideline: { pt: 'Linha Secundária', g: 'f' }, Sidelines: { pt: 'Linhas Secundárias', g: 'f', pl: true }, Complex: { pt: 'Complexo', g: 'm' },
  Setup: { pt: 'Esquema', g: 'm' }, Structure: { pt: 'Estrutura', g: 'f' },
};

/** Adjectives and participles: [masculine, feminine]. */
const ADJ: Record<string, [string, string]> = {
  Accelerated: ['Acelerado', 'Acelerada'], Hyperaccelerated: ['Hiperacelerado', 'Hiperacelerada'], Modern: ['Moderno', 'Moderna'],
  Classical: ['Clássico', 'Clássica'], Closed: ['Fechado', 'Fechada'], Open: ['Aberto', 'Aberta'], Main: ['Principal', 'Principal'],
  Old: ['Antigo', 'Antiga'], Normal: ['Normal', 'Normal'], Symmetrical: ['Simétrico', 'Simétrica'], Symmetric: ['Simétrico', 'Simétrica'],
  Double: ['Duplo', 'Dupla'], Improved: ['Melhorado', 'Melhorada'], Inverted: ['Invertido', 'Invertida'], Extended: ['Estendido', 'Estendida'],
  Early: ['Precoce', 'Precoce'], Flexible: ['Flexível', 'Flexível'], Dynamic: ['Dinâmico', 'Dinâmica'], Positional: ['Posicional', 'Posicional'],
  Quiet: ['Tranquilo', 'Tranquila'], Sharp: ['Agudo', 'Aguda'], Slow: ['Lento', 'Lenta'], Fluid: ['Fluido', 'Fluida'], Wild: ['Selvagem', 'Selvagem'],
  Rare: ['Raro', 'Rara'], Standard: ['Padrão', 'Padrão'], Traditional: ['Tradicional', 'Tradicional'], Original: ['Original', 'Original'],
  Orthodox: ['Ortodoxo', 'Ortodoxa'], Primitive: ['Primitivo', 'Primitiva'], Special: ['Especial', 'Especial'], Small: ['Pequeno', 'Pequena'],
  Big: ['Grande', 'Grande'], Great: ['Grande', 'Grande'], Long: ['Longo', 'Longa'], Short: ['Curto', 'Curta'], Full: ['Completo', 'Completa'],
  Immediate: ['Imediato', 'Imediata'], Lesser: ['Menor', 'Menor'], New: ['Novo', 'Nova'], First: ['Primeiro', 'Primeira'], Second: ['Segundo', 'Segunda'],
  Poisoned: ['Envenenado', 'Envenenada'], Compromised: ['Comprometido', 'Comprometida'], Central: ['Central', 'Central'],
  Eastern: ['Oriental', 'Oriental'], Western: ['Ocidental', 'Ocidental'], Mad: ['Louco', 'Louca'], Drunken: ['Bêbado', 'Bêbada'],
  Forgotten: ['Esquecido', 'Esquecida'], Defensive: ['Defensivo', 'Defensiva'], Transpositional: ['de Transposição', 'de Transposição'],
  Delayed: ['Retardado', 'Retardada'], Bouncing: ['Saltitante', 'Saltitante'], Creepy: ['Sinistro', 'Sinistra'], Lucky: ['Sortudo', 'Sortuda'],
  Black: ['Negro', 'Negra'], Fully: ['Totalmente', 'Totalmente'], Kingside: ['da Ala do Rei', 'da Ala do Rei'], Queenside: ['da Ala da Dama', 'da Ala da Dama'],
};
/** Participles that follow everything else: "Gambito da Dama Recusado". */
const POST: Record<string, [string, string]> = {
  Accepted: ['Aceito', 'Aceita'], Declined: ['Recusado', 'Recusada'], Deferred: ['Adiado', 'Adiada'], Reversed: ['Invertido', 'Invertida'],
  Refused: ['Recusado', 'Recusada'],
};
/** Nationalities and places used as adjectives: [masculine, feminine]. */
const NAT: Record<string, [string, string]> = {
  Sicilian: ['Siciliano', 'Siciliana'], French: ['Francês', 'Francesa'], English: ['Inglês', 'Inglesa'], Italian: ['Italiano', 'Italiana'],
  Spanish: ['Espanhol', 'Espanhola'], Scotch: ['Escocês', 'Escocesa'], Indian: ['Índio', 'Índia'], Russian: ['Russo', 'Russa'],
  Dutch: ['Holandês', 'Holandesa'], Slav: ['Eslavo', 'Eslava'], Hungarian: ['Húngaro', 'Húngara'], Polish: ['Polonês', 'Polonesa'],
  Danish: ['Dinamarquês', 'Dinamarquesa'], Portuguese: ['Português', 'Portuguesa'], Scandinavian: ['Escandinavo', 'Escandinava'],
  Vienna: ['Vienense', 'Vienense'], Viennese: ['Vienense', 'Vienense'], Catalan: ['Catalão', 'Catalã'], Czech: ['Tcheco', 'Tcheca'],
  Swedish: ['Sueco', 'Sueca'], Norwegian: ['Norueguês', 'Norueguesa'], Austrian: ['Austríaco', 'Austríaca'], German: ['Alemão', 'Alemã'],
  Romanian: ['Romeno', 'Romena'], Bulgarian: ['Búlgaro', 'Búlgara'], Ukrainian: ['Ucraniano', 'Ucraniana'], Latvian: ['Letão', 'Letã'],
  Lithuanian: ['Lituano', 'Lituana'], Finnish: ['Finlandês', 'Finlandesa'], Icelandic: ['Islandês', 'Islandesa'], Irish: ['Irlandês', 'Irlandesa'],
  Argentine: ['Argentino', 'Argentina'], Argentinian: ['Argentino', 'Argentina'], American: ['Americano', 'Americana'], Mexican: ['Mexicano', 'Mexicana'],
  Australian: ['Australiano', 'Australiana'], Armenian: ['Armênio', 'Armênia'], Chinese: ['Chinês', 'Chinesa'], Yugoslav: ['Iugoslavo', 'Iugoslava'],
  Swiss: ['Suíço', 'Suíça'], Basque: ['Basco', 'Basca'], Bavarian: ['Bávaro', 'Bávara'], Kazakh: ['Cazaque', 'Cazaque'], Maltese: ['Maltês', 'Maltesa'],
  Mediterranean: ['Mediterrâneo', 'Mediterrânea'], Siberian: ['Siberiano', 'Siberiana'], Westphalian: ['Vestfaliano', 'Vestfaliana'],
  Valencian: ['Valenciano', 'Valenciana'], Florentine: ['Florentino', 'Florentina'], Martian: ['Marciano', 'Marciana'], Anglo: ['Anglo', 'Anglo'],
};
/** Nouns that become "do X" / "da X". */
const NOUN: Record<string, Noun> = {
  Exchange: { pt: 'Troca', g: 'f' }, Advance: { pt: 'Avanço', g: 'm' }, Center: { pt: 'Centro', g: 'm' }, Fianchetto: { pt: 'Fianqueto', g: 'm' },
  Check: { pt: 'Xeque', g: 'm' }, Pin: { pt: 'Cravada', g: 'f' }, Unpin: { pt: 'Descravada', g: 'f' }, Castling: { pt: 'Roque', g: 'm' },
  Endgame: { pt: 'Final', g: 'm' }, Retreat: { pt: 'Retirada', g: 'f' }, Break: { pt: 'Ruptura', g: 'f' }, Push: { pt: 'Avanço', g: 'm' },
  Development: { pt: 'Desenvolvimento', g: 'm' }, Blockade: { pt: 'Bloqueio', g: 'm' }, Storm: { pt: 'Tempestade', g: 'f' },
  Storming: { pt: 'Assalto', g: 'm' }, Grab: { pt: 'Captura', g: 'f' }, Return: { pt: 'Retorno', g: 'm' }, Transfer: { pt: 'Transferência', g: 'f' },
  Swap: { pt: 'Troca', g: 'f' }, Battery: { pt: 'Bateria', g: 'f' }, Shuffle: { pt: 'Manobra', g: 'f' }, Bind: { pt: 'Amarra', g: 'f' },
  Clamp: { pt: 'Torniquete', g: 'm' }, Wall: { pt: 'Muro', g: 'm' }, Wing: { pt: 'Ala', g: 'f' }, Flank: { pt: 'Flanco', g: 'm' },
  Edge: { pt: 'Borda', g: 'f' }, Order: { pt: 'Ordem', g: 'f' }, Move: { pt: 'Lance', g: 'm' }, Pass: { pt: 'Passe', g: 'm' },
  Intermezzo: { pt: 'Intermezzo', g: 'm' }, Correspondence: { pt: 'Correspondência', g: 'f' }, Connection: { pt: 'Conexão', g: 'f' },
  Invitation: { pt: 'Convite', g: 'm' }, Extension: { pt: 'Extensão', g: 'f' }, Symmetry: { pt: 'Simetria', g: 'f' }, Dream: { pt: 'Sonho', g: 'm' },
  Folly: { pt: 'Loucura', g: 'f' }, Head: { pt: 'Cabeça', g: 'f' }, Hammer: { pt: 'Martelo', g: 'm' }, Drill: { pt: 'Broca', g: 'f' },
  Spike: { pt: 'Espeto', g: 'm' }, Whip: { pt: 'Chicote', g: 'm' }, Claw: { pt: 'Garra', g: 'f' }, Jaw: { pt: 'Mandíbula', g: 'f' },
  Elbow: { pt: 'Cotovelo', g: 'm' }, Liver: { pt: 'Fígado', g: 'm' }, Cheese: { pt: 'Queijo', g: 'm' }, Potato: { pt: 'Batata', g: 'f' },
  Pole: { pt: 'Vara', g: 'f' }, Tour: { pt: 'Passeio', g: 'm' }, Walk: { pt: 'Passeio', g: 'm' }, Wind: { pt: 'Vento', g: 'm' },
  Winter: { pt: 'Inverno', g: 'm' }, Toilet: { pt: 'Privada', g: 'f' }, Canal: { pt: 'Canal', g: 'm' }, Cave: { pt: 'Caverna', g: 'f' },
  Beach: { pt: 'Praia', g: 'f' }, Meadow: { pt: 'Prado', g: 'm' }, Mafia: { pt: 'Máfia', g: 'f' }, Cavalry: { pt: 'Cavalaria', g: 'f' },
  Sodium: { pt: 'Sódio', g: 'm' }, Plasma: { pt: 'Plasma', g: 'm' }, Apocalypse: { pt: 'Apocalipse', g: 'm' }, Millennium: { pt: 'Milênio', g: 'm' },
  Halloween: { pt: 'Halloween', g: 'm' }, Fantasy: { pt: 'Fantasia', g: 'f' }, Siesta: { pt: 'Sesta', g: 'f' }, Gossip: { pt: 'Fofoca', g: 'f' }, Brick: { pt: 'Tijolo', g: 'm' },
  Corkscrew: { pt: 'Saca-rolhas', g: 'm' }, Bayonet: { pt: 'Baioneta', g: 'f' }, Banker: { pt: 'Banqueiro', g: 'm' }, Boor: { pt: 'Grosseirão', g: 'm' },
  Doll: { pt: 'Boneca', g: 'f' }, Ark: { pt: 'Arca', g: 'f' }, Fort: { pt: 'Forte', g: 'm' },
  // Pieces
  Pawn: { pt: 'Peão', g: 'm' }, Pawns: { pt: 'Peões', g: 'm', pl: true }, Knight: { pt: 'Cavalo', g: 'm' }, Knights: { pt: 'Cavalos', g: 'm', pl: true },
  Bishop: { pt: 'Bispo', g: 'm' }, Bishops: { pt: 'Bispos', g: 'm', pl: true }, Rook: { pt: 'Torre', g: 'f' }, Rooks: { pt: 'Torres', g: 'f', pl: true },
  Queen: { pt: 'Dama', g: 'f' }, King: { pt: 'Rei', g: 'm' }, Beginner: { pt: 'Iniciante', g: 'm' }, Fool: { pt: 'Louco', g: 'm' },
  // Animals and creatures
  Dragon: { pt: 'Dragão', g: 'm' }, Hedgehog: { pt: 'Ouriço', g: 'm' }, Hippopotamus: { pt: 'Hipopótamo', g: 'm' }, Rat: { pt: 'Rato', g: 'm' },
  Crab: { pt: 'Caranguejo', g: 'm' }, Snake: { pt: 'Serpente', g: 'f' }, Cobra: { pt: 'Naja', g: 'f' }, Wolf: { pt: 'Lobo', g: 'm' },
  Elephant: { pt: 'Elefante', g: 'm' }, Fox: { pt: 'Raposa', g: 'f' }, Lion: { pt: 'Leão', g: 'm' }, Kangaroo: { pt: 'Canguru', g: 'm' },
  Orangutan: { pt: 'Orangotango', g: 'm' }, Pterodactyl: { pt: 'Pterodáctilo', g: 'm' }, Walrus: { pt: 'Morsa', g: 'f' }, Whale: { pt: 'Baleia', g: 'f' },
  Penguin: { pt: 'Pinguim', g: 'm' }, Hawk: { pt: 'Gavião', g: 'm' }, Falcon: { pt: 'Falcão', g: 'm' }, Vulture: { pt: 'Abutre', g: 'm' },
  Woodchuck: { pt: 'Marmota', g: 'f' }, Crocodile: { pt: 'Crocodilo', g: 'm' }, Lizard: { pt: 'Lagarto', g: 'm' }, Duck: { pt: 'Pato', g: 'm' },
  Squirrel: { pt: 'Esquilo', g: 'm' }, Mongoose: { pt: 'Mangusto', g: 'm' }, Unicorn: { pt: 'Unicórnio', g: 'm' }, Giraffe: { pt: 'Girafa', g: 'f' },
  Monster: { pt: 'Monstro', g: 'm' }, Tortoise: { pt: 'Tartaruga', g: 'f' }, Snail: { pt: 'Caracol', g: 'm' }, Lobster: { pt: 'Lagosta', g: 'f' },
  Wasp: { pt: 'Vespa', g: 'f' }, Mosquito: { pt: 'Mosquito', g: 'm' }, Porcupine: { pt: 'Porco-espinho', g: 'm' }, Gibbon: { pt: 'Gibão', g: 'm' },
  Chameleon: { pt: 'Camaleão', g: 'm' }, Monkey: { pt: 'Macaco', g: 'm' }, Dog: { pt: 'Cachorro', g: 'm' }, Lamb: { pt: 'Cordeiro', g: 'm' },
  Kingfisher: { pt: 'Martim-pescador', g: 'm' }, Cormorant: { pt: 'Corvo-marinho', g: 'm' }, Nightingale: { pt: 'Rouxinol', g: 'm' },
  Horsefly: { pt: 'Mutuca', g: 'f' }, Mustang: { pt: 'Mustangue', g: 'm' }, Dodo: { pt: 'Dodô', g: 'm' }, Goblin: { pt: 'Duende', g: 'm' },
  Raptor: { pt: 'Raptor', g: 'm' }, Scorpion: { pt: 'Escorpião', g: 'm' }, Lemming: { pt: 'Lêmingue', g: 'm' },
};
/** Places and a few names with a usual Portuguese spelling. */
const PLACE: Record<string, string> = {
  London: 'Londres', Moscow: 'Moscou', Berlin: 'Berlim', Budapest: 'Budapeste', Prague: 'Praga', Warsaw: 'Varsóvia', Vienna: 'Viena', Leningrad: 'Leningrado',
  Copenhagen: 'Copenhague', Stockholm: 'Estocolmo', Cologne: 'Colônia', Venice: 'Veneza', Lisbon: 'Lisboa', Seville: 'Sevilha',
  Saragossa: 'Saragoça', Brussels: 'Bruxelas', Belgrade: 'Belgrado', Edinburgh: 'Edimburgo', Munich: 'Munique', Cracow: 'Cracóvia',
  Nürnberg: 'Nuremberg', Amsterdam: 'Amsterdã', Zurich: 'Zurique', Lopez: 'López', Netherlands: 'Holanda', England: 'Inglaterra', Haiti: 'Haiti',
  Napoleon: 'Napoleão', Pyrenees: 'Pireneus', Everglades: 'Everglades', Omega: 'Ômega', 'Anti-Sicilians': 'Anti-Sicilianas',
};
/** Several words read as one name. */
const MULTI: Record<string, string> = {
  'Grand Prix': 'Grand Prix', 'Cambridge Springs': 'Cambridge Springs', 'Monte Carlo': 'Monte Carlo', 'Buenos Aires': 'Buenos Aires',
  'Rio de Janeiro': 'Rio de Janeiro', 'St. Petersburg': 'São Petersburgo', 'San Francisco': 'São Francisco', 'New York': 'Nova York',
  'Giuoco Piano': 'Giuoco Piano', 'Giuoco Pianissimo': 'Giuoco Pianissimo', 'Wing Gambit': 'Gambito da Ala',
  "Fool's Mate": 'Mate do Louco', 'Fool’s Mate': 'Mate do Louco', "Scholar's Mate": 'Mate do Pastor', 'Scholar’s Mate': 'Mate do Pastor',
  "Legal's Mate": 'Mate de Legal', 'Legal’s Mate': 'Mate de Legal', 'Open Games': 'Partidas Abertas', 'Semi-Open Games': 'Partidas Semiabertas',
  'Closed Games': 'Partidas Fechadas', 'Ruy Lopez': 'Ruy López', 'Santa Maria': 'Santa Maria', 'Van der': 'Van der', 'Van Geet': 'Van Geet',
  'Main Line': 'Linha Principal', 'Fried Liver': 'Fried Liver', 'Alien Gambit': 'Gambito Alien',
};
/** Several words read as one noun ("Variante do Peão Envenenado"). */
const MULTI_NOUN: Record<string, Noun> = {
  'Poisoned Pawn': { pt: 'Peão Envenenado', g: 'm' }, 'Fried Fox': { pt: 'Raposa Frita', g: 'f' }, 'Fried Liver': { pt: 'Fígado Frito', g: 'm' }, 'Fishing Pole': { pt: 'Vara de Pescar', g: 'f' },
  "Noah's Ark": { pt: 'Arca de Noé', g: 'f' }, 'Noah’s Ark': { pt: 'Arca de Noé', g: 'f' },
  "Monkey's Bum": { pt: 'Bumbum do Macaco', g: 'm' }, 'Monkey’s Bum': { pt: 'Bumbum do Macaco', g: 'm' },
};
/** Several words read as one head noun. */
const MULTI_HEAD: Record<string, Noun> = { 'Move Order': { pt: 'Ordem de Lances', g: 'f' }, 'Pawn Structure': { pt: 'Estrutura de Peões', g: 'f' } };
const NUM: Record<string, [string, string]> = { Two: ['Dois', 'Duas'], Three: ['Três', 'Três'], Four: ['Quatro', 'Quatro'], Six: ['Seis', 'Seis'] };
const PREFIX = /^(Anti|Semi|Neo|Pseudo|Ultra|Hyper|Nimzo|Bogo|Anglo|Franco|Double|Pseudo)-(.+)$/;

const art = (n: Noun) => (n.g === 'm' ? (n.pl ? 'dos' : 'do') : n.pl ? 'das' : 'da');
const gi = (g: G) => (g === 'm' ? 0 : 1);
const stripPoss = (w: string) => w.replace(/(['’]s|['’])$/, '');

type Tok =
  | { k: 'name'; s: string }
  | { k: 'adj'; f: [string, string] }
  | { k: 'post'; f: [string, string] }
  | { k: 'nat'; f: [string, string] }
  | { k: 'noun'; n: Noun }
  | { k: 'head'; n: Noun }
  | { k: 'fixed'; s: string };

/** Adjective-like word, including prefixed forms ("Semi-Slav", "Nimzo-Indian"). */
function adjForms(w: string): { k: 'adj' | 'nat' | 'post'; f: [string, string] } | null {
  if (NAT[w]) return { k: 'nat', f: NAT[w] };
  if (ADJ[w]) return { k: 'adj', f: ADJ[w] };
  if (POST[w]) return { k: 'post', f: POST[w] };
  const m = w.match(PREFIX);
  if (m) {
    const inner = adjForms(m[2]);
    const pre = NAT[m[1]] ? NAT[m[1]][0] : m[1];
    if (inner) return { k: inner.k, f: [`${pre}-${inner.f[0]}`, `${pre}-${inner.f[1]}`] };
  }
  return null;
}

function classify(words: string[]): Tok[] {
  const out: Tok[] = [];
  for (let i = 0; i < words.length; i++) {
    const w = words[i];
    const two = `${w} ${words[i + 1] ?? ''}`, three = `${two} ${words[i + 2] ?? ''}`;
    if (MULTI[three]) { out.push({ k: 'fixed', s: MULTI[three] }); i += 2; continue; }
    if (MULTI_HEAD[two]) { out.push({ k: 'head', n: MULTI_HEAD[two] }); i += 1; continue; }
    if (MULTI_NOUN[two]) { out.push({ k: 'noun', n: MULTI_NOUN[two] }); i += 1; continue; }
    if (MULTI[two]) { out.push({ k: 'fixed', s: MULTI[two] }); i += 1; continue; }
    // "Four Knights" → "Quatro Cavalos"
    if (NUM[w] && NOUN[words[i + 1]]) {
      const n = NOUN[words[i + 1]];
      out.push({ k: 'noun', n: { ...n, pt: `${NUM[w][gi(n.g)]} ${n.pt}`, pl: true } });
      i += 1; continue;
    }
    if (HEADS[w]) { out.push({ k: 'head', n: HEADS[w] }); continue; }
    const a = adjForms(w);
    if (a) { out.push(a); continue; }
    const base = stripPoss(w);
    if (NOUN[base]) { out.push({ k: 'noun', n: NOUN[base] }); continue; }
    out.push({ k: 'name', s: PLACE[base] ?? base });
  }
  return out;
}

/** One phrase without separators, e.g. "Queen's Gambit Declined". */
function phrase(s: string): string {
  const words = s.split(' ').filter(Boolean);
  if (!words.length) return s;
  let lead = '';
  if (words[0] === 'The') { words.shift(); lead = 'the'; }
  if (words[0] === 'Against' && words[1] === 'the') {
    const rest = phrase(words.slice(2).join(' '));
    return `Contra ${genderOf(words.slice(2)) === 'm' ? 'o' : 'a'} ${rest}`;
  }
  if (words[0] === 'Against' && words.length > 1) {
    const restStr = words.slice(1).join(' ');
    return `Contra ${isMoves(restStr) ? restStr : phrase(restStr)}`;
  }
  const toks = classify(words);
  // The head is the last head noun; a head before it ("Paulsen Attack Variation") becomes a "do X" phrase.
  let h = -1;
  toks.forEach((t, i) => { if (t.k === 'head') h = i; });
  let head: Noun | null = h >= 0 ? (toks[h] as { n: Noun }).n : null;
  let pre = h >= 0 ? toks.slice(0, h) : toks;
  const post = h >= 0 ? toks.slice(h + 1) : [];
  const sub: string[] = [];
  const inner = pre.findIndex((t) => t.k === 'head');
  if (head && inner >= 0) {
    const innerNoun = (pre[inner] as { n: Noun }).n;
    sub.push(`${art(innerNoun)} ${phrase(words.slice(0, inner + 1).join(' '))}`);
    pre = pre.slice(inner + 1);
  }
  let headText = head?.pt ?? '';
  // No head word: a nationality ("Sicilian Najdorf") or the last noun ("Accelerated Dragon") stands in.
  if (!head) {
    const ni = pre.findIndex((t) => t.k === 'nat');
    const nouns = pre.map((t, i) => (t.k === 'noun' ? i : -1)).filter((i) => i >= 0);
    if (ni >= 0) {
      head = { pt: (pre[ni] as { f: [string, string] }).f[1], g: 'f' };
      headText = head.pt; pre = pre.filter((_, i) => i !== ni);
    } else if (nouns.length && pre.some((t) => t.k === 'adj' || t.k === 'nat' || t.k === 'post' || nouns.length > 1)) {
      const li = nouns[nouns.length - 1];
      head = (pre[li] as { n: Noun }).n; headText = head.pt; pre = pre.filter((_, i) => i !== li);
    }
  }
  const g = head?.g ?? 'f';
  const pl = (a: string) => (!head?.pl || a.startsWith('d') ? a : a.endsWith('l') ? `${a.slice(0, -1)}is` : /[aeiouáéíóú]$/.test(a) ? `${a}s` : `${a}es`);
  const names = pre.filter((t) => t.k === 'name' || t.k === 'fixed').map((t) => (t as { s: string }).s);
  const nats = pre.filter((t) => t.k === 'nat').map((t) => pl((t as { f: [string, string] }).f[gi(g)]));
  const adjs = pre.filter((t) => t.k === 'adj').map((t) => pl((t as { f: [string, string] }).f[gi(g)]));
  const nounToks = pre.filter((t) => t.k === 'noun').map((t) => (t as { n: Noun }).n);
  // Without a head, plain nouns keep their own article-less form ("Quatro Cavalos").
  const nouns = head ? nounToks.reverse().map((n) => `${art(n)} ${n.pt}`) : nounToks.map((n) => n.pt);
  const posts = [...pre, ...post].filter((t) => t.k === 'post' || (t.k === 'adj' && post.includes(t)))
    .map((t) => pl((t as { f: [string, string] }).f[gi(g)]));
  const tailNames = post.filter((t) => t.k === 'name' || t.k === 'fixed').map((t) => (t as { s: string }).s);
  const parts = [headText, ...names, ...nats, ...adjs, ...sub, ...nouns, ...posts, ...tailNames].filter(Boolean);
  let out = parts.join(' ');
  if (lead) out = `${g === 'm' ? (head?.pl ? 'Os' : 'O') : head?.pl ? 'As' : 'A'} ${out}`;
  return out;
}

function genderOf(words: string[]): G {
  const toks = classify(words);
  const h = [...toks].reverse().find((t) => t.k === 'head') as { n: Noun } | undefined;
  if (h) return h.n.g;
  if (toks.some((t) => t.k === 'nat')) return 'f';
  const n = [...toks].reverse().find((t) => t.k === 'noun') as { n: Noun } | undefined;
  return n?.n.g ?? (words.includes('London') || words.includes('Jobava') ? 'm' : 'f');
}

/** A move token or move list ("2...Nc6", "4.a3", "e3") is left alone. */
const MOVE = /^(\.*\d*\.*[KQRBN]?[a-h]?[1-8]?x?[a-h][1-8](=[QRBN])?[+#]?|O-O(-O)?[+#]?|\.\.)$/;
const isMoves = (s: string) => s.trim().split(/\s+/).every((w) => MOVE.test(w));

function segment(s: string): string {
  const t = s.trim();
  if (!t) return s;
  const lead = s.match(/^\s*/)![0], trail = s.match(/\s*$/)![0];
  // "with e3", "1.d4 and 2.c4"
  const out = t.split(/(?:^| )(with|and)(?: |$)/).map((p, i) => (i % 2 ? (p === 'with' ? 'com' : 'e') : !p || isMoves(p) ? p : phrase(p)))
    .filter((p, i, a) => p || i === 0 || i === a.length - 1).join(' ').trim();
  return lead + out + trail;
}

function translate(name: string): string {
  if (MULTI[name]) return MULTI[name];
  // Split on ": ", ", " and " · ", keeping the separators.
  return name.split(/(:\s|,\s|\s·\s)/).map((p, i) => (i % 2 ? p : segment(p))).join('');
}

const cache = new Map<string, string>();

/** Opening or line name in the current language. Custom names the player typed come back unchanged when nothing matches. */
export function openingName(name: string): string {
  if (lang !== 'pt' || !name) return name;
  let v = cache.get(name);
  if (v === undefined) { v = translate(name); cache.set(name, v); }
  return v;
}

/** For tests and the build: translate without checking the language. */
export const openingNamePt = translate;
