// 同伴的意見 (隊伍議論)：同伴不再只是跟在後面的數字，他們對你做的事有自己的看法，彼此之間也有好惡。
//
// - 每位同伴有五種看重的事 (仁 義 勇 利 謀，-2 到 3)：名將是手寫的 (關羽重義而傲、呂布重利、諸葛亮重謀與忠……)，
//   其他人依特性的流派與能力推出來。
// - 你做的每件有分量的事都經過 deeds.js 的 bump() (斬俘虜、放俘虜、改投他主、賑災、用計、闖洞窟……)，
//   這裡把它換成「訊號」，看重那件事的人贊成 (好感上升)、看不慣的人反對 (好感下降)；
//   一個贊成一個反對時兩人當場吵起來，由你決定支持誰，這會改變兩人的關係。
// - 同伴兩兩之間有關係值 H.pair (-100 到 100)：史書上的恩怨 (甘寧與凌統、桃園三兄弟) 是起點，
//   並肩打勝仗、營火邊聊天、吵架和你怎麼勸架都會改變它。默契十足的兩人同隊時攻擊上升，不和的兩人則下降。
// - 紮營、在酒館喝酒時同伴會聊天；隊伍選單裡可以和同伴「談心」。
// - AI 口白 (llm.js) 開啟時，台詞由瀏覽器裡的語言模型依人物性格即時說出，談心時可以自由打字；
//   但誰贊成、誰反對、好感怎麼變一律由這裡決定，模型只負責「怎麼說」。沒有 AI 時用寫好的台詞。
import { addBond, bondOf, isSworn } from './bonds.js';
import { traitsOf } from './traits.js';
import { TRAIT } from './data/traits.js';
import { onBump } from './deeds.js';
import { bioOf } from './dex.js';
import { LADIES } from './data/ladies.js';
import * as AI from './llm.js';
import * as Lore from './lore.js';

// 模型跳出角色 (道歉、說自己是 AI) 時改用寫好的台詞
const OOC = /^(對不起|抱歉|作為|我是一個|我無法|我不能)|AI|語言模型|人工智慧/;
const pick = (a) => a[Math.floor(Math.random() * a.length)];
const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
export const AXES = ['ren', 'yi', 'yong', 'li', 'mou'];
export const AXN = { ren: '仁', yi: '義', yong: '勇', li: '利', mou: '謀' };
const AXWHY = { ren: '看重仁德、不忍百姓與降卒受苦', yi: '看重信義、最恨背信棄義', yong: '看重勇武、寧死不退', li: '看重實利、認為亂世先求自保', mou: '看重智謀、凡事要算計周全' };
const AXLIKE = { ren: '仁德', yi: '信義', yong: '勇武', li: '實利', mou: '智謀' };

// ---------------------------------------------------------------- 性格
// 說話的口吻：d 給 AI 看；I 是自稱；pre 是寫好的台詞偶爾加上的開頭
const VOICE = {
  proud: { d: '高傲自負、重義氣，說話簡短而有威嚴', I: '某', pre: ['哼。', ''] },
  rough: { d: '性情暴躁、粗豪直率，自稱「俺」，說話大聲', I: '俺', pre: ['哇呀呀！', '嘿！', ''] },
  calm: { d: '沉穩忠厚、言簡意賅', I: '我', pre: [''] },
  sage: { d: '溫文儒雅、說話有條理，偶爾引用古語', I: '在下', pre: ['', '呵呵，'] },
  cold: { d: '冷傲狂妄、只服強者、看重利害', I: '我', pre: ['哼，', ''] },
  bold: { d: '豪爽灑脫、愛說笑', I: '我', pre: ['哈哈！', ''] },
  sly: { d: '精明圓滑、說話留三分', I: '在下', pre: ['嘿嘿，', ''] },
  gentle: { d: '溫柔但有主見', I: '我', pre: [''] },
  fiery: { d: '剛烈好強、不服輸', I: '我', pre: ['', '哼！'] },
  plain: { d: '樸實直爽', I: '我', pre: [''] },
};
// 名將：[仁, 義, 勇, 利, 謀, 口吻]
const FAMOUS = {
  劉備: [3, 3, 0, -1, 1, 'calm'], 關羽: [1, 3, 3, -2, 0, 'proud'], 張飛: [-1, 3, 3, 0, -2, 'rough'], 趙雲: [2, 3, 2, -2, 1, 'calm'],
  諸葛亮: [2, 3, -1, -1, 3, 'sage'], 龐統: [0, 1, 0, 1, 3, 'sly'], 法正: [-1, 0, 0, 2, 3, 'sly'], 徐庶: [2, 2, 1, -1, 2, 'sage'],
  黃忠: [1, 2, 3, 0, 0, 'fiery'], 馬超: [-1, 1, 3, 1, -1, 'fiery'], 魏延: [-1, 0, 3, 1, 1, 'proud'], 姜維: [1, 2, 2, 0, 2, 'calm'],
  關平: [1, 3, 2, -1, 0, 'calm'], 呂布: [-2, -2, 3, 3, -1, 'cold'], 陳宮: [1, 2, 0, 0, 3, 'sage'], 高順: [1, 3, 2, -1, 0, 'calm'],
  貂蟬: [1, 1, -1, 1, 2, 'gentle'], 董卓: [-3, -2, 1, 3, 0, 'cold'], 曹操: [-1, 0, 1, 3, 3, 'sly'], 典韋: [0, 3, 3, -1, -2, 'rough'],
  許褚: [0, 3, 3, 0, -2, 'rough'], 夏侯惇: [0, 3, 3, 0, 0, 'fiery'], 夏侯淵: [0, 2, 3, 0, 0, 'bold'], 張遼: [1, 2, 3, 0, 2, 'calm'],
  徐晃: [0, 2, 2, 0, 1, 'calm'], 張郃: [0, 1, 2, 1, 2, 'calm'], 龐德: [0, 3, 3, -1, 0, 'fiery'], 郭嘉: [-1, 1, 0, 1, 3, 'bold'],
  荀彧: [2, 3, -1, -1, 3, 'sage'], 賈詡: [-1, -1, -1, 3, 3, 'sly'], 司馬懿: [-1, -1, 0, 3, 3, 'sly'], 曹仁: [0, 2, 2, 0, 1, 'calm'],
  孫策: [0, 2, 3, 0, 1, 'bold'], 孫堅: [0, 2, 3, 0, 0, 'bold'], 孫權: [1, 1, 0, 1, 2, 'calm'], 周瑜: [0, 2, 1, 0, 3, 'proud'],
  魯肅: [2, 3, 0, 0, 2, 'calm'], 呂蒙: [0, 1, 2, 1, 2, 'calm'], 陸遜: [1, 2, 1, 0, 3, 'sage'], 甘寧: [-1, 1, 3, 2, 0, 'bold'],
  凌統: [1, 2, 3, 0, 0, 'fiery'], 太史慈: [1, 3, 3, 0, 0, 'bold'], 黃蓋: [1, 3, 2, -1, 1, 'fiery'], 周泰: [1, 3, 3, -1, -1, 'plain'],
  孫尚香: [1, 1, 3, 0, 0, 'fiery'], 大喬: [2, 1, -1, 0, 1, 'gentle'], 小喬: [2, 1, -1, 0, 1, 'gentle'], 祝融: [0, 1, 3, 1, -1, 'fiery'],
  孟獲: [0, 1, 3, 1, -2, 'rough'], 袁紹: [0, 0, 0, 2, 0, 'proud'], 袁術: [-1, -1, 0, 3, -1, 'proud'], 公孫瓚: [-1, 1, 3, 1, 0, 'proud'],
  華佗: [3, 1, -2, -2, 1, 'sage'], 左慈: [1, 0, -1, -1, 3, 'sly'], 于吉: [2, 0, -2, -1, 2, 'sage'], 張角: [1, -1, 0, 1, 2, 'sage'],
  王允: [1, 2, -1, 0, 2, 'sage'], 程昱: [-1, 2, 0, 1, 3, 'sly'], 劉表: [1, 0, -1, 1, 1, 'sage'], 華雄: [-1, 0, 3, 1, -1, 'cold'],
  顏良: [-1, 1, 3, 1, -2, 'proud'], 文醜: [-1, 1, 3, 1, -2, 'rough'], 馬岱: [1, 2, 2, 0, 1, 'calm'], 蔡琰: [2, 2, -2, -1, 2, 'gentle'],
};
// 流派 → 看重的事
const SCHOOL_AX = { 勇: { yong: 2 }, 騎: { yong: 1 }, 弓: { mou: 1 }, 水: { mou: 1 }, 守: { yi: 1 }, 謀: { mou: 2 }, 火: { mou: 1, ren: -1 }, 仁: { ren: 2, yi: 1 },
  速: { yong: 1 }, 統: { yi: 1 }, 奇: { mou: 1 }, 政: { mou: 1, li: 1 }, 魅: { ren: 1 }, 遊: { li: 1, yong: 1 }, 運: { li: 1 } };
