/* Khmer Helper PDF reader.
   Chrome's own PDF viewer does not let extensions read selected text, so PDFs are drawn here with pdf.js instead.
   Every page has a real text layer, so selecting a word works like on any web page: the selection (and the sentence
   around it) is sent to the side panel with the same 'selected' message the content script uses. */
const $ = (s) => document.querySelector(s);
const pdfjs = window['pdfjs-dist/build/pdf'];
pdfjs.GlobalWorkerOptions.workerSrc = chrome.runtime.getURL('src/vendor/pdfjs/pdf.worker.min.js');
const VENDOR = chrome.runtime.getURL('src/vendor/pdfjs/');

const MIN_ZOOM = 0.4, MAX_ZOOM = 4, KEEP_RENDERED = 10;
let doc = null, pages = [], io = null;
let zoom = 1, fit = true, srcUrl = '', docName = '';
let autoOpen = true, lastSent = '', lastSentAt = 0;
let openToken = 0;

function toast(msg, ms = 2600) {
  const t = $('#toast');
  t.textContent = msg; t.hidden = false;
  clearTimeout(toast.t);
  toast.t = setTimeout(() => { t.hidden = true; }, ms);
}
function send(msg) {
  return new Promise((resolve) => {
    try { chrome.runtime.sendMessage(msg, (r) => resolve(chrome.runtime.lastError ? null : r)); }
    catch (e) { resolve(null); }
  });
}
function nameFromUrl(u) {
  try {
    const p = decodeURIComponent(new URL(u).pathname.split('/').pop() || '');
    return p || new URL(u).hostname;
  } catch (e) { return u; }
}

/* ---------- settings ---------- */
try {
  chrome.storage.local.get('autoOpen').then((r) => { autoOpen = r.autoOpen !== false; });
  chrome.storage.onChanged.addListener((ch, area) => { if (area === 'local' && ch.autoOpen) autoOpen = ch.autoOpen.newValue !== false; });
} catch (e) {}

/* remembers the page and zoom for each PDF link (not for files picked from disk) */
const POS_KEY = 'pdfPos';
async function loadPos(url) {
  if (!url) return null;
  try { return ((await chrome.storage.local.get(POS_KEY))[POS_KEY] || {})[url] || null; } catch (e) { return null; }
}
let saveTimer = null;
function savePosSoon() {
  if (!srcUrl || !doc) return;
  clearTimeout(saveTimer);
  saveTimer = setTimeout(async () => {
    try {
      const all = (await chrome.storage.local.get(POS_KEY))[POS_KEY] || {};
      delete all[srcUrl];
      all[srcUrl] = { page: curPage(), zoom: fit ? 0 : zoom };
      const keys = Object.keys(all);
      keys.slice(0, Math.max(0, keys.length - 40)).forEach((k) => delete all[k]);   // keep the latest 40
      await chrome.storage.local.set({ [POS_KEY]: all });
    } catch (e) {}
  }, 800);
}

/* ---------- loading ---------- */
function showStart(msg) {
  $('#start').hidden = false; $('#pages').hidden = true; $('#tools').hidden = true;
  const m = $('#startMsg');
  m.hidden = !msg; m.textContent = msg || '';
}
async function fetchPdf(url) {
  let res;
  try { res = await fetch(url, { credentials: 'include' }); }
  catch (e) {
    if (/^file:/i.test(url)) throw new Error('Chrome blocks this file. Turn on "Allow access to file URLs" for Khmer Helper in chrome://extensions, or choose the file with the button above.');
    throw new Error('Could not download the PDF (the site may block it, or you are offline). Save the PDF and choose the file instead.');
  }
  if (!res.ok) throw new Error('The server answered ' + res.status + '. Check the link, or choose the file instead.');
  return res.arrayBuffer();
}
async function openData(data, name, url, remember) {
  const token = ++openToken;
  if (doc) { try { doc.destroy(); } catch (e) {} }
  teardown();
  let d;
  try {
    d = await pdfjs.getDocument({
      data, cMapUrl: VENDOR + 'cmaps/', cMapPacked: true, standardFontDataUrl: VENDOR + 'standard_fonts/',
      isEvalSupported: false, enableXfa: false      // the extension's security policy does not allow eval
    }).promise;
  } catch (e) {
    const pw = e && e.name === 'PasswordException';
    throw new Error(pw ? 'This PDF is password protected. Khmer Helper cannot open it.' : 'This file is not a PDF that can be opened.');
  }
  if (token !== openToken) return;
  doc = d; srcUrl = url || ''; docName = name || 'PDF';
  let title = docName;
  try { const m = await d.getMetadata(); const t = m && m.info && m.info.Title; if (t && String(t).trim().length > 2 && !/^(untitled|microsoft word.*)$/i.test(String(t).trim())) title = String(t).trim(); } catch (e) {}
  if (token !== openToken) return;
  docName = title;
  $('#title').textContent = title;
  document.title = title + ' · Khmer Helper';
  $('#pageCount').textContent = '/ ' + d.numPages;
  $('#pageNo').max = d.numPages;
  const pos = remember ? await loadPos(srcUrl) : null;
  if (token !== openToken) return;
  await buildPages(pos);
}
async function openUrl(url) {
  showStart();
  $('#startMsg').hidden = true;
  const spinner = $('#urlForm button'); spinner.disabled = true;
  try {
    const data = await fetchPdf(url);
    await openData(data, nameFromUrl(url), url, true);
  } catch (e) { showStart(e.message || String(e)); }
  finally { spinner.disabled = false; }
}
async function openFile(file) {
  if (!file) return;
  try {
    await openData(await file.arrayBuffer(), file.name, '', false);
  } catch (e) { showStart(e.message || String(e)); }
}

