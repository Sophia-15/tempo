// Puzzle reactions, ported from the user's Tempo-Reactions kit (Tempo-Reactions/Tempo-Reactions.js):
// a ring with sparks and a badge on the square a move lands on (green check or red cross),
// Otto reacting in his portrait, and the kit's landing sound (see `reactionCue`).
//
// Same drawing and timing as the kit, but not redrawn as a whole each frame: the kit rebuilt the
// full SVG markup 60 times a second (a parse and a new element tree per frame). Here each drawing
// is built once and a frame only moves its parts: a few dozen attribute writes.

const ink = '#221C18', red = '#E5553B', gold = '#F6B93B', blue = '#3559D6', white = '#fff', green = '#10865A', lime = '#25B979', wrong = '#EB483F';
const { sin, cos, PI, abs, max, min, exp } = Math;
const clamp = (t: number) => max(0, min(1, t));
const ease = (t: number) => 1 - (1 - clamp(t)) ** 3;
const smooth = (t: number) => clamp(t) ** 2 * (3 - 2 * clamp(t));
const pop = (t: number) => 1 + 2.35 * (clamp(t) - 1) ** 3 + 1.35 * (clamp(t) - 1) ** 2;
const r2 = (n: number) => Math.round(n * 100) / 100;

const p = (d: string, f = 'none', s = 'none', w = 0) =>
  `<path d="${d}" fill="${f}" stroke="${s}" stroke-width="${w}" stroke-linejoin="round" stroke-linecap="round"/>`;
const l = (d: string, w = 3, s = ink) => p(d, 'none', s, w);
const el = (x: number, y: number, r: number, h: number, f: string, s = 'none', a = 0) =>
  `<ellipse cx="${x}" cy="${y}" rx="${r}" ry="${h}" fill="${f}" stroke="${s}" stroke-width="${a}"/>`;
const c = (x: number, y: number, r: number, f: string, s?: string, a?: number) => el(x, y, r, r, f, s, a);
/** A group the frame updates, found again by its `data-k`. */
const k = (key: string, content: string, attrs = '') => `<g data-k="${key}"${attrs}>${content}</g>`;
const tr = (x: number, y: number, a = 0, s = 1) => `translate(${r2(x)} ${r2(y)}) rotate(${r2(a)}) scale(${r2(s)})`;
const SPARK = 'M0 -12Q2 -2 10 0Q2 2 0 12Q-2 2 -10 0Q-2 -2 0 -12';
const spark = (fill: string) => p(SPARK, fill, fill, 1.5);

export const reducedMotion = () => typeof matchMedia !== 'undefined' && matchMedia('(prefers-reduced-motion: reduce)').matches;

/** Finds the drawing's moving parts and returns a setter that skips values that did not change. */
function bind(svg: SVGSVGElement) {
  const m = new Map<string, Element>();
  svg.querySelectorAll('[data-k]').forEach((e) => m.set(e.getAttribute('data-k')!, e));
  const last = new Map<string, string>();
  return (key: string, name: string, v: string | number) => {
    const id = key + '|' + name, val = String(v);
    if (last.get(id) === val) return;
    last.set(id, val);
    m.get(key)!.setAttribute(name, val);
  };
}

// ---------- Otto ----------

const WING = p('M-19 12 Q-36 -27 1 -29 C51 -29 69 96 43 94 Q32 95 23 74 Q13 100 -3 60 Q-24 72 -19 12Z', '#905435', ink, 10) + l('M1 10Q11 21 10 36', 7, '#BD7952');
const EYES = [{ side: -1, x: 161, y: 198 }, { side: 1, x: 260, y: 183 }];

