import BackLink from '../components/BackLink';
import StudyCard, { StudyGrid } from '../components/StudyCard';
import { useEffect, useMemo, useRef, useState } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import { Chess } from 'chess.js';
import { explainMove, explainShort } from '../lib/explainMove';
import { BookOpen, ChevronLeft, ChevronRight, Plus, Puzzle as PuzzleIcon, Search } from 'lucide-react';
import Select from '../components/Select';
import { useWidePage } from '../components/useWidePage';
import Board, { useBoardDrawing, type BoardMove } from '../components/Board';
import { Layout } from './Play';
import { CoachBubble, EvalChip, Modal, Pill, PrimaryButton, ProgressBar, SecondaryButton, SideChip, Tico } from '../components/ui';
import { EngineLoader, LoadingScreen, useEngineStatus } from '../components/Loading';
import { fenAfter } from '../content/openings';
import { t } from '../content/strings';
import { useStore } from '../lib/store';
import { lineStatus, schedule, STATUS_COLOR, type Grade } from '../lib/fsrs';
import {
  baseRepId, fromCustom, isTheoryId, loadRepertoires, moveOrder, moveStory, progressOf, theoryRepId, tierLines, trackOf, verboseMove,
  type RepLine, type Repertoire, type Tier, type Track,
} from '../lib/repertoire';
import { findGroupFor, groupRepertoires, type OpeningGroup } from '../lib/openingFamilies';
import { engine, evaluate, whiteCp } from '../lib/engine';
import { playMoveSound, sound } from '../lib/sound';
import type { Arrow } from '../lib/types';

type Filter = 'all' | 'w' | 'b';
type View = { kind: 'detail' } | { kind: 'train'; queue: RepLine[] };

/** Lines per Learn session, like a short lesson. */
const LEARN_BATCH = 5;

function useRepertoires() {
  const custom = useStore((s) => s.customOpenings);
  const [data, setData] = useState<{ reps: Repertoire[]; bands: number[] } | null>(null);
  useEffect(() => { loadRepertoires().then(setData); }, []);
  const reps = useMemo(() => (data ? [...data.reps, ...custom.map(fromCustom)] : null), [data, custom]);
  return { reps, bands: data?.bands ?? [0] };
}

function useTier(id: string): [Tier, (t: Tier) => void] {
  const k = `tempo.tier.${id}`;
  const [tier, setTier] = useState<Tier>(() => (localStorage.getItem(k) as Tier) || 'essentials');
  return [tier, (v) => { localStorage.setItem(k, v); setTier(v); }];
}

const pct = (w: number) => (w >= 0.095 ? `${Math.round(w * 100)}%` : w >= 0.01 ? `${(w * 100).toFixed(1)}%` : '<1%');
/** "5.Nf3" or "5...Nf6" for the move at index `i`. */
const moveLabel = (moves: string[], i: number) => `${Math.floor(i / 2) + 1}${i % 2 ? '...' : '.'}${moves[i]}`;

/** Why the move at index `i` of a line from the start position is played. */
function explainOf(moves: string[], i: number, short = false): string {
  const fen = fenAfter(moves.slice(0, i));
  const prev = i > 0 ? verboseMove(fenAfter(moves.slice(0, i - 1)), moves[i - 1]) : undefined;
  return short ? explainShort(fen, moves[i], prev) : explainMove(fen, moves[i], prev);
}

/** Played moves; tap one to read why it was played. */
function MoveList({ moves, selected, onPick }: { moves: string[]; selected: number | null; onPick: (i: number) => void }) {
  return (
    <p className="mono text-[15px] text-ink-2 leading-relaxed min-h-[48px] flex flex-wrap gap-x-1">
      {moves.map((m, i) => (
        <button key={i} type="button" onClick={() => onPick(i)}
          className={`rounded-[6px] px-1 hover:bg-sun-tint ${selected === i ? 'bg-sun-tint text-ink font-bold' : ''}`}>
          {i % 2 === 0 ? `${i / 2 + 1}.` : ''}{m}
        </button>
      ))}
    </p>
  );
}

const numbered = (moves: string[], from = 0) => moves.map((m, i) => ((from + i) % 2 === 0 ? `${(from + i) / 2 + 1}.${m}` : m)).join(' ');

