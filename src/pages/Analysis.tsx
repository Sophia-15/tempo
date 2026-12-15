import { useEffect, useMemo, useState } from 'react';
import { Chess } from 'chess.js';
import { ChevronLeft, ChevronRight, RefreshCw } from 'lucide-react';
import Board, { checkSquare, mateSquare, type BoardMove } from '../components/Board';
import EvalBar from '../components/EvalBar';
import MoveList from '../components/MoveList';
import { Layout } from './Play';
import { EvalChip, PrimaryButton, SecondaryButton } from '../components/ui';
import { t } from '../content/strings';
import { evaluate, whiteCp, whiteMate, type EvalResult } from '../lib/engine';
import { playMoveSound } from '../lib/sound';

export default function Analysis() {
  const [startFen, setStartFen] = useState(new Chess().fen());
  const [sans, setSans] = useState<string[]>([]);
  const [ply, setPly] = useState(0);
  const [flip, setFlip] = useState(false);
  const [input, setInput] = useState('');
  const [err, setErr] = useState(false);
  const [ev, setEv] = useState<EvalResult | null>(null);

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
    evaluate(fen, 14, 2).then((r) => alive && setEv(r)).catch(() => {});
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
      setErr(false);
    } catch { setErr(true); }
  };

  const turn = fen.split(' ')[1];
  const mate = mateSquare(fen);
  return (
    <div className="flex flex-col gap-5">
      <h1 className="h1">{t.analysis.title}</h1>
      <Layout board={
        <div className="flex gap-3">
          <EvalBar cp={whiteCp(ev)} mate={whiteMate(ev)} orientation={flip ? 'black' : 'white'} />
          <Board fen={fen} orientation={flip ? 'black' : 'white'} interactive movable={turn as 'w' | 'b'} onMove={onMove} lastMove={lastMove}
            mate={mate} check={mate ? null : checkSquare(fen)}
            arrows={ev?.fen === fen && ev.lines[0] ? [{ from: ev.lines[0].uci.slice(0, 2), to: ev.lines[0].uci.slice(2, 4), color: 'var(--arrow-best)' }] : []} label={t.a11y.boards.analysis} />
        </div>
      } panel={
        <div className="card flex flex-col gap-4">
          <div className="flex flex-col gap-2">
            <div className="label text-muted">{t.analysis.engine}</div>
            {ev?.fen === fen && ev.lines.length ? ev.lines.map((l, i) => (
              <div key={i} className="flex items-center gap-3 rounded-[8px] bg-card-soft px-3 py-2">
                <EvalChip cp={l.cp} mate={l.mate} />
                <span className="mono text-[15px] truncate">{pvSan(fen, l.pv).join(' ')}</span>
              </div>
            )) : <div className="h-[44px] rounded-[8px] bg-card-soft" />}
          </div>
          <MoveList moves={sans.map((s) => ({ san: s }))} active={ply - 1} onPick={(i) => setPly(i + 1)} startsBlack={startFen.split(' ')[1] === 'b'} startNumber={Number(startFen.split(' ')[5])} className="h-[180px]" />
          <div className="grid grid-cols-3 gap-2">
            <SecondaryButton aria-label={t.a11y.prevMove} onClick={() => setPly(Math.max(0, ply - 1))}><ChevronLeft aria-hidden /></SecondaryButton>
            <SecondaryButton aria-label={t.a11y.nextMove} onClick={() => setPly(Math.min(sans.length, ply + 1))}><ChevronRight aria-hidden /></SecondaryButton>
            <SecondaryButton aria-label={t.analysis.flip} onClick={() => setFlip(!flip)}><RefreshCw size={20} aria-hidden /></SecondaryButton>
          </div>
          <label className="flex flex-col gap-1.5">
            <span className="label text-muted">{t.analysis.paste}</span>
            <textarea value={input} onChange={(e) => { setInput(e.target.value); setErr(false); }} rows={3} className="mono text-[14px] rounded-[10px] p-3 bg-card outline-none focus:border-ink" style={{ border: '2px solid var(--line)' }} />
          </label>
          {err && <p style={{ color: 'var(--bad-text)' }}>{t.analysis.invalid}</p>}
          <div className="grid grid-cols-2 gap-2">
            <PrimaryButton color="cobalt" small onClick={load}>{t.analysis.load}</PrimaryButton>
            <SecondaryButton onClick={() => { setStartFen(new Chess().fen()); setSans([]); setPly(0); }}>{t.analysis.start}</SecondaryButton>
          </div>
        </div>
      } />
    </div>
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