const cache = new Map();
export function persona(g) {
  if (cache.has(g.id)) return cache.get(g.id);
  let v, voice;
  const f = FAMOUS[g.name];
  if (f) { v = { ren: f[0], yi: f[1], yong: f[2], li: f[3], mou: f[4] }; voice = f[5]; }
  else {
    v = { ren: 0, yi: 0, yong: 0, li: 0, mou: 0 };
    for (const t of traitsOf(g)) for (const s of TRAIT[t]?.s || []) for (const [k, n] of Object.entries(SCHOOL_AX[s] || {})) v[k] += n;
    if (g.war >= 80) v.yong++; if (g.int >= 80) v.mou++; if (g.cha >= 78) v.ren++; if (g.pol >= 80) v.li++;
    if ((g.loyalty ?? 70) < 45) { v.li++; v.yi--; }
    // 一點點個人差異 (固定的：同一個人每次都一樣)
    const h = [...g.name].reduce((s, c) => s * 31 + c.charCodeAt(0), 7); v[AXES[h % 5]]++; v[AXES[(h >> 3) % 5]]--;
    for (const k of AXES) v[k] = clamp(v[k], -2, 3);
    const top = AXES.slice().sort((a, b) => v[b] - v[a])[0];
    voice = LADIES.has(g.name) ? (v.yong >= 2 ? 'fiery' : 'gentle') : { yong: g.war >= 85 ? 'rough' : 'bold', mou: v.li > 0 ? 'sly' : 'sage', ren: 'calm', yi: 'calm', li: 'sly' }[top] || 'plain';
  }
  const p = { v, voice, V: VOICE[voice] || VOICE.plain, top: AXES.slice().sort((a, b) => v[b] - v[a]) };
  cache.set(g.id, p); return p;
}
export const valuesText = (g) => { const p = persona(g); return AXES.filter((k) => p.v[k] >= 2).map((k) => AXLIKE[k]).join('、') || '平穩'; };

