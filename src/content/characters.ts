import type { Character } from '../lib/types';
import { lang } from '../lib/i18n';
import { CHARACTERS_PT, OTTO_PT } from './pt/characters';
import { lift, soft } from '../lib/themeColor';

const BASE: Character[] = [
  {
    id: 'pip', name: 'Pip the Chick', first: 'Pip', rating: 250, level: 'New to chess',
    tint: '#D7EEF8', ink: '#2B7FA3', avatar: '/characters/pip.svg',
    quote: 'I just learned how the horsey moves!',
    style: 'Moves pieces at random and celebrates every capture.',
    bot: { depth: 1, pool: 8, blunder: 0.4, bias: 'captures', temperature: 180 },
    lines: {
      start: ['Hi hi! Is it my turn yet?', 'I brought my lucky feather!', 'Okay! Pieces go forward, right?'],
      capture: ['Yay, I took one!', 'Peep! Got it!', 'Ooh, that one was shiny.'],
      check: ['Check! Did I do that right?', 'Your king is in trouble, I think!'],
      playerBlunder: ['Wait, I can take that? Really?', 'Ooh, is that a present for me?'],
      playerBrilliant: ['Wow. How did you see that?', 'That was so clever!'],
      botLosing: ['Uh oh. My pieces keep vanishing.', 'Is this how chess usually goes?'],
      botWins: ['I won? I WON! Peep peep!', 'Wait, really? Yay!'],
      playerWins: ['Good game! Can we play again?', 'You are really good at this.'],
      draw: ['A tie! Everybody wins!'],
      explainBlunder: ['Whoa, watch out!', 'Uh oh, look closely!'],
      explainSlip: ['Ooh, be careful there!', 'Hmm, I think there was a trickier move!'],
    },
  },
  {
    id: 'mo', name: 'Mo the Frog', first: 'Mo', rating: 400, level: 'Beginner',
    tint: '#FFEBC6', ink: '#A86A00', avatar: '/characters/mo.svg',
    quote: 'Ooh, a free pawn? Ribbit!',
    style: 'Grabs anything hanging, even when it is poisoned.',
    bot: { depth: 2, pool: 6, blunder: 0.25, bias: 'greedy', temperature: 140 },
    lines: {
      start: ['Ribbit! Let us see what is lying around.', 'I am hungry for pawns today.'],
      capture: ['Gulp! Delicious.', 'Ribbit! Mine now.', 'Snack time!'],
      check: ['Check! Hop hop!', 'Your king looks tasty.'],
      playerBlunder: ['A free piece? Do not mind if I do!', 'Ooh, ooh, can I eat that?'],
      playerBrilliant: ['Hey, that piece was bait!', 'Ribbit... that was sneaky.'],
      botLosing: ['My tummy hurts. Too much poison.', 'Maybe I ate too fast.'],
      botWins: ['Ribbit! I ate my way to victory!'],
      playerWins: ['Well played. I will be back, hungrier.'],
      draw: ['A draw? Fine, I will take the leftovers.'],
      explainBlunder: ['Ribbit! Careful with that one!', 'Ooh, big splash!'],
      explainSlip: ['Ribbit... that gives me an opening.', 'Hmm, almost!'],
    },
  },
  {
    id: 'biscuit', name: 'Biscuit the Pug', first: 'Biscuit', rating: 600, level: 'Novice',
    tint: '#DDE8FF', ink: '#2340A8', avatar: '/characters/biscuit.svg',
    quote: 'My queen goes everywhere with me.',
    style: 'Brings the queen out early and chases your king.',
    bot: { depth: 3, pool: 5, blunder: 0.15, bias: 'queen', temperature: 110 },
    lines: {
      start: ['Woof! My queen is ready for walkies.', 'Let us go, queenie!'],
      capture: ['Fetch! Got it.', 'Woof! Good queen.'],
      check: ['Check! My queen found you!', 'Woof woof, check!'],
      playerBlunder: ['Oh, my queen will sniff that out.', 'Is that a treat for me?'],
      playerBrilliant: ['Whoa. My ears just went up.', 'Okay, that was a good trick.'],
      botLosing: ['Maybe my queen went out too early...', 'Whimper.'],
      botWins: ['Good queen! Who is a good queen?'],
      playerWins: ['Good game! You earned a biscuit.'],
      draw: ['A draw. Belly rubs all round.'],
      explainBlunder: ['Woof! Look out for that!', 'Whoa, hold on!'],
      explainSlip: ['Ruff... that one was a bit loose.', 'My nose says there was a stronger move.'],
    },
  },
  {
    id: 'juniper', name: 'Juniper the Fox', first: 'Juniper', rating: 900, level: 'Intermediate',
    tint: '#EDE3FF', ink: '#6A3FB5', avatar: '/characters/juniper.svg',
    quote: 'Go on, take it. I dare you.',
    style: 'Loves opening traps and sneaky forks.',
    bot: { depth: 5, pool: 4, blunder: 0.08, bias: 'traps', temperature: 70 },
    lines: {
      start: ['Shall we? I have a few tricks ready.', 'Watch your step, friend.'],
      capture: ['Thank you kindly.', 'Snap. All mine.'],
      check: ['Check. Did you see that coming?', 'Peekaboo, check.'],
      playerBlunder: ['Oh, you walked right into it.', 'Hehe. That was the trap.'],
      playerBrilliant: ['Ooh. You out-foxed the fox.', 'Clever. I am impressed.'],
      botLosing: ['My tricks are running thin.', 'Hmm, you saw through me.'],
      botWins: ['Caught you. Better luck next time.'],
      playerWins: ['Well done. You dodged every trap.'],
      draw: ['A draw. We are both too clever.'],
      explainBlunder: ['Hehe, walked right into it!', 'Careful, friend.'],
      explainSlip: ['A tiny slip. Look closely.', 'Not quite sharp enough.'],
    },
  },
  {
    id: 'rosa', name: 'Rosa the Cat', first: 'Rosa', rating: 1200, level: 'Intermediate II',
    tint: '#FFDDE5', ink: '#B0305F', avatar: '/characters/rosa.svg',
    quote: 'Patience, darling. Your weaknesses will wait.',
    style: 'Slow, elegant squeezes. Rarely blunders.',
    bot: { depth: 8, pool: 3, blunder: 0.04, bias: 'quiet', temperature: 45 },
    lines: {
      start: ['Shall we begin, darling?', 'Take your time. I always do.'],
      capture: ['Mine, I think.', 'How generous of you.'],
      check: ['Check, darling.', 'Mind your king.'],
      playerBlunder: ['Oh dear. I will take that.', 'Careless, darling.'],
      playerBrilliant: ['Purr. That was rather lovely.', 'Elegant. I approve.'],
      botLosing: ['Hmm. You are better than you look.', 'I may need a nap after this.'],
      botWins: ['Patience always pays, darling.'],
      playerWins: ['Beautifully played. I concede gracefully.'],
      draw: ['A draw. How civilised.'],
      explainBlunder: ['Careless, darling.', 'Oh dear, look at what that allows.'],
      explainSlip: ['A little imprecise, darling.', 'You can do sharper than that.'],
    },
  },
  {
    id: 'bruno', name: 'Bruno the Bear', first: 'Bruno', rating: 1600, level: 'Advanced',
    tint: '#FFF0C2', ink: '#8A5A00', avatar: '/characters/bruno.svg',
    quote: 'Pawns forward. Kings out. Let’s go!',
    style: 'All-out attacker who sacrifices for the initiative.',
    bot: { depth: 10, pool: 3, blunder: 0.02, bias: 'attack', temperature: 35 },
    lines: {
      start: ['Let us go! Pawns forward!', 'Grrr. I smell an attack.'],
      capture: ['Crunch!', 'Out of my way!'],
      check: ['Check! Here I come!', 'Roar! Check!'],
      playerBlunder: ['Ha! The door is open!', 'You left the honey out.'],
      playerBrilliant: ['Whoa. Strong move.', 'Hmph. Respect.'],
      botLosing: ['My attack ran out of steam...', 'Grr. Not my day.'],
      botWins: ['ROAR! That is how you attack!'],
      playerWins: ['Good fight! You held the line.'],
      draw: ['A draw? I wanted more blood. Well played.'],
      explainBlunder: ['Ha! That leaves the door wide open!', 'Whoa, heavy slip!'],
      explainSlip: ['A bit soft! You had more bite.', 'Careful, that hands me the initiative.'],
    },
  },
  {
    id: 'sable', name: 'Sable the Raven', first: 'Sable', rating: 2000, level: 'Expert',
    tint: '#D4F2EE', ink: '#16786F', avatar: '/characters/sable.svg',
    quote: 'Ah, move fourteen. I know this one.',
    style: 'Knows every opening twenty moves deep.',
    bot: { depth: 14, pool: 2, blunder: 0.005, bias: 'book', temperature: 20 },
    lines: {
      start: ['I have read about this game before.', 'Let us see which book you open.'],
      capture: ['As the theory says.', 'Noted.'],
      check: ['Check. Page forty-two.', 'Check, as foretold.'],
      playerBlunder: ['That is not in any book.', 'Caw. An error.'],
      playerBrilliant: ['That move is not in my notes. Impressive.', 'Original. I shall write it down.'],
      botLosing: ['My books did not cover this.', 'Hmm. A new chapter.'],
      botWins: ['Exactly as the books predicted.'],
      playerWins: ['Well played. I shall study this game.'],
      draw: ['A theoretical draw. Fitting.'],
      explainBlunder: ['Caw. A serious oversight.', 'That is not in any book.'],
      explainSlip: ['A slight inaccuracy.', 'More precision was called for.'],
    },
  },
  {
    id: 'sage', name: 'Sage the Tortoise', first: 'Sage', rating: 2400, level: 'Master',
    tint: '#F6E2D2', ink: '#9A4E1C', avatar: '/characters/sage.svg',
    quote: 'Slow and steady wins the endgame.',
    style: 'Grinds out endgames you thought were drawn.',
    bot: { depth: 18, pool: 1, blunder: 0, bias: 'trades', temperature: 10 },
    lines: {
      start: ['Slowly now. We have all the time in the world.', 'Let us begin, young one.'],
      capture: ['One fewer piece. Good.', 'Simpler is better.'],
      check: ['Check. No hurry.', 'Check, gently.'],
      playerBlunder: ['Hmm. That will cost you, I fear.', 'Haste, young one.'],
      playerBrilliant: ['Ah. A fine move. Truly.', 'Even I did not see that.'],
      botLosing: ['Remarkable. You have outplayed me.', 'Hmm. Most unusual.'],
      botWins: ['Slow and steady, as always.'],
      playerWins: ['Splendid. You have beaten the old tortoise.'],
      draw: ['A draw. A fair result.'],
      explainBlunder: ['Haste, young one.', 'Pause and look closely.'],
      explainSlip: ['A small slip, easy to mend.', 'Patience. There was a steadier line.'],
    },
  },
];