/* ---------- pages ---------- */
function teardown() {
  if (io) io.disconnect();
  pages.forEach((p) => { try { p.page && p.page.cleanup(); } catch (e) {} });
  pages = [];
  ocrQueue.length = 0; ocrBar();
  $('#pages').replaceChildren();
}
function viewerWidth() { return Math.max(240, $('#viewer').clientWidth - 32); }

async function buildPages(pos) {
  const box = $('#pages');
  $('#start').hidden = true; box.hidden = false; $('#tools').hidden = false;
  const first = await doc.getPage(1);
  const v1 = first.getViewport({ scale: 1 });
  if (pos && pos.zoom) { fit = false; zoom = clamp(pos.zoom); } else { fit = true; zoom = fitZoom(v1.width); }
  pages = [];
  for (let i = 1; i <= doc.numPages; i++) {
    const div = document.createElement('div');
    div.className = 'page'; div.dataset.n = i;
    div.setAttribute('aria-label', 'Page ' + i);
    box.append(div);
    pages.push({ n: i, div, w: v1.width, h: v1.height, page: i === 1 ? first : null, rendered: false, token: 0, items: [], divs: [] });
  }
  layout();
  watch();
  const target = pos && pos.page > 1 ? Math.min(pos.page, doc.numPages) : 1;
  if (target > 1) goTo(target, true);
  $('#viewer').focus({ preventScroll: true });
  measureAll();     // real sizes of the other pages (they can differ), a few at a time
}
async function measureAll() {
  const my = openToken;
  for (const p of pages) {
    if (my !== openToken) return;
    if (p.page) continue;
    try { p.page = await doc.getPage(p.n); } catch (e) { continue; }
    const v = p.page.getViewport({ scale: 1 });
    if (v.width !== p.w || v.height !== p.h) { p.w = v.width; p.h = v.height; sizeOne(p); }
    if (p.n % 20 === 0) await new Promise((r) => setTimeout(r)); // let the page breathe on long documents
  }
}
const clamp = (z) => Math.min(MAX_ZOOM, Math.max(MIN_ZOOM, z));
function fitZoom(w) { return Math.min(clamp(viewerWidth() / w), 1.6); }   // fit the width, but never huge on a wide screen
function sizeOne(p) {
  p.div.style.width = Math.floor(p.w * zoom) + 'px';
  p.div.style.height = Math.floor(p.h * zoom) + 'px';
  p.div.style.setProperty('--scale-factor', zoom);
}
function layout() {
  pages.forEach(sizeOne);
  $('#zoomVal').textContent = Math.round(zoom * 100) + '%';
}

