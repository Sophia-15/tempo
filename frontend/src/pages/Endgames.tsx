import { useState } from 'react';
import { Play } from 'lucide-react';
import StudyCard, { StudyGrid } from '../components/StudyCard';
import { Pill } from '../components/ui';
import { t } from '../content/strings';

type EndgameCategory = 'mates' | 'pawns' | 'rooks' | 'pieces';
type Filter = 'all' | EndgameCategory;

const ENDGAME_DEFS: { fen: string; category: EndgameCategory; tint: string; accent: string }[] = [
  // Basic Mates
  { fen: '8/8/8/4k3/8/8/8/3QK3 w - - 0 1', category: 'mates', tint: 'var(--coral-tint)', accent: 'var(--coral)' },
  { fen: '8/8/8/4k3/8/8/8/R3K3 w - - 0 1', category: 'mates', tint: 'var(--sun-tint)', accent: 'var(--sun)' },
  { fen: '8/8/8/4k3/8/8/8/2B1KB2 w - - 0 1', category: 'mates', tint: 'var(--good-tint)', accent: 'var(--good)' },
  { fen: '8/8/8/4k3/8/8/8/2B1KN2 w - - 0 1', category: 'mates', tint: 'var(--violet-tint)', accent: 'var(--violet)' },
  // Pawn Endgames
  { fen: '8/8/8/4k3/8/4K3/4P3/8 w - - 0 1', category: 'pawns', tint: 'var(--teal-tint)', accent: 'var(--teal)' },
  { fen: '8/8/8/p7/8/8/5K2/7k w - - 0 1', category: 'pawns', tint: 'var(--cobalt-tint)', accent: 'var(--cobalt)' },
  { fen: 'k7/5ppp/8/5PPP/8/8/8/4K3 w - - 0 1', category: 'pawns', tint: 'var(--coral-tint)', accent: 'var(--coral)' },
  { fen: '8/5pk1/8/P4p2/8/5P2/4K3/8 w - - 0 1', category: 'pawns', tint: 'var(--sun-tint)', accent: 'var(--sun)' },
  // Rook Endgames
  { fen: '1K1k4/1P6/8/8/8/8/r7/2R5 w - - 0 1', category: 'rooks', tint: 'var(--berry-tint)', accent: 'var(--berry)' },
  { fen: '4r3/8/8/4k3/4p3/R7/8/4K3 w - - 0 1', category: 'rooks', tint: 'var(--cobalt-tint)', accent: 'var(--cobalt)' },
  { fen: '8/6k1/8/8/8/p4R2/6K1/r7 w - - 0 1', category: 'rooks', tint: 'var(--teal-tint)', accent: 'var(--teal)' },
  { fen: '8/8/1KP5/3r4/8/8/8/k7 w - - 0 1', category: 'rooks', tint: 'var(--violet-tint)', accent: 'var(--violet)' },
  { fen: '8/8/8/8/4k3/3p4/8/R3K3 w - - 0 1', category: 'rooks', tint: 'var(--good-tint)', accent: 'var(--good)' },
  // Queen & Pieces
  { fen: '8/8/8/8/8/4Q3/3pk3/7K w - - 0 1', category: 'pieces', tint: 'var(--berry-tint)', accent: 'var(--berry)' },
];

const ENDINGS = ENDGAME_DEFS.map((def, i) => ({ ...t.endgames.list[i], ...def }));

export default function Endgames() {
  const [filter, setFilter] = useState<Filter>('all');
  const shown = filter === 'all' ? ENDINGS : ENDINGS.filter((e) => e.category === filter);

  return (
    <div className="flex flex-col gap-6">
      <div className="flex items-end justify-between gap-4 flex-wrap">
        <div>
          <h1 className="h1">{t.endgames.title}</h1>
          <p className="text-[18px] text-ink-2 mt-1">{t.endgames.sub}</p>
        </div>
        <div className="flex flex-wrap gap-2" role="group" aria-label={t.endgames.filterLabel}>
          {(['all', 'mates', 'pawns', 'rooks', 'pieces'] as Filter[]).map((f) => (
            <Pill key={f} on={filter === f} onClick={() => setFilter(f)}>
              {t.endgames.categories[f]}
            </Pill>
          ))}
        </div>
      </div>
      <StudyGrid>
        {shown.map((e) => (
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
