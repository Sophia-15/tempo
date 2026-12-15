import type { ReactNode } from 'react';
import { Link } from 'react-router-dom';
import { Target, Trophy, Grid3x3, BookOpen } from 'lucide-react';
import { t } from '../content/strings';

export default function Learn() {
  return (
    <div className="flex flex-col gap-8">
      <h1 className="h1">{t.learn.title}</h1>

      <section className="flex flex-col gap-4">
        <div className="grid grid-cols-1 min-[640px]:grid-cols-2 min-[1100px]:grid-cols-4 gap-4">
          <Tool to="/learn/scenarios" tint="var(--berry-tint)" color="var(--berry)" icon={<Target aria-hidden />} {...pair(t.learn.tools.scenarios)} />
          <Tool to="/learn/endgames" tint="var(--teal-tint)" color="var(--teal)" icon={<Trophy aria-hidden />} {...pair(t.learn.tools.endgames)} />
          <Tool to="/learn/analysis" tint="var(--cobalt-tint)" color="var(--cobalt)" icon={<Grid3x3 aria-hidden />} {...pair(t.learn.tools.analysis)} />
          <Tool to="/learn/openings" tint="var(--sun-tint)" color="var(--sun)" icon={<BookOpen aria-hidden />} {...pair(t.learn.tools.openings)} />
        </div>
      </section>
    </div>
  );
}

const pair = ([title, sub]: string[]) => ({ title, sub });

function Tool({ to, tint, color, icon, title, sub }: { to: string; tint: string; color: string; icon: ReactNode; title: string; sub: string }) {
  return (
    <Link to={to} className="tint-card !p-5 flex items-start gap-3.5 no-underline text-ink hover:brightness-[0.98]" style={{ background: tint }}>
      <span className="w-12 h-12 rounded-[8px] flex items-center justify-center text-white shrink-0" style={{ background: color }}>{icon}</span>
      <span>
        <span className="block font-extrabold text-[18px]">{title}</span>
        <span className="block text-[15px] text-ink-2">{sub}</span>
      </span>
    </Link>
  );
}
