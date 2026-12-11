/* Soft Glass v1.4 soft-glass.js: appearance (theme, accent, motion, Khmer help) saved in localStorage.
   Plain script, no dependencies. Window API: SGS.appearance.get() / .set({theme, accent, motion, kh}) / .reset().
   Markup hooks (all optional):
     [data-sg-theme-toggle]      button: flips light / dark (aria-pressed is true when dark)
     [data-sg-theme="system|light|dark"] button: picks the theme (aria-pressed marks the current one)
     [data-sg-motion="full|calm"] button: picks the motion level (aria-pressed marks the current one)
     [data-sg-accent="teal"]     button: picks an accent (aria-pressed marks the current one)
     [data-sg-kh-toggle]         checkbox or button: show or hide Khmer help (.sg-kh)
     [data-sg-nav] > a|button    sidebar: the clicked item gets aria-current="page" (not the brand link or the .sg-side-foot user card, v1.4)
     .sg-tabs > button           sliding tabs: sets data-i and aria-selected on click
     .sg-select > select         dropdown: upgraded to a button + listbox (keyboard, type-ahead, groups, icons).
                                 <option data-icon="globe" data-desc="Short hint">. API: SGS.select.init(root) / .refresh(select)
   Feedback (v1.2):
     SGS.toast(message | {title, message, type: ok|info|warn|danger, icon, duration, sticky, key, action:{label,onClick}})
         + SGS.toast.ok / .info / .warn / .error (message, options). Returns {el, dismiss()}.
     SGS.confirm({title, message, kh, details:[], confirmText, cancelText, tone: danger|warn|default, icon, typeToConfirm})
         -> Promise<boolean>. Danger and warn dialogs focus Cancel first; typeToConfirm disables the button until the word is typed.
     SGS.act({button, confirm, run, success, error, cancelled}) -> Promise<{ok, result|error|cancelled}>:
         confirm (optional) -> busy button -> run() (may return a promise) -> success or error toast.
     SGS.busy(button, true|false): spinner + disabled while an action runs.
     Declarative (no script): data-sg-confirm="Message" [data-sg-title, data-sg-confirm-label, data-sg-cancel-label, data-sg-tone,
         data-sg-icon, data-sg-type="DELETE", data-sg-details="one|two", data-sg-confirm-kh] on a button, link or form: the dialog
         opens first and the original click or submit runs only after OK.
         data-sg-toast="Saved" [data-sg-toast-title, data-sg-toast-type] shows a toast after the click (after OK when it also has data-sg-confirm).
   Avatars (v1.4):
     SGS.avatar.initials(name, emailFallback) -> "SC" (two letters; "?" when both are empty).
     SGS.avatar.render(el, {name, email, photo}) -> fills a .sg-avatar with the photo (data:image or https only) or the initials. Uses DOM text, never HTML.
     SGS.avatar.fromFile(file, {size:192, quality:.82, maxBytes:8e6}) -> Promise<"data:image/jpeg;base64,...">: centre-crops to a square and
         shrinks (about 10 to 20 KB), so it can be stored in a database field. Rejects with Error("type") or Error("size"). */
