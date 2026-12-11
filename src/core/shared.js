/* Shared helpers: glossary storage and lookup.
   Used by background.js (importScripts), the side panel and the app page. */
const LH = {
  norm: (t) => String(t).toLowerCase().replace(/\s+/g, ' ').trim()
};

/* ---------- PDF reader: Chrome's own PDF viewer hides the selection from extensions, so PDFs open in our reader ---------- */
Object.assign(LH, {
  isPdfUrl(u) {
    try { const x = new URL(u); return /^(https?|file):$/.test(x.protocol) && /\.pdf$/i.test(x.pathname); } catch (e) { return false; }
  },
  readerUrl(u) {
    const base = chrome.runtime.getURL('src/pages/reader/reader.html');
    return u ? base + '?file=' + encodeURIComponent(u) : base;
  }
});

/* ---------- Glossary: built-in terms (glossary.js) + your changes (chrome.storage.local) ----------
   glossaryUser   = { term: { km, en, cat } }   terms you added, or built-in terms you edited
   glossaryHidden = [ term, ... ]               built-in terms you deleted
   Built-in terms are never modified, so any change can be undone. */
Object.assign(LH, {
  /* every field of a glossary entry. Optional ones are only stored when they have text:
     kmDef = human-checked Khmer of the English meaning, ex / exKm = example sentence (English / Khmer),
     say = how to read the term in Khmer letters (for example an abbreviation or a command) */
  FIELDS: ['km', 'en', 'cat', 'full', 'short', 'kmDef', 'ex', 'exKm', 'say'],
  OPT: ['full', 'short', 'kmDef', 'ex', 'exKm', 'say'],
  GL: {}, // live merged glossary used for lookups
  FULL: {}, SHORT: {}, // full form -> term, short form -> term
  /* like norm, but "Multi-Factor" and "multi factor" match */
  fold: (t) => LH.norm(t).replace(/[-\u2013\u2014,]/g, ' ').replace(/\s+/g, ' ').trim(),
  stems(w) {
    const s = [w];
    const add = (x) => { if (x.length > 2 && !s.includes(x)) s.push(x); };
    if (w.endsWith('ies')) add(w.slice(0, -3) + 'y');
    if (w.endsWith('es')) add(w.slice(0, -2));
    if (w.endsWith('s')) add(w.slice(0, -1));
    if (w.endsWith('ed')) { add(w.slice(0, -2)); add(w.slice(0, -1)); }
    if (w.endsWith('ing')) { add(w.slice(0, -3)); add(w.slice(0, -3) + 'e'); }
    return s;
  },
  /* how an abbreviation is written when it is not just upper case */
  ABBR_CASE: { ipv4: 'IPv4', ipv6: 'IPv6', saas: 'SaaS', paas: 'PaaS', iaas: 'IaaS', iot: 'IoT', devops: 'DevOps', dos: 'DoS', ddos: 'DDoS', sqli: 'SQLi', ssid: 'SSID', qos: 'QoS', poe: 'PoE', 'tcp/ip': 'TCP/IP', 'att&ck': 'ATT&CK' },
  abbrText(key) { return LH.ABBR_CASE[key] || key.toUpperCase(); },
  /* "operating system" + "OS" -> "Operating System"; "mac address" + "MAC" -> "MAC Address" */
  longText(key, short) {
    const sh = LH.norm(short || '');
    const WORDS = { javascript: 'JavaScript' };
    return key.split(' ').map((w) => {
      if (WORDS[w]) return WORDS[w];
      const abbr = LH.GL[w] && LH.GL[w].full;          // "api", "ai", "sql" ... are written in capitals
      if ((sh && w.length > 1 && sh.startsWith(w)) || abbr) return LH.abbrText(w);
      return /^(and|of|the|to|in|as|for|or)$/.test(w) ? w : w.charAt(0).toUpperCase() + w.slice(1);   // small words stay lower case
    }).map((w, i) => (i ? w : w.charAt(0).toUpperCase() + w.slice(1))).join(' ');
  },
  /* Find a glossary term for the text the learner selected. Matches the term itself first, then its
     full form or short form. Returns { key, entry, form } or null. form = { label, text } is the
     other way of writing the term: Full form of DNS, or Short form of "Domain Name System". */
  findTerm(raw) {
    const tries = LH.stems(LH.norm(raw));
    for (const w of tries) {
      const e = LH.GL[w];
      if (!e) continue;
      const form = e.full ? { label: 'Full form', text: e.full } : e.short ? { label: 'Short form', text: e.short } : null;
      return { key: w, entry: e, form };
    }
    const more = tries.filter((w) => w.length > 2 && w.endsWith('s')).map((w) => w.slice(0, -1));   // "VMs" -> "vm"
    for (const w of [...tries, ...more]) {
      const f = LH.fold(w);
      const kf = LH.FULL[f], ks = LH.SHORT[f];
      if (kf) { const e = LH.GL[kf]; return { key: kf, entry: e, form: { label: 'Short form', text: e.short || LH.abbrText(kf) } }; }
      if (ks) { const e = LH.GL[ks]; return { key: ks, entry: e, form: { label: 'Full form', text: e.full || LH.longText(ks, e.short) } }; }
    }
    return null;
  },
  /* ---------- pronunciation of abbreviations ----------
     Spell: "dns" -> "D N S" (for the speech engine). Khmer: the letter names in Khmer script.
     An entry's own `say` always wins over the generated Khmer letters. */
  KH_LETTERS: { a: 'អេ', b: 'ប៊ី', c: 'ស៊ី', d: 'ឌី', e: 'អ៊ី', f: 'អេហ្វ', g: 'ជី', h: 'អេច', i: 'អាយ', j: 'ជេ', k: 'ខេ', l: 'អែល', m: 'អិម',
    n: 'អិន', o: 'អូ', p: 'ភី', q: 'គីយូ', r: 'អា', s: 'អេស', t: 'ធី', u: 'យូ', v: 'វី', w: 'ដាប់ប៊ីលយូ', x: 'អេក', y: 'វ៉ាយ', z: 'ហ្ស៊ិត',
    0: 'សូន្យ', 1: 'មួយ', 2: 'ពីរ', 3: 'បី', 4: 'បួន', 5: 'ប្រាំ', 6: 'ប្រាំមួយ', 7: 'ប្រាំពីរ', 8: 'ប្រាំបី', 9: 'ប្រាំបួន' },
  /* acronyms people say as a word, not letter by letter: no letter reading is generated for them */
  SAID_AS_WORD: ['nat', 'ram', 'rom', 'lan', 'wan', 'siem', 'soar', 'gui', 'captcha', 'ascii', 'nist', 'sudo', 'grub', 'bios', 'uefi', 'wifi', 'saas', 'paas'],
  /* { spell, kh, hasSay } for terms that are read letter by letter or have their own reading, else null */
  pron(key, entry) {
    if (!entry) return null;
    const k = String(key || '').toLowerCase();
    const letters = !!entry.full && /^[a-z0-9]{2,8}$/.test(k) && !LH.SAID_AS_WORD.includes(k);
    const kh = entry.say || (letters ? [...k].map((c) => LH.KH_LETTERS[c] || c).join('-') : '');
    if (!kh && !letters) return null;
    return { spell: letters ? [...k].join(' ').toUpperCase() : '', kh, hasSay: !!entry.say };
  },
  glossaryBase() { return typeof GLOSSARY !== 'undefined' ? GLOSSARY : {}; },
  async glossaryData() {
    const r = await chrome.storage.local.get(['glossaryUser', 'glossaryHidden']);
    return { user: r.glossaryUser || {}, hidden: r.glossaryHidden || [] };
  },
  /* every term with its status: builtin | edited | custom | deleted */
  mergeGlossary(user, hidden) {
    const base = LH.glossaryBase();
    const out = {};
    for (const [k, v] of Object.entries(base)) {
      out[k] = hidden.includes(k) ? { ...v, status: 'deleted' } : { ...v, status: 'builtin' };
    }
    for (const [k, v] of Object.entries(user)) {
      out[k] = { ...v, status: base[k] ? 'edited' : 'custom', original: base[k] || null };
    }
    return out;
  },
  async refreshGlossary() {
    const { user, hidden } = await LH.glossaryData();
    const all = LH.mergeGlossary(user, hidden);
    const live = {};
    for (const [k, v] of Object.entries(all)) if (v.status !== 'deleted') live[k] = v;
    LH.GL = live;
    // reverse lookup: "domain name system" -> "dns", "os" -> "operating system"
    LH.FULL = {}; LH.SHORT = {};
    for (const [k, v] of Object.entries(live)) {
      if (v.full) LH.FULL[LH.fold(v.full)] = k;
      if (v.short) LH.SHORT[LH.fold(v.short)] = k;
    }
    return all;
  },
  async saveGlossaryTerm(oldKey, key, entry) {
    const { user, hidden } = await LH.glossaryData();
    const base = LH.glossaryBase();
    if (oldKey && oldKey !== key) {
      delete user[oldKey];
      if (base[oldKey] && !hidden.includes(oldKey)) hidden.push(oldKey);
    }
    user[key] = { km: entry.km, en: entry.en, cat: entry.cat };
    for (const f of LH.OPT) { const v = String(entry[f] || '').trim(); if (v) user[key][f] = v; }
    const same = base[key] && base[key].km === entry.km && base[key].en === entry.en && (base[key].cat || '') === entry.cat &&
      LH.OPT.every((f) => (base[key][f] || '') === (user[key][f] || ''));
    if (same) delete user[key];                       // identical to the built-in: no override needed
    await chrome.storage.local.set({ glossaryUser: user, glossaryHidden: hidden.filter((h) => h !== key) });
  },
  async deleteGlossaryTerms(keys) {
    const { user, hidden } = await LH.glossaryData();
    const base = LH.glossaryBase();
    for (const k of keys) {
      delete user[k];
      if (base[k] && !hidden.includes(k)) hidden.push(k);
    }
    await chrome.storage.local.set({ glossaryUser: user, glossaryHidden: hidden });
  },
  /* restore a deleted built-in, or undo your edit of one */
  async restoreGlossaryTerms(keys) {
    const { user, hidden } = await LH.glossaryData();
    for (const k of keys) delete user[k];
    await chrome.storage.local.set({ glossaryUser: user, glossaryHidden: hidden.filter((h) => !keys.includes(h)) });
  },
  async resetGlossary() {
    await chrome.storage.local.remove(['glossaryUser', 'glossaryHidden', 'glossarySavedSig']);
  },
  /* after "Save to glossary.js" and a reload of the extension, the built-in list already holds your
     changes: drop the copies that are now identical, and deletions of terms that no longer exist */
  async pruneGlossary() {
    const { user, hidden } = await LH.glossaryData();
    const base = LH.glossaryBase();
    const f = (o) => LH.FIELDS.map((k) => (o && o[k]) || '').join('\u0001');
    let changed = false;
    for (const k of Object.keys(user)) if (base[k] && f(base[k]) === f(user[k])) { delete user[k]; changed = true; }
    const keep = hidden.filter((h) => base[h]);
    if (keep.length !== hidden.length) changed = true;
    if (!changed) return false;
    await chrome.storage.local.set({ glossaryUser: user, glossaryHidden: keep });
    if (!Object.keys(user).length && !keep.length) await chrome.storage.local.remove('glossarySavedSig');
    return true;
  },
  /* a short fingerprint of the current changes, to know if they were already saved to the file */
  glossarySig(user, hidden) {
    const o = JSON.stringify([Object.keys(user).sort().map((k) => [k, user[k]]), [...hidden].sort()]);
    let h = 5381; for (let i = 0; i < o.length; i++) h = ((h << 5) + h + o.charCodeAt(i)) | 0;
    return String(h) + ':' + o.length;
  },
  async importGlossary(obj) {
    const src = obj && obj.entries && typeof obj.entries === 'object' ? obj.entries : obj;
    const { user, hidden } = await LH.glossaryData();
    let n = 0;
    for (const [k, v] of Object.entries(src || {})) {
      if (!v || typeof v !== 'object' || (!v.km && !v.en)) continue;
      const t = { km: String(v.km || ''), en: String(v.en || ''), cat: String(v.cat || '') };
      for (const f of LH.OPT) if (v[f]) t[f] = String(v[f]);
      user[LH.norm(k)] = t;
      n++;
    }
    const hid = Array.isArray(obj && obj.hidden) ? obj.hidden.map(LH.norm) : hidden;
    await chrome.storage.local.set({ glossaryUser: user, glossaryHidden: [...new Set([...hidden, ...hid])].filter((h) => !user[h]) });
    return n;
  }
});
