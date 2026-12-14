import React, { useEffect, useRef } from 'react';
import { CoachMessage, ColorChoice, PlayedMove } from '../hooks/usePlayCoach';
import { CHARACTERS, characterById } from '../data/characters';
import { ClassificationBadge } from './ClassificationBadge';
import { Avatar, Bubble, Chip, MoveRows, TypedText, pairRows, type MoveCell } from './ui';

type Coach = {
  phase: 'setup' | 'playing' | 'over';
  levelId: string;
  setLevelId: (id: string) => void;
  colorChoice: ColorChoice;
  setColorChoice: (c: ColorChoice) => void;
  moves: PlayedMove[];
  messages: CoachMessage[];
  isThinking: boolean;
  isWorking: boolean;
  isSlow: boolean;
  openingName: string;
  startGame: () => void;
  requestHint: () => void;
  takeback: () => void;
  resign: () => void;
  backToSetup: () => void;
};

interface Props {
  coach: Coach;
  onReviewGame: () => void;
}

const FlagIcon = () => (
  <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.4" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
    <path d="M5 21V4" />
    <path d="M5 4h11l-2 4 2 4H5" />
  </svg>
);
const BulbIcon = () => (
  <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.4" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
    <path d="M9 18h6M10 21h4" />
    <path d="M12 3a6 6 0 0 0-4 10.5c.7.7 1 1.5 1 2.5h6c0-1 .3-1.8 1-2.5A6 6 0 0 0 12 3z" />
  </svg>
);
const UndoIcon = () => (
  <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.4" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
    <path d="M9 14L4 9l5-5" />
    <path d="M4 9h11a5 5 0 0 1 0 10h-3" />
  </svg>
);


const ThinkingDots: React.FC<{ bg: string; note?: string }> = ({ bg, note }) => (
  <span
    className="self-start inline-flex items-center gap-1.5 px-4 py-3 rounded-[20px] min-h-[44px]"
    style={{ background: bg }}
    role="status"
    aria-label={note || 'Thinking'}
  >
    {[0, 1, 2].map((i) => (
      <span key={i} className="w-2 h-2 rounded-full bg-[#221C18]/45 animate-bounce" style={{ animationDelay: `${i * 120}ms` }} />
    ))}
    {note && <span className="ml-2 text-[15px] font-semibold text-[#4A4039]">{note}</span>}
  </span>
);

