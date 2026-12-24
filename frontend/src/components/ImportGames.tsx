import { useEffect, useRef, useState } from 'react';
import { RefreshCw, X } from 'lucide-react';
import { Link } from 'react-router-dom';
import { Modal, Pill, PrimaryButton, SecondaryButton } from './ui';
import ImportPgn from './ImportPgn';
import Select from './Select';
import { t } from '../content/strings';
import { lang, locale } from '../lib/i18n';
import { kvSet } from '../lib/storage';
import { useStore } from '../lib/store';
import { connectionKey, loadChessComConnection, syncGames, syncRemoteChessComGames, SyncError, type Connection } from '../lib/chesscom';
import { lichessConnectionKey, loadLichessConnection, syncLichessGames, syncRemoteLichessGames } from '../lib/lichess';

type Platform = 'chesscom' | 'lichess';
type Tab = Platform | 'pgn';

const pt = lang === 'pt';
const copy = pt ? {
  count: 'Partidas para importar', all: 'Todas as partidas',
  info: 'Só partidas públicas de xadrez tradicional. Sem senha. Os dados ficam neste navegador.',
  delay: 'Partidas recentes podem levar até 12 horas para aparecer.',
  notice: (name: string) => `O Tempo não tem vínculo com o ${name}.`,
  sync: 'Sincronizar', last: 'Última sincronização', close: 'Fechar',
  missing: 'Usuário não encontrado. Confira o nome.', limited: 'Muitas solicitações. Tente novamente mais tarde.',
  offline: (name: string) => `Não foi possível acessar o ${name}. Tente novamente ou importe um PGN.`,
  storage: 'Erro ao salvar. Confira o espaço disponível no navegador.',
  empty: 'Nenhuma partida pública encontrada.', done: 'Tudo em dia!', added: 'Importadas', skipped: 'Ignoradas',
  busy: 'Buscando partidas…', cancel: 'Cancelar',
} : {
  count: 'Games to import', all: 'All games',
  info: 'Public standard chess games only. No password required. Data stays in this browser.',
  delay: 'Recent games can take up to 12 hours to appear.',
  notice: (name: string) => `Tempo is not affiliated with ${name}.`,
  sync: 'Sync', last: 'Last synced', close: 'Close',
  missing: 'Username not found. Check the spelling.', limited: 'Too many requests. Try again later.',
  offline: (name: string) => `Could not reach ${name}. Try again or import a PGN.`,
  storage: 'Could not save. Check your available browser storage.',
  empty: 'No public games found.', done: 'All caught up!', added: 'Imported', skipped: 'Skipped',
  busy: 'Fetching games…', cancel: 'Cancel',
};

const PLATFORMS: Record<Platform, {
  label: string;
  settingsPath: string;
  storageKey: string;
  hasDelay: boolean;
}> = {
  chesscom: {
    label: 'Chess.com',
    settingsPath: '/settings#chesscom',
    storageKey: connectionKey,
    hasDelay: true,
  },
  lichess: {
    label: 'Lichess',
    settingsPath: '/settings#lichess',
    storageKey: lichessConnectionKey,
    hasDelay: false,
  },
};

