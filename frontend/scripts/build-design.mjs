// Run with Node 22.18+ from the repository root. Leave the original canvas intact.
import { readFileSync, writeFileSync, mkdirSync, cpSync } from 'node:fs';
import { face } from '../src/lib/pieceFace.ts';

const out = 'tempo-assets';
cpSync('frontend/src/styles', out + '/styles', { recursive: true });
mkdirSync(out + '/pieces', { recursive: true });
for (const dir of ['characters', 'tico']) cpSync('frontend/public/' + dir, out + '/' + dir, { recursive: true });
for (const side of 'wb') for (const kind of 'KQRBNP') {
  const code = side + kind;
  const body = readFileSync('frontend/public/pieces/hd/' + code + '.svg', 'utf8');
  writeFileSync(out + '/pieces/' + code + '.svg', body.replace('</svg>', face(code) + '</svg>'));
}

import { chromium } from 'playwright';
const origin = 'http://localhost:5173';
const screens = [
  ['Welcome','/'], ['Home','/'], ['Play','/play'], ['Game','/play'],
  ['Characters','/characters'], ['Games','/review'], ['Review','/review/sample'], ['Move review','/review/sample'],
  ['Puzzles','/puzzles'], ['Daily','/puzzles/daily'], ['Rated','/puzzles/rated'],
  ['Rush','/puzzles/rush'], ['Custom','/puzzles/custom'], ['My puzzles','/puzzles/own'],
  ['Openings','/learn/openings'], ['Tactics','/learn/tactics'], ['Endgames','/learn/endgames'],
  ['Analysis','/learn/analysis'], ['Progress','/progress'], ['Settings','/settings'],
  ['Players','/players'], ['Profile','/u/manuela'],
];
const puzzles = JSON.parse(readFileSync('backend/seeddata/puzzles/puzzles.json','utf8'))
  .map(([id,fen,moves,rating,themes])=>({id,fen,moves:moves.split(' '),rating,themes:themes.split(' ')}));
const browser = await chromium.launch({executablePath:process.env.CHROME});
async function capture(width, height) {
  const page = await browser.newPage({ viewport:{width,height}, locale:'en-US', ignoreHTTPSErrors:true });
  page.setDefaultTimeout(15000);
  page.on('pageerror', e=>console.error(e.message));
  // Use local examples so page loads never depend on a real account or repeated puzzle requests.
  const fixtures = {
    'auth/providers': {providers:['google']}, 'auth/me': {authenticated:false},
    'profiles/me': {username:'alex'},
    'puzzles/daily': {puzzle:puzzles[0]}, 'puzzles/next': puzzles.find(p=>p.rating>=1000),
    'puzzles/count': {count:puzzles.filter(p=>p.rating>=1000 && p.rating<=1400).length},
  };
  for (const [endpoint,json] of Object.entries(fixtures)) {
    await page.route(url=>url.pathname === '/api/v1/'+endpoint, route=>route.fulfill({json}));
  }
  const images = [];
  await page.route('**/api/v1/profiles/u/manuela', route => route.fulfill({json:{
    displayName:'Manuela', username:'manuela', memberSince:'2026-01-12', isMe:false,
    ratings:{rapid:{value:1220,rd:60,best:1250},puzzle:{value:1400,rd:70,best:1440}},
    games:{wins:24,draws:3,losses:16}, puzzles:{solved:105}, streak:{current:7,best:12}, awards:{}
  }}));
  for (const [name,path] of screens) {
    if (name !== 'Game' && name !== 'Move review') await page.goto(origin + path, {waitUntil:'domcontentloaded'});
    if (name === 'Welcome') {
      await page.locator('#welcome-name').or(page.getByText('Continue as guest',{exact:true})).waitFor();
    } else if (name === 'Move review') {
      await page.locator('.review-panel button.btn').click();
    } else if (name === 'Game') {
      await page.locator('.play-setup-cta button').click();
      await page.locator('.play-panel').waitFor();
    } else {
      await page.locator('main').first().waitFor();
    }
    if (name === 'Profile' || name === 'Players') {
      await page.getByText('Sign in to find other players', {exact:false}).waitFor();
      await page.evaluate(async () => {
        const auth = performance.getEntriesByType('resource').find(r=>new URL(r.name).pathname === '/src/lib/auth.ts');
        const {useAuth} = await import(auth.name);
        useAuth.setState({status:'authenticated',user:{displayName:'Alex',id:'example'}});
      });
    }
    if (name === 'Profile') await page.getByText('Manuela',{exact:true}).first().waitFor();
    if (['Home','Daily','Rated','Play','Analysis','Review'].includes(name)) await page.locator('.board').first().waitFor();
    if (name === "Review") await page.locator(".review-panel:not(.review-loading)").waitFor({timeout:90000});
    if (name === "Custom") await page.locator(".custom-summary:not(:has(.tico-tick))").waitFor();
    if (name === 'Openings') await page.getByText(/lines learned/).first().waitFor();
    if (name === 'Analysis') await page.locator('.analysis-panel section .mono').first().waitFor({timeout:30000});
    if (name === 'Review') await page.waitForTimeout(5300);
    await page.waitForTimeout(950);
    await page.evaluate(async () => {
      await document.fonts.ready;
      await Promise.all([...document.images].map(img=>img.decode()));
      window.scrollTo(0,0);
    });
    const body = await page.locator('body').innerText();
    console.log(width,name,body.slice(-85).replaceAll('\n',' '));
    if (!body || /something went wrong/i.test(body)) throw Error(name);
    images.push((await page.screenshot({fullPage:true,animations:'disabled'})).toString('base64'));
    if (name === 'Welcome') {
      const guest = page.getByText('Continue as guest',{exact:true});
      if (await guest.isVisible()) await guest.click();
      await page.fill('#welcome-name','Alex');
      await page.press('#welcome-name','Enter');
      await page.locator('.home-greeting').waitFor();
      await page.evaluate(async () => {
        const {saveGame} = await import('/src/lib/storage.ts');
        await saveGame({id:'sample',opponentId:'juniper',playerColor:'w',timeControl:null,
          pgn:'1. e4 e5 2. Bc4 Nc6 3. Qh5 Nf6 4. Qxf7# 1-0',result:'1-0',endReason:'mate',playedAt:new Date().toISOString()});
      });
    }
  }
  return images;
}
let captures;
try { captures = await Promise.all([capture(1440,1000),capture(390,844)]); }
finally { await browser.close(); }
const viewer = readFileSync(new URL('./design-viewer.html',import.meta.url),'utf8')
  .replace('/*SCREENS*/',JSON.stringify(screens))
  .replace('/*CAPTURES*/',JSON.stringify(captures));
writeFileSync(out + '/Chess site design.html',viewer);
