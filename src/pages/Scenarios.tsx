import { useEffect, useRef, useState } from 'react';
import { Chess } from 'chess.js';
import PieceArt from '../components/PieceArt';
import { useWidePage } from '../components/useWidePage';
import Board, { checkSquare, mateSquare } from '../components/Board';
import { useScript } from '../components/useScript';
import { Chip, CoachBubble, PrimaryButton, SecondaryButton, Tico } from '../components/ui';
import { SCENARIOS, SCENARIO_SETS } from '../content/scenarios';
import { t } from '../content/strings';
import { useStore } from '../lib/store';

export default function Scenarios() {
  const solved = useStore((s) => s.scenarios);
  const recordScenario = useStore((s) => s.recordScenario);
  const gridRef = useRef<HTMLDivElement>(null);
  useWidePage(gridRef);
  const [setId, setSetId] = useState('traps');
  const inSet = SCENARIOS.filter((s) => s.set === setId);
  const [id, setId2] = useState(inSet[0].id);
  const sc = SCENARIOS.find((s) => s.id === id) ?? inSet[0];
  const run = useScript(sc.fen, sc.solution);
  const [hint, setHint] = useState<'none' | 'piece' | 'best'>('none');
  useEffect(() => setHint('none'), [id, run.step]);
  useEffect(() => { if (run.status === 'done') recordScenario(sc.id); }, [run.status, sc.id, recordScenario]);

  const side = new Chess(sc.fen).turn();
  const orientation = side === 'w' ? 'white' : 'black';
  const next = run.nextMove();
  const mate = mateSquare(run.fen);
  const idxAll = SCENARIOS.indexOf(sc);
  const nextSc = SCENARIOS[(idxAll + 1) % SCENARIOS.length];
  const finalSan = [...run.played].reverse().find((p) => p.fenBefore.split(' ')[1] === side) ?? null;

  const pick = (sid: string, scenarioId?: string) => {
    setSetId(sid);
    setId2(scenarioId ?? SCENARIOS.find((s) => s.set === sid)!.id);
  };

  const ottoText = run.status === 'done' ? (mate ? t.scenarios.done : t.scenarios.solvedIt)
    : run.status === 'wrong' ? t.scenarios.wrong
    : run.status === 'good' ? t.scenarios.good
    : hint !== 'none' && sc.hint ? sc.hint : t.scenarios.start;

  return (
    <div className="flex flex-col gap-5">
      <h1 className="h1">{t.scenarios.title}</h1>
      <div ref={gridRef} className="grid grid-cols-1 min-[1200px]:grid-cols-[220px_minmax(0,1fr)_340px] gap-5 items-start">
        <nav aria-label={t.a11y.scenarioSets} className="flex min-[1200px]:flex-col gap-2 overflow-x-auto no-scrollbar">
          {SCENARIO_SETS.map((st) => {
            const all = SCENARIOS.filter((s) => s.set === st.id);
            const n = all.filter((s) => solved[s.id]).length;
            const on = st.id === setId;
            return (
              <button key={st.id} type="button" onClick={() => pick(st.id)} aria-current={on}
                className="flex items-center gap-3 p-3 rounded-[10px] text-left cursor-pointer shrink-0 transition-colors"
                style={{ background: on ? 'var(--card)' : 'transparent', border: on ? '2px solid var(--ink)' : '2px solid transparent' }}>
                <span className="w-11 h-11 rounded-[8px] flex items-center justify-center shrink-0" style={{ background: st.tint }}>
                  <PieceArt code={st.icon} animate={false} className="w-9 h-9" />
                </span>
                <span>
                  <span className="block font-extrabold text-[16px] whitespace-nowrap">{t.scenarios.sets[st.id]}</span>
                  <span className="block num text-[14px] text-muted">{t.scenarios.solved(n, all.length)}</span>
                </span>
              </button>
            );
          })}
        </nav>

        <div className="flex flex-col gap-3 w-full mx-auto" style={{ maxWidth: 'max(320px, calc(100dvh - 300px))' }}>
          <div className="flex items-center justify-between">
            <span className="font-extrabold text-[18px]">{t.scenarios.youPlay(t.common.side[side as 'w' | 'b'])}</span>
            {run.playerTurn && <Chip bg="var(--card)" style={{ border: '2px solid var(--line)' }}>{t.common.yourMove}</Chip>}
          </div>
          <Board fen={run.fen} orientation={orientation} lastMove={run.lastMove} interactive={run.playerTurn} movable={side}
            onMove={run.onMove} shake={run.shake} mate={mate} check={mate ? null : checkSquare(run.fen)}
            selected={hint === 'piece' && next ? next.from : null}
            arrows={hint === 'best' && next ? [{ ...next, color: 'var(--arrow-hint)' }] : []} label={t.a11y.boards.scenario} />
          <div className="flex gap-2 flex-wrap">
            {inSet.map((s, i) => (
              <button key={s.id} type="button" onClick={() => setId2(s.id)} aria-label={s.title} aria-current={s.id === sc.id}
                className="w-11 h-11 rounded-full font-extrabold text-[15px] cursor-pointer"
                style={{ background: s.id === sc.id ? 'var(--ink)' : solved[s.id] ? 'var(--good-tint)' : 'var(--card)', color: s.id === sc.id ? 'var(--on-ink)' : 'var(--ink)', border: '2px solid var(--line)' }}>
                {i + 1}
              </button>
            ))}
          </div>
        </div>

        <div className="flex flex-col gap-4">
          <div className="tint-card !p-5 flex flex-col gap-2.5" style={{ background: 'var(--berry-tint)' }}>
            <div className="flex gap-2 flex-wrap">
              <Chip bg="var(--berry)" fg="#fff">{t.scenarios.sets[sc.set]}</Chip>
              <Chip bg="var(--card)">{t.levels[sc.level] ?? sc.level}</Chip>
            </div>
            <h2 className="h2 !text-[26px]">{sc.title}</h2>
            <p className="text-[16px]">{sc.story}</p>
            <p className="font-extrabold flex items-center gap-2" style={{ color: 'var(--berry-text)' }}>
              <span className="w-3 h-3 rounded-full" style={{ border: '3px solid currentColor' }} aria-hidden />{sc.goal}
            </p>
          </div>
          <div className="card !p-5 flex flex-col gap-4">
            <CoachBubble tint={run.status === 'done' ? 'var(--good-tint)' : run.status === 'wrong' ? 'var(--bad-tint)' : 'var(--coral-tint)'} size={48}>{ottoText}</CoachBubble>
            <div className="grid grid-cols-3 gap-2">
              <SecondaryButton onClick={() => { run.reset(); setHint('none'); }}>{t.common.reset}</SecondaryButton>
              <SecondaryButton onClick={() => setHint('piece')} disabled={!run.playerTurn}>{t.common.hint}</SecondaryButton>
              <SecondaryButton onClick={() => setHint('best')} disabled={!run.playerTurn}>{t.common.best}</SecondaryButton>
            </div>
            {run.status === 'done' && finalSan && (
              <div className="flex flex-col gap-3 fade-up">
                <div className="flex items-center gap-3 rounded-[10px] p-3" style={{ background: 'var(--good-tint)' }}>
                  <Tico mood="cheer" size={52} />
                  <div>
                    <div className="mono text-[18px]">{moveLabel(finalSan.fenBefore)}{finalSan.san}</div>
                    <div className="font-extrabold text-[18px]">{mate ? t.scenarios.done : t.scenarios.solvedIt}</div>
                  </div>
                </div>
                <PrimaryButton color="berry" small onClick={() => pick(nextSc.set, nextSc.id)}>{t.scenarios.next}</PrimaryButton>
              </div>
            )}
          </div>
        </div>
      </div>
    </div>
  );
}

function moveLabel(fenBefore: string) {
  const p = fenBefore.split(' ');
  return p[1] === 'w' ? `${p[5]}. ` : `${p[5]}... `;
}
