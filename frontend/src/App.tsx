import React, { Suspense, lazy, useEffect, useState } from 'react';
import { Routes, Route, Navigate } from 'react-router-dom';
import AppShell from './components/AppShell';
import PieceArt from './components/PieceArt';
import { Modal, PrimaryButton, SecondaryButton, Tico } from './components/ui';
import { IndeterminateBar, LoadingScreen, RouteLoading } from './components/Loading';
import GoogleSignIn from './components/GoogleSignIn';
import { useStore } from './lib/store';
import { useAuth } from './lib/auth';
import { lang } from './lib/i18n';
import { ACHIEVEMENTS } from './lib/awards';
import { t } from './content/strings';
import Home from './pages/Home';

// Each screen is its own file, loaded on first visit, so the app starts with less code to read.
// Once the first screen is up, the rest load quietly in the background: moving between screens stays instant.
const loaders = {
  Play: () => import('./pages/Play'),
  Review: () => import('./pages/Review'),
  Puzzles: () => import('./pages/Puzzles'),
  PuzzleSolve: () => import('./pages/PuzzleSolve'),
  Openings: () => import('./pages/Openings'),
  Characters: () => import('./pages/Characters'),
  Progress: () => import('./pages/Progress'),
  Settings: () => import('./pages/Settings'),
  Analysis: () => import('./pages/Analysis'),
  Endgames: () => import('./pages/Endgames'),
  Tactics: () => import('./pages/Tactics'),
  Players: () => import('./pages/Players'),
  Profile: () => import('./pages/Profile'),
};
/** After a new release the old file names are gone: reload once to pick up the new ones. */
const screen = (load: () => Promise<{ default: React.ComponentType }>) => lazy(() => load().catch((err) => {
  if (!sessionStorage.getItem('tempo.reloaded')) {
    sessionStorage.setItem('tempo.reloaded', '1');
    location.reload();
    return new Promise<never>(() => {});
  }
  throw err;
}).then((m) => { sessionStorage.removeItem('tempo.reloaded'); return m; }));
const Play = screen(loaders.Play);
const Review = screen(loaders.Review);
const Puzzles = screen(loaders.Puzzles);
const PuzzleSolve = screen(loaders.PuzzleSolve);
const Openings = screen(loaders.Openings);
const Characters = screen(loaders.Characters);
const Progress = screen(loaders.Progress);
const Settings = screen(loaders.Settings);
const Analysis = screen(loaders.Analysis);
const Endgames = screen(loaders.Endgames);
const Tactics = screen(loaders.Tactics);
const Players = screen(loaders.Players);
const Profile = screen(loaders.Profile);

const whenIdle = (fn: () => void) => ('requestIdleCallback' in window ? requestIdleCallback(fn, { timeout: 3000 }) : setTimeout(fn, 1500));

function preloadRest() {
  whenIdle(() => {
    Object.values(loaders).forEach((load) => void load().catch(() => {}));
  });
}

