/* Glossary manager: search, filter, add, edit, delete (with undo), restore, import / export.
   Reads built-in terms (glossary.js) merged with the user's changes (see LH.* in shared.js).
   UI: terms grouped A-Z, colour-coded categories, search highlight, bulk-action bar, animated list changes. */
const GLUI = (() => {
  const g = (s) => document.querySelector(s);
  const mk = (tag, cls, text) => { const e = document.createElement(tag); if (cls) e.className = cls; if (text != null) e.textContent = text; return e; };
  const ic = (name, extra) => { const i = document.createElement('i'); i.className = 'fa-solid fa-' + name + (extra ? ' ' + extra : ''); i.setAttribute('aria-hidden', 'true'); return i; };
  const ib = (name, label, fn, cls) => { const b = mk('button', 'sg-icon-btn' + (cls ? ' ' + cls : '')); b.type = 'button'; b.setAttribute('aria-label', label); b.title = label; b.append(ic(name, 'fa-fw')); b.onclick = fn; return b; };
  const reduced = () => !!(window.SGM && SGM.REDUCED && SGM.REDUCED.matches);
  const wait = (ms) => new Promise((r) => setTimeout(r, ms));

  let all = {};                       // every term with status
  let rowEls = new Map();             // term -> row element (for animations)
  const st = { status: 'all', cat: 'all', q: '', sel: new Set(), ready: false, flash: null, active: '' };
  let autoOpen = true;     // same setting as the on-page selection: open the side panel by itself

  /* ---------- data ---------- */
  async function load() {
    all = await LH.refreshGlossary();
    const n = Object.values(all).filter((v) => v.status !== 'deleted').length;
    const c = g('#glCount'); if (c) tween(c, n);
    drawSave();
  }

  /* ---------- save into glossary.js ---------- */
  async function drawSave() {
    const b = g('#gSave'); if (!b) return;
    const { user, hidden } = await LH.glossaryData();
    const r = await chrome.storage.local.get('glossarySavedSig');
    const n = Object.keys(user).length + hidden.length;
    const pending = n && r.glossarySavedSig !== LH.glossarySig(user, hidden);
    g('#gSaveN').textContent = pending ? n : '';
    b.classList.toggle('primary', !!pending);
    b.disabled = !LHFile.supported();
    if (b.disabled) b.title = 'This browser cannot write files. Use Export.';
  }
  async function saveToFile(forcePick) {
    const { user, hidden } = await LH.glossaryData();
    if (!forcePick && !Object.keys(user).length && !hidden.length) { toast('No changes to save yet'); return; }
    try {
      const r = await LHFile.save(user, hidden, forcePick);
      if (r.none) { await chrome.storage.local.set({ glossarySavedSig: LH.glossarySig(user, hidden) }); await drawSave(); toast(r.name + ' already has all your changes'); return; }
      await chrome.storage.local.set({ glossarySavedSig: LH.glossarySig(user, hidden) });
      await drawSave();
      const parts = [];
      if (r.added) parts.push(r.added + ' added');
      if (r.replaced) parts.push(r.replaced + ' edited');
      if (r.removed) parts.push(r.removed + ' deleted');
      toast('Saved to ' + r.name + ' (' + parts.join(', ') + '). Reload the extension to load the new file.');
    } catch (err) {
      if (err && err.name === 'AbortError') return;                  // picker closed
      toast(String(err && err.message || err), null, 'error');
    }
  }
  function matches(v, status) {
    if (status === 'all') return v.status !== 'deleted';
    if (status === 'abbr') return v.status !== 'deleted' && !!(v.full || v.short);
    if (status === 'builtin') return v.status === 'builtin';
    if (status === 'mine') return v.status === 'custom' || v.status === 'edited';
    return v.status === 'deleted';
  }
  /* The filtered, sorted list is cached: it only changes when the data, the status, the category or the search text change.
     Search text is normalised once per term per data load (not once per keystroke), and sorting uses one shared collator. */
  const collate = new Intl.Collator().compare;
  let hay = new Map(), hayFor = null, cache = { all: null, status: '', cat: '', q: '', list: [] };
  function haystack(k, v) {
    let h = hay.get(k);
    if (h === undefined) { h = [k, v.km, v.en, v.cat, v.full, v.short].filter(Boolean).map(LH.norm).join('\u0001'); hay.set(k, h); }
    return h;
  }
  function visible() {
    const q = LH.norm(st.q);
    if (cache.all === all && cache.status === st.status && cache.cat === st.cat && cache.q === q) return cache.list;
    if (hayFor !== all) { hay = new Map(); hayFor = all; }
    const list = Object.entries(all)
      .filter(([k, v]) => matches(v, st.status) && (st.cat === 'all' || (v.cat || 'Other') === st.cat) && (!q || haystack(k, v).includes(q)))
      .sort((a, b) => collate(a[0], b[0]));
    cache = { all, status: st.status, cat: st.cat, q, list };
    return list;
  }

  /* ---------- small helpers ---------- */
  function tween(el, to) {
    const from = parseInt(el.textContent, 10) || 0;
    cancelAnimationFrame(el._raf);
    if (from === to || reduced()) { el.textContent = to; return; }
    const t0 = performance.now(), dur = 380;
    const step = (t) => {
      const p = Math.min(1, (t - t0) / dur);
      el.textContent = Math.round(from + (to - from) * (1 - Math.pow(1 - p, 3)));
      if (p < 1) el._raf = requestAnimationFrame(step);
    };
    el._raf = requestAnimationFrame(step);
  }
  const TONES = ['accent', 'lock', 'ok', 'warn'];
  const FIXED = { cybersecurity: 'accent', computer: 'lock', networking: 'ok', soc: 'warn' };
  function tone(cat) {
    const k = (cat || 'Other').toLowerCase();
    if (FIXED[k]) return FIXED[k];
    if (k === 'other') return '';
    let h = 0; for (const ch of k) h = (h * 31 + ch.charCodeAt(0)) >>> 0;
    return TONES[h % TONES.length];
  }
  function hl(text, q) {                       // highlight matches without innerHTML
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
  function speak(btn, text) {
    try {
      speechSynthesis.cancel();
      const u = new SpeechSynthesisUtterance(text);
      u.lang = 'en-US'; u.rate = window.KH_RATE || 0.85;
      speak.cur = u;
      btn.classList.add('is-playing');
      const off = () => { if (speak.cur === u) btn.classList.remove('is-playing'); };
      u.onend = off; u.onerror = off;
      speechSynthesis.speak(u);
    } catch (e) {}
  }

  function toast(msg, undo, kind) {
    document.querySelectorAll('.gtoast').forEach((t) => t.remove());
    const ms = undo || msg.length > 60 ? 6000 : 3200;
    const t = mk('div', 'sg-glass sg-toast gtoast' + (kind === 'error' ? ' error' : ''));
    t.setAttribute('role', 'status');
    t.append(ic(kind === 'error' ? 'circle-exclamation' : 'circle-check', 'fa-fw'), mk('span', null, msg));
    let bar = null;
    const dismiss = () => { clearTimeout(timer); t.classList.add('is-out'); setTimeout(() => t.remove(), 220); };
    if (undo) {
      const u = mk('button', 'sg-btn ghost sm', 'Undo'); u.type = 'button';
      u.onclick = async () => { clearTimeout(timer); t.remove(); await undo(); };
      bar = mk('span', 'gtoast-bar'); bar.style.setProperty('--d', ms + 'ms');
      t.append(u, bar);
    }
    let timer, left = ms, began = 0;
    const start = () => { began = Date.now(); timer = setTimeout(dismiss, left); if (bar) bar.style.animationPlayState = 'running'; };
    const pause = () => { clearTimeout(timer); left -= Date.now() - began; if (bar) bar.style.animationPlayState = 'paused'; };
    t.addEventListener('mouseenter', pause); t.addEventListener('mouseleave', start);
    document.body.append(t);
    start();
  }

  function dialog(title, body, actions) {
    const root = g('#overlay');
    const opener = document.activeElement;
    const scrim = mk('div', 'sg-scrim gscrim');
    const d = mk('div', 'sg-glass sg-dialog gdialog');
    d.setAttribute('role', 'dialog'); d.setAttribute('aria-modal', 'true'); d.setAttribute('aria-label', title);
    const scroller = mk('div', 'gbody'); scroller.append(body);
    d.append(mk('h2', 'sg-h2', title), scroller);
    const row = mk('div', 'gactions');
    let closed = false;
    const close = () => {
      if (closed) return; closed = true;
      document.removeEventListener('keydown', onKey, true);
      scrim.classList.add('is-out');
      setTimeout(() => { scrim.remove(); if (opener && opener.isConnected) opener.focus(); }, 170);
    };
    actions.forEach(([label, cls, fn]) => {
      const b = mk('button', 'sg-btn ' + cls, label); b.type = 'button';
      b.onclick = () => fn(close);
      row.append(b);
    });
    d.append(row);
    scrim.append(d);
    scrim.addEventListener('mousedown', (e) => { if (e.target === scrim) close(); });
    const onKey = (e) => {
      if (e.key === 'Escape') { e.stopPropagation(); close(); return; }
      if (e.key !== 'Tab') return;                       // keep focus inside the dialog
      const f = [...d.querySelectorAll('button,input,textarea')].filter((x) => !x.disabled && x.offsetParent !== null);
      if (!f.length) return;
      const first = f[0], last = f[f.length - 1];
      if (e.shiftKey && document.activeElement === first) { e.preventDefault(); last.focus(); }
      else if (!e.shiftKey && document.activeElement === last) { e.preventDefault(); first.focus(); }
    };
    document.addEventListener('keydown', onKey, true);
    root.append(scrim);
    const first = d.querySelector('input:not([disabled]),textarea');
    (first || row.lastChild).focus();
    return { close, dialog: d };
  }

  function confirmBox(title, text, okLabel, danger, fn) {
    const p = mk('p', 'sg-desc', text);
    p.style.margin = '8px 0 0'; p.style.fontSize = '13px';
    dialog(title, p, [['Cancel', 'ghost', (c) => c()], [okLabel, danger ? 'gdanger' : 'primary', async (c) => { c(); await fn(); }]]);
  }

  /* ---------- add / edit dialog ---------- */
  function field(label, id, control, hint) {
    const w = mk('div', 'gfield');
    const l = mk('label', 'sg-label', label); l.htmlFor = id;
    w.append(l, control);
    if (hint) w.append(mk('div', 'sg-desc', hint));
    return w;
  }
  function editor(key, draft) {
    const cur = key ? all[key] : null;
    const isBuiltIn = !!(cur && (cur.status === 'builtin' || cur.status === 'edited'));
    const v = cur || draft || {};
    const term = mk('input', 'sg-input'); term.id = 'gfTerm'; term.value = key || v.term || ''; term.autocomplete = 'off'; term.placeholder = 'e.g. firewall';
    if (isBuiltIn) term.disabled = true;
    const full = mk('input', 'sg-input'); full.id = 'gfFull'; full.value = v.full || ''; full.autocomplete = 'off'; full.placeholder = 'e.g. Domain Name System';
    const short = mk('input', 'sg-input'); short.id = 'gfShort'; short.value = v.short || ''; short.autocomplete = 'off'; short.placeholder = 'e.g. OS';
    const km = mk('input', 'sg-input'); km.id = 'gfKm'; km.lang = 'km'; km.value = v.km || ''; km.placeholder = 'Khmer translation';
    const en = mk('textarea', 'sg-input gta'); en.id = 'gfEn'; en.value = v.en || ''; en.placeholder = 'One short sentence in simple English';
    const kmDef = mk('textarea', 'sg-input gta'); kmDef.id = 'gfKmDef'; kmDef.lang = 'km'; kmDef.value = v.kmDef || ''; kmDef.placeholder = 'Khmer explanation (optional)';
    const ex = mk('textarea', 'sg-input gta'); ex.id = 'gfEx'; ex.value = v.ex || ''; ex.placeholder = 'One example sentence in English (optional)';
    const exKm = mk('textarea', 'sg-input gta'); exKm.id = 'gfExKm'; exKm.lang = 'km'; exKm.value = v.exKm || ''; exKm.placeholder = 'Khmer of the example (optional)';
    const say = mk('input', 'sg-input'); say.id = 'gfSay'; say.lang = 'km'; say.value = v.say || ''; say.autocomplete = 'off'; say.placeholder = 'e.g. ឌី-អិន-អេស';
    const cat = mk('input', 'sg-input'); cat.id = 'gfCat'; cat.value = v.cat || ''; cat.placeholder = 'Choose one below or type a new one'; cat.autocomplete = 'off';
    const pick = mk('div', 'gpick'); pick.setAttribute('role', 'group'); pick.setAttribute('aria-label', 'Existing categories');
    const cats = [...new Set(Object.values(all).map((x) => x.cat).filter(Boolean))].sort();
    const sync = () => pick.querySelectorAll('button').forEach((b) => { const on = b.dataset.c.toLowerCase() === cat.value.trim().toLowerCase(); b.classList.toggle('on', on); b.setAttribute('aria-pressed', String(on)); });
    cats.forEach((c) => {
      const b = mk('button', 'sg-chip gcat'); b.type = 'button'; b.dataset.c = c;
      b.append(mk('span', 'cdot ' + tone(c)), document.createTextNode(c));
      b.onclick = () => { cat.value = c; sync(); };
      pick.append(b);
    });
    cat.addEventListener('input', sync); sync();
    const msg = mk('p', 'sg-field-msg bad'); msg.setAttribute('role', 'alert'); msg.hidden = true;
    const catField = field('Category', 'gfCat', cat); catField.append(pick);
    const body = mk('div', 'gform');
    body.append(field('English term', 'gfTerm', term, isBuiltIn ? 'Built-in terms keep their name. Edit the meaning below.' : ''),
      field('Khmer', 'gfKm', km), field('Simple English meaning', 'gfEn', en),
      field('Khmer explanation (optional)', 'gfKmDef', kmDef, 'A checked Khmer version of the English meaning. If empty, it is machine-translated.'),
      field('Example sentence (optional)', 'gfEx', ex), field('Khmer of the example (optional)', 'gfExKm', exKm, 'If empty, the example is machine-translated.'),
      field('How to say it in Khmer letters (optional)', 'gfSay', say, 'For abbreviations and commands. Empty = the letter names are made automatically.'),
      field('Full form (optional)', 'gfFull', full, 'If the term is an abbreviation. Example: DNS = Domain Name System.'),
      field('Short form (optional)', 'gfShort', short, 'If the term is long and has an abbreviation. Example: operating system = OS.'),
      catField, msg);

    let d;
    [term, km, en].forEach((x) => x.addEventListener('input', () => { x.classList.remove('is-bad'); x.removeAttribute('aria-invalid'); msg.hidden = true; }));
    const save = async (close) => {
      const t = LH.norm(term.value), k = km.value.trim(), e = en.value.trim(), c = cat.value.trim();
      const fail = (m, el) => {
        msg.replaceChildren(ic('circle-exclamation', 'fa-fw'), document.createTextNode(m)); msg.hidden = false;
        el.classList.add('is-bad'); el.setAttribute('aria-invalid', 'true'); el.focus();
        d.dialog.classList.remove('shake'); void d.dialog.offsetWidth; d.dialog.classList.add('shake');
      };
      [term, km, en].forEach((x) => { x.classList.remove('is-bad'); x.removeAttribute('aria-invalid'); });
      msg.hidden = true;
      if (!t) return fail('Enter the English term.', term);
      if (!/[A-Za-z]/.test(t)) return fail('The term must contain English letters.', term);
      if (!k) return fail('Enter the Khmer translation.', km);
      if (!e) return fail('Enter a short English meaning.', en);
      if (t !== key && all[t] && all[t].status !== 'deleted') return fail('"' + t + '" is already in the glossary. Edit that term instead.', term);
      await LH.saveGlossaryTerm(key, t, { km: k, en: e, cat: c || 'Other', full: full.value.trim(), short: short.value.trim(), kmDef: kmDef.value.trim(), ex: ex.value.trim(), exKm: exKm.value.trim(), say: say.value.trim() });
      close();
      st.flash = t;
      await refresh();
      toast(key ? 'Saved "' + t + '"' : 'Added "' + t + '"');
    };
    const actions = [['Cancel', 'ghost', (c) => c()]];
    if (cur && cur.status === 'edited') actions.push(['Revert to built-in', 'ghost', async (c) => { c(); await LH.restoreGlossaryTerms([key]); st.flash = key; await refresh(); toast('Reverted "' + key + '"'); }]);
    actions.push([key ? 'Save changes' : 'Add term', 'primary', save]);
    d = dialog(key ? 'Edit term' : 'Add term', body, actions);
    d.dialog.addEventListener('keydown', (ev) => {
      if (ev.key === 'Enter' && (ev.target.tagName === 'INPUT' || ev.ctrlKey || ev.metaKey)) { ev.preventDefault(); save(d.close); }
    });
  }

  /* ---------- actions ---------- */
  async function leave(keys) {                 // slide rows out before the data changes
    if (reduced()) return;
    const rows = keys.map((k) => rowEls.get(k)).filter(Boolean);
    if (!rows.length) return;
    rows.forEach((r) => { r.style.height = r.offsetHeight + 'px'; });
    void document.body.offsetWidth;
    rows.forEach((r) => r.classList.add('is-leaving'));
    await wait(300);
  }
  async function remove(keys) {
    const had = keys.map((k) => ({ k, v: all[k] }));
    await leave(keys);
    await LH.deleteGlossaryTerms(keys);
    st.sel.clear();
    await refresh();
    toast(keys.length === 1 ? 'Deleted "' + keys[0] + '"' : 'Deleted ' + keys.length + ' terms', async () => {
      for (const { k, v } of had) {
        if (v.status === 'custom' || v.status === 'edited') await LH.saveGlossaryTerm(null, k, { km: v.km, en: v.en, cat: v.cat, full: v.full, short: v.short, kmDef: v.kmDef, ex: v.ex, exKm: v.exKm, say: v.say });
        else await LH.restoreGlossaryTerms([k]);
      }
      st.flash = keys[0];
      await refresh();
    });
  }
  async function restore(keys) {
    await leave(keys);
    await LH.restoreGlossaryTerms(keys);
    st.sel.clear();
    await refresh();
    toast(keys.length === 1 ? 'Restored "' + keys[0] + '"' : 'Restored ' + keys.length + ' terms');
  }

  /* ---------- drawing ---------- */
  function drawStatus() {
    const n = { all: 0, abbr: 0, builtin: 0, mine: 0, deleted: 0 };
    Object.values(all).forEach((v) => {
      if (v.status !== 'deleted') n.all++;
      if (v.status !== 'deleted' && (v.full || v.short)) n.abbr++;
      if (v.status === 'builtin') n.builtin++;
      if (v.status === 'custom' || v.status === 'edited') n.mine++;
      if (v.status === 'deleted') n.deleted++;
    });
    document.querySelectorAll('#gStatus .gn').forEach((s) => {
      const k = s.dataset.n, c = n[k];
      s.textContent = (k === 'mine' || k === 'deleted') && !c ? '' : c;
    });
  }

  function drawCats() {
    const box = g('#gCats');
    const pool = Object.values(all).filter((v) => matches(v, st.status));
    const counts = {};
    pool.forEach((v) => { const c = v.cat || 'Other'; counts[c] = (counts[c] || 0) + 1; });
    if (st.cat !== 'all' && !counts[st.cat]) st.cat = 'all';
    box.replaceChildren();
    [['all', 'All categories', pool.length], ...Object.keys(counts).sort().map((c) => [c, c, counts[c]])].forEach(([v, label, n]) => {
      const b = mk('button', 'sg-chip gcat' + (st.cat === v ? ' on' : ''));
      b.type = 'button'; b.setAttribute('aria-pressed', String(st.cat === v));
      if (v !== 'all') b.append(mk('span', 'cdot ' + tone(v)));
      b.append(document.createTextNode(label), mk('span', 'sg-mono', String(n)));
      b.onclick = () => { st.cat = v; st.sel.clear(); draw(true); };
      box.append(b);
    });
  }

  function check(label, checked, onChange) {
    const w = mk('label', 'gcheck');
    const cb = mk('input'); cb.type = 'checkbox'; cb.checked = checked; cb.setAttribute('aria-label', label);
    cb.onchange = () => onChange(cb.checked);
    w.append(cb, ic('check', 'ck'));
    return w;
  }

  /* send a word to the side panel; it translates it and shows the meanings (same path as selecting text on a page) */
  function lookupInPanel(text) {
    text = String(text || '').replace(/\s+/g, ' ').trim();
    if (!text) return;
    try { chrome.runtime.sendMessage({ type: 'selected', text, ctx: '', course: 'Glossary', url: '', autoOpen }); } catch (e) {}
  }

  function row(k, v, n, q) {
    const deleted = v.status === 'deleted';
    const r = mk('div', 'grow' + (deleted ? ' is-dim' : '') + (st.sel.has(k) ? ' is-sel' : '') + (st.active === k ? ' is-active' : ''));
    r.setAttribute('role', 'listitem');
    if (n >= 0) { r.classList.add('is-in'); r.style.setProperty('--n', Math.min(n, 12)); }
    const cb = check('Select ' + k, st.sel.has(k), (on) => {
      on ? st.sel.add(k) : st.sel.delete(k);
      r.classList.toggle('is-sel', on);
      drawTools();
    });
    const main = mk('div', 'gmain');
    const top = mk('div', 'gtop');
    const term = mk('span', 'gterm'); term.append(hl(k, q));
    top.append(term);
    if (v.cat) top.append(mk('span', 'sg-badge ' + tone(v.cat), v.cat));
    const chip = (icon, text) => { const c = mk('span', 'sg-chip'); c.append(ic(icon), document.createTextNode(text)); return c; };
    if (v.status === 'edited') top.append(chip('pen', 'Edited'));
    if (v.status === 'custom') top.append(chip('user', 'Mine'));
    if (deleted) top.append(chip('trash', 'Deleted'));
    if (v.full || v.short) {
      const f = mk('span', 'gfm'); f.title = v.full ? 'Full form' : 'Short form';
      f.append(hl(v.full || v.short, q));
      top.insertBefore(f, top.children[1] || null);
    }
    const km = mk('div', 'gkm'); km.lang = 'km'; km.append(hl(v.km, q));
    const en = mk('div', 'gen'); en.append(hl(v.en, q));
    main.append(top, km, en);
    const acts = mk('div', 'acts');
    if (deleted) {
      const b = mk('button', 'sg-btn sm', 'Restore'); b.type = 'button';
      b.prepend(ic('rotate-left', 'fa-fw'));
      b.onclick = () => restore([k]);
      acts.classList.add('keep');
      acts.append(b);
    } else {
      const sp = ib('volume-high', 'Listen to ' + k, () => speak(sp, k));
      acts.append(sp, ib('pen', 'Edit ' + k, () => editor(k)), ib('trash', 'Delete ' + k, () => {
        if (v.status === 'builtin') confirmBox('Delete "' + k + '"?', 'This built-in term is hidden from lookups. You can restore it any time from the Deleted filter.', 'Delete term', true, () => remove([k]));
        else remove([k]);
      }, 'del'));
    }
    r.append(cb, main, acts);
    if (!deleted) {          // click a term: its Khmer translation and meanings open in the side panel
      r.classList.add('is-lookup');
      r.addEventListener('click', (e) => {
        if (e.target.closest('button, input, label, .acts, a') || String(getSelection()).trim()) return;
        document.querySelectorAll('.grow.is-active').forEach((x) => x.classList.remove('is-active'));
        r.classList.add('is-active'); st.active = k;
        lookupInPanel(k);
      });
    }
    return r;
  }

  function drawTools() {
    const list = visible();
    const n = list.length;
    const cnt = g('#gCountText');
    let num = cnt.querySelector('b');
    if (!num) { num = mk('b', null, '0'); num.style.fontWeight = '700'; num.style.color = 'var(--text)'; const rest = mk('span'); rest.className = 'rest'; cnt.replaceChildren(num, rest); }
    tween(num, n);
    cnt.querySelector('.rest').textContent = ' ' + (n === 1 ? 'term' : 'terms') + (st.sel.size ? ' · ' + st.sel.size + ' selected' : '');
    const all_ = g('#gAll');
    const selShown = list.filter(([k]) => st.sel.has(k)).length;
    all_.checked = n > 0 && selShown === n;
    all_.indeterminate = selShown > 0 && selShown < n;
    // selection bar
    const bar = g('#gBulkBar'), has = st.sel.size > 0;
    if (has) {
      tween(g('#gBulkN'), st.sel.size);
      const b = g('#gBulk'), restoring = st.status === 'deleted';
      b.replaceChildren(ic(restoring ? 'rotate-left' : 'trash', 'fa-fw'), document.createTextNode(restoring ? 'Restore' : 'Delete'));
      b.className = 'sg-btn sm ' + (restoring ? '' : 'gdanger');
    }
    bar.classList.toggle('show', has);
    bar.inert = !has;
    document.body.classList.toggle('has-bulk', has);
  }

  function emptyState() {
    const emptyQ = !!(st.q.trim() || st.cat !== 'all');
    const deletedView = st.status === 'deleted';
    const e = mk('div', 'sg-card is-dim gempty');
    const chip = mk('span', 'sg-icon-chip'); chip.append(ic(deletedView ? 'trash' : emptyQ ? 'magnifying-glass' : 'book'));
    e.append(chip,
      mk('h2', null, deletedView && !emptyQ ? 'Nothing deleted' : emptyQ ? 'No matching terms' : 'No terms here yet'),
      mk('p', null, deletedView && !emptyQ ? 'Built-in terms you delete are kept here so you can restore them.' : emptyQ ? 'Try a different spelling, or clear the filters.' : 'Add a term to teach Khmer Helper a technical word.'));
    const row = mk('div', 'gactions');
    const q = st.q.trim();
    if (emptyQ) {
      const c = mk('button', 'sg-btn', 'Clear filters'); c.type = 'button';
      c.onclick = () => { st.q = ''; st.cat = 'all'; g('#gSearch').value = ''; syncSearch(); draw(true); };
      row.append(c);
      if (q && q.length <= 40 && /[A-Za-z]/.test(q) && !deletedView) {
        const a = mk('button', 'sg-btn primary'); a.type = 'button';
        a.append(ic('plus'), document.createTextNode('Add "' + q + '"'));
        a.onclick = () => editor(null, { term: q });
        row.append(a);
      }
    } else if (!deletedView) {
      const a = mk('button', 'sg-btn primary'); a.type = 'button';
      a.append(ic('plus'), document.createTextNode('Add term'));
      a.onclick = () => editor(null);
      row.append(a);
    }
    if (row.children.length) e.append(row);
    return e;
  }

  /* Rows are drawn in batches as you scroll (a sentinel under the list asks for the next batch), so a 2,700-term glossary
     costs about as much as a 100-term one. Letter groups, sticky headers and the term count still describe the full list. */
  const FIRST = 80, BATCH = 60;
  let io = null, drawn = 0, lastFlash = { k: '', t: 0 };
  function draw(animate, keepDepth) {
    drawCats(); drawStatus();
    const list = visible();
    const box = g('#gList');
    if (io) { io.disconnect(); io = null; }
    rowEls = new Map();
    box.replaceChildren();
    if (!list.length) { drawn = 0; box.append(emptyState()); drawTools(); return; }
    const q = st.q.trim();
    let i = 0, cur = '', card = null;
    const sentinel = mk('div', 'gmore'); sentinel.setAttribute('aria-hidden', 'true');
    const renderTo = (end) => {
      for (; i < Math.min(end, list.length); i++) {
        const [k, v] = list[i];
        const L = /[a-z]/i.test(k.trim()[0] || '') ? k.trim()[0].toUpperCase() : '#';
        if (L !== cur) {
          cur = L;
          const grp = mk('section', 'ggroup');
          const h = mk('h3', 'gletter', L); h.setAttribute('aria-label', L === '#' ? 'Terms starting with a number' : 'Terms starting with ' + L);
          card = mk('div', 'sg-card gcardlist'); card.setAttribute('role', 'list');
          grp.append(h, card); box.append(grp);
        }
        const r = row(k, v, animate && i < 12 ? i : -1, q);
        if (lastFlash.k === k) {            // saving redraws the list twice: carry the highlight over and resume it where it was
          const gone = Date.now() - lastFlash.t;
          if (gone < 1900) { r.classList.add('is-flash'); r.style.animationDelay = -gone + 'ms'; }
        }
        card.append(r); rowEls.set(k, r);
      }
      drawn = i;
      if (i < list.length) { box.append(sentinel); if (io) { io.unobserve(sentinel); io.observe(sentinel); } }   // re-observe: asks again if it is still on screen
      else { sentinel.remove(); if (io) { io.disconnect(); io = null; } }
    };
    // a term to flash, or the depth we had before (after an edit or delete), must be drawn so it can be found and the page keeps its length
    const flashAt = st.flash ? list.findIndex(([k]) => k === st.flash) : -1;
    const first = Math.max(FIRST, flashAt >= 0 ? flashAt + BATCH : 0, keepDepth ? Math.min(drawn, list.length) : 0);
    if (first < list.length && 'IntersectionObserver' in window) {
      io = new IntersectionObserver((es) => { if (es.some((e) => e.isIntersecting)) renderTo(i + BATCH); }, { rootMargin: '1600px 0px' });
      renderTo(first);
    } else renderTo(list.length);     // short list, or no IntersectionObserver: draw everything
    drawTools();
    if (st.flash) {
      const r = rowEls.get(st.flash);
      st.flash = null;
      if (r) {
        lastFlash = { k: r.querySelector('.gterm').textContent, t: Date.now() };
        r.classList.add('is-flash');
        const b = r.getBoundingClientRect(), top = (g('.sg-bar')?.offsetHeight || 60) + 56;
        if (b.top < top || b.bottom > innerHeight - 90) r.scrollIntoView({ block: 'center', behavior: reduced() ? 'auto' : 'smooth' });
      }
    }
  }
  /* selecting only changes the rows already on screen: no redraw, so the page does not jump */
  function syncSelection() {
    rowEls.forEach((r, k) => {
      const on = st.sel.has(k);
      r.classList.toggle('is-sel', on);
      const c = r.querySelector('.gcheck input'); if (c) c.checked = on;
    });
    drawTools();
  }

  async function refresh() {
    await load();
    // after an add / edit, make sure the term is not hidden by the current filters
    if (st.flash && !visible().some(([k]) => k === st.flash)) {
      st.q = ''; g('#gSearch').value = ''; syncSearch(); st.cat = 'all';
      if (!matches(all[st.flash] || {}, st.status)) { const b = g('#gStatus [data-v="all"]'); if (b) b.click(); }
    }
    draw(false, true);
  }

  function syncSearch() {
    const has = !!g('#gSearch').value;
    g('#gClear').hidden = !has;
    g('#gField').classList.toggle('has-q', has);
  }

  /* ---------- import / export ---------- */
  async function exportJson() {
    const { user, hidden } = await LH.glossaryData();
    const blob = new Blob([JSON.stringify({ version: 1, entries: user, hidden }, null, 2)], { type: 'application/json' });
    const a = document.createElement('a');
    a.href = URL.createObjectURL(blob); a.download = 'khmer-helper-glossary.json'; a.click();
    setTimeout(() => URL.revokeObjectURL(a.href), 1000);
    toast('Exported your glossary changes');
  }

  /* ---------- setup ---------- */
  async function setup() {
    SGM.glide(g('#gStatus'), (i, b) => { st.status = b.dataset.v; st.cat = 'all'; st.sel.clear(); if (st.ready) draw(true); });
    const search = g('#gSearch');
    let typing = 0;                      // wait for a short pause in typing before redrawing
    search.addEventListener('input', (e) => { st.q = e.target.value; syncSearch(); clearTimeout(typing); typing = setTimeout(() => draw(false), 90); });
    search.addEventListener('keydown', (e) => {
      if (e.key === 'Escape') { if (search.value) { search.value = ''; st.q = ''; syncSearch(); draw(false); } else search.blur(); }
    });
    g('#gClear').onclick = () => { search.value = ''; st.q = ''; syncSearch(); draw(false); search.focus(); };
    document.addEventListener('keydown', (e) => {                       // "/" jumps to search
      if (e.key !== '/' || e.ctrlKey || e.metaKey || e.altKey || g('#view-glossary').hidden) return;
      if (/^(INPUT|TEXTAREA|SELECT)$/.test((e.target.tagName || '')) || g('#overlay').children.length) return;
      e.preventDefault(); search.focus(); search.select();
    });
    g('#gAdd').onclick = () => editor(null);
    g('#gAll').onchange = (e) => { visible().forEach(([k]) => (e.target.checked ? st.sel.add(k) : st.sel.delete(k))); syncSelection(); };
    g('#gBulkClear').onclick = () => { st.sel.clear(); syncSelection(); };
    g('#gBulk').onclick = () => {
      const keys = [...st.sel];
      if (st.status === 'deleted') { restore(keys); return; }
      confirmBox('Delete ' + keys.length + (keys.length === 1 ? ' term?' : ' terms?'), 'Built-in terms can be restored from the Deleted filter. Terms you added yourself are removed, and you can undo right after.', 'Delete', true, () => remove(keys));
    };
    g('#gSave').onclick = () => saveToFile(false);
    g('#gPick').onclick = () => saveToFile(true);
    g('#gExport').onclick = exportJson;
    g('#gImport').onclick = () => g('#gFile').click();
    g('#gFile').onchange = async (e) => {
      const f = e.target.files[0]; e.target.value = '';
      if (!f) return;
      try {
        const n = await LH.importGlossary(JSON.parse(await f.text()));
        await refresh();
        toast(n ? 'Imported ' + n + (n === 1 ? ' term' : ' terms') : 'No terms found in that file');
      } catch (err) { toast('Could not read that file. Use a JSON file exported from Khmer Helper.', null, 'error'); }
    };
    g('#gReset').onclick = () => confirmBox('Reset glossary?', 'This removes the terms you added, your edits, and your deletions. The built-in glossary comes back exactly as shipped.', 'Reset glossary', true, async () => { await LH.resetGlossary(); st.sel.clear(); await refresh(); toast('Glossary reset to built-in terms'); });
    chrome.storage.onChanged.addListener((ch, area) => { if (area === 'local' && (ch.glossaryUser || ch.glossaryHidden) && st.ready) refresh(); });
    const setBarH = () => document.documentElement.style.setProperty('--bar-h', (g('.sg-bar')?.offsetHeight || 60) + 'px');
    setBarH(); addEventListener('resize', setBarH);
    // selecting (highlighting) text inside the glossary list also looks it up
    g('#gList').addEventListener('mouseup', () => {
      setTimeout(() => {
        const t = String(getSelection()).replace(/\s+/g, ' ').trim();
        if (t && t.length <= 120) lookupInPanel(t);
      }, 0);
    });
    try {
      chrome.storage.local.get('autoOpen').then((r) => { autoOpen = r.autoOpen !== false; });
      chrome.storage.onChanged.addListener((ch, area) => { if (area === 'local' && ch.autoOpen) autoOpen = ch.autoOpen.newValue !== false; });
    } catch (e) {}
    st.ready = true;
  }

  /* the side panel can send a draft ("Add to glossary" / "Edit in glossary") */
  async function takeDraft() {
    try {
      const r = await chrome.storage.session.get('glossaryDraft');
      if (!r.glossaryDraft) return;
      await chrome.storage.session.remove('glossaryDraft');
      const d = r.glossaryDraft;
      if (d.edit && all[d.edit]) editor(d.edit); else editor(null, d);
    } catch (e) {}
  }

  async function open() {
    if (!st.ready) await setup();
    try { await LH.pruneGlossary(); } catch (e) {}
    await load();
    draw(true);
    takeDraft();
  }
  load();
  return { open };
})();
