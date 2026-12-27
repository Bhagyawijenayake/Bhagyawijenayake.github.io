// Motion: numbers count up, rings and charts fill, red moments shake. Everything is skipped when the phone asks for less motion.
const Motion = (() => {
  const calm = () => matchMedia('(prefers-reduced-motion: reduce)').matches;
  const OUT = 'cubic-bezier(.2,.8,.2,1)', SPRING = 'linear(0, .22 8%, .62 18%, .93 29%, 1.06 40%, 1.07 48%, 1.02 62%, .995 78%, 1)';
  let last = {}, key = null, ids = null, pill;
  const roll = (el, from, to) => {
    const t0 = performance.now(), d = 750, f = (v) => UI.money(v, false);
    const step = (t) => { if (!el.isConnected) return; const k = Math.min(1, Math.max(0, (t - t0) / d)), e = 1 - Math.pow(1 - k, 4); el.textContent = f(from + (to - from) * e); if (k < 1) requestAnimationFrame(step); };
    el.textContent = f(from); requestAnimationFrame(step);
  };
  function tabPill() {
    const bar = document.querySelector('.tabbar'), on = bar && bar.querySelector('button.active .ti'); if (!on) return;
    const was = pill && pill.offsetLeft; if (!pill) { pill = document.createElement('i'); pill.className = 'tb-pill'; bar.prepend(pill); }
    const b = bar.getBoundingClientRect(), r = on.getBoundingClientRect(), x = r.left - b.left + r.width / 2 - 28; pill.style.left = x + 'px';
    if (was != null && was !== x && !calm()) pill.animate([{ transform: `translateX(${was - x}px) scaleX(1)` }, { transform: `translateX(${(was - x) * .4}px) scaleX(1.35)`, offset: .35 }, { transform: 'none' }], { duration: 420, easing: OUT });
  }
  function after(view, k) {
    const fresh = k !== key; key = k; tabPill();
    const now = { ...last }, newIds = new Set([...view.querySelectorAll('[data-tx]')].map(b => b.dataset.tx));
    if (calm()) return;
    if (fresh) {
      const list = view.querySelectorAll('.hblk, #view > .card, #view > .networth, .acc-group, #view > .menu, #view > .seg, #view > .bud-line, .chart-wrap, .donut-leg, .stat-row, #view > .summary, .list > .day');
      [...list].slice(0, 12).forEach((e, i) => e.animate([{ opacity: 0, transform: 'translateY(18px)' }, { opacity: 1, transform: 'none' }], { duration: 420, delay: i * 45, easing: OUT, fill: 'backwards' }));
    }
    view.querySelectorAll('[data-roll]').forEach(e => { const v = +e.dataset.v, id = e.dataset.roll, was = last[id]; now[id] = v; if (fresh || was !== v) roll(e, fresh ? 0 : was || 0, v); });
    const h = view.querySelector('.home-hero');
    if (h) {
      const st = h.dataset.state, was = last.state; now.state = st;
      if (was && was !== st) { h.dataset.from = was; const w = h.querySelector('.hh-wash');
        w.animate([{ clipPath: 'circle(0% at 22% 30%)' }, { clipPath: 'circle(150% at 22% 30%)' }], { duration: 800, easing: 'cubic-bezier(.4,0,.2,1)', fill: 'backwards' }).onfinish = () => delete h.dataset.from;
        if (st === 'bad') { shake(h, 500); buzz(); } }
      const p = h.querySelector('.hh-pace i'); if (p) { const w = p.style.width; p.animate([{ width: fresh ? '0%' : last.pace || '0%' }, { width: w }], { duration: 900, easing: OUT }); now.pace = w; }
    }
    view.querySelectorAll('[data-ring]').forEach((b, i) => {
      const c = b.querySelector('.v'), id = 'r' + b.dataset.ring, to = c.getAttribute('stroke-dashoffset'), was = last[id], st = b.dataset.st;
      const from = fresh || !was ? c.getAttribute('stroke-dasharray') : was.o; now[id] = { o: to, st };
      if (from !== to || fresh) c.animate([{ strokeDashoffset: from }, { strokeDashoffset: to }], { duration: 900, delay: fresh ? 200 + i * 80 : 0, easing: OUT, fill: 'backwards' });
      if (st === 'over' && (fresh || (was && was.st !== 'over'))) { const d = fresh ? 900 + i * 80 : 650, u = b.querySelector('u');
        u.animate([{ transform: 'scale(0)' }, { transform: 'scale(1)' }], { duration: 480, delay: d, easing: SPRING, fill: 'backwards' });
        if (!fresh) { shake(b, d); buzz(); b.querySelector('.bg-c').animate([{ boxShadow: '0 0 0 0 color-mix(in srgb, var(--over) 55%, transparent)' }, { boxShadow: '0 0 0 16px transparent' }], { duration: 800, delay: d, easing: OUT });
          c.animate([{ stroke: 'var(--near)' }, { stroke: 'var(--near)', offset: .7 }, { stroke: 'var(--over)' }], { duration: 850 }); } }
    });
    if (ids && !fresh) view.querySelectorAll('.home-latest [data-tx]').forEach(b => { if (ids.has(b.dataset.tx)) return; const H = b.offsetHeight;
      b.animate([{ height: 0, minHeight: 0, paddingTop: 0, paddingBottom: 0, opacity: 0, background: 'var(--tint)' }, { height: H + 'px', opacity: 1, background: 'var(--tint)', offset: .35 }, { background: 'var(--tint)', offset: .75 }, { background: 'var(--bg2)' }], { duration: 1500, easing: 'ease-out' }); });
    const dn = view.querySelector('.donut'); if (dn && fresh) {
      const ns = 'http://www.w3.org/2000/svg', m = document.createElementNS(ns, 'mask'); m.id = 'dnm'; m.setAttribute('maskUnits', 'userSpaceOnUse'); m.innerHTML = '<circle cx="100" cy="100" r="67" fill="none" stroke="#fff" stroke-width="30" stroke-dasharray="421" transform="rotate(-90 100 100)"/>';
      const g = document.createElementNS(ns, 'g'); g.setAttribute('mask', 'url(#dnm)'); dn.querySelectorAll('path, .donut-ic').forEach(x => g.append(x)); dn.prepend(m, g);
      m.firstChild.animate([{ strokeDashoffset: 421 }, { strokeDashoffset: 0 }], { duration: 1000, delay: 150, easing: OUT, fill: 'backwards' }).onfinish = () => g.removeAttribute('mask'); }
    if (fresh) view.querySelectorAll('.stat-bar i, .bud-bar i').forEach((e, i) => e.animate([{ width: '0%' }, { width: e.style.width }], { duration: 700, delay: 250 + i * 50, easing: OUT, fill: 'backwards' }));
    ids = newIds; last = now;
  }
  const shake = (e, delay = 0) => e.animate([0, -5, 5, -4, 3, 0].map(x => ({ transform: `translateX(${x}px)` })), { duration: 380, delay });
  const buzz = () => { try { navigator.vibrate && navigator.vibrate([25, 60, 35]); } catch (e) {} };
  return { after };
})();
