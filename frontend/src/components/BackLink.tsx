import { ArrowLeft } from 'lucide-react';
import { Link } from 'react-router-dom';
import { t } from '../content/strings';

export default function BackLink({ to, label, onClick }: { to: string; label: string; onClick?: () => void }) {
  const description = `${t.common.back} · ${label}`;
  return (
    <Link to={to} onClick={onClick} aria-label={description} title={description}
      className="grid size-12 shrink-0 place-items-center rounded-lg text-ink hover:bg-[var(--hover)]">
      <ArrowLeft aria-hidden />
    </Link>
  );
}
