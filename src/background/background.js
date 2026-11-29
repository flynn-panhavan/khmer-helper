/* Khmer Helper - background service worker
   Looks up words (dictionary + Khmer translation) and saves vocabulary. */
importScripts('../core/shared.js', '../data/glossary.js');

/* ---------- speed: caches that survive the service worker sleeping ----------
   tCache = English text -> Khmer, dCache = word -> dictionary entry (null = no entry).
   In-flight requests are shared, so the same text is never fetched twice at the same time. */
const CACHE_MAX = 3000;
const tCache = new Map(), tFlight = new Map();
const dCache = new Map(), dFlight = new Map();
let cacheReady = chrome.storage.local.get('khCache').then((r) => {
  const c = r.khCache || {};
  (c.t || []).forEach(([k, v]) => tCache.set(k, v));
  (c.d || []).forEach(([k, v]) => dCache.set(k, v));
}).catch(() => {});
let persistTimer = null;
function persistSoon() {
  clearTimeout(persistTimer);
  persistTimer = setTimeout(() => {
    const t = [...tCache].filter(([k]) => k.length <= 200).slice(-CACHE_MAX);
    const d = [...dCache].slice(-CACHE_MAX);
    chrome.storage.local.set({ khCache: { t, d } }).catch(() => {});
  }, 1500);
}
function remember(map, k, v) {
  map.delete(k);
  map.set(k, v);
  if (map.size > CACHE_MAX) map.delete(map.keys().next().value);   // drop the oldest
  persistSoon();
}

const queue0 = { p: Promise.resolve() };
function locked(fn) {
  const run = queue0.p.then(fn, fn);
  queue0.p = run.catch(() => {});
  return run;
}

async function fetchJson(url, ms) {
  const c = new AbortController();
  const t = setTimeout(() => c.abort(), ms);
  try {
    const r = await fetch(url, { signal: c.signal });
    if (!r.ok) { const e = new Error('HTTP ' + r.status); e.status = r.status; throw e; }
    return await r.json();
  } finally {
    clearTimeout(t);
  }
}

/* ---------- Khmer translation ----------
   Google first. If it has not answered after HEDGE_MS, MyMemory is started too and the first
   good answer wins (no more waiting for a slow request to time out before trying the next). */
const HEDGE_MS = 700;
const TRANSLATORS = [
  // Google's public web endpoint (unofficial, no key needed)
  async (text) => {
    const j = await fetchJson(
      'https://translate.googleapis.com/translate_a/single?client=gtx&sl=en&tl=km&dt=t&q=' + encodeURIComponent(text), 3500
    );
    const out = (j[0] || []).map((s) => s[0]).join('');
    if (!out) throw new Error('empty');
    return out;
  },
  // MyMemory (free, no key, 500 chars max)
  async (text) => {
    const j = await fetchJson(
      'https://api.mymemory.translated.net/get?q=' + encodeURIComponent(text.slice(0, 450)) + '&langpair=en|km', 3500
    );
    const out = j && j.responseData && j.responseData.translatedText;
    if (!out || Number(j.responseStatus) !== 200) throw new Error('bad');
    return out;
  }
];
function translateNet(text) {
  return new Promise((resolve) => {
    let done = false, next = 0, running = 0, timer = null;
    const finish = (v) => { if (done) return; done = true; clearTimeout(timer); resolve(v); };
    const launch = () => {
      if (done || next >= TRANSLATORS.length) return;
      const t = TRANSLATORS[next++];
      running++;
      clearTimeout(timer);
      if (next < TRANSLATORS.length) timer = setTimeout(launch, HEDGE_MS);
      t(text).then(finish, () => {}).finally(() => {
        running--;
        if (done) return;
        if (next < TRANSLATORS.length) launch();       // failed fast: go straight to the next one
        else if (!running) finish('');
      });
    };
    launch();
  });
}
function translate(raw) {
  const text = String(raw || '').trim();
  if (!text) return Promise.resolve('');
  if (tCache.has(text)) return Promise.resolve(tCache.get(text));
  if (tFlight.has(text)) return tFlight.get(text);
  const p = translateNet(text).then((out) => {
    tFlight.delete(text);
    if (out) remember(tCache, text, out);
    return out;
  });
  tFlight.set(text, p);
  return p;
}
const peekKm = (text) => tCache.get(String(text || '').trim()) || '';

