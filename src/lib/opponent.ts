// Who sat on each side of a stored game: a Tempo character, or the names from an imported PGN.
import type { Game, Player } from './types';
import { characterById } from '../content/characters';

export interface Side { name: string; first: string; avatar?: string; initial: string; rating?: number; sub?: string }

export function opponentOf(g: Game): Side {
  if (g.imported) {
    const w = g.playerColor === 'b';
    const name = w ? g.imported.white : g.imported.black;
    return { name, first: name, initial: name[0]?.toUpperCase() ?? '?', rating: w ? g.imported.whiteElo : g.imported.blackElo, sub: g.imported.site };
  }
  const c = characterById(g.opponentId);
  return { name: c.name, first: c.first, avatar: c.avatar, initial: c.first[0], rating: c.rating };
}

export function meOf(g: Game, player: Player, you: string): Side {
  if (g.imported) {
    const name = g.playerColor === 'w' ? g.imported.white : g.imported.black;
    return { name, first: name, initial: name[0]?.toUpperCase() ?? '?', rating: g.playerColor === 'w' ? g.imported.whiteElo : g.imported.blackElo };
  }
  const name = player.name || you;
  return { name, first: name, initial: name[0]?.toUpperCase() ?? 'Y', rating: g.ratingAfter ?? player.rapid.value };
}
