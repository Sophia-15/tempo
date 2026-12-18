import BackLink from '../components/BackLink';
import { useEffect, useState } from 'react';
import { useNavigate, useParams } from 'react-router-dom';
import { Chess } from 'chess.js';
import Board, { checkSquare, mateSquare } from '../components/Board';
import { useScript } from '../components/useScript';
import { Layout } from './Play';
import { Chip, CoachBubble, PrimaryButton, ProgressBar, SecondaryButton, Tico } from '../components/ui';
import { courseById, PATH_ORDER } from '../content/courses';
import { personById } from '../content/characters';
import { t } from '../content/strings';
import { useStore } from '../lib/store';

const NO_MOVES: string[] = [];

export default function Course() {
  const { courseId = '' } = useParams();
  const course = courseById(courseId);
  const navigate = useNavigate();
  const saved = useStore((s) => s.lessons[courseId]);
  const recordLesson = useStore((s) => s.recordLesson);
  const [page, setPage] = useState(() => (saved && !saved.done ? Math.min(saved.page, (course?.pages.length ?? 1) - 1) : 0));
  const [finished, setFinished] = useState(false);
  const p = course?.pages[page];
  const run = useScript(p?.fen ?? new Chess().fen(), p?.task?.moves ?? NO_MOVES);
  useEffect(() => { setFinished(false); }, [courseId]);

  if (!course || !p) return <p>{t.review.notFound}</p>;
  const teacher = personById(course.teacherId);
  const side = new Chess(p.fen).turn();
  const hasTask = !!p.task;
  const canNext = !hasTask || run.status === 'done';
  const mate = mateSquare(run.fen);

  const next = () => {
    if (page + 1 < course.pages.length) {
      setPage(page + 1);
      recordLesson(course.id, page + 1, false);
    } else {
      recordLesson(course.id, course.pages.length, true);
      setFinished(true);
    }
  };
  const nextCourseId = PATH_ORDER[PATH_ORDER.indexOf(course.id) + 1];

  const status = run.status === 'done' ? t.learn.wellDone : run.status === 'wrong' ? t.learn.tryAgain : run.status === 'good' ? t.learn.good : null;

  return (
    <div className="flex flex-col gap-5">
      <div className="flex items-center gap-4 flex-wrap">
        <BackLink to="/learn" label={t.learn.title} />
        <div className="flex-1 min-w-[200px]">
          <h1 className="h2 !text-[28px]">{course.title}</h1>
          <div className="flex items-center gap-3 mt-1.5">
            <ProgressBar value={(finished ? course.pages.length : page) / course.pages.length} className="flex-1 max-w-[320px]" />
            <span className="num text-[15px] text-muted">{t.learn.pageOf(Math.min(page + 1, course.pages.length), course.pages.length)}</span>
          </div>
        </div>
      </div>
      <Layout board={
        <Board fen={run.fen} orientation={side === 'w' ? 'white' : 'black'} lastMove={run.lastMove} interactive={hasTask && run.playerTurn && !finished}
          movable={side} onMove={run.onMove} shake={run.shake} mate={mate} check={mate ? null : checkSquare(run.fen)}
          arrows={(p.arrows ?? []).map((a) => ({ ...a, color: 'var(--arrow-best)' }))} label={t.a11y.boards.lesson} />
      } panel={
        <div className="card flex flex-col gap-5">
          {finished ? (
            <div className="flex flex-col items-center text-center gap-4 fade-up">
              <Tico mood="cheer" size={110} />
              <h2 className="h2 !text-[30px]">{t.learn.courseDone}</h2>
              <div className="w-full flex flex-col gap-2.5">
                {nextCourseId && <PrimaryButton color="cobalt" onClick={() => navigate(`/learn/course/${nextCourseId}`)}>{t.learn.nextCourse}</PrimaryButton>}
                <SecondaryButton to="/learn">{t.learn.backToLearn}</SecondaryButton>
              </div>
            </div>
          ) : (
            <>
              <div className="flex items-center gap-2">
                {p.check && <Chip bg="var(--cobalt)" fg="#fff">{t.learn.check}</Chip>}
                <span className="label text-muted">{t.learn.withTeacher(teacher.first, t.levels[course.level] ?? course.level)}</span>
              </div>
              <CoachBubble avatar={teacher.avatar} alt={teacher.name} tint={teacher.tint} size={56}>{p.text}</CoachBubble>
              {status
                ? <p className="font-extrabold text-[17px] rounded-[8px] px-4 py-3 fade-up" style={{ background: run.status === 'wrong' ? 'var(--bad-tint)' : 'var(--good-tint)' }} aria-live="polite">{status}</p>
                : hasTask && <p className="text-[15px] text-muted">{t.learn.yourTurn}</p>}
              <PrimaryButton color="cobalt" onClick={next} disabled={!canNext}>{page + 1 < course.pages.length ? t.common.next : t.learn.courseDone.replace('!', '')}</PrimaryButton>
            </>
          )}
        </div>
      } />
    </div>
  );
}
