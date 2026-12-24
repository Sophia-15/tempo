import { t } from '../content/strings';
import type { Award } from '../lib/types';

export default function AwardGrid({ awards }: { awards: Award[] }) {
  return (
    <ul className="grid grid-cols-2 min-[600px]:grid-cols-4 min-[1000px]:grid-cols-6 gap-3 list-none p-0 m-0">
      {awards.map((a) => (
        <li key={a.id} className="rounded-[12px] bg-card-soft p-4 flex flex-col items-center gap-2.5 text-center"
          aria-label={`${a.label}${a.earnedAt ? t.progress.earned : t.progress.notEarned}`}>
          <span className="w-14 h-14 rounded-full flex items-center justify-center text-white font-extrabold" aria-hidden
            style={{ background: a.earnedAt ? a.color : 'var(--line)', color: a.earnedAt ? '#fff' : 'var(--muted)', fontFamily: 'var(--font-display)', fontSize: a.mark.length > 3 ? 15 : 20 }}>{a.mark}</span>
          <span className="text-[14px] font-extrabold leading-tight [overflow-wrap:anywhere]" style={{ color: a.earnedAt ? 'var(--ink)' : 'var(--muted)' }}>{a.label}</span>
        </li>
      ))}
    </ul>
  );
}
