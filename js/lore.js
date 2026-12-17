// 同伴「知道」的事：AI 口白談心時，把遊戲當下的情況整理成幾行事實給模型看，
// 問「下一步怎麼走」時由遊戲自己算出幾個可行的做法，再依這位同伴看重的事挑出他的主張。
// 小模型看到太多資料會亂編，所以只給跟問題有關的那一段，結論也先算好，模型只負責用自己的口吻說出來。
import { citiesOf, hostile } from './sim/engine.js';
import { RANKS, rankOf } from './hero.js';
import { disasterAt, DIS_N } from './disaster.js';
import { traitsOf } from './traits.js';
import { CITY_POS } from './world.js';
import { persona as personaOf, dist, histOf } from './voices.js';

const facName = (G, fid) => (fid == null ? '無主之地' : (G.factions[fid]?.name || '') + '軍');
const sum = (a, f) => a.reduce((s, x) => s + f(x), 0);
const stats = (g) => `統${g.lead} 武${g.war} 智${g.int} 政${g.pol} 魅${g.cha}`;
const alive = (G) => Object.values(G.factions).filter((f) => f && f.alive && citiesOf(G, f.id).length);
const troopsOf = (G, fid) => sum(citiesOf(G, fid), (c) => c.troops);

export function here(game) {
  const G = game.G, M = game.town;
  if (M?.C) return { C: M.C, inTown: true };
  if (M?.place != null || game.pos?.place != null) { const q = game.world?.places?.find((p) => p.id === (game.pos.place ?? M.place)); if (q) return { C: G.cities[q.near], inTown: false, place: q }; }
  const P = game.pos; let best = G.cities[0], d = 1e9;
  if (P) for (const c of G.cities) { const q = CITY_POS[c.id]; if (!q) continue; const e = Math.hypot(q.x - P.x, q.y - P.z); if (e < d) { d = e; best = c; } }
  return { C: best, inTown: false };
}

// 基本情況：時間、地點、你的身分、隊伍
export function situation(game) {
  const G = game.G, H = game.H, me = game.me, { C, inTown, place } = here(game), fid = game.myFaction(), F = fid != null ? G.factions[fid] : null;
  const dis = disasterAt(game, C.id), party = game.partyList();
  const sol = sum(party, (p) => p.rec.sol), max = sum(party, (p) => p.solMax);
  const who = game.isLord() ? `${me.name}是${F.name}軍的君主，有 ${citiesOf(G, fid).length} 座城、守兵共 ${troopsOf(G, fid)}。`
    : me.status === 'serving' && F ? `${me.name}在${F.name}軍任${RANKS[rankOf(me.merit)][0]}，主公是${G.gens[F.lord]?.name || F.lordName}。`
      : `${me.name}現在是在野的武將，還沒有仕官。`;
  const ms = (H.missions || []).filter((m) => !m.done).map((m) => `討伐「${m.boss}」`);
  return [`現在是${G.year}年${G.month}月，我們${place ? `在${place.name}（${C.name}附近）` : inTown ? `在${C.name}城裡` : `在${C.name}附近的野外`}，這裡是${facName(G, C.owner)}的地盤${dis ? `，正鬧${DIS_N[dis.k]}` : ''}。`,
    who, `隊伍：${party.map((p) => p.g.name).join('、')}，兵力 ${sol}/${max}，金 ${H.gold}，糧食還夠 ${game.hard.days()} 天${(H.fatigue || 0) >= 50 ? '，大家很疲勞' : ''}。`,
    ms.length ? `接下的任務：${ms.join('、')}。` : '', `離故事結束還有 ${H.endYear - G.year} 年。`].filter(Boolean).join('\n');
}

// 天下大勢：前幾大勢力
export function world(game) {
  const G = game.G, mine = game.myFaction();
  const fs = alive(G).map((f) => ({ f, n: citiesOf(G, f.id).length, t: troopsOf(G, f.id) })).sort((a, b) => b.n - a.n || b.t - a.t);
  return `天下大勢（照城數排）：${fs.slice(0, 6).map(({ f, n, t }) => `${f.name}（${(G.gens[f.lord]?.name || f.lordName) === f.name ? '' : `君主${G.gens[f.lord]?.name || f.lordName}，`}${n} 城，兵 ${Math.round(t / 1000)} 千${f.id === mine ? '，是我們' : ''}）`).join('、')}。共有 ${fs.length} 個勢力。`;
}