const TINT_ACCENT: Record<string, string> = {
  'var(--sun-tint)': 'var(--sun)',
  'var(--coral-tint)': 'var(--coral)',
  'var(--good-tint)': 'var(--good)',
  'var(--teal-tint)': 'var(--teal)',
  'var(--berry-tint)': 'var(--berry)',
  'var(--violet-tint)': 'var(--violet)',
  'var(--cobalt-tint)': 'var(--cobalt)',
};
const accentOf = (tint: string) => TINT_ACCENT[tint] ?? 'var(--line-strong)';

/** Three rows of four on wide screens: few enough boards to keep the page light. */
const PER_PAGE = 12;

function Pager({ page, pages, onGo }: { page: number; pages: number; onGo: (p: number) => void }) {
  return (
    <nav aria-label={t.openings.pages} className="flex items-center justify-center gap-2 flex-wrap">
      <button type="button" className="btn2 !min-h-[48px] !px-3" disabled={page === 0} onClick={() => onGo(page - 1)} aria-label={t.openings.prevPage}>
        <ChevronLeft size={20} aria-hidden />
      </button>
      {Array.from({ length: pages }, (_, i) => (
        <button key={i} type="button" className={`pill num !min-w-[48px] !px-3 ${i === page ? 'on' : ''}`} aria-current={i === page ? 'page' : undefined}
          aria-label={t.openings.pageN(i + 1)} onClick={() => onGo(i)}>{i + 1}</button>
      ))}
      <button type="button" className="btn2 !min-h-[48px] !px-3" disabled={page === pages - 1} onClick={() => onGo(page + 1)} aria-label={t.openings.nextPage}>
        <ChevronRight size={20} aria-hidden />
      </button>
    </nav>
  );
}

export default function Openings() {
  const { reps } = useRepertoires();
  const srs = useStore((s) => s.srs);
  const [params, setParams] = useSearchParams();
  const [filter, setFilter] = useState<Filter>('all');
  const [query, setQuery] = useState('');
  const [adding, setAdding] = useState(false);
  const [page, setPage] = useState(0);
  // A new search or filter starts again from the first page.
  useEffect(() => setPage(0), [filter, query]);

  const groups = useMemo(() => (reps ? groupRepertoires(reps) : null), [reps]);

  if (!reps || !groups) return <LoadingScreen title={t.loading.pages.openings.title} sub={t.loading.pages.openings.sub} accent="cobalt" />;
  const open = reps.find((r) => r.id === params.get('o'));
  if (open) {
    const group = findGroupFor(groups, open.id);
    const companionId = isTheoryId(open.id) ? baseRepId(open.id) : theoryRepId(open.id);
    const companion = reps.find((r) => r.id === companionId);
    return (
      <Detail
        key={open.id}
        rep={open}
        companion={companion}
        group={group}
        onPickVariant={(id) => {
          // Preserve Theoretical vs Practical track when switching variations inside a family.
          const targetId = isTheoryId(open.id) && reps.some((r) => r.id === theoryRepId(id)) ? theoryRepId(id) : id;
          setParams({ o: targetId });
        }}
        onPickTrack={(track) => {
          const targetId = track === 'theory' ? theoryRepId(open.id) : baseRepId(open.id);
          if (reps.some((r) => r.id === targetId)) setParams({ o: targetId });
        }}
      />
    );
  }

  const q = query.trim().toLowerCase();
  const matchGroup = (g: OpeningGroup) => {
    if (filter !== 'all' && g.side !== filter) return false;
    if (!q) return true;
    return g.name.toLowerCase().includes(q) || g.variants.some((v) => v.label.toLowerCase().includes(q) || v.rep.name.toLowerCase().includes(q));
  };
  const shown = groups.filter(matchGroup);
  // Openings you have started (Practical or Theoretical) come first
  const started = (g: OpeningGroup) => g.variants.some((v) => v.rep.lines.some((l) => srs[l.id]) || v.theory?.lines.some((l) => srs[l.id]));
  shown.sort((a, b) => Number(started(b)) - Number(started(a)));
  const pages = Math.max(1, Math.ceil(shown.length / PER_PAGE));
  const current = Math.min(page, pages - 1);
  const visible = shown.slice(current * PER_PAGE, (current + 1) * PER_PAGE);
  const go = (p: number) => { setPage(p); window.scrollTo({ top: 0, behavior: 'smooth' }); };

  const defaultVariantId = (g: OpeningGroup) => {
    if (q) {
      const hit = g.variants.find((v) => v.label.toLowerCase().includes(q) || v.rep.name.toLowerCase().includes(q));
      if (hit) return hit.rep.id;
    }
    const startedPractical = g.variants.find((v) => v.rep.lines.some((l) => srs[l.id]));
    if (startedPractical) return startedPractical.rep.id;
    const startedTheory = g.variants.find((v) => v.theory?.lines.some((l) => srs[l.id]));
    if (startedTheory?.theory) return startedTheory.theory.id;
    return g.variants[0].rep.id;
  };

  return (
    <div className="flex flex-col gap-6">
      <div className="flex items-end justify-between gap-4 flex-wrap">
        <div>
          <h1 className="h1">{t.openings.title}</h1>
          <p className="text-[18px] text-ink-2 mt-1">{t.openings.sub(groups.length)}</p>
        </div>
        <div className="w-full flex items-center gap-2.5 flex-wrap">
          <label className="flex items-center gap-2 px-4 min-h-[48px] rounded-[10px] bg-card flex-1 basis-[220px] min-w-0 border-2 border-line focus-within:border-ink">
            <Search size={18} aria-hidden className="text-muted" />
            <input value={query} onChange={(e) => setQuery(e.target.value)} placeholder={t.openings.search} aria-label={t.openings.search}
              className="bg-transparent outline-none text-[16px] font-semibold w-full min-w-0" />
          </label>
          <div className="grid grid-cols-3 gap-2 max-sm:w-full">
            {(['all', 'w', 'b'] as Filter[]).map(f => <Pill key={f} className="!px-2" on={filter === f} onClick={() => setFilter(f)}>{t.openings.filters[f]}</Pill>)}
          </div>
          <PrimaryButton color="ink" small onClick={() => setAdding(true)} className="!mb-0 max-sm:w-full"><Plus size={20} aria-hidden />{t.openings.add}</PrimaryButton>
        </div>
      </div>
      <StudyGrid>
        {visible.map((g) => <GroupCard key={g.id} group={g} onOpen={() => setParams({ o: defaultVariantId(g) })} />)}
      </StudyGrid>
      {pages > 1 && <Pager page={current} pages={pages} onGo={go} />}
      {adding && <AddOpening onClose={() => setAdding(false)} />}
    </div>
  );
}