(function () {
  "use strict";
  var KEY = "soft-glass.appearance", root = document.documentElement;
  var defaults = { theme: "system", accent: "teal", motion: "full", kh: true };

  function read() {
    try { return Object.assign({}, defaults, JSON.parse(localStorage.getItem(KEY)) || {}); }
    catch (e) { return Object.assign({}, defaults); }
  }
  function save(p) { try { localStorage.setItem(KEY, JSON.stringify(p)); } catch (e) {} }
  function isDark(p) { return p.theme === "dark" || (p.theme === "system" && matchMedia("(prefers-color-scheme: dark)").matches); }

  function apply(p) {
    if (p.theme === "light" || p.theme === "dark") root.dataset.theme = p.theme; else delete root.dataset.theme;
    root.dataset.accent = p.accent; root.dataset.motion = p.motion;
    root.classList.toggle("hide-kh", !p.kh);
    document.querySelectorAll("[data-sg-theme-toggle]").forEach(function (b) {
      b.setAttribute("aria-pressed", String(isDark(p)));
      var i = b.querySelector("i"); if (i) i.className = "fa-solid " + (isDark(p) ? "fa-sun" : "fa-moon");
    });
    document.querySelectorAll("[data-sg-theme]").forEach(function (b) {
      b.setAttribute("aria-pressed", String(b.dataset.sgTheme === p.theme));
    });
    document.querySelectorAll("[data-sg-motion]").forEach(function (b) {
      b.setAttribute("aria-pressed", String(b.dataset.sgMotion === p.motion));
    });
    document.querySelectorAll("[data-sg-accent]").forEach(function (b) {
      b.setAttribute("aria-pressed", String(b.dataset.sgAccent === p.accent));
    });
    document.querySelectorAll("[data-sg-kh-toggle]").forEach(function (b) {
      if ("checked" in b) b.checked = p.kh; else b.setAttribute("aria-pressed", String(p.kh));
    });
  }

  var state = read();
  var api = {
    get: function () { return Object.assign({}, state); },
    set: function (patch) { state = Object.assign(state, patch); save(state); apply(state); },
    reset: function () { state = Object.assign({}, defaults); save(state); apply(state); }
  };
  window.SGS = { appearance: api };


  /* ---------- dropdown: native <select> inside .sg-select becomes button + listbox; the select stays as the source of truth ---------- */
  var uid = 0, openDd = null;
  var valDesc = Object.getOwnPropertyDescriptor(HTMLSelectElement.prototype, "value");
  var idxDesc = Object.getOwnPropertyDescriptor(HTMLSelectElement.prototype, "selectedIndex");
  function el(tag, cls, text) { var n = document.createElement(tag); if (cls) n.className = cls; if (text != null) n.textContent = text; return n; }
  function icon(name, cls) { var i = el("i", "fa-solid fa-" + name + (cls ? " " + cls : "")); i.setAttribute("aria-hidden", "true"); return i; }

  function enhanceSelect(sel) {
    var wrap = sel.parentElement;
    if (!wrap || sel.__sg || sel.multiple || sel.size > 1 || wrap.hasAttribute("data-sg-native")) return;
    var id = "sgs" + (++uid), btn = el("button", "sg-select-btn"), val = el("span", "sg-select-val");
    var list = null, opts = [], active = -1, typed = "", typedAt = 0, ico = null;
    sel.__sg = true; sel.tabIndex = -1; sel.setAttribute("aria-hidden", "true");
    btn.type = "button"; btn.id = id + "-btn"; val.id = id + "-val"; btn.appendChild(val);
    btn.setAttribute("role", "combobox"); btn.setAttribute("aria-haspopup", "listbox"); btn.setAttribute("aria-expanded", "false"); btn.setAttribute("aria-controls", id + "-list");
    var labels = sel.labels ? Array.prototype.slice.call(sel.labels) : [];
    labels.forEach(function (l) { if (!l.id) l.id = id + "-lbl" + labels.indexOf(l); });
    var ids = labels.map(function (l) { return l.id; }).concat(val.id);
    if (sel.getAttribute("aria-label")) btn.setAttribute("aria-label", sel.getAttribute("aria-label")); else btn.setAttribute("aria-labelledby", ids.join(" "));
    wrap.insertBefore(btn, sel); wrap.classList.add("is-enhanced");
    sel.addEventListener("focus", function () { btn.focus(); });

    function sync() {
      var o = sel.options[sel.selectedIndex];
      val.textContent = o ? o.text : "";
      btn.classList.toggle("is-placeholder", !o || (o.value === "" && !!o.disabled) || o.value === "");
      btn.disabled = sel.disabled;
      if (ico) { ico.remove(); ico = null; }
      if (o && o.dataset.icon) { ico = icon(o.dataset.icon, "sg-opt-ico"); btn.insertBefore(ico, val); }
    }
    function build() {
      list = el("div", "sg-select-list"); list.id = id + "-list"; list.setAttribute("role", "listbox"); list.tabIndex = -1;
      if (sel.getAttribute("aria-label")) list.setAttribute("aria-label", sel.getAttribute("aria-label")); else list.setAttribute("aria-labelledby", ids.join(" "));
      opts = [];
      function add(o, parent) {
        var d = el("div", "sg-opt"); d.id = id + "-o" + opts.length; d.setAttribute("role", "option");
        d.setAttribute("aria-selected", String(o.selected)); if (o.disabled) d.setAttribute("aria-disabled", "true");
        if (o.dataset.icon) d.appendChild(icon(o.dataset.icon, "sg-opt-ico"));
        var body = el("span", "sg-opt-body"); body.appendChild(el("span", "sg-opt-text", o.text));
        if (o.dataset.desc) body.appendChild(el("span", "sg-opt-desc", o.dataset.desc));
        d.appendChild(body); d.appendChild(icon("check", "sg-opt-check"));
        d.__o = o; opts.push(d); parent.appendChild(d);
      }
      Array.prototype.forEach.call(sel.children, function (c) {
        if (c.tagName === "OPTGROUP") {
          var g = el("div", "sg-opt-group", c.label); g.setAttribute("role", "presentation"); list.appendChild(g);
          Array.prototype.forEach.call(c.children, function (o) { add(o, list); });
        } else if (c.tagName === "OPTION" && !(c.value === "" && c.disabled)) add(c, list);
      });
      if (!opts.length) list.appendChild(el("div", "sg-opt-empty", "No options"));
    }
    function setActive(i, scroll) {
      if (active > -1 && opts[active]) opts[active].removeAttribute("data-active");
      active = i;
      if (i > -1 && opts[i]) {
        opts[i].setAttribute("data-active", ""); btn.setAttribute("aria-activedescendant", opts[i].id);
        if (scroll !== false) opts[i].scrollIntoView({ block: "nearest" });
      } else btn.removeAttribute("aria-activedescendant");
    }
    function step(from, dir) {
      for (var i = from + dir; i >= 0 && i < opts.length; i += dir) if (!opts[i].hasAttribute("aria-disabled")) return i;
      return from;
    }
    function place() {
      if (!list) return;
      var r = btn.getBoundingClientRect(), vh = innerHeight, vw = innerWidth, m = 8;
      list.style.minWidth = Math.max(180, r.width) + "px"; list.style.maxHeight = "320px";
      var h = Math.min(list.scrollHeight, 320), below = vh - r.bottom - m - 6, above = r.top - m - 6;
      var down = below >= h || below >= above, room = Math.max(120, down ? below : above);
      list.style.maxHeight = Math.min(320, room) + "px";
      list.dataset.side = down ? "bottom" : "top";
      var w = list.offsetWidth, left = Math.min(Math.max(m, r.left), Math.max(m, vw - w - m));
      list.style.left = left + "px";
      if (down) { list.style.top = (r.bottom + 6) + "px"; list.style.bottom = "auto"; }
      else { list.style.bottom = (vh - r.top + 6) + "px"; list.style.top = "auto"; }
    }
    function open(focusLast) {
      if (sel.disabled || openDd === api2) return;
      if (openDd) openDd.close();
      build(); document.body.appendChild(list);
      var cur = opts.indexOf(opts.filter(function (d) { return d.__o.selected; })[0]);
      list.setAttribute("data-open", ""); wrap.setAttribute("data-open", ""); btn.setAttribute("aria-expanded", "true");
      place(); setActive(cur > -1 ? cur : step(-1, 1));
      if (focusLast) setActive(step(opts.length, -1));
      openDd = api2;
    }
    function close() {
      if (openDd !== api2) return;
      openDd = null; if (list) list.remove();
      wrap.removeAttribute("data-open"); btn.setAttribute("aria-expanded", "false"); btn.removeAttribute("aria-activedescendant"); active = -1;
    }
    function choose(i) {
      var d = opts[i]; if (!d || d.hasAttribute("aria-disabled")) return;
      var changed = sel.selectedIndex !== d.__o.index;
      idxDesc.set.call(sel, d.__o.index); sync(); close(); btn.focus();
      if (changed) { sel.dispatchEvent(new Event("input", { bubbles: true })); sel.dispatchEvent(new Event("change", { bubbles: true })); }
    }
    var api2 = { close: close, place: place, contains: function (n) { return n === btn || (list && list.contains(n)); }, list: function () { return list; } };

    btn.addEventListener("click", function () { if (openDd === api2) close(); else open(); });
    btn.addEventListener("keydown", function (e) {
      var k = e.key, isOpen = openDd === api2;
      if (!isOpen) {
        if (k === "ArrowDown" || k === "ArrowUp" || k === "Enter" || k === " ") { e.preventDefault(); open(k === "ArrowUp"); return; }
      } else if (k === "ArrowDown") { e.preventDefault(); setActive(step(active, 1)); return; }
      else if (k === "ArrowUp") { e.preventDefault(); setActive(step(active, -1)); return; }
      else if (k === "Home") { e.preventDefault(); setActive(step(-1, 1)); return; }
      else if (k === "End") { e.preventDefault(); setActive(step(opts.length, -1)); return; }
      else if (k === "PageDown") { e.preventDefault(); var j = active; for (var a = 0; a < 6; a++) j = step(j, 1); setActive(j); return; }
      else if (k === "PageUp") { e.preventDefault(); var q = active; for (var b = 0; b < 6; b++) q = step(q, -1); setActive(q); return; }
      else if (k === "Enter" || k === " ") { e.preventDefault(); choose(active); return; }
      else if (k === "Escape") { e.preventDefault(); close(); return; }
      else if (k === "Tab") { if (active > -1) choose(active); close(); return; }
      if (k.length === 1 && !e.ctrlKey && !e.metaKey && !e.altKey && k !== " ") {
        var now = Date.now(); typed = (now - typedAt > 600 ? "" : typed) + k.toLowerCase(); typedAt = now;
        if (!isOpen) open();
        var all = opts.length ? opts : [], start = active > -1 ? active : 0, n = all.length;
        for (var t = 0; t < n; t++) {
          var idx = (start + (typed.length > 1 ? 0 : 1) + t) % n;
          if (!all[idx].hasAttribute("aria-disabled") && all[idx].__o.text.toLowerCase().indexOf(typed) === 0) { setActive(idx); break; }
        }
      }
    });
    document.addEventListener("pointerdown", function (e) {
      if (openDd === api2 && !api2.contains(e.target)) close();
    });
    document.addEventListener("mousedown", function (e) {
      if (openDd === api2 && list && list.contains(e.target)) e.preventDefault();
    }, true);
    document.addEventListener("click", function (e) {
      if (openDd !== api2 || !list) return;
      var d = e.target.closest && e.target.closest(".sg-opt");
      if (d && list.contains(d)) choose(opts.indexOf(d));
    });
    document.addEventListener("pointermove", function (e) {
      if (openDd !== api2 || !list) return;
      var d = e.target.closest && e.target.closest(".sg-opt");
      if (d && list.contains(d) && !d.hasAttribute("aria-disabled")) { var i = opts.indexOf(d); if (i !== active) setActive(i, false); }
    });
    addEventListener("resize", function () { if (openDd === api2) place(); });
    addEventListener("scroll", function (e) { if (openDd === api2 && !(list && list.contains(e.target))) place(); }, true);
    btn.addEventListener("blur", function () { setTimeout(function () { if (openDd === api2 && document.activeElement !== btn) close(); }, 0); });

    // keep the display right when scripts set the value or change the options
    Object.defineProperty(sel, "value", { configurable: true, get: function () { return valDesc.get.call(sel); }, set: function (v) { valDesc.set.call(sel, v); sync(); } });
    Object.defineProperty(sel, "selectedIndex", { configurable: true, get: function () { return idxDesc.get.call(sel); }, set: function (v) { idxDesc.set.call(sel, v); sync(); } });
    new MutationObserver(function () { sync(); if (openDd === api2) { close(); } }).observe(sel, { childList: true, subtree: true, attributes: true, attributeFilter: ["disabled", "selected", "label"] });
    if (sel.form) sel.form.addEventListener("reset", function () { setTimeout(sync, 0); });
    sel.addEventListener("change", sync);
    sel.__sgSync = sync; sync();
  }
  function initSelects(root) {
    Array.prototype.forEach.call((root || document).querySelectorAll(".sg-select>select"), enhanceSelect);
  }
  window.SGS.select = { init: initSelects, refresh: function (s) { if (s && s.__sgSync) s.__sgSync(); } };

  /* ---------- feedback: toasts, confirm dialogs, busy buttons ---------- */
  var TONES = {
    ok: { icon: "circle-check", ms: 4000 }, info: { icon: "circle-info", ms: 4500 },
    warn: { icon: "triangle-exclamation", ms: 6500 }, danger: { icon: "circle-exclamation", ms: 8000 }
  };
  var toastBox = null, live = [], MAX_TOASTS = 4;

  function toastHost() {
    if (toastBox && toastBox.isConnected) return toastBox;
    toastBox = el("div", "sg-toasts");
    toastBox.setAttribute("role", "region"); toastBox.setAttribute("aria-label", "Notifications"); toastBox.setAttribute("aria-live", "polite");
    if (typeof toastBox.showPopover === "function") toastBox.setAttribute("popover", "manual"); // top layer: stays above open dialogs
    document.body.appendChild(toastBox);
    return toastBox;
  }
  function raiseToasts() {
    var b = toastBox; if (!b || !b.hasAttribute("popover")) return;
    try {
      if (!b.matches(":popover-open")) b.showPopover();
      else if (document.querySelector("dialog[open]")) { b.hidePopover(); b.showPopover(); }
    } catch (e) {}
  }

  function toast(a, b) {
    var o = typeof a === "string" ? Object.assign({ message: a }, b || {}) : Object.assign({}, a || {});
    var type = TONES[o.type] ? o.type : "info", tone = TONES[type];
    var dur = o.sticky ? 0 : (o.duration != null ? o.duration : tone.ms);
    var title = o.title, msg = o.message;
    if (!title) { title = msg; msg = null; }
    if (o.key) live.slice().forEach(function (k) { if (k.key === o.key) k.dismiss(true); });
    while (live.length >= MAX_TOASTS) live[0].dismiss(true);

    var n = el("div", "sg-toast sg-glass " + type);
    n.setAttribute("role", type === "danger" ? "alert" : "status");
    var ico = el("span", "sg-toast-ico"); ico.appendChild(icon(o.icon || tone.icon)); n.appendChild(ico);
    var body = el("div", "sg-toast-body"); body.appendChild(el("span", "sg-toast-title", title || ""));
    if (msg) body.appendChild(el("span", "sg-toast-msg", msg));
    n.appendChild(body);

    var left = dur, started = 0, timer = null, gone = false;
    var handle = { el: n, key: o.key, dismiss: dismiss };
    function dismiss(instant) {
      if (gone) return; gone = true; clearTimeout(timer);
      live = live.filter(function (k) { return k !== handle; });
      n.classList.add("is-leaving");
      setTimeout(function () { n.remove(); }, instant === true ? 0 : 220);
    }
    function run() { if (!dur || gone) return; clearTimeout(timer); started = Date.now(); timer = setTimeout(dismiss, left); }
    function pause() { if (!dur || gone || !timer) return; clearTimeout(timer); timer = null; left = Math.max(1500, left - (Date.now() - started)); }

    if (o.action && o.action.label) {
      var act = el("button", "sg-toast-act", o.action.label); act.type = "button";
      act.addEventListener("click", function () { dismiss(); try { if (o.action.onClick) o.action.onClick(handle); } catch (e) { console.error(e); } });
      n.appendChild(act);
    }
    var x = el("button", "sg-icon-btn sg-toast-x"); x.type = "button"; x.setAttribute("aria-label", "Dismiss notification"); x.appendChild(icon("xmark"));
    x.addEventListener("click", function () { dismiss(); }); n.appendChild(x);
    if (dur) { var bar = el("span", "sg-toast-bar"); bar.style.setProperty("--dur", dur + "ms"); bar.setAttribute("aria-hidden", "true"); n.appendChild(bar); }

    n.addEventListener("pointerenter", pause); n.addEventListener("pointerleave", run);
    n.addEventListener("focusin", pause); n.addEventListener("focusout", run);
    toastHost().appendChild(n); live.push(handle); raiseToasts(); run();
    return handle;
  }
  function toastOf(type) { return function (a, b) { var o = typeof a === "string" ? Object.assign({ message: a }, b || {}) : Object.assign({}, a || {}); o.type = type; return toast(o); }; }
  toast.ok = toastOf("ok"); toast.info = toastOf("info"); toast.warn = toastOf("warn"); toast.error = toastOf("danger");

  /* ---------- confirm dialog: native <dialog>, resolves true (confirmed) or false (cancelled, Escape, backdrop) ---------- */
  var dlgChain = Promise.resolve(), dlgUid = 0;
  var TONE_ICON = { danger: "triangle-exclamation", warn: "circle-exclamation", info: "circle-question" };

  function confirmDialog(o) {
    o = typeof o === "string" ? { message: o } : Object.assign({}, o || {});
    var p = dlgChain.then(function () { return openConfirm(o); });
    dlgChain = p.catch(function () {});
    return p;
  }
  function openConfirm(o) {
    return new Promise(function (resolve) {
      var tone = o.tone === "danger" || o.tone === "warn" ? o.tone : "info";
      var id = "sgd" + (++dlgUid), prev = document.activeElement, finished = false, down = false;
      var dlg = el("dialog", "sg-dialog sg-glass"); dlg.dataset.tone = tone;
      dlg.setAttribute("aria-labelledby", id + "-t"); dlg.setAttribute("aria-describedby", id + "-d");
      if (tone !== "info") dlg.setAttribute("role", "alertdialog");

      var body = el("div", "sg-dlg-body"), chip = el("span", "sg-icon-chip lg" + (tone === "danger" ? " danger" : tone === "warn" ? " warn" : ""));
      chip.appendChild(icon(o.icon || TONE_ICON[tone])); body.appendChild(chip);
      var text = el("div", "sg-dlg-text");
      var h = el("h2", "sg-h3 sg-dlg-title", o.title || "Are you sure?"); h.id = id + "-t"; text.appendChild(h);
      var d = el("p", "sg-dlg-msg", o.message || ""); d.id = id + "-d"; text.appendChild(d);
      if (o.kh) { var kh = el("p", "sg-dlg-msg sg-kh", o.kh); kh.lang = "km"; text.appendChild(kh); }
      if (o.details && o.details.length) {
        var ul = el("ul", "sg-dlg-list"); o.details.forEach(function (t) { ul.appendChild(el("li", null, t)); }); text.appendChild(ul);
      }
      var input = null, need = o.typeToConfirm ? String(o.typeToConfirm) : "";
      if (need) {
        var f = el("div", "sg-field sg-dlg-type"), lb = el("label"); lb.htmlFor = id + "-in";
        lb.appendChild(document.createTextNode("Type ")); lb.appendChild(el("b", "sg-mono", need)); lb.appendChild(document.createTextNode(" to confirm"));
        input = el("input", "sg-input sg-mono"); input.id = id + "-in"; input.type = "text";
        input.autocomplete = "off"; input.spellcheck = false; input.setAttribute("autocapitalize", "off");
        f.appendChild(lb); f.appendChild(input); text.appendChild(f);
      }
      body.appendChild(text); dlg.appendChild(body);

      var bar = el("div", "sg-dlg-actions");
      var no = el("button", "sg-btn", o.cancelText || "Cancel"); no.type = "button";
      var yes = el("button", "sg-btn " + (tone === "danger" ? "danger" : "primary"), o.confirmText || "Confirm"); yes.type = "button";
      if (o.confirmIcon) yes.insertBefore(icon(o.confirmIcon), yes.firstChild);
      if (need) yes.disabled = true;
      bar.appendChild(no); bar.appendChild(yes); dlg.appendChild(bar);

      function finish(v) {
        if (finished) return; finished = true; yes.disabled = true; no.disabled = true;
        dlg.classList.add("is-closing");
        setTimeout(function () {
          try { dlg.close(); } catch (e) {} dlg.remove(); root.classList.remove("sg-modal");
          if (prev && prev.isConnected && prev.focus) { try { prev.focus({ preventScroll: true }); } catch (e) {} }
          resolve(v);
        }, 190);
      }
      function outside(e) { var r = dlg.getBoundingClientRect(); return e.clientX < r.left || e.clientX > r.right || e.clientY < r.top || e.clientY > r.bottom; }
      no.addEventListener("click", function () { finish(false); });
      yes.addEventListener("click", function () { if (!yes.disabled) finish(true); });
      dlg.addEventListener("cancel", function (e) { e.preventDefault(); finish(false); });
      dlg.addEventListener("pointerdown", function (e) { down = e.target === dlg && outside(e); });
      dlg.addEventListener("click", function (e) { if (down && e.target === dlg && outside(e)) finish(false); down = false; });
      if (input) {
        input.addEventListener("input", function () { yes.disabled = input.value.trim() !== need; });
        input.addEventListener("keydown", function (e) { if (e.key === "Enter" && !yes.disabled) { e.preventDefault(); finish(true); } });
      }

      document.body.appendChild(dlg); root.classList.add("sg-modal");
      var first = input || (tone === "info" ? yes : no); // risky actions start on the safe choice
      first.setAttribute("autofocus", "");
      if (typeof dlg.showModal === "function") dlg.showModal(); else dlg.setAttribute("open", "");
      first.focus();
    });
  }

  /* ---------- busy button + action runner ---------- */
  function busy(b, on) {
    if (!b) return;
    if (on) {
      if (b.__sgBusy) return; b.__sgBusy = { dis: b.disabled };
      var sp = el("span", "sg-spinner"); sp.setAttribute("aria-hidden", "true"); b.insertBefore(sp, b.firstChild);
      b.classList.add("is-busy"); b.setAttribute("aria-busy", "true"); b.disabled = true;
    } else if (b.__sgBusy) {
      var s = b.querySelector(":scope>.sg-spinner"); if (s) s.remove();
      b.classList.remove("is-busy"); b.removeAttribute("aria-busy"); b.disabled = b.__sgBusy.dis; b.__sgBusy = null;
      if (document.activeElement === document.body && !b.disabled) { try { b.focus({ preventScroll: true }); } catch (e) {} } // a disabled button drops focus; give it back
    }
  }
  function asToast(v, type, arg) {
    if (typeof v === "function") v = v(arg);
    if (v == null || v === false) return null;
    var o = typeof v === "string" ? { message: v } : Object.assign({}, v);
    if (!o.type) o.type = type; return o;
  }
  function act(o) {
    o = o || {};
    var gate = o.confirm ? confirmDialog(o.confirm) : Promise.resolve(true);
    return gate.then(function (ok) {
      if (!ok) { var c = asToast(o.cancelled, "info"); if (c) toast(c); return { ok: false, cancelled: true }; }
      busy(o.button, true);
      return Promise.resolve().then(function () { return o.run ? o.run() : null; }).then(function (res) {
        busy(o.button, false);
        var s = asToast(o.success === undefined ? "Done" : o.success, "ok", res); if (s) toast(s);
        return { ok: true, result: res };
      }, function (err) {
        busy(o.button, false);
        var e = asToast(o.error, "danger", err) || { title: "That didn't work", message: (err && err.message) || String(err) };
        if (typeof o.error === "string") e = { title: "That didn't work", message: o.error, type: "danger" };
        toast(e); return { ok: false, error: err };
      });
    });
  }
  toast.confirm = confirmDialog;
  window.SGS.toast = toast; window.SGS.confirm = confirmDialog; window.SGS.act = act; window.SGS.busy = busy;

  /* v1.4 avatars */
  function initials(name, fallback) {
    var w = String(name || "").trim().split(/\s+/).filter(Boolean);
    if (!w.length) w = String(fallback || "").split("@")[0].replace(/[._-]+/g, " ").trim().split(/\s+/).filter(Boolean);
    if (!w.length) return "?";
    return (w[0].charAt(0) + (w.length > 1 ? w[w.length - 1].charAt(0) : "")).toUpperCase();
  }
  function renderAvatar(el, o) {
    if (!el) return; o = o || {}; el.textContent = "";
    if (typeof o.photo === "string" && /^(data:image\/(jpeg|png|webp);base64,|https:\/\/)/.test(o.photo)) {
      var img = document.createElement("img"); img.alt = ""; img.src = o.photo; el.appendChild(img);
    } else el.textContent = initials(o.name, o.email);
  }
  function avatarFromFile(file, o) {
    o = o || {};
    var size = o.size || 192, quality = o.quality || 0.82, max = o.maxBytes || 8e6;
    return new Promise(function (resolve, reject) {
      if (!file || !/^image\/(jpeg|png|webp|gif)$/.test(file.type)) return reject(new Error("type"));
      if (file.size > max) return reject(new Error("size"));
      var img = new Image(), url = URL.createObjectURL(file);
      img.onload = function () {
        try {
          var c = document.createElement("canvas"), m = Math.min(img.width, img.height), x;
          c.width = c.height = size; x = c.getContext("2d");
          x.fillStyle = "#fff"; x.fillRect(0, 0, size, size); /* JPEG has no alpha */
          x.drawImage(img, (img.width - m) / 2, (img.height - m) / 2, m, m, 0, 0, size, size);
          resolve(c.toDataURL("image/jpeg", quality));
        } catch (e) { reject(e); } finally { URL.revokeObjectURL(url); }
      };
      img.onerror = function () { URL.revokeObjectURL(url); reject(new Error("type")); };
      img.src = url;
    });
  }
  window.SGS.avatar = { initials: initials, render: renderAvatar, fromFile: avatarFromFile };

  /* declarative hooks: data-sg-confirm and data-sg-toast */
  function cfgOf(t) {
    var d = t.dataset;
    return { title: d.sgTitle, message: d.sgConfirm, kh: d.sgConfirmKh, confirmText: d.sgConfirmLabel, cancelText: d.sgCancelLabel,
      tone: d.sgTone, icon: d.sgIcon, typeToConfirm: d.sgType, details: d.sgDetails ? d.sgDetails.split("|") : null };
  }
  function declToast(t) {
    var d = t.dataset; if (!d.sgToast && !d.sgToastTitle) return;
    toast({ title: d.sgToastTitle, message: d.sgToast, type: d.sgToastType || "ok" });
  }
  function hookFeedback() {
    document.addEventListener("click", function (e) {
      var t = e.target.closest && e.target.closest("[data-sg-confirm]");
      if (!t || t.__sgGo || t.tagName === "FORM" || t.disabled || t.getAttribute("aria-disabled") === "true") return;
      e.preventDefault(); e.stopImmediatePropagation();
      confirmDialog(cfgOf(t)).then(function (ok) {
        if (!ok) return;
        t.__sgGo = true; try { t.click(); } finally { t.__sgGo = false; }
        declToast(t);
      });
    }, true);
    document.addEventListener("submit", function (e) {
      var f = e.target; if (!f.hasAttribute || !f.hasAttribute("data-sg-confirm") || f.__sgGo) return;
      e.preventDefault(); e.stopImmediatePropagation();
      var sub = e.submitter;
      confirmDialog(cfgOf(f)).then(function (ok) {
        if (!ok) return;
        f.__sgGo = true; try { f.requestSubmit(sub || undefined); } finally { f.__sgGo = false; }
        declToast(f);
      });
    }, true);
    document.addEventListener("click", function (e) {
      var t = e.target.closest && e.target.closest("[data-sg-toast],[data-sg-toast-title]");
      if (!t || t.hasAttribute("data-sg-confirm") || t.disabled || t.tagName === "FORM") return;
      declToast(t);
    });
    document.addEventListener("submit", function (e) {
      var f = e.target; if (f.hasAttribute && f.hasAttribute("data-sg-toast") && !f.hasAttribute("data-sg-confirm") && !e.defaultPrevented) declToast(f);
    });
  }

  function init() {
    apply(state);
    initSelects(document);
    hookFeedback();
    new MutationObserver(function (m) { m.forEach(function (r) { r.addedNodes.forEach(function (n) { if (n.nodeType === 1) initSelects(n.matches && n.matches(".sg-select") ? n.parentNode : n); }); }); }).observe(document.body, { childList: true, subtree: true });
    document.addEventListener("click", function (e) {
      var t = e.target.closest("[data-sg-theme-toggle],[data-sg-theme],[data-sg-motion],[data-sg-accent],[data-sg-kh-toggle],[data-sg-nav]>:not(.sg-side-foot):not(.sg-brand),.sg-tabs>button");
      if (!t) return;
      if (t.matches("[data-sg-theme-toggle]")) api.set({ theme: isDark(state) ? "light" : "dark" });
      else if (t.matches("[data-sg-theme]")) api.set({ theme: t.dataset.sgTheme });
      else if (t.matches("[data-sg-motion]")) api.set({ motion: t.dataset.sgMotion });
      else if (t.matches("[data-sg-accent]")) api.set({ accent: t.dataset.sgAccent });
      else if (t.matches("[data-sg-kh-toggle]") && !("checked" in t)) api.set({ kh: !state.kh });
      else if (t.matches(".sg-tabs>button")) {
        var tabs = t.parentElement, list = Array.prototype.slice.call(tabs.children);
        tabs.dataset.i = String(list.indexOf(t));
        list.forEach(function (b) { b.setAttribute("aria-selected", String(b === t)); });
      } else if (t.closest("[data-sg-nav]")) {
        t.parentElement.querySelectorAll("[aria-current]").forEach(function (n) { n.removeAttribute("aria-current"); });
        t.setAttribute("aria-current", "page");
      }
    });
    document.addEventListener("change", function (e) {
      if (e.target.matches("[data-sg-kh-toggle]")) api.set({ kh: e.target.checked });
    });
    matchMedia("(prefers-color-scheme: dark)").addEventListener("change", function () { apply(state); });
  }
  if (document.readyState === "loading") document.addEventListener("DOMContentLoaded", init); else init();
})();

