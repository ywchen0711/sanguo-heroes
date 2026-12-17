// AI 口白：在玩家自己的瀏覽器裡用 WebGPU 跑小型語言模型 (WebLLM + Qwen2.5)，讓同伴用自己的口吻說話。
// 不需要 API key，也不會把存檔傳到任何伺服器；模型檔第一次從 Hugging Face 下載後存在瀏覽器快取。
// 遊戲的規則與數字 (誰贊成、誰反對、好感怎麼變) 都由 voices.js 決定，模型只負責「怎麼說」。
const WEBLLM = 'https://esm.run/@mlc-ai/web-llm@0.2.89';
export const MODELS = [
  { id: 'Qwen2.5-0.5B-Instruct', n: '輕巧', size: '0.4 GB', d: '下載最小，句子比較簡單' },
  { id: 'Qwen2.5-1.5B-Instruct', n: '標準（推薦）', size: '1 GB', d: '口吻和內容比較像樣' },
  { id: 'Qwen2.5-3B-Instruct', n: '聰明', size: '2 GB', d: '說得最好，要好一點的顯示卡' },
];
const KEY = 'sanguo-heroes-ai';
export const LLM = { state: 'off', model: null, progress: 0, text: '', engine: null, listeners: new Set() };
const emit = () => LLM.listeners.forEach((f) => { try { f(LLM); } catch (e) { /* 監聽者自己的錯 */ } });
export const savedModel = () => { try { return localStorage.getItem(KEY) || ''; } catch (e) { return ''; } };
const saveModel = (v) => { try { localStorage.setItem(KEY, v); } catch (e) { /* 存不了就算了 */ } };
export async function webgpu() {
  if (!globalThis.navigator?.gpu) return null;
  try { const a = await navigator.gpu.requestAdapter(); return a ? { f16: a.features.has('shader-f16') } : null; } catch (e) { return null; }
}
export async function load(base) {
  if (LLM.state === 'loading') return;
  LLM.state = 'loading'; LLM.progress = 0; LLM.text = ''; emit();
  try {
    const gpu = await webgpu();
    if (!gpu) { LLM.state = 'unsupported'; emit(); return; }
    const id = base + (gpu.f16 ? '-q4f16_1-MLC' : '-q4f32_1-MLC');
    const webllm = await import(WEBLLM);
    const opts = { initProgressCallback: (r) => { LLM.progress = r.progress || 0; LLM.text = r.text || ''; emit(); } };
    const engine = typeof Worker !== 'undefined'
      ? await webllm.CreateWebWorkerMLCEngine(new Worker(new URL('./llm-worker.js', import.meta.url), { type: 'module' }), id, opts)
      : await webllm.CreateMLCEngine(id, opts);
    if (LLM.engine && LLM.engine !== engine) try { LLM.engine.unload(); } catch (e) { /* 舊的 */ }
    LLM.engine = engine; LLM.model = base; LLM.state = 'ready'; saveModel(base); emit();
  } catch (e) { console.error(e); LLM.state = 'error'; LLM.text = String(e?.message || e); emit(); }
}
export function unload() { try { LLM.engine?.unload(); } catch (e) { /* 已經關了 */ } LLM.engine = null; LLM.state = 'off'; LLM.model = null; saveModel(''); emit(); }
export const ready = () => LLM.state === 'ready';

