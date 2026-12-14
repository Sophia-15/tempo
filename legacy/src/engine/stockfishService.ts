import { Chess } from 'chess.js';
import { EngineDifficulty, EngineEval, EngineLine, EngineStrength } from '../types/chess';

export interface DifficultyConfig {
  id: EngineDifficulty;
  label: string;
  eloLabel: string;
  skillLevel: number;
  depth: number;
  movetimeMs: number;
  limitElo?: number;
}

export const ENGINE_DIFFICULTY_CONFIGS: Record<EngineDifficulty, DifficultyConfig> = {
  club: {
    id: 'club',
    label: 'Club',
    eloLabel: '~1200',
    skillLevel: 4,
    depth: 6,
    movetimeMs: 220,
    limitElo: 1320,
  },
  intermediate: {
    id: 'intermediate',
    label: 'Intermediate',
    eloLabel: '~1600',
    skillLevel: 10,
    depth: 9,
    movetimeMs: 320,
    limitElo: 1600,
  },
  advanced: {
    id: 'advanced',
    label: 'Advanced',
    eloLabel: '~2000',
    skillLevel: 15,
    depth: 12,
    movetimeMs: 420,
    limitElo: 2000,
  },
  master: {
    id: 'master',
    label: 'Master',
    eloLabel: '~2400',
    skillLevel: 18,
    depth: 14,
    movetimeMs: 550,
    limitElo: 2400,
  },
  full: {
    id: 'full',
    label: 'Max NNUE',
    eloLabel: '3200+',
    skillLevel: 20,
    depth: 15,
    movetimeMs: 700,
  },
};

interface ParsedInfoLine {
  depth: number;
  multipv: number;
  type: 'cp' | 'mate';
  value: number; // White perspective
  pvUci: string[];
}

interface StockfishManifest {
  workerFile?: string;
  engines?: {
    full?: { multi?: string | null; single?: string | null };
    lite?: { multi?: string | null; single?: string | null };
  };
}

function getTurnFromFen(fen: string): 'w' | 'b' {
  const parts = fen.split(' ');
  return parts[1] === 'b' ? 'b' : 'w';
}

export function supportsMultiThreadWasm(): boolean {
  try {
    return (
      typeof self !== 'undefined' &&
      Boolean((self as unknown as { crossOriginIsolated?: boolean }).crossOriginIsolated) &&
      typeof SharedArrayBuffer !== 'undefined'
    );
  } catch {
    return false;
  }
}

export function getDefaultThreadCount(): number {
  if (!supportsMultiThreadWasm()) return 1;
  const cores = typeof navigator !== 'undefined' ? navigator.hardwareConcurrency || 2 : 2;
  return Math.max(1, Math.min(4, cores - 1));
}

export function uciPvToSan(fen: string, pvUci: string[], maxMoves = 8): string[] {
  const chess = new Chess(fen);
  const result: string[] = [];
  for (let i = 0; i < Math.min(pvUci.length, maxMoves); i++) {
    const uci = pvUci[i];
    if (!uci || uci.length < 4) break;
    try {
      const move = chess.move({
        from: uci.slice(0, 2),
        to: uci.slice(2, 4),
        promotion: uci.length >= 5 ? uci[4] : undefined,
      });
      if (!move) break;
      result.push(move.san);
    } catch {
      break;
    }
  }
  return result;
}

function parseUciInfo(line: string, turn: 'w' | 'b'): ParsedInfoLine | null {
  if (!line.startsWith('info ') || !line.includes(' score ') || !line.includes(' pv ')) {
    return null;
  }
  // Ignore lowerbound/upperbound unstable Aspiration window lines
  if (line.includes(' upperbound ') || line.includes(' lowerbound ')) {
    return null;
  }

  const depthMatch = line.match(/\bdepth\s+(\d+)/);
  const multipvMatch = line.match(/\bmultipv\s+(\d+)/);
  const scoreMatch = line.match(/\bscore\s+(cp|mate)\s+(-?\d+)/);
  const pvMatch = line.match(/\bpv\s+(.+)$/);

  if (!depthMatch || !scoreMatch || !pvMatch) return null;

  const depth = parseInt(depthMatch[1], 10);
  const multipv = multipvMatch ? parseInt(multipvMatch[1], 10) : 1;
  const type = scoreMatch[1] as 'cp' | 'mate';
  const rawVal = parseInt(scoreMatch[2], 10);
  // Stockfish always reports score from the side-to-move's perspective -> convert to White's perspective
  const value = turn === 'w' ? rawVal : -rawVal;
  const pvUci = pvMatch[1].trim().split(/\s+/);

  return { depth, multipv, type, value, pvUci };
}

