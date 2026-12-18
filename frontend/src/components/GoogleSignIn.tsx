import { useAuth } from '../lib/auth';
import { lang } from '../lib/i18n';

export default function GoogleSignIn({ compact = false }: { compact?: boolean }) {
  const loginWithGoogle = useAuth((s) => s.loginWithGoogle);
  return (
    <button type="button" onClick={() => loginWithGoogle()}
      className={`flex items-center justify-center gap-2.5 rounded-[10px] border border-[#747775] bg-white text-[#1f1f1f] font-bold cursor-pointer transition-colors hover:bg-[#f2f6ff] active:bg-[#e6edff] ${compact ? 'min-h-11 px-3 text-sm' : 'w-full min-h-14 px-4 text-[17px] shadow-sm'}`}>
      <svg width="20" height="20" viewBox="0 0 18 18" aria-hidden>
        <path fill="#4285F4" d="M17.64 9.2c0-.64-.06-1.25-.16-1.84H9v3.48h4.84a4.14 4.14 0 0 1-1.8 2.72v2.26h2.91c1.7-1.57 2.69-3.88 2.69-6.62Z" />
        <path fill="#34A853" d="M9 18c2.43 0 4.47-.81 5.95-2.18l-2.91-2.26c-.81.54-1.84.86-3.04.86a5.4 5.4 0 0 1-5.07-3.74H.92v2.33A9 9 0 0 0 9 18Z" />
        <path fill="#FBBC05" d="M3.93 10.68a5.44 5.44 0 0 1 0-3.36V4.99H.92a9 9 0 0 0 0 8.02Z" />
        <path fill="#EA4335" d="M9 3.58c1.32 0 2.51.45 3.44 1.35l2.58-2.58A8.66 8.66 0 0 0 9 0 9 9 0 0 0 .92 4.99l3.01 2.33A5.4 5.4 0 0 1 9 3.58Z" />
      </svg>
      {lang === 'pt' ? 'Entrar com Google' : 'Sign in with Google'}
    </button>
  );
}
