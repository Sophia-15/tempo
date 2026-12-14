#!/usr/bin/env python3
# Usage: python3 scripts/generate-pieces.py public/pieces/tempo [tempo|modern]
"""Generate an original modern flat piece set (viewBox 0 0 100 100, centered on x=50, base at y=86)."""
import os, sys
out = sys.argv[1]
os.makedirs(out, exist_ok=True)

PALETTES = {
  'modern': {
    'w': dict(fill='#ffffff', shade='#dde3ee', line='#1d2740', detail='#1d2740'),
    'b': dict(fill='#3b4462', shade='#283048', line='#141a2b', detail='#aab4d4'),
  },
  'tempo': {
    'w': dict(fill='#FFFCF5', shade='#EADCC4', line='#221C18', detail='#221C18'),
    'b': dict(fill='#3A302A', shade='#5A4A3F', line='#1A1512', detail='#F1DFC0'),
  },
}
PAL = PALETTES[sys.argv[2] if len(sys.argv) > 2 else 'tempo']
SW = 3.4

BASE = '<rect x="25" y="76" width="50" height="11" rx="5.5" fill="{shade}"/>'
def skirt(x1):  # flared foot between band and base
    return f'<path d="M{x1} 69 Q{x1-1} 74 {x1-5} 77 H{100-x1+5} Q{100-x1+1} 74 {100-x1} 69 Z" fill="{{fill}}"/>'
def band(x1, y=67, h=9):
    return f'<rect x="{x1}" y="{y}" width="{100-2*x1}" height="{h}" rx="3.5" fill="{{shade}}"/>'

P = {}
P['p'] = (
  '<path d="M36 77 Q37 61 44.5 51 H55.5 Q63 61 64 77 Z" fill="{fill}"/>'
  '<rect x="37" y="45" width="26" height="9" rx="4.5" fill="{shade}"/>'
  '<circle cx="50" cy="33" r="12.5" fill="{fill}"/>'
  + BASE)
P['r'] = (
  '<path d="M36 40 H64 L66 69 H34 Z" fill="{fill}"/>'
  '<path d="M29 20 H38.5 V26 H45 V20 H55 V26 H61.5 V20 H71 V35 Q71 40 66 40 H34 Q29 40 29 35 Z" fill="{fill}"/>'
  + band(31) + BASE)
P['b'] = (
  '<path d="M50 17 C63 27 67 40 62.5 51 C60.5 57 58 61 58 68 H42 C42 61 39.5 56 37.5 51 C33 40 37 27 50 17 Z" fill="{fill}"/>'
  '<path d="M57 31 L48 42" fill="none" stroke="{detail}" stroke-width="3.4" stroke-linecap="round"/>'
  '<circle cx="50" cy="13" r="5" fill="{fill}"/>'
  + band(36) + BASE)
P['q'] = (
  '<path d="M31 68 L23 33 L37 49 L38 26 L46 46 L50 21 L54 46 L62 26 L63 49 L77 33 L69 68 H31 Z" fill="{fill}"/>'
  + ''.join(f'<circle cx="{x}" cy="{y}" r="4.6" fill="{{fill}}"/>' for x, y in [(23,31),(38,24),(50,18),(62,24),(77,31)])
  + band(30) + BASE)
P['k'] = (
  '<path d="M46.5 30 V13 Q46.5 11 48.5 11 H51.5 Q53.5 11 53.5 13 V30 Z" fill="{fill}"/>'
  '<path d="M41 17.5 H59 Q61 17.5 61 19.5 V22.5 Q61 24.5 59 24.5 H41 Q39 24.5 39 22.5 V19.5 Q39 17.5 41 17.5 Z" fill="{fill}"/>'
  '<path d="M33 68 C24 55 26 39 37 36 C44 34.5 48.5 39 50 44 C51.5 39 56 34.5 63 36 C74 39 76 55 67 68 Z" fill="{fill}"/>'
  + band(31) + BASE)
P['n'] = (
  '<path d="M31 77 C31 67 34 60 41 55 C46 51.5 49 48 48.5 45 C44 48 37 48 32 51 C28 53 24 51 23 47 C22 44 23 41 25 39 '
  'L38 25 C40 21 40 17 39 13 C43 14 46 16 48 19 C50 17 53 16 56 16 C58 19 58 21 57 22 '
  'C68 26 75 38 74 53 C73.5 63 71 70 69 77 Z" fill="{fill}"/>'
  '<circle cx="40" cy="32" r="3" fill="{detail}"/>'
  '<path d="M57 25 C64 31 67 41 66 53" fill="none" stroke="{shade}" stroke-width="4" stroke-linecap="round"/>'
  + BASE)

def svg(color, t):
    pal = PAL[color]
    body = P[t].format(**pal)
    return (f'<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 100 100">'
            f'<g stroke="{pal["line"]}" stroke-width="{SW}" stroke-linejoin="round" stroke-linecap="round">'
            f'{body}</g></svg>')

for c in 'wb':
    for t in 'kqrbnp':
        open(os.path.join(out, f'{c}{t.upper()}.svg'), 'w').write(svg(c, t))
print('ok')
