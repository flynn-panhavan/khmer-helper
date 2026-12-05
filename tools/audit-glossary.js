#!/usr/bin/env node
/* Mechanical audit of src/data/glossary.js, to focus a Khmer speaker's review time.

     node tools/audit-glossary.js              print a summary, write docs/glossary-review.csv
     node tools/audit-glossary.js --fail       also exit 1 if any "bug" finding exists (for a release check)

   This tool checks FORM, not meaning. It cannot tell whether a Khmer translation is correct or natural; it finds things
   that are certainly wrong (broken Unicode, empty fields, mismatched pairs) and things worth a second look (the same
   Khmer used for two different terms, letter readings that may be wrong). Every "check" row in the CSV needs a person
   who reads Khmer.

   Severity:  bug = fix it   |   review = a Khmer speaker should look   |   info = for awareness                       */
const fs = require('fs'), path = require('path'), vm = require('vm');
const root = path.join(__dirname, '..');
const src = fs.readFileSync(path.join(root, 'src', 'data', 'glossary.js'), 'utf8');
const shared = fs.readFileSync(path.join(root, 'src', 'core', 'shared.js'), 'utf8');
const G = vm.runInNewContext(src + '\n;GLOSSARY');
const letters = vm.runInNewContext('(' + (shared.match(/KH_LETTERS:\s*(\{[^}]*\})/) || [0, '{}'])[1] + ')');
const said = vm.runInNewContext('(' + (shared.match(/SAID_AS_WORD:\s*(\[[^\]]*\])/) || [0, '[]'])[1] + ')');

const KH = /[\u1780-\u17FF]/;
const CONS = /[\u1780-\u17A2]/, INDEP = /[\u17A3-\u17B3]/;
const DEP = /[\u17B6-\u17D1\u17D3\u17DD]/;            // dependent vowels and signs: must follow a consonant (or another mark)
const rows = [];
const add = (sev, check, term, e, detail) => rows.push({ sev, check, term, cat: (e && e.cat) || '', km: (e && e.km) || '', detail });

const entries = Object.entries(G);
const byKm = new Map();

