/* Khmer Helper - content script
   Select English text on any page -> small button -> card with Khmer translation,
   simple meaning, example, and a Save button. Runs in all frames (course
   content is often inside an iframe). */
(() => {
  if (window.__khmerHelperLoaded) return;
  window.__khmerHelperLoaded = true;

  /* Ember Glass tokens + components come from ember-glass-shadow.js (a shadow root does not inherit
     class styles). Only the layout of this card and the Font Awesome glyphs are defined here. */
  const FA_FONT = 'https://cdnjs.cloudflare.com/ajax/libs/font-awesome/7.3.1/webfonts/fa-solid-900.woff2';
  const LOCAL = `
  :host{all:initial;--font:"Plus Jakarta Sans","Kantumruy Pro","Noto Sans Khmer","Khmer UI","Leelawadee UI","Inter",-apple-system,BlinkMacSystemFont,"Segoe UI",Roboto,Arial,sans-serif}
  .bubble,.card{font-family:var(--font)}
  .fa-solid{font-family:"Font Awesome 7 Free";font-weight:900;font-style:normal;line-height:1;display:inline-block;-webkit-font-smoothing:antialiased}
  .fa-fw{width:1.25em;text-align:center}
  .fa-volume-high::before{content:"\\f028"}.fa-xmark::before{content:"\\f00d"}.fa-plus::before{content:"\\2b"}
  .fa-check::before{content:"\\f00c"}.fa-circle-exclamation::before{content:"\\f06a"}
  .bubble{position:fixed;width:34px;height:34px;display:grid;place-items:center;border:0;border-radius:var(--radius-xs);
    background:var(--logo-gradient);color:var(--on-accent);font:800 13px var(--font);cursor:pointer;user-select:none;
    box-shadow:var(--shadow-lg);animation:sg-enter var(--t-enter) var(--ease);transition:transform .15s}
  .bubble:hover{transform:translateY(-1px)}.bubble:active{transform:scale(.98)}
  .card{position:fixed;width:340px;max-width:calc(100vw - 16px);max-height:70vh;overflow:auto;padding:14px;
    box-shadow:var(--shadow-lg);font-size:14px;line-height:1.5;animation:sg-enter var(--t-enter) var(--ease)}
  .head{display:flex;align-items:center;gap:4px}
  .word{flex:1;font-size:18px;font-weight:800;letter-spacing:-.015em;line-height:1.25;word-break:break-word}
  .ph{font-family:var(--mono);font-size:11px;color:var(--muted);margin-top:2px}
  .err{margin-top:10px;display:flex;gap:6px;align-items:center;color:var(--danger)}
  .load{margin-top:12px;color:var(--muted)}
  .save{margin-top:12px;width:100%}`;
  const CSS = (window.__EMBER_GLASS_CSS || '') + LOCAL + KHR.css;

  /* Font Awesome and the UI fonts must be declared in the page itself, not in the shadow root */
  function loadFonts() {
    if (document.getElementById('khmer-helper-fonts')) return;
    const st = document.createElement('style');
    st.id = 'khmer-helper-fonts';
    st.textContent = '@font-face{font-family:"Font Awesome 7 Free";font-weight:900;font-style:normal;font-display:swap;src:url("' + FA_FONT + '") format("woff2")}';
    (document.head || document.documentElement).append(st);
    const l = document.createElement('link');
    l.rel = 'stylesheet';
    l.href = 'https://fonts.googleapis.com/css2?family=JetBrains+Mono:wght@400;500&family=Kantumruy+Pro:wght@400;600;700&family=Plus+Jakarta+Sans:wght@400;600;700;800&display=swap';
    (document.head || document.documentElement).append(l);
  }

  let rate = 0.85, lang = 'both', showExample = true, showCtx = true, look = {};
  function applyLook(r) {
    look = r || look;
    rate = Number(look.rate) || 0.85;
    lang = look.lang || 'both';
    showExample = look.showExample !== false;
    showCtx = look.showCtx !== false;
    if (!host) return;
    host.dataset.accent = look.accent || 'terracotta';
    if (look.theme && look.theme !== 'auto') host.dataset.theme = look.theme; else delete host.dataset.theme;
  }
  let host = null, shadow = null, bubble = null, card = null;
  let state = { text: '', rect: null, ctx: '', data: null };

  function el(tag, cls, text) {
    const e = document.createElement(tag);
    if (cls) e.className = cls;
    if (text != null) e.textContent = text;
    return e;
  }
  function icon(name, extra) {
    const i = document.createElement('i');
    i.className = 'fa-solid fa-' + name + (extra ? ' ' + extra : '');
    i.setAttribute('aria-hidden', 'true');
    return i;
  }
  function button(label, cls, onClick, aria) {
    const b = el('button', cls);
    b.type = 'button';
    if (aria) b.setAttribute('aria-label', aria);
    if (typeof label === 'string') b.textContent = label; else b.append(...label);
    b.addEventListener('click', onClick);
    return b;
  }

  function ensureHost() {
    if (host && host.isConnected) return;
    host = document.createElement('div');
    host.id = 'khmer-helper-host';
    host.style.cssText = 'all:initial;position:fixed;top:0;left:0;width:0;height:0;z-index:2147483647';
    shadow = host.attachShadow({ mode: 'open' });
    loadFonts();
    applyLook();
    const style = document.createElement('style');
    style.textContent = CSS;
    shadow.append(style);
    (document.documentElement || document.body).append(host);
  }

  function hideAll() {
    if (bubble) { bubble.remove(); bubble = null; }
    if (card) { card.remove(); card = null; }
    try { speechSynthesis.cancel(); } catch (e) {}
  }

  function place(node, rect, width) {
    const vw = window.innerWidth, vh = window.innerHeight;
    let left = Math.min(Math.max(8, rect.left), Math.max(8, vw - width - 8));
    let top = rect.bottom + 10;
    const h = node.offsetHeight || 60;
    if (top + h > vh - 8) top = Math.max(8, rect.top - h - 10);
    node.style.left = left + 'px';
    node.style.top = top + 'px';
  }

  function speak(text) {
    try {
      speechSynthesis.cancel();
      const u = new SpeechSynthesisUtterance(text);
      u.lang = 'en-US';
      u.rate = rate;
      speechSynthesis.speak(u);
    } catch (e) {}
  }

  function send(msg) {
    return new Promise((resolve) => {
      try {
        chrome.runtime.sendMessage(msg, (r) => resolve(chrome.runtime.lastError ? null : r));
      } catch (e) {
        resolve(null);
      }
    });
  }

  function pageTitle() {
    try { return window.top.document.title || document.title; } catch (e) { return document.title; }
  }

  /* visible text of a block: skips <style>, <script> and hidden nodes, which are not part of the lesson */
  function visibleText(block) {
    const skip = /^(SCRIPT|STYLE|NOSCRIPT|TEMPLATE|TEXTAREA|SVG)$/i;
    const walker = document.createTreeWalker(block, NodeFilter.SHOW_TEXT, {
      acceptNode(n) {
        for (let p = n.parentElement; p && p !== block.parentElement; p = p.parentElement) {
          if (skip.test(p.tagName)) return NodeFilter.FILTER_REJECT;
        }
        return NodeFilter.FILTER_ACCEPT;
      }
    });
    let out = '';
    while (walker.nextNode() && out.length < 4000) out += walker.currentNode.nodeValue;
    return out;
  }

  /* css, code and data URLs are not a sentence worth showing */
  function looksLikeCode(s) {
    return /[{};]\s*\w*[:(]|data:[a-z]+\/|base64,|\/\*|\*\/|=>|<\/?\w+>|sourceURL/i.test(s) ||
      (s.match(/[{}();=<>\\]/g) || []).length > s.length * 0.08;
  }

  /* the sentence around a selected word, to save as context */
  function sentenceAround(sel, text) {
    try {
      const node = sel.anchorNode;
      if (!node) return '';
      let block = node.nodeType === 3 ? node.parentElement : node;
      for (let i = 0; i < 4 && block && block.textContent.length < text.length + 40; i++) block = block.parentElement;
      if (!block) return '';
      const full = visibleText(block).replace(/\s+/g, ' ');
      const idx = full.toLowerCase().indexOf(text.toLowerCase());
      if (idx < 0) return '';
      let s = idx, e = idx + text.length;
      while (s > 0 && !/[.!?]/.test(full[s - 1])) s--;
      while (e < full.length && !/[.!?]/.test(full[e])) e++;
      const out = full.slice(s, e + 1).trim();
      return out.length > text.length + 3 && out.length <= 240 && !looksLikeCode(out) ? out : '';
    } catch (e) {
      return '';
    }
  }

  function showBubble(rect) {
    ensureHost();
    hideAll();
    bubble = el('button', 'bubble', 'Kh');
    bubble.type = 'button';
    bubble.title = 'Khmer Helper';
    bubble.setAttribute('aria-label', 'Translate selection with Khmer Helper');
    bubble.addEventListener('mousedown', (e) => e.preventDefault());
    bubble.addEventListener('click', openCard);
    shadow.append(bubble);
    bubble.style.left = Math.min(Math.max(8, rect.left), window.innerWidth - 44) + 'px';
    bubble.style.top = Math.min(rect.bottom + 8, window.innerHeight - 44) + 'px';
  }

  async function openCard() {
    const { text, rect } = state;
    if (bubble) { bubble.remove(); bubble = null; }
    card = el('div', 'card sg-card' + (isLong(text) ? ' long' : ''));
    card.append(wordEl(text), el('div', 'load', 'Looking up…'));
    shadow.append(card);
    place(card, rect, 340);

    const mine = card;
    const full = send({ type: 'lookup', text });
    /* show the Khmer translation as soon as it is ready; the meaning and example fill in after */
    send({ type: 'quick', text }).then((q) => {
      if (card !== mine || state.data || !q || !q.khmer) return;
      const hero = el('div', 'hero');
      hero.append(el('div', 'hero-cap', 'Khmer · ខ្មែរ'), el('div', 'km', q.khmer));
      mine.replaceChildren(headRow(text), hero, el('div', 'load', 'Loading details…'));
      place(mine, rect, 340);
    });
    const res = await full;
    if (card !== mine) return; // closed (or replaced) while loading
    if (!res || !res.ok) {
      card.replaceChildren(headRow(text),
        errRow(res === null
          ? 'Cannot reach the extension. Reload this page, then select the text again.'
          : 'Something went wrong. Select the text again to retry.'));
    } else {
      state.data = res.data;
      renderCard(res.data);
      if (res.data.pending) {                       // Khmer for the meanings arrives last
        send({ type: 'details', text }).then((x) => {
          if (card !== mine || !x || !x.ok) return;
          const d = res.data;
          d.meanings.forEach((m, i) => { if (x.meaningsKm[i]) m.km = x.meaningsKm[i]; });
          if (d.glossary && x.glKm) d.glossary.km = x.glKm;
          renderCard(d);
          place(mine, rect, 340);
        });
      }
    }
    place(card, rect, 340);
  }

  const isLong = (t) => t.length > 40 || t.split(' ').length > 6;
  function wordEl(text) {
    const w = el('div', 'word', text);
    if (isLong(text)) { w.title = 'Click to show all'; w.addEventListener('click', () => w.classList.toggle('open')); }
    return w;
  }
  function headRow(text) {
    const head = el('div', 'head');
    head.append(wordEl(text),
      button([icon('volume-high')], 'sg-icon-btn', () => speak(text), 'Hear pronunciation'),
      button([icon('xmark')], 'sg-icon-btn', hideAll, 'Close'));
    return head;
  }

  function errRow(msg) {
    const e = el('div', 'err');
    e.setAttribute('role', 'alert');
    e.append(icon('circle-exclamation', 'fa-fw'), el('span', null, msg));
    return e;
  }

  function labeled(label, text) {
    const w = el('div');
    w.append(el('div', 'lbl', label), el('div', 'ex', text));
    return w;
  }

  function renderCard(d) {
    card.replaceChildren(headRow(d.text));
    if (d.phonetic) card.append(el('div', 'ph', d.phonetic));
    if (d.khmer) {
      const hero = el('div', 'hero');
      hero.append(el('div', 'hero-cap', 'Khmer · ខ្មែរ'), el('div', 'km', d.khmer));
      card.append(hero);
    }
    card.append(KHR.build({ gl: d.glossary, form: d.glossary && d.glossary.form, glKm: d.glossary && d.glossary.km, meanings: d.meanings, example: d.example, ctx: state.ctx, lang, showExample, showCtx }));
    if (!d.khmer && !d.meanings.length && !d.glossary) {
      card.append(errRow('No result. Check your internet connection, then select the text again.'));
      return;
    }
    const setSave = (ic, label) => save.replaceChildren(icon(ic, 'fa-fw'), document.createTextNode(label));
    const save = button([icon(d.saved ? 'check' : 'plus', 'fa-fw'), document.createTextNode(d.saved ? 'Saved' : 'Save word')], 'save sg-btn primary', async () => {
      if (save.disabled) return;
      save.disabled = true;
      save.textContent = 'Saving…';
      const meaning = d.glossary
        ? (d.glossary.form ? d.glossary.form.label + ': ' + d.glossary.form.text + '. ' : '') + d.glossary.en
        : d.meanings.slice(0, 2).map((m) => (m.pos ? m.pos + ': ' : '') + m.def).join('  •  ');
      const meaningKm = d.glossary
        ? d.glossary.km || ''
        : d.meanings.slice(0, 2).map((m) => m.km).filter(Boolean).join('  •  ');
      const r = await send({
        type: 'save',
        entry: {
          text: d.text, khmer: d.khmer, meaning, meaningKm, cat: d.glossary ? d.glossary.cat : '', example: d.example,
          context: state.ctx, phonetic: d.phonetic,
          course: pageTitle(), url: location.href
        }
      });
      if (r && r.ok) setSave('check', 'Saved'); else save.textContent = 'Could not save. Try again.';
      save.disabled = !!(r && r.ok);
    });
    if (d.saved) save.disabled = true;
    card.append(save);
  }

  /* ---------- listen for selections ---------- */
  let lastPt = { x: 120, y: 120 };
  let mouseIsDown = false;

  /* settings (changed in the side panel): where to show translations, and whether to open the panel by itself */
  let mode = 'panel', onPage = 'icon', autoOpen = true, lastSent = '', lastSentAt = 0;
  try {
    chrome.storage.local.get(['mode', 'onPage', 'autoOpen', 'theme', 'accent', 'rate', 'lang', 'showExample', 'showCtx']).then((r) => {
      mode = r.mode || 'panel';
      onPage = r.onPage || 'icon';
      autoOpen = r.autoOpen !== false;
      applyLook(r);
    });
    chrome.storage.onChanged.addListener((ch, area) => {
      if (area !== 'local') return;
      if (ch.mode) mode = ch.mode.newValue || 'panel';
      if (ch.onPage) onPage = ch.onPage.newValue || 'icon';
      if (ch.autoOpen) autoOpen = ch.autoOpen.newValue !== false;
      chrome.storage.local.get(['theme', 'accent', 'rate', 'lang', 'showExample', 'showCtx']).then(applyLook);
    });
  } catch (e) {}

  /* read the selection, also from inside open shadow roots (some course sites use them) */
  function getSelectionInfo() {
    let sel = window.getSelection();
    let text = sel ? sel.toString().replace(/\s+/g, ' ').trim() : '';
    if (!text) {
      let a = document.activeElement;
      while (a && a.shadowRoot) {
        const s = a.shadowRoot.getSelection ? a.shadowRoot.getSelection() : null;
        if (s && s.toString().trim()) { sel = s; text = s.toString().replace(/\s+/g, ' ').trim(); break; }
        a = a.shadowRoot.activeElement;
      }
    }
    return { sel, text };
  }

  function tryShow() {
    const { sel, text } = getSelectionInfo();
    if (!text || text.length > 300 || !/[A-Za-z]/.test(text)) return;
    if (state.text === text && (bubble || card)) return; // already showing
    let rect = null;
    try {
      if (sel.rangeCount) {
        const range = sel.getRangeAt(0);
        const rects = range.getClientRects();
        const r = rects.length ? rects[rects.length - 1] : range.getBoundingClientRect();
        if (r && (r.width || r.height)) rect = { left: r.left, right: r.right, top: r.top, bottom: r.bottom };
      }
    } catch (e) {}
    if (!rect) rect = { left: lastPt.x, right: lastPt.x, top: lastPt.y - 10, bottom: lastPt.y + 10 };
    let ctx = '';
    try { if (text.split(' ').length <= 3) ctx = sentenceAround(sel, text); } catch (e) {}
    state = { text, rect, ctx, data: null };
    if (mode === 'panel') {
      // fast path: hand the selection to the side panel
      if (lastSent === text && Date.now() - lastSentAt < 1500) return;
      lastSent = text; lastSentAt = Date.now();
      send({ type: 'selected', text, ctx, autoOpen, course: pageTitle(), url: location.href });
      return;
    }
    if (onPage === 'off') return;                 // right-click menu still works
    if (onPage === 'popup') {                      // open the card straight away, no icon to click
      ensureHost();
      hideAll();
      openCard();
      return;
    }
    showBubble(rect);
  }

  document.addEventListener('mouseup', (e) => {
    mouseIsDown = false;
    lastPt = { x: e.clientX, y: e.clientY };
    if (host && e.target === host) return;
    setTimeout(tryShow, 10);
  }, true);

  /* backup: selections made by keyboard, double-click or by the page's own scripts */
  let selTimer = null;
  document.addEventListener('selectionchange', () => {
    clearTimeout(selTimer);
    selTimer = setTimeout(() => { if (!mouseIsDown && !card) tryShow(); }, 500);
  });

  /* right-click menu: "Translate with Khmer Helper" */
  chrome.runtime.onMessage.addListener((msg) => {
    if (msg && msg.type === 'showFromMenu' && msg.text) {
      const text = msg.text.replace(/\s+/g, ' ').trim();
      if (!text) return;
      ensureHost();
      hideAll();
      state = { text, rect: { left: lastPt.x, right: lastPt.x, top: lastPt.y - 10, bottom: lastPt.y + 10 }, ctx: '', data: null };
      openCard();
    }
  });

  document.addEventListener('mousedown', (e) => {
    lastPt = { x: e.clientX, y: e.clientY };
    if (host && e.target === host) return;
    mouseIsDown = true;
    lastSent = '';
    hideAll();
    state = { text: '', rect: null, ctx: '', data: null };
  }, true);
  document.addEventListener('keydown', (e) => { if (e.key === 'Escape') hideAll(); }, true);
})();
