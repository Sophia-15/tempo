import PieceArt from './PieceArt';
import { useMemo, useRef, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { Upload } from 'lucide-react';
import { PrimaryButton, SecondaryButton } from './ui';
import { t } from '../content/strings';
import { useStore } from '../lib/store';
import { pgnLink } from '../lib/chesscom';
import { lichessPgnLink } from '../lib/lichess';
import { guessSide, parsePgn, rememberName, rememberedName, splitPgn, toGame, type ParsedPgn } from '../lib/importPgn';

const anyPgnLink = (pgn: string) => pgnLink(pgn) ?? lichessPgnLink(pgn);

/** Paste or upload one or more PGN games, pick your side, and save them for review. */
export default function ImportPgn({ onClose }: { onClose: () => void }) {
  const importGames = useStore((s) => s.importGames);
  const myName = useStore((s) => s.player.name);
  const navigate = useNavigate();
  const fileRef = useRef<HTMLInputElement>(null);
  const [text, setText] = useState('');
  const [username, setUsername] = useState(rememberedName);
  const [side, setSide] = useState<'w' | 'b' | null>(null);
  const [busy, setBusy] = useState(false);

  const parsed = useMemo(() => {
    const ok: ParsedPgn[] = [];
    let bad = 0;
    for (const chunk of splitPgn(text)) {
      try { ok.push(parsePgn(chunk)); } catch { bad++; }
    }
    return { ok, bad };
  }, [text]);

  const single = parsed.ok.length === 1 ? parsed.ok[0] : null;
  const names = [username, myName];
  const guessed = single ? guessSide(single, names) : null;
  const chosen = side ?? guessed ?? 'w';
  // With several games, each one finds the user's side by name; unknown ones default to White.
  const unmatched = parsed.ok.length > 1 ? parsed.ok.filter((p) => !guessSide(p, names)).length : 0;

  const readFile = async (f: File | undefined) => {
    if (!f) return;
    setText(await f.text());
    setSide(null);
  };

  const go = async () => {
    if (!parsed.ok.length || busy) return;
    setBusy(true);
    if (single) {
      const mine = chosen === 'w' ? single.white : single.black;
      if (mine !== 'White' && mine !== 'Black') rememberName(mine);
    } else rememberName(username);
    const existing = new Map<string, string>();
    for (const game of useStore.getState().games) {
      if (!game.imported) continue;
      const link = game.imported.externalUrl ?? anyPgnLink(game.pgn);
      if (link) existing.set(link, game.id);
    }
    const games = [];
    let singleId: string | undefined;
    for (const p of parsed.ok) {
      const link = anyPgnLink(p.pgn);
      if (link && existing.has(link)) {
        singleId = existing.get(link);
        continue;
      }
      const game = await toGame(p, single ? chosen : guessSide(p, names) ?? 'w');
      if (link) {
        existing.set(link, game.id);
        game.imported!.externalUrl = link;
      }
      singleId = game.id;
      games.push(game);
    }
    if (games.length) await importGames(games);
    onClose();
    navigate(single && singleId ? `/review/${singleId}` : '/review');
  };

  return (
      <div className="flex flex-col gap-4">
        <div>
          <p className="text-[16px] text-ink-2 mt-1.5">{t.review.importSub}</p>
        </div>

        <label className="flex flex-col gap-1.5">
          <span className="label text-muted">{t.review.paste}</span>
          <textarea value={text} onChange={(e) => { setText(e.target.value); setSide(null); }} rows={6} autoFocus
            placeholder={'[White "you"]\n[Black "friend"]\n\n1. e4 e5 2. Nf3 ...'}
            className="mono text-[14px] rounded-[10px] p-3 bg-card outline-none focus:border-ink resize-y"
            style={{ border: '2px solid var(--line)' }}
            onDragOver={(e) => e.preventDefault()}
            onDrop={(e) => { e.preventDefault(); readFile(e.dataTransfer.files[0]); }} />
        </label>
        <input ref={fileRef} type="file" accept=".pgn,text/plain,application/x-chess-pgn" hidden onChange={(e) => readFile(e.target.files?.[0])} />
        <SecondaryButton onClick={() => fileRef.current?.click()}><Upload size={18} aria-hidden /> {t.review.upload}</SecondaryButton>

        {text.trim() && !parsed.ok.length && <p className="font-bold" style={{ color: 'var(--bad-text)' }}>{t.review.importBad}</p>}

        {single && (
          <div className="flex flex-col gap-2">
            <span className="label text-muted">{t.review.whichSide}</span>
            <div className="grid grid-cols-2 gap-2" role="radiogroup" aria-label={t.review.whichSide}>
              {(['w', 'b'] as const).map((c) => (
                <button key={c} type="button" role="radio" aria-checked={chosen === c} onClick={() => setSide(c)}
                  className={`pill !justify-start !h-auto !py-2.5 ${chosen === c ? 'on' : ''}`}>
                  <PieceArt code={`${c}K`} animate={false} className="w-8 h-8 shrink-0" />
                  <span className="truncate">{c === 'w' ? single.white : single.black}{(c === 'w' ? single.whiteElo : single.blackElo) ? ` (${c === 'w' ? single.whiteElo : single.blackElo})` : ''}</span>
                </button>
              ))}
            </div>
          </div>
        )}

        {parsed.ok.length > 1 && (
          <div className="flex flex-col gap-2">
            <p className="font-bold">{t.review.found(parsed.ok.length)}</p>
            <label className="flex flex-col gap-1.5">
              <span className="label text-muted">{t.review.yourName}</span>
              <input value={username} onChange={(e) => setUsername(e.target.value)}
                className="min-h-[48px] px-4 rounded-[8px] bg-card font-bold outline-none focus:border-ink" style={{ border: '2px solid var(--line)' }} />
            </label>
            {unmatched > 0 && <p className="text-[14px] text-muted">{unmatched} of {parsed.ok.length} without that name will be shown from White's side.</p>}
          </div>
        )}
        {parsed.bad > 0 && parsed.ok.length > 0 && <p className="text-[14px] text-muted">{t.review.importSkipped(parsed.bad)}</p>}

        <PrimaryButton color="cobalt" onClick={go} disabled={!parsed.ok.length || busy}>{t.review.importGo(parsed.ok.length)}</PrimaryButton>
        <p className="text-[14px] text-muted text-center">{t.review.unrated}</p>
      </div>
  );
}
