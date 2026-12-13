// Vezérlő-regresszió: automatikus teendő tábla (alapnézet), kattintható kártya → oldalpanel, gyorskereső, lista, dátumszerkesztés.
import { createRequire } from 'node:module';
import { readFileSync } from 'node:fs';
const require = createRequire(new URL('../../webshop-kalendarium-demok/fonalam/package.json', import.meta.url));
const { chromium } = require('playwright-core');

const root = new URL('../', import.meta.url);
const seedData = JSON.parse(readFileSync(new URL('vezerlo/adat.json', root), 'utf8'));
let data = structuredClone(seedData);
Object.assign(data.boltok.find(x => x.id === 'horgaszzona'), { kikuldve: '2026-10-29', hatarido: '2026-11-02' });
const audit = readFileSync(new URL('vezerlo/demo-audit.json', root), 'utf8');
const releases = readFileSync(new URL('kiadas.json', root), 'utf8');
const html = readFileSync(new URL('vezerlo/index.html', root), 'utf8');
const patches = [];
const deadline = sent => {
  if (!sent) return '';
  const d = new Date(`${sent}T12:00:00Z`); d.setUTCDate(d.getUTCDate() + 3);
  while ([0, 6].includes(d.getUTCDay())) d.setUTCDate(d.getUTCDate() + 1);
  return d.toISOString().slice(0, 10);
};

const browser = await chromium.launch({ executablePath: '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome', headless: true });
const page = await browser.newPage({ viewport: { width: 390, height: 844 } });
await page.addInitScript(() => {
  class TestClipboardItem { constructor(items) { this.items = items; } }
  window.ClipboardItem = TestClipboardItem;
  Object.defineProperty(navigator, 'clipboard', { value: {
    write: async entries => {
      const items = entries[0].items;
      window.__copiedEmail = {
        html: await items['text/html'].text(),
        plain: await items['text/plain'].text(),
      };
    },
    writeText: async text => { window.__copiedText = text; },
  }});
});
await page.route('http://vez.test/**', async route => {
  const url = new URL(route.request().url());
  if (url.pathname === '/vezerlo/' || url.pathname === '/vezerlo/index.html') return route.fulfill({ contentType: 'text/html; charset=utf-8', body: html });
  if (url.pathname === '/vezerlo/demo-audit.json') return route.fulfill({ contentType: 'application/json', body: audit });
  if (url.pathname === '/vezerlo/kategoriak.html') return route.fulfill({ contentType: 'text/html; charset=utf-8', body: readFileSync(new URL('vezerlo/kategoriak.html', root), 'utf8') });
  if (url.pathname === '/vezerlo/kutatas.json') return route.fulfill({ contentType: 'application/json', body: readFileSync(new URL('vezerlo/kutatas.json', root), 'utf8') });
  if (url.pathname === '/vezerlo/tokenek.html') return route.fulfill({ contentType: 'text/html; charset=utf-8', body: readFileSync(new URL('vezerlo/tokenek.html', root), 'utf8') });
  if (url.pathname === '/vezerlo/tokenmeres.json') return route.fulfill({ contentType: 'application/json', body: readFileSync(new URL('vezerlo/tokenmeres.json', root), 'utf8') });
  if (url.pathname === '/vezerlo/kiadas.json') return route.fulfill({ contentType: 'application/json', body: releases });
  if (url.pathname === '/api/vezerlo/adat' && route.request().method() === 'GET') return route.fulfill({ contentType: 'application/json', body: JSON.stringify(data) });
  if (url.pathname === '/api/vezerlo/adat' && route.request().method() === 'PATCH') {
    const patch = route.request().postDataJSON(); patches.push(patch);
    const shop = data.boltok.find(x => x.id === patch.id);
    const { id, ...changes } = patch;
    if ('kikuldve' in changes) {
      shop.kikuldve = changes.kikuldve;
      shop.hatarido = deadline(changes.kikuldve);
      if (changes.kikuldve && ['elokeszites','review','kuldheto','tartalek','keszul'].includes(shop.allapot)) shop.allapot = 'kikuldve';
      delete changes.kikuldve;
    }
    if ('jegyzet_uj' in changes) { shop.jegyzetek = shop.jegyzetek || []; shop.jegyzetek.push({ id: `n${shop.jegyzetek.length + 1}`, datum: new Date().toISOString(), szoveg: changes.jegyzet_uj }); delete changes.jegyzet_uj; }
    if ('jegyzet' in changes) { const n = shop.jegyzetek.find(x => x.id === changes.jegyzet.id); n.szoveg = changes.jegyzet.szoveg; n.modositva = new Date().toISOString(); delete changes.jegyzet; }
    if (changes.allapot === 'idot_kert' && !('hatarido' in changes)) { const d = new Date(); d.setDate(d.getDate() + 7); shop.hatarido = new Intl.DateTimeFormat('en-CA', { timeZone: 'Europe/Budapest' }).format(d); }
    Object.assign(shop, changes);
    data.frissitve = '2026-10-29';
    return route.fulfill({ contentType: 'application/json', body: JSON.stringify(data) });
  }
  return route.fulfill({ status: 404, body: 'not found' });
});

