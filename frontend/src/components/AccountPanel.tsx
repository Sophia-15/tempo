import Collapse from './Collapse';
import GoogleSignIn from './GoogleSignIn';
import { useEffect, useState } from 'react';
import { ChevronDown, Cloud, LogOut, MonitorSmartphone, ShieldCheck, Trash2, UploadCloud } from 'lucide-react';
import { Card, SecondaryButton } from './ui';
import { apiFetch } from '../lib/api';
import { useAuth, type SecurityEventInfo, type SessionInfo } from '../lib/auth';
import { lang, locale } from '../lib/i18n';

const pt = lang === 'pt';

const copy = pt
  ? {
      title: 'Conta e segurança',
      guestTitle: 'Modo visitante',
      guestSub: 'Seu progresso fica salvo neste navegador.',
      oauthPending: 'O login com Google está indisponível.',
      offlineNote: 'Você está offline. Pode continuar jogando como visitante.',
      signedInAs: 'Conectado como',
      signOut: 'Sair',
      signOutAll: 'Sair de todos os dispositivos',
      migrateBtn: 'Importar dados locais',
      migrating: 'Migrando…',
      migratedOk: (g: number, a: number, o: number) => `Migração concluída: ${g} partidas, ${a} conquistas e ${o} aberturas sincronizadas.`,
      sessionsTitle: 'Sessões ativas',
      currentSession: 'Este dispositivo',
      revoke: 'Encerrar',
      auditTitle: 'Eventos recentes de segurança',
      security: 'Sessões e log de segurança',
      noEvents: 'Nenhum evento registrado ainda.',
    }
  : {
      title: 'Account & security',
      guestTitle: 'Guest mode',
      guestSub: 'Your progress is saved in this browser.',
      oauthPending: 'Google sign-in is unavailable.',
      offlineNote: 'You’re offline. You can keep playing as a guest.',
      signedInAs: 'Signed in as',
      signOut: 'Sign out',
      signOutAll: 'Sign out all devices',
      migrateBtn: 'Import local data',
      migrating: 'Migrating…',
      migratedOk: (g: number, a: number, o: number) => `Migration complete: ${g} games, ${a} awards, and ${o} custom openings synced.`,
      sessionsTitle: 'Active sessions',
      currentSession: 'This device',
      revoke: 'Revoke',
      auditTitle: 'Recent security events',
      security: 'Sessions & security log',
      noEvents: 'No security events recorded yet.',
    };

