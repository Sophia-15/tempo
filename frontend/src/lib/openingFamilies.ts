import { lang } from './i18n';
import { openingName } from './openingNames';
import { baseRepId, isTheoryId, theoryRepId, type Repertoire } from './repertoire';

interface FamilySpec {
  id: string;
  name: string;
  side: 'w' | 'b';
  key: string;
  members: { id: string; en: string; pt: string }[];
}

/**
 * Curated opening families (same side only). Each member stays an independent
 * single-move-per-position Repertoire tree for FSRS/Arena/Trainer validation,
 * while appearing grouped under one parent opening card with variation tabs inside.
 */
const FAMILIES: FamilySpec[] = [
  // ---- White ----
  {
    id: 'fam-italian-w', name: 'Italian Game', side: 'w', key: 'e4 e5 Nf3 Nc6 Bc4',
    members: [
      { id: 'italian', en: 'Classical & Two Knights', pt: 'Clássica e Dois Cavalos' },
      { id: 'evans', en: 'Evans Gambit', pt: 'Gambito Evans' },
      { id: 'fried-liver', en: 'Fried Liver Attack (6.Nxf7)', pt: 'Ataque Fried Liver (6.Nxf7)' },
      { id: 'nakhmanson-gambit', en: 'Nakhmanson Gambit (6.Nc3)', pt: 'Gambito Nakhmanson (6.Nc3)' },
      { id: 'vs-rousseau-gambit', en: 'Against the Rousseau (3...f5)', pt: 'Contra o Rousseau (3...f5)' },
    ],
  },
  {
    id: 'fam-kings-knight-w', name: 'King’s Knight Opening', side: 'w', key: 'e4 e5 Nf3',
    members: [
      { id: 'kings-knight', en: 'Main Lines', pt: 'Linhas Principais' },
      { id: 'vs-stafford-gambit', en: 'Against the Stafford Gambit', pt: 'Contra o Gambito Stafford' },
    ],
  },
  {
    id: 'fam-four-knights-w', name: 'Four Knights Game', side: 'w', key: 'e4 e5 Nf3 Nc6 Nc3 Nf6',
    members: [
      { id: 'spanish-four-knights', en: 'Spanish (4.Bb5)', pt: 'Espanhola (4.Bb5)' },
      { id: 'four-knights-a3', en: '4.a3 Variation', pt: 'Variante 4.a3' },
      { id: 'halloween-gambit', en: 'Halloween Gambit (4.Nxe5)', pt: 'Gambito Halloween (4.Nxe5)' },
    ],
  },
  {
    id: 'fam-vienna-w', name: 'Vienna Game', side: 'w', key: 'e4 e5 Nc3',
    members: [
      { id: 'vienna-game', en: 'Main Line (3.Bc4)', pt: 'Linha Principal (3.Bc4)' },
      { id: 'vienna-gambit', en: 'Vienna Gambit (3.f4)', pt: 'Gambito Vienense (3.f4)' },
    ],
  },
  {
    id: 'fam-scotch-w', name: 'Scotch Game', side: 'w', key: 'e4 e5 Nf3 Nc6 d4 exd4',
    members: [
      { id: 'scotch', en: 'Classical (4.Nxd4)', pt: 'Clássica (4.Nxd4)' },
      { id: 'scotch-gambit', en: 'Scotch Gambit (4.Bc4)', pt: 'Gambito Escocês (4.Bc4)' },
    ],
  },
  {
    id: 'fam-center-w', name: 'Center Game & Gambits', side: 'w', key: 'e4 e5 d4 exd4',
    members: [
      { id: 'center-game', en: 'Center Game (3.Qxd4)', pt: 'Partida do Centro (3.Qxd4)' },
      { id: 'danish-gambit', en: 'Danish Gambit (4.Bc4)', pt: 'Gambito Dinamarquês (4.Bc4)' },
      { id: 'goring', en: 'Göring Gambit (4.Nxc3)', pt: 'Gambito Göring (4.Nxc3)' },
    ],
  },
  {
    id: 'fam-vs-sicilian-w', name: 'Against the Sicilian', side: 'w', key: 'e4 c5',
    members: [
      { id: 'alapin', en: 'Alapin (2.c3)', pt: 'Alapin (2.c3)' },
      { id: 'smith-morra', en: 'Smith-Morra Gambit', pt: 'Gambito Smith-Morra' },
      { id: 'grand-prix', en: 'Grand Prix Attack', pt: 'Ataque Grand Prix' },
      { id: 'rossolimo', en: 'Rossolimo (3.Bb5)', pt: 'Rossolimo (3.Bb5)' },
      { id: 'moscow', en: 'Moscow (3.Bb5+)', pt: 'Moscou (3.Bb5+)' },
      { id: 'sicilian-snyder', en: 'Snyder (2.b3)', pt: 'Snyder (2.b3)' },
    ],
  },
  {
    id: 'fam-vs-caro-kann-w', name: 'Against the Caro-Kann', side: 'w', key: 'e4 c6',
    members: [
      { id: 'vs-caro-kann', en: 'Advance (3.e5)', pt: 'Avanço (3.e5)' },
      { id: 'exchange-caro-kann', en: 'Exchange (3.exd5)', pt: 'Troca (3.exd5)' },
      { id: 'caro-kann-fantasy', en: 'Fantasy (3.f3)', pt: 'Fantasia (3.f3)' },
      { id: 'hillbilly-attack', en: 'Hillbilly (2.Bc4)', pt: 'Hillbilly (2.Bc4)' },
      { id: 'alien-gambit', en: 'Alien Gambit (6.Nxf7)', pt: 'Gambito Alien (6.Nxf7)' },
      { id: 'martian-gambit', en: 'Martian Gambit (7.Ne6)', pt: 'Gambito Marciano (7.Ne6)' },
    ],
  },
  {
    id: 'fam-vs-scandinavian-w', name: 'Against the Scandinavian', side: 'w', key: 'e4 d5',
    members: [
      { id: 'vs-scandinavian', en: 'Main Line (2.exd5)', pt: 'Linha Principal (2.exd5)' },
      { id: 'tennison-gambit', en: 'Tennison Gambit (2.Nf3)', pt: 'Gambito Tennison (2.Nf3)' },
    ],
  },
  {
    id: 'fam-vs-french-w', name: 'Against the French', side: 'w', key: 'e4 e6',
    members: [
      { id: 'vs-french', en: 'Classical (3.Nc3)', pt: 'Clássica (3.Nc3)' },
      { id: 'french-b3', en: '2.b3 System', pt: 'Sistema 2.b3' },
    ],
  },
  {
    id: 'fam-london-w', name: 'London System', side: 'w', key: 'd4 d5 Bf4',
    members: [
      { id: 'london', en: 'Classical London', pt: 'Londres Clássico' },
      { id: 'jobava', en: 'Jobava London', pt: 'Jobava Londres' },
    ],
  },

  // ---- Black ----
  {
    id: 'fam-caro-kann-b', name: 'Caro-Kann Defense', side: 'b', key: 'e4 c6',
    members: [
      { id: 'caro-kann', en: 'Modern (3...c5 & 4...Nf6)', pt: 'Moderna (3...c5 e 4...Nf6)' },
      { id: 'caro-kann-classical', en: 'Classical (3...Bf5 & 4...Bf5)', pt: 'Clássica (3...Bf5 e 4...Bf5)' },
      { id: 'vs-alien-gambit', en: 'Against the Alien Gambit', pt: 'Contra o Gambito Alien' },
      { id: 'vs-martian-gambit', en: 'Against the Martian Gambit', pt: 'Contra o Gambito Marciano' },
    ],
  },
  {
    id: 'fam-sicilian-b', name: 'Sicilian Defense', side: 'b', key: 'e4 c5',
    members: [
      { id: 'sicilian-four-knights', en: 'Four Knights', pt: 'Quatro Cavalos' },
      { id: 'kan', en: 'Kan', pt: 'Kan' },
      { id: 'sicilian-dragon', en: 'Dragon', pt: 'Dragão' },
      { id: 'kalashnikov', en: 'Kalashnikov', pt: 'Kalashnikov' },
      { id: 'okelly', en: 'O’Kelly', pt: 'O’Kelly' },
      { id: 'najdorf', en: 'Najdorf', pt: 'Najdorf' },
      { id: 'anti-sicilians-black', en: 'Against Anti-Sicilians', pt: 'Contra Anti-Sicilianas' },
    ],
  },
  {
    id: 'fam-scandinavian-b', name: 'Scandinavian Defense', side: 'b', key: 'e4 d5 exd5',
    members: [
      { id: 'scandinavian', en: '3...Qd6', pt: '3...Qd6' },
      { id: 'scandinavian-qa5', en: '3...Qa5', pt: '3...Qa5' },
      { id: 'portuguese-gambit', en: 'Portuguese Gambit (2...Nf6)', pt: 'Gambito Português (2...Nf6)' },
      { id: 'vs-tennison-gambit', en: 'Against the Tennison Gambit', pt: 'Contra o Gambito Tennison' },
    ],
  },
  {
    id: 'fam-e5-b', name: 'Open Games: 1...e5', side: 'b', key: 'e4 e5',
    members: [
      { id: 'e5', en: 'Main Repertoire', pt: 'Repertório Principal' },
      { id: 'vs-fried-liver', en: 'Against the Fried Liver (5...Na5)', pt: 'Contra o Fried Liver (5...Na5)' },
      { id: 'traxler', en: 'Traxler Counterattack', pt: 'Contra-ataque Traxler' },
      { id: 'stafford-gambit', en: 'Stafford Gambit (3...Nc6)', pt: 'Gambito Stafford (3...Nc6)' },
      { id: 'rousseau-gambit', en: 'Rousseau Gambit (3...f5)', pt: 'Gambito Rousseau (3...f5)' },
      { id: 'vs-halloween-gambit', en: 'Against the Halloween Gambit', pt: 'Contra o Gambito Halloween' },
      { id: 'vs-nakhmanson-gambit', en: 'Against the Nakhmanson Gambit', pt: 'Contra o Gambito Nakhmanson' },
      { id: 'jaenisch-gambit', en: 'Schliemann (vs Ruy Lopez)', pt: 'Schliemann (contra Ruy López)' },
      { id: 'vs-vienna', en: 'Against the Vienna', pt: 'Contra a Vienense' },
    ],
  },
  {
    id: 'fam-qgd-b', name: 'Queen’s Gambit Declined', side: 'b', key: 'd4 d5 c4 e6',
    members: [
      { id: 'qgd', en: 'Orthodox', pt: 'Ortodoxa' },
      { id: 'qgd-janowski', en: 'Janowski (3...a6)', pt: 'Janowski (3...a6)' },
      { id: 'tarrasch', en: 'Tarrasch (3...c5)', pt: 'Tarrasch (3...c5)' },
    ],
  },
  {
    id: 'fam-benoni-b', name: 'Benoni Defense', side: 'b', key: 'd4 Nf6 c4 c5 d5',
    members: [
      { id: 'benoni', en: 'Modern Benoni', pt: 'Benoni Moderna' },
      { id: 'benko-gambit', en: 'Benko Gambit (3...b5)', pt: 'Gambito Benko (3...b5)' },
      { id: 'czech-benoni', en: 'Czech Benoni', pt: 'Benoni Tcheca' },
    ],
  },
  {
    id: 'fam-dutch-b', name: 'Dutch Defense', side: 'b', key: 'd4 f5',
    members: [
      { id: 'stonewall-dutch', en: 'Stonewall', pt: 'Stonewall' },
      { id: 'leningrad-dutch', en: 'Leningrad', pt: 'Leningrado' },
      { id: 'dutch-sidelines', en: 'Sidelines', pt: 'Linhas Secundárias' },
    ],
  },
  {
    id: 'fam-vs-d4-b', name: 'Against 1.d4 Sidelines', side: 'b', key: 'd4 d5',
    members: [
      { id: 'vs-london', en: 'Against the London (1...Nf6)', pt: 'Contra o Londres (1...Nf6)' },
      { id: 'vs-d4-sidelines', en: '1...d5 Systems', pt: 'Sistemas com 1...d5' },
    ],
  },
];