const errors = [];
page.on('pageerror', e => errors.push(e.message));
await page.goto('http://vez.test/vezerlo/', { waitUntil: 'networkidle' });
if (!await page.locator('.kanban-col').first().isVisible()) throw new Error('nem a teendő tábla az alapnézet');
await page.getByRole('button', { name: 'Lista', exact: true }).click();
if (!await page.getByText(`${seedData.kategoriak.length} kategória`).isVisible()) throw new Error('kategóriaszám hiányzik');
if (!await page.getByText(`${seedData.boltok.length} ügyfél/jelölt`).isVisible()) throw new Error('ügyfélszám hiányzik');
if (await page.locator('.cat').count() !== seedData.kategoriak.length) throw new Error('nem látszik minden kategória');
for (const name of ['BioKiskert','Demeter Chocolate','Csakajósör','Chilimánia','Gazdipro','Damien White Bűvészbolt']) {
  if (!await page.locator('.shop', { has: page.locator('.name', { hasText: name }) }).first().isVisible()) throw new Error(`új ügyfél hiányzik: ${name}`);
}
if (!await page.locator('.shop', { hasText: 'Makettshop' }).getByText('név pótolható').isVisible()) throw new Error('hiányos kontakt jelzése nem látszik');
const horgaszCard = page.locator('.shop', { has: page.locator('.name', { hasText: 'Horgász-Zóna' }) });
await horgaszCard.locator('summary').click();
const emailButton = horgaszCard.getByRole('button', { name: 'E-mail másolása' });
if (!await emailButton.isVisible()) throw new Error('az e-mail másoló gomb nem látszik');
await emailButton.click();
await page.waitForFunction(() => document.querySelector('[data-copy-email="horgaszzona"]')?.textContent.includes('Kimásolva'));
const copied = await page.evaluate(() => window.__copiedEmail);
if (!copied?.plain.includes('Kedves Horgász-Zóna!')) throw new Error('a boltnév nem került a levélbe');
if (!copied.plain.includes('http://vez.test/horgaszzona-8d4bdb/?bemutato=1')) throw new Error('a demólink nem került a levélbe');
if (!copied.plain.includes('November 2. estig várok a válaszára')) throw new Error('a határidő nem került a levélbe');
for (const bold of ['Röviden a lényeg:', 'Ár: 100 000 Ft az idei adventre, vagy 160 000 Ft korlátlan, több éves használatra.', 'Kategóriánként csak egy webshopnak adom el.']) {
  if (!copied.html.includes(`<strong>${bold}</strong>`)) throw new Error(`a félkövér kiemelés hiányzik: ${bold}`);
}
if ((copied.html.match(/<li>/g) || []).length !== 5) throw new Error('a levél öt pontja nem került a formázott változatba');
const reminderButton = horgaszCard.getByRole('button', { name: 'Emlékeztető másolása' });
await reminderButton.click();
await page.waitForFunction(() => document.querySelector('[data-copy-reminder="horgaszzona"]')?.textContent.includes('Kimásolva'));
const reminder = await page.evaluate(() => window.__copiedEmail);
if (!reminder?.plain.startsWith('Kedves Horgász-Zóna!\n\nMa estig még a Horgász-Zóna számára')) throw new Error('az emlékeztető eleje hibás');
if (!reminder.plain.includes('http://vez.test/horgaszzona-8d4bdb/?bemutato=1')) throw new Error('a demólink nem került az emlékeztetőbe');
if (!reminder.plain.endsWith('azt is megköszönöm, ha egy szóban jelzi.')) throw new Error('az emlékeztető vége hibás');
await page.waitForFunction(() => document.querySelector('[data-copy-reminder="horgaszzona"]')?.textContent === 'Emlékeztető másolása', null, { timeout: 4000 });
await page.locator('#kereses').fill('gyongyver.szekely@biokiskert.hu');
if (await page.locator('.shop').count() !== 1 || !await page.locator('.shop', { hasText: 'BioKiskert' }).isVisible()) throw new Error('e-mail keresés hibás');
await page.locator('#kereses').fill('');
const card = page.locator('.shop', { has: page.locator('.name', { hasText: 'Fonalam.hu' }) });
await card.locator('summary').click();
let response = page.waitForResponse(r => r.url().endsWith('/api/vezerlo/adat') && r.request().method() === 'PATCH' && r.request().postData()?.includes('2026-10-29'));
await card.locator('[data-field="kikuldve"]').fill('2026-10-29');
await response;
if (!patches.some(x => x.id === 'fonalam' && x.kikuldve === '2026-10-29')) throw new Error('kiküldési dátum PATCH hiányzik');
const updated = page.locator('.shop', { has: page.locator('.name', { hasText: 'Fonalam.hu' }) });
const todayBp = new Intl.DateTimeFormat('en-CA', { timeZone: 'Europe/Budapest' }).format(new Date());
const leftDays = Math.round((Date.parse(deadline('2026-10-29')) - Date.parse(todayBp)) / 864e5);
const leftText = leftDays < 0 ? `lejárt ${-leftDays} napja` : leftDays === 0 ? 'ma jár le' : leftDays === 1 ? 'holnap jár le' : `${leftDays} nap van hátra`;
if (!await updated.getByText(leftText).first().isVisible()) throw new Error('az újraszámolt határidő nem látszik');
const mk = page.locator('.shop', { has: page.locator('.name', { hasText: 'Makettshop' }) });
await mk.locator('summary').click();
response = page.waitForResponse(r => r.request().method() === 'PATCH' && r.request().postData()?.includes('Teszt Elek'));
await mk.locator('[data-field="kinek"]').fill('Teszt Elek');
await mk.locator('[data-field="kinek"]').press('Tab');
await response;
if (!patches.some(x => x.id === 'makettshop' && x.kinek === 'Teszt Elek')) throw new Error('kézi kapcsolattartó mentése hiányzik');
if (!await page.locator('.shop.done', { hasText: 'Chilimánia' }).isVisible()) throw new Error('az elutasított bolt nem látszik áthúzva');
let overflow = await page.evaluate(() => document.documentElement.scrollWidth > document.documentElement.clientWidth);
if (overflow) throw new Error('mobilos vízszintes túlcsordulás');
await page.screenshot({ path: new URL('../screenshots/vezerlo-mobile.png', import.meta.url).pathname, fullPage: true });