export default function AccountPanel() {
  const {
    status, backendAvailable, googleEnabled, user, hasLocalData,
    importingLocal, importSummary, importError,
    logout, logoutAll, importLocalData,
  } = useAuth();

  const [showSec, setShowSec] = useState(false);
  const [sessions, setSessions] = useState<SessionInfo[]>([]);
  const [events, setEvents] = useState<SecurityEventInfo[]>([]);
  const [busySec, setBusySec] = useState(false);

  useEffect(() => {
    if (!showSec || status !== 'authenticated') return;
    let alive = true;
    setBusySec(true);
    Promise.all([
      apiFetch<{ sessions: SessionInfo[] }>('/auth/sessions'),
      apiFetch<{ events: SecurityEventInfo[] }>('/auth/security-events'),
    ])
      .then(([s, e]) => {
        if (!alive) return;
        setSessions(s.sessions);
        setEvents(e.events);
      })
      .catch(() => {})
      .finally(() => { if (alive) setBusySec(false); });
    return () => { alive = false; };
  }, [showSec, status]);

  const revokeSession = async (id: string) => {
    try {
      await apiFetch(`/auth/sessions/${encodeURIComponent(id)}`, { method: 'DELETE' });
      setSessions((list) => list.filter((s) => s.id !== id));
    } catch {
      // ignore
    }
  };

  return (
    <Card className="flex flex-col gap-4">
      <div className="flex items-center gap-2.5">
        <ShieldCheck size={22} className="text-[var(--good-text)] shrink-0" aria-hidden />
        <h2 className="h2 !text-[22px]">{copy.title}</h2>
      </div>

      {status !== 'authenticated' || !user ? (
        <div className="flex flex-col gap-3">
          <div className="font-extrabold text-[17px]">{copy.guestTitle}</div>
          <p className="text-[15px] text-muted">{copy.guestSub}</p>
          {googleEnabled ? (
            <div className="self-start"><GoogleSignIn compact /></div>
          ) : (
            <p className="text-[14px] font-bold text-muted">
              {backendAvailable ? copy.oauthPending : copy.offlineNote}
            </p>
          )}
        </div>
      ) : (
        <div className="flex flex-col gap-4">
          <div className="flex items-center gap-3.5 flex-wrap">
            {user.avatarUrl ? (
              <img src={user.avatarUrl} alt="" referrerPolicy="no-referrer" className="w-12 h-12 rounded-full border-2 border-line object-cover" />
            ) : (
              <div className="w-12 h-12 rounded-full bg-card-soft border-2 border-line grid place-items-center">
                <Cloud size={22} aria-hidden />
              </div>
            )}
            <div className="min-w-0 flex-1">
              <div className="text-[13px] font-bold text-muted">{copy.signedInAs}</div>
              <div className="font-extrabold text-[17px] truncate">{user.displayName || user.email}</div>
              <div className="text-[14px] text-muted truncate">{user.email}</div>
            </div>
          </div>

          <div className="@container">
            <div className={`grid gap-3 ${hasLocalData ? '@[640px]:grid-cols-3' : '@[440px]:grid-cols-2'}`}>
              {hasLocalData && (
                <SecondaryButton className="!px-3 !py-2 !text-[15px] !bg-cobalt-tint !border-transparent !text-[var(--cobalt-text)] hover:!border-cobalt"
                  disabled={importingLocal} onClick={() => void importLocalData()}>
                  <UploadCloud size={19} className="shrink-0" aria-hidden />
                  {importingLocal ? copy.migrating : copy.migrateBtn}
                </SecondaryButton>
              )}
              <SecondaryButton className="!px-3 !py-2 !text-[15px]" onClick={() => void logout()}>
                <LogOut size={18} className="shrink-0" aria-hidden />
                {copy.signOut}
              </SecondaryButton>
              <SecondaryButton className="!px-3 !py-2 !text-[15px] !text-[var(--bad-text)] hover:!bg-bad-tint" onClick={() => void logoutAll()}>
                <MonitorSmartphone size={19} className="shrink-0" aria-hidden />
                {copy.signOutAll}
              </SecondaryButton>
            </div>
          </div>

          {importSummary && (
            <p role="status" className="text-[14px] font-bold text-[var(--good-text)]">
              {copy.migratedOk(importSummary.importedGames, importSummary.importedAwards, importSummary.importedCustomOpenings)}
            </p>
          )}
          {importError && <p role="alert" className="text-[14px] font-bold text-[var(--bad-text)]">{importError}</p>}

          <div className="border-t-2 border-line">
            <button type="button" aria-expanded={showSec} aria-controls="account-security" onClick={() => setShowSec((v) => !v)}
              className="w-full flex items-center justify-between gap-3 pt-4 min-h-11 text-left text-[15px] font-extrabold cursor-pointer text-ink-2 hover:text-ink">
              {copy.security}
              <ChevronDown size={19} aria-hidden className={`shrink-0 transition-transform duration-250 ease-out motion-reduce:transition-none ${showSec ? 'rotate-180' : ''}`} />
            </button>
            <Collapse id="account-security" open={showSec}>
              <div className="flex flex-col gap-4 pt-4">
                <div className="flex flex-col gap-2">
                  <div className="label text-muted">{copy.sessionsTitle}</div>
                  {busySec && !sessions.length ? (
                    <p className="text-sm text-muted">…</p>
                  ) : (
                    <ul className="flex flex-col gap-2 list-none p-0 m-0">
                      {sessions.map((s) => (
                        <li key={s.id} className="rounded-xl bg-card-soft px-3.5 py-2.5 flex items-center gap-3 text-sm">
                          <div className="flex-1 min-w-0">
                            <div className="font-extrabold truncate">
                              {s.current ? `${copy.currentSession} · ` : ''}{s.ipAddress || 'localhost'}
                            </div>
                            <div className="text-muted truncate">{s.userAgent || 'Browser'}</div>
                            <div className="text-xs text-muted">{new Date(s.lastSeenAt).toLocaleString(locale)}</div>
                          </div>
                          {!s.current && (
                            <button type="button" onClick={() => void revokeSession(s.id)}
                              className="p-2 rounded-lg hover:bg-card cursor-pointer text-[var(--bad-text)]" title={copy.revoke} aria-label={copy.revoke}>
                              <Trash2 size={16} aria-hidden />
                            </button>
                          )}
                        </li>
                      ))}
                    </ul>
                  )}
                </div>

                <div className="flex flex-col gap-2">
                  <div className="label text-muted">{copy.auditTitle}</div>
                  {events.length === 0 ? (
                    <p className="text-sm text-muted">{copy.noEvents}</p>
                  ) : (
                    <ul className="flex flex-col gap-1.5 list-none p-0 m-0 max-h-48 overflow-y-auto">
                      {events.slice(0, 15).map((ev) => (
                        <li key={ev.id} className="text-xs flex items-center justify-between gap-2 px-3 py-1.5 rounded-lg bg-card-soft">
                          <span className="font-bold mono">{ev.eventType}</span>
                          <span className="text-muted truncate">{ev.ipAddress} · {new Date(ev.createdAt).toLocaleString(locale)}</span>
                        </li>
                      ))}
                    </ul>
                  )}
                </div>
              </div>
            </Collapse>
          </div>
        </div>
      )}
    </Card>
  );
}
