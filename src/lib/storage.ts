// Local-first storage in IndexedDB. Everything the UI needs goes through these functions,
// so a remote backend can replace them later.
import { openDB, type IDBPDatabase } from 'idb';
import type { Game, PuzzleAttempt } from './types';

const DB_NAME = 'tempo';
let dbp: Promise<IDBPDatabase> | null = null;

function db() {
  if (!dbp) {
    dbp = openDB(DB_NAME, 1, {
      upgrade(d) {
        d.createObjectStore('kv');
        d.createObjectStore('games', { keyPath: 'id' });
        d.createObjectStore('attempts', { keyPath: 'id', autoIncrement: true });
      },
    });
  }
  return dbp;
}

export async function kvGet<T>(key: string): Promise<T | undefined> {
  return (await db()).get('kv', key) as Promise<T | undefined>;
}
export async function kvSet<T>(key: string, value: T): Promise<void> {
  await (await db()).put('kv', value, key);
}

export async function saveGame(g: Game): Promise<void> {
  await (await db()).put('games', g);
}
export async function getGame(id: string): Promise<Game | undefined> {
  return (await db()).get('games', id);
}
export async function allGames(): Promise<Game[]> {
  const gs = (await (await db()).getAll('games')) as Game[];
  return gs.sort((a, b) => b.playedAt.localeCompare(a.playedAt));
}

export async function addAttempt(a: PuzzleAttempt): Promise<void> {
  await (await db()).add('attempts', a);
}
export async function allAttempts(): Promise<PuzzleAttempt[]> {
  return (await (await db()).getAll('attempts')) as PuzzleAttempt[];
}
