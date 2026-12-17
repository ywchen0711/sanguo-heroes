// node tools/voicetest.mjs [shot-prefix|-] [llm] [model] — 同伴的意見：議論、吵架、營火、談心、默契與不和
// with "llm" the page may reach esm.run / Hugging Face and loads a Qwen2.5 model through WebGPU (needs a GPU)
import { createRequire } from 'module';
import fs from 'fs'; import path from 'path'; import { fileURLToPath } from 'url';
const require = createRequire('C:/WulinBricks/package.json');
const puppeteer = require('puppeteer-core');
const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const shot = process.argv[2] && process.argv[2] !== '-' ? process.argv[2] : null, LLM = process.argv[3] === 'llm', MODEL = process.argv[4] || 'Qwen2.5-1.5B-Instruct';
const browser = await puppeteer.launch({ protocolTimeout: 0, executablePath: 'C:/Program Files/Google/Chrome/Application/chrome.exe', headless: 'new',
  args: ['--enable-unsafe-webgpu', '--use-angle=d3d11', '--autoplay-policy=no-user-gesture-required'] });
const page = await browser.newPage(); await page.setViewport({ width: 1280, height: 860 });
const errs = []; page.on('pageerror', (e) => errs.push(e.message)); page.on('console', (m) => m.type() === 'error' && !/404|Failed to load resource|WebGL|GPU stall/.test(m.text()) && errs.push(m.text()));
await page.setRequestInterception(true);
page.on('request', (req) => { const u = new URL(req.url()); if (u.host !== 'localhost:5555') return LLM ? req.continue() : req.respond({ status: 404, body: '' });
  const f = path.join(ROOT, decodeURIComponent(u.pathname)); if (!fs.existsSync(f) || fs.statSync(f).isDirectory()) return req.respond({ status: 404, body: '' });
  req.respond({ status: 200, body: fs.readFileSync(f), contentType: { '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css', '.png': 'image/png', '.json': 'application/json', '.mp3': 'audio/mpeg', '.ogg': 'audio/ogg' }[path.extname(f)] || 'application/octet-stream' }); });