function Welcome() {
  const [name, setName] = useState('');
  const updatePlayer = useStore((s) => s.updatePlayer);
  const googleEnabled = useAuth((s) => s.googleEnabled);
  const loading = useAuth((s) => s.status === 'loading');
  const [guest, setGuest] = useState(false);
  const showName = guest || (!loading && !googleEnabled);
  const pt = lang === 'pt';
  return (
    <main className="min-h-dvh grid place-items-center p-4">
      <section className="fade-up w-full max-w-[440px] overflow-hidden rounded-[20px] border-2 border-line bg-card text-center shadow-[0_8px_0_var(--line)]">
        <div aria-hidden className="flex justify-center items-end pb-5 pt-2 bg-sun-tint"
          style={{ backgroundImage: 'conic-gradient(from 90deg, var(--sun) 25%, transparent 0 50%, var(--sun) 0 75%, transparent 0)', backgroundSize: '88px 88px', backgroundBlendMode: 'soft-light' }}>
          <PieceArt code="wN" column={0} className="w-1/5 aspect-square shrink-0 -rotate-12" />
          <Tico mood="cheer" size={144} />
          <PieceArt code="bP" column={1} className="w-1/5 aspect-square shrink-0 rotate-12" />
        </div>
        <div className="flex flex-col items-center gap-5 p-6 sm:p-9">
          <div>
            <h1 className="h1 !text-[32px]">{showName ? t.welcome.hi : pt ? 'Boas-vindas ao Tempo' : 'Welcome to Tempo'}</h1>
            <p className="mt-3 text-ink-2 text-[17px] text-balance">
              {showName ? t.welcome.ask : pt
                ? 'Entre para acessar suas partidas e seu progresso em qualquer dispositivo.'
                : 'Sign in to access your games and progress on any device.'}
            </p>
          </div>
          {showName ? (
            <form className="w-full flex flex-col gap-3" onSubmit={(e) => {
              e.preventDefault();
              if (name.trim()) updatePlayer((p) => ({ ...p, name: name.trim() }));
            }}>
              <label className="sr-only" htmlFor="welcome-name">{t.welcome.placeholder}</label>
              <input id="welcome-name" autoFocus maxLength={24} value={name} onChange={(e) => setName(e.target.value)}
                placeholder={t.welcome.placeholder} className="min-h-14 px-4 rounded-[10px] bg-card text-lg font-bold border-2 border-line focus:border-ink" />
              <PrimaryButton type="submit" color="coral" disabled={!name.trim()}>{t.welcome.go}</PrimaryButton>
              {googleEnabled && <button type="button" className="min-h-11 font-bold underline cursor-pointer" onClick={() => setGuest(false)}>
                {pt ? 'Voltar ao login' : 'Back to sign-in'}
              </button>}
            </form>
          ) : (
            <>
              {loading ? (
                <div role="status" className="w-full flex flex-col items-center gap-2 py-2">
                  <span className="text-sm font-bold text-muted">{pt ? 'Verificando sessão…' : 'Checking sign-in…'}</span>
                  <IndeterminateBar color="var(--sun)" className="w-full max-w-[220px]" />
                </div>
              ) : <GoogleSignIn />}
              <div className="w-full flex items-center gap-3 text-muted text-sm font-bold">
                <span className="flex-1 h-px bg-line" />{pt ? 'ou' : 'or'}<span className="flex-1 h-px bg-line" />
              </div>
              <div className="w-full">
                <SecondaryButton className="w-full" onClick={() => setGuest(true)}>
                  {pt ? 'Continuar como visitante' : 'Continue as guest'}
                </SecondaryButton>
                <p className="mt-3 text-sm text-muted">{pt ? 'O progresso de visitante fica só neste navegador.' : 'Guest progress stays in this browser.'}</p>
              </div>
            </>
          )}
        </div>
      </section>
    </main>
  );
}

function LocalImportPrompt() {
  const show = useAuth((s) => s.promptLocalImport);
  const importing = useAuth((s) => s.importingLocal);
  const err = useAuth((s) => s.importError);
  const importLocal = useAuth((s) => s.importLocalData);
  const dismiss = useAuth((s) => s.dismissLocalImport);
  const pt = lang === 'pt';
  if (!show) return null;
  return (
    <Modal label={pt ? 'Migrar dados locais' : 'Migrate local data'} onClose={dismiss}>
      <div className="flex flex-col items-center text-center gap-4">
        <Tico mood="cheer" size={96} />
        <h2 className="h2">{pt ? 'Encontramos seu progresso local!' : 'We found your local progress!'}</h2>
        <p className="text-ink-2">
          {pt
            ? 'Quer enviar suas partidas, conquistas, aberturas e preferências deste navegador para sua conta?'
            : 'Would you like to transfer your games, awards, openings, and preferences from this browser to your account?'}
        </p>
        {err && <p role="alert" className="text-sm font-bold text-[var(--bad-text)]">{err}</p>}
        <div className="w-full flex flex-col gap-2.5">
          <PrimaryButton color="cobalt" disabled={importing} onClick={() => void importLocal()}>
            {importing ? (pt ? 'Migrando…' : 'Migrating…') : (pt ? 'Migrar meus dados' : 'Migrate my data')}
          </PrimaryButton>
          <SecondaryButton disabled={importing} onClick={dismiss}>
            {pt ? 'Agora não' : 'Not now'}
          </SecondaryButton>
        </div>
      </div>
    </Modal>
  );
}

