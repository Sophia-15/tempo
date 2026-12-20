import { t } from '../content/strings';
import { usePrefs } from '../lib/prefs';

export default function PuzzleRatingToggle({ hinted = false, locked = false }: { hinted?: boolean; locked?: boolean }) {
  const rated = usePrefs(s => s.ratedPuzzles);
  const setPrefs = usePrefs(s => s.set);
  return (
    <label className="inline-flex items-center gap-2 text-sm font-bold">
      {t.puzzles.rated}
      <button type="button" role="switch" aria-checked={rated && !hinted} disabled={hinted || locked}
        className="switch disabled:cursor-default" onClick={() => setPrefs({ ratedPuzzles: !rated })}>
        <span />
      </button>
    </label>
  );
}
