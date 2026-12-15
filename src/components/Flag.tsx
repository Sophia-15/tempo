import type { Lang } from '../lib/i18n';

/** Flag for each interface language, drawn on a 60x40 grid with rounded corners. */
export default function Flag({ lang, width = 64 }: { lang: Lang; width?: number }) {
  const id = `flag-${lang}`;
  return (
    <svg viewBox="0 0 60 40" width={width} height={(width * 2) / 3} aria-hidden className="block shrink-0">
      <defs>
        <clipPath id={id}><rect width="60" height="40" rx="5" /></clipPath>
      </defs>
      <g clipPath={`url(#${id})`}>{lang === 'pt' ? <Brazil /> : <Usa />}</g>
      <rect x="1" y="1" width="58" height="38" rx="4.5" fill="none" stroke="rgba(0,0,0,.12)" strokeWidth="2" />
    </svg>
  );
}

function Usa() {
  const stripe = 40 / 13;
  const cantonH = stripe * 7;
  const stars: [number, number][] = [];
  for (let r = 0; r < 9; r++) {
    const y = ((r + 1) * cantonH) / 10;
    const xs = r % 2 === 0 ? [2.2, 6.2, 10.2, 14.2, 18.2, 22.2] : [4.2, 8.2, 12.2, 16.2, 20.2];
    xs.forEach((x) => stars.push([x, y]));
  }
  return (
    <>
      <rect width="60" height="40" fill="#FFFFFF" />
      {Array.from({ length: 7 }, (_, i) => <rect key={i} y={i * 2 * stripe} width="60" height={stripe} fill="#B22234" />)}
      <rect width="24.4" height={cantonH} fill="#3C3B6E" />
      {stars.map(([x, y], i) => <circle key={i} cx={x} cy={y} r="0.8" fill="#FFFFFF" />)}
    </>
  );
}

function Brazil() {
  return (
    <>
      <rect width="60" height="40" fill="#009C3B" />
      <path d="M30 4.5 L55 20 L30 35.5 L5 20 Z" fill="#FFDF00" />
      <circle cx="30" cy="20" r="8.6" fill="#002776" />
      <clipPath id="flag-br-globe"><circle cx="30" cy="20" r="8.6" /></clipPath>
      <path d="M20.5 17.6 Q30 15.6 39.8 21.6" fill="none" stroke="#FFFFFF" strokeWidth="1.6" clipPath="url(#flag-br-globe)" />
      {[[26, 23.2], [29.5, 25.6], [33, 23.8], [31.2, 27.4], [27.6, 26.6], [34.6, 26.4]].map(([x, y], i) => (
        <circle key={i} cx={x} cy={y} r="0.6" fill="#FFFFFF" />
      ))}
    </>
  );
}
