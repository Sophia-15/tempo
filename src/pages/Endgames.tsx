import { Play } from 'lucide-react';
import StudyCard, { StudyGrid } from '../components/StudyCard';
import { t } from '../content/strings';

const ENDGAME_DEFS = [
  { fen: '8/8/8/4k3/8/8/8/3QK3 w - - 0 1', tint: 'var(--coral-tint)', accent: 'var(--coral)' },
  { fen: '8/8/8/4k3/8/8/8/R3K3 w - - 0 1', tint: 'var(--sun-tint)', accent: 'var(--sun)' },
  { fen: '8/8/8/4k3/8/8/8/2B1KB2 w - - 0 1', tint: 'var(--good-tint)', accent: 'var(--good)' },
  { fen: '8/8/8/4k3/8/4K3/4P3/8 w - - 0 1', tint: 'var(--teal-tint)', accent: 'var(--teal)' },
  { fen: '1K1k4/1P6/8/8/8/8/r7/2R5 w - - 0 1', tint: 'var(--berry-tint)', accent: 'var(--berry)' },
];
const ENDINGS = ENDGAME_DEFS.map((def, i) => ({ ...t.endgames.list[i], ...def }));

export default function Endgames() {
  return (
    <div className="flex flex-col gap-6">
      <div>
        <h1 className="h1">{t.endgames.title}</h1>
        <p className="text-[18px] text-ink-2 mt-1">{t.endgames.sub}</p>
      </div>
      <StudyGrid>
        {ENDINGS.map((e) => (
          <StudyCard
            key={e.title}
            title={e.title}
            fen={e.fen}
            tint={e.tint}
            accent={e.accent}
            to={`/play?c=sage&fen=${encodeURIComponent(e.fen)}`}
          >
            <p className="text-[15px] text-muted leading-snug">{e.sub}</p>
            <span className="mt-auto pt-1 inline-flex items-center gap-1.5 text-[15px] font-extrabold text-ink">
              <span className="w-6 h-6 rounded-full inline-flex items-center justify-center bg-card-soft border border-line group-hover:bg-ink group-hover:text-on-ink group-hover:border-ink transition-colors">
                <Play size={11} fill="currentColor" aria-hidden />
              </span>
              {t.endgames.play}
            </span>
          </StudyCard>
        ))}
      </StudyGrid>
    </div>
  );
}
