import { Link } from 'react-router-dom';
import Board from '../components/Board';
import { SecondaryButton } from '../components/ui';
import { t } from '../content/strings';

const FENS = [
  '8/8/8/4k3/8/8/8/3QK3 w - - 0 1',
  '8/8/8/4k3/8/8/8/R3K3 w - - 0 1',
  '8/8/8/4k3/8/8/8/2B1KB2 w - - 0 1',
  '8/8/8/4k3/8/4K3/4P3/8 w - - 0 1',
  '1K1k4/1P6/8/8/8/8/r7/2R5 w - - 0 1',
];
const ENDINGS = FENS.map((fen, i) => ({ ...t.endgames.list[i], fen }));

export default function Endgames() {
  return (
    <div className="flex flex-col gap-6">
      <div className="flex items-center gap-4 flex-wrap">
        <SecondaryButton to="/learn">{'←'} {t.learn.title}</SecondaryButton>
        <div>
          <h1 className="h1">{t.endgames.title}</h1>
          <p className="text-[18px] text-ink-2 mt-1">{t.endgames.sub}</p>
        </div>
      </div>
      <div className="grid grid-cols-1 min-[640px]:grid-cols-2 min-[1100px]:grid-cols-3 gap-4">
        {ENDINGS.map((e) => (
          <Link key={e.title} to={`/play?c=sage&fen=${encodeURIComponent(e.fen)}`} className="card !p-5 flex flex-col gap-3 no-underline text-ink hover:-translate-y-0.5 transition-transform">
            <div className="w-full max-w-[260px] self-center"><Board fen={e.fen} label={e.title} still /></div>
            <h2 className="h2 !text-[22px]">{e.title}</h2>
            <p className="text-[16px] text-muted flex-1">{e.sub}</p>
            <span className="btn2 self-start">{t.endgames.play}</span>
          </Link>
        ))}
      </div>
    </div>
  );
}