await page.setViewportSize({ width: 1440, height: 900 });
// Mai teendők: csoportosított, kattintható chipek → oldalpanel
const todoChips = page.locator('.todo .chip');
if (!await todoChips.count()) throw new Error('a mai teendők chipjei hiányoznak');
await page.locator('.todo .chip', { hasText: 'Fonalam.hu' }).click();
if (!await page.locator('#drawer[open] .shop', { hasText: 'Fonalam.hu' }).isVisible()) throw new Error('teendő-chip nem nyitja meg a boltot');
await page.keyboard.press('Escape');
if (await page.locator('#drawer[open]').count()) throw new Error('Esc nem zárja az oldalpanelt');
await page.getByRole('button', { name: 'Teendő tábla' }).click();
const heads = (await page.locator('.kanban-head > span:first-child').allTextContents()).map(x => x.replace(/^\S+\s(\d\.\s)?/, ''));
const order = ['Készül / tartalék','Mehet a levél','Válaszra vár','Időt kért','Utánkövetés','Nyert','Lezárt'];
if (JSON.stringify(heads) !== JSON.stringify(order)) throw new Error('az oszlopok nem a folyamat sorrendjében vannak: ' + heads.join(' | '));
if (await page.locator('.kanban-card [data-field]').count()) throw new Error('a táblán szerkeszthető mező maradt');
if (await page.locator('.kanban-card[draggable="true"]').count()) throw new Error('a tábla húzható');
if (!await page.locator('.col-most .kanban-card', { hasText: 'Fonalam.hu' }).isVisible()) throw new Error('a ma lejáró bolt nem az „Utánkövetés” oszlopban van');
if (!await page.locator('.col-lezart .kanban-card', { hasText: 'Chilimánia' }).isVisible()) throw new Error('az elutasított bolt nem a Lezárt oszlopban van');
const cardCount = await page.locator('.kanban-card').count();
if (cardCount !== data.boltok.length) throw new Error(`a táblán ${cardCount} kártya van, ${data.boltok.length} helyett`);
await page.locator('.kanban-card', { hasText: 'Makettshop' }).click();
if (!await page.locator('#drawer[open] [data-field="kinek"]').isVisible()) throw new Error('a kártya nem nyit szerkeszthető panelt');
if (!(await page.evaluate(() => location.hash)).includes('makettshop')) throw new Error('a panel nem kap közvetlen linket');
response = page.waitForResponse(r => r.request().method() === 'PATCH' && r.request().postData()?.includes('Panel Pál'));
await page.locator('#drawer [data-field="kinek"]').fill('Panel Pál');
await page.locator('#drawer [data-field="kinek"]').press('Tab');
await response;
if (!await page.locator('#drawer[open] [data-field="kinek"]').isVisible() || await page.locator('#drawer [data-field="kinek"]').inputValue() !== 'Panel Pál') throw new Error('mentés után a panel nem maradt nyitva frissítve');
response = page.waitForResponse(r => r.request().method() === 'PATCH' && r.request().postData()?.includes('idot_kert'));
await page.locator('#drawer [data-field="allapot"]').selectOption('idot_kert');
await response;
if (!await page.locator('.col-ido .kanban-card', { hasText: 'Makettshop' }).isVisible()) throw new Error('az időt kérő bolt nem az „Időt kért” oszlopban van');
if (!await page.locator('.col-ido .kanban-card', { hasText: 'Makettshop' }).getByText('Rákérdezés').isVisible()) throw new Error('a rákérdezés dátuma nem látszik');
if (!await page.locator('#drawer .control', { hasText: 'Rákérdezés napja' }).isVisible()) throw new Error('a panelen nincs „Rákérdezés napja” mező');
// Megjegyzés-csempék: új bejegyzés dátummal, második külön csempe, szerkesztés helyben.
for (const t of ['Felhívtam, jövő héten dönt', 'Második: árajánlatot kért']) {
  response = page.waitForResponse(r => r.request().method() === 'PATCH' && r.request().postData()?.includes('jegyzet_uj'));
  await page.locator('#drawer textarea[data-new-note]').fill(t);
  await page.locator('#drawer [data-add-note]').click();
  await response;
}
if (await page.locator('#drawer .note').count() !== 2) throw new Error('a két megjegyzés nem két külön csempe');
if (!/\d{4}\. \d{2}\. \d{2}\./.test(await page.locator('#drawer .note-meta').first().textContent())) throw new Error('a csempén nincs dátum');
if (await page.locator('#drawer .note-text').first().inputValue() !== 'Második: árajánlatot kért') throw new Error('a legújabb csempe nincs felül');
if (await page.locator('#drawer textarea[data-new-note]').inputValue() !== '') throw new Error('az új megjegyzés mezője nem ürült ki');
response = page.waitForResponse(r => r.request().method() === 'PATCH' && r.request().postData()?.includes('"jegyzet":'));
await page.locator('#drawer .note-text').last().fill('Felhívtam, csütörtökön dönt');
await page.locator('#drawer .note-text').last().press('Tab');
await response;
if (await page.locator('#drawer .note').count() !== 2 || !(await page.locator('#drawer .note-meta').last().textContent()).includes('szerkesztve')) throw new Error('a szerkesztés nem helyben frissült');
if (!await page.locator('.kanban-card, .shop').filter({ hasText: 'Makettshop' }).first().isVisible()) throw new Error('kártya eltűnt');
await page.locator('#drawer .notes').scrollIntoViewIfNeeded();
await page.screenshot({ path: new URL('../screenshots/vezerlo-jegyzetek.png', import.meta.url).pathname });
console.log('✓ megjegyzés-csempék: 2 dátumozott csempe, szerkesztés helyben');
await page.locator('#drawer-close').click();
await page.locator('#ugras').fill('fonal');
await page.locator('#ugras').press('Enter');
if (!await page.locator('#drawer[open] .shop', { hasText: 'Fonalam.hu' }).isVisible()) throw new Error('a gyorskereső nem nyitja meg a Fonalam.hu-t');
await page.keyboard.press('Escape');
await page.keyboard.press('Meta+k');
if (await page.evaluate(() => document.activeElement?.id) !== 'ugras') throw new Error('⌘K nem a gyorskeresőre ugrik');
await page.locator('#kategoria-szuro').selectOption({ label: 'Fonal / kötés-horgolás' });
{ const cards = await page.locator('.kanban-card').allInnerTexts();
  if (cards.length < 2 || !cards.every(t => t.includes('Fonal / kötés-horgolás'))) throw new Error('tábla kategóriaszűrő hibás'); }