function AuthErrorToast() {
  const err = useAuth((s) => s.authError);
  const clear = useAuth((s) => s.clearAuthError);
  const pt = lang === 'pt';
  useEffect(() => {
    if (!err) return;
    const id = window.setTimeout(clear, 7000);
    return () => window.clearTimeout(id);
  }, [err, clear]);
  if (!err) return null;
  const msg = err === 'not_allowed'
    ? (pt ? 'Este e-mail Google não está autorizado neste servidor.' : 'This Google email is not on the server allowlist.')
    : err === 'cancelled'
      ? (pt ? 'Login cancelado.' : 'Sign-in cancelled.')
      : (pt ? 'Não foi possível concluir o login com Google.' : 'Could not complete Google sign-in.');
  return (
    <div className="fixed bottom-5 left-5 z-50 card fade-up flex items-center gap-3 !p-4 max-w-[360px]" role="alert">
      <div className="flex-1 text-sm font-extrabold text-[var(--bad-text)]">{msg}</div>
      <button type="button" onClick={clear} className="text-xs font-extrabold underline cursor-pointer">{t.common.close}</button>
    </div>
  );
}

function AwardToast() {
  const fresh = useStore((s) => s.freshAwards);
  const clear = useStore((s) => s.clearFreshAwards);
  useEffect(() => {
    if (!fresh.length) return;
    const id = window.setTimeout(clear, 5000);
    return () => window.clearTimeout(id);
  }, [fresh, clear]);
  if (!fresh.length) return null;
  const a = ACHIEVEMENTS.find((x) => x.id === fresh[fresh.length - 1]);
  if (!a) return null;
  return (
    <div className="fixed bottom-5 right-5 z-50 card fade-up flex items-center gap-4 !p-4 !pr-6" role="status">
      <span className="w-14 h-14 rounded-full flex items-center justify-center text-white font-extrabold text-[18px]" style={{ background: a.color, fontFamily: 'var(--font-display)' }}>{a.mark}</span>
      <div>
        <div className="label text-muted">{t.progress.newAward}</div>
        <div className="font-extrabold text-[18px]">{a.label}</div>
      </div>
      <Tico mood="cheer" size={48} />
    </div>
  );
}

export default function App() {
  const init = useStore((s) => s.init);
  const initAuth = useAuth((s) => s.init);
  const ready = useStore((s) => s.ready);
  const authStatus = useAuth((s) => s.status);
  const named = useStore((s) => !!s.player.name);
  useEffect(() => { init().then(() => initAuth()); }, [init, initAuth]);
  useEffect(() => { if (ready) preloadRest(); }, [ready]);

  if (!ready) return <LoadingScreen fullPage title={t.loading.appTitle} sub={t.loading.appSub} accent="sun" />;

  if (!named && authStatus !== 'authenticated') return <><Welcome /><AuthErrorToast /></>;

  return (
    <AppShell>
      <Suspense fallback={<RouteLoading />}>
      <Routes>
        <Route path="/" element={<Home />} />
        <Route path="/play" element={<Play />} />
        <Route path="/review" element={<Review />} />
        <Route path="/review/:gameId" element={<Review />} />
        <Route path="/puzzles" element={<Puzzles />} />
        <Route path="/puzzles/:mode" element={<PuzzleSolve />} />
        <Route path="/learn" element={<Navigate to="/learn/openings" replace />} />
        <Route path="/learn/openings" element={<Openings />} />
        <Route path="/learn/tactics" element={<Tactics />} />
        <Route path="/learn/endgames" element={<Endgames />} />
        <Route path="/learn/analysis" element={<Analysis />} />
        <Route path="/characters" element={<Characters />} />
        <Route path="/progress" element={<Progress />} />
        <Route path="/players" element={<Players />} />
        <Route path="/u/:username" element={<Profile />} />
        <Route path="/settings" element={<Settings />} />
        <Route path="/progress/settings" element={<Navigate to="/settings" replace />} />
        <Route path="*" element={<Home />} />
      </Routes>
      </Suspense>
      <LocalImportPrompt />
      <AuthErrorToast />
      <AwardToast />
    </AppShell>
  );
}
