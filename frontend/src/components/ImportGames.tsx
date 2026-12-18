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

const settingsPath = '/settings#chesscom';
const pt = lang === 'pt';
const copy = pt ? {
  count: 'Partidas para importar', all: 'Todas as partidas',
  info: 'Só partidas públicas de xadrez tradicional. Sem senha. Os dados ficam neste navegador.',
  delay: 'Partidas recentes podem levar até 12 horas para aparecer.',
  notice: 'O Tempo não tem vínculo com o Chess.com.',
  sync: 'Sincronizar', last: 'Última sincronização', close: 'Fechar',
  missing: 'Usuário não encontrado. Confira o nome.', limited: 'Muitas solicitações. Tente novamente mais tarde.',
  offline: 'Não foi possível acessar o Chess.com. Tente novamente ou importe um PGN.',
  storage: 'Erro ao salvar. Confira o espaço disponível no navegador.',
  empty: 'Nenhuma partida pública encontrada.', done: 'Tudo em dia!', added: 'Importadas', skipped: 'Ignoradas',
  busy: 'Buscando partidas…', cancel: 'Cancelar',
} : {
  count: 'Games to import', all: 'All games',
  info: 'Public standard chess games only. No password required. Data stays in this browser.',
  delay: 'Recent games can take up to 12 hours to appear.',
  notice: 'Tempo is not affiliated with Chess.com.',
  sync: 'Sync', last: 'Last synced', close: 'Close',
  missing: 'Username not found. Check the spelling.', limited: 'Too many requests. Try again later.',
  offline: 'Could not reach Chess.com. Try again or import a PGN.',
  storage: 'Could not save. Check your available browser storage.',
  empty: 'No public games found.', done: 'All caught up!', added: 'Imported', skipped: 'Skipped',
  busy: 'Fetching games…', cancel: 'Cancel',
};

export default function ImportGames({ open, setOpen, onImported }: {
  open: boolean; setOpen: (open: boolean) => void; onImported: () => void;
}) {
  const storeMode = useStore((s) => s.mode);
  const [connection, setConnection] = useState<Connection>();
  const [limit, setLimit] = useState(25);
  const [pgn, setPgn] = useState(false);
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState('');
  const controller = useRef<AbortController | null>(null);
  useEffect(() => { if (open) setMessage(''); }, [open]);
  useEffect(() => {
    let active = true;
    loadChessComConnection().then(value => {
      if (active) setConnection(value ?? undefined);
    }).catch(() => setMessage(copy.storage));
    return () => { active = false; controller.current?.abort(); };
  }, [storeMode]);

  function close() {
    controller.current?.abort();
    setOpen(false);
    setPgn(false);
    setMessage('');
  }

  async function run(previous?: Connection) {
    if (controller.current || !connection) return;
    const task = new AbortController();
    controller.current = task;
    setBusy(true);
    setMessage(copy.busy);
    const store = useStore.getState();
    try {
      const result = store.mode === 'remote'
        ? await syncRemoteChessComGames(previous ? 500 : limit, !!previous)
        : await syncGames({
            username: connection.username, limit: previous ? Infinity : limit,
            previous, signal: task.signal, games: store.games, save: store.importGames,
            progress: (month, n) => setMessage(month + ' · ' + copy.added + ' ' + n),
          });
      if (store.mode === 'local') {
        await kvSet(connectionKey, result.connection).catch(() => { throw new SyncError('storage'); });
      }
      setConnection(result.connection);
      setOpen(false);
      if (result.added) onImported();
      const status = result.empty ? copy.empty : result.added || result.skipped ? copy.added + ' ' + result.added : copy.done;
      setMessage(status + (result.skipped ? ' · ' + copy.skipped + ' ' + result.skipped : ''));
    } catch (error) {
      setMessage(task.signal.aborted ? '' : error instanceof SyncError ? copy[error.key] : copy.offline);
    } finally {
      controller.current = null;
      setBusy(false);
    }
  }

  const status = <p role="status" className="font-bold text-[15px]">{message}</p>;
  return <>
    {connection && connection.syncedAt > 0 && <div className="card flex flex-col gap-2">
      <div className="flex items-center justify-between gap-3 flex-wrap">
        <div>
          <div className="font-extrabold">Chess.com · {connection.username}</div>
          <div className="text-muted text-sm">{copy.last} {new Date(connection.syncedAt).toLocaleString(locale)}</div>
        </div>
        <SecondaryButton disabled={busy} onClick={() => run(connection)}>
          <RefreshCw size={17} className={busy ? 'animate-spin' : ''} />{copy.sync}
        </SecondaryButton>
      </div>
      {!open && message && status}
      <p className="text-muted text-sm">{copy.delay} {copy.notice}</p>
      <Link to={settingsPath} className="self-start underline text-sm font-bold">{t.settings.chessEdit}</Link>
    </div>}
    {open && <Modal label={t.review.importTitle} onClose={close}>
      <div className="flex flex-col gap-4 max-h-[75dvh] overflow-y-auto -m-2 p-2">
        <div className="flex items-center justify-between">
          <h2 className="h2">{t.review.importTitle}</h2>
          <button aria-label={busy ? copy.cancel : copy.close} onClick={close} className="cursor-pointer p-1"><X /></button>
        </div>
        <div className="flex gap-2">
          <Pill disabled={busy} on={!pgn} onClick={() => setPgn(false)}>Chess.com</Pill>
          <Pill disabled={busy} on={pgn} onClick={() => setPgn(true)}>PGN</Pill>
        </div>
        {pgn ? <ImportPgn onClose={() => { close(); onImported(); }} /> : !connection ? <>
          <p className="text-muted">{t.settings.chessHint}</p>
          <PrimaryButton small color="cobalt" to={settingsPath}>{t.settings.chessSetup}</PrimaryButton>
          {message && status}
          <p className="text-sm text-muted text-center">{copy.notice}</p>
        </> :
          <form className="flex flex-col gap-4" onSubmit={e => { e.preventDefault(); run(); }}>
            <div className="flex flex-wrap items-center justify-between gap-2">
              <strong className="break-all">{connection.username}</strong>
              {!busy && <Link to={settingsPath} className="text-sm underline">{t.settings.chessEdit}</Link>}
            </div>
            <Select label={copy.count} showLabel disabled={busy} value={limit} onChange={setLimit}
              options={[10, 25, 50, 100, Infinity].map(value => ({
                value, label: value === Infinity ? copy.all : pt ? 'Últimas ' + value : 'Last ' + value,
              }))} />
            <p className="text-sm text-muted">{copy.info} {copy.delay}</p>
            {message && status}
            {busy ? <SecondaryButton onClick={close}>{copy.cancel}</SecondaryButton> :
              <PrimaryButton type="submit" color="cobalt">{t.review.import}</PrimaryButton>}
            <p className="text-sm text-muted text-center">{copy.notice}</p>
          </form>}
      </div>
    </Modal>}
  </>;
}