if (errors.length) throw new Error('oldalhiba: ' + errors.join('; '));
await page.screenshot({ path: new URL('../screenshots/vezerlo-kanban.png', import.meta.url).pathname, fullPage: true });
await page.goto('http://vez.test/vezerlo/kategoriak.html', { waitUntil: 'networkidle' });
for (const sec of ['Szabad kategóriák', 'Csak kutatás']) if (!await page.locator('h2.sec', { hasText: sec }).isVisible()) throw new Error(`kategóriaoldal szakasz hiányzik: ${sec}`);
const catCount = await page.locator('.cat').count();
if (catCount < seedData.kategoriak.length) throw new Error('kategóriaoldalon hiányzik kategória');
if (!await page.locator('.cat', { hasText: 'Makett / miniatűr' }).getByRole('link', { name: 'megnyitás' }).first().isVisible()) throw new Error('élő link hiányzik a kategóriaoldalon');
await page.locator('.cat', { hasText: 'Puzzle' }).getByRole('button').click();
await page.waitForFunction(() => document.body.textContent.includes('Kimásolva ✓'));
if (errors.length) throw new Error('oldalhiba: ' + errors.join('; '));
await page.setViewportSize({ width: 390, height: 844 });
if (await page.evaluate(() => document.documentElement.scrollWidth > document.documentElement.clientWidth)) throw new Error('kategóriaoldal túlcsordul mobilon');
await page.screenshot({ path: new URL('../screenshots/vezerlo-kategoriak.png', import.meta.url).pathname });
console.log(`✓ kategóriaoldal: ${catCount} kártya`);
// Éjszakai (fekete) mód: kapcsoló, megmarad oldalváltáskor, fekete háttér.
await page.locator('#tema').click();
if (await page.evaluate(() => document.documentElement.dataset.theme) !== 'dark') throw new Error('éjszakai mód nem kapcsol be');
await page.screenshot({ path: new URL('../screenshots/vezerlo-kategoriak-ejszakai.png', import.meta.url).pathname });
await page.goto('http://vez.test/vezerlo/', { waitUntil: 'networkidle' });
await page.setViewportSize({ width: 1280, height: 900 });
const darkBg = await page.evaluate(() => [document.documentElement.dataset.theme, getComputedStyle(document.body).backgroundColor, document.getElementById('tema').textContent]);
if (darkBg[0] !== 'dark' || darkBg[1] !== 'rgb(10, 10, 11)' || !darkBg[2].includes('Nappali')) throw new Error('éjszakai mód nem marad meg: ' + darkBg.join(' | '));
await page.screenshot({ path: new URL('../screenshots/vezerlo-ejszakai.png', import.meta.url).pathname });
await page.locator('#tema').click();
if (await page.evaluate(() => document.documentElement.dataset.theme) !== 'light') throw new Error('nappali mód nem kapcsol vissza');
if (errors.length) throw new Error('oldalhiba: ' + errors.join('; '));
console.log('✓ éjszakai mód: kapcsoló, megmaradás, visszaváltás');
// Bemutató mód: blur kapcsoló, megmarad, kategóriaoldalon is hat.
await page.setViewportSize({ width: 1280, height: 900 });
if (!(await page.locator('.metric.made').innerText()).includes('Elkészített demó')) throw new Error('hiányzik az „Elkészített demó” számláló');
await page.locator('#blur').check();
{ // A cégnév minden szavának csak az első betűje látszik, a maradék homályos (Dani, 2026-12-13).
  const r = await page.evaluate(() => { const el = document.querySelector('.kc-name'); const bl = [...el.querySelectorAll('.bl')];
    const clear = [...el.childNodes].filter(n => n.nodeType === 3).map(n => n.textContent).join('');
    return { filter: getComputedStyle(el).filter, bl: bl.length, blf: bl[0] ? getComputedStyle(bl[0]).filter : '', clear }; });
  if (r.filter.includes('blur')) throw new Error('bemutató módban az egész név homályos, a kezdőbetűnek látszania kell');
  if (!r.bl || !r.blf.includes('blur')) throw new Error('bemutató módban a név maradéka nincs elhomályosítva');
  if (!/^\S(\s+\S)*$/u.test(r.clear.trim())) throw new Error('bemutató módban a kezdőbetűkön kívül más is olvasható: ' + r.clear); }