function GroupCard({ group, onOpen }: { group: OpeningGroup; onOpen: () => void }) {
  const srs = useStore((s) => s.srs);
  let seen = 0;
  let total = 0;
  for (const v of group.variants) {
    const tier = ((localStorage.getItem(`tempo.tier.${v.rep.id}`) as Tier) || 'essentials');
    const p = progressOf(v.rep, tier, srs);
    seen += p.seen;
    total += p.total;
    if (v.theory && v.theory.lines.some((l) => srs[l.id])) {
      const thTier = ((localStorage.getItem(`tempo.tier.${v.theory.id}`) as Tier) || 'essentials');
      const tp = progressOf(v.theory, thTier, srs);
      seen += tp.seen;
      total += tp.total;
    }
  }
  const moves = group.key.trim() ? numbered(group.key.trim().split(/\s+/)) : undefined;
  const multi = group.variants.length > 1;
  return (
    <StudyCard title={group.name} fen={fenAfter(group.key)} side={group.side} notation={moves} tint={group.tint} accent={accentOf(group.tint)} onOpen={onOpen}>
      {multi && (
        <p className="text-[13px] text-ink-2 font-semibold leading-snug line-clamp-2">
          <span className="text-muted font-bold">{t.openings.variations(group.variants.length)}</span>
          {' · '}
          {group.variants.map((v) => v.label).join(', ')}
        </p>
      )}
      <div className="mt-auto pt-1 flex flex-col gap-1.5">
        <span className="text-[13px] text-muted font-bold">{t.openings.learned(seen, total)}</span>
        <ProgressBar value={total ? seen / total : 0} color="var(--good)" />
      </div>
    </StudyCard>
  );
}

