import { useEffect, useMemo, useRef, useState } from 'react';
import { Card } from './ui';
import { t } from '../content/strings';
import { locale } from '../lib/i18n';
import { dayKey } from '../lib/streak';
import { useStore } from '../lib/store';

interface DayCell {
  key: string;
  date: Date;
  count: number;
  level: 0 | 1 | 2 | 3 | 4;
}

type Period = 'last' | number;

const ROLLING_WEEKS = 53;

function levelOf(count: number): 0 | 1 | 2 | 3 | 4 {
  if (count <= 0) return 0;
  if (count <= 2) return 1;
  if (count <= 5) return 2;
  if (count <= 11) return 3;
  return 4;
}

function shortLabel(raw: string): string {
  const clean = raw.replace(/\.$/, '').trim();
  return clean ? clean[0].toUpperCase() + clean.slice(1) : clean;
}

const monthFmt = new Intl.DateTimeFormat(locale, { month: 'short' });
const weekdayFmt = new Intl.DateTimeFormat(locale, { weekday: 'short' });
const fullDateFmt = new Intl.DateTimeFormat(locale, { month: 'short', day: 'numeric', year: 'numeric' });

// Fixed reference dates: 2024-01-01 was a Monday.
const WEEKDAY_LABELS: { row: number; label: string }[] = [
  { row: 1, label: shortLabel(weekdayFmt.format(new Date(2024, 0, 1))) },
  { row: 3, label: shortLabel(weekdayFmt.format(new Date(2024, 0, 3))) },
  { row: 5, label: shortLabel(weekdayFmt.format(new Date(2024, 0, 5))) },
];