/* draw a page only while it is near the screen; far pages are released so a long PDF stays light */
function watch() {
  if (io) io.disconnect();
  io = new IntersectionObserver((entries) => {
    for (const e of entries) {
      const p = pages[Number(e.target.dataset.n) - 1];
      if (e.isIntersecting) renderPage(p); else p.visible = false;
    }
    trim();
  }, { root: $('#viewer'), rootMargin: '1400px 0px' });
  pages.forEach((p) => { p.visible = false; io.observe(p.div); });
}
function trim() {
  const done = pages.filter((p) => p.rendered && !p.visible);
  if (done.length <= KEEP_RENDERED) return;
  const cur = curPage();
  done.sort((a, b) => Math.abs(b.n - cur) - Math.abs(a.n - cur));
  done.slice(0, done.length - KEEP_RENDERED).forEach(release);
}
function release(p) {
  p.token++; p.rendered = false;
  p.div.replaceChildren();
  if (p.page) { try { p.page.cleanup(); } catch (e) {} }
}
async function renderPage(p) {
  p.visible = true;
  if (p.rendered) return;
  p.rendered = true;
  const my = ++p.token;
  try {
    if (!p.page) p.page = await doc.getPage(p.n);
    if (my !== p.token) return;
    const viewport = p.page.getViewport({ scale: zoom });
    const dpr = Math.min(window.devicePixelRatio || 1, 2);
    const canvas = document.createElement('canvas');
    canvas.width = Math.floor(viewport.width * dpr);
    canvas.height = Math.floor(viewport.height * dpr);
    const text = document.createElement('div');
    text.className = 'textLayer';
    p.div.replaceChildren(canvas, text);
    await p.page.render({
      canvasContext: canvas.getContext('2d'), viewport,
      transform: dpr !== 1 ? [dpr, 0, 0, dpr, 0, 0] : null
    }).promise;
    if (my !== p.token) return;
    const content = await p.page.getTextContent();
    if (my !== p.token) return;
    p.items = content.items; p.divs = [];
    await pdfjs.renderTextLayer({ textContentSource: content, container: text, viewport, textDivs: p.divs }).promise;
    if (my !== p.token) return;
    markHits(p);
    // a scanned page has no text at all: read the words off the picture instead
    const chars = content.items.reduce((n, it) => n + (it.str || '').trim().length, 0);
    if (chars < 15) { p.scanned = true; if (p.ocr) drawOcr(p, my); else queueOcr(p); }
  } catch (e) {
    if (my !== p.token || (e && e.name === 'RenderingCancelledException')) return;
    p.rendered = false;
    const m = document.createElement('div'); m.className = 'ph-msg'; m.textContent = 'This page could not be drawn.';
    p.div.replaceChildren(m);
  }
}
function rerenderAll() {
  pages.forEach((p) => { const was = p.visible; release(p); p.visible = was; });
  pages.forEach((p) => { if (p.visible) renderPage(p); });
}

/* ---------- scanned pages: OCR (tesseract.js, English, bundled) ----------
   The words are found once per page (in PDF units, so zoom does not redo it) and laid over the picture as invisible text. */