for (const [k, e] of entries) {
  const fields = { km: e.km, kmDef: e.kmDef, exKm: e.exKm, say: e.say };
  // 1. required fields
  if (!e.km || !String(e.km).trim()) add('bug', 'Khmer is empty', k, e, '');
  if (!e.en || !String(e.en).trim()) add('bug', 'English meaning is empty', k, e, '');
  if (!e.cat) add('review', 'No category', k, e, 'Shown under "Other"');
  // 2. pairs
  if (e.ex && !e.exKm) add('review', 'Example has no Khmer', k, e, e.ex);
  if (e.exKm && !e.ex) add('bug', 'Khmer example without an English example', k, e, e.exKm);
  if (e.kmDef && !e.en) add('bug', 'Khmer meaning without an English meaning', k, e, '');
  // 3. form of every Khmer field
  for (const [name, v] of Object.entries(fields)) {
    if (!v) continue;
    const s = String(v);
    if (s !== s.trim()) add('bug', name + ': leading or trailing space', k, e, JSON.stringify(s));
    if (/ {2,}|\t|\n/.test(s)) add('bug', name + ': double space, tab or line break', k, e, JSON.stringify(s));
    if (/\s[\u17D4\u17D5\u17D6\u17D7]/.test(s) || /\s,/.test(s)) add('bug', name + ': space before punctuation', k, e, s);
    if (/[\u200C\u200D\uFEFF]/.test(s)) add('review', name + ': invisible joiner character', k, e, 'U+200C, U+200D or U+FEFF');
    const zw = (s.match(/\u200B/g) || []).length;
    if (zw) add('info', name + ': zero-width space (word break hint)', k, e, zw + ' found');
    // a dependent vowel or sign must follow a consonant, an independent vowel, or another sign
    for (let i = 0; i < s.length; i++) {
      const c = s[i], p = s[i - 1] || '';
      if (DEP.test(c) && !(CONS.test(p) || INDEP.test(p) || DEP.test(p) || p === '\u17D2')) {
        add('bug', name + ': vowel or sign with no consonant before it', k, e, s + '  (position ' + i + ')'); break;
      }
      if (c === '\u17D2' && !(CONS.test(s[i + 1] || '') && (CONS.test(p) || INDEP.test(p) || DEP.test(p)))) {   // INDEP allowed: ឱ្យ ("to give") is a coeng after the vowel ឱ
        add('bug', name + ': coeng (subscript marker) not between two consonants', k, e, s + '  (position ' + i + ')'); break;
      }
    }
  }
  if (e.km) {
    const s = String(e.km);
    if (!KH.test(s)) add('review', 'Khmer field has no Khmer letters', k, e, s);
    if (s.trim().toLowerCase() === k.trim().toLowerCase()) add('review', 'Khmer is the same as the English term', k, e, s);
    const key = s.replace(/\s*\([^)]*\)\s*$/, '').trim();       // ignore a trailing "(English)" note
    if (KH.test(key)) { if (!byKm.has(key)) byKm.set(key, []); byKm.get(key).push(k); }
  }
  // 4. letter readings
  const spelled = !!e.full && /^[a-z0-9]{2,8}$/.test(k) && !said.includes(k);
  if (spelled && !e.say) {
    const missing = [...k].filter((c) => !letters[c]);
    if (missing.length) add('bug', 'Letter reading has no Khmer name for: ' + missing.join(' '), k, e, 'Add the letter to KH_LETTERS in core/shared.js');
    else if (k.length >= 4 && /^([^aeiou][aeiou]){2,}[^aeiou]?$/.test(k))
      add('review', 'Looks like a word: may be said as a word, not spelled', k, e, 'Now read as: ' + [...k].map((c) => letters[c]).join('-') + '. If people say it as a word, add it to SAID_AS_WORD in core/shared.js, or give the term a "say".');
    else if (k.length >= 3 && /^[^aeiou]*[aeiou][^aeiou]+([aeiou][^aeiou]*)?$/.test(k))
      add('info', 'Could be said as a word (weaker signal)', k, e, 'Now read as: ' + [...k].map((c) => letters[c]).join('-'));
  }
}
// 5. same Khmer for different terms (a learner cannot tell them apart)
for (const [kmText, terms] of byKm) {
  if (terms.length < 2) continue;
  const full = (t) => (G[t].full || G[t].short || '').toLowerCase();
  const distinct = terms.filter((t, i) => terms.findIndex((u) => full(u) && full(u) === full(t)) === i || !full(t));
  if (distinct.length < 2) continue;
  for (const t of terms) add('review', 'Same Khmer as another term', t, G[t], terms.filter((x) => x !== t).slice(0, 6).join(', ') + (terms.length > 7 ? ' ...' : ''));
}

const order = { bug: 0, review: 1, info: 2 };
rows.sort((a, b) => order[a.sev] - order[b.sev] || a.check.localeCompare(b.check) || a.term.localeCompare(b.term));

// summary
const count = (f) => rows.filter(f).length;
const byCheck = {};
rows.forEach((r) => { const k = r.sev + ' | ' + r.check.replace(/for: .*$/, 'for: ...'); byCheck[k] = (byCheck[k] || 0) + 1; });
console.log('Terms checked: ' + entries.length);
console.log('Findings: ' + count((r) => r.sev === 'bug') + ' bug, ' + count((r) => r.sev === 'review') + ' review, ' + count((r) => r.sev === 'info') + ' info\n');
Object.entries(byCheck).sort((a, b) => a[0].localeCompare(b[0])).forEach(([k, n]) => console.log(String(n).padStart(5) + '  ' + k));

const q = (s) => '"' + String(s == null ? '' : s).replace(/"/g, '""') + '"';
const csv = '\uFEFF' + ['severity,check,term,category,khmer,detail'].concat(rows.map((r) => [r.sev, r.check, r.term, r.cat, r.km, r.detail].map(q).join(','))).join('\r\n') + '\r\n';
const out = path.join(root, 'docs', 'glossary-review.csv');
fs.mkdirSync(path.dirname(out), { recursive: true });
fs.writeFileSync(out, csv);
console.log('\nWrote ' + path.relative(process.cwd(), out) + ' (' + rows.length + ' rows, opens in Excel or Google Sheets)');
if (process.argv.includes('--fail') && count((r) => r.sev === 'bug')) process.exit(1);