// 模型常寫出簡體字：常見的字轉回繁體 (只收一對一、不會誤轉的字)
const S2T = '军軍将將战戰胜勝骑騎枪槍阵陣护護卫衛击擊伤傷术術计計谋謀杀殺强強对對为為这這个個们們说說让讓给給还還会會时時从從选選择擇级級点點队隊带帶领領东東门門关關围圍险險难難变變开開长長双雙发發锋鋒鱼魚鳞鱗鹤鶴盘盤势勢敌敵输輸赢贏场場数數觉覺应應该該种種类類样樣并並动動后後马馬亲親气氣灵靈节節实實际際优優适適体體统統帅帥诸諸请請问問题題吗嗎么麼间間边邊处處当當务務须須钱錢买買经經验驗剑劍冲衝压壓减減损損据據显顯礼禮尽盡总總结結论論报報备備补補图圖块塊历歷练練运運装裝荐薦现現认認观觀确確议議与與过過价價获獲资資头頭兴興举舉卖賣线線环環亏虧态態虑慮试試谁誰顺順预預领領习習书書乐樂专專业業丰豐临臨义義乱亂争爭仅僅仑侖众眾伙夥伟偉传傳伦倫侠俠侧側债債储儲儿兒党黨兰蘭兹茲养養兽獸内內写寫农農决決况況净淨凉涼凤鳳凭憑击擊刘劉则則刚剛创創别別剧劇劝勸办辦励勵劲勁劳勞勋勳区區医醫华華协協单單却卻厅廳厌厭县縣参參叙敘叹嘆吓嚇听聽启啟吴吳员員响響团團园園圆圓圣聖坏壞坚堅坛壇坟墳声聲复復够夠夹夾夺奪奋奮奖獎妇婦妈媽孙孫学學宁寧宝寶宠寵审審宫宮宽寬宾賓寻尋导導寿壽尔爾尘塵尝嘗层層属屬岁歲岛島岭嶺峡峽币幣师師帐帳带帶帮幫庆慶库庫庙廟废廢异異弃棄张張弹彈归歸录錄彻徹径徑忆憶忧憂怀懷怜憐恋戀恶惡恼惱悬懸惊驚惧懼惨慘惯慣愤憤懒懶戏戲户戶执執扩擴扫掃扬揚扰擾抚撫抢搶担擔拟擬拥擁拦攔挂掛挡擋挤擠挥揮捡撿换換掷擲摆擺摇搖断斷无無旧舊晓曉暂暫机機杂雜权權条條来來杨楊极極构構标標树樹桥橋梦夢检檢欢歡毁毀毕畢汇匯汉漢汤湯沟溝没沒泪淚泽澤浅淺测測济濟浓濃涛濤润潤渐漸温溫湾灣湿濕满滿灭滅灯燈灾災炉爐炼煉烂爛烟煙热熱爱愛牵牽状狀犹猶独獨狮獅猎獵献獻电電画畫畅暢疗療疯瘋盖蓋矿礦础礎离離积積称稱稳穩穷窮窃竊竞競笔筆简簡粮糧紧緊红紅约約纪紀纯純纳納纵縱纸紙组組细細织織终終绍紹绕繞给給络絡绝絕继繼绩績绪緒续續绳繩维維绿綠缓緩编編缘緣缩縮罗羅罚罰网網职職聪聰肃肅胁脅胆膽脑腦脚腳脱脫脸臉艺藝苍蒼苏蘇荣榮药藥营營虽雖补補袭襲见見规規视視览覽订訂讨討训訓记記讲講许許设設访訪证證评評识識诈詐诉訴词詞诗詩诚誠话話询詢详詳语語误誤读讀课課调調谈談谎謊谓謂谢謝贝貝负負财財责責败敗货貨贪貪购購贵貴费費贺賀赏賞赖賴赛賽赞贊赵趙趋趨跃躍践踐车車转轉轮輪软軟轻輕载載较較辈輩辉輝辞辭达達迁遷迈邁进進远遠违違连連迟遲逊遜递遞遗遺邓鄧邻鄰郑鄭释釋钟鐘钢鋼钱錢铁鐵银銀锁鎖错錯锦錦镇鎮镜鏡闪閃闭閉闯闖闲閒闹鬧闻聞阳陽阴陰阶階陆陸陈陳随隨隐隱雾霧静靜韩韓页頁顶頂项項顾顧顿頓频頻颜顏风風飞飛饭飯饮飲饱飽馆館驱驅驾駕骂罵骗騙鸟鳥鸡雞鸣鳴麦麥黄黃齐齊龙龍';
const S2T_MAP = {}; for (let i = 0; i + 1 < S2T.length; i += 2) S2T_MAP[S2T[i]] = S2T[i + 1];
export const toTrad = (s) => s.replace(/[一-鿿]/g, (c) => S2T_MAP[c] || c);
// 只留下第一句話：去掉名字、引號、說明
export function tidy(s, name) {
  s = toTrad(s).trim().replace(/^[「『"“]+|[」』"”]+$/g, '');
  if (name) s = s.replace(new RegExp(`^${name}[：:]\\s*`), '');
  s = s.replace(/^[（(][^）)]*[）)]\s*/, '').split('\n').filter(Boolean)[0] || '';
  return s.replace(/^[「『"“]+|[」』"”]+$/g, '').trim();
}

// 一次對話：messages 給模型，邊生成邊呼叫 onText；timeout 毫秒內沒有開始就放棄 (回傳 null，讓遊戲用寫好的台詞)
export async function chat(messages, { onText, maxTokens = 90, temperature = 0.7, timeout = 15000 } = {}) {
  if (!ready()) return null;
  let text = '', started = false, timer;
  const run = (async () => {
    const stream = await LLM.engine.chat.completions.create({ messages, stream: true, temperature, max_tokens: maxTokens });
    for await (const c of stream) { const d = c.choices?.[0]?.delta?.content; if (d) { started = true; text += d; onText?.(toTrad(text)); } }
    return toTrad(text);
  })();
  const limit = new Promise((res) => { timer = setTimeout(() => { if (!started) { try { LLM.engine.interruptGenerate(); } catch (e) { /* */ } res(null); } }, timeout); });
  try { const r = await Promise.race([run, limit]); return r; } catch (e) { console.error(e); return null; } finally { clearTimeout(timer); }
}
export function stop() { try { LLM.engine?.interruptGenerate(); } catch (e) { /* */ } }