function ottoMarkup(mask: string, bust: boolean) {
  let head = p('M122 120 Q160 88 211 87 Q239 86 267 96 Q283 65 294 52 Q308 77 323 120 L302 121 C387 211 310 333 210 333 C105 333 38 237 97 150 L70 156 Q74 120 86 85Z', '#905435', ink, 11);
  head += p('M209 159 C177 109 112 132 101 182 C88 237 149 287 206 239 L234 238 C276 267 336 215 307 157 C285 110 231 114 209 159Z', '#FFE4BF');
  for (const { side, x, y } of EYES) {
    head += `<g transform="translate(${x} ${y})">${el(0, 0, 37, 37, white, ink, 9)}` +
      k(`pupil${side}`, c(0, 0, 19, ink) + c(5, -7, 6, white)) +
      k(`lid${side}`, `<path data-k="lidPath${side}" d="" fill="none" stroke="${ink}" stroke-width="10" stroke-linejoin="round" stroke-linecap="round"/>`) + '</g>';
    head += k(`brow${side}`, l('M-17 3 Q-3 -8 17 0', 9));
  }
  head += `<ellipse data-k="cheek0" cx="136" cy="246" rx="16" ry="11" fill="#FF946F"/><ellipse data-k="cheek1" cx="288" cy="229" rx="16" ry="11" fill="#FF946F"/>`;
  head += `<g transform="translate(220 217)">` + k('beak', p('M-27 5 C-22 -2 22 -10 26 -1 Q20 32 7 50 Q-1 59 -27 5Z', '#FFC037', ink, 6) +
    k('mouth', p('M-17 13 Q2 27 24 1 Q19 30 8 43 Q-1 43 -17 13Z', ink) + p('M-8 30 Q3 19 16 27 Q14 35 8 43 Q1 44 -8 30Z', '#FF8287'))) + '</g>';
  head += l('M143 284 Q157 299 173 285 M184 296 Q197 309 210 296 M224 296 Q236 309 249 295 M257 282 Q274 297 286 278', 8);

  const tie = p('M-41 2L-8 50H8L41 2H26L0 38L-25 2Z', blue, ink, 5) + p('M-11 59C-24 49 -19 34 0 34C19 34 24 49 11 59L9 77H-9Z', blue, ink, 5) + '<rect x="-6" y="52" width="12" height="7" rx="1" fill="' + ink + '"/>';
  const body = p('M25 440 C35 344 105 298 177 297 H243 C315 298 385 344 395 440Z', red, ink, 11) + p('M147 312 L210 435 L273 312 Z', white, ink, 8) +
    k('tie', tie) + k('head', `<g transform="translate(-210 -210)">${head}</g>`);
  const wings = (set: string) => k(`wing${set}-1`, WING) + k(`wing${set}1`, WING);

  const extras = k('spark0', spark(gold)) + k('spark1', spark(blue)) + k('spark2', spark(red)) + k('tear', p('M0 -24Q-33 10 0 17Q33 10 0 -24Z', '#7CD4FF', ink, 6));
  if (bust) return k('wingsIn', wings('In')) + body + k('wingsOut', wings('Out')) + extras;

  return `<defs><clipPath id="${mask}"><circle cx="210" cy="210" r="204"/></clipPath></defs>` +
    c(210, 216, 209, '#DFCEB9') + c(210, 210, 209, white) +
    `<g clip-path="url(#${mask})">${c(210, 210, 204, '#FFDCC2')}${body}${k('wingsIn', wings('In'))}</g>` +
    c(210, 210, 204, 'none', white, 9) + k('wingsOut', wings('Out')) + extras;
}

export type OttoPose = (t: number, good: number, bad: number, finish: boolean, look: number, reduce: boolean) => void;

/**
 * Draws Otto into `svg` (viewBox -12 -12 444 444) once and returns a function that poses him.
 * `good` / `bad` are 0..1 strengths, `look` the ms since the move landed, `finish` the long cheer
 * of a solved puzzle. `mask` must be unique on the page (the portrait's clip circle). `bust` leaves out
 * the round frame, for Otto peeking over an edge.
 */