// ---------------------------------------------------------------- 你做的事 → 訊號
const SIG = {
  cruel: { s: { ren: -2, yi: -1, li: 1 }, d: '下了狠手' },
  ren: { s: { ren: 2, li: -1 }, d: '手下留情、行了善事' },
  turns: { s: { yi: -3, li: 1 }, d: '改投了別的主公' },
  relief: { s: { ren: 1, li: -1 }, d: '出錢出糧救濟百姓' },
  tacs: { s: { mou: 2, yong: -1 }, d: '用計破敵' },
  caves: { s: { yong: 1, li: 1 }, d: '闖進洞窟尋寶' },
  sages: { s: { mou: 1, ren: 1 }, d: '拜訪隱居的名士' },
  flee: { s: { yong: -2, mou: 1 }, d: '臨陣撤退' },
  duel: { s: { yong: 2, ren: -1 }, d: '在陣前擊敗了敵方名將' },
};
// 寫好的台詞：EV[事件][贊成 1 / 反對 -1]，REBUT[事件] 是贊成的人回嘴；{me} 稱呼你、{I} 自稱、{o} 對方
const EV = {
  cruel: { 1: ['斬草除根，省得日後麻煩。', '亂世用重典，{me}做得對。', '對敵人手軟，就是對自己狠心。'],
    [-1]: ['{me}，殺伐太重，會失了民心的。', '殺降不祥，{I}看不下去。', '這樣做，和那些禍亂天下的人有什麼兩樣？'] },
  ren: { 1: ['{me}宅心仁厚，{I}跟著你沒有跟錯人。', '得饒人處且饒人，這才是仁者之風。', '百姓會記住今天的事的。'],
    [-1]: ['放虎歸山，日後必成禍患！', '婦人之仁！今天放了他，明天他就來砍我們。', '好處都讓給別人了，{me}也太大方了。'] },
  turns: { 1: ['良禽擇木而棲，{me}識時務。', '跟著沒前途的主公，才是自尋死路。'],
    [-1]: ['朝秦暮楚，天下人會怎麼看我們？', '背主之事，{I}實在不齒。', '做人要講信義，{me}這回讓{I}失望了。'] },
  relief: { 1: ['開倉濟民，這才是做大事的人。', '{me}這份心，百姓不會忘的。'],
    [-1]: ['白白花掉這麼多錢糧，圖什麼？', '自己的兵都還吃不飽呢。'] },
  tacs: { 1: ['兵不厭詐，妙計！', '以智取勝，事半功倍。', '算無遺策，{I}佩服。'],
    [-1]: ['靠這種手段贏，{I}心裡不痛快。', '堂堂正正打一場不好嗎？'] },
  caves: { 1: ['富貴險中求，痛快！', '這一趟收穫不小啊。'], [-1]: ['為了點財寶冒這種險，值得嗎？', '這一步走得太險了，{me}三思啊。'] },
  sages: { 1: ['求賢若渴，{me}有明君之風。', '聽高人一席話，勝讀十年書。'], [-1]: ['跟那些隱士談來談去，能談出天下來嗎？'] },
  flee: { 1: ['留得青山在，不怕沒柴燒。', '退得好，硬拼只會白白送死。'], [-1]: ['怎麼能退！大丈夫寧死不退！', '畏首畏尾，成何大事？', '{I}還沒打夠呢，怎麼就撤了！'] },
  duel: { 1: ['痛快！跟著{me}打仗就是過癮！', '好！這才是男兒本色！', '狹路相逢勇者勝，幹得好！'], [-1]: ['一味逞強，總有一天會吃大虧。', '{me}是一軍之主，何必親自冒險。'] },
};
const REBUT = {
  cruel: ['{o}，婦人之仁！亂世不狠，何以立足？', '{o}，你太天真了，留著他就是留著禍根。'],
  ren: ['{o}，殺人容易，收服人心難哪。', '{o}，得人心者得天下。'],
  turns: ['{o}，跟錯了人才是真的對不起自己。', '{o}，你不懂，這叫識時務。'],
  relief: ['{o}，百姓是根本，根本都沒了還打什麼天下？'],
  tacs: ['{o}有所不知，不戰而屈人之兵，善之善者也。', '{o}，能少死幾個弟兄，有什麼不好？'],
  caves: ['{o}，膽子這麼小，還打什麼天下？'],
  sages: ['{o}，打天下光靠刀不夠，還要靠人才。'],
  flee: ['{o}，打不過還硬拼，那叫送死。', '{o}，凡事要看長遠。'],
  duel: ['{o}，打仗哪有不流血的？', '{o}，膽子這麼小，還打什麼天下？'],
};
// 兩兩關係的起點：史書與演義上的恩怨
const HIST = [['甘寧', '凌統', -60], ['張飛', '呂布', -45], ['關羽', '呂布', -40], ['曹操', '呂布', -30], ['關羽', '呂蒙', -60], ['馬超', '曹操', -70], ['劉備', '呂布', -30], ['周瑜', '諸葛亮', -30],
  ['諸葛亮', '魏延', -35], ['關羽', '黃忠', -10], ['關羽', '張飛', 70], ['劉備', '關羽', 70], ['劉備', '張飛', 70], ['孫策', '周瑜', 70], ['曹操', '典韋', 45],
  ['曹操', '許褚', 45], ['呂布', '陳宮', 15], ['呂布', '高順', 30], ['孫策', '太史慈', 30], ['大喬', '小喬', 70], ['甘寧', '呂蒙', 30], ['夏侯惇', '夏侯淵', 60]];
export const histOf = (x, y) => HIST.find(([p, q]) => (p === x.name && q === y.name) || (p === y.name && q === x.name))?.[2] ?? null;
export const dist = (a, b) => AXES.reduce((s, k) => s + Math.abs(a.v[k] - b.v[k]), 0);

// 議論多寡 (設定)：多 / 少 / 關
const FREQ_KEY = 'sanguo-heroes-voices';
export const FREQ = { many: { n: '多', th: 2, camp: 0.85 }, few: { n: '少', th: 4, camp: 0.4 }, off: { n: '關', th: 99, camp: 0 } };
const freq = () => { try { return FREQ[localStorage.getItem(FREQ_KEY)] ? localStorage.getItem(FREQ_KEY) : 'many'; } catch (e) { return 'many'; } };

