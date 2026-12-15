// Fixed pastel colours (character tints, rating bubbles) made theme-aware.
// In the light theme they come out exactly as written; in the dark themes the tint is mixed
// into the card colour and accent text is lifted towards white, so text stays readable.
// The strengths live in tokens.css (--tint-strength, --accent-lift).

/** A light background tint that darkens with the theme. */
export const soft = (color: string) => `color-mix(in srgb, ${color} var(--tint-strength), var(--card))`;

/** A deep accent used as text on a tint, lightened in dark themes. */
export const lift = (color: string) => `color-mix(in srgb, ${color}, #FFFFFF var(--accent-lift))`;
