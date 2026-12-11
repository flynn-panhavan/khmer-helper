/* Side panel: shows the translation of whatever you select on a page.
   Glossary words appear instantly; Khmer translation and meanings fill in as they arrive. */
const $ = (s) => document.querySelector(s);
{ const st = document.createElement('style'); st.textContent = KHR.css; document.head.append(st); }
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
function stems(w) {
  const s = [w];
  const add = (x) => { if (x.length > 2 && !s.includes(x)) s.push(x); };
  if (w.endsWith('ies')) add(w.slice(0, -3) + 'y');
  if (w.endsWith('es')) add(w.slice(0, -2));
  if (w.endsWith('s')) add(w.slice(0, -1));
  if (w.endsWith('ed')) { add(w.slice(0, -2)); add(w.slice(0, -1)); }
  if (w.endsWith('ing')) { add(w.slice(0, -3)); add(w.slice(0, -3) + 'e'); }
  return s;
}
/* hide context that is really page code (CSS, data URLs); the content script filters too, this guards old data */
function cleanCtx(s) {
  s = String(s || '');
  const bad = /[{};]\s*\w*[:(]|data:[a-z]+\/|base64,|\/\*|\*\/|=>|<\/?\w+>|sourceURL/i.test(s) ||
    (s.match(/[{}();=<>\\]/g) || []).length > s.length * 0.08;
  return bad ? '' : s;
}
/* glossary = built-in terms + the user's edits (LH.GL, kept fresh below) */
function glossaryHit(key) { return LH.findTerm(key); }          // { key, entry, form } | null; also finds full / short forms
function glossaryKey(key) { const h = glossaryHit(key); return h ? h.key : null; }
function send(msg) {
  return new Promise((resolve) => {
    try { chrome.runtime.sendMessage(msg, (r) => resolve(chrome.runtime.lastError ? null : r)); }
    catch (e) { resolve(null); }
  });
}

let cur = null, reqId = 0, lastTs = 0, recent = [];

/* ---------- show a new word ---------- */
function show(sel) {
  const text = String(sel.text || '').replace(/\s+/g, ' ').trim();
  if (!text) return;
  const my = ++reqId;
  const hit = glossaryHit(LH.norm(text));
  const gl = hit ? hit.entry : null;
  cur = {
    text, ctx: cleanCtx(sel.ctx), course: sel.course || '', url: sel.url || '',
    gl, key: hit ? hit.key : '', pron: hit ? LH.pron(hit.key, gl) : null, form: hit ? hit.form : null, khmer: gl ? gl.km : '', glKm: (gl && gl.kmDef) || '', data: null,
    khmerDone: !!gl, loaded: false, fresh: true, kmShown: false
  };
  render();      // glossary words are on screen right now
  pushRecent(text);

  if (!gl) {     // fast path: just the Khmer translation
    send({ type: 'quick', text }).then((r) => {
      if (my !== reqId) return;
      cur.khmer = (r && r.khmer) || cur.khmer;
      cur.khmerDone = true;
      render();
    });
  }
  send({ type: 'lookup', text }).then((r) => {   // meanings in English (+ Khmer when already cached)
    if (my !== reqId) return;
    if (r && r.ok) {
      cur.data = r.data;
      if (r.data.khmer && !cur.khmer) cur.khmer = r.data.khmer;
      if (r.data.glossary) cur.glKm = r.data.glossary.km || '';
    }
    cur.khmerDone = true;
    cur.loaded = true;
    render();
    if (r && r.ok && r.data.pending) {            // Khmer for the meanings arrives last
      send({ type: 'details', text }).then((x) => {
        if (my !== reqId || !x || !x.ok) return;
        cur.data.meanings.forEach((m, i) => { if (x.meaningsKm[i]) m.km = x.meaningsKm[i]; });
        if (x.glKm) cur.glKm = x.glKm;
        if (x.exampleKm) cur.data.exampleKm = x.exampleKm;
        render();
      });
    }
  });
}

/* ---------- sentence mode: every word of a selected sentence can be tapped and looked up ---------- */
const STOP = new Set('the and for are but not you your our its was were has had have with this that these those from into than then them they their there what when where which who will would can could should may might been being also just very'.split(' '));
function wordChips() {
  const seen = new Set(), words = [];
  for (const w of cur.text.match(/[A-Za-z][A-Za-z'’-]*/g) || []) {
    const k = w.toLowerCase();
    if (k.length < 3 || STOP.has(k) || seen.has(k)) continue;
    seen.add(k); words.push(w);
  }
  const box = el('div', 'kwords');
  if (!words.length) return box;
  const sentence = cur.text.length <= 240 ? cur.text : '';
  box.append(el('div', 'kcap', 'Tap a word · ចុចលើពាក្យ'));
  const row = el('div', 'kwords-row');
  words.slice(0, 30).forEach((w) => {
    const c = el('button', 'sg-chip', w); c.type = 'button';
    c.onclick = () => show({ text: w, ctx: sentence });
    row.append(c);
  });
  box.append(row);
  return box;
}

/* ---------- drawing ---------- */
function render() {
  const box = $('#result');
  box.replaceChildren();
  if (!cur) {
    const e = el('div', 'sg-card is-dim gempty');
    const chip = el('span', 'sg-icon-chip'); chip.append(icon('highlighter'));
    const pdfBtn = el('button', 'sg-btn pdfopen'); pdfBtn.type = 'button';
    pdfBtn.append(icon('file-pdf', 'fa-fw'), document.createTextNode('Open a PDF'));
    pdfBtn.onclick = () => chrome.tabs.create({ url: LH.readerUrl() });
    e.append(chip, el('h2', null, 'Select English text on a page'), el('p', null, 'The Khmer meaning shows here. You can also type a word above.'), pdfBtn);
    box.append(e);
    return;
  }
  const d = cur.data;
  const fresh = cur.fresh; cur.fresh = false;
  const long = cur.text.length > 40 || cur.text.split(' ').length > 6;
  const card = el('div', 'sg-card' + (fresh ? ' rcard' : '') + (long ? ' long' : ''));
  const head = el('div', 'head');
  const sp = el('button', 'sg-icon-btn'); sp.type = 'button';
  sp.setAttribute('aria-label', 'Hear pronunciation'); sp.append(icon('volume-high'));
  sp.onclick = () => KUI.speak(sp, cur.text);
  const wd = el('div', 'word', cur.text);
  if (long) { wd.title = 'Click to show all'; wd.onclick = () => wd.classList.toggle('open'); }
  head.append(wd, sp);
  card.append(head);
  const mean = d ? KHR.rank(d.meanings, cur.text, cur.ctx) : [];
  const pos0 = !cur.gl && mean[0] && mean[0].pos;
  const sub = [d && d.phonetic, pos0].filter(Boolean);
  if (sub.length) { const ph = el('div', 'ph'); ph.append(el('span', null, d.phonetic || '')); if (pos0) ph.append(el('span', 'ph-pos', (d.phonetic ? ' · ' : '') + pos0)); card.append(ph); }

  if (cur.khmer || !cur.khmerDone) {
    const hero = el('div', 'hero');
    hero.setAttribute('aria-label', 'Khmer');
    if (cur.khmer) { hero.append(KHR.km(cur.khmer, cur.kmShown ? '' : ' ksw')); cur.kmShown = true; }
    else hero.append(el('div', 'skel sg-skel loading'));
    card.append(hero);
  }
  if (long) card.append(wordChips());
  const exEn = (d && d.example) || (cur.gl && cur.gl.ex) || '';
  card.append(KHR.build({ gl: cur.gl && { ...cur.gl, pron: cur.pron }, form: cur.form, glKm: cur.glKm, meanings: mean, example: exEn, words: [cur.text, cur.key, cur.form && cur.form.text], headPos: !!pos0, exampleKm: (d && d.exampleKm) || (cur.gl && cur.gl.ex === exEn && cur.gl.exKm) || '', speak: (t, b) => KUI.speak(b, t), ctx: cur.ctx, lang: window.KH_LANG, showExample: window.KH_SHOW_EXAMPLE, showCtx: window.KH_SHOW_CTX }));
  if (!d && !cur.loaded) {
    const ld = el('div', 'load'); ld.setAttribute('aria-label', 'Looking up meaning');
    ld.append(el('div', 'sg-skel loading'), el('div', 'sg-skel loading'));
    card.append(ld);
  }
  box.append(card);

  if (cur.loaded && !cur.khmer && !cur.gl && !(d && d.meanings.length)) {
    const err = el('div', 'sg-card lvl-danger');
    err.setAttribute('role', 'alert');
    err.append(icon('circle-exclamation', 'fa-fw'), document.createTextNode(' No result. Check your internet connection, then look up the word again.'));
    box.append(err);
    return;
  }
  if (cur.khmerDone) {
    // one main button: Edit in glossary if the term is already there, Add to glossary if not
    const gk = glossaryKey(LH.norm(cur.text));
    const ga = el('button', 'sg-btn primary save'); ga.type = 'button';
    ga.append(icon(gk ? 'pen' : 'plus', 'fa-fw'), document.createTextNode(gk ? 'Edit in glossary' : 'Add to glossary'));
    ga.onclick = async () => {
      const draft = gk ? { edit: gk } : { term: LH.norm(cur.text), km: cur.khmer || '', en: (cur.data && cur.data.meanings[0] && cur.data.meanings[0].def) || '' };
      try { await chrome.storage.session.set({ glossaryDraft: draft }); } catch (e) {}
      openApp('glossary');
    };
    box.append(ga);
  }
}

/* ---------- recent list ---------- */
function pushRecent(text) {
  recent = [text, ...recent.filter((t) => LH.norm(t) !== LH.norm(text))].slice(0, 12);
  try { chrome.storage.session.set({ recent }); } catch (e) {}
  drawRecent();
}
function drawRecent() {
  $('#recentWrap').hidden = recent.length < 2;
  const box = $('#recent');
  box.replaceChildren();
  recent.forEach((t) => {
    const c = el('button', 'sg-chip', t);
    c.type = 'button';
    c.onclick = () => show({ text: t });
    box.append(c);
  });
}

/* ---------- full-page views (settings, glossary): reuse the tab if it is already open ---------- */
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

/* ---------- header buttons: open full-page views ---------- */
$('#gear').onclick = () => openApp('settings');

/* Quick mode switch: Auto / Light / Dark. It is the same setting as Settings → Appearance → Mode (key "theme"),
   so the two always agree, and every open page and card follows through settings.js. */
(() => {
  const wrap = $('#modeWrap'), btn = $('#modeBtn');
  const MODES = [['auto', 'Auto', 'circle-half-stroke'], ['light', 'Light', 'sun'], ['dark', 'Dark', 'moon']];
  let menu = null;
  const current = () => document.documentElement.dataset.theme || 'auto';   // Auto = no attribute
  const paint = () => {
    const m = MODES.find((x) => x[0] === current()) || MODES[0];
    btn.replaceChildren(icon(m[2]));
    btn.setAttribute('aria-label', 'Mode: ' + m[1] + '. Change mode');
    btn.title = 'Mode: ' + m[1];
  };
  const items = () => [...menu.querySelectorAll('button')];
  function close(refocus) {
    if (!menu) return;
    menu.remove(); menu = null;
    btn.setAttribute('aria-expanded', 'false');
    if (refocus) btn.focus();
  }
  function choose(v) {
    if (v === 'auto') delete document.documentElement.dataset.theme; else document.documentElement.dataset.theme = v;   // instant; settings.js confirms from storage
    chrome.storage.local.set({ theme: v });
    paint();
    close(true);
  }
  function open() {
    menu = el('div', 'sg-menu modemenu');
    menu.setAttribute('role', 'menu'); menu.setAttribute('aria-label', 'Mode');
    MODES.forEach(([v, label, ic]) => {
      const b = el('button', 'sg-menu-item'); b.type = 'button';
      b.setAttribute('role', 'menuitemradio');
      b.setAttribute('aria-checked', String(v === current()));
      b.append(icon(ic, 'fa-fw'), el('span', null, label), icon('check', 'tick'));
      b.onclick = () => choose(v);
      menu.append(b);
    });
    wrap.append(menu);
    btn.setAttribute('aria-expanded', 'true');
    (items().find((b) => b.getAttribute('aria-checked') === 'true') || items()[0]).focus();
  }
  btn.onclick = () => (menu ? close(true) : open());
  btn.addEventListener('keydown', (e) => { if (e.key === 'ArrowDown' && !menu) { e.preventDefault(); open(); } });
  wrap.addEventListener('keydown', (e) => {
    if (!menu) return;
    const list = items(), i = list.indexOf(document.activeElement);
    if (e.key === 'Escape') { e.preventDefault(); close(true); }
    else if (e.key === 'Tab') close(false);
    else if (/^Arrow(Down|Up)$/.test(e.key) || e.key === 'Home' || e.key === 'End') {
      e.preventDefault();
      const n = e.key === 'Home' ? 0 : e.key === 'End' ? list.length - 1 : (i + (e.key === 'ArrowDown' ? 1 : list.length - 1)) % list.length;
      list[n].focus();
    }
  });
  document.addEventListener('pointerdown', (e) => { if (menu && !wrap.contains(e.target)) close(false); }, true);
  window.addEventListener('blur', () => close(false));
  window.addEventListener('kh-settings', paint);    // the mode was changed somewhere else (Settings, another panel)
  paint();
})();
$('#glossaryBtn').onclick = () => openApp('glossary');
$('#form').addEventListener('submit', (e) => {
  e.preventDefault();
  const v = $('#q').value.trim();
  if (v) show({ text: v });
});

function handleSel(s) {
  if (!s || s.ts === lastTs) return;
  lastTs = s.ts;
  show(s);
}
window.addEventListener('kh-settings', () => { if (cur) render(); });
chrome.storage.onChanged.addListener((ch, area) => {
  if (area === 'local' && (ch.glossaryUser || ch.glossaryHidden)) LH.refreshGlossary().then(() => { if (cur) { const h = glossaryHit(LH.norm(cur.text)); cur.gl = h ? h.entry : null; cur.pron = h ? LH.pron(h.key, h.entry) : null; cur.form = h ? h.form : null; render(); } });
  if (area === 'session' && ch.selection) handleSel(ch.selection.newValue);
});

(async () => {
  await LH.refreshGlossary();
  try {
    const s = await chrome.storage.session.get(['selection', 'recent']);
    recent = s.recent || [];
    drawRecent();
    if (s.selection) handleSel(s.selection); else render();
  } catch (e) { render(); }
})();


/* ---------- PDF tabs: Chrome's own viewer hides the selection from extensions, so offer the reader ---------- */
async function checkPdfTab() {
  const bar = $('#pdfBar');
  let url = '';
  try { const [t] = await chrome.tabs.query({ active: true, currentWindow: true }); url = (t && t.url) || ''; } catch (e) {}
  if (!LH.isPdfUrl(url)) { bar.hidden = true; return; }
  const b = el('button', 'sg-btn primary'); b.type = 'button';
  b.append(icon('file-pdf', 'fa-fw'), document.createTextNode('Open in Khmer Helper reader'));
  b.onclick = async () => { const [t] = await chrome.tabs.query({ active: true, currentWindow: true }); if (t) chrome.tabs.update(t.id, { url: LH.readerUrl(url) }); };
  bar.replaceChildren(el('div', 'pdft', 'This is a PDF. Chrome\'s PDF viewer does not let Khmer Helper see selected text. Open it in the reader to select words and see the Khmer meaning. ក្នុង PDF របស់ Chrome មិនអាចជ្រើសពាក្យបានទេ សូមបើកក្នុង Reader។'), b);
  bar.hidden = false;
}
try {
  chrome.tabs.onActivated.addListener(checkPdfTab);
  chrome.tabs.onUpdated.addListener((id, ch) => { if (ch.url || ch.status === 'complete') checkPdfTab(); });
} catch (e) {}
checkPdfTab();
