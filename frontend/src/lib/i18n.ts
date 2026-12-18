// Interface language. Read once at startup: every module (copy, characters, lessons)
// picks its text when it loads, so switching language reloads the page.
export type Lang = 'en' | 'pt';

const KEY = 'tempo.lang';

function detect(): Lang {
  try {
    const saved = localStorage.getItem(KEY);
    if (saved === 'en' || saved === 'pt') return saved;
  } catch { /* storage blocked */ }
  return typeof navigator !== 'undefined' && navigator.language?.toLowerCase().startsWith('pt') ? 'pt' : 'en';
}

export const lang: Lang = detect();

/** BCP 47 tag for dates and numbers. */
export const locale = lang === 'pt' ? 'pt-BR' : 'en';

if (typeof document !== 'undefined') document.documentElement.lang = locale;

export function setLang(l: Lang) {
  if (l === lang) return;
  try { localStorage.setItem(KEY, l); } catch { /* storage blocked */ }
  location.reload();
}

/** Pick the value for the current language. */
export const pick = <T,>(v: Record<Lang, T>): T => v[lang];