function AddOpening({ onClose }: { onClose: () => void }) {
  const add = useStore((s) => s.addOpening);
  const [name, setName] = useState('');
  const [side, setSide] = useState<'w' | 'b'>('w');
  const [moves, setMoves] = useState('');
  const [err, setErr] = useState(false);
  const save = () => {
    const rows = moves.split('\n').map((r) => r.replace(/\d+\.(\.\.)?/g, ' ').trim().split(/\s+/).filter(Boolean)).filter((r) => r.length);
    let sans: string[][];
    try {
      sans = rows.map((r) => { const c = new Chess(); return r.map((m) => c.move(m).san); });
    } catch { setErr(true); return; }
    if (!name.trim() || !sans.length) { setErr(true); return; }
    const id = `custom-${Date.now()}`;
    add({
      id, name: name.trim(), side, tint: side === 'w' ? 'var(--card)' : 'var(--card-soft)', key: sans[0].slice(0, 4).join(' '),
      lines: sans.map((r, i) => ({ id: `${id}-${i}`, name: sans.length > 1 ? t.openings.customLine(i + 1) : t.openings.mainLine, moves: r.join(' ') })),
    });
    onClose();
  };
  const input = 'w-full px-4 rounded-[10px] bg-card text-[17px] font-semibold outline-none focus:border-ink';
  return (
    <Modal label={t.openings.addTitle} onClose={onClose}>
      <form className="flex flex-col gap-4" onSubmit={(e) => { e.preventDefault(); save(); }}>
        <h2 className="h2">{t.openings.addTitle}</h2>
        <label className="flex flex-col gap-1.5"><span className="label text-muted">{t.openings.addName}</span>
          <input value={name} onChange={(e) => setName(e.target.value)} className={`${input} min-h-[52px]`} style={{ border: '2px solid var(--line)' }} /></label>
        <div className="flex flex-col gap-1.5"><span className="label text-muted">{t.openings.addSide}</span>
          <div className="grid grid-cols-2 gap-2"><Pill on={side === 'w'} onClick={() => setSide('w')}>{t.openings.filters.w}</Pill><Pill on={side === 'b'} onClick={() => setSide('b')}>{t.openings.filters.b}</Pill></div></div>
        <label className="flex flex-col gap-1.5"><span className="label text-muted">{t.openings.addMoves}</span>
          <textarea value={moves} onChange={(e) => { setMoves(e.target.value); setErr(false); }} rows={4} placeholder="e4 e5 Nf3 Nc6 Bb5" className={`${input} py-3 mono`} style={{ border: '2px solid var(--line)' }} /></label>
        {err && <p style={{ color: 'var(--bad-text)' }}>{t.openings.addError}</p>}
        <PrimaryButton type="submit" color="sun">{t.openings.addSave}</PrimaryButton>
      </form>
    </Modal>
  );
}

// ---------- Detail ----------

