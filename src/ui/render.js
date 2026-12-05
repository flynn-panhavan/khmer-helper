/* Shared result layout for the side panel and the on-page card.
   KHR.build({ gl, glKm, meanings, example, ctx, lang }) returns the "Meaning" part of a result.
   showExample / showCtx (default true) hide the Example and "On this page" blocks.
   KHR.css is the matching stylesheet (the panel injects it, the on-page card adds it to its shadow root). */
(function () {
  function el(tag, cls, text) {
    const e = document.createElement(tag);
    if (cls) e.className = cls;
    if (text != null) e.textContent = text;
    return e;
  }

  /* regex that finds the selected word (and simple forms of it: loaded -> load) inside a sentence */
  const esc = (s) => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  function wordRe(words) {
    const forms = new Set();
    (words || []).forEach((w) => {
      w = String(w || '').toLowerCase().trim();
      if (!w) return;
      forms.add(w);
      if (/^[a-z'’-]+$/.test(w)) {
        [[/ies$/, 'y'], [/es$/, ''], [/s$/, ''], [/ed$/, ''], [/ed$/, 'e'], [/ing$/, ''], [/ing$/, 'e']].forEach(([r, x]) => {
          if (r.test(w)) { const b = w.replace(r, x); if (b.length > 2) forms.add(b); }
        });
      }
    });
    if (!forms.size) return null;
    return new RegExp('(?<![A-Za-z])(?:' + [...forms].sort((a, b) => b.length - a.length).map(esc).join('|') + ')[A-Za-z]*', 'gi');
  }
  /* text with the matches wrapped in <b class="kw"> (no innerHTML) */
  function marked(text, re) {
    const f = document.createDocumentFragment();
    if (!re) { f.append(text); return f; }
    let i = 0, m;
    re.lastIndex = 0;
    while ((m = re.exec(text))) {
      if (!m[0]) { re.lastIndex++; continue; }
      if (m.index > i) f.append(text.slice(i, m.index));
      f.append(el('b', 'kw', m[0]));
      i = m.index + m[0].length;
    }
    if (i < text.length) f.append(text.slice(i));
    return f;
  }
  /* Which meaning fits the sentence the learner is reading?
     "a loaded truck" -> adjective, "have loaded the truck" / "to load" -> verb. Only clear signals count;
     otherwise the dictionary order is kept. The fitting meaning moves first and is marked. */
  const DET = /^(a|an|the|this|that|these|those|my|your|his|her|its|our|their|some|any|each|every|another)$/;
  const ADV = /^(very|so|too|quite|really|more|most|extremely|fully|highly)$/;
  const HAVE = /^(has|have|had|having)$/;
  const MODAL = /^(to|will|would|can|could|should|may|might|must|do|does|did)$/;
  function guessPos(word, ctx) {
    const re = wordRe([word]);
    if (!re || !ctx) return '';
    const m = re.exec(ctx);
    if (!m) return '';
    const p = /([A-Za-z']+)\s*$/.exec(ctx.slice(0, m.index));
    if (!p) return '';
    const prev = p[1].toLowerCase(), w = m[0].toLowerCase(), part = /(ed|ing)$/.test(w);
    if (ADV.test(prev)) return 'adjective';
    if (DET.test(prev)) return part ? 'adjective' : 'noun';
    if (MODAL.test(prev)) return 'verb';
    if (HAVE.test(prev) && /ed$/.test(w)) return 'verb';
    return '';
  }
  function rank(meanings, word, ctx) {
    const list = (meanings || []).map((m) => ({ ...m }));
    const pos = list.length > 1 ? guessPos(word, ctx) : '';
    const i = pos ? list.findIndex((m) => m.pos === pos) : -1;
    if (i < 0) return list;
    list[i].best = true;
    return [list[i], ...list.filter((_, j) => j !== i)];
  }
  let boxN = 0;       // unique ids for aria-controls (a card can be redrawn many times)
  let exKmOpen = '';   // example whose Khmer line is open (kept when the card is redrawn)

  /* one language line (Khmer or English) with "Read more" when it is long; re = highlight the word */
  function line(lang, text, re) {
    const row = el('div', 'ml ml-' + lang);
    const col = el('div', 'ml-col');
    const p = el('p', 'ml-text');
    p.append(marked(text, re));
    p.lang = lang;
    col.append(p);
    if (text.length > (lang === 'km' ? 70 : 90)) {
      p.classList.add('clamp');
      const more = el('button', 'ml-more', 'Read more');
      more.type = 'button';
      more.setAttribute('aria-expanded', 'false');
      more.onclick = () => {
        const clamped = p.classList.toggle('clamp');
        more.textContent = clamped ? 'Read more' : 'Show less';
        more.setAttribute('aria-expanded', String(!clamped));
      };
      col.append(more);
    }
    row.append(col);
    return row;
  }

  function item(it) {
    const row = el('div', 'mi');
    if (it.tag || it.pos) {
      const top = el('div', 'mi-top');
      if (it.tag) top.append(el('span', it.plain ? 'sg-badge' : 'sg-badge accent', it.tag));
      if (it.pos) top.append(el('span', 'mi-pos', it.pos));
      row.append(top);
    }
    if (it.km) row.append(line('km', it.km));
    if (it.en) row.append(line('en', it.en));
    return row;
  }

  /* a section caption: English in the caption style, Khmer beside it with normal spacing (tracking and caps distort Khmer) */
  function cap(en, km) {
    const c = el('div', 'kcap', en);
    if (km) { const k = el('span', 'kcap-km', km); k.lang = 'km'; c.append(' · ', k); }
    return c;
  }
  /* the big Khmer translation: always marked lang=km (screen readers, font choice) */
  function km(text, cls) { const d = el('div', 'km' + (cls || ''), text); d.lang = 'km'; return d; }

  function build(o) {
    const wrap = el('div', 'kmeans');
    wrap.dataset.lang = o.lang || 'both';
    if (o.form && o.form.text) {      // Full form / Short form of an abbreviation
      const f = el('div', 'kform');
      f.append(el('span', 'kform-tag', o.form.label), el('span', 'kform-text', o.form.text));
      wrap.append(f);
    }
    /* how to say it: letter by letter for abbreviations (DNS = D N S), in Khmer letters when known */
    const pr = o.gl && o.gl.pron;
    if (pr && (pr.kh || pr.spell)) {
      const p = el('div', 'kform kpron');
      p.append(el('span', 'kform-tag', pr.spell ? 'Say the letters' : 'Say it'));
      if (pr.kh) { const t = el('span', 'kform-text', pr.kh); t.lang = 'km'; p.append(t); }
      if (pr.spell && o.speak) {
        const b = el('button', 'sg-icon-btn kpron-btn'); b.type = 'button';
        b.setAttribute('aria-label', 'Hear the letters ' + pr.spell); b.title = pr.spell;
        b.append(icon('volume-high'));
        b.onclick = () => o.speak(pr.spell, b);
        p.append(b);
      }
      wrap.append(p);
    }
    const items = [];
    if (o.gl) items.push({ tag: 'Tech glossary · ' + (o.gl.cat || 'Tech'), km: o.glKm, en: o.gl.en });
    // a word that is also in the tech glossary may mean something else in everyday English (port, host, window...)
    (o.meanings || []).forEach((m, i) => items.push({ pos: o.headPos && i === 0 ? '' : m.pos, km: m.km, en: m.def, tag: o.gl ? 'Everyday English' : (m.best ? 'Fits this page' : ''), plain: !!o.gl }));

    if (items.length) {
      wrap.append(cap('Meaning', 'អត្ថន័យ'));
      items.slice(0, 1).forEach((it) => wrap.append(item(it)));   // one meaning first; the rest are one tap away
      const rest = items.slice(1);
      if (rest.length) {
        const box = el('div', 'kmore-box');
        box.hidden = true;
        rest.forEach((it) => box.append(item(it)));
        const t = el('button', 'sg-btn sm kmore');
        t.type = 'button';
        box.id = 'kmore-' + (++boxN);
        t.setAttribute('aria-controls', box.id);
        const label = () => {
          t.replaceChildren(icon(box.hidden ? 'chevron-down' : 'chevron-up'), document.createTextNode(box.hidden ? 'Show ' + rest.length + ' more ' + (rest.length === 1 ? 'meaning' : 'meanings') : 'Show fewer meanings'));
          t.setAttribute('aria-expanded', String(!box.hidden));
        };
        label();
        t.onclick = () => { box.hidden = !box.hidden; label(); };
        wrap.append(box, t);
      }
    }
    if (o.example && o.showExample !== false) {
      const re = wordRe(o.words);
      // an example that does not contain the selected word teaches nothing: leave it out
      const fits = !re || new RegExp(re.source, 'i').test(o.example);
      if (fits) {
        const ex = el('div', 'kex kex-pair');
        const kmOnly = o.lang === 'km' && o.exampleKm;
        if (!kmOnly) ex.append(line('en', o.example, re));
        if (o.exampleKm && o.lang !== 'en') {
          const kl = line('km', o.exampleKm);
          if (!kmOnly) {
            const open = exKmOpen === o.example;
            kl.hidden = !open;
            const t = el('button', 'ml-more kmtoggle', open ? 'Hide Khmer' : 'ខ្មែរ · Khmer');
            t.type = 'button'; t.setAttribute('aria-expanded', String(open));
            t.onclick = () => {
              kl.hidden = !kl.hidden;
              exKmOpen = kl.hidden ? '' : o.example;
              t.textContent = kl.hidden ? 'ខ្មែរ · Khmer' : 'Hide Khmer';
              t.setAttribute('aria-expanded', String(!kl.hidden));
            };
            ex.append(t);
          }
          ex.append(kl);
        }
        wrap.append(cap('Example', 'ឧទាហរណ៍'), ex);
      }
    }
    if (o.ctx && o.showCtx !== false) wrap.append(el('div', 'kcap', 'On this page'), el('div', 'kex', o.ctx));
    return wrap;
  }

  /* Khmer needs normal letter spacing and tall lines; the theme's tight tracking squashes it */
  const css = `
  .hero{margin-top:10px;padding:8px 14px;border-radius:12px;background:var(--accent-soft);border:1px solid color-mix(in srgb,var(--accent) 26%,transparent)}
  .hero-cap{font-size:10px;font-weight:700;text-transform:uppercase;letter-spacing:.08em;color:var(--accent-text)}
  .hero .km{margin:0;font-size:calc(26px * var(--kh-scale,1));line-height:1.6;letter-spacing:0;font-weight:700;color:var(--accent-text)}
  /* long selections (a sentence or paragraph): small, clamped source text so the translation stays in view */
  .long .word{font-size:13px;font-weight:500;line-height:1.55;letter-spacing:0;color:var(--muted);cursor:pointer;display:-webkit-box;-webkit-box-orient:vertical;-webkit-line-clamp:3;overflow:hidden}
  .long .word.open{display:block;-webkit-line-clamp:unset}
  .long .hero .km{font-size:calc(18px * var(--kh-scale,1));line-height:1.75;font-weight:600}
  .kmeans{margin-top:4px}
  .kform{display:flex;align-items:baseline;flex-wrap:wrap;gap:6px 10px;margin:12px 0 0;padding:9px 12px;border-radius:10px;background:var(--surface-2);border:1px solid var(--border)}
  .kform-tag{font-size:10px;font-weight:700;text-transform:uppercase;letter-spacing:.08em;color:var(--muted)}
  .kform-text{font-size:calc(15px * var(--kh-scale,1));font-weight:700;line-height:1.4;letter-spacing:0;color:var(--text);overflow-wrap:anywhere}
  .kcap{font-size:11px;font-weight:700;text-transform:uppercase;letter-spacing:.06em;color:var(--text-2);margin:18px 0 4px}
  .mi{display:flex;flex-direction:column;gap:6px;padding:10px 0}
  .mi + .mi,.kmore-box .mi{border-top:1px solid var(--border)}
  .kmore-box .mi:first-child{border-top:1px solid var(--border)}
  .mi-top{display:flex;gap:8px;align-items:center;flex-wrap:wrap}
  .mi-pos{font-size:12px;font-style:italic;color:var(--text-2)}
  .ml{display:block}
  .ml-text{margin:0;overflow-wrap:break-word;word-break:normal;line-break:auto}
  .ml-km .ml-text{font-size:calc(16px * var(--kh-scale,1));line-height:1.75;letter-spacing:0;color:var(--text)}
  .ml-en .ml-text{font-size:calc(13px * var(--kh-scale,1));line-height:1.55;letter-spacing:0;color:var(--text-2)}
  .ml-km + .ml-en{margin-top:2px}
  .ml[hidden]{display:none}
  .kw{font-weight:800;color:var(--accent-text)}
  .kmtoggle{align-self:flex-start}
  .ml-text.clamp{display:-webkit-box;-webkit-line-clamp:2;-webkit-box-orient:vertical;overflow:hidden}
  .ml-more{border:0;background:none;padding:2px 0;font:700 11.5px var(--font);color:var(--accent-text);cursor:pointer}
  .ml-more:hover{text-decoration:underline}
  .kmore{width:100%;margin-top:8px;justify-content:center;gap:6px;color:var(--accent-text);border-style:dashed}
  .kmore svg{font-size:13px}
  .kcap-km{text-transform:none;letter-spacing:0;font-size:12.5px;font-weight:700}
  :root[data-text-size="large"],:host([data-text-size="large"]){--kh-scale:1.15}
  :root[data-text-size="larger"],:host([data-text-size="larger"]){--kh-scale:1.3}
  .kpron{align-items:center}.kpron .kform-text{flex:1;font-size:calc(16px * var(--kh-scale,1));line-height:1.8}.kpron-btn{margin-left:auto}
  .kex-pair{display:flex;flex-direction:column;gap:6px}.kex-pair .ml-en .ml-text{font-size:calc(13px * var(--kh-scale,1));color:var(--text-2)}
  .kex{margin-top:4px;padding-left:10px;border-left:3px solid color-mix(in srgb,var(--accent) 38%,transparent);color:var(--text-2);font-size:calc(13px * var(--kh-scale,1));line-height:1.55}
  .kmeans[data-lang="km"] .ml-en,.kmeans[data-lang="en"] .ml-km{display:none}
`;

  /* Inline SVG icons. The on-page card must not depend on the icon font: some sites (CSP font-src)
     refuse fonts that come from the extension, and the icons then show as empty boxes. */
  const F = { fill: 'currentColor' };
  const S = (w) => ({ fill: 'none', stroke: 'currentColor', 'stroke-width': w, 'stroke-linecap': 'round' });
  const SVG = {
    'volume-high': [['path', { d: 'M4 9.5v5h3.5L12 18.5v-13L7.5 9.5H4z', ...F }], ['path', { d: 'M15.5 9a4 4 0 0 1 0 6M18 6.5a7.5 7.5 0 0 1 0 11', ...S(2) }]],
    'xmark': [['path', { d: 'M6 6l12 12M18 6L6 18', ...S(2.4) }]],
    'chevron-down': [['path', { d: 'M6 9.5l6 6 6-6', ...S(2.4) }]],
    'chevron-up': [['path', { d: 'M6 14.5l6-6 6 6', ...S(2.4) }]],
    'circle-exclamation': [['circle', { cx: 12, cy: 12, r: 9.5, ...S(2) }], ['path', { d: 'M12 7v6', ...S(2.4) }], ['circle', { cx: 12, cy: 16.5, r: 1.4, ...F }]]
  };
  function icon(name, extra) {
    if (!SVG[name]) { const i = el('i', 'fa-solid fa-' + name + (extra ? ' ' + extra : '')); i.setAttribute('aria-hidden', 'true'); return i; }
    const NS = 'http://www.w3.org/2000/svg';
    const mk = (tag, attrs) => { const n = document.createElementNS(NS, tag); for (const k in attrs) n.setAttribute(k, attrs[k]); return n; };
    const s = mk('svg', { viewBox: '0 0 24 24', width: '1em', height: '1em', 'aria-hidden': 'true', focusable: 'false' });
    s.style.cssText = 'display:inline-block;vertical-align:-.125em;flex:none' + (extra && /fa-fw/.test(extra) ? ';margin:0 .125em' : '');
    SVG[name].forEach(([tag, attrs]) => s.append(mk(tag, attrs)));
    return s;
  }

  window.KHR = { build, css, icon, rank, km };
})();
