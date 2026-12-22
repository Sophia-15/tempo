import { t } from '../content/strings';
import { usePrefs } from '../lib/prefs';

export default function PuzzleRatingToggle({ hinted = false, locked = false }: { hinted?: boolean; locked?: boolean }) {
  const rated = usePrefs(s => s.ratedPuzzles);
  const setPrefs = usePrefs(s => s.set);
  return (
    <button type="button" role="switch" aria-checked={rated && !hinted} disabled={hinted || locked}
      className="group ml-auto inline-flex min-h-11 items-center gap-2 text-sm font-bold text-muted enabled:cursor-pointer enabled:hover:text-ink"
      onClick={() => setPrefs({ ratedPuzzles: !rated })}>
      {t.puzzles.rated}
      <span className="flex h-5 w-9 shrink-0 items-center rounded-full bg-[var(--line-strong)] p-0.5 transition-colors group-aria-checked:bg-[var(--good)]">
        <span className="size-4 rounded-full bg-white shadow-sm transition-transform group-aria-checked:translate-x-4" />
      </span>
    </button>
  );
}