const OCR_SCALE = 2.5;
const TESS = chrome.runtime.getURL('src/vendor/tesseract');
let ocrWorker = null, ocrRunning = false, ocrFailed = false;
const ocrQueue = [];
function ocrBar(msg) {
  const b = $('#ocrBar');
  b.hidden = !msg; b.textContent = msg || '';
}
function getOcr() {
  if (!ocrWorker) {
    ocrWorker = Tesseract.createWorker('eng', 1, {
      workerPath: TESS + '/worker.min.js', corePath: TESS, langPath: TESS + '/lang',
      workerBlobURL: false, gzip: true, cacheMethod: 'none'
    });
  }
  return ocrWorker;
}
function queueOcr(p) {
  if (ocrFailed || p.ocrState) return;
  p.ocrState = 'queued';
  ocrQueue.push(p);
  runOcr();
}
async function runOcr() {
  if (ocrRunning) return;
  ocrRunning = true;
  const my = openToken;
  try {
    while (ocrQueue.length && my === openToken) {
      const cur = curPage();
      ocrQueue.sort((a, b) => Math.abs(a.n - cur) - Math.abs(b.n - cur));
      const p = ocrQueue.shift();
      if (!p.rendered) { p.ocrState = null; continue; }      // scrolled far away already: it asks again when it is drawn
      p.ocrState = 'running';
      ocrBar('Scanned PDF: reading the words on page ' + p.n + '… ' + (ocrQueue.length ? '(' + ocrQueue.length + ' more nearby) ' : '') + 'កំពុងអានពាក្យ');
      const token = p.token;
      try {
        const vp = p.page.getViewport({ scale: OCR_SCALE });
        const c = document.createElement('canvas');
        c.width = Math.floor(vp.width); c.height = Math.floor(vp.height);
        await p.page.render({ canvasContext: c.getContext('2d'), viewport: vp }).promise;
        const w = await getOcr();
        const { data } = await w.recognize(c);
        c.width = c.height = 0;
        p.ocr = ocrLines(data);
        p.ocrState = 'done';
        if (my === openToken && p.token === token && p.rendered) drawOcr(p, token);
      } catch (e) {
        p.ocrState = null;
        if (my !== openToken) break;
        ocrFailed = true; ocrQueue.length = 0;
        ocrBar('Could not read this scanned PDF (' + ((e && e.message) || e) + ').');
        setTimeout(() => ocrBar(), 6000);
        ocrRunning = false;
        return;
      }
    }
  } finally { ocrRunning = false; }
  ocrBar();
}
/* tesseract result -> lines of words, in PDF units (scale 1) */
function ocrLines(data) {
  let lines = data.lines;
  if (!lines && data.blocks) lines = data.blocks.flatMap((b) => b.paragraphs.flatMap((pa) => pa.lines));
  return (lines || []).map((ln) => (ln.words || [])
    .filter((w) => w.text && w.text.trim() && w.confidence >= 35 && w.bbox.y1 > w.bbox.y0 && w.bbox.x1 > w.bbox.x0)
    .map((w) => ({ t: w.text.trim(), x: w.bbox.x0 / OCR_SCALE, y: w.bbox.y0 / OCR_SCALE, w: (w.bbox.x1 - w.bbox.x0) / OCR_SCALE, h: (w.bbox.y1 - w.bbox.y0) / OCR_SCALE })))
    .filter((l) => l.length);
}
function drawOcr(p, token) {
  if (token !== p.token || !p.ocr || !p.div.isConnected) return;
  const old = p.div.querySelector('.ocrLayer'); if (old) old.remove();
  const layer = document.createElement('div');
  layer.className = 'ocrLayer';
  const made = [];
  p.ocr.forEach((line) => {
    const top = Math.min(...line.map((w) => w.y)), hh = Math.max(...line.map((w) => w.h));   // one size per line: words like "router" have no tall letters
    line.forEach((wd, i) => {
      const sp = document.createElement('span');
      sp.textContent = wd.t;
      sp.style.left = (wd.x * zoom) + 'px';
      sp.style.top = (top * zoom) + 'px';
      sp.style.fontSize = (hh * zoom * 0.78) + 'px';
      layer.append(sp);
      if (i < line.length - 1) layer.append(' ');
      made.push([sp, wd.w * zoom]);
    });
    layer.append(document.createElement('br'));
  });
  p.div.append(layer);
  const widths = made.map(([sp]) => sp.offsetWidth || 1);            // measure all, then write all: one layout pass
  made.forEach(([sp, want], i) => { sp.style.transform = 'scaleX(' + (want / widths[i]).toFixed(3) + ')'; });
}