function formatEngineLabel(file: string, isMultiThreaded: boolean): string {
  const versionMatch = file.match(/stockfish-(\d+)/i);
  const ver = versionMatch ? versionMatch[1] : '19';
  const isLite = /lite/i.test(file);
  const tier = isLite ? 'Lite' : 'NNUE';
  return `Stockfish ${ver} ${tier}${isMultiThreaded ? ' MT' : ''}`;
}

async function resolveWorkerUrl(
  strength: EngineStrength
): Promise<{ url: string; engineName: string; isMultiThreaded: boolean }> {
  const canMulti = supportsMultiThreadWasm();

  try {
    const res = await fetch('/stockfish/manifest.json', { cache: 'no-store' });
    if (res.ok) {
      const data = (await res.json()) as StockfishManifest;
      const tier = strength === 'full' ? data.engines?.full : data.engines?.lite;
      const fallbackTier = strength === 'full' ? data.engines?.lite : data.engines?.full;

      const chosenMulti = canMulti ? tier?.multi || null : null;
      const chosenSingle = tier?.single || null;
      const chosen =
        chosenMulti ||
        chosenSingle ||
        (canMulti ? fallbackTier?.multi : null) ||
        fallbackTier?.single ||
        data.workerFile;

      if (chosen) {
        const isMulti = !/-single\./i.test(chosen) && canMulti;
        return {
          url: `/stockfish/${chosen}`,
          engineName: formatEngineLabel(chosen, isMulti),
          isMultiThreaded: isMulti,
        };
      }
    }
  } catch {
    // ignore
  }

  const fallbackFile =
    strength === 'full'
      ? canMulti
        ? 'stockfish-19.js'
        : 'stockfish-19-single.js'
      : canMulti
      ? 'stockfish-19-lite.js'
      : 'stockfish-19-lite-single.js';

  return {
    url: `/stockfish/${fallbackFile}`,
    engineName: formatEngineLabel(fallbackFile, canMulti),
    isMultiThreaded: canMulti,
  };
}

/**
 * Manages a dedicated Stockfish Web Worker instance with Full NNUE / Lite profile switching,
 * multi-threaded WASM support (when cross-origin isolated), UCI Hash/Threads tuning,
 * synchronous batch evaluation, and streaming MultiPV live analysis.
 */
export class StockfishWorkerClient {
  private worker: Worker | null = null;
  private readyPromise: Promise<void> | null = null;
  private listeners: Set<(line: string) => void> = new Set();
  /** Searches run one at a time: overlapping `stop`/`go` commands make a search lose its answer. */
  private lock: Promise<unknown> = Promise.resolve();
  private strength: EngineStrength;
  private threads: number;
  private isMultiThreaded = false;
  public engineName = 'Stockfish 19 NNUE';

  constructor(strength: EngineStrength = 'full', threads = getDefaultThreadCount()) {
    this.strength = strength;
    this.threads = threads;
  }

  getStrength(): EngineStrength {
    return this.strength;
  }

  getIsMultiThreaded(): boolean {
    return this.isMultiThreaded;
  }

  setStrength(strength: EngineStrength, threads = getDefaultThreadCount()) {
    if (this.strength === strength && this.threads === threads) return;
    this.terminate();
    this.strength = strength;
    this.threads = threads;
  }

