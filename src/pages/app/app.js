const $ = (s) => document.querySelector(s);
/* ---------- small helpers ---------- */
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

/* ---------- views: glossary | settings ---------- */
function currentView() { return location.hash === '#settings' ? 'settings' : 'glossary'; }

/* ---------- settings (full page) ---------- */
const LOOK_KEYS = SGAppearance.KEYS;   // skin, accent, theme, bg, bgSize, bgStrength, bgSpot
const DEFAULTS = Object.assign({ autoOpen: true, mode: 'panel', onPage: 'icon', lang: 'both', showExample: true, showCtx: true, textSize: 'normal', rate: '0.85' }, SGAppearance.DEFAULTS);
let settingsReady = false, silent = true, savedTimer = 0;
const live = { lang: 'both', showExample: true, showCtx: true };   // values the preview draws with
const ctl = {};            // setting key -> function that moves its control without saving

function saved() {
  if (silent) return;
  clearTimeout(savedTimer);
  savedTimer = setTimeout(() => KUI.toast('Settings saved'), 150);
}
function bindGlide(id, key, value) {
  const root = $('#' + id);
  SGM.glide(root, (i, b) => {
    if (key in live) { live[key] = b.dataset.v; drawPreview(); }
    if (!silent) { chrome.storage.local.set({ [key]: b.dataset.v }); saved(); }
  });
  const buttons = [...root.querySelectorAll('button')];
  ctl[key] = (v) => { const t = buttons.find((b) => b.dataset.v === String(v)); if (t) t.click(); };
  ctl[key](value);
}
/* tiles / swatches: a group of buttons, one per value. Buttons with role="radio" use aria-checked and a roving tabindex;
   plain buttons (the background pattern tiles) use aria-pressed, as in the design system. */
function bindChoice(id, key, value) {
  const root = $('#' + id);
  const btns = [...root.querySelectorAll('button')];
  const radio = btns[0].getAttribute('role') === 'radio';
  const paint = (v) => btns.forEach((b) => {
    const on = b.dataset.v === String(v);
    b.classList.toggle('on', on);
    b.setAttribute(radio ? 'aria-checked' : 'aria-pressed', String(on));
    if (radio) b.tabIndex = on ? 0 : -1;
  });
  btns.forEach((b) => b.addEventListener('click', () => {
    paint(b.dataset.v);
    if (!silent) { chrome.storage.local.set({ [key]: b.dataset.v }); saved(); }
  }));
  root.addEventListener('keydown', (e) => {                       // arrow keys move between options
    if (!/^Arrow(Left|Right|Up|Down)$/.test(e.key)) return;
    e.preventDefault();
    const at = btns.indexOf(document.activeElement);
    const i = at >= 0 ? at : btns.findIndex((b) => b.classList.contains('on'));
    const n = btns[(i + (/Right|Down/.test(e.key) ? 1 : btns.length - 1)) % btns.length];
    n.click(); n.focus();
  });
  ctl[key] = paint;
  paint(value);
}
function bindSwitch(id, key, value, text) {          // text: ['on', 'off'] when the saved value is a word, not a boolean
  const box = $('#' + id), state = document.querySelector('.set-state[data-for="' + id + '"]');
  const isOn = (v) => text ? v !== text[1] : v !== false;
  const paint = () => { if (state) state.textContent = box.checked ? 'On' : 'Off'; if (key in live) { live[key] = box.checked; drawPreview(); } };
  box.checked = isOn(value);
  paint();
  box.onchange = () => { paint(); if (!silent) { chrome.storage.local.set({ [key]: text ? text[box.checked ? 0 : 1] : box.checked }); saved(); } };
  ctl[key] = (v) => { box.checked = isOn(v); paint(); };
}
/* range input with a live value: the page follows the thumb at once, the value is saved when it is released */
function bindSlider(id, key, value) {
  const inp = $('#' + id), out = $('#' + id + 'Out');
  const show = () => { out.textContent = inp.value + ' px'; };
  inp.addEventListener('input', () => { show(); document.documentElement.style.setProperty('--dot-size', inp.value + 'px'); });
  inp.addEventListener('change', () => { if (!silent) { chrome.storage.local.set({ [key]: Number(inp.value) }); saved(); } });
  ctl[key] = (v) => { inp.value = v; show(); document.documentElement.style.setProperty('--dot-size', inp.value + 'px'); };
  ctl[key](value);
}