export const PlayCoachPanel: React.FC<Props> = ({ coach, onReviewGame }) => {
  const bot = characterById(coach.levelId);
  const listRef = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const el = listRef.current;
    if (el) el.scrollTop = el.scrollHeight;
  }, [coach.moves.length]);

  if (coach.phase === 'setup') {
    return (
      <div className="t-card p-[26px] flex flex-col gap-5 overflow-y-auto">
        <h1 className="font-display text-[34px] leading-[1.05]">Who do you want to play?</h1>

        <div className="grid grid-cols-4 gap-2.5">
          {CHARACTERS.map((c) => {
            const on = c.id === coach.levelId;
            return (
              <button
                key={c.id}
                type="button"
                onClick={() => coach.setLevelId(c.id)}
                aria-label={`${c.name}, ${c.rating}`}
                aria-pressed={on}
                className="flex flex-col items-center gap-1.5 pt-2 px-1 pb-2.5 rounded-[20px] font-mono text-[14px] leading-none cursor-pointer transition-[background,border-color,transform] duration-200 border-[3px]"
                style={
                  on
                    ? { background: c.bg, borderColor: c.ink, transform: 'translateY(-2px)' }
                    : { background: '#FBF7F1', borderColor: 'transparent' }
                }
              >
                <Avatar src={c.img} size={64} />
                {c.rating}
              </button>
            );
          })}
        </div>

        <div className="flex gap-4 items-center p-[18px] rounded-[24px] transition-colors duration-300" style={{ background: bot.bg }}>
          <Avatar src={bot.img} size={88} ring />
          <div className="flex flex-col gap-1.5 min-w-0">
            <span className="font-display text-[24px] leading-[1.1]">{bot.name}</span>
            <span className="text-[16px] font-bold leading-none" style={{ color: bot.ink }}>
              {bot.level} · {bot.rating}
            </span>
            <span className="text-[16px] font-semibold leading-[1.35]">“{bot.quote}”</span>
          </div>
        </div>

        <div className="flex flex-col gap-2.5">
          <span className="text-[15px] font-extrabold leading-none text-[#6B5F56]">Play as</span>
          <div className="grid grid-cols-3 gap-2">
            {(
              [
                { id: 'w', label: 'White', icon: '/pieces/tempo/wK.svg' },
                { id: 'random', label: 'Random', icon: '/pieces/tempo/wP.svg' },
                { id: 'b', label: 'Black', icon: '/pieces/tempo/bK.svg' },
              ] as const
            ).map((o) => {
              const on = coach.colorChoice === o.id;
              return (
                <button
                  key={o.id}
                  type="button"
                  onClick={() => coach.setColorChoice(o.id)}
                  aria-pressed={on}
                  className="min-h-[56px] rounded-[14px] flex items-center justify-center gap-1.5 text-[16px] font-bold cursor-pointer transition-colors border-2"
                  style={on ? { background: '#FFE4DC', borderColor: '#E5553B' } : { background: '#FFFFFF', borderColor: '#EADFCF' }}
                >
                  <img src={o.icon} alt="" className="w-[34px] h-[34px]" />
                  {o.label}
                </button>
              );
            })}
          </div>
        </div>

        <button type="button" onClick={coach.startGame} className="btn-tempo min-h-[64px] text-[22px]">
          Play {bot.first}
        </button>
      </div>
    );
  }

  const lastPly = coach.moves[coach.moves.length - 1]?.ply;
  const cells: MoveCell[] = coach.moves.map((m) => ({
    san: m.san,
    classification: m.classification,
    active: m.ply === lastPly,
  }));
  const rows = pairRows(cells, coach.moves[0]?.color === 'b');
  const latestId = coach.messages[coach.messages.length - 1]?.id;
  const toneBg = (m: CoachMessage) =>
    m.tone === 'good' ? '#E3F3DC' : m.tone === 'bad' ? '#FDDCDC' : m.tone === 'hint' ? '#FFE6CC' : bot.bg;

  return (
    <div className="t-card flex-1 min-h-0 flex flex-col overflow-hidden">
      <div className="flex-1 min-h-0 flex flex-col gap-[18px] p-[26px] pb-0 overflow-hidden">
        <div className="flex items-center justify-between gap-3 shrink-0">
          <div className="flex flex-col gap-1.5 min-w-0">
            <span className="font-display text-[26px] leading-[1.1]">vs {bot.first}</span>
            {coach.openingName && (
              <Chip bg="#FFF0C2" fg="#8A5A00" className="max-w-full truncate">
                {coach.openingName}
              </Chip>
            )}
          </div>
          <button type="button" onClick={coach.backToSetup} className="btn-outline min-h-[46px] px-4 text-[16px] shrink-0">
            New game
          </button>
        </div>

        <div className="flex gap-3 items-start shrink-0">
          <Avatar src={bot.img} size={48} />
          <div className="flex-1 min-w-0 flex flex-col gap-2">
            {coach.messages.map((m, i) => (
              <Bubble key={m.id} bg={toneBg(m)} first={i === 0} className="animate-modal">
                {m.classification ? (
                  <span className="flex items-start gap-2.5">
                    <span className="mt-[1px] shrink-0">
                      <ClassificationBadge classification={m.classification} size="lg" />
                    </span>
                    <TypedText text={m.text} animate={m.id === latestId} />
                  </span>
                ) : (
                  <TypedText text={m.text} animate={m.id === latestId} />
                )}
              </Bubble>
            ))}
            {(coach.isThinking || coach.isWorking) && (
              <ThinkingDots
                bg={bot.bg}
                note={coach.isSlow ? 'Still thinking…' : undefined}
              />
            )}
          </div>
        </div>

        <MoveRows rows={rows} className="flex-1 min-h-[96px]" scrollRef={listRef} />
      </div>

      <div className="p-[26px] pt-[18px] shrink-0">
        {coach.phase === 'playing' ? (
          <div className="grid grid-cols-[1fr_1.6fr_1fr] gap-2.5">
            <button type="button" onClick={coach.resign} className="btn-outline min-h-[58px] flex items-center justify-center gap-2 text-[16px]">
              <FlagIcon />
              Resign
            </button>
            <button
              type="button"
              onClick={coach.requestHint}
              disabled={coach.isThinking}
              className="btn-tempo btn-sun btn-sm min-h-[58px] flex items-center justify-center gap-2 text-[19px]"
            >
              <BulbIcon />
              Hint
            </button>
            <button
              type="button"
              onClick={coach.takeback}
              disabled={coach.moves.every((m) => !m.byUser)}
              className="btn-outline min-h-[58px] flex items-center justify-center gap-2 text-[16px]"
            >
              <UndoIcon />
              Undo
            </button>
          </div>
        ) : (
          <div className="grid grid-cols-[1fr_1.6fr] gap-2.5">
            <button type="button" onClick={coach.backToSetup} className="btn-outline min-h-[58px] text-[16px]">
              New game
            </button>
            <button
              type="button"
              onClick={onReviewGame}
              disabled={coach.moves.length < 2}
              className="btn-tempo btn-cobalt btn-sm min-h-[58px] text-[19px]"
            >
              Review game
            </button>
          </div>
        )}
      </div>
    </div>
  );
};
