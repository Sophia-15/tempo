import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { ChevronRight } from 'lucide-react';
import { Card, PlayerAvatar, SecondaryButton, Tico } from '../components/ui';
import GoogleSignIn from '../components/GoogleSignIn';
import { t } from '../content/strings';
import { useAuth } from '../lib/auth';
import { cleanUsername, loadProfileSettings, searchProfiles, type ProfileSummary } from '../lib/profiles';

export default function Players() {
  const status = useAuth((s) => s.status);
  const googleEnabled = useAuth((s) => s.googleEnabled);
  const [text, setText] = useState('');
  const [found, setFound] = useState<{ q: string; list: ProfileSummary[] } | null>(null);
  const [failed, setFailed] = useState(false);
  const [needsUsername, setNeedsUsername] = useState(false);
  const q = cleanUsername(text);
  const s = t.profiles;

  useEffect(() => {
    if (status !== 'authenticated') return;
    loadProfileSettings().then((r) => setNeedsUsername(!r.username)).catch(() => {});
  }, [status]);

  useEffect(() => {
    setFailed(false);
    if (q.length < 3 || status !== 'authenticated') { setFound(null); return; }
    let on = true;
    const id = window.setTimeout(() => {
      searchProfiles(q).then((list) => { if (on) setFound({ q, list }); }).catch(() => { if (on) { setFound(null); setFailed(true); } });
    }, 300);
    return () => { on = false; window.clearTimeout(id); };
  }, [q, status]);

  return (
    <div className="flex flex-col gap-6 max-w-[720px]">
      <header>
        <h1 className="h1">{s.title}</h1>
        <p className="text-[17px] text-muted mt-2">{s.sub}</p>
      </header>
      {status === 'guest' ? (
        <Card className="flex flex-col sm:flex-row items-center gap-5 text-center sm:text-left">
          <Tico mood="hi" size={96} />
          <div className="flex flex-col gap-3 items-center sm:items-start">
            <p className="text-[18px]">{s.signIn}</p>
            {googleEnabled && <GoogleSignIn compact />}
          </div>
        </Card>
      ) : (
        <>
          <input type="search" autoFocus value={text} maxLength={21} onChange={(e) => setText(e.target.value)} placeholder={s.placeholder}
            aria-label={s.search} autoCapitalize="none" autoComplete="off" spellCheck={false}
            className="w-full min-h-14 px-4 rounded-[10px] bg-card text-lg font-bold border-2 border-line focus:border-ink" />
          <div aria-live="polite">
            {failed ? <p className="font-bold text-[var(--bad-text)]">{s.failed}</p>
              : text && q.length < 3 ? <p className="text-muted">{s.typeMore}</p>
              : found && !found.list.length ? <p>{s.none(found.q)}</p>
              : found && (
                <div className="card !p-0 divide-y divide-line overflow-hidden">
                  {found.list.map((p) => (
                    <Link key={p.username} to={`/u/${p.username}`} className="p-4 flex items-center gap-3 no-underline text-ink hover:bg-card-soft transition-colors">
                      <PlayerAvatar name={p.displayName} avatar={p.avatarUrl} />
                      <span className="flex-1 min-w-0">
                        <span className="block font-extrabold text-[17px] truncate">{p.displayName}</span>
                        <span className="block text-[15px] text-muted truncate">@{p.username}</span>
                      </span>
                      <ChevronRight className="shrink-0 text-muted" aria-hidden />
                    </Link>
                  ))}
                </div>
              )}
          </div>
          {needsUsername && (
            <Card className="flex items-center gap-4 flex-wrap">
              <p className="flex-1 min-w-0 basis-[240px]">{s.noUsername}</p>
              <SecondaryButton to="/settings#public-profile">{s.pickUsername}</SecondaryButton>
            </Card>
          )}
        </>
      )}
    </div>
  );
}
