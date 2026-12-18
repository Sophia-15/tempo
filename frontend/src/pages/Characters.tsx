import BackLink from '../components/BackLink';
import { Link } from 'react-router-dom';
import { CharacterAvatar, Chip, PrimaryButton, Tico } from '../components/ui';
import { CHARACTERS, OTTO } from '../content/characters';
import { t } from '../content/strings';

export default function Characters() {
  return (
    <div className="flex flex-col gap-6">
      <header>
        <div className="flex items-center gap-3 -ml-3">
          <BackLink to="/settings" label={t.nav.settings} />
          <h1 className="h1">{t.characters.title}</h1>
        </div>
        <p className="text-[18px] text-ink-2 mt-2">{t.characters.sub}</p>
      </header>

      <div className="tint-card flex items-center gap-5" style={{ background: 'var(--sun)', color: '#221C18' }}>
        <Tico mood="cheer" size={88} />
        <div>
          <div className="label" style={{ color: '#8E2A14' }}>{t.characters.host}</div>
          <h2 className="h2 !text-[28px]">{t.characters.hostName}</h2>
          <p className="text-[16px] mt-1">{t.characters.hostLine}</p>
        </div>
      </div>

      <div className="tint-card flex items-center gap-5 flex-wrap text-white" style={{ background: 'var(--coral)' }}>
        <CharacterAvatar src={OTTO.avatar} alt={OTTO.name} size={88} style={{ border: '4px solid #fff' }} />
        <div className="flex-1 min-w-[220px]">
          <div className="label opacity-90">{t.characters.coach}</div>
          <h2 className="h2 !text-[28px]">{OTTO.name}</h2>
          <p className="text-[16px] mt-1">{OTTO.blurb}</p>
        </div>
        <PrimaryButton color="white" small to="/review">{t.characters.reviewGame}</PrimaryButton>
      </div>

      <div className="grid grid-cols-1 min-[640px]:grid-cols-2 min-[1100px]:grid-cols-4 gap-4">
        {CHARACTERS.map((c) => (
          <Link key={c.id} to={`/play?c=${c.id}`} className="card !p-5 flex flex-col gap-2.5 no-underline text-ink hover:-translate-y-0.5 transition-transform" aria-label={`${t.play.go(c.name)}, ${c.rating}`}>
            <div className="flex items-start justify-between">
              <CharacterAvatar src={c.avatar} alt="" size={84} />
              <Chip bg={c.tint} fg={c.ink} className="num">{c.rating}</Chip>
            </div>
            <h2 className="h2 !text-[22px]">{c.name}</h2>
            <div className="text-[15px] font-extrabold -mt-1.5" style={{ color: c.ink }}>{t.levels[c.level] ?? c.level}</div>
            <p className="bubble !text-[16px] !py-2.5 !px-3.5" style={{ background: c.tint }}>&ldquo;{c.quote}&rdquo;</p>
            <p className="text-[15px] text-muted">{c.style}</p>
          </Link>
        ))}
      </div>
    </div>
  );
}