const PT_FAMILY_OVERRIDES: Record<string, string> = {
  'Center Game & Gambits': 'Partida do Centro e Gambitos',
  'Against the Sicilian': 'Contra a Siciliana',
  'Against the Scandinavian': 'Contra a Escandinava',
  'Against 1.d4 Sidelines': 'Contra 1.d4 (Linhas Secundárias)',
  'Caro-Kann Defense': 'Defesa Caro-Kann',
  'Four Knights Game': 'Partida dos Quatro Cavalos',
};

function familyTitle(name: string): string {
  if (lang === 'pt' && PT_FAMILY_OVERRIDES[name]) return PT_FAMILY_OVERRIDES[name];
  return openingName(name);
}

export interface OpeningVariant {
  label: string;
  rep: Repertoire;
  theory?: Repertoire;
}

export interface OpeningGroup {
  id: string;
  name: string;
  side: 'w' | 'b';
  tint: string;
  key: string;
  variants: OpeningVariant[];
}

export function groupRepertoires(reps: Repertoire[]): OpeningGroup[] {
  const byId = new Map(reps.map((r) => [r.id, r]));
  const claimed = new Set<string>();
  const groups: OpeningGroup[] = [];

  for (const fam of FAMILIES) {
    const variants: OpeningVariant[] = [];
    for (const m of fam.members) {
      const rep = byId.get(m.id);
      if (!rep) continue;
      const theory = byId.get(theoryRepId(m.id));
      claimed.add(rep.id);
      if (theory) claimed.add(theory.id);
      variants.push({ label: lang === 'pt' ? m.pt : m.en, rep, theory });
    }
    if (!variants.length) continue;
    groups.push({
      id: fam.id,
      name: familyTitle(fam.name),
      side: fam.side,
      tint: variants[0].rep.tint,
      key: fam.key,
      variants,
    });
  }

  for (const rep of reps) {
    if (claimed.has(rep.id) || isTheoryId(rep.id)) continue;
    const theory = byId.get(theoryRepId(rep.id));
    claimed.add(rep.id);
    if (theory) claimed.add(theory.id);
    groups.push({
      id: rep.id,
      name: rep.name,
      side: rep.side,
      tint: rep.tint,
      key: rep.key,
      variants: [{ label: rep.name, rep, theory }],
    });
  }

  groups.sort((a, b) => (a.side === b.side ? a.name.localeCompare(b.name) : a.side === 'w' ? -1 : 1));
  return groups;
}

export function findGroupFor(groups: OpeningGroup[], repId: string): OpeningGroup | undefined {
  const base = baseRepId(repId);
  return groups.find((g) => g.variants.some((v) => v.rep.id === base));
}