await page.screenshot({ path: new URL('../screenshots/vezerlo-bemutato.png', import.meta.url).pathname });
await page.locator('.kanban-card').first().click();
{ const f = await page.evaluate(() => ['email','teendo'].map(k => getComputedStyle(document.querySelector(`#drawer .ed[data-field=${k}]`)).filter));
  if (!f[0].includes('blur')) throw new Error('panelben az e-mail nincs elhomályosítva');
  const tv = await page.locator('#drawer .ed[data-field=teendo]').inputValue();
  if (/fonalam/i.test(tv) !== f[1].includes('blur')) throw new Error('teendő-blur nem a cégnévtől függ: ' + tv + ' | ' + f[1]);
  if ((await page.evaluate(() => getComputedStyle(document.querySelector('#drawer .dl dd')).filter)).includes('blur')) throw new Error('nem érzékeny mező is elhomályosodott');
  const t = await page.evaluate(() => { const el = document.getElementById('drawer-title'); return { f: getComputedStyle(el).filter, bl: el.querySelectorAll('.bl').length }; });
  if (t.f.includes('blur') || !t.bl) throw new Error('a panel címében nem kezdőbetűs a takarás'); }
await page.screenshot({ path: new URL('../screenshots/vezerlo-bemutato-panel.png', import.meta.url).pathname });
await page.keyboard.press('Escape');
await page.goto('http://vez.test/vezerlo/kategoriak.html', { waitUntil: 'networkidle' });
if (!(await page.evaluate(() => { const b = document.querySelector('.n .bl'); return b ? getComputedStyle(b).filter : ''; })).includes('blur')) throw new Error('kategóriaoldalon nincs kezdőbetűs takarás');
if (!await page.locator('.cat').getByRole('link', { name: 'megnyitás' }).first().isVisible()) throw new Error('bemutató módban a kategóriaoldalon nem látszik a megnyitás link');
// Tokenmérés: bemutató módban kezdőbetűs nevek, a munka és a megjegyzés homályos, az összesítő olvasható.
await page.goto('http://vez.test/vezerlo/tokenek.html', { waitUntil: 'networkidle' });
if (!await page.locator('#blur').isChecked()) throw new Error('tokenoldalon a bemutató mód nem öröklődik');
{ const r = await page.evaluate(() => ({ nev: document.querySelectorAll('tbody td b .bl').length, priv: [...document.querySelectorAll('td.priv')].every(td => getComputedStyle(td).filter.includes('blur')), privDb: document.querySelectorAll('td.priv').length, metric: getComputedStyle(document.querySelector('.metric')).filter }));
  if (!r.nev) throw new Error('tokenoldalon a kalendáriumnevek nincsenek takarva');
  if (!r.privDb || !r.priv) throw new Error('tokenoldalon a munka/megjegyzés nincs elhomályosítva');
  if (r.metric.includes('blur')) throw new Error('tokenoldalon az összesítő is homályos'); }
