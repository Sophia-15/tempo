import { Chess } from 'chess.js';
import { COURSES } from '../src/content/courses';
import { TRAP_LINES } from '../src/content/traps';
let bad = 0;
for (const c of COURSES) for (const [i, p] of c.pages.entries()) {
  try {
    const ch = new Chess(p.fen);
    for (const m of p.task?.moves ?? []) ch.move(m);
    const last = p.task?.moves.at(-1) ?? '';
    if (last.includes('#') && !ch.isCheckmate()) throw new Error('not mate');
  } catch (e) { bad++; console.log('BAD', c.id, i, String(e)); }
}
for (const l of TRAP_LINES) { try { const ch = new Chess(); for (const m of l.moves) ch.move(m); } catch (e) { bad++; console.log('BAD trap', l.name, String(e)); } }
console.log('done, bad =', bad);
import { SCENARIOS } from '../src/content/scenarios';
import { OPENINGS } from '../src/content/openings';
let bad2 = 0;
for (const s of SCENARIOS) {
  try {
    const ch = new Chess(s.fen);
    for (const m of s.solution) ch.move(m);
    const last = s.solution.at(-1)!;
    if (last.includes('#') && !ch.isCheckmate()) throw new Error('not mate');
    if (s.id === 'stalemate' && !ch.isStalemate()) throw new Error('not stalemate');
  } catch (e) { bad2++; console.log('BAD scenario', s.id, String(e)); }
}
for (const o of OPENINGS) for (const l of o.lines) { try { const ch = new Chess(); for (const m of l.moves.split(' ')) ch.move(m); } catch (e) { bad2++; console.log('BAD line', l.id, String(e)); } }
console.log('scenarios/openings bad =', bad2);
// Built repertoires: every line legal, and one repertoire move per position on the player's turn
import { readFileSync } from 'fs';
const built = JSON.parse(readFileSync('public/openings/repertoires.json', 'utf8')) as { repertoires: { id: string; side: 'w' | 'b'; lines: { id: string; moves: string }[] }[] };
let bad3 = 0;
for (const r of built.repertoires) {
  const mine = new Map<string, string>();
  for (const l of r.lines) {
    try {
      const ch = new Chess();
      for (const m of l.moves.split(' ')) {
        const k = ch.fen().split(' ').slice(0, 4).join(' ');
        const turn = ch.turn();
        const mv = ch.move(m);
        if (turn === r.side) { const p = mine.get(k); if (p && p !== mv.san) throw new Error(`two moves at one position: ${p} / ${mv.san}`); mine.set(k, mv.san); }
      }
    } catch (e) { bad3++; console.log('BAD repertoire line', r.id, l.id, String(e)); }
  }
}
console.log('repertoires bad =', bad3);