/* ---------- navigation and zoom ---------- */
function curPage() {
  const v = $('#viewer'), mid = v.scrollTop + v.clientHeight / 3;
  let lo = 0, hi = pages.length - 1;
  while (lo < hi) {                      // pages are in order: binary search the first one that ends below the line
    const m = (lo + hi) >> 1, d = pages[m].div;
    if (d.offsetTop + d.offsetHeight < mid) lo = m + 1; else hi = m;
  }
  return pages.length ? pages[lo].n : 1;
}
function goTo(n, instant) {
  const p = pages[Math.min(Math.max(1, n), pages.length) - 1];
  if (p) $('#viewer').scrollTo({ top: p.div.offsetTop - 12, behavior: instant ? 'auto' : 'smooth' });
}
function setZoom(z, isFit) {
  if (!doc) return;
  const v = $('#viewer'), n = curPage(), p = pages[n - 1];
  const within = p ? (v.scrollTop - p.div.offsetTop) / Math.max(1, p.div.offsetHeight) : 0;   // keep the reading place
  fit = !!isFit; zoom = clamp(z);
  layout();
  rerenderAll();
  if (p) v.scrollTop = p.div.offsetTop + within * p.div.offsetHeight;
  savePosSoon();
}
const fitNow = () => doc && setZoom(fitZoom(pages[curPage() - 1].w), true);
$('#zoomIn').onclick = () => setZoom(zoom * 1.2);
$('#zoomOut').onclick = () => setZoom(zoom / 1.2);
$('#zoomVal').onclick = fitNow;
let rz = null;
window.addEventListener('resize', () => { if (fit && doc) { clearTimeout(rz); rz = setTimeout(fitNow, 150); } });
$('#viewer').addEventListener('wheel', (e) => {
  if (!e.ctrlKey || !doc) return;
  e.preventDefault();
  setZoom(zoom * (e.deltaY < 0 ? 1.1 : 1 / 1.1));
}, { passive: false });
$('#pageNo').addEventListener('change', (e) => goTo(Number(e.target.value) || 1));
$('#viewer').addEventListener('scroll', () => {
  if (!doc) return;
  const n = curPage();
  if (document.activeElement !== $('#pageNo')) $('#pageNo').value = n;
  savePosSoon();
}, { passive: true });
document.addEventListener('keydown', (e) => {
  const typing = /^(INPUT|TEXTAREA)$/.test((e.target || {}).tagName);
  if ((e.ctrlKey || e.metaKey) && /^[-=+_0]$/.test(e.key) && doc) {
    e.preventDefault();
    if (e.key === '0') fitNow(); else setZoom(e.key === '-' || e.key === '_' ? zoom / 1.2 : zoom * 1.2);
  } else if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'f' && doc) {
    e.preventDefault(); openFind();
  } else if (!typing && doc && (e.key === 'PageDown' || e.key === 'PageUp' || e.key === 'Home' || e.key === 'End')) {
    return;     // the browser scrolls; the page number follows the scroll
  } else if (e.key === 'Escape') {
    closeFind();
  }
});

/* ---------- find (matches whole text pieces, not words split across lines) ---------- */
let hitQ = '', hits = [], hitAt = -1, textCache = null;
async function allText() {
  if (textCache && textCache.doc === doc) return textCache.list;
  const list = [];
  for (let i = 1; i <= doc.numPages; i++) {
    const pg = await doc.getPage(i);
    const c = await pg.getTextContent();
    list.push(c.items.map((it) => (it.str || '').toLowerCase()));
    if (i % 25 === 0) await new Promise((r) => setTimeout(r));
  }
  textCache = { doc, list };
  return list;
}
function openFind() { $('#findBar').hidden = false; $('#findQ').focus(); $('#findQ').select(); }
function closeFind() { $('#findBar').hidden = true; hitQ = ''; hits = []; hitAt = -1; $('#findInfo').textContent = ''; pages.forEach(markHits); }
function markHits(p) {
  (p.divs || []).forEach((d) => d && d.classList && d.classList.remove('hit', 'cur'));
  if (!hitQ) return;
  const idxs = new Map();
  p.divs.forEach((d, i) => idxs.set(d, i));
  hits.forEach((h, k) => {
    if (h.page !== p.n) return;
    const d = textDivFor(p, h.item);
    if (d) { d.classList.add('hit'); if (k === hitAt) d.classList.add('cur'); }
  });
}
/* textDivs line up with text items one to one, except for empty marked-content entries */
function textDivFor(p, itemIdx) {
  let seen = -1;
  for (const d of p.divs) { if (d.nodeName === 'SPAN' && !d.classList.contains('markedContent')) { seen++; if (seen === itemIdx) return d; } }
  return null;
}
async function runFind(dir) {
  const q = $('#findQ').value.toLowerCase().trim();
  if (!q || !doc) return;
  if (q !== hitQ) {
    hitQ = q; hits = []; hitAt = -1;
    $('#findInfo').textContent = 'Searching…';
    const list = await allText();
    list.forEach((items, pi) => items.forEach((s, ii) => { if (s.includes(q)) hits.push({ page: pi + 1, item: ii }); }));
    const here = curPage();
    hitAt = Math.max(-1, hits.findIndex((h) => h.page >= here) - 1);   // so "next" lands on the first match from here
  }
  if (!hits.length) { $('#findInfo').textContent = 'No matches'; pages.forEach(markHits); return; }
  hitAt = (hitAt + dir + hits.length) % hits.length;
  $('#findInfo').textContent = (hitAt + 1) + ' of ' + hits.length;
  const h = hits[hitAt];
  goTo(h.page);
  pages.forEach(markHits);
  setTimeout(() => { const p = pages[h.page - 1]; const d = p && textDivFor(p, h.item); if (d) d.scrollIntoView({ block: 'center', behavior: 'smooth' }); }, 350);
}
$('#findBtn').onclick = openFind;
$('#findClose').onclick = closeFind;
$('#findBar').addEventListener('submit', (e) => { e.preventDefault(); runFind(1); });
$('#findPrev').onclick = () => runFind(-1);
$('#findQ').addEventListener('input', () => { hitQ = ''; });

