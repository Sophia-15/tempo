import { t } from '../content/strings';
import { usePrefs } from '../lib/prefs';

export default function PuzzleRatingToggle({ hinted = false, locked = false }: { hinted?: boolean; locked?: boolean }) {
  const rated = usePrefs(s => s.ratedPuzzles);
  const setPrefs = usePrefs(s => s.set);
  return (
    <button type="button" role="switch" aria-label={t.puzzles.rated} aria-checked={rated && !hinted} disabled={hinted || locked}
      className="stat group enabled:cursor-pointer"
      onClick={() => setPrefs({ ratedPuzzles: !rated })}>
      <span className="stat-label">{t.puzzles.ratedShort}</span>
      <span className="my-0.5 flex h-6 w-11 shrink-0 items-center rounded-full bg-[var(--line-strong)] p-0.5 transition-colors group-aria-checked:bg-[var(--good)]">
        <span className="size-5 rounded-full bg-white shadow-sm transition-transform group-aria-checked:translate-x-5" />
      </span>
    </button>
  );
}
