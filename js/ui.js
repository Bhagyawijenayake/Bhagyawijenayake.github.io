// Small UI helpers: formatting, bottom sheets, toast, confirm, charts.
const UI = (() => {
  const esc = (s) => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  const $ = (sel, root = document) => root.querySelector(sel);
  const $$ = (sel, root = document) => [...root.querySelectorAll(sel)];

  const nf = new Intl.NumberFormat('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
  const money = (n, withSym = true) => (withSym ? Store.get().settings.currency + ' ' : '') + nf.format(Math.abs(n) < 0.005 ? 0 : n);
  const short = (n) => {
    const a = Math.abs(n);
    if (a >= 1e6) return (n / 1e6).toFixed(1) + 'M';
    if (a >= 1e3) return (n / 1e3).toFixed(a >= 1e4 ? 0 : 1) + 'k';
    return Math.round(n).toString();
  };

  const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
  const DAYS = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];
  const pad = (n) => String(n).padStart(2, '0');
  const isoDate = (d) => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
  const today = () => isoDate(new Date());
  const parseDate = (s) => { const [y, m, d] = s.split('-').map(Number); return new Date(y, m - 1, d); };
  const dayLabel = (s) => {
    const t = today(), y = isoDate(new Date(Date.now() - 864e5));
    const d = parseDate(s);
    const base = `${DAYS[d.getDay()]}, ${pad(d.getDate())} ${MONTHS[d.getMonth()]}${s.slice(0, 4) === t.slice(0, 4) ? '' : ' ' + s.slice(0, 4)}`;
    return s === t ? 'Today · ' + base : s === y ? 'Yesterday · ' + base : base;
  };

  // split "🍔 Eating Out - Wants" into emoji + label
  function splitEmoji(name) {
    const m = String(name || '').match(/^(\p{Extended_Pictographic}(?:️|‍\p{Extended_Pictographic}|\p{Emoji_Modifier})*)\s*(.*)$/u);
    return m ? { emoji: m[1], label: m[2] || m[1] } : { emoji: null, label: name || '' };
  }
  const PALETTE = ['#ff7a59', '#ffb547', '#f7e04b', '#9be15d', '#3ddc97', '#2ec5d3', '#4c9bff', '#8b7bff', '#d77bff', '#ff6fae', '#a7a9b4'];
  const colorFor = (i) => PALETTE[i % PALETTE.length];

  // ---- toast ----
  let toastT;
  function toast(msg) {
    const t = $('#toast'); t.textContent = msg; t.classList.add('show');
    clearTimeout(toastT); toastT = setTimeout(() => t.classList.remove('show'), 2400);
  }

  // ---- bottom sheet ----
  // the page behind stays still while a sheet is open
  const lock = () => document.documentElement.classList.toggle('sheet-open', $$('#sheet-root .sheet-wrap').some(w => !w._gone));
  function sheet(html, { onMount, full = false } = {}) {
    const root = $('#sheet-root');
    const wrap = document.createElement('div');
    wrap.className = 'sheet-wrap';
    wrap.innerHTML = `<div class="sheet-backdrop"></div><div class="sheet ${full ? 'full' : ''}"><div class="sheet-grip"></div>${html}</div>`;
    root.appendChild(wrap); lock();
    requestAnimationFrame(() => wrap.classList.add('open'));
    let closed = false;
    const close = () => {
      if (closed) return; closed = true;
      if (wrap._onClose) setTimeout(wrap._onClose, 0);
      wrap.classList.remove('open'); wrap._gone = true; lock();
      setTimeout(() => wrap.remove(), 220);
      // drop this sheet's own history step, unless Back already used it
      if (wrap._entry && stack[stack.length - 1] === wrap._entry) { stack.pop(); ignorePop++; history.back(); }
      wrap._entry = null;
    };
    wrap.querySelector('.sheet-backdrop').onclick = close;
    wrap._close = close;
    wrap._entry = { sheet: true }; stack.push(wrap._entry);
    history.pushState({ sheet: true }, '');
    if (onMount) onMount(wrap.querySelector('.sheet'), close);
    return close;
  }

  // ---- phone Back button ----
  // Chrome lets Back skip history steps that a page adds without a tap, so steps are only added during taps:
  // each sheet adds one when it opens, and every tap on the main screen keeps 2 spare "guard" steps ready.
  // A Back press uses up one step: it hides the keypad / closes the top sheet / goes Home / says "press again to exit".
  const stack = [];          // our steps above the app's first history entry, oldest first
  let ignorePop = 0, rootBack = null;
  window.addEventListener('popstate', () => {
    if (ignorePop > 0) { ignorePop--; return; }
    const popped = stack.pop();
    const top = $$('#sheet-root .sheet-wrap.open').pop();
    if (top) {
      if (popped && popped === top._entry) top._entry = null;
      if (top._back && top._back()) return;          // handled inside the sheet (e.g. hide the keypad)
      top._close(); return;
    }
    const r = rootBack ? rootBack() : false;
    if (r === 'exit-next' && stack.length) {          // drop the spare steps, so the next Back leaves the app
      ignorePop++; history.go(-stack.length); stack.length = 0;
    }
  });
  document.addEventListener('click', () => {
    if (!rootBack || $$('#sheet-root .sheet-wrap.open').length) return;
    while (stack.length < 2) { stack.push({ guard: true }); history.pushState({ guard: true }, ''); }
  }, true);
  function onRootBack(fn) { rootBack = fn; }
  // In the Android app Back comes straight from the phone, so the history steps are not needed:
  // hide the keypad / close the top sheet / go Home, and on Home a second Back within 2.5 s leaves the app.
  let exitAt = 0;
  document.addEventListener('click', () => { exitAt = 0; }, true);
  function nativeBack(exit) {
    const top = $$('#sheet-root .sheet-wrap').filter(w => !w._gone).pop();
    if (top) { exitAt = 0; if (!(top._back && top._back())) top._close(); return; }
    if (exitAt && Date.now() - exitAt < 2500) { exitAt = 0; exit(); return; }
    exitAt = rootBack && rootBack() === 'exit-next' ? Date.now() : 0;
  }

  function confirm(title, msg, okLabel = 'OK', danger = false) {
    return new Promise(res => {
      let done = false;
      sheet(`<div class="sheet-body"><h3>${esc(title)}</h3><p class="muted">${esc(msg)}</p>
        <div class="row-btns"><button class="btn ghost" data-a="no">Cancel</button>
        <button class="btn ${danger ? 'danger' : 'primary'}" data-a="yes">${esc(okLabel)}</button></div></div>`, {
        onMount: (el, close) => {
          el.querySelector('[data-a=no]').onclick = () => { done = true; res(false); close(); };
          el.querySelector('[data-a=yes]').onclick = () => { done = true; res(true); close(); };
          el.closest('.sheet-wrap').querySelector('.sheet-backdrop').addEventListener('click', () => { if (!done) res(false); });
        }
      });
    });
  }

  function prompt(title, value = '', placeholder = '') {
    return new Promise(res => {
      sheet(`<div class="sheet-body"><h3>${esc(title)}</h3>
        <input class="input" id="pr-in" value="${esc(value)}" placeholder="${esc(placeholder)}">
        <div class="row-btns"><button class="btn ghost" data-a="no">Cancel</button><button class="btn primary" data-a="yes">Save</button></div></div>`, {
        onMount: (el, close) => {
          const inp = el.querySelector('#pr-in'); setTimeout(() => inp.focus(), 250);
          el.querySelector('[data-a=no]').onclick = () => { res(null); close(); };
          el.querySelector('[data-a=yes]').onclick = () => { res(inp.value.trim()); close(); };
          inp.onkeydown = (e) => { if (e.key === 'Enter') { res(inp.value.trim()); close(); } };
        }
      });
    });
  }

  // ---- donut chart (SVG) ----
  function donut(items, centerTop, centerBottom) {
    const total = items.reduce((s, i) => s + i.value, 0) || 1;
    const R = 80, r = 54, C = 100;
    let a0 = -Math.PI / 2, paths = '', icons = '', i = 0;
    const mark = (e, x, y) => { const s = Icons.src(e); return s ? `<image href="${s}" x="${(x - 9).toFixed(1)}" y="${(y - 9).toFixed(1)}" width="18" height="18" class="donut-ic"/>`
      : `<text x="${x.toFixed(1)}" y="${(y + 5.5).toFixed(1)}" text-anchor="middle" class="donut-ic">${esc(e)}</text>`; };
    if (items.length === 1) {
      paths = `<circle data-di="0" cx="${C}" cy="${C}" r="${(R + r) / 2}" fill="none" stroke="${items[0].color}" stroke-width="${R - r}"/>`;
      if (items[0].icon) icons = mark(items[0].icon, C, C - (R + r) / 2);
    } else for (const it of items) {
      const a1 = a0 + (it.value / total) * Math.PI * 2;
      const large = a1 - a0 > Math.PI ? 1 : 0;
      const p = (rad, a) => `${(C + rad * Math.cos(a)).toFixed(2)} ${(C + rad * Math.sin(a)).toFixed(2)}`;
      paths += `<path d="M ${p(R, a0)} A ${R} ${R} 0 ${large} 1 ${p(R, a1)} L ${p(r, a1)} A ${r} ${r} 0 ${large} 0 ${p(r, a0)} Z" fill="${it.color}" stroke="var(--bg)" stroke-width="1.5" data-di="${i}"/>`;
      if (it.icon && it.value / total >= 0.055) {           // emoji sits inside its slice
        const m = (a0 + a1) / 2, rr = (R + r) / 2;
        icons += mark(it.icon, C + rr * Math.cos(m), C + rr * Math.sin(m));
      }
      a0 = a1; i++;
    }
    if (!items.length) paths = `<circle cx="${C}" cy="${C}" r="${(R + r) / 2}" fill="none" stroke="var(--line)" stroke-width="${R - r}"/>`;
    return `<svg viewBox="0 0 200 200" class="donut">${paths}${icons}
      <text x="100" y="94" text-anchor="middle" class="donut-t1" id="donut-t1">${esc(centerTop)}</text>
      <text x="100" y="116" text-anchor="middle" class="donut-t2" id="donut-t2">${esc(centerBottom)}</text></svg>`;
  }

  // ---- grouped bar chart (income vs expense per month) ----
  function bars(series) {
    const max = Math.max(1, ...series.flatMap(s => [s.inc, s.exp]));
    const W = 320, H = 140, bw = W / series.length;
    let g = '';
    series.forEach((s, i) => {
      const x = i * bw, hi = (s.inc / max) * (H - 26), he = (s.exp / max) * (H - 26);
      g += `<rect x="${x + bw * 0.18}" y="${H - 18 - hi}" width="${bw * 0.28}" height="${hi}" rx="3" fill="var(--inc)"/>
            <rect x="${x + bw * 0.52}" y="${H - 18 - he}" width="${bw * 0.28}" height="${he}" rx="3" fill="var(--exp)"/>
            <text x="${x + bw / 2}" y="${H - 4}" text-anchor="middle" class="bar-lbl">${esc(s.label)}</text>`;
    });
    return `<svg viewBox="0 0 ${W} ${H}" class="bars">${g}</svg>`;
  }

  return { onRootBack, nativeBack, esc, $, $$, money, short, MONTHS, DAYS, pad, isoDate, today, parseDate, dayLabel, splitEmoji,
           colorFor, toast, sheet, confirm, prompt, donut, bars };
})();
