// Stockfish (WebAssembly) in Web Workers. Each engine runs one search at a time, results cached by FEN.
// Two engines: `engine` for analysis (eval bar, ratings, hints, reviews) and `botEngine` for the
// opponent's moves, so the bot never waits behind an analysis of the player's last move.
import { Chess } from 'chess.js';

export interface EngineLine {
  uci: string; san: string; pv: string[];
  /** Score from White's point of view. Mate scores also set `mate` (moves to mate, + = White mates). */
  cp: number; mate: number | null;
  /** Score from the side to move's point of view, mate counted as +-1000 cp (the classification rule). */
  score: number;
}
export interface EvalResult { fen: string; depth: number; lines: EngineLine[] }

const MATE_CP = 1000;

// The single-threaded build: in testing the multi-threaded one was several times slower in the browser.
const WORKER_URL = '/stockfish/stockfish-19-lite-single.js';
export const ENGINE_NAME = 'Stockfish 19 Lite';
export const ANALYSIS_DEPTH = 14;

/** Time caps (ms) so a search never stalls the UI: depth is the target, time the ceiling. */
const TIME_CAP: Record<number, number> = { 12: 1200, 14: 2000, 16: 3000 };

export type EngineStatus = 'idle' | 'loading' | 'ready' | 'error';

class Engine {
  private worker: Worker | null = null;
  private ready: Promise<void> | null = null;
  private status: EngineStatus = 'idle';
  private statusListeners = new Set<() => void>();
  private listeners = new Set<(l: string) => void>();
  private lock: Promise<unknown> = Promise.resolve();
  private cache = new Map<string, EvalResult>();

  private setStatus(next: EngineStatus) {
    if (this.status === next) return;
    this.status = next;
    this.statusListeners.forEach((fn) => fn());
  }

  getStatus = (): EngineStatus => this.status;

  subscribe = (fn: () => void): (() => void) => {
    this.statusListeners.add(fn);
    return () => { this.statusListeners.delete(fn); };
  };

  private init(): Promise<void> {
    if (this.ready) return this.ready;
    this.setStatus('loading');
    this.ready = new Promise<void>((resolve, reject) => {
      const w = new Worker(WORKER_URL);
      this.worker = w;
      w.onmessage = (e) => {
        const line = typeof e.data === 'string' ? e.data : String(e.data ?? '');
        if (line === 'uciok') {
          w.postMessage('setoption name Hash value 32');
          w.postMessage('isready');
        } else if (line === 'readyok' && !this.listeners.size) {
          this.setStatus('ready');
          resolve();
        }
        this.listeners.forEach((fn) => fn(line));
      };
      w.onerror = (err) => {
        this.ready = null;
        this.worker = null;
        this.setStatus('error');
        reject(new Error(err.message || 'Stockfish failed to load'));
      };
      w.postMessage('uci');
    });
    return this.ready;
  }

  private exclusive<T>(task: () => Promise<T>): Promise<T> {
    const run = this.lock.then(task, task);
    this.lock = run.catch(() => undefined);
    return run;
  }

  private waitReady(): Promise<void> {
    return new Promise((resolve) => {
      const on = (l: string) => { if (l === 'readyok') { this.listeners.delete(on); resolve(); } };
      this.listeners.add(on);
      this.worker!.postMessage('isready');
    });
  }