/* action menu: <span class="sg-pop"><button data-sg-menu="id" aria-expanded="false"> + <div class="sg-menu sg-glass" id="id" hidden> */
(function () {
  function shut(except) {
    document.querySelectorAll('[data-sg-menu][aria-expanded="true"]').forEach(function (b) {
      if (b === except) return;
      b.setAttribute("aria-expanded", "false");
      document.getElementById(b.dataset.sgMenu).hidden = true;
    });
  }
  document.addEventListener("click", function (e) {
    var b = e.target.closest("[data-sg-menu]");
    shut(b);
    if (!b) return;
    var m = document.getElementById(b.dataset.sgMenu), open = m.hidden;
    m.hidden = !open;
    b.setAttribute("aria-expanded", String(open));
    if (open) { var f = m.querySelector("a,button"); if (f) f.focus(); }
  });
  document.addEventListener("keydown", function (e) {
    if (e.key !== "Escape") return;
    var b = document.querySelector('[data-sg-menu][aria-expanded="true"]');
    if (b) { shut(); b.focus(); }
  });
})();

/* menu keyboard: arrows, Home, End move; Tab closes */
document.addEventListener("keydown", function (e) {
  var b = document.querySelector('[data-sg-menu][aria-expanded="true"]');
  if (!b) return;
  var m = document.getElementById(b.dataset.sgMenu);
  if (!m || !m.classList.contains("sg-menu") || !(m.contains(e.target) || e.target === b)) return;
  var items = Array.prototype.slice.call(m.querySelectorAll("a, button:not(:disabled)")), i = items.indexOf(document.activeElement), n = items.length;
  if (e.key === "Tab") { b.focus(); b.click(); return; }
  var to = { ArrowDown: (i + 1) % n, ArrowUp: i < 1 ? n - 1 : i - 1, Home: 0, End: n - 1 }[e.key];
  if (to !== undefined) { e.preventDefault(); items[to].focus(); }
});