export function mountOtto(svg: SVGSVGElement, mask: string, bust = false): OttoPose {
  svg.innerHTML = ottoMarkup(mask, bust);
  const set = bind(svg);
  const show = (key: string, on: boolean) => set(key, 'display', on ? 'inline' : 'none');
  let lidBad: boolean | null = null;

  return (t, good, bad, finish, look, reduce) => {
    const focus = 0;
    const time = reduce ? 0 : t / 1000, beat = sin(time * 3.6), jump = reduce ? 0 : good * max(0, sin(PI * clamp(look / 485))), shake = reduce ? 0 : bad * sin(look * 0.042) * clamp(1 - look / 450);
    const nod = reduce ? 0 : good * sin(look * 0.019) * exp(-max(0, look) / 420);
    const blink = reduce ? 0 : max(0, 1 - abs(((t + 1200) % 3360) - 1670) / 90);
    const wince = bad * (reduce ? 0 : clamp((340 - look) / 150)), happy = good * (finish ? 0.72 + 0.28 * cos(time * 6) : 1);
    const shut = max(blink, wince, clamp((happy - 0.42) * 2.3)), dy = beat * 3 - 21 * jump + 9 * bad + 4 * focus;

    set('tie', 'transform', tr(210, 322, 15 * nod - 9 * shake));
    set('head', 'transform', tr(210 + shake * 16, 210 + dy, 2 * beat + focus * 9 - 13 * bad + shake * 10 - 11 * jump + nod * 9));
    for (const { side, x, y } of EYES) {
      const dx = (side < 0 ? 5 : -1) + focus * 7 - bad * 5, ey = 3 + focus * 9 + bad * 4;
      set(`pupil${side}`, 'transform', `scale(1 ${r2(1 - 0.96 * shut)}) translate(${r2(dx)} ${r2(ey)})`);
      set(`pupil${side}`, 'opacity', r2(clamp(1 - shut)));
      set(`lid${side}`, 'opacity', r2(clamp(shut)));
      set(`brow${side}`, 'transform', tr(x - 5, y - 54 - 7 * good + side * bad * 5, side * (17 + 24 * bad - 32 * focus) - 7));
    }
    if (lidBad !== bad > 0) {
      lidBad = bad > 0;
      for (const side of [-1, 1]) set(`lidPath${side}`, 'd', `M-20 6Q0 ${lidBad ? 18 : -20} 20 5`);
    }
    set('cheek0', 'rx', r2(16 + good * 4));
    set('cheek1', 'rx', r2(16 + good * 4));
    set('beak', 'transform', `scale(1 ${r2(1 + 0.23 * good - 0.46 * bad - 0.22 * focus)})`);
    set('mouth', 'opacity', r2(clamp(1 - bad)));

    // Raised wings go in front of the portrait's rim, resting ones behind it.
    const front = good > 0.32;
    show('wingsIn', !front);
    show('wingsOut', front);
    const set_ = front ? 'Out' : 'In';
    for (const s of [-1, 1]) {
      const wave = good * (s === 1 || finish ? 1 : 0.19), a = wave * (121 + sin(time * 17) * 12) + bad * (s === 1 ? 67 : 14) + focus * (s === 1 ? 36 : 0);
      set(`wing${set_}${s}`, 'transform', `translate(${210 + s * 125} 329) scale(${s} 1) rotate(${r2(-a)})`);
    }

    show('spark0', good > 0); show('spark1', good > 0); show('spark2', good > 0);
    if (good > 0) {
      set('spark0', 'transform', tr(32, 79 - jump * 17, 8, (36 * good) / 12));
      set('spark1', 'transform', tr(390, 83, 14, (23 * good) / 12));
      set('spark2', 'transform', tr(8, 161, 0, (18 * good) / 12));
    }
    show('tear', bad > 0);
    if (bad > 0) set('tear', 'transform', tr(365, 108 + bad * 30, 18, bad));
  };
}

/** How long Otto holds his reaction before settling, in ms (the kit's timings). */
export const holdMs = (correct: boolean, final: boolean) => (final ? 1650 : correct ? 475 : 780);

/** Otto's strength (0..1) `h` ms into a reaction. */
export function ottoLevel(h: number, hold: number, reduce: boolean): number {
  return reduce ? Number(h < hold + 250) : smooth(h / 120) * (1 - smooth((h - hold) / 420));
}

// ---------- Landing square ----------

/** How long the landing effect runs, in ms. */
export const LANDING_MS = 635;

/**
 * Draws the landing effect into `svg` (viewBox 0 0 56 56) once and returns a function that
 * shows it `h` ms after the move landed: a ring, sparks (or red dashes) and a check or cross badge.
 */
