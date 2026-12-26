import { useEffect, useMemo, useState } from 'react';
import { useSearchParams } from 'react-router-dom';
import { Chess } from 'chess.js';
import { ArrowDownUp, ChevronLeft, ChevronRight, ClipboardPaste, Cpu, RotateCcw, X } from 'lucide-react';
import Board, { checkSquare, mateSquare, stalemateSquare, type BoardMove } from '../components/Board';
import EvalBar from '../components/EvalBar';
import MoveList from '../components/MoveList';
import { Layout } from './Play';
import { Card, Chip, CoachBubble, EvalChip, Modal, PrimaryButton, SecondaryButton } from '../components/ui';
import { EngineLoader, IndeterminateBar, useEngineStatus } from '../components/Loading';
import { t } from '../content/strings';
import { ANALYSIS_DEPTH, ENGINE_NAME, engine, evaluate, whiteCp, whiteMate, type EvalResult } from '../lib/engine';
import { playMoveSound } from '../lib/sound';

export default function Analysis() {
  const [searchParams] = useSearchParams();
  const initial = useMemo(() => {
    const rawFen = searchParams.get('fen')?.trim();
    const rawMoves = searchParams.get('moves')?.trim();
    const rawFlip = searchParams.get('flip');
    let fen = new Chess().fen();
    const moves: string[] = [];
    if (rawFen) {
      try {
        const c = new Chess(rawFen);
        fen = c.fen();
        if (rawMoves) {
          for (const tok of rawMoves.split(/\s+/)) {
            if (!tok) continue;
            const m = tok.length >= 4 && /^[a-h][1-8][a-h][1-8][qrbn]?$/.test(tok)
              ? c.move({ from: tok.slice(0, 2), to: tok.slice(2, 4), promotion: tok[4] })
              : c.move(tok);
            if (m) moves.push(m.san);
          }
        }
      } catch {
        // Fallback to standard starting position on invalid URL params.
      }
    }
    return { fen, moves, flip: rawFlip === '1' || rawFlip === 'b' };
  }, [searchParams]);

  const [startFen, setStartFen] = useState(initial.fen);
  const [sans, setSans] = useState<string[]>(initial.moves);
  const [ply, setPly] = useState(0);
  const [flip, setFlip] = useState(initial.flip);
  const [loadingPosition, setLoadingPosition] = useState(false);
  const [engineError, setEngineError] = useState(false);
  const [input, setInput] = useState('');
  const [err, setErr] = useState(false);
  const [ev, setEv] = useState<EvalResult | null>(null);
  const engineStatus = useEngineStatus(engine);

  const fens = useMemo(() => {
    const c = new Chess(startFen);
    const out = [c.fen()];
    for (const s of sans) { c.move(s); out.push(c.fen()); }
    return out;
  }, [startFen, sans]);
  const fen = fens[ply];
  const lastMove = useMemo(() => {
    if (ply === 0) return null;
    const m = new Chess(fens[ply - 1]).move(sans[ply - 1]);
    return { from: m.from, to: m.to };
  }, [ply, fens, sans]);

  useEffect(() => {
    let alive = true;
    setEngineError(false);
    evaluate(fen, ANALYSIS_DEPTH, 2).then((r) => alive && setEv(r)).catch(() => { if (alive) setEngineError(true); });
    return () => { alive = false; };
  }, [fen]);

  useEffect(() => {
    const k = (e: KeyboardEvent) => {
      if ((e.target as HTMLElement)?.closest?.('textarea, input, [role="application"]')) return;
      if (e.key === 'ArrowLeft') setPly((p) => Math.max(0, p - 1));
      if (e.key === 'ArrowRight') setPly((p) => Math.min(sans.length, p + 1));
    };
    window.addEventListener('keydown', k);
    return () => window.removeEventListener('keydown', k);
  }, [sans.length]);

  const onMove = (bm: BoardMove) => {
    playMoveSound(bm.move);
    const next = [...sans.slice(0, ply), bm.san];
    setSans(next);
    setPly(next.length);
  };

  const load = () => {
    const raw = input.trim();
    if (!raw) return;
    try {
      const c = new Chess();
      if (raw.split('/').length === 8 && !raw.includes('.')) {
        c.load(raw.split(' ').length >= 4 ? raw : `${raw} w - - 0 1`);
        setStartFen(c.fen()); setSans([]); setPly(0);
      } else {
        c.loadPgn(raw);
        const hist = c.history();
        const head = c.getHeaders();
        setStartFen(head.FEN ?? new Chess().fen()); setSans(hist); setPly(hist.length);
      }
      setLoadingPosition(false);
      setInput('');
      setErr(false);
    } catch { setErr(true); }
  };

  const turn = fen.split(' ')[1];
  const mate = mateSquare(fen);
  const stalemate = mate ? null : stalemateSquare(fen);
  const analysis = t.analysis;
  const current = ev?.fen === fen ? ev : null;
  const controls = [
    { label: t.a11y.prevMove, Icon: ChevronLeft, disabled: !ply, action: () => setPly(ply - 1) },
    { label: t.a11y.nextMove, Icon: ChevronRight, disabled: ply === sans.length, action: () => setPly(ply + 1) },
    { label: analysis.flip, Icon: ArrowDownUp, action: () => setFlip(!flip) },
    { label: analysis.start, Icon: RotateCcw, action: () => { setStartFen(new Chess().fen()); setSans([]); setPly(0); } },
  ];
  return (
    <>
      <Layout board={
        <div className="board-row flex gap-3">
          <EvalBar cp={whiteCp(ev)} mate={whiteMate(ev)} orientation={flip ? 'black' : 'white'} />
          <Board fen={fen} orientation={flip ? 'black' : 'white'} interactive movable={turn as 'w' | 'b'} onMove={onMove} lastMove={lastMove}
            mate={mate} stalemate={stalemate} check={mate ? null : checkSquare(fen)}
            arrows={ev?.fen === fen && ev.lines[0] ? [{ from: ev.lines[0].uci.slice(0, 2), to: ev.lines[0].uci.slice(2, 4), color: 'var(--arrow-best)' }] : []} label={t.a11y.boards.analysis} />
        </div>
      } panel={
        <Card className="analysis-panel flex flex-col gap-4 min-[1100px]:h-[var(--panel-h)] min-[1100px]:overflow-y-auto">
          <header className="flex items-center justify-between flex-wrap gap-2">
            <h1 className="h2">{analysis.title}</h1>
            <Chip bg={mate ? 'var(--bad-tint)' : stalemate ? 'var(--sun-tint)' : 'var(--cobalt-tint)'}>
              {mate ? analysis.checkmate : stalemate ? analysis.stalemate : turn === 'w' ? analysis.white : analysis.black}
            </Chip>
          </header>
          {!sans.length && <CoachBubble size={48} tint="var(--cobalt-tint)">
            {mate ? analysis.checkmate : stalemate ? analysis.stalemate : analysis.hint}
          </CoachBubble>}
          <div className="grid grid-cols-4 gap-2 min-[1100px]:order-1 min-[1100px]:mt-auto">
            {controls.map(({ label, Icon, action, disabled }) => (
              <SecondaryButton key={label} className="!px-0" aria-label={label} title={label} disabled={disabled} onClick={action}>
                <Icon size={21} aria-hidden />
              </SecondaryButton>
            ))}
          </div>
          {!mate && !stalemate && (
            <section className="flex flex-col gap-2">
              <h2 className="flex items-center gap-2 text-sm font-bold text-muted">
                <Cpu size={18} aria-hidden className="shrink-0" />{ENGINE_NAME} · {analysis.targetDepth} {ANALYSIS_DEPTH}
              </h2>
              {current?.lines.length ? current.lines.map((line, i) => (
                <div key={i} className={`flex items-start gap-2 rounded-xl p-2.5 ${i ? 'bg-card-soft' : 'bg-cobalt-tint'}`}>
                  <EvalChip cp={line.cp} mate={line.mate} />
                  <span className="mono text-[15px] leading-6 py-0.5">{pvSan(fen, line.pv).join(' ')}</span>
                </div>
              )) : engineError ? (
                <p role="alert" className="rounded-xl bg-bad-tint p-3 font-bold text-[var(--bad-text)]">{analysis.unavailable}</p>
              ) : engineStatus === 'loading' ? (
                <EngineLoader accent="cobalt" />
              ) : (
                <div role="status" className="rounded-xl bg-card-soft p-3 flex flex-col gap-2.5">
                  <div className="flex items-center justify-between gap-2 text-sm font-bold text-muted">
                    <span>{t.loading.engineEval}</span>
                  </div>
                  <IndeterminateBar color="var(--cobalt)" />
                  <div className="flex flex-col gap-2 mt-0.5" aria-hidden>
                    <div className="h-7 rounded-lg bg-line/60 skeleton-pulse" />
                    <div className="h-7 rounded-lg bg-line/40 skeleton-pulse w-4/5" />
                  </div>
                </div>
              )}
            </section>
          )}
          {sans.length > 0 && <section className="flex flex-col gap-2 min-[1100px]:flex-1 min-[1100px]:min-h-[88px]">
              <h2 className="label text-muted flex items-center justify-between">{analysis.moves}
                <span className="num">{ply} / {sans.length}</span>
              </h2>
              <MoveList moves={sans.map(san => ({ san }))} active={ply - 1} onPick={i => setPly(i + 1)}
                startsBlack={startFen.split(' ')[1] === 'b'} startNumber={Number(startFen.split(' ')[5])}
                className="max-h-44 min-[1100px]:max-h-none min-[1100px]:flex-1 min-h-0" />
          </section>}
          <PrimaryButton small color="cobalt" className="order-2 shrink-0" onClick={() => { setErr(false); setLoadingPosition(true); }}>
            <ClipboardPaste size={20} aria-hidden />{analysis.position}
          </PrimaryButton>
        </Card>
      } />
      {loadingPosition && <Modal label={analysis.position} onClose={() => setLoadingPosition(false)}>
        <div className="flex flex-col gap-4 max-h-[75dvh] overflow-y-auto">
          <div className="flex items-center justify-between">
            <h2 className="h2">{analysis.position}</h2>
            <button className="cursor-pointer p-2" aria-label={t.common.close} onClick={() => setLoadingPosition(false)}><X /></button>
          </div>
          <label className="flex flex-col gap-2">
            <span className="label text-muted">{analysis.paste}</span>
            <textarea autoFocus spellCheck={false} aria-invalid={err} value={input} onChange={e => { setInput(e.target.value); setErr(false); }}
              rows={5} placeholder="1. e4 e5 2. Nf3 Nc6"
              className="mono text-[16px] rounded-xl p-3 bg-card-soft border-2 border-line focus:border-cobalt" />
          </label>
          {err && <p role="alert" className="font-bold text-[var(--bad-text)]">{analysis.invalid}</p>}
          <PrimaryButton color="cobalt" small disabled={!input.trim()} onClick={load}>{analysis.load}</PrimaryButton>
        </div>
      </Modal>}
    </>
  );
}

function pvSan(fen: string, pv: string[]): string[] {
  const c = new Chess(fen);
  const out: string[] = [];
  for (const u of pv.slice(0, 8)) {
    try { const m = c.move({ from: u.slice(0, 2), to: u.slice(2, 4), promotion: u[4] }); out.push(m.san); } catch { break; }
  }
  return out;
}
