import { useMemo, useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { ChevronRight } from 'lucide-react';
import { Card } from './ui';
import { t } from '../content/strings';
import { CUSTOM_THEMES, themeStats, THEME_LABELS } from '../lib/puzzles';
import { useStore } from '../lib/store';

interface Row {
  theme: string;
  pct: number;
  solved: number;
  n: number;
}

const MIN_RELIABLE = 4;

function tierOf(row: Row): { stroke: string; text: string; reliable: boolean } {
  if (row.n < MIN_RELIABLE) return { stroke: 'var(--muted)', text: 'var(--muted)', reliable: false };
  if (row.pct >= 75) return { stroke: 'var(--good)', text: 'var(--good-text)', reliable: true };
  if (row.pct >= 50) return { stroke: 'var(--sun)', text: 'var(--sun-text)', reliable: true };
  return { stroke: 'var(--coral)', text: 'var(--coral-text)', reliable: true };
}

/** Scale circular marker size gently with attempt count so volume is legible at a glance. */
function dotSize(n: number, maxN: number, lo: number, hi: number): number {
  if (maxN <= 1) return lo;
  const ratio = Math.log(n + 1) / Math.log(maxN + 1);
  return lo + ratio * (hi - lo);
}

/** Split long theme names onto at most two balanced lines for radar axis labels. */
function splitLabel(label: string): string[] {
  if (label.length <= 13 || !label.includes(' ')) return [label];
  const words = label.split(' ');
  let best = 1;
  let bestDiff = Infinity;
  for (let i = 1; i < words.length; i++) {
    const a = words.slice(0, i).join(' ').length;
    const b = words.slice(i).join(' ').length;
    if (Math.abs(a - b) < bestDiff) { bestDiff = Math.abs(a - b); best = i; }
  }
  return [words.slice(0, best).join(' '), words.slice(best).join(' ')];
}

function TacticalRadar({
  axes, avgPct, maxN, active, onActive, onPick,
}: {
  axes: Row[];
  avgPct: number;
  maxN: number;
  active: string | null;
  onActive: (theme: string | null) => void;
  onPick: (theme: string) => void;
}) {
  const W = 420, H = 330, CX = 210, CY = 165, R = 96;
  const count = axes.length;
  const angleOf = (i: number) => -Math.PI / 2 + (i * 2 * Math.PI) / count;
  const pt = (i: number, pct: number, extra = 0) => {
    const a = angleOf(i);
    const r = (pct / 100) * R + extra;
    return { x: CX + Math.cos(a) * r, y: CY + Math.sin(a) * r, a };
  };

  const polyPoints = axes.map((row, i) => {
    const { x, y } = pt(i, Math.max(row.pct, 4));
    return `${x.toFixed(1)},${y.toFixed(1)}`;
  }).join(' ');

  const hovered = axes.find((r) => r.theme === active) ?? null;

  return (
    <div className="flex flex-col items-center justify-between gap-2 rounded-[14px] bg-card-soft/70 border border-line p-3 sm:p-4">
      <svg
        viewBox={`0 0 ${W} ${H}`}
        className="w-full max-w-[420px] h-auto overflow-visible select-none"
        role="img"
        aria-label={t.puzzles.themeChart}
      >
        {/* Concentric percentage rings */}
        {[25, 50, 75, 100].map((ring) => (
          <circle
            key={ring}
            cx={CX}
            cy={CY}
            r={(ring / 100) * R}
            fill="none"
            stroke="var(--line-strong)"
            strokeWidth={ring === 100 ? 1.5 : 1}
            strokeDasharray={ring === 50 ? '3 3' : undefined}
            opacity={ring === 100 ? 0.9 : 0.65}
          />
        ))}

        {/* Overall average reference ring */}
        {avgPct > 0 && (
          <circle
            cx={CX}
            cy={CY}
            r={(avgPct / 100) * R}
            fill="none"
            stroke="var(--ink-2)"
            strokeWidth={1.25}
            strokeDasharray="4 4"
            opacity={0.45}
          />
        )}

        {/* Ring scale ticks */}
        {[50, 100].map((ring) => (
          <text
            key={ring}
            x={CX + 5}
            y={CY - (ring / 100) * R + 11}
            fontSize="10"
            fontWeight="700"
            fill="var(--muted)"
          >
            {ring}%
          </text>
        ))}

        {/* Spokes */}
        {axes.map((row, i) => {
          const end = pt(i, 100);
          const isHot = active === row.theme;
          return (
            <line
              key={row.theme}
              x1={CX}
              y1={CY}
              x2={end.x}
              y2={end.y}
              stroke={isHot ? 'var(--ink)' : 'var(--line-strong)'}
              strokeWidth={isHot ? 1.75 : 1}
              opacity={isHot ? 0.85 : 0.65}
            />
          );
        })}

        {/* Skill area polygon */}
        <polygon
          points={polyPoints}
          fill="var(--teal)"
          fillOpacity={0.18}
          stroke="var(--teal)"
          strokeWidth={2.5}
          strokeLinejoin="round"
        />

        {/* Interactive vertices & axis labels */}
        {axes.map((row, i) => {
          const p = pt(i, Math.max(row.pct, 4));
          const lbl = pt(i, 100, 18);
          const tier = tierOf(row);
          const isHot = active === row.theme;
          const r = dotSize(row.n, maxN, 4.5, 7.5) + (isHot ? 2 : 0);
          const cos = Math.cos(lbl.a);
          const sin = Math.sin(lbl.a);
          const anchor = Math.abs(cos) < 0.22 ? 'middle' : cos > 0 ? 'start' : 'end';
          const lines = splitLabel(THEME_LABELS[row.theme] ?? row.theme);
          const baseDy = sin < -0.6 ? -(lines.length - 1) * 12 : sin > 0.6 ? 10 : -(lines.length - 1) * 6 + 4;

          return (
            <g
              key={row.theme}
              className="cursor-pointer outline-none"
              role="button"
              tabIndex={0}
              aria-label={`${THEME_LABELS[row.theme]}: ${row.pct}% (${row.solved}/${row.n}). ${t.puzzles.practise(THEME_LABELS[row.theme])}`}
              onMouseEnter={() => onActive(row.theme)}
              onMouseLeave={() => onActive(null)}
              onFocus={() => onActive(row.theme)}
              onBlur={() => onActive(null)}
              onClick={() => onPick(row.theme)}
              onKeyDown={(e) => {
                if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); onPick(row.theme); }
              }}
            >
              {/* Generous hover/tap area */}
              <circle cx={p.x} cy={p.y} r={16} fill="transparent" />
              {isHot && (
                <circle
                  cx={p.x}
                  cy={p.y}
                  r={r + 4.5}
                  fill={tier.stroke}
                  fillOpacity={0.2}
                />
              )}
              <circle
                cx={p.x}
                cy={p.y}
                r={r}
                fill={tier.reliable ? tier.stroke : 'var(--card)'}
                stroke={tier.reliable ? 'var(--card)' : 'var(--muted)'}
                strokeWidth={2.2}
                strokeDasharray={tier.reliable ? undefined : '2.5 2'}
              />
              <text
                x={lbl.x}
                y={lbl.y + baseDy}
                textAnchor={anchor}
                fontSize={isHot ? '12' : '11.5'}
                fontWeight={isHot ? '800' : '700'}
                fill={isHot ? 'var(--ink)' : 'var(--ink-2)'}
              >
                {lines.map((line, li) => (
                  <tspan key={li} x={lbl.x} dy={li === 0 ? 0 : 13}>{line}</tspan>
                ))}
              </text>
            </g>
          );
        })}
      </svg>

      {/* Anchored readout bar so hovering never causes layout shift */}
      <div className="w-full min-h-[38px] rounded-[10px] bg-card border border-line px-3 py-1.5 flex items-center justify-between gap-2 text-[14px]">
        {hovered ? (
          <>
            <span className="flex items-center gap-2 min-w-0 font-extrabold truncate">
              <span
                className="w-2.5 h-2.5 rounded-full shrink-0"
                style={tierOf(hovered).reliable
                  ? { background: tierOf(hovered).stroke }
                  : { border: '2px solid var(--muted)' }}
              />
              <span className="truncate">{THEME_LABELS[hovered.theme]}</span>
            </span>
            <span className="flex items-center gap-2 shrink-0">
              <span className="num text-muted text-[13px]">{hovered.solved}/{hovered.n}</span>
              <span className="num font-extrabold" style={{ color: tierOf(hovered).text }}>{hovered.pct}%</span>
            </span>
          </>
        ) : (
          <span className="text-muted font-bold text-[13px] mx-auto text-center">
            {t.puzzles.themeAvg(avgPct)} · {t.puzzles.themeInspect}
          </span>
        )}
      </div>
    </div>
  );
}

