import { t } from '../content/strings';
import { RATING_META } from '../lib/ratingMeta';
import type { MoveRating } from '../lib/types';

export type BadgeKind = MoveRating | 'checkmate' | 'stalemate';

const badges = {
  ...RATING_META,
  checkmate: { label: t.a11y.checkmate, icon: '#', color: 'var(--bad)', fg: '#fff' },
  stalemate: { label: t.a11y.stalemate, icon: '½', color: 'var(--sun)', fg: '#221C18' },
} as const;

// Draw around (0, 0) so the same mark scales from a list cell to a board square.
const bang = <path d="M0 -5.5V1.5 M0 5.5v0" />;
const question = <path d="M-2.6 -3.2C-2.3 -6.7 2.7 -6.4 2.7 -3.1C2.7 -.6 0 -.8 0 1.6 M0 5.5v0" />;
const marks = {
  '≡': <path d="M-5 -4H5 M-5 0H5 M-5 4H5" />,
  '→': <path d="M-6 0H6 M1 -5L6 0L1 5" />,
  '!!': <><g transform="translate(-2.6 0)">{bang}</g><g transform="translate(2.6 0)">{bang}</g></>,
  '!': bang,
  '★': <path fill="currentColor" strokeWidth="1" d="M0 -7.5L2.3 -2.7L7.5 -2L3.7 1.7L4.6 7L0 4.5L-4.6 7L-3.7 1.7L-7.5 -2L-2.3 -2.7Z" />,
  '✓': <path d="M-5.5 0L-1.6 4.1L5.5 -4.1" />,
  '?!': <><g transform="translate(-2.6 0)">{question}</g><g transform="translate(5.2 0)">{bang}</g></>,
  '?': question,
  '×': <path d="M-4.5 -4.5L4.5 4.5 M4.5 -4.5L-4.5 4.5" />,
  '??': <g strokeWidth="2.2"><g transform="translate(-4.2 0)">{question}</g><g transform="translate(4.2 0)">{question}</g></g>,
  '#': <path strokeWidth="2" d="M-1.5 -6L-4 6 M4 -6L1.5 6 M-5 -2.5H6 M-6 2.5H5" />,
  '½': <path strokeWidth="1.6" d="M-7 -4.5L-5 -6V0 M-4.5 6L4.5 -6 M3 1.5C3 -1 7 -1 7 1.5Q7 3 3 6H7" />,
};

export default function RatingBadge({ rating, size = 24 }: { rating: BadgeKind; size?: number | string }) {
  const { label, icon, color, fg } = badges[rating];
  return (
    <span className="inline-grid shrink-0 place-items-center rounded-full" role="img" title={label} aria-label={label}
      style={{ width: size, height: size, background: color, color: fg }}>
      <svg aria-hidden width="100%" height="100%" viewBox="-15 -15 30 30" fill="none" stroke="currentColor"
        strokeWidth="2.7" strokeLinecap="round" strokeLinejoin="round">
        {marks[icon]}
      </svg>
    </span>
  );
}