/* the preview is a miniature of the real side panel, drawn with the real result layout (render.js) */
function drawPreview() {
  const box = $('#previewBox');
  if (!box || typeof KHR === 'undefined') return;
  box.replaceChildren();
  const frame = el('div', 'pvf');
  frame.setAttribute('aria-hidden', 'true');

  const bar = el('div', 'pvf-bar sg-glass');
  bar.append(el('span', 'sg-logo', 'Kh'), el('b', 'pvf-title', 'Khmer Helper'));
  const gl = el('span', 'sg-icon-btn'); gl.append(icon('spell-check'));
  const ge = el('span', 'sg-icon-btn'); ge.append(icon('gear'));
  bar.append(gl, ge);

  const search = el('div', 'pvf-search');
  const field = el('div', 'sg-input pvf-input'); field.append(icon('magnifying-glass'), el('span', null, 'Type an English word or phrase'));
  search.append(field, el('span', 'sg-btn primary pvf-look', 'Look up'));

  const body = el('div', 'pvf-body');
  const card = el('div', 'sg-card pvf-card');
  const head = el('div', 'pvf-head');
  const sp = el('span', 'sg-icon-btn'); sp.append(icon('volume-high'));
  head.append(el('div', 'pvf-word', 'firewall'), sp);
  card.append(head, el('div', 'pvf-ph', '/ˈfaɪə.wɔːl/'));
  const hero = el('div', 'hero');
  hero.append(KHR.km('ជញ្ជាំងភ្លើង'));
  card.append(hero);
  card.append(KHR.build({
    gl: { cat: 'Networking', en: 'A security system that filters traffic entering or leaving a network.' },
    glKm: 'ប្រព័ន្ធសុវត្ថិភាពដែលត្រងចរាចរណ៍ចូល និងចេញពីបណ្តាញ។',
    meanings: [{ pos: 'noun', def: 'A wall built to stop a fire from spreading.', km: 'ជញ្ជាំងដែលសាងសង់ដើម្បីបញ្ឈប់ការរាលដាលនៃភ្លើង។' }],
    example: 'The firewall blocked the suspicious connection.',
    ctx: 'Configure the firewall to filter all incoming traffic.',
    lang: live.lang, showExample: live.showExample, showCtx: live.showCtx
  }));
  const edit = el('span', 'sg-btn primary pvf-save'); edit.append(icon('pen', 'fa-fw'), document.createTextNode('Edit in glossary'));
  body.append(card, edit);

  frame.append(bar, search, body);
  box.append(frame);
}