export class Voices {
  constructor(game) {
    this.g = game; this.pending = null; this.busy = false;
    onBump((k, n) => this.note(k, n));
  }
  get H() { return this.g.H; }
  get G() { return this.g.G; }
  get me() { return this.g.me; }
  on() { return !!this.H && freq() !== 'off' && !this.g.auto?.on; }
  // ---------------------------------------------------------------- 兩兩關係
  pairKey(a, b) { return a < b ? `${a},${b}` : `${b},${a}`; }
  pair(a, b) {
    const H = this.H, k = this.pairKey(a, b); H.pair ||= {};
    if (H.pair[k] == null) {
      const x = this.G.gens[a], y = this.G.gens[b], h = HIST.find(([p, q]) => (p === x.name && q === y.name) || (p === y.name && q === x.name));
      H.pair[k] = h ? h[2] : clamp(Math.round((7 - dist(persona(x), persona(y))) * 3), -20, 20);
    }
    return H.pair[k];
  }
  addPair(a, b, n) { const k = this.pairKey(a, b); this.pair(a, b); this.H.pair[k] = clamp(this.H.pair[k] + n, -100, 100); }
  pairs() { const P = this.H.party, out = []; for (let i = 0; i < P.length; i++) for (let j = i + 1; j < P.length; j++) out.push([P[i], P[j], this.pair(P[i], P[j])]); return out; }
  pairWord(v) { return v >= 60 ? '默契十足' : v >= 30 ? '交情不錯' : v > -15 ? '普通' : v > -40 ? '有些不和' : '水火不容'; }
  // 戰鬥：默契十足的兩人讓全隊攻擊上升，水火不容的兩人讓全隊攻擊下降 (bonds.js 的 battleMods 呼叫)
  mods() {
    if (!this.H || this.H.party.length < 2) return null;
    const ps = this.pairs().sort((a, b) => b[2] - a[2]), o = { atk: 1, lines: [] }, n = (id) => this.G.gens[id].name;
    const best = ps[0], worst = ps[ps.length - 1];
    if (best[2] >= 60) { o.atk *= 1.05; o.lines.push(`${n(best[0])}與${n(best[1])}默契十足（攻擊上升）`); }
    if (worst[2] <= -40) { o.atk *= 0.95; o.lines.push(`${n(worst[0])}與${n(worst[1])}互相看不順眼（攻擊下降）`); }
    return o.lines.length ? o : null;
  }
  // ---------------------------------------------------------------- 你做的事
  note(k, n = 1) {
    const S = SIG[k]; if (!S || !this.H || !this.H.party.length) return;
    const P = this.pending ||= { s: {}, k: {}, keys: [], mark: (this.H.deeds || []).at(-1) || null };
    P.k[k] = (P.k[k] || 0) + Math.min(2, n);
    for (const [a, w] of Object.entries(S.s)) P.s[a] = (P.s[a] || 0) + w * Math.min(2, n);
    if (!P.keys.includes(k)) P.keys.push(k);
  }
  // 打完一仗 (actions.js fight0 呼叫)：並肩打勝仗拉近彼此；撤退、斬殺名將也有人有話說
  afterFight(out, foes, o = {}) {
    if (!this.H || o.drill) return;
    if (out.result === 'win') for (const [a, b] of this.pairs()) if (this.pair(a, b) < 70) this.addPair(a, b, 1);
    if (out.result === 'flee') this.note('flee');
    if (out.result === 'win' && foes.some((u) => u.gid != null) && Math.random() < 0.35) this.note('duel');
  }
  // 安全的時候 (沒有對話框、不在戰鬥) 才說出來 (main.js 每半秒呼叫)
  async flush() {
    if (!this.pending || this.busy || this.g.ui.busy || this.g.locked) return;
    const P = this.pending; this.pending = null;
    if (!this.on() || !this.H.party.length) return;
    this.busy = true;
    try { await this.react(P); } catch (e) { console.error(e); } finally { this.busy = false; }
  }
  ctxOf(P) {
    const D = this.H.deeds || [], i = P.mark ? D.indexOf(P.mark) : -1, fresh = D.slice(i + 1).map((d) => d.t).filter(Boolean);
    return fresh.length ? fresh.slice(-2).join('，又') : P.keys.map((k) => SIG[k].d).join('，又');
  }
  // 每位同伴對這件事的看法
  scores(P) {
    return this.H.party.map((id) => { const g = this.G.gens[id], p = persona(g); let s = 0;
      for (const [a, w] of Object.entries(P.s)) s += p.v[a] * w;
      // 為了哪件事說話：和整體看法同方向、分量最重的那件
      let key = P.keys[0], kb = -1;
      for (const k of P.keys) { let c = 0; for (const [a, w] of Object.entries(SIG[k].s)) c += p.v[a] * w * P.k[k]; if (Math.sign(c) === Math.sign(s) && Math.abs(c) > kb) { kb = Math.abs(c); key = k; } }
      // 說出來的理由：自己看重 (值為正) 而且和看法同方向的那一項
      let why = p.top[0], wb = 0; for (const [a, w] of Object.entries(SIG[key].s)) { const c = p.v[a] * w; if (p.v[a] > 0 && Math.sign(c) === Math.sign(s) && Math.abs(c) > wb) { wb = Math.abs(c); why = a; } }
      return { g, p, s, why, key };
    }).filter((r) => r.g && r.g.status !== 'dead');
  }
  async react(P) {
    const th = FREQ[freq()].th, ctx = this.ctxOf(P);
    const rs = this.scores(P).filter((r) => Math.abs(r.s) >= th).sort((a, b) => Math.abs(b.s) - Math.abs(a.s));
    if (!rs.length) return;
    const pro = rs.find((r) => r.s > 0), con = rs.find((r) => r.s < 0);
    if (pro && con) return this.argue(pro, con, ctx);
    for (const r of rs.slice(0, 2)) {
      const sign = r.s > 0 ? 1 : -1, d = sign * clamp(Math.round(Math.abs(r.s) / 1.5), 2, 5) * (sign < 0 && isSworn(this.H, r.g.id) ? 0.5 : 1);
      await this.speak(r.g, this.line(r, sign), this.reactPrompt(r, sign, ctx));
      addBond(this.g, r.g.id, Math.round(d)); this.log(`${this.me.name}${ctx}，${r.g.name}${sign > 0 ? '贊成' : '反對'}`);
      this.g.ui.toast(`${r.g.name}的好感 ${d > 0 ? '▲' : '▼'}${Math.abs(Math.round(d))}`, 2200);
    }
  }
  // 吵架：反對的先開口，贊成的回嘴，你決定支持誰
  async argue(pro, con, ctx) {
    const ui = this.g.ui, me = this.me;
    const l1 = await this.speak(con.g, this.line(con, -1), this.reactPrompt(con, -1, ctx));
    await this.speak(pro.g, this.rebut(pro, con.g), this.rebutPrompt(pro, con.g, ctx, l1));
    const c = await ui.ask(`${con.g.name}和${pro.g.name}為了這件事爭了起來。\n你怎麼說？`, [
      { k: 'pro', n: `支持${pro.g.name}`, d: `${pro.g.name}的好感上升，${con.g.name}的好感下降` },
      { k: 'con', n: `支持${con.g.name}`, d: `${con.g.name}的好感上升，${pro.g.name}的好感下降` },
      { k: 'calm', n: '「都別吵了。」', d: `打圓場：魅力 ${me.cha}，越高越容易讓兩人和好` }]);
    const A = pro.g, B = con.g;
    if (c === 'pro' || c === 'con') {
      const win = c === 'pro' ? A : B, lose = c === 'pro' ? B : A;
      addBond(this.g, win.id, 5); addBond(this.g, lose.id, -5); this.addPair(A.id, B.id, -6);
      await this.speak(lose, pick([`……哼，既然{me}這麼說。`, '……{I}知道了。', '罷了。']).replace('{me}', this.call(lose)).replace('{I}', persona(lose).V.I),
        this.simplePrompt(lose, `${me.name}在爭論中支持了${win.name}，沒有支持你。你有點不服氣，但還是接受了。`));
      ui.toast(`${win.name}的好感 ▲5　${lose.name}的好感 ▼5<br><small>${A.name}與${B.name}的關係變差了</small>`, 3200);
      this.log(`${ctx}，${A.name}和${B.name}起了爭執，${me.name}站在${win.name}這邊`);
    } else {
      const ok = Math.random() < clamp((me.cha - 30) / 70, 0.15, 0.95);
      if (ok) { addBond(this.g, A.id, 1); addBond(this.g, B.id, 1); this.addPair(A.id, B.id, 4); }
      else this.addPair(A.id, B.id, -3);
      await this.speak(ok ? A : B, ok ? '好吧，就聽{me}的，大家都是為了隊伍好。'.replace('{me}', this.call(A)) : '……話不投機半句多。',
        this.simplePrompt(ok ? A : B, ok ? `${me.name}出來打圓場，你決定和${B.name}和好。` : `${me.name}出來打圓場，但你還是不服${A.name}。`));
      ui.toast(ok ? `兩人和好了<br><small>${A.name}與${B.name}的關係變好了</small>` : `勸不住……<br><small>${A.name}與${B.name}的關係變差了</small>`, 3000);
      this.log(`${ctx}，${A.name}和${B.name}起了爭執，${me.name}出面勸架${ok ? '，兩人和好' : '，沒有用'}`);
    }
  }
  // ---------------------------------------------------------------- 營火與酒館的閒聊
  async campfire(where = 'camp') {
    if (!this.on() || this.busy || Math.random() > FREQ[freq()].camp) return;
    const P = this.H.party.filter((id) => this.G.gens[id]?.status !== 'dead'); if (!P.length) return;
    this.busy = true;
    try {
      if (P.length === 1) return await this.solo(this.G.gens[P[0]], where);
      // 史書上的恩怨優先，其次是看法最不合或最合的兩人
      const ps = this.pairs().map(([a, b, v]) => ({ a: this.G.gens[a], b: this.G.gens[b], v, d: dist(persona(this.G.gens[a]), persona(this.G.gens[b])) }));
      const hist = ps.filter((p) => Math.abs(p.v) >= 45 && HIST.some(([x, y]) => [x, y].includes(p.a.name) && [x, y].includes(p.b.name)));
      const r = Math.random();
      if (hist.length && r < 0.5) { const p = pick(hist); return p.v < 0 ? await this.feud(p.a, p.b, where) : await this.warm(p.a, p.b, where); }
      const far = ps.sort((x, y) => y.d - x.d)[0];
      if (far.d >= 6 && r < 0.75) return await this.debate(far.a, far.b, where);
      const p = pick(ps);
      return Math.random() < 0.5 ? await this.boast(p.a, p.b, where) : await this.warm(p.a, p.b, where);
    } catch (e) { console.error(e); } finally { this.busy = false; }
  }
  scene(where) { return where === 'tavern' ? '在酒館裡喝酒' : '夜裡圍著營火休息'; }
  // 看法不合的兩人辯起來：仁與利、勇與謀……
  async debate(a, b, where) {
    const pa = persona(a), pb = persona(b);
    let ax = AXES[0], gap = -1; for (const k of AXES) { const d = pa.v[k] - pb.v[k]; if (Math.abs(d) > gap) { gap = Math.abs(d); ax = k; } }
    const hi = pa.v[ax] >= pb.v[ax] ? a : b, lo = hi === a ? b : a, plo = persona(lo), alt = plo.top[0] === ax ? plo.top[1] : plo.top[0];
    const TOPIC = { ren: '亂世之中該不該講仁義', yi: '跟錯了主公該不該另投明主', yong: '打仗靠的是勇還是謀', li: '打天下該不該先顧自己的好處', mou: '打仗靠的是勇還是謀' }[ax];
    await this.speak(hi, this.fill(pick({ ren: ['亂世更要講仁義，不然和禽獸有什麼分別？', '打天下為的是百姓，不是為了殺人。'], yi: ['人無信不立，跟了誰就要跟到底。', '一諾千金，說出口的話就要做到。'], yong: ['兩軍相逢，靠的是一股血氣！', '{I}只信手上這把兵器。'], li: ['說什麼大道理，活下去才是真的。', '天下熙熙，皆為利來，誰不是這樣？'], mou: ['匹夫之勇不足為恃，打仗要靠腦子。', '上兵伐謀，能不打就不打。'] }[ax]), hi),
      this.simplePrompt(hi, `大家${this.scene(where)}，聊到「${TOPIC}」。你${AXWHY[ax]}，說出你的主張。`));
    const l2 = this.fill(pick({ ren: ['仁義能當飯吃嗎？', '你對敵人仁慈，敵人可不會對你仁慈。'], yi: ['良禽擇木而棲，有什麼不對？', '跟著昏主一起死，那叫愚忠。'], yong: ['光有血氣，只會白白送死。', '一勇之夫，敵一人者也。'], li: ['只顧自己，誰還肯跟著你？', '眼裡只有好處的人，最靠不住。'], mou: ['算來算去，仗都打完了。', '想太多，刀都不知道怎麼揮了。'] }[ax]), lo);
    await this.speak(lo, `${hi.name}，${l2}`, this.simplePrompt(lo, `大家${this.scene(where)}，${hi.name}主張「${TOPIC}」時說的話你不以為然。你比較${AXWHY[alt]}，反駁他一句。`));
    const c = await this.g.ui.ask(`${hi.name}和${lo.name}爭論「${TOPIC}」。\n你覺得呢？`, [
      { k: 'hi', n: `站在${hi.name}這邊` }, { k: 'lo', n: `站在${lo.name}這邊` }, { k: 'mid', n: '「各有各的道理。」' }]);
    if (c === 'hi' || c === 'lo') { const w = c === 'hi' ? hi : lo, l = w === hi ? lo : hi; addBond(this.g, w.id, 3); addBond(this.g, l.id, -2); this.addPair(a.id, b.id, -3);
      this.g.ui.toast(`${w.name}的好感 ▲3　${l.name}的好感 ▼2`, 2600); }
    else { this.addPair(a.id, b.id, 2); this.g.ui.toast(`${a.name}與${b.name}各退一步`, 2200); }
    this.log(`${this.scene(where)}時，${hi.name}和${lo.name}爭論「${TOPIC}」`);
  }
  // 比武藝：武力高的那位得意，另一位不服或佩服
  async boast(a, b, where) {
    const hi = a.war >= b.war ? a : b, lo = hi === a ? b : a, phi = persona(hi);
    await this.speak(hi, this.fill(pick(['論武藝，這隊裡誰是{I}的對手？', '改天找個空地，大家比劃比劃？', '今天那一仗，{I}一個人就砍翻了一片。']), hi),
      this.simplePrompt(hi, `大家${this.scene(where)}。你的武力 ${hi.war}，比${lo.name}的 ${lo.war} 高，你忍不住炫耀一下自己的武藝。`));
    const proud = persona(lo).v.yong >= 2;
    await this.speak(lo, proud ? `${hi.name}，別得意，下次${persona(lo).V.I}一定贏你！` : `${hi.name}的武藝，${persona(lo).V.I}確實佩服。`,
      this.simplePrompt(lo, `${hi.name}在${this.scene(where)}時炫耀武藝。你的武力 ${lo.war}，比不上他；${proud ? '但你好勝不服輸，回他一句' : '你真心佩服他，回他一句'}。`));
    this.addPair(a.id, b.id, proud ? 1 : 3);
    this.log(`${this.scene(where)}時，${hi.name}和${lo.name}比起了武藝`);
  }
  // 交情好的兩人：聊家鄉、聊往事
  async warm(a, b, where) {
    const home = this.G.cities[a.home]?.name;
    const recent = (this.H.voiceLog || []).at(-1);
    await this.speak(a, home ? `不知道${home}的老家，現在怎麼樣了……` : '這一路走來，真是不容易啊。',
      this.simplePrompt(a, `大家${this.scene(where)}，你和${b.name}交情不錯。${home ? `你想起了家鄉${home}，` : ''}${recent ? `也想起最近的事：${recent.t}。` : ''}對${b.name}說一句心裡話。`));
    await this.speak(b, `${a.name}，等天下太平了，我們一起回去看看。`, this.simplePrompt(b, `${a.name}${this.scene(where)}時跟你說起心事，你溫暖地回他一句。`));
    this.addPair(a.id, b.id, 4); addBond(this.g, a.id, 1); addBond(this.g, b.id, 1);
    this.g.ui.toast(`${a.name}與${b.name}的交情更深了`, 2200);
    this.log(`${this.scene(where)}時，${a.name}和${b.name}聊起了往事`);
  }
  // 宿怨：史書上的仇人同在一隊
  async feud(a, b, where) {
    await this.speak(a, `${b.name}，你我之間的帳，{I}可沒忘。`.replace('{I}', persona(a).V.I), this.simplePrompt(a, `你和${b.name}是史書上有名的冤家，現在卻同在${this.me.name}的隊伍裡。${this.scene(where)}時你忍不住挖苦他。`));
    await this.speak(b, `要打就來，${persona(b).V.I}奉陪到底！`, this.simplePrompt(b, `${a.name}是你的冤家，他剛才挖苦了你，你不甘示弱地回嘴。`));
    const c = await this.g.ui.ask(`${a.name}和${b.name}眼看就要動手了。`, [{ k: 'stop', n: '「同在一隊，就是兄弟！」', d: '試著化解兩人的舊怨（看魅力）' }, { k: 'let', n: '讓他們打一場出氣', d: '兩人好感不變，但會掛彩' }]);
    if (c === 'stop') { const ok = Math.random() < clamp((this.me.cha - 40) / 60, 0.1, 0.9); this.addPair(a.id, b.id, ok ? 12 : -3); this.g.ui.toast(ok ? `${a.name}與${b.name}的舊怨淡了一些` : '兩人都不肯讓步……', 2800); }
    else { for (const x of [a, b]) { const r = this.H.rec[x.id]; if (r) r.sol = Math.max(1, Math.round(r.sol * 0.85)); } this.addPair(a.id, b.id, 6); this.g.ui.toast('兩人打得鼻青臉腫，倒是出了一口氣（兵力 -15%）', 3000); }
    this.log(`${a.name}和${b.name}舊怨難消，差點動手`);
  }
  async solo(x, where) {
    const b = bondOf(this.H, x.id);
    await this.speak(x, b >= 60 ? '有{me}在，{I}心裡踏實。'.replace('{me}', this.call(x)).replace('{I}', persona(x).V.I) : '這天下，什麼時候才能太平呢……',
      this.simplePrompt(x, `你和${this.me.name}兩人${this.scene(where)}，隨口聊了一句。`));
    addBond(this.g, x.id, 1);
  }
  // ---------------------------------------------------------------- 談心
  async chat(x) {
    const ui = this.g.ui, me = this.me, H = this.H;
    if (H.chatDay?.[x.id] !== H.days) { (H.chatDay ||= {})[x.id] = H.days; addBond(this.g, x.id, 2); }
    if (AI.ready()) return this.freeChat(x);
    for (;;) {
      const k = await ui.choose([{ k: 'how', n: '「近來可好？」' }, { k: 'me', n: '「你覺得我這個人怎麼樣？」' }, { k: 'mates', n: '「你覺得隊裡的人怎麼樣？」' }, { k: 'next', n: '「接下來該怎麼走？」' }, { k: 'val', n: '「你最看重什麼？」' },
        { k: null, n: '「沒事了。」' }], { title: `和${x.name}談心　好感 ${bondOf(H, x.id)}`, cls: 'small' });
      if (!k) return;
      await ui.say(x.name, this.answer(x, k), this.g.lookOf(x));
    }
  }
  answer(x, k) {
    const H = this.H, p = persona(x), b = bondOf(H, x.id), I = p.V.I, me = this.call(x);
    if (k === 'how') return b >= 80 ? `跟著${me}，${I}每天都覺得有奔頭。` : b >= 40 ? `還過得去。只要${me}不嫌棄，${I}會一直跟著。` : `……還行吧。`;
    if (k === 'next') { const [m, n] = Lore.advice(this.g, x, p); return m ? `依${I}看，${m.t}。${m.why}。${n ? `不然的話，${n.t}也行。` : ''}` : `${I}聽${me}的。`; }
    if (k === 'val') return `${I}最看重的是${valuesText(x)}。${p.v.ren <= -1 ? '仁義那一套，' + I + '不怎麼信。' : ''}${p.v.yi >= 2 ? '最恨的是背信棄義的小人。' : ''}`;
    if (k === 'me') {
      const st = H.st, likes = (st.ren || 0) * p.v.ren - (st.cruel || 0) * p.v.ren * 1 - (st.turns || 0) * p.v.yi * 2 + (st.tacs || 0) / 10 * p.v.mou;
      return likes > 3 ? `${me}的作為，${I}都看在眼裡，佩服！` : likes < -3 ? `恕${I}直言，${me}有些事做得${p.v.ren > 0 && st.cruel ? '太狠了' : p.v.yi > 0 && st.turns ? '不夠厚道' : '不太妥當'}。` : `${me}是個有本事的人，${I}還在看。`;
    }
    const mates = H.party.filter((id) => id !== x.id).map((id) => { const v = this.pair(x.id, id), n = this.G.gens[id].name; return v >= 60 ? `${n}是${I}的好兄弟。` : v >= 30 ? `${n}這人不錯。` : v <= -40 ? `${n}？哼，${I}跟他合不來。` : v < -15 ? `${n}嘛……有點看不慣。` : `${n}還行。`; });
    return mates.length ? mates.join('') : `隊裡就${I}們兩個，有什麼好說的。`;
  }
  // AI 開啟：自由打字聊天
  async freeChat(x) {
    const ui = this.g.ui, look = this.g.lookOf(x), msgs = [];
    const box = document.createElement('div'); box.className = 'panel vchat';
    box.innerHTML = `<div class="p-head"><b>和${x.name}談心　<small>好感 ${bondOf(this.H, x.id)}・AI 口白</small></b><span class="p-x">✕</span></div><div class="p-body"><div class="vc-log"></div></div>
      <form class="vc-form"><input maxlength="80" placeholder="想對${x.name}說什麼？（Enter 送出，Esc 離開）"><button>說</button></form>`;
    ui.layer.appendChild(box);
    const log = box.querySelector('.vc-log'), input = box.querySelector('input'), form = box.querySelector('form');
    const add = (who, t) => { const d = document.createElement('div'); d.className = 'vc-' + who; d.innerHTML = who === 'x' ? `${ui.portrait(look)}<span></span>` : '<span></span>'; d.querySelector('span').textContent = t; log.appendChild(d); log.scrollTop = log.scrollHeight; return d.querySelector('span'); };
    add('x', this.fill(pick(['{me}，找{I}有什麼事？', '坐吧，{me}。', '{me}想聊什麼？']), x));
    let busy = false;
    return new Promise((res) => {
      const close = () => { ui.pop(h); box.remove(); AI.stop(); res(); };
      const h = (k) => { if (k === 'back' && !busy) close(); };
      ui.push(h); box.querySelector('.p-x').onclick = close; setTimeout(() => input.focus(), 50);
      form.onsubmit = async (e) => {
        e.preventDefault(); const q = input.value.trim(); if (!q || busy) return; input.value = ''; add('me', q); busy = true; input.disabled = true;
        const span = add('x', '……'); msgs.push({ role: 'user', content: q });
        const B = Lore.brief(this.g, this, x, q, persona(x), bioOf);
        const sys = this.personaPrompt(x) + `\n\n【現在的情況】（這是這個遊戲裡的天下，和史書不一樣，一切以這裡為準）\n${B.facts}\n` +
          (B.analysis ? '' : `最近隊伍裡發生的事：${(this.H.voiceLog || []).slice(-3).map((l) => l.t).join('；') || '沒什麼特別的'}。\n` +
          `隊裡的其他人：${this.H.party.filter((id) => id !== x.id).map((id) => `${this.G.gens[id].name}（你覺得${this.pairWord(this.pair(x.id, id))}）`).join('、') || '沒有'}。\n`) +
          (B.plan ? `\n${B.plan}\n回答時就照這個看法或主張說，用你自己的口吻，不要另外編別的。\n` : '') +
          `\n現在${this.me.name}找你談心。用${x.name}的身分和口吻、用繁體中文回答，每次 1 到 3 句，不要旁白或動作描寫，不要提到你是 AI。` +
          '提到地名、人名、數字時只能用上面資料裡有的；資料裡沒有的事，就說你不清楚，不要編造。';
        // 問到局勢或計畫時不帶舊對話 (小模型會被舊話帶偏)；閒聊才帶最近幾句
        const hist = B.analysis ? msgs.slice(-1) : msgs.slice(-6);
        const t = await AI.chat([{ role: 'system', content: sys }, ...hist], { onText: (s) => { span.textContent = AI.tidy(s, x.name) || '……'; log.scrollTop = log.scrollHeight; }, maxTokens: 130, temperature: B.analysis ? 0.4 : 0.7 });
        const cut = (v) => (v.match(/[^。！？]+[。！？]?/g) || [v]).slice(0, 3).join(''), ans = t && !OOC.test(AI.tidy(t, x.name)) ? cut(AI.tidy(t, x.name)) || '……' : '……（他想了想，沒有回答）';
        span.textContent = ans; msgs.push({ role: 'assistant', content: ans }); busy = false; input.disabled = false; input.focus();
      };
    });
  }
  // ---------------------------------------------------------------- 說話：AI 開著就用 AI，不然用寫好的台詞
  call(x) { return isSworn(this.H, x.id) ? (x.born < this.me.born ? '賢弟' : '兄長') : this.g.isLord() ? '主公' : bondOf(this.H, x.id) >= 60 ? this.me.name : this.me.name + '大人'; }
  fill(t, x, o) { const p = persona(x); return t.replace(/\{me\}/g, this.call(x)).replace(/\{I\}/g, p.V.I).replace(/\{o\}/g, o ? o.name : ''); }
  line(r, sign) { const p = r.p, base = pick(EV[r.key][sign]), pre = sign < 0 || Math.random() < 0.5 ? pick(p.V.pre) : ''; return pre + this.fill(base, r.g); }
  rebut(pro, o) { return this.fill(pick(REBUT[pro.key]), pro.g, o); }
  personaPrompt(x) {
    const b = bioOf(this.G, x), p = persona(x), bond = bondOf(this.H, x.id), me = this.me;
    const tier = bond >= 80 ? '非常信任' : bond >= 50 ? '信任' : bond >= 20 ? '還在觀察' : '不太服氣';
    return `你是三國時代的${x.name}${b.zi ? `（字${b.zi}）` : ''}。${b.t}\n個性：${p.V.d}，自稱「${p.V.I}」。你${AXWHY[p.top[0]]}${p.v[p.top[1]] >= 1 ? `，也${AXWHY[p.top[1]]}` : ''}。\n` +
      `你現在跟隨${me.name}闖蕩天下（你稱呼他「${this.call(x)}」），對他${tier}（好感 ${bond}/100）${isSworn(this.H, x.id) ? '，你們是結義兄弟' : ''}。`;
  }
  ask1(x, situation) { return [{ role: 'system', content: this.personaPrompt(x) }, { role: 'user', content: `${situation}\n請用${x.name}的口吻說一句話（15 到 40 個字）。只輸出這句話，用繁體中文，不要加名字、引號、旁白或動作描寫。` }]; }
  reactPrompt(r, sign, ctx) { return this.ask1(r.g, `剛才${this.me.name}${ctx}。你${sign > 0 ? '很贊同' : '很不以為然'}，因為你${AXWHY[r.why]}。對${this.call(r.g)}說出你的看法。`); }
  rebutPrompt(pro, o, ctx, said) { return this.ask1(pro.g, `剛才${this.me.name}${ctx}。${o.name}反對，說：「${said}」。你贊成${this.me.name}的做法，因為你${AXWHY[pro.why]}。反駁${o.name}。`); }
  simplePrompt(x, situation) { return this.ask1(x, situation); }
  // 一句話：對話框先出現，AI 邊想邊打字；沒有 AI (或太久沒回應) 就用寫好的台詞
  async speak(x, fallback, msgs) {
    const ui = this.g.ui, look = this.g.lookOf(x);
    if (!AI.ready() || !msgs) { await ui.say(x.name, fallback, look); return fallback; }
    let text = '', done = false, el = null, box = null, closed = null;
    const shown = new Promise((res) => {
      box = document.createElement('div'); box.className = 'talk vtalk';
      box.innerHTML = `${ui.portrait(look)}<div class="t-body"><div class="t-name">${x.name}<small class="v-ai">AI</small></div><div class="t-text"><span class="v-wait">……</span></div><i class="t-more">▼</i></div>`;
      ui.layer.appendChild(box); el = box.querySelector('.t-text');
      const h = (k) => { if (k !== 'ok' && k !== 'back') return; if (!done) { AI.stop(); return; } ui.pop(h); box.remove(); res(); };
      box.onclick = () => h('ok'); ui.push(h); closed = res;
    });
    const t = await AI.chat(msgs, { onText: (s) => { const c = AI.tidy(s, x.name); if (c) el.textContent = c; }, maxTokens: 80 });
    text = (t && AI.tidy(t, x.name)) || fallback; if (OOC.test(text)) text = fallback; if (text.length > 70) text = text.slice(0, 70) + '……';
    el.textContent = text; done = true; box.classList.add('done');
    await shown; return text;
  }
  log(t) { const L = this.H.voiceLog ||= []; L.push({ y: this.G.year, m: this.G.month, t }); if (L.length > 30) L.shift(); }
  // ---------------------------------------------------------------- 人物面板：隊伍裡的關係
  pairsHTML() {
    if (!this.H || this.H.party.length < 2) return '';
    const rows = this.pairs().sort((a, b) => b[2] - a[2]).map(([a, b, v]) => `<div class="rf"><b>${this.G.gens[a].name}・${this.G.gens[b].name}</b><span>${this.pairWord(v)}</span><span>${v}</span></div>`).join('');
    const vals = this.H.party.map((id) => { const x = this.G.gens[id]; return `<div class="rf"><b>${x.name}</b><span>看重${valuesText(x)}</span><span>${AXES.map((k) => AXN[k] + persona(x).v[k]).join(' ')}</span></div>`; }).join('');
    return `<h4>隊伍裡的關係（默契十足時全隊攻擊上升，水火不容時下降）</h4>${rows}<h4>同伴看重的事（你的作為合他心意，好感就上升）</h4>${vals}`;
  }
  // ---------------------------------------------------------------- 設定
  async settings() {
    const ui = this.g.ui, L = AI.LLM, gpu = await AI.webgpu();
    for (;;) {
      const st = L.state === 'ready' ? `開（${L.model}）` : L.state === 'loading' ? `載入中 ${Math.round(L.progress * 100)}%` : '關';
      const k = await ui.choose([
        { k: 'freq', n: `同伴議論：${FREQ[freq()].n}`, d: '同伴對你的作為發表意見、彼此爭論、營火邊聊天的頻率' },
        ...AI.MODELS.map((m) => ({ k: m.id, n: `AI 口白：${m.n}　${m.size}`, sub: L.model === m.id && L.state === 'ready' ? '使用中' : '', off: !gpu || L.state === 'loading',
          d: gpu ? `在你的瀏覽器裡跑語言模型（${m.id}），同伴會依自己的性格即時說話，談心時可以自由打字。${m.d}。第一次要下載 ${m.size}，之後存在瀏覽器裡。不需要帳號，也不會上傳存檔。` : '這個瀏覽器不支援 WebGPU（請用電腦版 Chrome 或 Edge），只能用寫好的台詞。' })),
        { k: 'offai', n: 'AI 口白：關閉', off: L.state !== 'ready', d: '改回寫好的台詞，並釋放顯示卡記憶體' },
        { k: null, n: '返回' }], { title: `同伴與 AI 口白　（AI：${st}）`, cls: 'wide' });
      if (!k) return;
      if (k === 'freq') { const ks = Object.keys(FREQ), nx = ks[(ks.indexOf(freq()) + 1) % ks.length]; try { localStorage.setItem(FREQ_KEY, nx); } catch (e) { /* */ } continue; }
      if (k === 'offai') { AI.unload(); ui.toast('AI 口白已關閉'); continue; }
      this.loadAI(k); ui.toast('開始載入 AI 模型，載好之前照常遊玩。', 3000); return;
    }
  }
  loadAI(id) {
    let bar = document.getElementById('aibar');
    if (!bar) { bar = document.createElement('div'); bar.id = 'aibar'; document.body.appendChild(bar); }
    const upd = (L) => {
      if (L.state === 'loading') bar.innerHTML = `AI 口白載入中 ${Math.round(L.progress * 100)}%<i style="width:${Math.round(L.progress * 100)}%"></i>`;
      else { bar.remove(); AI.LLM.listeners.delete(upd);
        if (L.state === 'ready') this.g.ui.toast(`<b>AI 口白已就緒</b><br><small>同伴會用自己的口吻說話；在「隊伍」選同伴→「談心」可以自由聊天</small>`, 5000);
        if (L.state === 'unsupported') this.g.ui.toast('這個瀏覽器不支援 WebGPU，AI 口白無法開啟', 4000);
        if (L.state === 'error') this.g.ui.toast(`AI 模型載入失敗：${L.text.slice(0, 60)}`, 5000); }
    };
    AI.LLM.listeners.add(upd); AI.load(id);
  }
  // 之前開過 AI：開始或讀檔時自動從快取載入
  async resume() { const m = AI.savedModel(); if (m && AI.LLM.state === 'off' && await AI.webgpu()) this.loadAI(m); }
}