  /** Evaluate `fen` to `depth` with `multiPv` lines. Lines are sorted best first. `maxMs` caps the search time. */
  evaluate(fen: string, depth: number, multiPv = 1, maxMs?: number): Promise<EvalResult> {
    const chess = new Chess(fen);
    const legal = chess.moves({ verbose: true });
    const k = Math.max(1, Math.min(multiPv, legal.length));
    // A cached search at least as deep with at least as many lines answers this one.
    for (const [key, r] of this.cache) {
      if (key.startsWith(fen + '|') && r.depth >= depth && r.lines.length >= k) {
        return Promise.resolve({ ...r, lines: r.lines.slice(0, k) });
      }
    }
    if (legal.length === 0) {
      const res: EvalResult = { fen, depth, lines: [] };
      return Promise.resolve(res);
    }
    return this.exclusive(async () => {
      await this.init();
      await this.waitReady();
      const turn = chess.turn();
      const res = await new Promise<EvalResult>((resolve) => {
        const byPv = new Map<number, { depth: number; type: string; val: number; pv: string[] }>();
        const on = (line: string) => {
          if (line.startsWith('info ') && line.includes(' pv ') && !line.includes('bound')) {
            const d = Number(line.match(/\bdepth (\d+)/)?.[1] ?? 0);
            const mpv = Number(line.match(/\bmultipv (\d+)/)?.[1] ?? 1);
            const sc = line.match(/\bscore (cp|mate) (-?\d+)/);
            const pv = line.match(/\bpv (.+)$/)?.[1].trim().split(/\s+/) ?? [];
            if (sc && pv.length) byPv.set(mpv, { depth: d, type: sc[1], val: Number(sc[2]), pv });
          } else if (line.startsWith('bestmove')) {
            this.listeners.delete(on);
            const lines: EngineLine[] = [...byPv.entries()].sort((a, b) => a[0] - b[0]).map(([, l]) => {
              const stm = l.type === 'mate' ? (l.val > 0 ? MATE_CP : -MATE_CP) : l.val;
              const sign = turn === 'w' ? 1 : -1;
              const mate = l.type === 'mate' ? l.val * sign : null;
              const cp = l.type === 'mate' ? (l.val > 0 ? MATE_CP : -MATE_CP) * sign : l.val * sign;
              return { uci: l.pv[0], san: uciToSan(fen, l.pv[0]) ?? l.pv[0], pv: l.pv, cp, mate, score: stm };
            });
            lines.sort((a, b) => b.score - a.score);
            resolve({ fen, depth, lines });
          }
        };
        this.listeners.add(on);
        const w = this.worker!;
        w.postMessage(`setoption name MultiPV value ${k}`);
        w.postMessage(`position fen ${fen}`);
        const cap = maxMs ?? TIME_CAP[depth] ?? (depth > 16 ? 4000 : 0);
        w.postMessage(cap ? `go depth ${depth} movetime ${cap}` : `go depth ${depth}`);
      });
      if (this.cache.size > 3000) this.cache.clear();
      this.cache.set(`${fen}|${depth}|${k}`, res);
      return res;
    });
  }

  newGame() {
    if (this.worker) this.worker.postMessage('ucinewgame');
  }

  /** Load the engine ahead of its first search. */
  warm() {
    this.init().catch(() => { /* reported on first use */ });
  }
}

export const engine = new Engine();
export const botEngine = new Engine();

export function evaluate(fen: string, depth: number, multiPv = 1) {
  return engine.evaluate(fen, depth, multiPv);
}

export function uciToSan(fen: string, uci: string): string | null {
  try {
    const c = new Chess(fen);
    const m = c.move({ from: uci.slice(0, 2), to: uci.slice(2, 4), promotion: uci[4] });
    return m?.san ?? null;
  } catch { return null; }
}

/** Terminal positions have no lines: give them a score from White's view. */
export function terminalCp(fen: string): number | null {
  const c = new Chess(fen);
  if (c.isCheckmate()) return c.turn() === 'w' ? -MATE_CP : MATE_CP;
  if (c.isDraw() || c.isStalemate()) return 0;
  return null;
}

/** Win chance (0..100) for a centipawn score from the mover's point of view. */
export function winChance(cp: number): number {
  const c = Math.max(-MATE_CP, Math.min(MATE_CP, cp));
  return 50 + 50 * (2 / (1 + Math.exp(-0.00368208 * c)) - 1);
}

/** White's eval for a result (first line, or terminal). */
export function whiteCp(r: EvalResult | null | undefined): number {
  if (!r) return 0;
  const t = terminalCp(r.fen);
  if (t !== null) return t;
  return r.lines[0]?.cp ?? 0;
}
export function whiteMate(r: EvalResult | null | undefined): number | null {
  return r?.lines[0]?.mate ?? null;
}
