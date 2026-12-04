/* Save the glossary changes (added / edited / deleted terms) into the real src/data/glossary.js.
   Works on the TEXT of the file, so comments, "NEED KHMER REVIEW" notes and the order of all
   other terms stay exactly as they are. Only the terms you changed are touched.
   The file is chosen once with the browser's file picker; the handle is remembered (IndexedDB).
   No build step. No eval (extension pages do not allow it): a small scanner reads the file. */
const LHFile = (() => {
  /* ---------- scanner: finds every top-level term of `const GLOSSARY = { ... }` ---------- */
  const isIdChar = (c) => /[A-Za-z0-9_$]/.test(c);

  function skipString(t, i) {                     // i is on the opening quote; returns index after the closing quote
    const q = t[i]; i++;
    while (i < t.length) {
      if (t[i] === '\\') { i += 2; continue; }
      if (t[i] === q) return i + 1;
      i++;
    }
    throw new Error('Unclosed string in glossary.js');
  }

  function skipBlock(t, i) {                      // i is on "{"; returns index after the matching "}"
    let d = 0;
    while (i < t.length) {
      const c = t[i];
      if (c === '"' || c === "'" || c === '`') { i = skipString(t, i); continue; }
      if (c === '/' && t[i + 1] === '*') { const e = t.indexOf('*/', i + 2); if (e < 0) throw new Error('Unclosed comment'); i = e + 2; continue; }
      if (c === '/' && t[i + 1] === '/') { const e = t.indexOf('\n', i); i = e < 0 ? t.length : e + 1; continue; }
      if (c === '{') d++;
      else if (c === '}') { d--; if (d === 0) return i + 1; }
      i++;
    }
    throw new Error('Unbalanced braces in glossary.js');
  }

  const lineStart = (t, i) => t.lastIndexOf('\n', i - 1) + 1;

  function scan(text) {
    const m = /const\s+GLOSSARY\s*=\s*\{/.exec(text);
    if (!m) throw new Error('This file does not contain "const GLOSSARY = {". Choose src/data/glossary.js.');
    const entries = new Map();                    // lower-case key -> { key, start, end, keyStart, commaAt, valStart, valEnd }
    let i = m.index + m[0].length, close = -1, last = null;
    for (;;) {
      while (i < text.length && /[\s,]/.test(text[i])) i++;
      if (i >= text.length) throw new Error('glossary.js ends before the closing "};"');
      if (text[i] === '/' && text[i + 1] === '*') { const e = text.indexOf('*/', i + 2); if (e < 0) throw new Error('Unclosed comment'); i = e + 2; continue; }
      if (text[i] === '/' && text[i + 1] === '/') { const e = text.indexOf('\n', i); i = e < 0 ? text.length : e + 1; continue; }
      if (text[i] === '}') { close = i; break; }
      const keyStart = i;
      let key;
      if (text[i] === '"' || text[i] === "'") {
        const e = skipString(text, i);
        key = text.slice(i + 1, e - 1).replace(/\\(["'\\])/g, '$1'); i = e;
      } else {
        let e = i; while (e < text.length && isIdChar(text[e])) e++;
        if (e === i) throw new Error('Unexpected text in glossary.js near: ' + text.slice(i, i + 30).replace(/\n/g, ' '));
        key = text.slice(i, e); i = e;
      }
      while (/\s/.test(text[i])) i++;
      if (text[i] !== ':') throw new Error('Expected ":" after key "' + key + '"');
      i++;
      while (/\s/.test(text[i])) i++;
      if (text[i] !== '{') throw new Error('Expected "{" for key "' + key + '"');
      const valStart = i;
      i = skipBlock(text, i);
      const valEnd = i;
      let commaAt = -1, j = i;
      while (j < text.length && (text[j] === ' ' || text[j] === '\t')) j++;
      if (text[j] === ',') { commaAt = j; j++; }
      // extend to the end of the line when only blanks follow, so a removal takes the whole line
      let k = j; while (k < text.length && (text[k] === ' ' || text[k] === '\t' || text[k] === '\r')) k++;
      const restBlank = text[k] === '\n' || k >= text.length;
      const end = restBlank ? Math.min(k + 1, text.length) : j;
      const ls = lineStart(text, keyStart);
      const start = /^[ \t]*$/.test(text.slice(ls, keyStart)) ? ls : keyStart;
      const lk = key.toLowerCase();
      if (entries.has(lk)) throw new Error('Duplicate key in glossary.js: "' + key + '". Fix it first.');
      last = { key, start, end, keyStart, commaAt, valStart, valEnd };
      entries.set(lk, last);
      i = j;
    }
    return { entries, close, last };
  }

  /* read km / en / cat / full / short of one entry block */
  function fieldsOf(text, e) {
    const body = text.slice(e.valStart, e.valEnd), out = {};
    const re = /\b(km|en|cat|full|short|kmDef|ex|exKm|say)\s*:\s*("(?:[^"\\]|\\.)*"|'(?:[^'\\]|\\.)*')/g;
    let m;
    while ((m = re.exec(body))) {
      const raw = m[2];
      out[m[1]] = raw[0] === '"' ? JSON.parse(raw) : raw.slice(1, -1).replace(/\\'/g, "'").replace(/\\\\/g, '\\');
    }
    return out;
  }

  /* ---------- writer ---------- */
  const keyText = (k) => (/^[A-Za-z_$][A-Za-z0-9_$]*$/.test(k) ? k : JSON.stringify(k));
  function format(key, v) {
    const L = ['  ' + keyText(key) + ': {', '    km: ' + JSON.stringify(v.km || '') + ',', '    en: ' + JSON.stringify(v.en || '') + ','];
    L.push('    cat: ' + JSON.stringify(v.cat || '') + ',');
    for (const f of ['full', 'short', 'kmDef', 'ex', 'exKm', 'say']) if (v[f]) L.push('    ' + f + ': ' + JSON.stringify(v[f]) + ',');
    L.push('  },');
    return L.join('\n') + '\n';
  }
  const same = (a, b) => ['km', 'en', 'cat', 'full', 'short', 'kmDef', 'ex', 'exKm', 'say'].every((f) => (a[f] || '') === (b[f] || ''));

  /* Returns { text, added, replaced, removed } or throws (nothing is written then). */
  function patch(text, user, hidden, stamp) {
    const { entries, close, last } = scan(text);
    const ops = [];                               // { start, end, repl }
    const append = [];
    let replaced = 0, removed = 0;
    const want = new Set([...entries.keys()]);

    for (const [k, v] of Object.entries(user)) {
      const lk = k.toLowerCase(), e = entries.get(lk);
      if (e) {
        if (!same(fieldsOf(text, e), v)) { ops.push({ start: e.start, end: e.end, repl: format(e.key, v) }); replaced++; }
      } else { append.push([k, v]); want.add(lk); }
    }
    for (const k of hidden) {
      const lk = k.toLowerCase(), e = entries.get(lk);
      if (e && !user[k] && !user[lk]) { ops.push({ start: e.start, end: e.end, repl: '' }); removed++; want.delete(lk); }
    }
    if (append.length) {
      let at = lineStart(text, close), pre = '';
      if (!/^[ \t]*$/.test(text.slice(at, close))) { at = close; pre = '\n'; }
      if (last && last.commaAt < 0) ops.push({ start: last.valEnd, end: last.valEnd, repl: ',' });
      const head = '  /* ---- Added in the app' + (stamp ? ' (' + stamp + ')' : '') + ' ---- */\n';
      ops.push({ start: at, end: at, repl: pre + head + append.map(([k, v]) => format(k, v)).join('') });
    }
    if (!ops.length) return { text, added: 0, replaced: 0, removed: 0 };

    ops.sort((a, b) => b.start - a.start || b.end - a.end);
    let out = text;
    for (const o of ops) out = out.slice(0, o.start) + o.repl + out.slice(o.end);

    /* safety check on the result: same keys as expected, and every changed term reads back correctly */
    const chk = scan(out);
    const got = new Set(chk.entries.keys());
    if (got.size !== want.size || [...want].some((k) => !got.has(k))) throw new Error('Safety check failed: the list of terms would be wrong. Nothing was saved.');
    for (const [k, v] of Object.entries(user)) {
      const e = chk.entries.get(k.toLowerCase());
      if (!e || !same(fieldsOf(out, e), v)) throw new Error('Safety check failed for "' + k + '". Nothing was saved.');
    }
    return { text: out, added: append.length, replaced, removed };
  }

  /* ---------- remember the chosen file (a handle cannot go into chrome.storage, so IndexedDB) ---------- */
  const idb = () => new Promise((res, rej) => {
    const r = indexedDB.open('khmer-helper-files', 1);
    r.onupgradeneeded = () => r.result.createObjectStore('handles');
    r.onsuccess = () => res(r.result); r.onerror = () => rej(r.error);
  });
  async function getHandle() {
    try {
      const db = await idb();
      return await new Promise((res) => { const q = db.transaction('handles').objectStore('handles').get('glossary'); q.onsuccess = () => res(q.result || null); q.onerror = () => res(null); });
    } catch (e) { return null; }
  }
  async function setHandle(h) {
    const db = await idb();
    return new Promise((res, rej) => { const tx = db.transaction('handles', 'readwrite'); tx.objectStore('handles').put(h, 'glossary'); tx.oncomplete = res; tx.onerror = () => rej(tx.error); });
  }
  const supported = () => typeof window !== 'undefined' && typeof window.showOpenFilePicker === 'function';

  async function pick() {
    const [h] = await window.showOpenFilePicker({
      id: 'khmer-helper-glossary', multiple: false,
      types: [{ description: 'glossary.js', accept: { 'text/javascript': ['.js'] } }],
    });
    await setHandle(h);
    return h;
  }

  /* Save the changes into the file. Must be called from a click (the browser asks for permission).
     Returns { name, added, replaced, removed } or { name, none: true }. Throws on problems. */
  async function save(user, hidden, forcePick) {
    if (!supported()) throw new Error('This browser cannot save to a file. Use Export instead.');
    let h = forcePick ? null : await getHandle();
    if (!h) h = await pick();
    let perm = await h.queryPermission({ mode: 'readwrite' });
    if (perm !== 'granted') perm = await h.requestPermission({ mode: 'readwrite' });
    if (perm !== 'granted') throw new Error('Permission to change the file was not given.');
    const text = await (await h.getFile()).text();
    const r = patch(text, user, hidden, new Date().toISOString().slice(0, 10));
    if (r.text === text) return { name: h.name, none: true };
    const w = await h.createWritable();               // written to a temp copy, replaces the file only on close
    await w.write(r.text);
    await w.close();
    return { name: h.name, added: r.added, replaced: r.replaced, removed: r.removed };
  }

  return { save, pick, supported, patch, scan, fieldsOf };
})();
if (typeof module !== 'undefined') module.exports = LHFile;
