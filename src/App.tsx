import React, { Suspense, lazy, useEffect, useState } from 'react';
import { Routes, Route, Navigate } from 'react-router-dom';
import AppShell from './components/AppShell';
import { Modal, PrimaryButton, Tico } from './components/ui';
import { useStore } from './lib/store';
import { loadEco } from './lib/eco';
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
  Learn: () => import('./pages/Learn'),
  Openings: () => import('./pages/Openings'),
  Scenarios: () => import('./pages/Scenarios'),
  Characters: () => import('./pages/Characters'),
  Progress: () => import('./pages/Progress'),
  Settings: () => import('./pages/Settings'),
  Analysis: () => import('./pages/Analysis'),
  Endgames: () => import('./pages/Endgames'),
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
const Learn = screen(loaders.Learn);
const Openings = screen(loaders.Openings);
const Scenarios = screen(loaders.Scenarios);
const Characters = screen(loaders.Characters);
const Progress = screen(loaders.Progress);
const Settings = screen(loaders.Settings);
const Analysis = screen(loaders.Analysis);
const Endgames = screen(loaders.Endgames);

const whenIdle = (fn: () => void) => ('requestIdleCallback' in window ? requestIdleCallback(fn, { timeout: 3000 }) : setTimeout(fn, 1500));

function preloadRest() {
  whenIdle(() => {
    void loadEco().catch(() => {});
    Object.values(loaders).forEach((load) => void load().catch(() => {}));
  });
}

function Welcome() {
  const [name, setName] = useState('');
  const updatePlayer = useStore((s) => s.updatePlayer);
  const save = () => name.trim() && updatePlayer((p) => ({ ...p, name: name.trim().slice(0, 24) }));
  return (
    <Modal label={t.welcome.hi}>
      <div className="flex flex-col items-center text-center gap-4">
        <Tico mood="hi" size={110} />
        <h2 className="h2">{t.welcome.hi}</h2>
        <p className="text-ink-2">{t.welcome.ask}</p>
        <form className="w-full flex flex-col gap-3" onSubmit={(e) => { e.preventDefault(); save(); }}>
          <label className="sr-only" htmlFor="welcome-name">{t.welcome.placeholder}</label>
          <input id="welcome-name" autoFocus value={name} onChange={(e) => setName(e.target.value)} placeholder={t.welcome.placeholder}
            className="w-full min-h-[56px] px-5 rounded-[10px] bg-card text-[18px] font-bold outline-none focus:border-ink" style={{ border: '2px solid var(--line)' }} />
          <PrimaryButton type="submit" color="coral" disabled={!name.trim()}>{t.welcome.go}</PrimaryButton>
        </form>
      </div>
    </Modal>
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
  const ready = useStore((s) => s.ready);
  const named = useStore((s) => !!s.player.name);
  useEffect(() => { init(); }, [init]);
  useEffect(() => { if (ready) preloadRest(); }, [ready]);

  if (!ready) return <div className="min-h-screen flex items-center justify-center"><Tico mood="time" size={96} /></div>;

  return (
    <AppShell>
      <Suspense fallback={null}>
      <Routes>
        <Route path="/" element={<Home />} />
        <Route path="/play" element={<Play />} />
        <Route path="/review" element={<Review />} />
        <Route path="/review/:gameId" element={<Review />} />
        <Route path="/puzzles" element={<Puzzles />} />
        <Route path="/puzzles/:mode" element={<PuzzleSolve />} />
        <Route path="/learn" element={<Learn />} />
        <Route path="/learn/openings" element={<Openings />} />
        <Route path="/learn/scenarios" element={<Scenarios />} />
        <Route path="/learn/endgames" element={<Endgames />} />
        <Route path="/learn/analysis" element={<Analysis />} />
        <Route path="/characters" element={<Characters />} />
        <Route path="/progress" element={<Progress />} />
        <Route path="/settings" element={<Settings />} />
        <Route path="/progress/settings" element={<Navigate to="/settings" replace />} />
        <Route path="*" element={<Home />} />
      </Routes>
      </Suspense>
      {!named && <Welcome />}
      <AwardToast />
    </AppShell>
  );
}
