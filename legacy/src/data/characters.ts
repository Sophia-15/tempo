import type { EngineDifficulty } from '../types/chess';

export interface Character {
  id: string;
  first: string;
  name: string;
  rating: number;
  level: string;
  img: string;
  /** Soft tint behind the character (cards, bubbles). */
  bg: string;
  /** Strong accent used for the level label. */
  ink: string;
  quote: string;
  style: string;
  /** Share of moves picked at random instead of by the engine (0..1). */
  randomness: number;
  engine: EngineDifficulty;
}

export const CHARACTERS: Character[] = [
  { id: 'pip', first: 'Pip', name: 'Pip the Chick', rating: 250, level: 'New to chess', img: '/characters/chick.svg', bg: '#D7EEF8', ink: '#2B7FA3', quote: 'I just learned how the horsey moves!', style: 'Moves pieces at random and celebrates every capture.', randomness: 0.6, engine: 'club' },
  { id: 'mo', first: 'Mo', name: 'Mo the Frog', rating: 400, level: 'Beginner', img: '/characters/frog.svg', bg: '#FFEBC6', ink: '#A86A00', quote: 'Ooh, a free pawn? Ribbit!', style: 'Grabs anything hanging, even when it’s poisoned.', randomness: 0.45, engine: 'club' },
  { id: 'biscuit', first: 'Biscuit', name: 'Biscuit the Pug', rating: 600, level: 'Novice', img: '/characters/pug.svg', bg: '#DDE8FF', ink: '#2340A8', quote: 'My queen goes everywhere with me.', style: 'Brings the queen out early and chases your king.', randomness: 0.3, engine: 'club' },
  { id: 'juniper', first: 'Juniper', name: 'Juniper the Fox', rating: 900, level: 'Intermediate', img: '/characters/fox.svg', bg: '#EDE3FF', ink: '#6A3FB5', quote: 'Go on, take it. I dare you.', style: 'Loves opening traps and sneaky forks.', randomness: 0.15, engine: 'club' },
  { id: 'rosa', first: 'Rosa', name: 'Rosa the Cat', rating: 1200, level: 'Intermediate II', img: '/characters/cat.svg', bg: '#FFDDE5', ink: '#B0305F', quote: 'Patience, darling. Your weaknesses will wait.', style: 'Slow, elegant squeezes. Rarely blunders.', randomness: 0.05, engine: 'club' },
  { id: 'bruno', first: 'Bruno', name: 'Bruno the Bear', rating: 1600, level: 'Advanced', img: '/characters/bear.svg', bg: '#FFF0C2', ink: '#8A5A00', quote: 'Pawns forward. Kings out. Let’s go!', style: 'All-out attacker who sacrifices for the initiative.', randomness: 0, engine: 'intermediate' },
  { id: 'sable', first: 'Sable', name: 'Sable the Raven', rating: 2000, level: 'Expert', img: '/characters/raven.svg', bg: '#D4F2EE', ink: '#16786F', quote: 'Ah, move fourteen. I know this one.', style: 'Knows every opening twenty moves deep.', randomness: 0, engine: 'advanced' },
  { id: 'sage', first: 'Sage', name: 'Sage the Tortoise', rating: 2400, level: 'Master', img: '/characters/tortoise.svg', bg: '#F6E2D2', ink: '#9A4E1C', quote: 'Slow and steady wins the endgame.', style: 'Grinds out endgames you thought were drawn.', randomness: 0, engine: 'master' },
];

export const COACH = {
  name: 'Otto the Owl',
  first: 'Otto',
  img: '/characters/owl.svg',
  blurb: 'Sits beside you in every game review and lesson. Never says “obviously”.',
};

export const characterById = (id: string) => CHARACTERS.find((c) => c.id === id) ?? CHARACTERS[2];
