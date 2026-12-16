import PieceArt from '../components/PieceArt';
import { useWidePage } from '../components/useWidePage';
import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import { useNavigate, useSearchParams } from 'react-router-dom';
import { Chess } from 'chess.js';
import { Shuffle } from 'lucide-react';
import Board, { checkSquare, mateSquare, type BoardMove } from '../components/Board';
import EvalBar from '../components/EvalBar';
import MoveList from '../components/MoveList';
import { CharacterAvatar, Chip, Modal, PlayerBar, PrimaryButton, SecondaryButton, Pill, Tico, CoachBubble } from '../components/ui';
import { recommendedId } from '../lib/gameMeta';
import { CHARACTERS, OTTO, characterById, pickLine } from '../content/characters';
import { t } from '../content/strings';
import { useStore } from '../lib/store';
import { evaluate, engine, botEngine, winChance, whiteCp, whiteMate, type EvalResult } from '../lib/engine';
import { botMove } from '../lib/bots';
import { loadEco, openingOf } from '../lib/eco';
import { rateLive, sacrificeSize } from '../lib/classify';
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

export default function Play() {
  const [params] = useSearchParams();
  const navigate = useNavigate();
  const player = useStore((s) => s.player);
  const recordGame = useStore((s) => s.recordGame);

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
  const [hint, setHint] = useState<Arrow | null>(null);
  const [end, setEnd] = useState<EndState | null>(null);
  const [showEnd, setShowEnd] = useState(false);
  const [confirmResign, setConfirmResign] = useState(false);
  const token = useRef(0);
  // Live move ratings: each ply is rated once both its positions have an evaluation.
  const [ratings, setRatings] = useState<(MoveRating | null)[]>([]);
  const evals = useRef(new Map<string, EvalResult>());
  const plies = useRef<{ before: string; after: string; uci: string; rating?: MoveRating }[]>([]);
  const chatId = useRef(0);
  const saidLosing = useRef(false);
  const fen = fens[fens.length - 1];

  const say = useCallback((text: string, who: ChatMsg['who'] = 'bot') => {
    setChat((c) => [...c, { id: chatId.current++, text, who }].slice(-3));
  }, []);
  const botSays = useCallback((c: Character, s: ChatSituation) => say(pickLine(c, s)), [say]);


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
    botEngine.newGame();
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
    setRatings([]);
    setChat([]);
    evals.current.clear();
    plies.current = [];
    loadEco().catch(() => {});
    setConfirmResign(false);
    saidLosing.current = false;
    setPhase('game');
    botSays(char, 'start');
    updateEval(f, token.current);
    if (new Chess(f).turn() !== pc) runBot(f, [], token.current, pc);
  }

  /** Store an evaluation and rate any move it completes. Each move is rated once, kept on its ply. */
  const gotEval = (r: EvalResult) => {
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
    });
  };
  const addPly = (before: string, after: string, uci: string) => {
    plies.current.push({ before, after, uci });
    const a = evals.current.get(after);
    if (a) gotEval(a);
  };

  /** Analyse the position once the piece has landed, so the slide is never interrupted. */
  const updateEval = (f: string, tok: number) => {
    wait(SETTLE_MS).then(() => (tok === token.current ? evaluate(f, 12, 1) : Promise.reject())).then((r) => { if (tok === token.current) { setEvalRes(r); gotEval(r); } }).catch(() => {});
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
      pgn: c.pgn(), result, endReason: reason, opening: isStd ? openingOf(fs) ?? undefined : undefined,
      playedAt: new Date().toISOString(), startFen: isStd ? undefined : startFen,
    };
    const playerWon = (result === '1-0') === (pc === 'w') && result !== '1/2-1/2';
    botSays(char, result === '1/2-1/2' ? 'draw' : playerWon ? 'playerWins' : 'botWins');
    // A mate already sounded with the mating move.
    if (reason !== 'mate') sound.playGameEnd();
    setEnd({ result, reason });
    setShowEnd(true);
    if (finalSans.length === 0 && reason === 'resign') return; // nothing to save
    const saved = await recordGame(game);
    if (tok === token.current) setEnd({ result, reason, game: saved });
  }, [startFen, player.name, char, time, recordGame, botSays]);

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
      addPly(f, c.fen(), `${m.from}${m.to}${m.promotion ?? ''}`);
      if (m.san.includes('#')) { /* end line comes from finishGame */ }
      else if (m.san.includes('+') && Math.random() < 0.6) botSays(char, 'check');
      else if (m.captured && Math.random() < 0.4) botSays(char, 'capture');
      if (!checkEnd(c, nextSans, pc)) updateEval(c.fen(), tok);
    } catch {
      if (tok === token.current) setThinking(false);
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
    addPly(fen, c.fen(), `${m.from}${m.to}${m.promotion ?? ''}`);
    if (checkEnd(c, nextSans, playerColor)) return;
    // Rate the player's move and react to it (blunder or brilliant) before the bot replies.
    const before = evalRes;
    const ply = plies.current[plies.current.length - 1];
    // Let the piece land first, then rate the move.
    const rated = wait(SETTLE_MS).then(() => evaluate(c.fen(), 12, 1)).then((after): MoveRating | null => {
      if (tok !== token.current) return null;
      setEvalRes(after);
      gotEval(after);
      const rating = ply.rating ?? null;
      if (!before || before.fen !== fen) return rating;
      const sign = playerColor === 'w' ? 1 : -1;
      const wBefore = winChance(sign * whiteCp(before)), wAfter = winChance(sign * whiteCp(after));
      if (wBefore - wAfter > 20) botSays(char, 'playerBlunder');
      else if (wAfter >= 50 && wBefore - wAfter <= 2 && sacrificeSize(fen, `${m.from}${m.to}${m.promotion ?? ''}`) >= 2) {
        botSays(char, 'playerBrilliant');
        sound.playBrilliant();
      } else if (!saidLosing.current && wAfter > 85) { saidLosing.current = true; botSays(char, 'botLosing'); }
      return rating;
    }).catch(() => null);
    runBot(c.fen(), nextSans, tok, playerColor, rated);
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
  const mate = useMemo(() => mateSquare(fen), [fen]);
  const check = useMemo(() => (mate ? null : checkSquare(fen)), [fen, mate]);
  const playerName = player.name || t.common.you;

  // ---------- Setup state ----------
  if (phase === 'setup') {
    const previewOrientation = side === 'b' ? 'black' : 'white';
    return (
      <Layout
        board={
          <>
            <PlayerBar avatar={char.avatar} name={char.name} rating={char.rating} sub={t.levels[char.level] ?? char.level} />
            <div className="flex gap-3"><EvalBar cp={0} orientation={previewOrientation} /><Board fen={START_FEN} orientation={previewOrientation} label={t.a11y.boards.preview} /></div>
            <PlayerBar initial={playerName[0]} name={playerName} rating={player.rapid.value} sub={t.play.ready} />
          </>
        }
        panel={
          <div className="card flex flex-col gap-5">
            <h1 className="h2 !text-[30px]">{t.play.who}</h1>
            <div className="flex min-[900px]:grid min-[900px]:grid-cols-4 gap-2.5 overflow-x-auto no-scrollbar -mx-1 px-1 pb-1" role="radiogroup" aria-label={t.a11y.opponent}>
              {CHARACTERS.map((c) => {
                const on = c.id === charId;
                return (
                  <button key={c.id} type="button" role="radio" aria-checked={on} aria-label={`${c.name}, ${c.rating}`} onClick={() => setCharId(c.id)}
                    ref={on ? (el) => { if (el && el.parentElement && el.parentElement.scrollWidth > el.parentElement.clientWidth) el.parentElement.scrollLeft = el.offsetLeft - el.parentElement.clientWidth / 2 + el.clientWidth / 2; } : undefined}
                    className="flex flex-col items-center gap-1 rounded-[10px] py-2.5 px-1 shrink-0 w-[84px] min-[900px]:w-auto cursor-pointer transition-colors"
                    style={{ background: on ? c.tint : 'var(--card-soft)', border: on ? '3px solid var(--ink)' : '3px solid transparent' }}>
                    <CharacterAvatar src={c.avatar} size={52} />
                    <span className="num text-[15px]">{c.rating}</span>
                  </button>
                );
              })}
            </div>
            <div className="rounded-[12px] p-4 flex items-center gap-4 transition-colors" style={{ background: char.tint }}>
              <CharacterAvatar src={char.avatar} alt={char.name} size={84} />
              <div className="min-w-0">
                <div className="h2 !text-[24px]">{char.name}</div>
                <div className="text-[15px] font-extrabold" style={{ color: char.ink }}>{t.levels[char.level] ?? char.level} · {char.rating}</div>
              </div>
            </div>
            <div>
              <div className="label text-muted mb-2">{t.play.time}</div>
              <div className="grid grid-cols-4 gap-2">
                {(['casual', '10', '5', '3'] as TimeId[]).map((id) => (
                  <Pill key={id} on={time === id} onClick={() => setTime(id)} className="!px-2">{id === 'casual' ? t.play.casual : t.play.min(Number(id))}</Pill>
                ))}
              </div>
            </div>
            <div>
              <div className="label text-muted mb-2">{t.play.playAs}</div>
              <div className="grid grid-cols-3 gap-2">
                {([['w', t.play.white], ['random', t.play.random], ['b', t.play.black]] as [SideId, string][]).map(([id, label]) => (
                  <Pill key={id} on={side === id} onClick={() => setSide(id)} className="!px-2">
                    {id === 'random' ? <Shuffle size={18} className="shrink-0" aria-hidden /> : <PieceArt code={`${id}K`} animate={false} className="w-7 h-7 shrink-0" />}
                    {label}
                  </Pill>
                ))}
              </div>
            </div>
            <PrimaryButton color="coral" onClick={() => startGame()}>{t.play.go(char.first)}</PrimaryButton>
          </div>
        }
      />
    );
  }

  // ---------- Game state ----------
  const won = end && end.result !== '1/2-1/2' && (end.result === '1-0') === (playerColor === 'w');
  const evalCp = whiteCp(evalRes);
  const bottomClock = clocks ? fmtClock(clocks[playerColor]) : null;
  const topClock = clocks ? fmtClock(clocks[playerColor === 'w' ? 'b' : 'w']) : null;

  return (
    <>
      <Layout
        board={
          <>
            <PlayerBar avatar={char.avatar} name={char.name} rating={char.rating} sub={thinking ? t.play.thinking : t.levels[char.level] ?? char.level} clock={topClock} active={turn !== playerColor && !end} />
            <div className="board-row flex gap-3">
              <EvalBar cp={evalCp} mate={whiteMate(evalRes)} orientation={orientation} />
              <Board fen={fen} orientation={orientation} lastMove={lastMove} lastMoveRating={lastMove ? ratings[sans.length - 1] ?? null : null} interactive={!end && !thinking && turn === playerColor}
                movable={playerColor} onMove={onMove} arrows={hint ? [hint] : []} check={check} mate={mate}
                outcome={end ? (end.result === '1-0' ? 'w' : end.result === '0-1' ? 'b' : 'draw') : null} />
            </div>
            <PlayerBar initial={playerName[0]} name={playerName} rating={player.rapid.value} clock={bottomClock} mine active={turn === playerColor && !end} />
          </>
        }
        panel={
          <div className="play-panel card flex flex-col gap-4">
            <div className="play-head flex items-center gap-3 flex-wrap">
              <h1 className="h2">{t.play.vs(char.first)}</h1>
              {opening && <Chip bg="var(--sun-tint)" className="max-w-full truncate">{openingName(opening.name)}</Chip>}
              {startFenParam && <Chip bg="var(--card-soft)">{t.play.practice}</Chip>}
              <SecondaryButton className="play-new ml-auto !min-h-[48px]" onClick={() => { token.current++; setPhase('setup'); setThinking(false); if (startFenParam) navigate('/play'); }}>{t.common.newGame}</SecondaryButton>
            </div>
            <div className="play-chat flex flex-col gap-2.5 min-h-[150px] justify-end" aria-live="polite">
              {chat.map((m) => m.who === 'otto'
                ? <CoachBubble key={m.id} avatar={OTTO.avatar} tint="var(--sun-tint)" size={44} className="fade-up">{m.text}</CoachBubble>
                : <CoachBubble key={m.id} avatar={char.avatar} alt={char.name} tint={char.tint} size={44} className="fade-up">{m.text}</CoachBubble>)}
            </div>
            <MoveList moves={sans.map((s) => ({ san: s }))} active={sans.length - 1} startsBlack={startFen.split(' ')[1] === 'b'}
              startNumber={Number(startFen.split(' ')[5] ?? 1)} className="play-moves h-[200px]" />
            {end ? (
              <div className="play-actions grid grid-cols-2 gap-2.5">
                <PrimaryButton color="cobalt" small disabled={!end.game} onClick={() => end.game && navigate(`/review/${end.game.id}`)}>{t.play.reviewGame}</PrimaryButton>
                <SecondaryButton onClick={() => startGame(startFenParam ?? undefined)}>{t.play.again}</SecondaryButton>
              </div>
            ) : (
              <div className="play-actions grid grid-cols-3 gap-2.5 items-start">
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
        <Modal label={won ? t.play.youWon : end.result === '1/2-1/2' ? t.play.draw : t.play.youLost} onClose={() => setShowEnd(false)}>
          <div className="flex flex-col items-center text-center gap-3">
            <Tico mood={won ? 'cheer' : end.result === '1/2-1/2' ? 'hi' : end.reason === 'time' ? 'time' : 'oops'} size={110} />
            <h2 className="h1 !text-[40px]">{won ? t.play.youWon : end.result === '1/2-1/2' ? t.play.draw : t.play.youLost}</h2>
            <p className="text-muted">{t.play.reason[end.reason]} · {end.result}</p>
            {end.game?.ratingDelta !== undefined && (
              <p className="num text-[18px]" style={{ color: end.game.ratingDelta >= 0 ? 'var(--good-text)' : 'var(--bad-text)' }}>{t.play.ratingChange(end.game.ratingDelta)}</p>
            )}
            <div className="w-full flex flex-col gap-2.5 mt-2">
              <PrimaryButton color="cobalt" disabled={!end.game} onClick={() => end.game && navigate(`/review/${end.game.id}`)}>{t.play.reviewGame}</PrimaryButton>
              <SecondaryButton onClick={() => startGame(startFenParam ?? undefined)}>{t.play.again}</SecondaryButton>
            </div>
          </div>
        </Modal>
      )}
    </>
  );
}

interface ChatMsg { id: number; text: string; who: 'bot' | 'otto' }

const WIDE = 1100;

const wait = (ms: number) => new Promise<void>((r) => setTimeout(r, ms));
/** Resolves just after the next frame is painted. */
const afterPaint = () => new Promise<void>((r) => requestAnimationFrame(() => setTimeout(r, 0)));
/** How long a piece takes to land (SLIDE_MS, the .piece transition) plus a short settle. */
const SETTLE_MS = 350;
/** Ratings worth a longer look before the bot replies. */
const NOTABLE = new Set<MoveRating>(['brilliant', 'great', 'miss', 'mistake', 'blunder']);

/**
 * Board column and a panel beside it (360px, 400px on large screens); stacks under 1100px.
 * The board grows as large as the window allows: as wide as the space next to the panel
 * and as tall as the screen below its top edge, after the bars and controls around it.
 */
export function Layout({ board, panel }: { board: ReactNode; panel: ReactNode }) {
  const rootRef = useRef<HTMLDivElement>(null);
  const colRef = useRef<HTMLDivElement>(null);
  const panelRef = useRef<HTMLDivElement>(null);
  const [colW, setColW] = useState<number | null>(null);
  useWidePage(rootRef);

  useLayoutEffect(() => {
    const root = rootRef.current, col = colRef.current;
    if (!root || !col) return;
    const fit = () => {
      const boardEl = col.querySelector<HTMLElement>('.board');
      const page = root.closest<HTMLElement>('.page');
      const padBottom = page ? parseFloat(getComputedStyle(page).paddingBottom) || 0 : 16;
      const c = col.getBoundingClientRect(), b = boardEl?.getBoundingClientRect() ?? c;
      // Space taken next to and around the board (eval bar, player bars, controls).
      const extraW = c.width - b.width, extraH = c.height - b.height;
      const top = root.getBoundingClientRect().top + window.scrollY;
      const gap = parseFloat(getComputedStyle(root).columnGap) || 0;
      const availW = root.clientWidth - (window.innerWidth >= WIDE ? (panelRef.current?.offsetWidth ?? 0) + gap : 0);
      const availH = window.innerHeight - top - padBottom - extraH;
      const size = Math.max(Math.min(280, availW - extraW), Math.min(availW - extraW, availH));
      const next = Math.floor(size + extraW);
      setColW((w) => (w !== null && Math.abs(w - next) < 2 ? w : next));
    };
    fit();
    const ro = new ResizeObserver(fit);
    ro.observe(root);
    ro.observe(col);
    window.addEventListener('resize', fit);
    return () => { ro.disconnect(); window.removeEventListener('resize', fit); };
  }, []);

  return (
    <div ref={rootRef} className="board-layout flex flex-col min-[1100px]:flex-row gap-6 items-center min-[1100px]:items-start min-[1100px]:justify-center">
      <div ref={colRef} className="board-col flex flex-col gap-3 shrink-0 max-w-full" style={{ width: colW ?? '100%' }}>{board}</div>
      <div ref={panelRef} className="w-full min-[1100px]:w-[320px] min-[1400px]:w-[360px] min-[1500px]:w-[400px] min-[1100px]:shrink-0 max-w-[700px]">{panel}</div>
    </div>
  );
}