  async init(): Promise<void> {
    if (this.readyPromise) return this.readyPromise;

    this.readyPromise = (async () => {
      const { url, engineName, isMultiThreaded } = await resolveWorkerUrl(this.strength);
      this.engineName = engineName;
      this.isMultiThreaded = isMultiThreaded;

      await new Promise<void>((resolve, reject) => {
        try {
          const worker = new Worker(url);
          this.worker = worker;

          const hashMb = this.strength === 'full' ? 64 : 32;
          const activeThreads = isMultiThreaded ? Math.max(1, this.threads) : 1;

          const onInitMessage = (event: MessageEvent) => {
            const line = typeof event.data === 'string' ? event.data : String(event.data ?? '');
            if (line.startsWith('id name ')) {
              const rawName = line.replace('id name ', '').trim();
              const tierLabel = this.strength === 'full' ? 'NNUE' : 'Lite';
              const mtSuffix = isMultiThreaded && activeThreads > 1 ? ` (${activeThreads}T)` : '';
              this.engineName = rawName.includes('NNUE') || rawName.includes('Lite')
                ? `${rawName}${mtSuffix}`
                : `${rawName} ${tierLabel}${mtSuffix}`;
            }
            if (line === 'readyok') {
              worker.removeEventListener('message', onInitMessage);
              resolve();
            }
            if (line === 'uciok') {
              if (isMultiThreaded && activeThreads > 1) {
                worker.postMessage(`setoption name Threads value ${activeThreads}`);
              }
              worker.postMessage(`setoption name Hash value ${hashMb}`);
              worker.postMessage('isready');
            }
          };

          worker.addEventListener('message', onInitMessage);
          worker.addEventListener('message', (event: MessageEvent) => {
            const line = typeof event.data === 'string' ? event.data : String(event.data ?? '');
            for (const fn of this.listeners) {
              fn(line);
            }
          });
          worker.addEventListener('error', (err) => {
            reject(new Error(`Stockfish Worker error: ${err.message || 'failed to load'}`));
          });

          worker.postMessage('uci');
        } catch (err) {
          reject(err);
        }
      });
    })();

    return this.readyPromise;
  }

  private send(cmd: string) {
    this.worker?.postMessage(cmd);
  }

  /**
   * Clear transposition tables between games.
   */
  async newGame(signal?: AbortSignal): Promise<void> {
    await this.init();
    await this.syncReady(signal);
    this.send('ucinewgame');
    await this.syncReady(signal);
  }

  /**
   * Flush any in-flight search by sending `stop` + `isready` and awaiting `readyok`.
   * This guarantees stale `info` / `bestmove` messages from a previous search
   * are completely drained before the next search begins.
   */
  private syncReady(signal?: AbortSignal): Promise<void> {
    return new Promise((resolve, reject) => {
      if (signal?.aborted) {
        reject(new DOMException('Analysis aborted', 'AbortError'));
        return;
      }

      const cleanup = () => {
        this.listeners.delete(onLine);
        signal?.removeEventListener('abort', onAbort);
      };

      const onAbort = () => {
        cleanup();
        reject(new DOMException('Analysis aborted', 'AbortError'));
      };

      const onLine = (line: string) => {
        if (line === 'readyok') {
          cleanup();
          resolve();
        }
      };

      signal?.addEventListener('abort', onAbort);
      this.listeners.add(onLine);
      this.send('stop');
      this.send('isready');
    });
  }

  stop() {
    this.send('stop');
  }

  /** Run `task` after every earlier search has finished (or failed). */
  private exclusive<T>(task: () => Promise<T>): Promise<T> {
    const run = this.lock.then(task, task);
    this.lock = run.catch(() => undefined);
    return run;
  }

  terminate() {
    this.lock = Promise.resolve();
    this.listeners.clear();
    this.worker?.terminate();
    this.worker = null;
    this.readyPromise = null;
  }

  /**
   * Evaluate a single FEN synchronously to a given depth (used for full-game batch review).
   */
  async evaluatePosition(
    fen: string,
    depth = 15,
    multiPv = 2,
    signal?: AbortSignal
  ): Promise<{ primary: EngineEval; lines: EngineLine[] }> {
    return this.exclusive(() => this.evaluatePositionNow(fen, depth, multiPv, signal));
  }

