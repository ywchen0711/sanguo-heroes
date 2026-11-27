// node tools/ai_cast.mjs - writes art/cast.json: for the generals who matter (the famous faces, the ladies, everyone with
// a biography, and the strong or clever ones of the 1200), the appearance tags the AI painter uses
// (C:\LongmenTactics\tools\ai_cast.py), made from the very look the game draws them with (js/sprites.js lookFor: skin,
// hair, beard, hat, robe or armour in their warlord's colour, weapon, build, marks), so the painting matches the sprite.
// A leading '!' on the face marks someone who must not be painted pretty (older, bearded, scarred, fat or brutish).
// The long tail of generated minor officers is left out: they would all be the same nameless face.
import fs from 'fs';
import { GENERALS_RAW } from '../js/data/generals.js';
import { BIOS } from '../js/data/bios.js';
import { HIDDEN } from '../js/data/treasures.js';
import { SCENARIOS } from '../js/data/scenarios.js';
import { PY, COMPOUND, SPECIAL } from '../js/data/pinyin.js';
import { lookFor, assignLooks } from '../js/sprites.js';

// the generals in roster order, as the engine reads them (the order decides the rolled looks)
const gens = GENERALS_RAW.trim().split('\n').filter((l) => l && !l.startsWith('//')).map((line) => {
  const [name, born, died, lead, war, int, pol, cha, fac] = line.split(',');
  return { name, born: +born, died: +died, lead: +lead, war: +war, int: +int, pol: +pol, cha: +cha, fac: fac === '-' ? null : fac };
}).filter((g) => g.name);
for (const [name, lead, war, int, pol, cha] of HIDDEN) gens.push({ name, born: 170, died: 300, lead, war, int, pol, cha, fac: null, hidden: true });
assignLooks(gens);
const BIO = new Map(BIOS.map(([n, , t]) => [n, t || '']));
const COLOR = {};
for (const s of SCENARIOS) for (const [id, , , c] of s.factions) COLOR[id] ||= c;

// the nearest of a few plain colour words to a hex colour
const NAMED = { black: '1e1a18', 'dark brown': '4a3020', brown: '7a4a28', red: 'c83a2a', 'dark red': '7a2020', orange: 'd87a30', yellow: 'e8c830',
  gold: 'd8b050', white: 'f0f0f0', grey: '8a8a8a', 'light grey': 'c8c8c8', 'dark grey': '4a4a55', silver: 'd8d8e0', blue: '2a5ad8', 'light blue': '8ab0e0',
  navy: '1a1a4a', teal: '2aa8a8', green: '3aa85a', 'dark green': '1a5a2a', olive: '7a7a3a', purple: '7a4ab8', lavender: 'c8a8e8', pink: 'f0a0c0',
  magenta: 'c84a8a', beige: 'c8b898', tan: 'a8805a', maroon: '5a1a1a', 'yellow-green': 'a8c84a' };
const rgb = (h) => [0, 2, 4].map((i) => parseInt(h.replace('#', '').slice(i, i + 2), 16));
function colour(h) {
  if (!h) return '';
  const c = rgb(h); let best = '', d = 1e9;
  for (const [n, v] of Object.entries(NAMED)) { const o = rgb(v), e = (c[0] - o[0]) ** 2 + (c[1] - o[1]) ** 2 + (c[2] - o[2]) ** 2; if (e < d) { d = e; best = n; } }
  return best;
}
const hairCol = (h) => { const w = colour(h); return w === 'light grey' || w === 'silver' ? 'white' : w === 'dark grey' ? 'black' : w; };
function skin(h) {
  const [r, g, b] = rgb(h), l = (r + g + b) / 3;
  if (r - g > 100) return 'red skin';            // Guan Yu's red face
  return l > 215 ? 'pale skin' : l > 170 ? '' : l > 130 ? 'tan skin' : 'dark skin';
}
const STYLE = { short: 'short hair', long: 'long hair', bun: 'hair bun', tail: 'ponytail', bald: 'bald' };
const BEARD = { short: 'short beard', goatee: 'goatee', long: 'long beard', spiky: 'thick bushy beard', thin: 'thin mustache, thin goatee',
  mustache: 'mustache', sideburns: 'sideburns', full: 'full beard' };