const GENERIC_THEMES = new Set(['short', 'long', 'veryLong', 'oneMove', 'middlegame', 'opening', 'endgame', 'advantage', 'crushing', 'equality', 'master', 'masterVsMaster', 'superGM']);

export default function PuzzleThemeChart({ from }: { from: 'progress' | 'puzzles' }) {
  const navigate = useNavigate();
  const attempts = useStore((s) => s.attempts);
  const remoteStats = useStore((s) => s.remoteThemeStats);
  const stats = useMemo(() => {
    if (remoteStats) {
      return remoteStats
        .filter((r) => Object.hasOwn(THEME_LABELS, r.theme) && (!GENERIC_THEMES.has(r.theme) || CUSTOM_THEMES.includes(r.theme)))
        .sort((a, b) => a.pct - b.pct);
    }
    return themeStats(attempts, 1);
  }, [attempts, remoteStats]);
  const [expanded, setExpanded] = useState(false);
  const [active, setActive] = useState<string | null>(null);

  const eligible = stats.filter((row) => row.n >= MIN_RELIABLE);
  const low = eligible[0];
  const high = eligible.at(-1);
  const compare = Boolean(low && high && high.pct > low.pct);
  const copy = t.puzzles;

  const { avgPct, maxN, radarAxes } = useMemo(() => {
    const totals = stats.reduce((acc, r) => ({ s: acc.s + r.solved, n: acc.n + r.n }), { s: 0, n: 0 });
    const avg = totals.n ? Math.round((totals.s / totals.n) * 100) : 0;
    const max = stats.reduce((m, r) => Math.max(m, r.n), 1);
    // Pick up to 8 most-practised themes for the radar, prioritizing reliable (>=4) themes first.
    const ranked = [...stats].sort((a, b) => {
      const aRel = Number(a.n >= MIN_RELIABLE);
      const bRel = Number(b.n >= MIN_RELIABLE);
      if (aRel !== bRel) return bRel - aRel;
      return b.n - a.n || a.pct - b.pct;
    });
    return { avgPct: avg, maxN: max, radarAxes: ranked.slice(0, 8) };
  }, [stats]);

  // Keep both ends visible when the list is collapsed.
  const rows = expanded || stats.length <= 8 ? stats : [...stats.slice(0, 4), ...stats.slice(-4)];
  const showRadar = radarAxes.length >= 3;
  const openTheme = (theme: string) => navigate(`/puzzles/custom?theme=${theme}&from=${from}`);

  return (
    <Card className="flex flex-col gap-5" data-theme-chart>
      <div className="flex items-start justify-between gap-4 flex-wrap">
        <div>
          <h2 className="h2">{copy.themeChart}</h2>
          <p className="text-[15px] text-muted mt-1">{stats.length ? copy.themeHint : copy.themeEmpty}</p>
        </div>
        {stats.length > 0 && (
          <div className="flex items-center gap-3 flex-wrap text-[12px] font-bold text-muted pt-1">
            <span className="inline-flex items-center gap-1.5">
              <span className="w-2.5 h-2.5 rounded-full" style={{ background: 'var(--good)' }} />
              {copy.themeLegend.strong}
            </span>
            <span className="inline-flex items-center gap-1.5">
              <span className="w-2.5 h-2.5 rounded-full" style={{ background: 'var(--sun)' }} />
              {copy.themeLegend.steady}
            </span>
            <span className="inline-flex items-center gap-1.5">
              <span className="w-2.5 h-2.5 rounded-full" style={{ background: 'var(--coral)' }} />
              {copy.themeLegend.focus}
            </span>
            <span className="inline-flex items-center gap-1.5">
              <span className="w-2.5 h-2.5 rounded-full border-2 border-muted bg-card" />
              {copy.themeLegend.few}
            </span>
          </div>
        )}
      </div>

      {stats.length > 0 && (
        <div className={`grid gap-5 items-start ${showRadar ? 'min-[860px]:grid-cols-[minmax(300px,380px)_1fr]' : ''}`}>
          {showRadar && (
            <TacticalRadar
              axes={radarAxes}
              avgPct={avgPct}
              maxN={maxN}
              active={active}
              onActive={setActive}
              onPick={openTheme}
            />
          )}

          <div className="flex flex-col gap-3 min-w-0">
            {compare && low && high && (
              <div className="grid sm:grid-cols-2 gap-3">
                {([low, high] as const).map((row, i) => (
                  <Link
                    key={row.theme}
                    to={`/puzzles/custom?theme=${row.theme}&from=${from}`}
                    onMouseEnter={() => setActive(row.theme)}
                    onMouseLeave={() => setActive(null)}
                    className="rounded-[12px] px-4 py-3 no-underline text-ink transition-transform hover:-translate-y-0.5"
                    style={{ background: i ? 'var(--good-tint)' : 'var(--coral-tint)' }}
                  >
                    <div className="text-[12px] font-extrabold uppercase tracking-wide" style={{ color: i ? 'var(--good-text)' : 'var(--coral-text)' }}>
                      {i ? copy.strength : copy.focus}
                    </div>
                    <div className="flex justify-between items-baseline gap-2 font-extrabold text-[17px] mt-0.5">
                      <span className="truncate">{THEME_LABELS[row.theme]}</span>
                      <span className="num shrink-0">{row.pct}%</span>
                    </div>
                  </Link>
                ))}
              </div>
            )}

            {!showRadar && (
              <p className="text-[13px] font-bold text-muted bg-card-soft rounded-[10px] px-3.5 py-2">
                {copy.themeRadarNeed}
              </p>
            )}

            {/* Lollipop scale header */}
            <div className="hidden sm:grid grid-cols-[minmax(135px,1fr)_2fr_3.6rem_2.8rem_18px] gap-x-3 items-center px-2 pt-1 text-[11px] font-bold text-muted">
              <span />
              <div className="relative h-4 mx-2">
                <span className="absolute left-0 top-0">0%</span>
                {avgPct > 12 && avgPct < 88 && (
                  <span
                    className="absolute top-0 -translate-x-1/2 text-ink-2 whitespace-nowrap"
                    style={{ left: `${avgPct}%` }}
                  >
                    {copy.themeAvg(avgPct)}
                  </span>
                )}
                <span className="absolute right-0 top-0">100%</span>
              </div>
              <span />
              <span />
              <span />
            </div>

            {/* Synchronized lollipop plot */}
            <ul className="divide-y divide-line/70 list-none p-0 m-0">
              {rows.map((row) => {
                const tier = tierOf(row);
                const isHot = active === row.theme;
                const headPx = dotSize(row.n, maxN, 10, 15);
                return (
                  <li key={row.theme}>
                    <Link
                      to={`/puzzles/custom?theme=${row.theme}&from=${from}`}
                      onMouseEnter={() => setActive(row.theme)}
                      onMouseLeave={() => setActive(null)}
                      onFocus={() => setActive(row.theme)}
                      onBlur={() => setActive(null)}
                      className={`group grid grid-cols-[1fr_auto_auto] sm:grid-cols-[minmax(135px,1fr)_2fr_3.6rem_2.8rem_18px] gap-x-3 gap-y-2 items-center text-ink no-underline py-2.5 px-2 rounded-[10px] transition-colors ${isHot ? 'bg-card-soft' : 'hover:bg-card-soft/60'}`}
                      title={copy.practise(THEME_LABELS[row.theme])}
                    >
                      <span className="font-bold text-[15px] truncate group-hover:underline">
                        {THEME_LABELS[row.theme]}
                      </span>

                      {/* Lollipop track with personal average marker */}
                      <span className="relative h-5 mx-2 col-span-3 row-start-2 sm:col-span-1 sm:row-auto flex items-center" aria-hidden>
                        <span className="w-full h-[3px] rounded-full bg-line" />
                        {avgPct > 0 && (
                          <span
                            className="absolute top-0.5 bottom-0.5 border-l border-dashed"
                            style={{ left: `${avgPct}%`, borderColor: 'var(--muted)', opacity: 0.55 }}
                          />
                        )}
                        <span
                          className="absolute left-0 h-[4px] rounded-full transition-all"
                          style={{
                            width: `${row.pct}%`,
                            background: tier.reliable ? tier.stroke : 'var(--line-strong)',
                          }}
                        />
                        <span
                          className="absolute top-1/2 -translate-x-1/2 -translate-y-1/2 rounded-full transition-transform group-hover:scale-125"
                          style={{
                            left: `${row.pct}%`,
                            width: `${headPx}px`,
                            height: `${headPx}px`,
                            background: tier.reliable ? tier.stroke : 'var(--card)',
                            border: tier.reliable ? '2px solid var(--card)' : '2px solid var(--muted)',
                            boxShadow: isHot ? `0 0 0 3px color-mix(in srgb, ${tier.stroke} 28%, transparent)` : undefined,
                          }}
                        />
                      </span>

                      <span className="num text-[13px] text-right text-muted">{row.solved}/{row.n}</span>
                      <span className="num text-[14px] text-right" style={{ color: tier.text }}>{row.pct}%</span>
                      <ChevronRight size={16} aria-hidden className="hidden sm:block text-muted group-hover:text-ink transition-colors" />
                    </Link>
                  </li>
                );
              })}
            </ul>

            {stats.length > 8 && (
              <button
                type="button"
                className="btn2 !min-h-[44px] self-center mt-1"
                aria-expanded={expanded}
                onClick={() => setExpanded(!expanded)}
              >
                {expanded ? copy.lessThemes : copy.allThemes}
              </button>
            )}
          </div>
        </div>
      )}
    </Card>
  );
}