export const CHARACTERS: Character[] = (lang === 'pt' ? BASE.map((c) => ({ ...c, ...CHARACTERS_PT[c.id] })) : BASE)
  .map((c) => ({ ...c, tint: soft(c.tint), ink: lift(c.ink) }));

const OTTO_BASE = {
  id: 'otto', name: 'Otto the Owl', first: 'Otto', avatar: '/characters/otto.svg',
  tint: '#FFDCC2', ink: '#A93119',
  blurb: 'Sits beside you in every game review and lesson. Never says “obviously”.',
};
export const OTTO = { ...(lang === 'pt' ? { ...OTTO_BASE, ...OTTO_PT } : OTTO_BASE), tint: soft(OTTO_BASE.tint), ink: lift(OTTO_BASE.ink) };

export const characterById = (id: string): Character => CHARACTERS.find((c) => c.id === id) ?? CHARACTERS[0];

/** Teacher of a course may be any character or Otto. */
export function personById(id: string): { name: string; first: string; avatar: string; tint: string; ink: string; level?: string } {
  if (id === 'otto') return { ...OTTO, level: 'Coach' };
  return characterById(id);
}

export function pickLine(c: Character, situation: keyof Character['lines']): string {
  const opts = c.lines[situation];
  return opts[Math.floor(Math.random() * opts.length)];
}
