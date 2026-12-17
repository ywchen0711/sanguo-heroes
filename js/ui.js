// Menus, dialogue boxes, toasts, the HUD and the panels, all in the DOM over the 3D view. Every menu works with the
// keyboard (arrows, Z / Enter to choose, X / Esc to go back), the mouse and touch.
import { personSheet, frameCanvas } from './sprites.js';

export class UI {
  constructor(game) {
    this.game = game; this.stack = [];
    this.layer = document.getElementById('ui');
    addEventListener('keydown', (e) => {
      const top = this.stack[this.stack.length - 1]; if (!top) return;
      if (e.target && /^(INPUT|TEXTAREA)$/.test(e.target.tagName) && e.key !== 'Escape') return; // typing to a companion (voices.js)
      const k = e.key; const map = { ArrowUp: 'up', w: 'up', W: 'up', ArrowDown: 'down', s: 'down', S: 'down', ArrowLeft: 'left', a: 'left', A: 'left', ArrowRight: 'right', d: 'right', D: 'right', Enter: 'ok', z: 'ok', Z: 'ok', ' ': 'ok', Escape: 'back', x: 'back', X: 'back', Backspace: 'back' };
      if (map[k]) { e.preventDefault(); e.stopImmediatePropagation(); top(map[k]); }
    }, true);
    addEventListener('mousemove', (e) => { const m = UI.mouse; if (!m || Math.abs(m.x - e.screenX) + Math.abs(m.y - e.screenY) > 2) UI.moved = true; UI.mouse = { x: e.screenX, y: e.screenY }; }, true);
  }
  get busy() { return this.stack.length > 0; }
  push(fn) { this.stack.push(fn); }
  pop(fn) { this.stack = this.stack.filter((x) => x !== fn); if (!this.stack.length) this.closedAt = performance.now(); }
  // just closed: the key that closed a dialogue (or its auto-repeat) must not open it again
  get settling() { return performance.now() - (this.closedAt || 0) < 600; }
  key(k) { const top = this.stack[this.stack.length - 1]; if (top) top(k); }
  // ---------------------------------------------------------------- a list to choose from: opts [{ k, n, sub, d, off }]; resolves k (or null for back)
  choose(opts, o = {}) {
    return new Promise((res) => {
      const host = o.host || this.layer, box = document.createElement('div'); box.className = 'menu ' + (o.cls || '');
      let sel = Math.max(0, opts.findIndex((x, i) => !x.off && i >= (o.start || 0)));
      // the list is built once; moving the selection only changes classes and the description, so the menu never jumps
      const list = () => `${o.title ? `<div class="m-title">${o.title}</div>` : ''}<div class="m-list">${opts.map((x, i) => `<div class="m-it${x.off ? ' off' : ''}" data-i="${i}"><span>${x.n}</span>${x.sub != null ? `<small>${x.sub}</small>` : ''}</div>`).join('')}</div>${opts.some((x) => x.d) || o.info ? '<div class="m-desc"></div>' : ''}`;
      const draw = () => {
        box.querySelectorAll('.m-it').forEach((el) => el.classList.toggle('sel', +el.dataset.i === sel));
        const de = box.querySelector('.m-desc'); if (de) de.innerHTML = opts[sel]?.d || (o.info ? o.info(sel) || '' : '');
        box.querySelector('.m-it.sel')?.scrollIntoView({ block: 'nearest' });
        // the menu only grows, never shrinks, and stays where it opened: an item cannot slide under a resting cursor
        const hgt = box.offsetHeight, wid = box.offsetWidth; if (hgt > (box._h || 0)) { box._h = hgt; box.style.minHeight = hgt + 'px'; } if (wid > (box._w || 0)) { box._w = wid; box.style.minWidth = wid + 'px'; }
        if (box.isConnected && getComputedStyle(box).position === 'fixed') { const r = box.getBoundingClientRect(); box.style.transform = 'none'; box.style.bottom = 'auto'; box.style.top = Math.max(4, Math.min(r.top, innerHeight - r.height - 4)) + 'px'; if (getComputedStyle(box).right === 'auto' || box.classList.contains('yn')) { box.style.left = r.left + 'px'; box.style.right = 'auto'; } }
      };
      const pick = (i) => { if (i === sel || opts[i].off) return; sel = i; draw(); o.hover?.(sel); };
      box.innerHTML = list();
      // try every description once before showing the menu: the box opens at the size of the longest, and stays there
      const de0 = box.querySelector('.m-desc');
      if (de0 && opts.length > 1) { box.style.visibility = 'hidden'; host.appendChild(box); let mh = 0, mw = 0; for (let i = 0; i < Math.min(opts.length, 60); i++) { de0.innerHTML = opts[i]?.d || (o.info ? o.info(i) || '' : ''); mh = Math.max(mh, box.offsetHeight); mw = Math.max(mw, box.offsetWidth); } box.style.minHeight = mh + 'px'; box.style.minWidth = mw + 'px'; box._h = mh; box._w = mw; box.remove(); box.style.visibility = ''; }
      box.querySelectorAll('.m-it').forEach((el) => {
        const i = +el.dataset.i;
        el.onclick = () => { if (opts[i].off) return; if (sel === i || !o.info) done(opts[i].k); else pick(i); };
        // only a mouse that really moved picks: not one the list scrolled or the keyboard moved under it
        el.onmousemove = () => { if (UI.moved && !('ontouchstart' in window)) pick(i); };
      });
      const move = (d) => { if (!opts.length) return; let i = sel; for (let n = 0; n < opts.length; n++) { i = (i + d + opts.length) % opts.length; if (!opts[i].off) break; } sel = i; UI.moved = false; draw(); o.hover?.(sel); this.game.audio?.sfx('move'); };
      const done = (v) => { this.pop(h); box.remove(); this.game.audio?.sfx(v == null ? 'cancel' : 'ok'); res(v); };
      const h = (k) => { if (k === 'up') move(-1); if (k === 'down') move(1); if (k === 'left' && o.lr) o.lr(-1, sel, done); if (k === 'right' && o.lr) o.lr(1, sel, done); if (k === 'ok' && opts[sel] && !opts[sel].off) done(opts[sel].k); if (k === 'back' && !o.noBack) done(null); };
      UI.moved = false; this.push(h); host.appendChild(box); draw(); o.hover?.(sel);
      const bot = this.game.auto; if (bot?.on) setTimeout(() => { if (box.isConnected && bot.on) done(bot.pick(opts, o)); }, 320);
      if (o.onOpen) o.onOpen(box, done);
    });
  }
  // ---------------------------------------------------------------- dialogue: a name, a portrait, and text that types itself out
  say(name, text, look) {
    return new Promise((res) => {
      const box = document.createElement('div'); box.className = 'talk';
      const port = look ? this.portrait(look) : '';
      box.innerHTML = `${port}<div class="t-body">${name ? `<div class="t-name">${name}</div>` : ''}<div class="t-text"></div><i class="t-more">▼</i></div>`;
      this.layer.appendChild(box);
      const el = box.querySelector('.t-text'), chars = [...text]; let n = 0, full = false;
      const tick = setInterval(() => { n += 2; el.innerHTML = chars.slice(0, n).join('').replace(/\n/g, '<br>'); if (n >= chars.length) { clearInterval(tick); full = true; box.classList.add('done'); } }, 22);
      const h = (k) => { if (k !== 'ok' && k !== 'back') return; if (!full) { n = chars.length; return; } clearInterval(tick); this.pop(h); box.remove(); res(); };
      box.onclick = () => h('ok'); this.push(h);
      if (this.game.auto?.on) setTimeout(() => { if (box.isConnected) { n = chars.length; full = true; clearInterval(tick); this.pop(h); box.remove(); res(); } }, 650);
    });
  }
  async yesno(q, name, look) { return (await this.ask(q, [{ k: true, n: '是' }, { k: false, n: '否' }], name, look)) === true; }
  async ask(q, opts, name, look) { const el = document.createElement('div'); el.className = 'talk done'; el.innerHTML = `${look ? this.portrait(look) : ''}<div class="t-body">${name ? `<div class="t-name">${name}</div>` : ''}<div class="t-text">${q.replace(/\n/g, '<br>')}</div></div>`; this.layer.appendChild(el); const r = await this.choose(opts, { cls: 'small yn', q }); el.remove(); return r; }
  portrait(look) { const c = frameCanvas(personSheet(look), 0, 1); return `<img class="t-port" src="${c.toDataURL()}">`; }
  // a big moment (a jackpot): a banner at the top of the screen, where no dialog covers it
  banner(html, ms = 6000) { let host = document.getElementById('banners'); if (!host) { host = document.createElement('div'); host.id = 'banners'; document.body.appendChild(host); } const t = document.createElement('div'); t.className = 'banner'; t.innerHTML = html; host.appendChild(t); setTimeout(() => t.classList.add('out'), ms); setTimeout(() => t.remove(), ms + 700); }
  toast(html, ms = 2600) { const host = document.getElementById('toasts'); while (host.children.length >= 5) host.firstChild.remove(); const t = document.createElement('div'); t.className = 'toast'; t.innerHTML = html; host.appendChild(t); setTimeout(() => t.classList.add('out'), ms); setTimeout(() => t.remove(), ms + 500); }
  // ---------------------------------------------------------------- a full panel (status, chronicle, map …); resolves when closed
  panel(html, o = {}) {
    return new Promise((res) => {
      const box = document.createElement('div'); box.className = 'panel ' + (o.cls || ''); box.innerHTML = `<div class="p-head"><b>${o.title || ''}</b><span class="p-x">✕</span></div><div class="p-body">${html}</div>`;
      this.layer.appendChild(box);
      const body = box.querySelector('.p-body');
      const close = () => { this.pop(h); box.remove(); res(); };
      // a panel with its own keys (onKey) moves its own cursor instead of scrolling; onBack can keep it open
      const h = (k) => { if (k === 'back') { if (o.onBack && o.onBack(box)) return; close(); return; } if (k === 'ok' && !o.keepOk) { close(); return; } if (o.onKey) { o.onKey(k, box); return; } if (k === 'up') body.scrollTop -= 60; if (k === 'down') body.scrollTop += 60; };
      box.querySelector('.p-x').onclick = close; this.push(h); o.onOpen?.(box, close);
      if (this.game.auto?.on && !o.noAuto) setTimeout(() => { if (box.isConnected) close(); }, 900);
    });
  }
  fade(on, ms = 300) { const f = document.getElementById('fade'); f.style.transition = `opacity ${ms}ms`; f.style.opacity = on ? 1 : 0; return new Promise((r) => setTimeout(r, ms)); }
}
