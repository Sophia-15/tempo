import React from 'react';
import { CHARACTERS, COACH } from '../data/characters';
import { Avatar } from './ui';

interface Props {
  onPlay: (characterId: string) => void;
  onReview: () => void;
}

export const CharactersPage: React.FC<Props> = ({ onPlay, onReview }) => (
  <div className="max-w-[1280px] mx-auto px-4 sm:px-8 pt-9 pb-14 flex flex-col gap-7">
    <div className="flex flex-col gap-2">
      <h1 className="font-display text-[44px] leading-[1.05]" style={{ letterSpacing: '-0.03em' }}>
        Meet your opponents
      </h1>
      <p className="text-[19px] font-medium leading-[1.45] text-[#4A4039]">
        Eight characters, eight levels. Each one plays, and talks, in their own way.
      </p>
    </div>

    <section className="flex flex-wrap items-center gap-6 px-7 py-6 rounded-[28px] bg-[#E5553B] text-white">
      <Avatar src={COACH.img} alt={COACH.name} size={104} ring />
      <div className="flex flex-col gap-1.5 flex-[1_1_360px]">
        <span className="text-[14px] font-extrabold uppercase tracking-[.1em] text-[#FFE4DC]">Your coach</span>
        <span className="font-display text-[32px] leading-[1.1]">{COACH.name}</span>
        <span className="text-[18px] font-semibold leading-[1.4]">{COACH.blurb}</span>
      </div>
      <button
        type="button"
        onClick={onReview}
        className="min-h-[52px] px-6 rounded-[16px] bg-white text-[#221C18] text-[17px] font-extrabold cursor-pointer hover:bg-[#FFF6F2] transition-colors"
      >
        Review a game
      </button>
    </section>

    <div className="grid gap-5" style={{ gridTemplateColumns: 'repeat(auto-fill, minmax(270px, 1fr))' }}>
      {CHARACTERS.map((c) => (
        <article key={c.id} className="t-card !rounded-[28px] p-[22px] flex flex-col gap-3.5">
          <div className="flex items-center justify-between">
            <Avatar src={c.img} alt={c.name} size={96} />
            <span className="px-3 py-2 rounded-[12px] font-mono text-[16px] leading-none" style={{ background: c.bg }}>
              {c.rating}
            </span>
          </div>
          <div className="flex flex-col gap-1">
            <span className="font-display text-[26px] leading-[1.1]">{c.name}</span>
            <span className="text-[16px] font-bold leading-[1.2]" style={{ color: c.ink }}>
              {c.level}
            </span>
          </div>
          <p className="m-0 px-3.5 py-3 text-[16px] font-semibold leading-[1.4]" style={{ background: c.bg, borderRadius: '4px 16px 16px 16px' }}>
            “{c.quote}”
          </p>
          <span className="text-[15px] font-medium leading-[1.4] text-[#6B5F56] flex-1">{c.style}</span>
          <button
            type="button"
            onClick={() => onPlay(c.id)}
            className="btn-outline min-h-[48px] text-[16px] mt-1"
          >
            Play {c.first}
          </button>
        </article>
      ))}
    </div>
  </div>
);