/* ---------- selection -> side panel ---------- */
function clean(s) { return String(s).replace(/([A-Za-z])-\s*\n\s*(?=[a-z])/g, '$1').replace(/\s+/g, ' ').trim(); }
function pageOf(node) {
  const e = node && (node.nodeType === 1 ? node : node.parentElement);
  return e && e.closest ? e.closest('.page') : null;
}
/* the sentence around the selection, read from the same page's text */
function sentenceAround(sel, text) {
  try {
    const pg = pageOf(sel.anchorNode);
    if (!pg) return '';
    const spans = [...pg.querySelectorAll('.textLayer > span:not(.markedContent), .ocrLayer > span')];
    const full = clean(spans.map((s) => s.textContent).join(' ').replace(/([A-Za-z])-\s(?=[a-z])/g, '$1'));
    const idx = full.toLowerCase().indexOf(text.toLowerCase());
    if (idx < 0) return '';
    let s = idx, e = idx + text.length;
    while (s > 0 && !/[.!?]/.test(full[s - 1])) s--;
    while (e < full.length && !/[.!?]/.test(full[e])) e++;
    const out = full.slice(s, e + 1).trim();
    return out.length > text.length + 3 && out.length <= 240 ? out : '';
  } catch (e) { return ''; }
}
function onSelect() {
  const sel = window.getSelection();
  if (!sel || !sel.rangeCount || sel.isCollapsed) return;
  if (!pageOf(sel.anchorNode)) return;
  const text = clean(sel.toString());
  if (!text || text.length > 300 || !/[A-Za-z]/.test(text)) return;
  if (lastSent === text && Date.now() - lastSentAt < 1500) return;
  lastSent = text; lastSentAt = Date.now();
  const ctx = text.split(' ').length <= 8 ? sentenceAround(sel, text) : '';
  send({ type: 'selected', text, ctx, autoOpen, course: docName, url: srcUrl || location.href });
}
$('#viewer').addEventListener('mouseup', () => setTimeout(onSelect, 10));
$('#viewer').addEventListener('mousedown', () => { lastSent = ''; });
$('#viewer').addEventListener('keyup', (e) => { if (e.shiftKey || /^Arrow/.test(e.key)) setTimeout(onSelect, 10); });
$('#viewer').addEventListener('touchend', () => setTimeout(onSelect, 300));

/* ---------- opening files ---------- */
$('#chooseBtn').onclick = $('#openFile').onclick = () => $('#file').click();
$('#file').onchange = (e) => { openFile(e.target.files[0]); e.target.value = ''; };
$('#urlForm').addEventListener('submit', (e) => {
  e.preventDefault();
  const v = $('#urlQ').value.trim();
  if (!v) return;
  if (!/^(https?|file):/i.test(v)) { showStart('Paste a link that starts with http:// or https://'); return; }
  openUrl(v);
});
['dragenter', 'dragover'].forEach((t) => document.addEventListener(t, (e) => { e.preventDefault(); $('#drop').classList.add('over'); }));
['dragleave', 'drop'].forEach((t) => document.addEventListener(t, (e) => { e.preventDefault(); $('#drop').classList.remove('over'); }));
document.addEventListener('drop', (e) => {
  const f = [...(e.dataTransfer.files || [])].find((x) => /pdf$/i.test(x.type) || /\.pdf$/i.test(x.name));
  if (f) openFile(f); else toast('Drop a PDF file');
});
$('#panelBtn').onclick = async () => {
  try { const t = await chrome.tabs.getCurrent(); if (t) await chrome.sidePanel.open({ tabId: t.id }); }
  catch (e) { toast('Click the Khmer Helper icon in the toolbar to open the panel.'); }
};

/* ---------- start ---------- */
(() => {
  const f = new URLSearchParams(location.search).get('file');
  if (f) { $('#urlQ').value = f; openUrl(f); } else showStart();
})();