  private async evaluatePositionNow(
    fen: string,
    depth: number,
    multiPv: number,
    signal?: AbortSignal
  ): Promise<{ primary: EngineEval; lines: EngineLine[] }> {
    await this.init();

    // Quick check for terminal positions (checkmate / stalemate)
    const chess = new Chess(fen);
    if (chess.isCheckmate()) {
      const loser = chess.turn();
      const primary: EngineEval = {
        type: 'mate',
        value: loser === 'w' ? -1 : 1,
        depth,
        bestMoveUci: '',
        pvUci: [],
        source: 'local',
      };
      return { primary, lines: [] };
    }
    if (chess.isDraw()) {
      return {
        primary: { type: 'cp', value: 0, depth, bestMoveUci: '', pvUci: [], source: 'local' },
        lines: [],
      };
    }

    const turn = getTurnFromFen(fen);
    const legalMoves = chess.moves();
    const effectiveMultiPv = Math.min(multiPv, Math.max(1, legalMoves.length));

    await this.syncReady(signal);

    return new Promise((resolve, reject) => {
      if (signal?.aborted) {
        reject(new DOMException('Analysis aborted', 'AbortError'));
        return;
      }

      const linesMap = new Map<number, ParsedInfoLine>();
      let finished = false;

      const cleanup = () => {
        this.listeners.delete(onLine);
        signal?.removeEventListener('abort', onAbort);
      };

      const onAbort = () => {
        if (finished) return;
        finished = true;
        this.send('stop');
        cleanup();
        reject(new DOMException('Analysis aborted', 'AbortError'));
      };

      signal?.addEventListener('abort', onAbort);

      const onLine = (line: string) => {
        if (finished) return;

        if (line.startsWith('info ')) {
          const parsed = parseUciInfo(line, turn);
          if (parsed) {
            const existing = linesMap.get(parsed.multipv);
            if (!existing || parsed.depth >= existing.depth) {
              linesMap.set(parsed.multipv, parsed);
            }
          }
        } else if (line.startsWith('bestmove')) {
          finished = true;
          cleanup();
          const bestMoveToken = line.split(/\s+/)[1] || '';
          const bestMoveUci = bestMoveToken === '(none)' ? '' : bestMoveToken;

          const sorted = Array.from(linesMap.values()).sort((a, b) => a.multipv - b.multipv);
          const top = sorted[0];

          const primary: EngineEval = top
            ? {
                type: top.type,
                value: top.value,
                depth: top.depth,
                bestMoveUci: bestMoveUci || top.pvUci[0] || '',
                pvUci: top.pvUci,
                source: 'local',
              }
            : {
                type: 'cp',
                value: 0,
                depth,
                bestMoveUci,
                pvUci: bestMoveUci ? [bestMoveUci] : [],
                source: 'local',
              };

          const engineLines: EngineLine[] = sorted.map((l) => ({
            multipv: l.multipv,
            type: l.type,
            value: l.value,
            depth: l.depth,
            pvUci: l.pvUci,
            pvSan: uciPvToSan(fen, l.pvUci, 8),
          }));

          resolve({ primary, lines: engineLines });
        }
      };

      this.listeners.add(onLine);
      this.send('setoption name UCI_LimitStrength value false');
      this.send('setoption name Skill Level value 20');
      this.send(`setoption name MultiPV value ${effectiveMultiPv}`);
      this.send(`position fen ${fen}`);
      this.send(`go depth ${depth}`);
    });
  }

  /**
   * Pick a move to play as an opponent calibrated to a target difficulty level.
   * Restores full strength automatically on subsequent evaluatePosition calls.
   */
  async getBestMoveForDifficulty(
    fen: string,
    difficulty: EngineDifficulty,
    signal?: AbortSignal
  ): Promise<string> {
    return this.exclusive(() => this.getBestMoveNow(fen, difficulty, signal));
  }

