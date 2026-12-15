import { useLayoutEffect, type RefObject } from 'react';

/**
 * Board screens use the full page width with less padding (see .page.wide in app.css).
 * Set as a class from here rather than a CSS :has() rule, which the browser would re-check
 * on every change inside the page, including each blink of a piece's face.
 */
export function useWidePage(ref: RefObject<HTMLElement | null>) {
  useLayoutEffect(() => {
    const page = ref.current?.closest('.page');
    if (!page) return;
    page.classList.add('wide');
    return () => page.classList.remove('wide');
  }, [ref]);
}
