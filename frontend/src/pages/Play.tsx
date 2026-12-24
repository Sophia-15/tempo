import BackLink from '../components/BackLink';
import PieceArt from '../components/PieceArt';
import { useWidePage } from '../components/useWidePage';
import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import { useNavigate, useSearchParams } from 'react-router-dom';
import { Chess } from 'chess.js';
import { Clock2, Equal, Shuffle, TrendingDown, TrendingUp } from 'lucide-react';
import Board, { checkSquare, mateSquare, stalemateSquare, type BoardMove } from '../components/Board';
import EvalBar from '../components/EvalBar';
import MoveList from '../components/MoveList';
import { CharacterAvatar, Chip, Modal, PlayerBar, PrimaryButton, SecondaryButton, Pill, Tico, CoachBubble } from '../components/ui';
import { EngineLoader, useEngineStatus } from '../components/Loading';
import { recommendedId } from '../lib/gameMeta';
import { CHARACTERS, OTTO, characterById, pickLine } from '../content/characters';
import { t } from '../content/strings';
import { useStore } from '../lib/store';
import { useAuth } from '../lib/auth';
import { usePrefs } from '../lib/prefs';
import { usePrepareGame } from '../lib/puzzleFinder';
import { evaluate, engine, botEngine, winChance, whiteCp, whiteMate, type EvalResult } from '../lib/engine';
import { botMove } from '../lib/bots';
import { loadEco, openingOf } from '../lib/eco';
import { rateLive, moveNumberLabel, sacrificeSize } from '../lib/classify';
import { explainRatedMove, materialBalance } from '../lib/explainMove';
import { RATING_META } from '../lib/ratingMeta';
import { playMoveSound, sound } from '../lib/sound';
import type { Arrow, Character, ChatSituation, Game, MoveRating } from '../lib/types';
import { openingName } from '../lib/openingNames';

type TimeId = 'casual' | '10' | '5' | '3';
type SideId = 'w' | 'random' | 'b';
interface EndState { result: Game['result']; reason: Game['endReason']; game?: Game }

const START_FEN = new Chess().fen();