/* ---------- word forms: "breaches" -> "breach", "attacked" -> "attack" ---------- */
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
/* glossary = built-in terms + the user's edits; reload when it changes (translations stay cached) */
let glReady = LH.refreshGlossary();
chrome.storage.onChanged.addListener((ch, area) => {
  if (area !== 'local') return;
  if (ch.glossaryUser || ch.glossaryHidden) glReady = LH.refreshGlossary();
  if (ch.words) wordsCache = null;
});
function glossaryFind(key) { return LH.findTerm(key); }   // { key, entry, form } | null (also finds full / short forms)

/* saved words, kept in memory so a lookup does not have to read the whole list from disk */
let wordsCache = null;
async function savedWords() {
  if (!wordsCache) wordsCache = await LH.getWords();
  return wordsCache;
}

/* ---------- English dictionary ---------- */
async function dictFetch(w) {
  try {
    const j = await fetchJson('https://api.dictionaryapi.dev/api/v2/entries/en/' + encodeURIComponent(w), 2500);
    if (!Array.isArray(j) || !j[0]) return null;
    const e = j[0];
    const phonetic = e.phonetic || ((e.phonetics || []).find((p) => p.text) || {}).text || '';
    const meanings = [];
    let example = '';
    for (const m of e.meanings || []) {
      const defs = m.definitions || [];
      if (defs[0]) meanings.push({ pos: m.partOfSpeech || '', def: defs[0].definition });
      if (!example) {
        const d = defs.find((x) => x.example);
        if (d) example = d.example;
      }
    }
    return { word: e.word, phonetic, meanings: meanings.slice(0, 3), example };
  } catch (e) {
    return e && e.status === 404 ? null : undefined;   // 404 = no such word (cache it); anything else = try again later
  }
}
function dictOne(w) {
  if (dCache.has(w)) return Promise.resolve(dCache.get(w));
  if (dFlight.has(w)) return dFlight.get(w);
  const p = dictFetch(w).then((r) => {
    dFlight.delete(w);
    if (r !== undefined) remember(dCache, w, r);
    return r || null;
  });
  dFlight.set(w, p);
  return p;
}
/* every word form is asked at the same time, but the answer is returned as soon as the best one
   (in order) is known: "attack" does not wait for the slower "attac" */
async function dictLookup(word) {
  const ps = stems(word).map(dictOne);
  for (const p of ps) {
    const r = await p;
    if (r) return r;
  }
  return null;
}

