// Piece bodies drawn once into bitmaps.
//
// The body SVGs carry their outline and shadow as an SVG filter. Used as they are, the browser
// runs that filter again whenever a piece is repainted (every slide, blink and reaction, on every
// piece of every board), which is what made slower computers stutter. Here each body is drawn
// once into a canvas at the size the screen needs and kept as a PNG: repaints only copy pixels.
import { useSyncExternalStore } from 'react';

/** Bitmap side in px: one square of the largest board this screen can show, in device pixels. */
function rasterSize(): number {
  if (typeof window === 'undefined') return 256;
  const dpr = Math.min(window.devicePixelRatio || 1, 3);
  const side = Math.min(window.screen?.width || window.innerWidth, window.screen?.height || window.innerHeight);
  const need = (side / 8) * dpr;
  return [128, 192, 256, 320, 384, 512].find((s) => s >= need) ?? 512;
}

const ready = new Map<string, string>();
const pending = new Set<string>();
const listeners = new Set<() => void>();
let size = 0;

async function rasterize(src: string) {
  if (pending.has(src) || ready.has(src)) return;
  pending.add(src);
  try {
    size ||= rasterSize();
    const img = new Image();
    img.src = src;
    await img.decode();
    const canvas = document.createElement('canvas');
    canvas.width = canvas.height = size;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;
    ctx.drawImage(img, 0, 0, size, size);
    const blob = await new Promise<Blob | null>((r) => canvas.toBlob(r, 'image/png'));
    if (!blob) return;
    const url = URL.createObjectURL(blob);
    // Decode before switching, so the piece never shows blank for a frame.
    const check = new Image();
    check.src = url;
    await check.decode();
    ready.set(src, url);
    listeners.forEach((fn) => fn());
  } catch {
    // The SVG keeps working as it is.
  } finally {
    pending.delete(src);
  }
}

const subscribe = (fn: () => void) => { listeners.add(fn); return () => { listeners.delete(fn); }; };

/** The bitmap for a body SVG once it is ready, the SVG itself until then. */
export function usePieceRaster(src: string): string {
  const url = useSyncExternalStore(subscribe, () => ready.get(src), () => undefined);
  if (!url) void rasterize(src);
  return url ?? src;
}

/** Draw every body ahead of the first board, one after another so the page stays responsive. */
export async function preloadPieces(srcs: string[]) {
  for (const s of srcs) await rasterize(s);
}