async function initSettings() {
  if (settingsReady) { drawPreview(); return; }
  settingsReady = true;
  const st = document.createElement('style'); st.textContent = KHR.css; document.head.append(st);
  const set = Object.assign({}, DEFAULTS, await chrome.storage.local.get(Object.keys(DEFAULTS)));
  Object.assign(set, SGAppearance.normalize(set));   // an old or edited value never reaches a control
  bindSwitch('autoOpen', 'autoOpen', set.autoOpen);
  bindSwitch('showExample', 'showExample', set.showExample);
  bindSwitch('showCtx', 'showCtx', set.showCtx);
  bindGlide('mode', 'mode', set.mode);
  bindGlide('onPage', 'onPage', set.onPage);
  /* the "when I select" choice only matters for On page results */
  const ON_PAGE_TEXT = {
    icon: 'Show a small Kh button next to the selection. Click it to open the translation.',
    popup: 'Open the translation card immediately, with no click. Text you select is sent to the lookup service.',
    off: 'Show nothing when you select text. Use the right-click menu or the toolbar button to translate.'
  };
  const syncOnPage = () => {
    const m = document.querySelector('#mode button.active');
    const o = document.querySelector('#onPage button.active');
    $('#onPageRow').hidden = !m || m.dataset.v !== 'card';
    if (o) $('#onPageDesc').textContent = ON_PAGE_TEXT[o.dataset.v] || '';
  };
  $('#mode').addEventListener('click', syncOnPage);
  $('#onPage').addEventListener('click', syncOnPage);
  syncOnPage();
  bindGlide('lang', 'lang', set.lang);
  bindGlide('textSize', 'textSize', set.textSize);
  $('#textSize').addEventListener('click', (e) => { const b = e.target.closest('button'); if (!b) return; if (b.dataset.v === 'normal') delete document.documentElement.dataset.textSize; else document.documentElement.dataset.textSize = b.dataset.v; });   // the preview follows at once
  bindChoice('skin', 'skin', set.skin);
  bindChoice('accent', 'accent', set.accent);
  bindChoice('theme', 'theme', set.theme);
  bindChoice('bg', 'bg', set.bg);
  bindSlider('bgSize', 'bgSize', set.bgSize);
  bindGlide('bgStrength', 'bgStrength', set.bgStrength);
  bindSwitch('bgSpot', 'bgSpot', set.bgSpot, ['on', 'off']);
  bindGlide('rate', 'rate', set.rate);
  $('#rate').addEventListener('click', (e) => { const b = e.target.closest('button'); if (b) window.KH_RATE = Number(b.dataset.v) || 0.85; });
  $('#rateTest').onclick = (e) => { KUI.speak(e.currentTarget, 'Welcome to Khmer Helper. Select any word to see its meaning.'); };
  silent = false;
  drawPreview();
  chrome.storage.onChanged.addListener((ch, area) => {      // changed elsewhere (the panel's quick mode switch): repaint the control, do not save again
    if (area !== 'local') return;
    silent = true;
    LOOK_KEYS.forEach((k) => { if (ch[k] && ch[k].newValue !== undefined && ctl[k]) ctl[k](ch[k].newValue); });
    silent = false;
  });
  $('#apReset').onclick = async () => {
    silent = true;
    const look = Object.fromEntries(LOOK_KEYS.map((k) => [k, DEFAULTS[k]]));
    LOOK_KEYS.forEach((k) => ctl[k](look[k]));
    await chrome.storage.local.set(look);
    silent = false;
    KUI.toast('Appearance reset');
  };
  $('#setReset').onclick = async () => {
    silent = true;
    Object.keys(DEFAULTS).forEach((k) => ctl[k](DEFAULTS[k]));
    await chrome.storage.local.set(DEFAULTS);
    silent = false;
    KUI.toast('Settings reset to defaults');
  };
}
/* the tab pill glides to the active tab */
function movePill(first) {
  const nav = document.querySelector('nav.sg-seg');
  const a = nav.querySelector('a.on');
  nav.classList.toggle('none', !a);
  if (!a) return;
  nav.style.setProperty('--x', a.offsetLeft + 'px');
  nav.style.setProperty('--w', a.offsetWidth + 'px');
  if (first) requestAnimationFrame(() => requestAnimationFrame(() => nav.classList.add('ready')));
}
const setBarH = () => document.documentElement.style.setProperty('--bar-h', (document.querySelector('.sg-bar')?.offsetHeight || 60) + 'px');
addEventListener('resize', () => { setBarH(); movePill(false); });

let shown = false, lastView = '';
async function show() {
  const v = currentView();
  ['glossary', 'settings'].forEach((n) => {
    const sec = $('#view-' + n);
    const on = v === n;
    sec.hidden = !on;
    if (on && lastView !== v) { sec.classList.remove('view-in'); void sec.offsetWidth; sec.classList.add('view-in'); }
    $('#tab-' + n).classList.toggle('on', on);
  });
  lastView = v;
  setBarH();
  movePill(!shown);
  shown = true;
  if (v === 'settings') await initSettings(); else GLUI.open();
}
window.addEventListener('hashchange', show);

show();
