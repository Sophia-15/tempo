// Builds the static piece bodies in public/pieces/hd from the HD set's pecas.js.
//   node scripts/build-pieces.mjs Chess-HD/pecas.js
// Each file is the piece without a face (the app draws faces on top so they can blink and
// react), plus "-classic" knights with their painted eye for when faces are off.
// The outline (white pieces) and the soft shadow are baked in as SVG filters: an SVG used as
// an image is rasterized once and cached, so they cost nothing while the board animates.
import fs from 'node:fs';
import vm from 'node:vm';

const src = process.argv[2] ?? 'Chess-HD/pecas.js';
const out = 'public/pieces/hd';
const ctx = { window: {} };
vm.createContext(ctx);
vm.runInContext(fs.readFileSync(src, 'utf8'), ctx);
const X = ctx.window.Xadrez;

const FILTER = {
  // Silhouette grown by 5 units, filled warm brown behind the piece, then a soft drop shadow.
  w: '<filter id="fx" x="-10%" y="-10%" width="120%" height="125%" color-interpolation-filters="sRGB">'
    + '<feMorphology in="SourceAlpha" operator="dilate" radius="5" result="grown"/>'
    + '<feFlood flood-color="#6B3B1C" flood-opacity="0.85"/><feComposite in2="grown" operator="in" result="line"/>'
    + '<feMerge result="lined"><feMergeNode in="line"/><feMergeNode in="SourceGraphic"/></feMerge>'
    + '<feDropShadow in="lined" dx="0" dy="9" stdDeviation="7" flood-color="#321908" flood-opacity="0.3"/></filter>',
  b: '<filter id="fx" x="-10%" y="-10%" width="120%" height="125%" color-interpolation-filters="sRGB">'
    + '<feDropShadow dx="0" dy="9" stdDeviation="7" flood-color="#140C06" flood-opacity="0.32"/></filter>',
};

/** Piece body without the trailing face group, wrapped in the colour's filter. */
function body(id, withFace) {
  const svg = X.svg(id, withFace).replace(/ role="img" aria-label="[^"]*"/, '');
  const open = svg.indexOf('>') + 1;
  const inner = svg.slice(open, svg.lastIndexOf('<g>'));
  return `${svg.slice(0, open)}<defs>${FILTER[id[0]]}</defs><g filter="url(#fx)">${inner}</g></svg>`;
}

fs.mkdirSync(out, { recursive: true });
for (const c of 'wb') for (const p of 'KQRBNP') {
  const id = c + p;
  fs.writeFileSync(`${out}/${id}.svg`, body(id, true));
  if (p === 'N') fs.writeFileSync(`${out}/${id}-classic.svg`, body(id, false));
}
console.log(`wrote ${fs.readdirSync(out).length} files to ${out}`);