export function mountLanding(svg: SVGSVGElement, ok: boolean): (h: number, reduce: boolean) => void {
  const kc = ok ? lime : wrong, n = ok ? 8 : 5;
  let bits = '';
  for (let i = 0; i < n; i++) bits += k(`bit${i}`, ok ? (i % 2 ? spark(i === 1 ? white : gold) : c(0, 0, 3, green)) : l('M0 0H6', 3.5, kc));
  const badge = c(0, 0, 11, ok ? green : '#D63F2D', white, 2) + `<g transform="scale(0.94)">${ok ? l('M-6 0L-2 4 6 -5', 3, white) : l('M-4 -4L4 4M4 -4L-4 4', 3, white)}</g>`;
  svg.innerHTML = `<g transform="translate(28 28)">` +
    `<circle data-k="ring" cx="0" cy="0" r="18" fill="none" stroke="${kc}"/>` +
    `<circle data-k="ring2" cx="0" cy="0" r="19" fill="none" stroke="${kc}" stroke-width="3"/>` +
    bits + k('badge', badge) + '</g>';
  const set = bind(svg);

  return (h, reduce) => {
    const u = clamp(h / 540), r = ease(u);
    const gone = h < 0 || h > LANDING_MS;
    set('ring', 'opacity', gone || reduce ? 0 : r2(0.9 * (1 - u)));
    set('ring', 'r', r2(18 + 30 * r));
    set('ring', 'stroke-width', r2(8 - 6 * r));
    set('ring2', 'opacity', gone || reduce ? 0 : r2(0.46 * (1 - u)));
    set('ring2', 'r', r2(19 + 20 * smooth(u)));
    for (let i = 0; i < n; i++) {
      if (gone || reduce) { set(`bit${i}`, 'opacity', 0); continue; }
      const a = i * (ok ? PI / 4 : (PI * 2) / 5) + 0.2, rr = 21 + ease(h / 505) * (i % 2 ? 31 : 24), s = sin(PI * clamp(h / 510));
      set(`bit${i}`, 'opacity', 1);
      set(`bit${i}`, 'transform', tr(cos(a) * rr, sin(a) * rr, (a * 180) / PI, s));
    }
    set('badge', 'opacity', gone ? 0 : r2(clamp(1 - smooth((h - 515) / 120))));
    set('badge', 'transform', tr(17, -19, 0, reduce ? 1 : pop(h / 180)));
  };
}

// ---------- Sound ----------

export type CueKind = 'correct' | 'incorrect' | 'win';

/**
 * The kit's landing sound, sample by sample: a felted wood contact, plus a rising interval for a
 * right move, a falling one for a wrong move, and a four-note run for the solving move.
 */
export function reactionCue(kind: CueKind, rate = 44100): Float32Array {
  const notes = { correct: [523.25, 783.99], incorrect: [349.23, 293.66], win: [523.25, 659.25, 783.99, 1046.5] }[kind];
  const buf = new Float32Array(Math.ceil(rate * (notes.length * 0.093 + 0.4)));
  let seed = 973;
  for (let i = 0; i < buf.length; i++) {
    const t = i / rate, w = 2 * PI * t;
    seed = (seed * 16807) % 2147483647;
    let v = (0.16 * sin(w * 231) * exp(-67 * t) + 0.09 * sin(w * 497) * exp(-96 * t) + 0.07 * sin(w * 868) * exp(-142 * t) + 0.042 * (seed / 1073741824 - 1) * exp(-306 * t)) * min(t / 0.002, 1);
    for (let j = 0; j < notes.length; j++) {
      const u = t - 0.04 - j * 0.093, f = notes[j], ph = 2 * PI * f * u;
      if (u >= 0) v += 0.092 * (sin(ph) + 0.19 * sin(2.008 * ph) + 0.055 * sin(3 * ph)) * exp(-11 * u) * min(u / 0.009, 1);
    }
    buf[i] = v;
  }
  return buf;
}

/** A reaction to show on the square a move landed on. Bump `n` to replay. */
export interface LandingCue { square: string; correct: boolean; final: boolean; n: number }