function Detail({ rep, companion, group, onPickVariant, onPickTrack }: {
  rep: Repertoire;
  companion?: Repertoire;
  group?: OpeningGroup;
  onPickVariant: (id: string) => void;
  onPickTrack: (track: Track) => void;
}) {
  const srs = useStore((s) => s.srs);
  const [tier, setTier] = useTier(rep.id);
  const { drawing, pencil } = useBoardDrawing();
  const [view, setView] = useState<View>({ kind: 'detail' });
  const [sel, setSel] = useState<string | null>(null);
  const expandedLine = useRef<HTMLDivElement>(null);
  useEffect(() => {
    expandedLine.current?.scrollIntoView({ block: 'nearest' });
  }, [sel]);

  const lines = tierLines(rep, tier);
  const p = progressOf(rep, tier, srs);
  const fresh = lines.filter((l) => !srs[l.id]);
  const selLine = rep.lines.find((l) => l.id === sel);
  const sideName = t.common.side[rep.side];
  const orientation = rep.side === 'w' ? 'white' : 'black';
  const multi = !!group && group.variants.length > 1;
  const heading = multi ? group.name : rep.name;
  const track = trackOf(rep.id);
  const baseId = baseRepId(rep.id);

  const back = () => setView({ kind: 'detail' });
  if (view.kind === 'train') return <Trainer rep={rep} queue={view.queue} onStop={back} />;

  return (
    <OpeningStudy>
      <header className="opening-head">
        <BackLink to="/learn/openings" label={t.nav.openings} />
        <h1 className="h2 min-w-0 break-words">{heading}</h1>
        <span className="shrink-0" title={t.openings.playAs(sideName)}><SideChip side={rep.side} /></span>
        {pencil}
      </header>
      <Board drawing={drawing} fen={fenAfter(selLine ? selLine.moves : rep.key)} orientation={orientation} label={t.a11y.keyPosition(heading)} />
      <div className="opening-panel">
        <div className="opening-setup card">
          {multi && (
            <Select label={t.openings.variation} value={baseId} onChange={onPickVariant}
              options={group.variants.map(({ rep: variant, label }) => ({
                value: variant.id, label,
              }))} />
          )}
          {!rep.custom && companion && (
            <div className="flex flex-col gap-1.5">
              <div role="group" aria-label={t.openings.track} className="opening-tiers grid grid-cols-2 rounded-xl p-1">
                {(['practical', 'theory'] as Track[]).map((k) => (
                  <Pill key={k} on={track === k} onClick={() => {
                    if (track !== k) { setSel(null); onPickTrack(k); }
                  }}>
                    {t.openings.tracks[k]}
                  </Pill>
                ))}
              </div>
              <p className="text-[14px] text-ink-2 leading-snug">{t.openings.trackHint[track]}</p>
            </div>
          )}
          {!rep.custom && (
            <div role="group" aria-label={t.openings.tier} className="opening-tiers grid grid-cols-2 rounded-xl p-1">
              {(['essentials', 'full'] as Tier[]).map((k) => (
                <Pill key={k} on={tier === k} onClick={() => {
                  if (tier !== k) { setSel(null); setTier(k); }
                }}>
                  {t.openings.tiers[k]}
                </Pill>
              ))}
            </div>
          )}
          {!rep.custom && <p className="text-[15px] text-ink-2 leading-snug">{t.openings.tierHint[tier]}</p>}
          <div className="grid grid-flow-col auto-cols-fr items-center gap-3 pb-[5px]">
            {!rep.custom && (
              <Link className="btn2 !px-2" title={t.openings.modes.puzzlesSub} to={`/puzzles/opening?rep=${baseId}`}>
                <PuzzleIcon size={22} aria-hidden className="text-[var(--sun-text)]" />
                {t.openings.modes.puzzles}
              </Link>
            )}
            <PrimaryButton small color="cobalt" className="!px-2 !mb-0" disabled={!fresh.length}
              onClick={() => setView({ kind: 'train', queue: fresh.slice(0, LEARN_BATCH) })}>
              <BookOpen size={22} aria-hidden />
              {t.openings.modes.learn}
              <span className="sr-only">{t.openings.modes.learnSub(fresh.length)}</span>
            </PrimaryButton>
          </div>
        </div>

        <section className="card !p-0 min-h-0 flex flex-col">
          <div className="flex items-center gap-3 px-4 py-3 border-b-2 border-line">
            <h2 className="text-xl">{t.openings.lines}</h2>
            <ProgressBar value={p.total ? p.seen / p.total : 0} className="flex-1" />
            <span className="text-sm font-bold text-muted">{t.openings.learned(p.seen, p.total)}</span>
          </div>
          <div key={tier} className="opening-lines overflow-y-auto p-2">
            {lines.map((l) => {
              const st = lineStatus(srs[l.id]);
              const on = sel === l.id;
              return (
                <div key={l.id} ref={on ? expandedLine : null} className={`rounded-lg ${on ? 'bg-card-soft ring-2 ring-inset ring-ink' : 'hover:bg-card-soft'}`}>
                  <button type="button" aria-expanded={on} onClick={() => setSel(on ? null : l.id)}
                    className="w-full flex items-center gap-2.5 min-h-[52px] p-2.5 text-left cursor-pointer">
                    <span className="size-3 rounded-full shrink-0" style={{ background: STATUS_COLOR[st] }} title={t.openings.status[st]} aria-label={t.openings.status[st]} role="img" />
                    <span className="flex-1 text-[16px] font-bold leading-snug">{l.name}</span>
                    {!rep.custom && <span className="text-[13px] font-bold text-muted tabular-nums">{t.openings.freq(pct(l.weight))}</span>}
                    <ChevronRight aria-hidden size={18} className={`text-muted ${on ? 'rotate-90' : ''}`} />
                  </button>
                  {on && (
                    <div className="px-3 pb-3 flex flex-col gap-2">
                      <p className="mono text-[14px] text-ink-2 leading-relaxed">{numbered(l.moves.split(' '))}</p>
                      <SecondaryButton className="self-start" onClick={() => setView({ kind: 'train', queue: [l] })}>{t.openings.learnThis}</SecondaryButton>
                    </div>
                  )}
                </div>
              );
            })}
          </div>
        </section>
      </div>
    </OpeningStudy>
  );
}