// 附近的城
// 方位與路程：照地圖座標算好給模型 (x 向東、y 向南)，模型自己推的方位常常錯
const DIRS = ['東', '東南', '南', '西南', '西', '西北', '北', '東北'];
export function dirOf(a, b) { const dx = b.x - a.x, dy = b.y - a.y; if (!dx && !dy) return '同一處'; return DIRS[Math.round(((Math.atan2(dy, dx) * 180 / Math.PI + 360) % 360) / 45) % 8]; }
const posOf = (c) => CITY_POS[c.id] || { x: c.x, y: c.y };
export const liOf = (a, b) => Math.round(Math.hypot(posOf(a).x - posOf(b).x, posOf(a).y - posOf(b).y) / 10) * 10;
// 沿著官道走：最少經過幾座城
export function route(G, a, b) {
  const prev = { [a.id]: -1 }, Q = [a.id];
  while (Q.length) { const u = Q.shift(); if (u === b.id) break; for (const v of G.cities[u].adj) if (prev[v] == null) { prev[v] = u; Q.push(v); } }
  if (prev[b.id] == null) return null; const path = []; for (let u = b.id; u !== -1; u = prev[u]) path.unshift(G.cities[u]); return path;
}
export function geo(G, a, b, both) {
  const r = route(G, a, b), via = r ? r.slice(1, -1).map((c) => c.name) : [];
  return `${b.name}在${a.name}的${dirOf(a, b)}方${both ? `（反過來說，${a.name}在${b.name}的${dirOf(b, a)}方）` : ''}，相距約 ${liOf(a, b)} 里${r ? (via.length ? `，走官道要經過${via.join('、')}` : '，兩城有官道直通') : ''}`;
}
export function around(game) {
  const G = game.G, { C } = here(game);
  return `${C.name}（${facName(G, C.owner)}，守兵 ${C.troops}）的鄰城：${C.adj.map((i) => G.cities[i]).map((c) => `${C.name}${dirOf(C, c)}方的${c.name}（${facName(G, c.owner)}，守兵 ${c.troops}）`).join('、')}。`;
}

// 一個人：在哪、跟誰、能力，和這位同伴的關係
export function person(game, voices, x, g) {
  const G = game.G, H = game.H;
  if (g.id === x.id) return self(game, x);
  if (g.id === H.pid) return `${g.name}就是你跟隨的人（${stats(g)}）。`;
  const where = g.status === 'dead' ? '已經過世了' : g.status === 'unborn' ? '還沒出生（年紀太小，還沒出來闖蕩）' : g.status === 'serving' ? `在${facName(G, g.fac)}${g.fac != null && G.factions[g.fac]?.lord === g.id ? '當君主' : '效力'}，人在${G.cities[g.city]?.name || '某處'}` : `是在野的武將，人在${G.cities[g.city]?.name || '某處'}`;
  const inParty = H.party.includes(g.id), rel = inParty ? `他現在和你同在隊伍裡，你們的交情：${voices.pairWord(voices.pair(x.id, g.id))}。` : '';
  const foe = g.status === 'serving' && game.myFaction() != null && hostile(G, game.myFaction(), g.fac) ? '他的勢力和我們不是同盟。' : '';
  return `${g.name}：${inParty ? '' : where + '。'}${stats(g)}。${rel}${foe}`;
}
export function self(game, x) {
  const p = game.partyList().find((q) => q.g.id === x.id), ts = traitsOf(x).slice(0, 4).join('、');
  return `你自己：${stats(x)}${p ? `，等級 ${p.rec.lv}，帶兵 ${p.rec.sol}/${p.solMax}` : ''}${ts ? `，特性：${ts}` : ''}。`;
}

