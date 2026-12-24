import { useCallback } from 'react';
import { ChevronLeft, ChevronRight } from 'lucide-react';
import { useSearchParams } from 'react-router-dom';
import { t } from '../content/strings';
import { SecondaryButton } from './ui';

/** The page of a list, kept in the address so coming back from a game or a puzzle lands on the same one. */
export function usePage(total: number, size: number) {
  const [params, setParams] = useSearchParams();
  const pages = Math.max(1, Math.ceil(total / size));
  const page = Math.min(pages, Math.max(1, Math.floor(Number(params.get('page'))) || 1));
  const setPage = useCallback((n: number) => setParams((old) => {
    const next = new URLSearchParams(old);
    if (n > 1) next.set('page', String(n)); else next.delete('page');
    return next;
  }, { replace: true }), [setParams]);
  return { page, pages, setPage, from: (page - 1) * size, to: page * size };
}

export default function Pager({ page, pages, onPage }: { page: number; pages: number; onPage: (n: number) => void }) {
  if (pages < 2) return null;
  const go = (n: number) => { onPage(n); window.scrollTo({ top: 0 }); };
  return (
    <nav className="flex items-center justify-center gap-4" aria-label={t.common.pages}>
      <SecondaryButton className="!px-4" disabled={page === 1} onClick={() => go(page - 1)} aria-label={t.common.prevPage} title={t.common.prevPage}><ChevronLeft aria-hidden /></SecondaryButton>
      <span role="status" className="text-[16px] font-extrabold tabular-nums">{t.common.pageOf(page, pages)}</span>
      <SecondaryButton className="!px-4" disabled={page === pages} onClick={() => go(page + 1)} aria-label={t.common.nextPage} title={t.common.nextPage}><ChevronRight aria-hidden /></SecondaryButton>
    </nav>
  );
}