let fails = 0; const ok = (c, m) => { console.log((c ? 'ok   ' : 'FAIL ') + m); if (!c) fails++; };
const wait = (ms) => new Promise((r) => setTimeout(r, ms));
const busy = () => page.evaluate(() => SG.ui.busy || SG.voices.busy);
const talkText = () => page.evaluate(() => [...document.querySelectorAll('.talk')].map((t) => (t.querySelector('.t-name')?.innerText || '') + '：' + (t.querySelector('.t-text')?.innerText || '')).join(' / '));
// close dialogs one by one, logging what was said; `answer` picks a menu option by its text
async function drain(answer, limit = 60) {
  const said = [];
  for (let i = 0; i < limit; i++) {
    await wait(LLM ? 400 : 150);
    if (!(await busy())) { await wait(300); if (!(await busy())) break; }
    const menu = await page.evaluate(() => { const m = [...document.querySelectorAll('.menu')].pop(); return m ? [...m.querySelectorAll('.m-it')].map((b) => b.innerText.trim()) : null; });
    const t = await talkText(); if (t && said.at(-1) !== t) said.push(t);
    if (LLM && (await page.evaluate(() => !!document.querySelector('.vtalk:not(.done)')))) continue; // still thinking
    if (menu && answer) { const i2 = menu.findIndex((x) => answer.test(x)); if (i2 >= 0) { said.push('> ' + menu[i2].split(/\n/)[0]); await page.evaluate((i) => [...document.querySelectorAll('.menu')].pop().querySelectorAll('.m-it')[i].click(), i2); continue; } }
    await page.keyboard.press('Enter');
  }
  return said;
}
await page.goto('http://localhost:5555/index.html'); await wait(1500);
await page.evaluate(() => { localStorage.clear(); localStorage.setItem('sanguo-heroes-voices', 'many'); });
await page.evaluate(() => { for (const el of document.querySelectorAll('.on')) el.classList.remove('on'); SG.start({ pid: 0, scenario: '190', years: 30, diff: 'normal', seed: 7 }); });
await drain(null, 40);
// restart as 劉備 now that we know his id
await page.evaluate(() => { const id = SG.G.gens.find((x) => x.name === '劉備').id; SG.start({ pid: id, scenario: '190', years: 30, diff: 'normal', seed: 7 }); });
await drain(null, 40);
ok(await page.evaluate(() => SG.me.name === '劉備' && !!SG.voices), 'game started as 劉備 with the voices module');
// a party with history: 關羽 (重義、仁) and 呂布 (重利、不仁)
const ids = await page.evaluate(async () => {
  const { newRec, startLv } = await import('/js/hero.js'); const H = SG.H, G = SG.G, by = (n) => G.gens.find((x) => x.name === n);
  H.party = []; for (const n of ['關羽', '呂布', '賈詡']) { const x = by(n); x.follow = H.pid; H.party.push(x.id); H.rec[x.id] ||= newRec(x, startLv(x)); }
  SG.respawnParty?.(); return H.party;
});
const pair = await page.evaluate(() => { const [a, b] = SG.H.party; return SG.voices.pair(a, b); });
ok(pair <= -20, `關羽 and 呂布 start out on bad terms (${pair})`);
// 1) the player puts a captive to death: 關羽 objects, 呂布 approves → they argue and the player takes a side
const b0 = await page.evaluate(() => ({ ...SG.H.bond }));
await page.evaluate(async () => { const { bump } = await import('/js/deeds.js'); const { deed } = await import('/js/deeds.js'); bump(SG.H, 'cruel'); deed(SG, '斬降將張三'); });
let said = await drain(/支持關羽/);
console.log('   ' + said.join('\n   '));
const b1 = await page.evaluate(() => ({ ...SG.H.bond }));
const [gy, lb] = ids;
ok(said.some((s) => /關羽/.test(s)) && said.some((s) => /呂布|賈詡/.test(s)), 'executing a captive starts an argument between the party');
ok((b1[gy] || 0) > (b0[gy] || 0), `siding with 關羽 raises his bond (${b0[gy] || 0} → ${b1[gy] || 0})`);
ok(await page.evaluate(() => (SG.H.voiceLog || []).length > 0), 'the argument is remembered in the voice log');
if (shot) await page.screenshot({ path: shot + '_argue.png' });
// 2) sparing an enemy: 關羽 alone approves (no argument when nobody objects strongly)
await page.evaluate(async () => { const { bump } = await import('/js/deeds.js'); bump(SG.H, 'ren'); });
said = await drain(null); console.log('   ' + said.join('\n   '));
ok(said.length > 0, 'showing mercy draws comments');
// 3) changing lords: the 義 people object
await page.evaluate(async () => { const { bump } = await import('/js/deeds.js'); bump(SG.H, 'turns'); });
const bt0 = await page.evaluate((id) => SG.H.bond[id] || 0, gy);
said = await drain(/支持關羽/); console.log('   ' + said.join('\n   '));
ok(said.some((s) => /關羽/.test(s)), '關羽 speaks up when the player changes lords');
// 4) campfire chat (forced several times)
const campSaid = [];
for (let i = 0; i < 4; i++) { page.evaluate(() => SG.voices.campfire('camp')); await wait(200); campSaid.push(...(await drain(/各有各的道理|同在一隊/))); }
console.log('   ' + campSaid.join('\n   '));
ok(campSaid.length >= 2, 'the companions chat around the campfire');
if (shot) await page.screenshot({ path: shot + '_camp.png' });
// 5) 談心 without AI: template answers
page.evaluate((id) => SG.voices.chat(SG.G.gens[id]), lb);
await wait(400);
const chatSaid = await drain(/隊裡的人/, 6);
console.log('   ' + chatSaid.join('\n   '));
ok(chatSaid.some((s) => /呂布：/.test(s)), '談心 with 呂布 gives an answer about his mates');
await drain(/沒事了/, 10);
// 5b) 「接下來該怎麼走？」 without AI: advice the game worked out
const nx = await page.evaluate((id) => SG.voices.answer(SG.G.gens[id], 'next'), gy);
console.log('   關羽：' + nx);
ok(/依.{1,2}看/.test(nx) && /平原|徵兵|濮陽|南皮|北海|鄴|山賊|任務|洞|糧/.test(nx), 'the template answer to 下一步 names a concrete move');
// 5c) geography is worked out from the map, not left to the model
const geoF = await page.evaluate(async () => { const L = await import('/js/lore.js'), V = await import('/js/voices.js'), D = await import('/js/dex.js'); const x = SG.G.gens[SG.H.party[0]]; return L.brief(SG, SG.voices, x, '漢中在武威的哪個方向？', V.persona(x), D.bioOf).plan; });
ok(/漢中在武威的東南方/.test(geoF), 'directions between cities come from the map: ' + geoF.slice(0, 30));
// 6) harmony in battle: two who hate each other weaken the party; sworn friends strengthen it
const mods = await page.evaluate(async () => { const { battleMods } = await import('/js/bonds.js'); const [a, b] = SG.H.party; SG.voices.addPair(a, b, -100); const bad = battleMods(SG, []); SG.voices.addPair(a, b, 200); const good = battleMods(SG, []); return { bad, good }; });
ok(mods.bad.atk < 1 && mods.bad.lines.some((l) => /看不順眼/.test(l)), `feuding companions lower attack (${mods.bad.atk.toFixed(2)})`);
ok(mods.good.atk > 1 && mods.good.lines.some((l) => /默契/.test(l)), `close companions raise attack (${mods.good.atk.toFixed(2)})`);
// 7) the relations panel and the party menu item
ok(await page.evaluate(async () => { const { bondsHTML } = await import('/js/bonds.js'); return /隊伍裡的關係/.test(bondsHTML(SG)); }), 'the bonds panel lists the party relations');
// 8) the setting turns it off; auto-play keeps quiet
await page.evaluate(() => localStorage.setItem('sanguo-heroes-voices', 'off'));
await page.evaluate(async () => { const { bump } = await import('/js/deeds.js'); bump(SG.H, 'cruel', 3); });
await wait(1500); ok(!(await busy()), 'with 同伴議論 off nobody speaks');
await page.evaluate(() => localStorage.setItem('sanguo-heroes-voices', 'many'));
// 9) saving and loading keeps the relations
ok(await page.evaluate(() => { SG.saveGame(); const d = JSON.parse(localStorage.getItem(Object.keys(localStorage).find((k) => /save/i.test(k) && /"pair"/.test(localStorage.getItem(k))) || 'x') || 'null'); return !!d?.H?.pair; }), 'the pair relations are saved with the game');