// 下一步：遊戲算出可行的做法，依同伴看重的事排序
export function advice(game, x, persona) {
  const G = game.G, H = game.H, me = game.me, { C } = here(game), fid = game.myFaction(), party = game.partyList();
  const sol = sum(party, (p) => p.rec.sol), max = sum(party, (p) => p.solMax), days = game.hard.days(), out = [];
  const add = (t, why, w, must = 0) => out.push({ t, why, w, must });
  if (days < 8) add(`先進城買糧`, `糧食只剩 ${days} 天，再不補就要餓肚子、士兵會逃走`, {}, 3);
  if ((H.fatigue || 0) >= 60) add('先找客棧或紮營休息', `大家已經很疲勞（疲勞 ${H.fatigue}），打起仗來會吃虧`, {}, 2);
  if (sol < max * 0.5) add(fid != null && C.owner === fid ? `在${C.name}徵兵，把兵力補滿` : fid != null ? '先回自己的城補充兵力' : '先休整、補充兵力', `兵力只剩 ${Math.round(sol / max * 10)} 成`, {}, 2);
  const dis = disasterAt(game, C.id); if (dis && !dis.helped) add(`救濟${C.name}的災民`, `${C.name}正鬧${DIS_N[dis.k]}，百姓很苦`, { ren: 3, li: -2 });
  for (const m of (H.missions || []).filter((m) => !m.done).slice(0, 2)) add(`去討伐「${m.boss}」`, `已經接下的任務，報酬 ${m.gold} 金`, { yong: 2, ren: 1, li: 1, yi: 1 });
  const free = G.gens.filter((g) => g.status === 'free' && g.city === C.id && !g.follow && !g.isPlayer && !g.held && g.id !== H.pid).sort((a, b) => b.lead + b.war + b.int - (a.lead + a.war + a.int))[0];
  if (free && H.party.length < 5) add(`招募城裡在野的${free.name}`, `${free.name}還沒有主公，${stats(free)}`, { mou: 1, ren: 1, li: 1 });
  if (fid != null) {
    const mineC = citiesOf(G, fid), targets = [...new Set(mineC.flatMap((c) => c.adj))].map((i) => G.cities[i]).filter((c) => c.owner !== fid && hostile(G, fid, c.owner)).sort((a, b) => a.troops - b.troops);
    const t = targets[0];
    if (t && game.isLord()) add(`攻打${t.name}`, `${t.name}是${facName(G, t.owner)}的城，守兵只有 ${t.troops}，我們共有守兵 ${troopsOf(G, fid)}`, { yong: 2, li: 2, mou: 1, ren: -1 });
    if (t && !game.isLord()) add(`請主公派我們去打${t.name}，立功升官`, `${t.name}守兵只有 ${t.troops}，立了功就能升官`, { yong: 2, li: 1 });
  } else {
    const fs = alive(G).map((f) => ({ f, n: citiesOf(G, f.id).length, near: citiesOf(G, f.id).some((c) => c.id === C.id || C.adj.includes(c.id)) })).filter((o) => o.near).sort((a, b) => b.n - a.n);
    if (fs[0]) add(`去投奔${fs[0].f.name}`, `${fs[0].f.name}就在附近，有 ${fs[0].n} 座城，君主是${G.gens[fs[0].f.lord]?.name || fs[0].f.lordName}`, { yi: 1, li: 2, mou: 1 });
    add('招兵買馬，自己打下一座城當君主', '亂世之中，與其寄人籬下，不如自立', { yong: 2, li: 1, yi: -1 });
  }
  const cave = game.world?.places?.filter((q) => q.kind === 'cave' && !H.places?.[q.id]?.boss && (q.near === C.id || C.adj.includes(q.near))).sort((a, b) => a.tier - b.tier)[0];
  if (cave) add(`去${cave.name}探險`, `附近的洞窟（${'★'.repeat(cave.tier)}），裡面可能有寶物`, { yong: 1, li: 2 });
  if (party.some((p) => p.rec.lv < 10)) add('先打打山賊、練練功', `隊伍等級還低（${me.name} Lv${H.rec[H.pid].lv}）`, { mou: 1, yong: 1 });
  const score = (o) => o.must * 100 + Object.entries(o.w).reduce((s, [k, n]) => s + (persona.v[k] || 0) * n, 0);
  return out.sort((a, b) => score(b) - score(a));
}

// 對一個人的看法：遊戲先算好 (他的長處、和你合不合得來、史書上的恩怨)，模型只負責說出口
const GOOD = { lead: '統兵有方', war: '武藝超群', int: '足智多謀', pol: '善於治理', cha: '很得人心' };
const AXN2 = { ren: '仁德', yi: '信義', yong: '勇武', li: '實利', mou: '智謀' };
export function opinion(game, voices, x, g, persona) {
  const pg = personaOf(g), good = Object.keys(GOOD).filter((k) => g[k] >= 85).sort((a, b) => g[b] - g[a]).slice(0, 2).map((k) => GOOD[k]);
  const d = dist(persona, pg), h = histOf(x, g), inParty = game.H.party.includes(g.id), pv = inParty ? voices.pair(x.id, g.id) : h;
  const like = pv != null ? pv >= 30 : d <= 5, hate = pv != null ? pv <= -15 : d >= 9;
  const mine = persona.top[0], his = pg.top[0];
  const out = [`${g.name}${good.length ? good.join('、') : '能力平平'}（${stats(g)}）`];
  if (h != null && h <= -30) out.push(`你和他是宿怨，看他很不順眼`);
  else if (h != null && h >= 45) out.push('你們情同手足');
  else if (hate) out.push(`你看不慣他的為人：他看重${AXN2[his]}，你看重${AXN2[mine]}`);
  else if (like) out.push(`你覺得他和你合得來，都看重${AXN2[his === mine ? mine : his]}`);
  else out.push('你對他談不上喜歡或討厭');
  if (!inParty && g.status === 'serving' && game.myFaction() != null && g.fac !== game.myFaction() && hostile(game.G, game.myFaction(), g.fac)) out.push(`他是${game.G.factions[g.fac].name}軍的人，將來可能在戰場上碰面`);
  return `你對${g.name}的看法：${out.join('；')}。`;
}
export function selfView(game, x) {
  const party = game.partyList().map((p) => p.g), rank = (k) => 1 + party.filter((g) => g[k] > x[k]).length;
  const best = ['war', 'lead', 'int', 'pol', 'cha'].sort((a, b) => x[b] - x[a])[0], N = { lead: '統率', war: '武力', int: '智力', pol: '政治', cha: '魅力' };
  const ahead = party.filter((g) => g.war > x.war).map((g) => g.name);
  return `你對自己的看法：${best === 'war' ? '武藝是你最強的地方' : `你的${N[best]} ${x[best]} 是你最強的地方`}；你的武力 ${x.war} 在隊伍 ${party.length} 人裡排第 ${rank('war')}${ahead.length ? `（只有${ahead.join('、')}比你強）` : '（隊伍裡沒有人比你強）'}，智力 ${x.int} 排第 ${rank('int')}。說的是你自己，不是主公。`;
}