export default function PuzzleActivityHeatmap({
  counts,
  since,
}: {
  counts?: Record<string, number>;
  since?: string;
}) {
  const activity = useStore((s) => s.activity);
  const createdAt = useStore((s) => s.player.createdAt);
  const scrollRef = useRef<HTMLDivElement | null>(null);
  const [period, setPeriod] = useState<Period>('last');
  const [hovered, setHovered] = useState<DayCell | null>(null);
  const [pinned, setPinned] = useState<DayCell | null>(null);

  const dailyCounts = useMemo(() => {
    if (counts) return counts;
    const map: Record<string, number> = {};
    for (const [k, v] of Object.entries(activity)) {
      if (v.puzzles > 0) map[k] = v.puzzles;
    }
    return map;
  }, [counts, activity]);

  const years = useMemo(() => {
    const currentYear = new Date().getFullYear();
    let minYear = currentYear;
    const sinceIso = since ?? (counts ? undefined : createdAt);
    if (sinceIso) {
      const y = new Date(sinceIso).getFullYear();
      if (Number.isFinite(y) && y >= 2000 && y < minYear) minYear = y;
    }
    for (const [k, n] of Object.entries(dailyCounts)) {
      if (n <= 0) continue;
      const y = Number(k.slice(0, 4));
      if (Number.isFinite(y) && y >= 2000 && y < minYear) minYear = y;
    }
    const list: number[] = [];
    for (let y = currentYear; y >= minYear; y--) list.push(y);
    return list;
  }, [dailyCounts, since, counts, createdAt]);

  const { columns, weeks, months, total, activeDays, bestDay } = useMemo(() => {
    const now = new Date();
    const today = new Date(now.getFullYear(), now.getMonth(), now.getDate());

    let rangeStart: Date;
    let rangeEnd: Date;
    let gridStart: Date;
    let weekCount: number;

    if (period === 'last') {
      rangeEnd = today;
      gridStart = new Date(
        today.getFullYear(),
        today.getMonth(),
        today.getDate() - today.getDay() - (ROLLING_WEEKS - 1) * 7,
      );
      rangeStart = gridStart;
      weekCount = ROLLING_WEEKS;
    } else {
      rangeStart = new Date(period, 0, 1);
      rangeEnd = new Date(period, 11, 31);
      gridStart = new Date(period, 0, 1 - rangeStart.getDay());
      const spanDays = Math.round((rangeEnd.getTime() - gridStart.getTime()) / 86400000) + 1;
      weekCount = Math.ceil(spanDays / 7);
    }

    const cols: (DayCell | null)[][] = [];
    const monthMarks: { col: number; label: string }[] = [];
    let sum = 0;
    let days = 0;
    let best = 0;

    for (let w = 0; w < weekCount; w++) {
      const col: (DayCell | null)[] = [];
      let firstOfMonth: Date | null = null;
      for (let d = 0; d < 7; d++) {
        const dt = new Date(gridStart.getFullYear(), gridStart.getMonth(), gridStart.getDate() + w * 7 + d);
        if (dt < rangeStart || dt > rangeEnd) {
          col.push(null);
          continue;
        }
        if (dt.getDate() === 1) firstOfMonth = dt;
        const key = dayKey(dt);
        const count = dailyCounts[key] ?? 0;
        sum += count;
        if (count > 0) {
          days += 1;
          if (count > best) best = count;
        }
        col.push({ key, date: dt, count, level: levelOf(count) });
      }
      cols.push(col);

      if (w === 0) {
        const firstReal = col.find((c) => c !== null);
        if (firstReal) {
          monthMarks.push({ col: 0, label: shortLabel(monthFmt.format(firstReal.date)) });
        }
      } else if (firstOfMonth) {
        const prev = monthMarks[monthMarks.length - 1];
        if (prev && w - prev.col < 2 && prev.col === 0) {
          monthMarks.pop();
        }
        monthMarks.push({ col: w, label: shortLabel(monthFmt.format(firstOfMonth)) });
      }
    }

    return { columns: cols, weeks: weekCount, months: monthMarks, total: sum, activeDays: days, bestDay: best };
  }, [dailyCounts, period]);

  // On narrow screens, scroll to the latest weeks for "last year", or start from Jan for a chosen year.
  useEffect(() => {
    const el = scrollRef.current;
    if (!el || el.scrollWidth <= el.clientWidth) return;
    el.scrollLeft = period === 'last' ? el.scrollWidth : 0;
  }, [period]);

  const selectPeriod = (next: Period) => {
    setPeriod(next);
    setHovered(null);
    setPinned(null);
  };

  const shown = hovered ?? pinned;
  const copy = t.puzzles;

  return (
    <Card className="flex flex-col gap-4" data-puzzle-heatmap>
      <div className="flex items-start justify-between gap-3 flex-wrap">
        <div className="min-w-0">
          <h2 className="h2">
            {period === 'last' ? copy.activityTitle(total) : copy.activityTitleYear(total, period)}
          </h2>
          {total > 0 && (
            <p className="text-[14px] font-bold text-muted mt-1">
              {copy.activityStats(activeDays, bestDay)}
            </p>
          )}
        </div>

        <div className="flex items-center gap-1.5 flex-wrap" role="group" aria-label={copy.activityPeriod}>
          <button
            type="button"
            aria-pressed={period === 'last'}
            className="pill !min-h-[34px] !px-3 !text-[13px]"
            onClick={() => selectPeriod('last')}
          >
            {copy.activityLastYear}
          </button>
          {years.map((y) => (
            <button
              key={y}
              type="button"
              aria-pressed={period === y}
              className="pill !min-h-[34px] !px-3 !text-[13px] num"
              onClick={() => selectPeriod(y)}
            >
              {y}
            </button>
          ))}
        </div>
      </div>

      <div
        ref={scrollRef}
        className="overflow-x-auto pb-1 -mx-1 px-1"
        onMouseLeave={() => setHovered(null)}
      >
        <div className="min-w-[740px] flex flex-col gap-1.5" role="region" aria-label={copy.activityAria}>
          {/* Month labels row */}
          <div className="grid grid-cols-[34px_1fr] items-end gap-2">
            <span aria-hidden />
            <div
              className="grid gap-[3px] relative h-4 text-[12px] font-bold text-muted select-none"
              style={{ gridTemplateColumns: `repeat(${weeks}, minmax(0, 1fr))` }}
            >
              {months.map((m) => (
                <span
                  key={`${m.col}-${m.label}`}
                  className="leading-none whitespace-nowrap"
                  style={{ gridColumnStart: m.col + 1, gridRow: 1 }}
                >
                  {m.label}
                </span>
              ))}
            </div>
          </div>

          {/* Weekday labels + week×7 cell matrix */}
          <div className="grid grid-cols-[34px_1fr] gap-2 items-stretch">
            <div className="grid grid-rows-7 gap-[3px] text-[12px] font-bold text-muted select-none">
              {Array.from({ length: 7 }, (_, row) => {
                const match = WEEKDAY_LABELS.find((w) => w.row === row);
                return (
                  <span key={row} className="flex items-center leading-none">
                    {match?.label ?? ''}
                  </span>
                );
              })}
            </div>

            <div
              className="grid gap-[3px]"
              style={{ gridTemplateColumns: `repeat(${weeks}, minmax(0, 1fr))` }}
            >
              {columns.map((col, wi) => (
                <div key={wi} className="grid grid-rows-7 gap-[3px]">
                  {col.map((cell, di) => {
                    if (!cell) return <span key={di} className="aspect-square" aria-hidden />;
                    const isSelected = shown?.key === cell.key;
                    const label = copy.activityDay(cell.count, fullDateFmt.format(cell.date));
                    return (
                      <button
                        key={cell.key}
                        type="button"
                        aria-label={label}
                        title={label}
                        onMouseEnter={() => setHovered(cell)}
                        onFocus={() => setHovered(cell)}
                        onBlur={() => setHovered(null)}
                        onClick={() => setPinned((p) => (p?.key === cell.key ? null : cell))}
                        className="aspect-square w-full rounded-[3px] border-0 p-0 cursor-pointer transition-transform hover:scale-115 focus-visible:scale-115"
                        style={{
                          background: `var(--heat-${cell.level})`,
                          boxShadow: isSelected ? '0 0 0 2px var(--ink)' : undefined,
                        }}
                      />
                    );
                  })}
                </div>
              ))}
            </div>
          </div>
        </div>
      </div>

      {/* Footer: live day readout + Less/More legend */}
      <div className="flex items-center justify-between gap-3 flex-wrap text-[13px] font-bold text-muted pt-0.5">
        <span className="min-h-[20px] text-ink-2" aria-live="polite">
          {shown
            ? copy.activityDay(shown.count, fullDateFmt.format(shown.date))
            : total === 0
              ? copy.activityEmpty
              : '\u00A0'}
        </span>

        <div className="flex items-center gap-1.5 ml-auto select-none">
          <span>{copy.activityLess}</span>
          {([0, 1, 2, 3, 4] as const).map((lvl) => (
            <span
              key={lvl}
              className="w-3 h-3 rounded-[3px] inline-block"
              style={{ background: `var(--heat-${lvl})` }}
              aria-hidden
            />
          ))}
          <span>{copy.activityMore}</span>
        </div>
      </div>
    </Card>
  );
}