export default function ImportGames({ open, setOpen, onImported }: {
  open: boolean; setOpen: (open: boolean) => void; /** Gets the ids of the games that were not here before. */
  onImported: (ids: string[]) => void;
}) {
  const storeMode = useStore((s) => s.mode);
  const [connections, setConnections] = useState<Partial<Record<Platform, Connection>>>({});
  const [limit, setLimit] = useState(25);
  const [tab, setTab] = useState<Tab>('chesscom');
  const [busyPlatform, setBusyPlatform] = useState<Platform | null>(null);
  const [messages, setMessages] = useState<Partial<Record<Platform, string>>>({});
  const controller = useRef<AbortController | null>(null);
  const busy = busyPlatform !== null;

  const connectionsRef = useRef(connections);
  connectionsRef.current = connections;

  useEffect(() => {
    if (!open) return;
    setMessages({});
    if (!connectionsRef.current.chesscom && connectionsRef.current.lichess) {
      setTab('lichess');
    } else {
      setTab('chesscom');
    }
  }, [open]);

  useEffect(() => {
    let active = true;
    Promise.all([loadChessComConnection(), loadLichessConnection()]).then(([chesscom, lichess]) => {
      if (!active) return;
      setConnections({
        chesscom: chesscom ?? undefined,
        lichess: lichess ?? undefined,
      });
    }).catch(() => setMessages({ chesscom: copy.storage, lichess: copy.storage }));
    return () => { active = false; controller.current?.abort(); };
  }, [storeMode]);

  function setPlatformMessage(platform: Platform, msg: string) {
    setMessages((prev) => ({ ...prev, [platform]: msg }));
  }

  function close() {
    controller.current?.abort();
    setOpen(false);
    setMessages({});
  }

  async function run(platform: Platform, previous?: Connection) {
    const connection = connections[platform];
    if (controller.current || !connection) return;
    const task = new AbortController();
    controller.current = task;
    setBusyPlatform(platform);
    setPlatformMessage(platform, copy.busy);
    const store = useStore.getState();
    const before = new Set(store.games.map((g) => g.id));
    const meta = PLATFORMS[platform];
    try {
      const result = platform === 'chesscom'
        ? (store.mode === 'remote'
          ? await syncRemoteChessComGames(previous ? 500 : limit, !!previous)
          : await syncGames({
              username: connection.username, limit: previous ? Infinity : limit,
              previous, signal: task.signal, games: store.games, save: store.importGames,
              progress: (month, n) => setPlatformMessage(platform, month + ' · ' + copy.added + ' ' + n),
            }))
        : (store.mode === 'remote'
          ? await syncRemoteLichessGames(previous ? 500 : limit, !!previous)
          : await syncLichessGames({
              username: connection.username, limit: previous ? Infinity : limit,
              previous, signal: task.signal, games: store.games, save: store.importGames,
              progress: (label, n) => setPlatformMessage(platform, label + ' · ' + copy.added + ' ' + n),
            }));
      if (store.mode === 'local') {
        await kvSet(meta.storageKey, result.connection).catch(() => { throw new SyncError('storage'); });
      }
      setConnections((prev) => ({ ...prev, [platform]: result.connection }));
      setOpen(false);
      if (result.added) onImported(useStore.getState().games.filter((g) => !before.has(g.id)).map((g) => g.id));
      const status = result.empty ? copy.empty : result.added || result.skipped ? copy.added + ' ' + result.added : copy.done;
      setPlatformMessage(platform, status + (result.skipped ? ' · ' + copy.skipped + ' ' + result.skipped : ''));
    } catch (error) {
      const errMsg = task.signal.aborted
        ? ''
        : error instanceof SyncError
          ? (error.key === 'offline' ? copy.offline(meta.label) : copy[error.key])
          : copy.offline(meta.label);
      setPlatformMessage(platform, errMsg);
    } finally {
      controller.current = null;
      setBusyPlatform(null);
    }
  }

  const activePlatform: Platform | null = tab === 'pgn' ? null : tab;
  const activeMeta = activePlatform ? PLATFORMS[activePlatform] : null;
  const activeConn = activePlatform ? connections[activePlatform] : undefined;
  const activeMsg = activePlatform ? messages[activePlatform] ?? '' : '';

  return <>
    {(['chesscom', 'lichess'] as Platform[]).map((platform) => {
      const conn = connections[platform];
      if (!conn || conn.syncedAt <= 0) return null;
      const meta = PLATFORMS[platform];
      const msg = messages[platform] ?? '';
      return (
        <div key={platform} className="card flex flex-col gap-2">
          <div className="flex items-center justify-between gap-3 flex-wrap">
            <div>
              <div className="font-extrabold">{meta.label} · {conn.username}</div>
              <div className="text-muted text-sm">{copy.last} {new Date(conn.syncedAt).toLocaleString(locale)}</div>
            </div>
            <SecondaryButton disabled={busy} onClick={() => run(platform, conn)}>
              <RefreshCw size={17} className={busyPlatform === platform ? 'animate-spin' : ''} />{copy.sync}
            </SecondaryButton>
          </div>
          {!open && msg && <p role="status" className="font-bold text-[15px]">{msg}</p>}
          <p className="text-muted text-sm">{meta.hasDelay ? `${copy.delay} ` : ''}{copy.notice(meta.label)}</p>
          <Link to={meta.settingsPath} className="self-start underline text-sm font-bold">{t.settings.chessEdit}</Link>
        </div>
      );
    })}

    {open && <Modal label={t.review.importTitle} onClose={close}>
      <div className="flex flex-col gap-4 max-h-[75dvh] overflow-y-auto -m-2 p-2">
        <div className="flex items-center justify-between">
          <h2 className="h2">{t.review.importTitle}</h2>
          <button aria-label={busy ? copy.cancel : copy.close} onClick={close} className="cursor-pointer p-1"><X /></button>
        </div>
        <div className="flex gap-2 flex-wrap">
          <Pill disabled={busy} on={tab === 'chesscom'} onClick={() => setTab('chesscom')}>Chess.com</Pill>
          <Pill disabled={busy} on={tab === 'lichess'} onClick={() => setTab('lichess')}>Lichess</Pill>
          <Pill disabled={busy} on={tab === 'pgn'} onClick={() => setTab('pgn')}>PGN</Pill>
        </div>
        {tab === 'pgn' ? (
          <ImportPgn onDone={(ids) => { close(); onImported(ids); }} />
        ) : !activeConn ? (
          <>
            <p className="text-muted">{t.settings.chessHint}</p>
            <PrimaryButton small color="cobalt" to={activeMeta!.settingsPath}>{t.settings.chessSetup}</PrimaryButton>
            {activeMsg && <p role="status" className="font-bold text-[15px]">{activeMsg}</p>}
            <p className="text-sm text-muted text-center">{copy.notice(activeMeta!.label)}</p>
          </>
        ) : (
          <form className="flex flex-col gap-4" onSubmit={e => { e.preventDefault(); void run(activePlatform!); }}>
            <div className="flex flex-wrap items-center justify-between gap-2">
              <strong className="break-all">{activeConn.username}</strong>
              {!busy && <Link to={activeMeta!.settingsPath} className="text-sm underline">{t.settings.chessEdit}</Link>}
            </div>
            <Select label={copy.count} showLabel disabled={busy} value={limit} onChange={setLimit}
              options={[10, 25, 50, 100, Infinity].map(value => ({
                value, label: value === Infinity ? copy.all : pt ? 'Últimas ' + value : 'Last ' + value,
              }))} />
            <p className="text-sm text-muted">{copy.info}{activeMeta!.hasDelay ? ` ${copy.delay}` : ''}</p>
            {activeMsg && <p role="status" className="font-bold text-[15px]">{activeMsg}</p>}
            {busy ? <SecondaryButton onClick={close}>{copy.cancel}</SecondaryButton> :
              <PrimaryButton type="submit" color="cobalt">{t.review.import}</PrimaryButton>}
            <p className="text-sm text-muted text-center">{copy.notice(activeMeta!.label)}</p>
          </form>
        )}
      </div>
    </Modal>}
  </>;
}