const fmtClock = (ms: number) => {
  const s = Math.max(0, Math.ceil(ms / 1000));
  return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`;
};

function GameStats({ balance, clock, active }: { balance?: number; clock: string | null; active: boolean }) {
  if (balance === undefined && !clock) return null;
  const points = balance ?? 0;
  const score = points > 0 ? `+${points}` : String(points);
  const Trend = points > 0 ? TrendingUp : points < 0 ? TrendingDown : Equal;
  const tone = points > 0 ? 'good' : points < 0 ? 'bad' : 'cobalt';
  return (
    <div className="game-stats">
      {balance !== undefined && (
        <span role="status" title={`${t.play.material} ${score}`} style={{ color: `var(--${tone}-text)` }}>
          <Trend aria-hidden strokeWidth={3} style={{ background: `var(--${tone}-tint)` }} />
          <span className="sr-only">{t.play.material} </span>
          <span className="num">{score}</span>
          <span className="game-unit">{t.play.pointUnit(Math.abs(points))}</span>
        </span>
      )}
      {clock && (
        <span className="game-clock num" data-active={active}>
          <Clock2 aria-hidden strokeWidth={2.6} />
          <span className="sr-only">{t.a11y.timeLeft} </span>
          <span>{clock}</span>
        </span>
      )}
    </div>
  );
}

export default function Play() {
  const [params] = useSearchParams();
  const navigate = useNavigate();
  const player = useStore((s) => s.player);
  const userAvatar = useAuth((s) => (s.status === 'authenticated' ? s.user?.avatarUrl || undefined : undefined));
  const recordGame = useStore((s) => s.recordGame);
  const prefs = usePrefs();
  const showBadges = prefs.liveReview && prefs.liveBadges;
  const showTips = prefs.liveReview && prefs.liveTips;
  const showEvalBar = prefs.liveReview && prefs.liveEvalBar;
  const needLiveEval = showBadges || showTips || showEvalBar;
  const botEngineStatus = useEngineStatus(botEngine);
  const evalEngineStatus = useEngineStatus(engine);
  const stockfishLoading = botEngineStatus === 'loading' || (needLiveEval && evalEngineStatus === 'loading');

  // Start warming Stockfish as soon as Play opens so it's ready by the first move.
  useEffect(() => {
    botEngine.warm();
    if (needLiveEval && botEngine !== engine) engine.warm();
  }, [needLiveEval]);

  const startFenParam = params.get('fen');
  const [charId, setCharId] = useState(params.get('c') ?? recommendedId(player.rapid.value));
  const [time, setTime] = useState<TimeId>('casual');
  const [side, setSide] = useState<SideId>('w');
  const char = characterById(charId);

  const [phase, setPhase] = useState<'setup' | 'game'>('setup');
  const [startFen, setStartFen] = useState(START_FEN);
  const [sans, setSans] = useState<string[]>([]);
  const [fens, setFens] = useState<string[]>(() => [START_FEN]);
  const [lastMove, setLastMove] = useState<{ from: string; to: string } | null>(null);
  const [playerColor, setPlayerColor] = useState<'w' | 'b'>('w');
  const [clocks, setClocks] = useState<{ w: number; b: number } | null>(null);
  const [chat, setChat] = useState<ChatMsg[]>([]);
  const [evalRes, setEvalRes] = useState<EvalResult | null>(null);
  const [thinking, setThinking] = useState(false);
  const [botError, setBotError] = useState<string | null>(null);
  const [hint, setHint] = useState<Arrow | null>(null);
  const [end, setEnd] = useState<EndState | null>(null);
  usePrepareGame(end?.game?.id);
  const [showEnd, setShowEnd] = useState(false);
  const [confirmResign, setConfirmResign] = useState(false);
  const token = useRef(0);
  // Live move ratings: each ply is rated once both its positions have an evaluation.
  const [ratings, setRatings] = useState<(MoveRating | null)[]>([]);
  const evals = useRef(new Map<string, EvalResult>());
  const plies = useRef<{ before: string; after: string; uci: string; san: string; rating?: MoveRating; explained?: boolean }[]>([]);
  const chatId = useRef(0);
  const chatRef = useRef<HTMLDivElement>(null);
  const saidLosing = useRef(false);
  const fen = fens[fens.length - 1];

  useEffect(() => {
    if (chatRef.current) chatRef.current.scrollTop = chatRef.current.scrollHeight;
  }, [chat]);

  const say = useCallback((text: string, who: ChatMsg['who'] = 'bot') => {
    setChat((c) => [...c, { id: chatId.current++, text, who }].slice(-60));
  }, []);
  const botSays = useCallback((c: Character, s: ChatSituation) => say(pickLine(c, s)), [say]);

  /** Have the opponent character explain why ply `idx` got its rating (`??`, `?`, `?!`, or a good move). */
  const explainPly = useCallback((idx: number, c: Character = char, pc: 'w' | 'b' = playerColor) => {
    const p = plies.current[idx];
    if (!p?.rating) return;
    const isPlayer = p.before.split(' ')[1] === pc;
    const { text, bestSan } = explainRatedMove(p.before, p.uci, evals.current.get(p.before), evals.current.get(p.after), p.rating, isPlayer);
    if (!text) return;
    const isWeak = WEAK.has(p.rating);
    const lead = isPlayer && isWeak
      ? `${pickLine(c, p.rating === 'blunder' ? 'explainBlunder' : 'explainSlip')} `
      : '';
    const title = `${moveNumberLabel(p.before)}${p.san} · ${RATING_META[p.rating].label}`;
    const key = `${idx}:${p.uci}`;
    setChat((cs) => {
      if (cs.length && cs[cs.length - 1].plyKey === key) return cs;
      return [...cs, {
        id: chatId.current++,
        who: 'bot' as const,
        plyKey: key,
        rating: p.rating,
        title,
        bestSan,
        tint: isWeak ? RATING_META[p.rating!].tint : undefined,
        text: `${lead}${text}`,
      }].slice(-60);
    });
  }, [char, playerColor]);


  // Endgame practice links start straight into a game.
  useEffect(() => {
    if (startFenParam) startGame(startFenParam);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [startFenParam]);

  useEffect(() => () => { token.current++; }, []);

  function startGame(fromFen?: string) {
    const f = fromFen ?? START_FEN;
    const pc: 'w' | 'b' = fromFen ? (f.split(' ')[1] as 'w' | 'b') : side === 'random' ? (Math.random() < 0.5 ? 'w' : 'b') : side;
    token.current++;
    engine.newGame();
    botEngine.warm();
    if (botEngine !== engine) botEngine.newGame();
    setStartFen(f);
    setFens([f]);
    setSans([]);
    setLastMove(null);
    setPlayerColor(pc);
    setClocks(time === 'casual' || fromFen ? null : { w: Number(time) * 60000, b: Number(time) * 60000 });
    setEnd(null);
    setShowEnd(false);
    setHint(null);
    setEvalRes(null);
    setBotError(null);
    setRatings([]);
    setChat([]);
    evals.current.clear();
    plies.current = [];
    loadEco().catch(() => {});
    setConfirmResign(false);
    saidLosing.current = false;
    setPhase('game');
    botSays(char, 'start');
    updateEval(f, token.current, pc);
    if (new Chess(f).turn() !== pc) runBot(f, [], token.current, pc);
  }

  /** Store an evaluation and rate any move it completes. Each move is rated once, kept on its ply. */
  const gotEval = (r: EvalResult, pc: 'w' | 'b' = playerColor) => {
    evals.current.set(r.fen, r);
    plies.current.forEach((p, i) => {
      if (p.rating) return;
      const b = evals.current.get(p.before), a = evals.current.get(p.after);
      if (!b || !a) return;
      const rating = rateLive(p.before, b, p.uci, p.after, a, i);
      p.rating = rating;
      setRatings((rs) => {
        if (rs[i]) return rs;
        const next = [...rs];
        next[i] = rating;
        return next;
      });
      // Automatically have the character explain the player's recent weak moves (`??`, `?`, `?!`).
      const pr = usePrefs.getState();
      const isPlayer = p.before.split(' ')[1] === pc;
      if (pr.liveReview && pr.liveTips && isPlayer && !p.explained && WEAK.has(rating) && i >= plies.current.length - 2) {
        p.explained = true;
        explainPly(i, char, pc);
      }
    });
  };
  const addPly = (before: string, after: string, uci: string, san: string, pc: 'w' | 'b' = playerColor) => {
    plies.current.push({ before, after, uci, san });
    const a = evals.current.get(after);
    if (a) gotEval(a, pc);
  };

  /** Analyse the position once the piece has landed, so the slide is never interrupted. */
  const updateEval = (f: string, tok: number, pc: 'w' | 'b' = playerColor) => {
    const pr = usePrefs.getState();
    if (!pr.liveReview || (!pr.liveBadges && !pr.liveTips && !pr.liveEvalBar)) return;
    wait(SETTLE_MS).then(() => (tok === token.current ? evaluate(f, 12, 1) : Promise.reject())).then((r) => { if (tok === token.current) { setEvalRes(r); gotEval(r, pc); } }).catch(() => {});
  };

  const finishGame = useCallback(async (result: Game['result'], reason: Game['endReason'], finalSans: string[], pc: 'w' | 'b') => {
    const tok = token.current;
    const c = new Chess(startFen);
    for (const s of finalSans) c.move(s);
    const me = player.name || t.common.you;
    c.setHeader('Event', 'Tempo game');
    c.setHeader('Date', new Date().toISOString().slice(0, 10).replace(/-/g, '.'));
    c.setHeader('White', pc === 'w' ? me : char.name);
    c.setHeader('Black', pc === 'b' ? me : char.name);
    c.setHeader('Result', result);
    const replay = new Chess(startFen);
    const fs: string[] = [];
    for (const s of finalSans) { replay.move(s); fs.push(replay.fen()); }
    const isStd = startFen === START_FEN;
    const game: Game = {
      id: crypto.randomUUID(), opponentId: char.id, playerColor: pc, timeControl: time === 'casual' || !isStd ? null : `${time}+0`,
      playerRating: player.rapid.value, opponentRating: char.rating,
      pgn: c.pgn(), result, endReason: reason, opening: isStd ? openingOf(fs) ?? undefined : undefined,
      playedAt: new Date().toISOString(), startFen: isStd ? undefined : startFen,
    };
    const playerWon = (result === '1-0') === (pc === 'w') && result !== '1/2-1/2';
    botSays(char, result === '1/2-1/2' ? 'draw' : playerWon ? 'playerWins' : 'botWins');
    if (reason === 'stalemate') say(t.play.stalemateCoach(c.turn() === pc ? null : char.first), 'otto');
    sound.playGameEnd();
    setEnd({ result, reason });
    if (reason === 'stalemate') {
      // Let the final move land and the stalemate badge pop on the trapped king before the modal opens.
      window.setTimeout(() => { if (tok === token.current) setShowEnd(true); }, 550);
    } else {
      setShowEnd(true);
    }
    if (finalSans.length === 0 && reason === 'resign') return; // nothing to save
    const saved = await recordGame(game);
    if (tok === token.current) setEnd({ result, reason, game: saved });
  }, [startFen, player.name, char, time, recordGame, botSays, say]);

  /** After any move: check for the end of the game. Returns true if the game ended. */
  const checkEnd = (c: Chess, finalSans: string[], pc: 'w' | 'b') => {
    if (c.isCheckmate()) { finishGame(c.turn() === 'w' ? '0-1' : '1-0', 'mate', finalSans, pc); return true; }
    if (c.isStalemate()) { finishGame('1/2-1/2', 'stalemate', finalSans, pc); return true; }
    if (c.isDraw()) { finishGame('1/2-1/2', 'draw', finalSans, pc); return true; }
    return false;
  };

  /**
   * The bot's turn. If `rated` is given (the player just moved), the bot first lets the player's move
   * be rated and the badge show, then pauses a moment, longer for a notable move, before replying.
   * Its own search runs meanwhile on a separate engine, so the wait is never two searches in a row.
   */
  const runBot = async (f: string, hist: string[], tok: number, pc: 'w' | 'b', rated?: Promise<MoveRating | null>) => {
    setThinking(true);
    setBotError(null);
    // A short human-looking pause, overlapping the search (not added to it).
    const delay = 300 + Math.random() * 600;
    const shown = rated
      ? Promise.race([rated.then((r) => wait(r && NOTABLE.has(r) ? 1300 : 700)), wait(5000)])
      : Promise.resolve();
    const isStd = startFenParam ? false : true;
    try {
      const [choice] = await Promise.all([botMove(char, f, isStd ? hist : null), wait(delay), shown]);
      if (tok !== token.current) return;
      const c = new Chess(f);
      const m = c.move(choice.uci.length > 4 ? { from: choice.uci.slice(0, 2), to: choice.uci.slice(2, 4), promotion: choice.uci[4] } : { from: choice.uci.slice(0, 2), to: choice.uci.slice(2, 4) });
      playMoveSound(m);
      const nextSans = [...hist, m.san];
      setFens((fs) => [...fs, c.fen()]);
      setSans(nextSans);
      setLastMove({ from: m.from, to: m.to });
      // The board first: the rest waits until the piece has started to slide.
      await afterPaint();
      if (tok !== token.current) return;
      setThinking(false);
      addPly(f, c.fen(), `${m.from}${m.to}${m.promotion ?? ''}`, m.san, pc);
      if (m.san.includes('#')) { /* end line comes from finishGame */ }
      else if (m.san.includes('+') && Math.random() < 0.6) botSays(char, 'check');
      else if (m.captured && Math.random() < 0.4) botSays(char, 'capture');
      if (!checkEnd(c, nextSans, pc)) updateEval(c.fen(), tok, pc);
    } catch (err) {
      console.error('[tempo] Bot move failed:', err);
      if (tok === token.current) {
        setThinking(false);
        setBotError(err instanceof Error ? err.message : String(err));
      }
    }
  };

  const onMove = async (bm: BoardMove) => {
    if (end || thinking) return;
    const tok = token.current;
    const c = new Chess(fen);
    const m = c.move({ from: bm.from, to: bm.to, promotion: bm.promotion });
    playMoveSound(m);
    const nextSans = [...sans, m.san];
    setFens((fs) => [...fs, c.fen()]);
    setSans(nextSans);
    setLastMove({ from: m.from, to: m.to });
    setHint(null);
    setConfirmResign(false);
    // The board first: the rest waits until the piece has started to slide.
    await afterPaint();
    if (tok !== token.current) return;
    addPly(fen, c.fen(), `${m.from}${m.to}${m.promotion ?? ''}`, m.san, playerColor);
    if (checkEnd(c, nextSans, playerColor)) return;
    if (!needLiveEval) {
      runBot(c.fen(), nextSans, tok, playerColor);
      return;
    }
    // Rate the player's move and react to it (blunder/mistake/inaccuracy explanation or brilliant) before the bot replies.
    const ply = plies.current[plies.current.length - 1];
    // Let the piece land first, then rate the move.
    const rated = wait(SETTLE_MS).then(() => evaluate(c.fen(), 12, 1)).then((after): MoveRating | null => {
      if (tok !== token.current) return null;
      setEvalRes(after);
      gotEval(after, playerColor);
      const rating = ply.rating ?? null;
      const before = evals.current.get(ply.before);
      if (!before) return rating;
      const sign = playerColor === 'w' ? 1 : -1;
      const wBefore = winChance(sign * whiteCp(before)), wAfter = winChance(sign * whiteCp(after));
      if (showTips && rating && WEAK.has(rating)) {
        // Already explained with tactical/positional reasoning by gotEval.
      } else if (wBefore - wAfter > 20) {
        botSays(char, 'playerBlunder');
      } else if (wAfter >= 50 && wBefore - wAfter <= 2 && sacrificeSize(fen, `${m.from}${m.to}${m.promotion ?? ''}`) >= 2) {
        botSays(char, 'playerBrilliant');
        sound.playBrilliant();
      } else if (!saidLosing.current && wAfter > 85) { saidLosing.current = true; botSays(char, 'botLosing'); }
      return rating;
    }).catch(() => null);
    runBot(c.fen(), nextSans, tok, playerColor, showBadges || showTips ? rated : undefined);
  };

  // Clocks
  useEffect(() => {
    if (!clocks || end || phase !== 'game') return;
    const turn = fen.split(' ')[1] as 'w' | 'b';
    let last = performance.now();
    const id = window.setInterval(() => {
      const now = performance.now();
      const dt = now - last;
      last = now;
      setClocks((c) => {
        if (!c) return c;
        const left = c[turn] - dt;
        if (left <= 0) {
          window.clearInterval(id);
          token.current++;
          setThinking(false);
          finishGame(turn === 'w' ? '0-1' : '1-0', 'time', sans, playerColor);
          return { ...c, [turn]: 0 };
        }
        return { ...c, [turn]: left };
      });
    }, 100);
    return () => window.clearInterval(id);
  }, [fen, end, phase, clocks === null, finishGame, sans, playerColor]); // eslint-disable-line react-hooks/exhaustive-deps

  const doHint = async () => {
    const tok = token.current;
    const r = await evaluate(fen, 14, 1);
    if (tok !== token.current || !r.lines[0]) return;
    const l = r.lines[0];
    setHint({ from: l.uci.slice(0, 2), to: l.uci.slice(2, 4), color: 'var(--arrow-hint)' });
    say(t.play.hintLine(l.san), 'otto');
  };

  const undo = () => {
    if (thinking || end || sans.length === 0) return;
    token.current++;
    const back = new Chess(startFen).turn() === playerColor ? 2 : 2;
    const keep = Math.max(0, sans.length - back);
    // never undo into a position where the bot is to move
    let k = keep;
    const c = new Chess(startFen);
    for (let i = 0; i < k; i++) c.move(sans[i]);
    if (c.turn() !== playerColor && k > 0) { c.undo(); k--; }
    const nextSans = sans.slice(0, k);
    const rf = new Chess(startFen);
    const nf = [rf.fen()];
    let lm: { from: string; to: string } | null = null;
    for (const s of nextSans) { const m = rf.move(s); nf.push(rf.fen()); lm = { from: m.from, to: m.to }; }
    if (k < sans.length) sound.playMove();
    setSans(nextSans);
    setFens(nf);
    setLastMove(lm);
    plies.current = plies.current.slice(0, k);
    setRatings((rs) => rs.slice(0, k));
    setChat((cs) => cs.filter((m) => !m.plyKey || Number(m.plyKey.split(':')[0]) < k));
    setHint(null);
    updateEval(rf.fen(), token.current);
    if (rf.turn() !== playerColor) runBot(rf.fen(), nextSans, token.current, playerColor);
  };

  const resign = () => {
    if (end) return;
    if (!confirmResign) { setConfirmResign(true); return; }
    token.current++;
    setThinking(false);
    finishGame(playerColor === 'w' ? '0-1' : '1-0', 'resign', sans, playerColor);
  };

  const opening = useMemo(() => (startFen === START_FEN ? openingOf(fens.slice(1)) : null), [fens, startFen]);
  const orientation = playerColor === 'w' ? 'white' : 'black';
  const turn = fen.split(' ')[1] as 'w' | 'b';
  // Once per position, not on every clock tick.
  const balance = useMemo(() => materialBalance(new Chess(fen), playerColor), [fen, playerColor]);
  const mate = useMemo(() => mateSquare(fen), [fen]);
  const stalemate = useMemo(() => (mate ? null : stalemateSquare(fen)), [fen, mate]);
  const check = useMemo(() => (mate ? null : checkSquare(fen)), [fen, mate]);
  const playerName = player.name || t.common.you;

  // ---------- Setup state ----------
  if (phase === 'setup') {
    const previewOrientation = side === 'b' ? 'black' : 'white';
    return (
      <Layout playBoard
        board={
          <>
            <PlayerBar avatar={char.avatar} name={char.name} rating={char.rating} sub={t.levels[char.level] ?? char.level} />
            <div className="board-row flex gap-3">
              {showEvalBar && <EvalBar cp={0} orientation={previewOrientation} />}
              <Board key={previewOrientation} fen={START_FEN} orientation={previewOrientation} label={t.a11y.boards.preview} />
            </div>
            <PlayerBar avatar={userAvatar} name={playerName} rating={player.rapid.value} sub={t.play.ready} />
          </>
        }
        panel={
          <div className="play-setup card">
            <div className="play-setup-group flex flex-col gap-3">
              <h1 className="h2">{t.play.who}</h1>
              <div className="opponents grid grid-cols-4 gap-2" role="radiogroup" aria-label={t.a11y.opponent}>
                {CHARACTERS.map(c => {
                  const selected = c.id === char.id;
                  return (
                    <button key={c.id} type="button" role="radio" aria-checked={selected}
                      aria-label={`${c.name}, ${c.rating}`} title={`${c.name} · ${t.levels[c.level] ?? c.level}`}
                      className="opponent flex flex-col items-center justify-center min-w-0 rounded-xl cursor-pointer bg-card-soft transition-colors"
                      style={selected ? { background: c.tint, borderColor: `color-mix(in srgb, ${c.ink} 55%, ${c.tint})` } : undefined}
                      onClick={() => setCharId(c.id)}>
                      <CharacterAvatar src={c.avatar} size={48} />
                      <span className="font-extrabold leading-tight">{c.first}</span>
                      <span className="num text-muted leading-tight" style={selected ? { color: c.ink } : undefined}>{c.rating}</span>
                    </button>
                  );
                })}
              </div>
            </div>

            <div className="play-setup-options flex flex-col gap-3.5 pt-4 border-t-2 border-line">
              <div>
                <div className="label text-muted mb-1.5">{t.play.time}</div>
                <div className="grid grid-cols-4 gap-2">
                  {(['casual', '10', '5', '3'] as TimeId[]).map((id) => (
                    <Pill key={id} on={time === id} onClick={() => setTime(id)}>{id === 'casual' ? t.play.casual : t.play.min(Number(id))}</Pill>
                  ))}
                </div>
              </div>
              <div>
                <div className="label text-muted mb-1.5">{t.play.playAs}</div>
                <div className="grid grid-cols-3 gap-2">
                  {([['w', t.play.white], ['random', t.play.random], ['b', t.play.black]] as [SideId, string][]).map(([id, label]) => (
                    <Pill key={id} on={side === id} onClick={() => setSide(id)}>
                      {id === 'random' ? <Shuffle size={18} className="shrink-0" aria-hidden /> : <PieceArt code={`${id}K`} animate={false} className="w-6 h-6 shrink-0" />}
                      {label}
                    </Pill>
                  ))}
                </div>
              </div>
            </div>

            <div className="play-setup-cta">
              <PrimaryButton color="coral" className="w-full" onClick={() => startGame()}>{t.play.go(char.first)}</PrimaryButton>
            </div>
          </div>
        }
      />
    );
  }

  // ---------- Game state ----------
  const won = end && end.result !== '1/2-1/2' && (end.result === '1-0') === (playerColor === 'w');
  const isStalemate = end?.reason === 'stalemate';
  const stalemateOpp = turn === playerColor ? null : char.first;
  const endTitle = end
    ? (isStalemate ? t.play.stalemate : won ? t.play.youWon : end.result === '1/2-1/2' ? t.play.draw : t.play.youLost)
    : '';
  const evalCp = whiteCp(evalRes);
  const bottomClock = clocks ? fmtClock(clocks[playerColor]) : null;
  const topClock = clocks ? fmtClock(clocks[playerColor === 'w' ? 'b' : 'w']) : null;

  return (
    <>
      <Layout playBoard
        board={
          <>
            <PlayerBar avatar={char.avatar} name={char.name} rating={char.rating} sub={thinking ? (botEngineStatus === 'loading' ? t.loading.engineShort : t.play.thinking) : t.levels[char.level] ?? char.level}
              right={<GameStats clock={topClock} active={turn !== playerColor && !end} />} />
            <div className="board-row flex gap-3">
              {showEvalBar && <EvalBar cp={evalCp} mate={whiteMate(evalRes)} orientation={orientation} />}
              <Board key={orientation} fen={fen} orientation={orientation} lastMove={lastMove} lastMoveRating={showBadges && lastMove ? ratings[sans.length - 1] ?? null : null} interactive={!end && !thinking && turn === playerColor}
                movable={playerColor} onMove={onMove} arrows={hint ? [hint] : []} check={check} mate={mate} stalemate={stalemate}
                outcome={end ? (end.result === '1-0' ? 'w' : end.result === '0-1' ? 'b' : 'draw') : null} />
            </div>
            <PlayerBar avatar={userAvatar} name={playerName} rating={player.rapid.value}
              right={<GameStats balance={balance} clock={bottomClock} active={turn === playerColor && !end} />} />
          </>
        }
        panel={
          <div className="play-panel card flex flex-col gap-3 min-[1100px]:h-[var(--panel-h)] min-[1100px]:overflow-hidden">
            <div className="play-head flex items-center gap-3 shrink-0">
              <h1 className="sr-only">{t.play.vs(char.first)}</h1>
              {startFenParam && <BackLink to="/learn/endgames" label={t.endgames.title} />}
              {opening && (
                <Chip bg="var(--sun-tint)" className="min-w-0">
                  <span className="truncate" title={openingName(opening.name)}>{openingName(opening.name)}</span>
                </Chip>
              )}
              <SecondaryButton className="play-new ml-auto shrink-0 !min-h-[44px]" onClick={() => { token.current++; setPhase('setup'); setThinking(false); if (startFenParam) navigate('/play'); }}>{t.common.newGame}</SecondaryButton>
            </div>
            {end && (
              isStalemate ? (
                <div className="rounded-[12px] p-3.5 flex items-start gap-3 fade-up shrink-0" role="status"
                  style={{ background: 'var(--sun-tint)', border: '2px solid var(--sun)' }}>
                  <span className="w-9 h-9 rounded-full shrink-0 flex items-center justify-center font-extrabold text-[19px]"
                    style={{ background: 'var(--sun)', color: '#221C18' }} aria-hidden>½</span>
                  <div className="min-w-0 flex-1">
                    <div className="flex items-center gap-2 flex-wrap">
                      <span className="font-display font-extrabold text-[19px] leading-tight" style={{ fontFamily: 'var(--font-display)' }}>{t.play.stalemate}</span>
                      <span className="num text-[13px] font-extrabold px-2 py-0.5 rounded-[6px]" style={{ background: 'var(--sun)', color: '#221C18' }}>{t.play.draw} · {end.result}</span>
                    </div>
                    <p className="text-[14px] text-ink-2 mt-1 leading-snug">{t.play.stalemateExplain(stalemateOpp)}</p>
                  </div>
                </div>
              ) : (
                <div className="rounded-[10px] px-3.5 py-2.5 flex items-center justify-between gap-2 flex-wrap fade-up shrink-0" role="status"
                  style={{ background: won ? 'var(--good-tint)' : end.result === '1/2-1/2' ? 'var(--card-soft)' : 'var(--bad-tint)' }}>
                  <span className="font-extrabold text-[16px]">{endTitle} <span className="font-semibold text-muted">{t.play.reason[end.reason]}</span></span>
                  <span className="num text-[14px] font-extrabold">{end.result}</span>
                </div>
              )
            )}
            {stockfishLoading && !end && (
              <EngineLoader compact accent="coral" className="shrink-0" />
            )}
            {botError && !end && !thinking && turn !== playerColor && (
              <div role="alert" className="rounded-[12px] p-3 flex items-center justify-between gap-3 fade-up shrink-0"
                style={{ background: 'var(--bad-tint)', border: '2px solid var(--bad)' }}>
                <div className="min-w-0">
                  <div className="text-[14px] font-bold text-[var(--bad-text)]">{t.loading.engineFailed}</div>
                  <div className="text-[12px] font-mono text-muted break-words mt-0.5">{botError}</div>
                </div>
                <SecondaryButton className="!min-h-[38px] !px-3 !text-[14px] shrink-0" onClick={() => void runBot(fen, sans, token.current, playerColor)}>
                  {t.common.retry}
                </SecondaryButton>
              </div>
            )}
            <div ref={chatRef} className="play-chat h-[180px] min-[1100px]:h-auto min-[1100px]:flex-[3_1_0%] min-h-0 overflow-y-auto pr-1 flex flex-col" aria-live="polite">
              <div className="flex flex-col gap-2.5">
                {chat.map((m) => m.who === 'otto'
                  ? <CoachBubble key={m.id} avatar={OTTO.avatar} tint="var(--sun-tint)" size={44} className="fade-up">{m.text}</CoachBubble>
                  : (
                    <CoachBubble key={m.id} avatar={char.avatar} alt={char.name} tint={m.tint ?? char.tint} size={44} className="fade-up"
                      header={m.rating && m.title ? {
                        rating: m.rating,
                        title: m.title,
                        chip: m.bestSan ? <Chip bg="var(--card)" className="mono !text-[13px]">{t.play.bestWas(m.bestSan)}</Chip> : undefined,
                      } : undefined}>
                      {m.text}
                    </CoachBubble>
                  ))}
              </div>
            </div>
            <div className="flex flex-col gap-1 min-[1100px]:flex-[2_1_0%] min-h-0">
              <MoveList
                moves={sans.map((s, i) => ({ san: s, rating: showBadges && ratings[i] && LIST_RATINGS.has(ratings[i]!) ? ratings[i]! : undefined }))}
                active={sans.length - 1}
                onPick={showTips ? (i) => explainPly(i) : undefined}
                startsBlack={startFen.split(' ')[1] === 'b'}
                startNumber={Number(startFen.split(' ')[5] ?? 1)}
                className="play-moves h-[180px] min-[1100px]:h-auto min-[1100px]:flex-1 min-h-0"
              />
              {showTips && ratings.some(Boolean) && <span className="text-[13px] text-muted px-1 shrink-0">{t.play.tapMoveHint}</span>}
            </div>
            {end ? (
              <div className="play-actions grid grid-cols-2 gap-2.5 shrink-0">
                <PrimaryButton color="cobalt" small disabled={!end.game} onClick={() => end.game && navigate(`/review/${end.game.id}`)}>{t.play.reviewGame}</PrimaryButton>
                <SecondaryButton onClick={() => startGame(startFenParam ?? undefined)}>{t.play.again}</SecondaryButton>
              </div>
            ) : (
              <div className="play-actions grid grid-cols-[1fr_1.35fr_1fr] gap-2.5 items-start shrink-0">
                <SecondaryButton onClick={resign} style={confirmResign ? { borderColor: 'var(--bad)', color: 'var(--bad-text)' } : undefined}>
                  {confirmResign ? `${t.play.resign}?` : t.play.resign}
                </SecondaryButton>
                <PrimaryButton color="sun" small onClick={doHint} disabled={thinking || turn !== playerColor}>{t.play.hint}</PrimaryButton>
                <SecondaryButton onClick={undo} disabled={time !== 'casual' || !!clocks || thinking || sans.length === 0}>{t.play.undo}</SecondaryButton>
              </div>
            )}
          </div>
        }
      />
      {end && showEnd && (
        <Modal label={endTitle} onClose={() => setShowEnd(false)}>
          <div className="flex flex-col items-center text-center gap-3">
            <Tico mood={won ? 'cheer' : isStalemate ? 'oops' : end.result === '1/2-1/2' ? 'hi' : end.reason === 'time' ? 'time' : 'oops'} size={110} />
            <h2 className="h1 !text-[40px]">{endTitle}</h2>
            {isStalemate ? (
              <>
                <Chip bg="var(--sun)" fg="#221C18" className="num !text-[15px] !px-3 !py-1.5">{t.play.draw} · {end.result}</Chip>
                <p className="rounded-[12px] px-4 py-3 text-[15px] leading-snug text-ink"
                  style={{ background: 'var(--sun-tint)', border: '2px solid var(--sun)' }}>
                  {t.play.stalemateExplain(stalemateOpp)}
                </p>
              </>
            ) : (
              <p className="text-muted">{t.play.reason[end.reason]} · {end.result}</p>
            )}
            {end.game?.ratingDelta !== undefined && (
              <p className="num text-[18px]" style={{ color: end.game.ratingDelta >= 0 ? 'var(--good-text)' : 'var(--bad-text)' }}>{t.play.ratingChange(end.game.ratingDelta)}</p>
            )}
            <div className="w-full flex flex-col gap-2.5 mt-2">
              <PrimaryButton color="cobalt" disabled={!end.game} onClick={() => end.game && navigate(`/review/${end.game.id}`)}>{t.play.reviewGame}</PrimaryButton>
              <SecondaryButton onClick={() => startGame(startFenParam ?? undefined)}>{t.play.again}</SecondaryButton>
              {startFenParam && <BackLink to="/learn/endgames" label={t.endgames.title} />}
              {isStalemate && (
                <button type="button" onClick={() => setShowEnd(false)}
                  className="text-[15px] font-extrabold text-muted hover:text-ink cursor-pointer py-1 transition-colors">
                  {t.play.viewBoard}
                </button>
              )}
            </div>
          </div>
        </Modal>
      )}
    </>
  );
}

interface ChatMsg {
  id: number;
  text: string;
  who: 'bot' | 'otto';
  plyKey?: string;
  rating?: MoveRating;
  title?: string;
  bestSan?: string | null;
  tint?: string;
}

const WIDE = 1100;

const wait = (ms: number) => new Promise<void>((r) => setTimeout(r, ms));
/** Resolves just after the next frame is painted. */
const afterPaint = () => new Promise<void>((r) => requestAnimationFrame(() => setTimeout(r, 0)));
/** How long a piece takes to land (SLIDE_MS, the .piece transition) plus a short settle. */
const SETTLE_MS = 350;
/** Ratings worth a longer look before the bot replies. */
const NOTABLE = new Set<MoveRating>(['brilliant', 'great', 'miss', 'mistake', 'blunder']);
/** Weak move ratings that the character explains automatically in real time. */
const WEAK = new Set<MoveRating>(['inaccuracy', 'mistake', 'miss', 'blunder']);
/** Ratings shown as badges beside moves in the live move list (matches Review). */
const LIST_RATINGS = new Set<MoveRating>(['book', 'brilliant', 'great', 'best', 'inaccuracy', 'mistake', 'miss', 'blunder']);

/**
 * Board column and a shared responsive side panel. Stacks under 1100px.
 * The board grows as large as the window allows: as wide as the space next to the panel
 * and as tall as the screen below its top edge, after the bars and controls around it.
 */
export function Layout({ board, panel, playBoard = false }: { board: ReactNode; panel: ReactNode; playBoard?: boolean }) {
  const rootRef = useRef<HTMLDivElement>(null);
  const colRef = useRef<HTMLDivElement>(null);
  const panelRef = useRef<HTMLDivElement>(null);
  const [colW, setColW] = useState<number | null>(null);
  const [panelH, setPanelH] = useState<number | null>(null);
  useWidePage(rootRef);

  // The column starts narrow: at full width the board would bring up a scrollbar and be measured with it there.
  useLayoutEffect(() => {
    const root = rootRef.current, col = colRef.current;
    if (!root || !col) return;
    const fit = () => {
      const isWide = window.innerWidth >= WIDE;
      const boardEl = col.querySelector<HTMLElement>('.board');
      const page = root.closest<HTMLElement>('.page');
      const padBottom = page ? parseFloat(getComputedStyle(page).paddingBottom) || 0 : 16;
      const c = col.getBoundingClientRect(), b = boardEl?.getBoundingClientRect() ?? c;
      // Space taken next to and around the board (eval bar, player bars, controls).
      const extraW = c.width - b.width, extraH = c.height - b.height;
      const top = root.getBoundingClientRect().top + window.scrollY;
      const gap = parseFloat(getComputedStyle(root).columnGap) || 0;
      const availW = root.clientWidth - (isWide ? (panelRef.current?.offsetWidth ?? 0) + gap : 0);
      const maxH = Math.max(360, Math.floor(window.innerHeight - top - padBottom));
      const availH = maxH - extraH;
      const size = Math.max(Math.min(280, availW - extraW), Math.min(availW - extraW, availH));
      const next = Math.floor(size + extraW);
      const nextH = isWide ? Math.min(maxH, Math.floor(size + extraH)) : null;
      setColW((w) => (w !== null && Math.abs(w - next) < 2 ? w : next));
      setPanelH((h) => (nextH === null ? null : h !== null && Math.abs(h - nextH) < 2 ? h : nextH));
    };
    fit();
    const ro = new ResizeObserver(fit);
    ro.observe(root);
    ro.observe(col);
    window.addEventListener('resize', fit);
    return () => { ro.disconnect(); window.removeEventListener('resize', fit); };
  }, []);

  return (
    <div ref={rootRef} className={`${playBoard ? 'play-layout ' : ''}board-layout flex flex-col min-[1100px]:flex-row gap-6 items-center min-[1100px]:items-start min-[1100px]:justify-center`}>
      <div ref={colRef} className="board-col flex flex-col gap-3 shrink-0 max-w-full" style={{ width: colW ?? 280 }}>{board}</div>
      <div ref={panelRef} className="board-panel w-full min-[1100px]:shrink-0 max-w-[700px]"
        style={panelH ? { ['--panel-h' as string]: `${panelH}px` } : undefined}>{panel}</div>
    </div>
  );
}