const HAT = { helmet: 'helmet', band: 'headband', hood: 'hood', topknot: 'topknot', crown: 'golden crown', crown2: 'hair crown', fur: 'fur hat',
  scholar: 'scholar cap', taoist: 'taoist hat', lady: 'hair ornament', pheasant: 'pheasant feather headdress', lion: 'lion helmet',
  feather: 'feather headdress', turban: 'turban', straw: 'straw hat' };
const WPN = { spear: 'spear', glaive: 'guandao', sword: 'sword', halberd: 'halberd', bow: 'bow', hammer: 'war hammer', twin: 'twin swords',
  twinaxe: 'twin axes', staff: 'staff', fan: 'feather fan' };
const ARMOUR = { plain: 'armor', scale: 'scale armor', stripe: 'lamellar armor' };
const MARK = { scar: 'scar on face', mole: 'mole', earring: 'earrings', tattoo: 'face tattoo' };
// a few the sprite cannot say: their legends
const EXTRA = { 張飛: 'wide eyes', 典韋: 'muscular', 許褚: 'muscular', 呂布: 'muscular', 孟獲: 'muscular', 祝融: 'tan skin', 華佗: 'old man', 于吉: 'old man' };

function entry(g) {
  const L = lookFor(g, g.fac && COLOR[g.fac] || '#7a6a5a'), lady = !!L.lady, famous = L.key === g.name;
  const brute = !lady && g.war >= 85 && g.int < 50, scholar = !lady && L.robe;
  const age = g.hidden ? (g.name === 'Jeff' ? 30 : 18) : Math.max(lady ? 18 : 20, Math.min(205 - g.born, g.died - g.born));
  const grey = /white|grey/.test(hairCol(L.hair)) || (L.beard && /white|grey/.test(hairCol(L.beardC)));
  const old = grey || age >= 58 || /old man/.test(EXTRA[g.name] || '');
  const who = lady ? (age >= 50 ? '1girl, old woman' : age >= 38 ? '1girl, middle-aged woman' : age <= 17 ? '1girl, teenage girl' : '1girl, young woman')
    : old ? '1boy, old man' : age >= 38 ? '1boy, middle-aged man' : age <= 19 ? '1boy, teenage boy' : age <= 26 ? '1boy, young man' : '1boy, man';
  const out = [who];
  if (L.fat) out.push(brute ? 'fat, burly' : 'chubby');
  else if (L.thin) out.push('thin');
  else if (brute || /muscular/.test(EXTRA[g.name] || '')) out.push('muscular');
  const s = skin(L.skin); if (s) out.push(s);
  const hc = hairCol(L.hair), covered = ['helmet', 'lion', 'hood', 'turban', 'fur'].includes(L.hat);
  if (L.hairStyle === 'bald' && !L.hat) out.push('bald');
  else if (!covered) out.push(`${hc} hair${STYLE[L.hairStyle] && L.hairStyle !== 'bald' ? ', ' + STYLE[L.hairStyle] : ''}`);
  else out.push(`${hc} hair`);
  if (L.beard) out.push(`${hairCol(L.beardC)} ${BEARD[L.beard]}`);
  if (L.patch) out.push('eyepatch');
  if (MARK[L.mark]) out.push(MARK[L.mark]);
  if (lady) out.push(`${colour(L.body)} hanfu dress`);
  else if (L.robe) out.push(`${colour(L.body)} hanfu robe`);
  else out.push(`${colour(L.body)} ${ARMOUR[L.armor] || 'armor'}`);
  out.push(`${colour(L.trim)} trim`);
  if (L.cape) out.push(`${colour(L.cape)} cape`);
  if (HAT[L.hat]) out.push(L.hat === 'lady' ? `${colour(L.pin || L.hatC)} hairpin` : ['helmet', 'band', 'hood', 'fur', 'turban'].includes(L.hat) && L.hatC ? `${colour(L.hatC)} ${HAT[L.hat]}` : HAT[L.hat]);
  if (WPN[L.wpn]) out.push(WPN[L.wpn]);
  const ex = (EXTRA[g.name] || '').split(', ').filter((w) => w && !out.join(', ').includes(w) && !/old man|muscular/.test(w));
  out.push(...ex);
  out.push('three kingdoms');
  const plain = age >= 38 || old || !!L.beard || L.fat || brute || L.patch || L.mark === 'scar' || L.mark === 'tattoo' || L.mark === 'mole';
  const eyes = lady && g.cha >= 88 ? 'gentle eyes' : g.war >= 90 ? 'fierce eyes' : g.int >= 90 ? 'shrewd eyes' : g.cha >= 88 ? 'gentle eyes' : L.eyes === 'narrow' ? 'narrow eyes' : L.eyes === 'big' ? 'big eyes' : '';
  const brow = L.brow === 'angry' ? 'v-shaped eyebrows' : L.brow === 'thick' ? 'thick eyebrows' : L.brow === 'sad' ? 'worried eyebrows' : '';
  const face = [eyes, brow, L.mark === 'blush' ? 'blush' : '', lady ? 'closed mouth' : ''].filter(Boolean).join(', ');
  return { name: g.name, tags: out.join(', '), face: (plain ? '!' : '') + face, famous };
}