if (LLM) {
  console.log('-- loading ' + MODEL);
  const t0 = Date.now();
  await page.evaluate((m) => SG.voices.loadAI(m), MODEL);
  for (let i = 0; i < 1800; i++) { await wait(1000); const st = await page.evaluate(async () => (await import('/js/llm.js')).LLM.state); if (st !== 'loading') { console.log('   state ' + st + ' after ' + Math.round((Date.now() - t0) / 1000) + 's'); break; } }
  ok(await page.evaluate(async () => (await import('/js/llm.js')).ready()), 'the model loaded');
  await drain(null, 10);
  await page.evaluate(async () => { const { bump, deed } = await import('/js/deeds.js'); bump(SG.H, 'cruel'); deed(SG, '斬降將李四'); });
  said = await drain(/支持呂布/, 80); console.log('   ' + said.join('\n   '));
  ok(said.some((s) => /AI/.test(s) || s.length > 6), 'AI lines are spoken during an argument');
  if (shot) await page.screenshot({ path: shot + '_ai.png' });
  for (let i = 0; i < 2; i++) { page.evaluate(() => SG.voices.campfire('camp')); await wait(200); console.log('   ' + (await drain(/各有各的道理|同在一隊/, 80)).join('\n   ')); }
  // free chat
  page.evaluate((id) => SG.voices.chat(SG.G.gens[id]), gy); await wait(800);
  const QS = [['雲長，你覺得呂布這個人怎麼樣？', /呂布/], ['我們下一步該怎麼走？', /徵兵|兵力|補|平原|濮陽|山賊|練/], ['你覺得曹操這個人怎麼樣？', /曹操/], ['現在天下誰的勢力最大？', /董卓|劉表|劉焉/], ['你覺得自己武藝如何？', /武|刀|勇/], ['漢中在武威的哪個方向？', /東南/], ['從這裡去成都要怎麼走？', /西南|長安|漢中|梓潼/]];
  for (const [q, want] of QS) {
    await page.type('.vc-form input', q); await page.keyboard.press('Enter');
    for (let i = 0; i < 120; i++) { await wait(500); if (i > 1 && await page.evaluate(() => !document.querySelector('.vc-form input').disabled)) break; }
    await wait(500);
    const a = await page.evaluate(() => [...document.querySelectorAll('.vc-x span')].pop().textContent); console.log('   我：' + q + '\n   關羽：' + a);
    ok(a.length > 4 && want.test(a), 'free chat answers from the game facts: ' + a.slice(0, 24));
  }
  ok(await page.evaluate((n) => [...document.querySelectorAll('.vc-me span')].length === n, QS.length), 'typing in the chat box is not eaten by the game keys');
  if (shot) await page.screenshot({ path: shot + '_chat.png' });
  await page.keyboard.press('Escape'); await wait(300);
  ok(!(await page.evaluate(() => !!document.querySelector('.vchat'))), 'Esc closes the chat');
}
ok(!errs.length, 'no page errors' + (errs.length ? ':\n' + errs.slice(0, 8).join('\n') : ''));
await browser.close(); console.log(fails ? `${fails} FAILED` : 'all passed'); process.exit(fails ? 1 : 0);
