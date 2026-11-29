/* Shared helpers: storage + spaced repetition (Leitner boxes).
   Used by background.js (importScripts), app.js and popup.js. */
const LH = {
  DAY: 86400000,
  INTERVALS: [0, 1, 2, 4, 8, 16, 32, 64], // days for box 0..7

  norm: (t) => String(t).toLowerCase().replace(/\s+/g, ' ').trim(),

  async getWords() {
    const r = await chrome.storage.local.get('words');
    return r.words || {};
  },
  async setWords(w) {
    await chrome.storage.local.set({ words: w });
  },
  /* read -> change -> write in one go (keeps other tabs' changes) */
  async updateWord(key, fn) {
    const words = await LH.getWords();
    const next = fn(words[key]);
    if (next === null) delete words[key];
    else words[key] = next;
    await LH.setWords(words);
    return words;
  },

  dueList(words, now = Date.now()) {
    return Object.values(words).filter((c) => c.due <= now).sort((a, b) => a.due - b.due);
  },

  /* g: 0 = Again, 1 = Good, 2 = Easy */
  grade(card, g, now = Date.now()) {
    const c = { ...card, reviews: (card.reviews || 0) + 1 };
    if (g === 0) {
      c.box = 0;
      c.lapses = (card.lapses || 0) + 1;
      c.due = now + 10 * 60 * 1000;
    } else {
      c.box = Math.min((card.box || 0) + (g === 2 ? 2 : 1), LH.INTERVALS.length - 1);
      c.due = now + LH.INTERVALS[c.box] * LH.DAY;
    }
    return c;
  },
  nextLabel(card, g) {
    if (g === 0) return '10 min';
    const box = Math.min((card.box || 0) + (g === 2 ? 2 : 1), LH.INTERVALS.length - 1);
    const d = LH.INTERVALS[box];
    return d === 1 ? '1 day' : d + ' days';
  },
  dueText(card, now = Date.now()) {
    const diff = card.due - now;
    if (diff <= 0) return 'Due now';
    const mins = Math.round(diff / 60000);
    if (mins < 60) return 'in ' + mins + ' min';
    const hrs = Math.round(mins / 60);
    if (hrs < 24) return 'in ' + hrs + ' h';
    const days = Math.round(hrs / 24);
    return 'in ' + days + (days === 1 ? ' day' : ' days');
  }
};

/* ---------- Glossary: built-in terms (glossary.js) + your changes (chrome.storage.local) ----------
   glossaryUser   = { term: { km, en, cat } }   terms you added, or built-in terms you edited
   glossaryHidden = [ term, ... ]               built-in terms you deleted
   Built-in terms are never modified, so any change can be undone. */
Object.assign(LH, {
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
    const full = (entry.full || '').trim(), short = (entry.short || '').trim();
    user[key] = { km: entry.km, en: entry.en, cat: entry.cat };
    if (full) user[key].full = full;
    if (short) user[key].short = short;
    const same = base[key] && base[key].km === entry.km && base[key].en === entry.en && (base[key].cat || '') === entry.cat &&
      (base[key].full || '') === full && (base[key].short || '') === short;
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
    const f = (o) => ['km', 'en', 'cat', 'full', 'short'].map((k) => (o && o[k]) || '').join('\u0001');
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
      if (v.full) t.full = String(v.full);
      if (v.short) t.short = String(v.short);
      user[LH.norm(k)] = t;
      n++;
    }
    const hid = Array.isArray(obj && obj.hidden) ? obj.hidden.map(LH.norm) : hidden;
    await chrome.storage.local.set({ glossaryUser: user, glossaryHidden: [...new Set([...hidden, ...hid])].filter((h) => !user[h]) });
    return n;
  }
});