/* ---------- stage 1: everything that is quick (glossary, dictionary, Khmer of the word) ---------- */
async function lookup(rawText) {
  await Promise.all([glReady, cacheReady]);
  const text = rawText.replace(/\s+/g, ' ').trim();
  const key = LH.norm(text);
  const isWord = /^[A-Za-z][A-Za-z'’-]*$/.test(text);
  const found = glossaryFind(key);
  const gl = found && found.entry;
  const [dict, km] = await Promise.all([
    isWord ? dictLookup(key) : null,
    gl ? '' : translate(text)
  ]);
  // Khmer of each English meaning: use what is already cached; the rest comes from "details"
  const meanings = ((dict && dict.meanings) || []).map((m) => ({ ...m, km: peekKm(m.def) }));
  const glKm = gl ? peekKm(gl.en) : '';
  const pending = meanings.some((m) => !m.km) || !!(gl && gl.en && !glKm);
  const words = await savedWords();
  return {
    text,
    isWord,
    phonetic: (dict && dict.phonetic) || '',
    meanings,
    example: (dict && dict.example) || '',
    khmer: gl ? gl.km : km,
    glossary: gl ? { en: gl.en, km: glKm, cat: gl.cat || 'Tech', form: found.form } : null,
    pending,
    saved: !!words[key]
  };
}

/* ---------- stage 2: Khmer for the English meanings (all at once) ---------- */
async function details(rawText) {
  await Promise.all([glReady, cacheReady]);
  const text = rawText.replace(/\s+/g, ' ').trim();
  const key = LH.norm(text);
  const isWord = /^[A-Za-z][A-Za-z'’-]*$/.test(text);
  const found = glossaryFind(key);
  const gl = found && found.entry;
  const dict = isWord ? await dictLookup(key) : null;
  const [glKm, ...kms] = await Promise.all([
    gl ? translate(gl.en) : '',
    ...((dict && dict.meanings) || []).map((m) => translate(m.def))
  ]);
  return { glKm, meaningsKm: kms };
}

function saveWord(entry) {
  return locked(async () => {
    const words = await LH.getWords();
    wordsCache = null;
    const key = LH.norm(entry.text);
    const old = words[key] || {};
    words[key] = { box: 0, due: Date.now(), reviews: 0, lapses: 0, added: Date.now(), ...old, ...entry };
    await LH.setWords(words);
    return { count: Object.keys(words).length };
  });
}

/* ---------- fast path for the side panel: just the Khmer translation ---------- */
async function quickKhmer(raw) {
  await Promise.all([glReady, cacheReady]);
  const text = String(raw).replace(/\s+/g, ' ').trim();
  const found = glossaryFind(LH.norm(text));
  if (found) return found.entry.km;
  return translate(text);
}

/* start fetching the moment the text is selected, while the side panel is still opening;
   the panel's own requests then reuse these in-flight results */
function prefetch(text) {
  if (!text || text.length > 300 || !/[A-Za-z]/.test(text)) return;
  quickKhmer(text).catch(() => {});
  lookup(text).then((r) => (r.pending ? details(text) : null)).catch(() => {});
}

/* ---------- a word was selected on a page: send it to the side panel ---------- */
function handleSelected(msg, sender) {
  const tabId = sender && sender.tab && sender.tab.id;
  // open() must run right away, while the click that selected the text still counts as a user action
  if (msg.autoOpen && tabId != null) chrome.sidePanel.open({ tabId }).catch(() => {});
  prefetch(msg.text);
  return chrome.storage.session.set({
    selection: { text: msg.text, ctx: msg.ctx || '', course: msg.course || '', url: msg.url || '', ts: Date.now() }
  });
}

chrome.runtime.onMessage.addListener((msg, sender, send) => {
  if (msg && msg.type === 'selected') {
    handleSelected(msg, sender);
    send({ ok: true });
    return false;
  }
  (async () => {
    try {
      if (msg.type === 'lookup') send({ ok: true, data: await lookup(msg.text) });
      else if (msg.type === 'details') send({ ok: true, ...(await details(msg.text)) });
      else if (msg.type === 'quick') send({ ok: true, khmer: await quickKhmer(msg.text) });
      else if (msg.type === 'save') send({ ok: true, ...(await saveWord(msg.entry)) });
      else send({ ok: false });
    } catch (e) {
      send({ ok: false, error: String(e) });
    }
  })();
  return true;
});

/* ---------- right-click menu (works even when the pop-up button does not appear) ---------- */
function makeMenu() {
  chrome.contextMenus.removeAll(() => {
    chrome.contextMenus.create({
      id: 'khmer-helper-translate',
      title: 'Translate "%s" with Khmer Helper',
      contexts: ['selection']
    });
  });
}
let modeCache = 'panel';
chrome.storage.local.get('mode').then((r) => { modeCache = r.mode || 'panel'; });
chrome.storage.onChanged.addListener((ch, area) => { if (area === 'local' && ch.mode) modeCache = ch.mode.newValue || 'panel'; });

chrome.contextMenus.onClicked.addListener((info, tab) => {
  if (info.menuItemId !== 'khmer-helper-translate' || !tab) return;
  if (modeCache === 'panel') {
    handleSelected({ text: String(info.selectionText || '').trim(), autoOpen: true, url: info.pageUrl || '', course: tab.title || '' }, { tab });
    return;
  }
  chrome.tabs.sendMessage(tab.id, { type: 'showFromMenu', text: info.selectionText || '' },
    typeof info.frameId === 'number' ? { frameId: info.frameId } : undefined,
    () => void chrome.runtime.lastError);
});

function init() {
  chrome.action.setBadgeText({ text: '' });
  makeMenu();
  // clicking the toolbar icon opens the side panel
  chrome.sidePanel.setPanelBehavior({ openPanelOnActionClick: true }).catch(() => {});
}
chrome.runtime.onInstalled.addListener(init);
chrome.runtime.onStartup.addListener(init);
