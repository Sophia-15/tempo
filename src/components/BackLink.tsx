import { ArrowLeft } from 'lucide-react';
import { Link } from 'react-router-dom';
import { t } from '../content/strings';

export default function BackLink({ to, label }: { to: string; label: string }) {
  return (
    <Link to={to} aria-label={`${t.common.back} · ${label}`}
      className="inline-flex items-center gap-2 self-start min-h-10 text-muted hover:text-ink font-bold text-[15px] no-underline">
      <ArrowLeft size={18} aria-hidden />{label}
    </Link>
  );
}