if (!(await page.locator('tbody td b').filter({ hasText: /^Általános/ }).count())) throw new Error('az „Általános” sor is takarva lett');
await page.screenshot({ path: new URL('../screenshots/vezerlo-tokenek-bemutato.png', import.meta.url).pathname });
await page.locator('#blur').uncheck();
if (await page.locator('tbody td b .bl').count()) throw new Error('tokenoldalon a bemutató mód nem kapcsol ki');
await page.locator('#blur').check();
if (errors.length) throw new Error('oldalhiba: ' + errors.join('; '));
console.log('✓ tokenoldal: bemutató mód (kezdőbetűk + homályos munka/megjegyzés)');
await page.goto('http://vez.test/vezerlo/', { waitUntil: 'networkidle' });
if (!await page.locator('#blur').isChecked()) throw new Error('bemutató mód nem marad meg');
await page.locator('#blur').uncheck();
if (await page.evaluate(() => document.documentElement.dataset.blur)) throw new Error('bemutató mód nem kapcsol ki');
console.log('✓ bemutató mód (blur) + Elkészített demó számláló');
// Utánkövetés oszlop tömeges lezárása (kétlépéses megerősítés).
{ const n = await page.locator('.col-most .kanban-card').count();
  await page.locator('#close-all').click();
  if (!(await page.locator('#close-all').innerText()).includes('Biztos?')) throw new Error('tömeges lezárás nem kér megerősítést');
  await page.locator('#close-all').click();
  await page.waitForFunction(() => /bolt lezárva/.test(document.getElementById('save').textContent));
  if (await page.locator('.col-most .kanban-card').count() !== 0 || n < 1) throw new Error('tömeges lezárás után maradt bolt az Utánkövetésben');
  console.log(`✓ tömeges lezárás: ${n} bolt`); }
await browser.close();
console.log(`✓ vezérlő: ${seedData.kategoriak.length} kategória, ${seedData.boltok.length} ügyfél, Gazdipro és Bűvészbolt elérhető, formázott e-mail-másolás, dátumszerkesztés, mobil, automatikus teendő tábla folyamatsorrendben, „Időt kért” oszlop, oldalpanel és gyorskereső rendben (${patches.length} mentés)`);