// 問題在問什麼
const NEXT = /下一步|接下來|怎麼(走|辦|做|打)|該(去|做|打|怎)|去哪|做什麼|建議|計畫|打算|策略|攻打|進攻|往哪|有什麼想法/;
const WORLD = /天下|局勢|大勢|誰最強|勢力|形勢|群雄/;
const SELF = /(你|自己).{0,4}(武藝|武力|能力|本事|統率|智力|實力|特性|等級|功夫)|你(自己|多強|強不強|厲害)/;
const NEAR = /附近|鄰近|旁邊|周圍|這裡|這座城/;
export function brief(game, voices, x, q, persona, bioOf) {
  const G = game.G, parts = [situation(game)];
  let plan = null;
  // 提到的人 (名字或字)
  const hit = G.gens.filter((g) => g.name.length >= 2 && q.includes(g.name));
  for (const g of G.gens) { const zi = bioOf(G, g)?.zi; if (zi && zi.length >= 2 && q.includes(zi) && !hit.includes(g) && g.id !== x.id && (H(game).party.includes(g.id) || g.status === 'serving')) hit.push(g); }
  for (const g of hit.slice(0, 2)) parts.push(person(game, voices, x, g));
  const who = hit.find((g) => g.id !== x.id && g.id !== game.H.pid);
  if (who) plan = opinion(game, voices, x, who, persona);
  if (WORLD.test(q)) {
    parts.push(world(game));
    const G2 = game.G, mine = game.myFaction(), fs = alive(G2).map((f) => ({ f, n: citiesOf(G2, f.id).length, t: troopsOf(G2, f.id) })).sort((a, b) => b.n - a.n || b.t - a.t), k = fs.findIndex((o) => o.f.id === mine);
    plan ||= `你的看法：現在天下最大的勢力是${fs[0].f.name}（${fs[0].n} 座城），其次是${fs[1]?.f.name || '無'}。${k >= 0 ? `我們${fs[k].f.name}軍只有 ${fs[k].n} 座城，在 ${fs.length} 個勢力裡排第 ${k + 1}，還差得遠。` : '我們還沒有自己的城。'}`;
  }
  if (NEAR.test(q) || NEXT.test(q)) parts.push(around(game));
  // 提到的城：方位、路程、誰的地盤 (一個字的城名要寫成「某城」才算，免得「吳」「鄴」誤判)
  const here0 = here(game).C, named = G.cities.filter((c) => (c.name.length >= 2 ? q.includes(c.name) : q.includes(c.name + '城') || q.includes(c.name + '郡')))
    .sort((a, b) => q.indexOf(a.name) - q.indexOf(b.name)).slice(0, 3);
  if (named.length) {
    const lines = [];
    if (named.length >= 2) for (let i = 1; i < named.length; i++) lines.push(geo(G, named[i], named[0], true));
    for (const c of named) if (c.id !== here0.id) lines.push(geo(G, here0, c));
    for (const c of named) lines.push(`${c.name}是${facName(G, c.owner)}的地盤，守兵 ${c.troops}`);
    parts.push(`地理（照地圖算好的，方位一定要照抄，不要自己推算）：${lines.join('；')}。`);
    plan = (plan ? plan + '\n' : '') + `你知道的地理：${lines.slice(0, 2).join("；")}。`;
  }
  if (SELF.test(q)) { parts.push(self(game, x)); plan ||= selfView(game, x); }
  if (NEXT.test(q)) {
    const a = advice(game, x, persona), [m, n] = a;
    if (m) plan = `你的主張：${m.t}。理由：${m.why}。${n ? `其次可以考慮：${n.t}（${n.why}）。` : ''}`;
  }
  return { facts: parts.join('\n'), plan, analysis: !!(plan || hit.length || WORLD.test(q) || SELF.test(q)) };
}
const H = (game) => game.H;
