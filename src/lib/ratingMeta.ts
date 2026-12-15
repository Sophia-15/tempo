import type { MoveRating } from './types';
import { t } from '../content/strings';
import { soft } from './themeColor';

type Meta = { label: string; icon: string; color: string; fg: string; tint: string };

const META: Record<MoveRating, { icon: string; color: string; fg: string; tint: string }> = {
  book: { icon: '≡', color: 'var(--rate-book)', fg: '#fff', tint: soft('#F3E8DA') },
  forced: { icon: '→', color: 'var(--rate-forced)', fg: '#fff', tint: soft('#EFEAE4') },
  brilliant: { icon: '!!', color: 'var(--rate-brilliant)', fg: '#fff', tint: 'var(--teal-tint)' },
  great: { icon: '!', color: 'var(--rate-great)', fg: '#fff', tint: 'var(--cobalt-tint)' },
  best: { icon: '★', color: 'var(--rate-best)', fg: '#fff', tint: 'var(--good-tint)' },
  excellent: { icon: '✓', color: 'var(--rate-excellent)', fg: '#fff', tint: 'var(--good-tint)' },
  good: { icon: '✓', color: 'var(--rate-good)', fg: '#fff', tint: soft('#EAF1EB') },
  inaccuracy: { icon: '?!', color: 'var(--rate-inaccuracy)', fg: '#221C18', tint: 'var(--sun-tint)' },
  mistake: { icon: '?', color: 'var(--rate-mistake)', fg: '#fff', tint: soft('#FFE6CC') },
  miss: { icon: '×', color: 'var(--rate-miss)', fg: '#fff', tint: 'var(--bad-tint)' },
  blunder: { icon: '??', color: 'var(--rate-blunder)', fg: '#fff', tint: 'var(--bad-tint)' },
};

export const RATING_META = Object.fromEntries(
  Object.entries(META).map(([k, v]) => [k, { ...v, label: t.ratings[k as MoveRating] }]),
) as Record<MoveRating, Meta>;