// a romanised id: guanyu, zhugeliang, ... (with the readings js/data/pinyin.js has no need of, as it only spells the
// English names of the generals the simulation writes about)
const PY2 = Object.fromEntries([...`令ling女nü卞bian廙yi繁fan林lin顒yong勛xun頎qi曉xiao顗yi恂xun祥xiang夔kui覬ji阮ruan嵇ji山shan濤tao姬ji夫fu人ren甄zhen模mo風feng
  摯zhi束shu晳xi侃kan逖ti琨kun導dao莧xian光guang默mo祗zhi索suo娘niang銀yin屏ping月yue香xiang練lian育yu淑shu茹ru機ji邵shao駱luo秉bing璜huang覈he
  琪qi瑛ying騄lu協xie伏fu本ben毖bi种chong拂fu岐qi貂diao蟬chan花hua鬘man鄭zheng滕teng堂tang嶠qiao常chang衜dao耽dan戲xi鈞jun鄒zou氏shi`.matchAll(/([^ -])([a-zü]+)/g)].map(([, c, p]) => [c, p]));
function pinyin(n) {
  if (/^[A-Za-z]+$/.test(n)) return n.toLowerCase();
  if (SPECIAL[n]) return SPECIAL[n].toLowerCase().replace(/^lady /, '').replace(/^king /, '').replace(/[^a-z]/g, '');
  const p = [...n].map((ch) => PY[ch] || PY2[ch] || '?').join('');
  return p.includes('?') ? null : p.replace(/ü/g, 'v').replace(/[^a-z]/g, '');
}

// who is in: the famous faces, the ladies, everyone with a biography, the four hidden heroes, and any general with
// a stat of 80 or more (the ones the player will meet, recruit and fight); the rest are left out
const best = (g) => Math.max(g.lead, g.war, g.int, g.pol, g.cha);
const total = (g) => g.lead + g.war + g.int + g.pol + g.cha;
const picks = gens.map((g) => ({ g, e: entry(g) })).filter(({ g, e }) => e.famous || e.tags.startsWith('1girl') || BIO.has(g.name) || g.hidden || best(g) >= 80);
const LADY = (p) => p.e.tags.startsWith('1girl');
// walking chibis (ladies with a biography first among the rest, as so few of them fight): the famous, the hidden heroes, then the best-known biographies by their total, about 80 in all
const chibi = new Set(picks.filter(({ g, e }) => e.famous || g.hidden).map(({ g }) => g.name));
for (const { g } of picks.filter(({ g }) => BIO.has(g.name)).sort((a, b) => total(b.g) + (LADY(b) ? 120 : 0) - total(a.g) - (LADY(a) ? 120 : 0))) { if (chibi.size >= 80) break; chibi.add(g.name); }
const cast = {}, ids = new Set();
picks.forEach(({ g, e }, i) => {
  let id = pinyin(g.name) || 'gen' + i; if (ids.has(id)) { let k = 2; while (ids.has(id + k)) k++; id += k; } ids.add(id);
  const { famous, ...rest } = e;
  cast[id] = { ...rest, chibi: chibi.has(g.name) };
});
fs.mkdirSync(new URL('../art/', import.meta.url), { recursive: true });
fs.writeFileSync(new URL('../art/cast.json', import.meta.url), JSON.stringify(cast, null, 1));
const n = Object.values(cast), c = n.filter((x) => x.chibi).length;
console.log(n.length, 'generals of', gens.length, '-', c, 'chibi,', n.length - c, 'portrait only');
