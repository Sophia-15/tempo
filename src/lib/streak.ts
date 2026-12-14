// Daily streak: a day counts after one game, three puzzles or one lesson.
// One free "freeze" per ISO week covers a single missed day.

export type Activity = Record<string, { games: number; puzzles: number; lessons: number }>;

export function dayKey(d = new Date()): string {
  const y = d.getFullYear(), m = String(d.getMonth() + 1).padStart(2, '0'), day = String(d.getDate()).padStart(2, '0');
  return `${y}-${m}-${day}`;
}
function parseDay(k: string): Date {
  const [y, m, d] = k.split('-').map(Number);
  return new Date(y, m - 1, d);
}
export function daysBetween(a: string, b: string): number {
  return Math.round((parseDay(b).getTime() - parseDay(a).getTime()) / 86400000);
}
export function weekKey(d = new Date()): string {
  const t = new Date(d.getFullYear(), d.getMonth(), d.getDate());
  const day = (t.getDay() + 6) % 7; // Monday = 0
  t.setDate(t.getDate() - day);
  return dayKey(t);
}

export function dayCounts(a?: { games: number; puzzles: number; lessons: number }): boolean {
  return !!a && (a.games >= 1 || a.puzzles >= 3 || a.lessons >= 1);
}

type Streak = { current: number; best: number; lastDay: string; freezeWeek?: string; days?: string[] };

/** Apply "today counts" to the streak. Returns the same object when nothing changes. */
export function extendStreak(s: Streak, today = dayKey()): Streak {
  if (s.lastDay === today) return s;
  const gap = s.lastDay ? daysBetween(s.lastDay, today) : Infinity;
  let current = 1;
  let freezeWeek = s.freezeWeek;
  if (gap === 1) current = s.current + 1;
  else if (gap === 2 && s.freezeWeek !== weekKey()) {
    current = s.current + 1;
    freezeWeek = weekKey();
  }
  const days = [...(s.days ?? []), today].slice(-400);
  return { current, best: Math.max(s.best, current), lastDay: today, freezeWeek, days };
}

/** The streak as it stands today (0 if it has already lapsed). */
export function liveStreak(s: Streak, today = dayKey()): number {
  if (!s.lastDay) return 0;
  const gap = daysBetween(s.lastDay, today);
  if (gap <= 1) return s.current;
  if (gap === 2 && s.freezeWeek !== weekKey()) return s.current;
  return 0;
}
