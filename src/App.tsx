import { useEffect, useState } from 'react';
import { Routes, Route, Navigate } from 'react-router-dom';
import AppShell from './components/AppShell';
import { Modal, PrimaryButton, Tico } from './components/ui';
import { useStore } from './lib/store';
import { loadEco } from './lib/eco';
import { ACHIEVEMENTS } from './lib/awards';
import { t } from './content/strings';
import Home from './pages/Home';
import Play from './pages/Play';
import Review from './pages/Review';
import Puzzles from './pages/Puzzles';
import PuzzleSolve from './pages/PuzzleSolve';
import Learn from './pages/Learn';
import Openings from './pages/Openings';
import Scenarios from './pages/Scenarios';
import Characters from './pages/Characters';
import Progress from './pages/Progress';
import Settings from './pages/Settings';
import Analysis from './pages/Analysis';
import Endgames from './pages/Endgames';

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
  useEffect(() => { init(); loadEco(); }, [init]);

  if (!ready) return <div className="min-h-screen flex items-center justify-center"><Tico mood="time" size={96} /></div>;

  return (
    <AppShell>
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
      {!named && <Welcome />}
      <AwardToast />
    </AppShell>
  );
}
