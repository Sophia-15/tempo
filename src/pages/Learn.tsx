import { useState, type ReactNode } from 'react';
import { Link } from 'react-router-dom';
import { Target, Trophy, Grid3x3, BookOpen, Check, Lock } from 'lucide-react';
import { CharacterAvatar, Chip, Pill, ProgressBar } from '../components/ui';
import { COURSES, PATH } from '../content/courses';
import { OTTO, personById } from '../content/characters';
import { t } from '../content/strings';
import { useStore } from '../lib/store';

const TOPIC_TINT: Record<string, string> = { Tactics: 'var(--coral-tint)', Strategy: 'var(--cobalt-tint)', Openings: 'var(--sun-tint)', Endgames: 'var(--teal-tint)', Basics: 'var(--card-soft)' };

export default function Learn() {
  const lessons = useStore((s) => s.lessons);
  const [filter, setFilter] = useState('All');
  const stepDone = PATH.map((s) => s.courses.filter((id) => lessons[id]?.done).length);
  const current = PATH.findIndex((s, i) => stepDone[i] < s.courses.length);

  return (
    <div className="flex flex-col gap-8">
      <h1 className="h1">{t.learn.title}</h1>

      <section className="tint-card flex flex-col gap-5 text-white" style={{ background: 'var(--cobalt)' }}>
        <div className="flex items-center gap-4">
          <CharacterAvatar src={OTTO.avatar} alt={OTTO.name} size={72} style={{ border: '3px solid #fff' }} />
          <div>
            <h2 className="h2">{t.learn.path}</h2>
            <p className="text-[16px] opacity-90">{t.learn.pathSub}</p>
          </div>
        </div>
        <div className="grid grid-cols-1 min-[600px]:grid-cols-2 min-[1100px]:grid-cols-4 gap-3">
          {PATH.map((s, i) => {
            const done = stepDone[i] === s.courses.length;
            const locked = current !== -1 && i > current;
            const isCur = i === current;
            const nextId = s.courses.find((id) => !lessons[id]?.done) ?? s.courses[0];
            const body = (
              <>
                <span className="label opacity-80">{t.learn.step(i + 1)}</span>
                <span className="h2 !text-[22px]">{s.title}</span>
                <ProgressBar value={stepDone[i] / s.courses.length} color={isCur ? 'var(--ink)' : done ? 'var(--sun)' : '#fff'} track={isCur ? 'rgba(34,28,24,.15)' : 'rgba(255,255,255,.25)'} />
                <span className="text-[14px] font-extrabold flex items-center gap-1.5">
                  {locked ? <><Lock size={14} aria-hidden />{t.learn.locked}</> : done ? <><Check size={16} aria-hidden />{t.learn.done}</> : t.learn.lessonOf(stepDone[i] + 1, s.courses.length)}
                </span>
              </>
            );
            const style = { background: isCur ? 'var(--sun)' : done ? 'var(--card)' : 'rgba(255,255,255,.14)', color: isCur || done ? 'var(--ink)' : '#fff', opacity: locked ? 0.55 : 1 };
            return locked
              ? <div key={s.title} className="rounded-[20px] p-4 flex flex-col gap-2" style={style} aria-disabled>{body}</div>
              : <Link key={s.title} to={`/learn/course/${nextId}`} className="rounded-[20px] p-4 flex flex-col gap-2 no-underline hover:-translate-y-0.5 transition-transform" style={style}>{body}</Link>;
          })}
        </div>
      </section>

      <section className="flex flex-col gap-4">
        <div className="flex items-center justify-between gap-4 flex-wrap">
          <h2 className="h2">{t.learn.courses}</h2>
          <div className="flex gap-2 flex-wrap">{Object.entries(t.learn.filters).map(([k, f]) => <Pill key={k} on={filter === k} onClick={() => setFilter(k)}>{f}</Pill>)}</div>
        </div>
        <div className="grid grid-cols-1 min-[640px]:grid-cols-2 min-[1100px]:grid-cols-4 gap-4">
          {COURSES.filter((c) => c.topic !== 'Basics' && (filter === 'All' || c.topic === filter)).map((c) => {
            const teacher = personById(c.teacherId);
            const st = lessons[c.id];
            return (
              <Link key={c.id} to={`/learn/course/${c.id}`} className="card !p-5 flex flex-col gap-3 no-underline text-ink hover:-translate-y-0.5 transition-transform">
                <div className="flex items-center justify-between gap-2">
                  <Chip bg={TOPIC_TINT[c.topic]}>{t.learn.topics[c.topic]}</Chip>
                  <span className="mono text-[15px] text-muted">{st?.done ? <Check size={20} color="var(--good)" aria-label={t.learn.done} /> : t.learn.min(c.minutes)}</span>
                </div>
                <h3 className="h2 !text-[21px] flex-1">{c.title}</h3>
                {st && !st.done && st.page > 0 && <ProgressBar value={st.page / c.pages.length} />}
                <div className="flex items-center gap-2.5">
                  <CharacterAvatar src={teacher.avatar} size={36} />
                  <span className="text-[14px] text-muted">{t.learn.withTeacher(teacher.first, t.levels[c.level] ?? c.level)}</span>
                </div>
              </Link>
            );
          })}
        </div>
      </section>

      <section className="flex flex-col gap-4">
        <h2 className="h2">{t.learn.train}</h2>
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
      <span className="w-12 h-12 rounded-[14px] flex items-center justify-center text-white shrink-0" style={{ background: color }}>{icon}</span>
      <span>
        <span className="block font-extrabold text-[18px]">{title}</span>
        <span className="block text-[15px] text-ink-2">{sub}</span>
      </span>
    </Link>
  );
}
