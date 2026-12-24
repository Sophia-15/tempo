import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { Card, PrimaryButton } from './ui';
import ToggleRow from './ToggleRow';
import { t } from '../content/strings';
import { ApiError } from '../lib/api';
import { useAuth } from '../lib/auth';
import { SECTIONS, USERNAME_RE, cleanUsername, loadProfileSettings, saveProfileSettings, type ProfileSettings as Saved, type Section } from '../lib/profiles';

/** Username and what others can see. Nothing is public until a username is saved. */
export default function ProfileSettings() {
  const signedIn = useAuth((s) => s.status === 'authenticated');
  const [saved, setSaved] = useState<Saved | null>(null);
  const [draft, setDraft] = useState('');
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState<{ text: string; bad?: boolean } | null>(null);
  const s = t.profiles;

  useEffect(() => {
    if (!signedIn) return;
    let on = true;
    loadProfileSettings()
      .then((r) => { if (on) { setSaved(r); setDraft(r.username); } })
      .catch(() => { if (on) setMessage({ text: s.failed, bad: true }); });
    return () => { on = false; };
  }, [signedIn, s]);

  if (!signedIn) return null;

  const save = async (next: Saved) => {
    setBusy(true);
    setMessage(null);
    try {
      const r = await saveProfileSettings(next);
      setSaved(r);
      return r;
    } catch (err) {
      const status = err instanceof ApiError ? err.status : 0;
      setMessage({ text: status === 409 ? s.taken : status === 422 ? s.invalid : s.failed, bad: true });
      return null;
    } finally {
      setBusy(false);
    }
  };

  const saveUsername = async () => {
    const username = cleanUsername(draft);
    if (!saved || busy) return;
    if (!USERNAME_RE.test(username)) { setMessage({ text: s.invalid, bad: true }); return; }
    const r = await save({ ...saved, username });
    if (r) { setDraft(r.username); setMessage({ text: s.saved }); }
  };

  const toggle = (k: Section, v: boolean) => {
    if (!saved) return;
    const next = { ...saved, show: { ...saved.show, [k]: v } };
    // Before there is a username, the choices wait and are saved together with it.
    if (saved.username) void save(next); else setSaved(next);
  };

  return (
    <Card id="public-profile" className="flex flex-col gap-5 scroll-mt-20">
      <div>
        <h2 className="h2 !text-[22px]">{s.settingsTitle}</h2>
        <p className="text-[15px] text-muted mt-1">{s.settingsSub}</p>
      </div>
      <form className="flex flex-col gap-2" onSubmit={(e) => { e.preventDefault(); void saveUsername(); }}>
        <label htmlFor="username" className="label text-muted">{s.username}</label>
        <div className="flex items-start gap-2 max-w-[420px]">
          <input id="username" value={draft} maxLength={21} readOnly={busy || !saved} aria-describedby="username-rules"
            autoFocus={window.location.hash === '#public-profile'} autoCapitalize="none" autoComplete="off" spellCheck={false}
            onChange={(e) => { setDraft(e.target.value); setMessage(null); }} placeholder={s.placeholder}
            className="flex-1 min-w-0 min-h-12 px-4 rounded-xl bg-card font-bold border-2 border-line focus:border-ink focus-visible:!outline-offset-[-3px]" />
          <PrimaryButton small color="ink" type="submit" className="!px-4 !min-h-[43px] !mb-0 shrink-0"
            disabled={busy || !saved || !draft.trim() || cleanUsername(draft) === saved.username}>{s.save}</PrimaryButton>
        </div>
        <p id="username-rules" className="text-[15px] text-muted">{s.rules}</p>
        {message && <p role={message.bad ? 'alert' : 'status'} className={`text-sm font-bold ${message.bad ? 'text-[var(--bad-text)]' : ''}`}>{message.text}</p>}
        {saved?.username && <Link to={`/u/${saved.username}`} className="self-start text-sm font-bold underline text-ink">{s.view}</Link>}
      </form>
      {saved && (
        <div className="flex flex-col gap-4 border-t-2 border-line pt-5">
          <div>
            <h3 className="font-extrabold text-[17px]">{s.visible}</h3>
            <p className="text-[15px] text-muted">{s.visibleSub}</p>
          </div>
          {SECTIONS.map((k) => <ToggleRow key={k} label={s.sections[k]} on={saved.show[k]} disabled={busy} onChange={(v) => toggle(k, v)} />)}
        </div>
      )}
    </Card>
  );
}
