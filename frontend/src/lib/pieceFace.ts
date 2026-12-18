// Faces and reactions for the HD "Pares" piece set (ported from Chess-HD/pecas.js).
// Each piece body is a static 512x512 SVG in public/pieces/hd (generated from that script);
// the face is SVG drawn on top, so it can blink and react.
// Both colours share one drawing: the colour only changes the palette.

export type PieceCode = `${'w' | 'b'}${'K' | 'Q' | 'R' | 'B' | 'N' | 'P'}`;

/** Reactions, in the order the face and pose tables use. */
export const REACTIONS = ['select', 'capture', 'fright', 'check', 'win', 'lose'] as const;
export type Reaction = typeof REACTIONS[number];

/** Body art. The knight's classic version has its eye painted on; with faces the eye is animated instead. */
export const pieceSrc = (code: string, faces = true) => `/pieces/hd/${code}${!faces && code[1] === 'N' ? '-classic' : ''}.svg`;

type Kind = 'K' | 'Q' | 'R' | 'B' | 'N' | 'P';
// centre x, centre y, eye spacing, eye height, slant, mouth, speed, amplitude
const PROFILES: Record<Kind, [number, number, number, number, number, number, number, number]> = {
  K: [251, 166, 69, 20, 0, -1, 1.16, 0.65],
  Q: [251, 158, 64, 24, 0, 7, 0.96, 0.84],
  R: [255, 165, 86, 17, 5, 0, 1.1, 0.52],
  B: [251, 224, 65, 14, -2, 4, 1.19, 0.63],
  N: [228, 176, 0, 36, 0, 8, 0.91, 1],
  P: [252, 210, 56, 29, 0, 5, 0.8, 1.14],
};

/** Reaction lengths in ms, before the per-piece speed factor. */
const DURATIONS = [680, 820, 830, 1080, 1290, 1190];

/** SVG markup of the face. `reaction` is an index into REACTIONS (-1 = resting), `q` its strength 0..1. */
export function face(code: string, reaction = -1, q = 0, blink = 0): string {
  const c = code[0], t = code[1] as Kind;
  const horse = t === 'N', ink = c === 'b' ? '#13131e' : '#48302b';
  const [x, y, w, h, r, m] = PROFILES[t];
  let d = '';
  const v = (a: number) => (reaction === a ? q : 0);
  const joy = v(4), sad = v(5), alert = v(2) + v(3), focus = v(1), sel = v(0);
  const smooth = (u: number) => (1 - Math.cos(Math.PI * Math.max(0, Math.min(1, u)))) / 2;
  const path = (a: string, s = 6, op = 1) => {
    if (op > 0) d += `<path d="${a}" fill="none" stroke="${ink}" stroke-width="${s}" opacity="${op}" stroke-linecap="round"/>`;
  };
  for (const side of horse ? [-1] : [-1, 1]) {
    const X = x + side * w / 2 + (horse ? 0 : focus * 3 - sel * 4), Y = y + (t === 'Q' ? side * 2 : 0);
    const happy = joy * ({ K: 0.34, Q: side === 1 ? 1 : 0.2, R: 0.25, B: 1, P: 1, N: 1 }[t]);
    const close = Math.max(blink, smooth((happy - 0.3) / 0.68));
    const slant = r + 6 * focus - 7 * sad - 4 * v(3), lift = sel * 5 + alert * 7 + joy * 3;
    const H = h * (1 + 0.28 * alert - 0.27 * focus - 0.44 * sad - 0.65 * happy);
    const W = horse ? 10.5 : t === 'P' ? 7 : 8;
    if (t === 'B') {
      const openness = smooth((alert - 0.06) / 0.94);
      path(`M${X - 10} ${Y}q10 ${8 - 18 * joy - 19 * alert} 20 0`, 7, 1 - openness);
      if (openness > 0) d += `<ellipse cx="${X}" cy="${Y}" rx="6.5" ry="${3 + 6 * openness}" fill="${ink}" opacity="${openness}"/>`;
    } else {
      const height = H + (5.5 - H) * close, tilt = horse ? 0 : -side * slant * 0.45 * (1 - close);
      const bend = (horse ? -5 : -10) * happy * close;
      const radius = Math.min(W - 0.05, (height - Math.abs(tilt)) * 0.46);
      const R = Math.min(radius, horse ? 10 : 4.5), L = X - W, F = X + W, T = Y - height / 2, B = Y + height / 2;
      d += `<path fill="${ink}" d="M${L} ${T - tilt + R}Q${L} ${T - tilt} ${L + R} ${T - tilt}Q${X} ${T + bend} ${F - R} ${T + tilt}`
        + `Q${F} ${T + tilt} ${F} ${T + tilt + R}V${B - radius}Q${F} ${B} ${F - radius} ${B}`
        + `Q${X} ${B + bend} ${L + radius} ${B}Q${L} ${B} ${L} ${B - radius}Z"/>`;
    }
    const L = Y - h / 2 - 11 - lift - (t === 'Q' && side === 1 ? 7 : 0) - (horse ? 7 : 0);
    const bend = t === 'K' ? 7 : horse ? 12 : t === 'R' ? 1 : t === 'Q' ? 8 : 5;
    path(`M${X - side * 12} ${L + slant}q${side * 11} ${-bend - slant} ${side * 25} ${-2 * slant}`, t === 'R' ? 7 : 5,
      t === 'P' || t === 'B' ? smooth(alert + sad + focus) : 1);
  }
  if (horse) {
    path(`M194 206q2 ${13 + joy * 5 - sad * 9} -14 ${14 - alert * 8 - sad * 8}`, 5.5);
  } else {
    const A = x + (t === 'Q' ? 4 : 0), G = y + (t === 'B' ? 17 : 22), len = (t === 'P' ? 7 : 10) + joy * 4;
    const O = smooth((alert - 0.12) / 0.76);
    const k = len * (1 - 0.67 * O);
    const curve = m + joy * (t === 'R' ? 4 : t === 'K' ? 6 : 9) + sel * 3 + focus * 3 - sad * (m + 7);
    path(`M${A - k} ${G}q${k} ${curve} ${2 * k} ${t === 'Q' ? -4 : 0}`, 5, (1 - O) * (t === 'R' ? smooth(q * 2) : 1));
    if (O > 0) d += `<ellipse cx="${A}" cy="${G}" rx="5" ry="${2 + O * 4}" opacity="${O}" fill="${ink}"/>`;
  }
  return d;
}

/** Body motion for reaction `i` at progress u (0..1): tilt in degrees, lift in viewBox units. */
export function pose(code: string, i: number, u: number) {
  const power = PROFILES[code[1] as Kind][7], dir = -1;
  const smooth = (x: number) => (1 - Math.cos(Math.PI * Math.min(1, Math.max(0, x)))) / 2;
  const q = smooth(u / 0.23) * smooth((1 - u) / 0.34), wave = Math.sin(2 * Math.PI * u);
  const a = [2, 4, -4, 3 * wave, 3 * wave, -5][i] * power * dir * q;
  const lift = [8, 9, 14, 2, 13 + 5 * Math.cos(4 * Math.PI * u), 0][i] * power * q;
  return { q, a, lift };
}

export const reactionMs = (code: string, i: number) => DURATIONS[i] * PROFILES[code[1] as Kind][6];

/** Blink timing: each kind (and column) has its own rhythm, the same for both colours. */
export function blinkSchedule(code: string, column: number) {
  const step = 'KQRBNP'.indexOf(code[1]);
  const period = 4900 + step * 339 + column * 87;
  const offset = (2400 + step * 730 + column * 993) % period;
  return { period, offset };
}