function OpeningStudy({ children }: { children: React.ReactNode }) {
  const ref = useRef<HTMLDivElement>(null);
  useWidePage(ref);
  return <div ref={ref} className="opening-study">{children}</div>;
}

// ---------- Engine verdict on an off-repertoire move ----------

/** Pawns the player gives away with `san` compared with the repertoire move (0 if it is as good). */
async function lossOf(fen: string, san: string, repSan: string, side: 'w' | 'b'): Promise<number> {
  const after = (m: string) => { const c = new Chess(fen); c.move(m); return c.fen(); };
  const [mine, rep] = await Promise.all([evaluate(after(san), 12), evaluate(after(repSan), 12)]);
  const pov = (cp: number) => (side === 'w' ? cp : -cp);
  return Math.max(0, (pov(whiteCp(rep)) - pov(whiteCp(mine))) / 100);
}
const ALSO_GOOD = 0.5;

// ---------- Learn ----------

type Feedback = { kind: 'checking' | 'alt' | 'bad'; text: string } | null;

function Trainer({ rep, queue, onStop }: { rep: Repertoire; queue: RepLine[]; onStop: () => void }) {
  const srsAll = useStore((s) => s.srs);
  const setSrs = useStore((s) => s.setSrs);
  const [idx, setIdx] = useState(0);
  const line = queue[idx];
  const moves = useMemo(() => line.moves.split(' '), [line]);
  const [ply, setPly] = useState(0);
  const [miss, setMiss] = useState(0);   // moves that lose something
  const [soft, setSoft] = useState(0);   // good alternatives and hints
  const [feedback, setFeedback] = useState<Feedback>(null);
  const [shake, setShake] = useState(0);
  const [lastMove, setLastMove] = useState<{ from: string; to: string } | null>(null);
  const [done, setDone] = useState<{ grade: Grade; cp: number | null } | null>(null);
  const [whyPly, setWhyPly] = useState<number | null>(null); // the played move being explained
  const engineStatus = useEngineStatus(engine);
  const token = useRef(0);
  useEffect(() => { engine.warm(); }, []);
  const side = rep.side;
  const fen = fenAfter(moves.slice(0, ply));
  const turn = fen.split(' ')[1];
  const myTurn = !done && ply < moves.length && turn === side;
  const expected = myTurn ? verboseMove(fen, moves[ply]) : null;

  // Opponent moves play themselves.
  useEffect(() => {
    if (done || ply >= moves.length || turn === side) return;
    const id = window.setTimeout(() => {
      const m = new Chess(fen).move(moves[ply]);
      playMoveSound(m);
      setLastMove({ from: m.from, to: m.to });
      setPly(ply + 1);
    }, 800);
    return () => window.clearTimeout(id);
  }, [ply, turn, side, done, moves, fen]);

  // End of the line: schedule it and ask the engine who is better.
  useEffect(() => {
    if (done || ply < moves.length) return;
    const grade: Grade = miss ? 1 : soft ? 2 : 3;
    setSrs(line.id, schedule(srsAll[line.id], grade), grade);
    setDone({ grade, cp: null });
    if (grade > 1) sound.playSuccess();
    const final = fen;
    evaluate(final, 12).then((r) => setDone((d) => (d ? { ...d, cp: whiteCp(r) } : d))).catch(() => {});
  }, [ply, moves.length, done, miss, soft, line.id, setSrs, srsAll, fen]);

  const onMove = (bm: BoardMove) => {
    if (!myTurn || !expected) return;
    if (bm.san === expected.san) {
      token.current++;
      playMoveSound(bm.move);
      setFeedback(null);
      setLastMove({ from: bm.from, to: bm.to });
      setWhyPly(ply);
      setPly(ply + 1);
      return;
    }
    setShake((s) => s + 1);
    sound.playError();
    const my = ++token.current;
    setFeedback({ kind: 'checking', text: t.openings.checking });
    lossOf(fen, bm.san, expected.san, side).then((loss) => {
      if (token.current !== my) return;
      if (loss <= ALSO_GOOD) { setSoft((n) => n + 1); setFeedback({ kind: 'alt', text: t.openings.alsoGood(expected.san) }); }
      else { setMiss((n) => n + 1); setFeedback({ kind: 'bad', text: t.openings.loses(loss.toFixed(1), expected.san) }); }
    }).catch(() => {
      if (token.current !== my) return;
      setMiss((n) => n + 1); setFeedback({ kind: 'bad', text: t.openings.notThis(expected.san) });
    });
  };

  const next = () => {
    token.current++;
    setIdx(idx + 1); setPly(0); setMiss(0); setSoft(0); setFeedback(null); setDone(null); setLastMove(null); setWhyPly(null);
  };

  const lastWhy = useMemo(() => (ply > 0 ? explainOf(moves, ply - 1, true) : ''), [moves, ply]);
  const why = useMemo(() => (whyPly !== null && whyPly < ply ? explainOf(moves, whyPly) : ''), [moves, whyPly, ply]);

  // What Otto says: what the opponent just did, then (when shown) what to play.
  let msg: React.ReactNode;
  if (done) msg = done.grade === 1 ? t.openings.lineFail : done.grade === 2 ? t.openings.lineSoon : t.openings.linePass;
  else if (feedback) msg = feedback.text;
  else if (expected) {
    const story = ply > 0 ? `${moveStory(verboseMove(fenAfter(moves.slice(0, ply - 1)), moves[ply - 1]))} ${lastWhy}` : '';
    msg = `${story} ${moveOrder(expected)}`.trim();
  } else msg = '…';

  const showArrow = expected && feedback && feedback.kind !== 'checking';
  const arrows: Arrow[] = showArrow && expected ? [{ from: expected.from, to: expected.to, color: 'var(--arrow-best)' }] : [];
  const highlights = expected ? [expected.from] : [];
  const tint = done ? (done.grade === 1 ? 'var(--bad-tint)' : 'var(--good-tint)') : feedback?.kind === 'bad' ? 'var(--bad-tint)' : feedback?.kind === 'alt' ? 'var(--sun-tint)' : 'var(--card-soft)';

  return (
    <Layout board={<Board fen={fen} orientation={side === 'w' ? 'white' : 'black'} interactive={myTurn} movable={side}
      onMove={onMove} lastMove={lastMove} arrows={arrows} highlights={highlights} shake={shake} label={t.a11y.boards.training} />} panel={
      <div className="card flex flex-col gap-4">
        <header className="flex items-center justify-between gap-3">
          <div className="min-w-0">
            <div className="label text-muted flex items-center gap-2 mb-1">
              <span className="size-3 shrink-0 rounded-full" style={{ background: STATUS_COLOR[lineStatus(srsAll[line.id])] }} />
              {t.openings.modes.learn}{!rep.custom ? ` · ${t.openings.tracks[trackOf(rep.id)]}` : ''} · {t.openings.lineOf(idx + 1, queue.length)}
            </div>
            <h2 className="h2 !text-[24px]">{line.name}</h2>
          </div>
          {(!done || idx + 1 < queue.length) && (
            <SecondaryButton onClick={onStop} className="shrink-0 !min-h-[44px] !px-3">{t.openings.stop}</SecondaryButton>
          )}
        </header>
        <CoachBubble tint={tint}>{msg}</CoachBubble>
        {feedback?.kind === 'checking' && engineStatus === 'loading' && (
          <EngineLoader compact accent="cobalt" />
        )}
        {why && whyPly !== null && (
          <div key={whyPly} className="fade-up rounded-[12px] p-4 flex flex-col gap-1" style={{ background: 'var(--sun-tint)' }}>
            <span className="label text-muted">{t.openings.whyTitle(moveLabel(moves, whyPly))}</span>
            <p className="text-[16px] leading-snug font-semibold">{why}</p>
          </div>
        )}
        <MoveList moves={moves.slice(0, ply)} selected={whyPly} onPick={setWhyPly} />
        {done && (
          <div className="flex flex-col gap-3 fade-up">
            <div className="flex items-center gap-3">
              <Tico mood={done.grade === 1 ? 'think' : 'cheer'} size={72} />
              {done.cp !== null && (
                <div className="flex flex-col gap-1">
                  <EvalChip cp={done.cp} />
                  <span className="text-[14px] font-bold text-ink-2">{Math.abs(done.cp) < 40 ? t.openings.endEqual : done.cp > 0 ? t.openings.endWhite : t.openings.endBlack}</span>
                </div>
              )}
            </div>
            {idx + 1 < queue.length
              ? <PrimaryButton color="sun" onClick={next}>{t.openings.nextLine}</PrimaryButton>
              : <PrimaryButton color="sun" onClick={onStop}>{t.openings.finish}</PrimaryButton>}
          </div>
        )}
      </div>
    } />
  );
}