  private async getBestMoveNow(fen: string, difficulty: EngineDifficulty, signal?: AbortSignal): Promise<string> {
    await this.init();

    const chess = new Chess(fen);
    const legal = chess.moves({ verbose: true });
    if (legal.length === 0) return '';
    if (legal.length === 1) {
      return `${legal[0].from}${legal[0].to}${legal[0].promotion || ''}`;
    }

    const cfg = ENGINE_DIFFICULTY_CONFIGS[difficulty];
    await this.syncReady(signal);

    return new Promise((resolve, reject) => {
      if (signal?.aborted) {
        reject(new DOMException('Engine move aborted', 'AbortError'));
        return;
      }

      let finished = false;

      const cleanup = () => {
        this.listeners.delete(onLine);
        signal?.removeEventListener('abort', onAbort);
      };

      const onAbort = () => {
        if (finished) return;
        finished = true;
        this.send('stop');
        cleanup();
        reject(new DOMException('Engine move aborted', 'AbortError'));
      };

      signal?.addEventListener('abort', onAbort);

      const onLine = (line: string) => {
        if (finished) return;
        if (line.startsWith('bestmove')) {
          finished = true;
          cleanup();
          const token = line.split(/\s+/)[1] || '';
          resolve(token === '(none)' ? '' : token);
        }
      };

      this.listeners.add(onLine);
      this.send('setoption name MultiPV value 1');
      if (cfg.limitElo) {
        this.send('setoption name UCI_LimitStrength value true');
        this.send(`setoption name UCI_Elo value ${cfg.limitElo}`);
      } else {
        this.send('setoption name UCI_LimitStrength value false');
      }
      this.send(`setoption name Skill Level value ${cfg.skillLevel}`);
      this.send(`position fen ${fen}`);
      this.send(`go depth ${cfg.depth} movetime ${cfg.movetimeMs}`);
    });
  }

  /**
   * Stream continuous live engine lines for the interactive analysis board.
   */
  async startLiveAnalysis(
    fen: string,
    depth: number,
    multiPv: number,
    onUpdate: (lines: EngineLine[]) => void
  ): Promise<() => void> {
    await this.init();

    const chess = new Chess(fen);
    if (chess.isGameOver()) {
      if (chess.isCheckmate()) {
        onUpdate([
          {
            multipv: 1,
            type: 'mate',
            value: chess.turn() === 'w' ? -1 : 1,
            depth,
            pvUci: [],
            pvSan: ['#'],
          },
        ]);
      } else {
        onUpdate([
          {
            multipv: 1,
            type: 'cp',
            value: 0,
            depth,
            pvUci: [],
            pvSan: ['½-½'],
          },
        ]);
      }
      return () => {};
    }

    const turn = getTurnFromFen(fen);
    const legalCount = chess.moves().length;
    const effectiveMultiPv = Math.min(multiPv, Math.max(1, legalCount));
    const linesMap = new Map<number, ParsedInfoLine>();
    let active = true;
    let lastEmit = 0;

    const emit = (force = false) => {
      const now = performance.now();
      if (!force && now - lastEmit < 110) return;
      lastEmit = now;

      const sorted = Array.from(linesMap.values())
        .sort((a, b) => a.multipv - b.multipv)
        .map((l) => ({
          multipv: l.multipv,
          type: l.type,
          value: l.value,
          depth: l.depth,
          pvUci: l.pvUci,
          pvSan: uciPvToSan(fen, l.pvUci, 8),
        }));

      if (sorted.length > 0) {
        onUpdate(sorted);
      }
    };

    const onLine = (line: string) => {
      if (!active) return;
      if (line.startsWith('info ')) {
        const parsed = parseUciInfo(line, turn);
        if (parsed) {
          linesMap.set(parsed.multipv, parsed);
          emit(false);
        }
      } else if (line.startsWith('bestmove')) {
        emit(true);
      }
    };

    await this.syncReady();
    if (!active) return () => {};

    this.listeners.add(onLine);
    this.send('setoption name UCI_LimitStrength value false');
    this.send('setoption name Skill Level value 20');
    this.send(`setoption name MultiPV value ${effectiveMultiPv}`);
    this.send(`position fen ${fen}`);
    this.send(`go depth ${depth}`);

    return () => {
      active = false;
      this.listeners.delete(onLine);
      this.send('stop');
    };
  }
}
