/* Khmer Helper shared UI helpers (KUI): DOM builders, count-up numbers, category tones,
   search highlight, row slide-out, speech button, toast with undo.
   Safe to load on any Khmer Helper page. Nothing here touches page data. */
const KUI = (() => {
  const mq = matchMedia('(prefers-reduced-motion: reduce)');
  const reduced = () => mq.matches;
  const wait = (ms) => new Promise((r) => setTimeout(r, ms));
  const mk = (tag, cls, text) => { const e = document.createElement(tag); if (cls) e.className = cls; if (text != null) e.textContent = text; return e; };
  const ic = (name, extra) => { const i = document.createElement('i'); i.className = 'fa-solid fa-' + name + (extra ? ' ' + extra : ''); i.setAttribute('aria-hidden', 'true'); return i; };
  const ib = (name, label, fn, cls) => { const b = mk('button', 'sg-icon-btn' + (cls ? ' ' + cls : '')); b.type = 'button'; b.setAttribute('aria-label', label); b.title = label; b.append(ic(name, 'fa-fw')); b.onclick = fn; return b; };

  /* number that counts to its new value */
  function tween(el, to, dur) {
    const from = parseInt(el.textContent, 10) || 0;
    cancelAnimationFrame(el._raf);
    if (from === to || reduced()) { el.textContent = to; return; }
    const t0 = performance.now(), d = dur || 420;
    const step = (t) => {
      const p = Math.min(1, (t - t0) / d);
      el.textContent = Math.round(from + (to - from) * (1 - Math.pow(1 - p, 3)));
      if (p < 1) el._raf = requestAnimationFrame(step);
    };
    el._raf = requestAnimationFrame(step);
  }

  /* same category -> same colour everywhere */
  const TONES = ['accent', 'lock', 'ok', 'warn'];
  const FIXED = { cybersecurity: 'accent', computer: 'lock', networking: 'ok', soc: 'warn' };
  function tone(cat) {
    const k = String(cat || 'Other').toLowerCase();
    if (FIXED[k]) return FIXED[k];
    if (k === 'other') return '';
    let h = 0; for (const ch of k) h = (h * 31 + ch.charCodeAt(0)) >>> 0;
    return TONES[h % TONES.length];
  }

  /* text with matches wrapped in <mark>, no innerHTML */
  function hl(text, q) {
    text = String(text == null ? '' : text);
    const f = document.createDocumentFragment();
    if (!q) { f.append(text); return f; }
    const lo = text.toLowerCase(), ql = q.toLowerCase();
    let i = 0, j;
    while ((j = lo.indexOf(ql, i)) > -1) {
      if (j > i) f.append(text.slice(i, j));
      f.append(mk('mark', 'ghl', text.slice(j, j + ql.length)));
      i = j + ql.length;
    }
    if (i < text.length) f.append(text.slice(i));
    return f;
  }

  /* slide rows out before their data goes away */
  async function leave(rows) {
    rows = rows.filter(Boolean);
    if (reduced() || !rows.length) return;
    rows.forEach((r) => { r.style.height = r.offsetHeight + 'px'; });
    void document.body.offsetWidth;
    rows.forEach((r) => r.classList.add('is-leaving'));
    await wait(300);
  }

  /* read a word aloud; the button pulses while it speaks */
  function speak(btn, text) {
    try {
      speechSynthesis.cancel();
      const u = new SpeechSynthesisUtterance(text);
      u.lang = 'en-US'; u.rate = window.KH_RATE || 0.85;
      speak.cur = u;
      if (btn) btn.classList.add('is-playing');
      const off = () => { if (btn && speak.cur === u) btn.classList.remove('is-playing'); };
      u.onend = off; u.onerror = off;
      speechSynthesis.speak(u);
    } catch (e) {}
  }

  /* toast with optional Undo and a countdown bar; hover pauses it */
  function toast(msg, undo, kind) {
    document.querySelectorAll('.gtoast').forEach((t) => t.remove());
    const ms = undo ? 6000 : 3200;
    const t = mk('div', 'sg-glass sg-toast gtoast' + (kind === 'error' ? ' error' : ''));
    t.setAttribute('role', 'status');
    t.append(ic(kind === 'error' ? 'circle-exclamation' : 'circle-check', 'fa-fw'), mk('span', null, msg));
    let timer, left = ms, began = 0, bar = null;
    const dismiss = () => { clearTimeout(timer); t.classList.add('is-out'); setTimeout(() => t.remove(), 220); };
    if (undo) {
      const u = mk('button', 'sg-btn ghost sm', 'Undo'); u.type = 'button';
      u.onclick = async () => { clearTimeout(timer); t.remove(); await undo(); };
      bar = mk('span', 'gtoast-bar'); bar.style.setProperty('--d', ms + 'ms');
      t.append(u, bar);
    }
    const start = () => { began = Date.now(); timer = setTimeout(dismiss, left); if (bar) bar.style.animationPlayState = 'running'; };
    const pause = () => { clearTimeout(timer); left -= Date.now() - began; if (bar) bar.style.animationPlayState = 'paused'; };
    t.addEventListener('mouseenter', pause); t.addEventListener('mouseleave', start);
    document.body.append(t);
    start();
  }

  /* open (or reuse) the Khmer Helper tab on a view: review | words | glossary */
  async function openApp(hash) {
    const base = chrome.runtime.getURL('src/pages/app/app.html');
    try {
      const tabs = await chrome.tabs.query({ url: base + '*' });
      if (tabs.length) {
        await chrome.tabs.update(tabs[0].id, { url: base + '#' + hash, active: true });
        await chrome.windows.update(tabs[0].windowId, { focused: true });
        return;
      }
    } catch (e) {}
    chrome.tabs.create({ url: base + '#' + hash });
  }

  return { reduced, wait, mk, ic, ib, tween, tone, hl, leave, speak, toast, openApp };
})();
