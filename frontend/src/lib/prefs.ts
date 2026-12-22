// Look-and-feel preferences: app theme, board theme and how the pieces behave.
// Kept in localStorage (not the player record) so they apply before the first paint;
// index.html reads the same key to set data-theme early and avoid a flash.
import { create } from 'zustand';

export const APP_THEMES = ['system', 'light', 'dark', 'midnight', 'comic'] as const;
export type AppTheme = typeof APP_THEMES[number];
/** Puzzle reactions (ring on the square, sound, Otto): after every move, only the last one (solved or wrong), or never. */
export type PuzzleFx = 'every' | 'last' | 'off';
export const PUZZLE_FX: PuzzleFx[] = ['every', 'last', 'off'];
export type BoardThemeId = 'wood' | 'green' | 'ocean' | 'slate' | 'lilac' | 'coral' | 'comic';

export interface BoardTheme {
  id: BoardThemeId;
  light: string; dark: string;
  /** Last-move tint, light and dark squares. */
  lastLight: string; lastDark: string;
  /** Selected-square tint. */
  selLight: string; selDark: string;
}

export const BOARD_THEMES: BoardTheme[] = [
  { id: 'wood', light: '#F1DFC0', dark: '#B98A5E', lastLight: '#F7E27A', lastDark: '#DDB948', selLight: '#F5D65A', selDark: '#D8AC2E' },
  { id: 'green', light: '#EDEED1', dark: '#779952', lastLight: '#F5F682', lastDark: '#B9CA43', selLight: '#F2F36B', selDark: '#AFC23A' },
  { id: 'ocean', light: '#DEE6EA', dark: '#7B9BB0', lastLight: '#CFE6A4', lastDark: '#9CBF74', selLight: '#BFE08A', selDark: '#8BB45E' },
  { id: 'slate', light: '#DCDDE0', dark: '#858C99', lastLight: '#EDE393', lastDark: '#C1B55C', selLight: '#EBDD72', selDark: '#B7A945' },
  { id: 'lilac', light: '#EEE6F6', dark: '#9A82BE', lastLight: '#F3DE8C', lastDark: '#C9A95C', selLight: '#F1D670', selDark: '#C19D45' },
  { id: 'coral', light: '#F8E6D8', dark: '#D58A6E', lastLight: '#F7E07E', lastDark: '#E0B451', selLight: '#F5D65A', selDark: '#D8AC2E' },
  { id: 'comic', light: '#C9B9FF', dark: '#695298', lastLight: '#FFDB48', lastDark: '#EF994D', selLight: '#99F4D4', selDark: '#4ED5B1' },
];

export interface Prefs {
  theme: AppTheme;
  board: BoardThemeId;
  /** Draw faces on the pieces. */
  faces: boolean;
  /** Blinks and reactions (select, capture, check, win...). */
  animate: boolean;
  puzzleFx: PuzzleFx;
  ratedPuzzles: boolean;
  /** Real-time review during character games. */
  liveReview: boolean;
  /** Rating badges (!!, ★, ?!, ?, ??) on the board and move list during play. */
  liveBadges: boolean;
  /** Characters explain weak moves in chat and let you tap moves to ask why. */
  liveTips: boolean;
  /** Live evaluation bar beside the board during play. */
  liveEvalBar: boolean;
}

const KEY = 'tempo.prefs';
const DEFAULTS: Prefs = {
  theme: 'light', board: 'wood', faces: true, animate: true, puzzleFx: 'every', ratedPuzzles: true,
  liveReview: true, liveBadges: true, liveTips: true, liveEvalBar: true,
};

function load(): Prefs {
  try {
    const raw = JSON.parse(localStorage.getItem(KEY) ?? '{}') as Partial<Prefs>;
    const p = { ...DEFAULTS, ...raw };
    if (!APP_THEMES.includes(p.theme)) p.theme = DEFAULTS.theme;
    if (!BOARD_THEMES.some((b) => b.id === p.board)) p.board = DEFAULTS.board;
    if (!PUZZLE_FX.includes(p.puzzleFx)) p.puzzleFx = DEFAULTS.puzzleFx;
    return p;
  } catch { return DEFAULTS; }
}

const darkQuery = typeof matchMedia !== 'undefined' ? matchMedia('(prefers-color-scheme: dark)') : null;

/** The theme actually shown: "system" resolves to light or dark. */
export function resolvedTheme(t: AppTheme): Exclude<AppTheme, 'system'> {
  return t === 'system' ? (darkQuery?.matches ? 'dark' : 'light') : t;
}

function apply(p: Prefs) {
  if (typeof document === 'undefined') return;
  const root = document.documentElement;
  const theme = resolvedTheme(p.theme);
  root.dataset.theme = theme;
  const b = BOARD_THEMES.find((x) => x.id === p.board) ?? BOARD_THEMES[0];
  const vars: Record<string, string> = {
    '--sq-light': b.light, '--sq-dark': b.dark,
    '--sq-last-light': b.lastLight, '--sq-last-dark': b.lastDark,
    '--sq-sel-light': b.selLight, '--sq-sel-dark': b.selDark,
  };
  for (const [k, v] of Object.entries(vars)) root.style.setProperty(k, v);
  const paper = getComputedStyle(root).getPropertyValue('--paper').trim();
  document.querySelector('meta[name="theme-color"]')?.setAttribute('content', paper || '#F6F0E6');
}

interface PrefsState extends Prefs {
  set: (patch: Partial<Prefs>) => void;
}

export const usePrefs = create<PrefsState>((set, get) => ({
  ...load(),
  set: (patch) => {
    set(patch);
    const { theme, board, faces, animate, puzzleFx, ratedPuzzles, liveReview, liveBadges, liveTips, liveEvalBar } = get();
    const p: Prefs = { theme, board, faces, animate, puzzleFx, ratedPuzzles, liveReview, liveBadges, liveTips, liveEvalBar };
    try { localStorage.setItem(KEY, JSON.stringify(p)); } catch { /* storage blocked */ }
    apply(p);
  },
}));

/** Apply the saved look once at startup and follow the OS when the theme is "system". */
export function initPrefs() {
  apply(usePrefs.getState());
  darkQuery?.addEventListener('change', () => {
    if (usePrefs.getState().theme === 'system') apply(usePrefs.getState());
  });
}
