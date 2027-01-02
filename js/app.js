// Main app: screens (Home / Stats / Accounts / More) and the transaction editor.
(() => {
  const { esc, $, $$, money, short, MONTHS, pad, isoDate, today, parseDate, dayLabel, splitEmoji, colorFor, toast, sheet } = UI;
  const APP_VERSION = 81;   // bump together with CACHE in sw.js
  // shown once on the website after it updates itself; write new lines for every version (Android reads "news" in android.json)
  const WHATS_NEW = ['Savings goals: save for one thing and see how much to put away each month', 'Budget alerts: a message when a budget is nearly used, and when you go over'];
  const now = new Date();
  const S = {
    tab: 'trans', y: now.getFullYear(), m: now.getMonth(),
    page: 'home',   // Home tab: 'home' | 'list' (all entries) | 'todo' (the bell)
    homeMode: 'list', search: '', searching: false,
    statsMode: 'month', statsType: 'expense', statsParent: null,
  };
  const D = () => Store.get();
  const monthKey = (y = S.y, m = S.m) => `${y}-${pad(m + 1)}`;

  // ---------- PROJECTS (helpers): a shop, a channel or an investment with its own profit or loss ----------
  // Off until you turn it on in More (settings.projects). A project has its own categories: a main category with pj = the project's id.
  // So an entry belongs to a project by its category, and splits, bills, bank SMS, voice and backups need nothing special.
  // D().projects = [{ id, name, kind, count, done, worth: [{ d, v, at }], created }]. count = its money is also in your own month
  const pjAll = () => D().projects || [], pjOn = () => !!D().settings.projects, pjGet = (id) => pjAll().find(p => p.id === id) || null;
  const pjActive = () => pjOn() ? pjAll().filter(p => !p.done) : [];
  const pjOfCat = (id) => { const top = id && Store.topCategory(id); return top && top.pj && pjGet(top.pj) ? top.pj : null; };
  const pjOf = (t) => t && (t.type === 'expense' || t.type === 'income') ? pjOfCat(t.categoryId) : null;
  const pjApart = (id) => { const p = pjGet(pjOfCat(id)); return !!p && !p.count; };   // its money stays out of your own month
  const pjLive = (c) => { const top = c && Store.topCategory(c.id); return !top || !top.pj || pjActive().some(p => p.id === top.pj); };   // can be picked now
  const pjName = (p) => splitEmoji(p.name).label || p.name, pjEmoji = (p) => splitEmoji(p.name).emoji || '📁';
  // your own money: everything except the projects that do not count in your month
  function myTxs() {
    const off = new Set(pjAll().filter(p => !p.count).map(p => p.id)); if (!off.size) return D().txs;
    const out = new Set(D().categories.filter(c => { const top = Store.topCategory(c.id); return top && off.has(top.pj); }).map(c => c.id));
    return out.size ? D().txs.filter(t => !out.has(t.categoryId)) : D().txs;
  }

  // ---------- helpers ----------
  function catInfo(tx) {
    if (tx.type === 'transfer') {
      const a = Store.account(tx.accountId), b = Store.account(tx.toAccountId);
      return { emoji: '🔁', icon: 'transfer', title: 'Transfer', sub: `${a ? accLabel(a) : '?'} → ${b ? accLabel(b) : '?'}` };
    }
    if (tx.type === 'adjust') return { emoji: '⚖️', icon: 'scale', title: 'Balance adjustment', sub: '' };
    const c = Store.category(tx.categoryId), top = Store.topCategory(tx.categoryId);
    if (!c && tx.note === 'Difference') return { emoji: '⚖️', icon: 'scale', title: 'Balance correction', sub: '' };
    if (!c) return { emoji: tx.type === 'income' ? '💵' : '🧾', icon: tx.type === 'income' ? 'cash' : 'tag', title: 'Uncategorized', sub: '' };
    const t = splitEmoji(top.name), s = splitEmoji(c.name);
    const ik = Icons.forName(top.name, top.type);
    return { emoji: t.emoji || s.emoji || Icons.emoji(ik), icon: ik, title: t.label, sub: c.id !== top.id ? s.label : '' };
  }
  // Need / Want: a transaction's own tag, else its category's default (or the old "- Needs"/"- Wants" name)
  function catNw(catId) {
    const top = Store.topCategory(catId); if (!top || top.pj) return null;   // a project's costs are not a need or a want
    if (/(bank|transfer|atm)\s*(fee|charge)/i.test(Store.category(catId).name) && (top.id !== catId || !top.nw)) return 'need';   // bank fees can't be avoided
    const own = Store.category(catId).nw; if (top.id !== catId && own) return own === 'ask' ? null : own;
    if (top.nw === 'need' || top.nw === 'want') return top.nw;
    if (top.nw === 'ask') return null;
    return /needs/i.test(top.name) ? 'need' : /wants/i.test(top.name) ? 'want' : null;
  }
  const nwOf = (tx) => tx.type === 'expense' ? (pjOfCat(tx.categoryId) ? 'need' : tx.nw || catNw(tx.categoryId)) : null;
  const isPerson = (a) => !!a && (a.person || /people|lend|loan|debt|owe/i.test((D().groups.find(g => g.id === a.groupId) || {}).name || ''));
  // the little picture in front of an account: bank colour + short name, a person's first letter, or an emoji
  function accLook(a) {
    const pick = /^([eb]):(.+)$/.exec(a.logo || '');   // chosen by hand: e:💳 = an icon, b:HNB Bank = that bank
    if (pick && pick[1] === 'e') return { e: pick[2] };
    if (pick && Sms.bankBadge(pick[2])) return Sms.bankBadge(pick[2]);
    if (isPerson(a) || /\b(lending|lent|borrow\w*|owes?)\b/i.test(a.name)) return { text: (splitEmoji(a.name).label.trim()[0] || '?').toUpperCase(), bg: UI.colorFor([...a.name].reduce((s, c) => s + c.charCodeAt(0), 0)), fg: '#33221a', who: true };
    const b = Sms.bankBadge(a.name); if (b) return b;
    const n = a.name + ' ' + ((D().groups.find(g => g.id === a.groupId) || {}).name || '');
    return { e: splitEmoji(a.name).emoji || (/wallet|purse/i.test(a.name) ? '👛' : /card/i.test(a.name) ? '💳' : isSavings(a) ? '🐷' : /cash/i.test(a.name) ? '💵' : /bank/i.test(n) ? '🏦' : /cash/i.test(n) ? '💵' : '👛') };
  }
  // the picture of an account: one picked from the phone, or the bank's logo (only when turned on). a.logo = 'none' | 'bank' | data:image…
  const PIC = /^data:image\/(png|webp|jpeg);base64,[\w+/=]+$/;
  const bankLogo = (a) => { const p = /^b:(.+)$/.exec(a.logo || ''), b = p ? Sms.bankBadge(p[1]) : !isPerson(a) && Sms.bankBadge(a.name); return b && BANK_LOGOS[b.text] ? b.text : ''; };
  function accPic(a) {
    if (PIC.test(a.logo || '')) return a.logo;
    const k = a.logo !== 'none' && !/^e:/.test(a.logo || '') && (/^b(ank$|:)/.test(a.logo || '') || D().settings.logos) && bankLogo(a); return k ? siteLogo(k) : '';
  }
  // the address (website) or the kept copy (Android) of a bank or shop logo
  function siteLogo(k) {
    if (!Native.on) return LOGOS[k];
    const kept = localStorage.getItem('logo_' + k); if (kept) return kept;
    logoLoad(k); return logoUrl[k] || '';
  }
  const LOGOS = { ...BANK_LOGOS }, logoBusy = {}, logoUrl = {};
  for (const k in SHOP_LOGOS) LOGOS['s_' + k] = SHOP_LOGOS[k];
  function logoLoad(k) {   // Android: fetch once and keep it on the phone; tried again the next time the app opens
    if (logoBusy[k]) return; logoBusy[k] = true;
    const show = (p) => $$('[data-bank=' + k + ']:not(:has(.lg))').forEach(b => { const acc = b.dataset.acc2 && Store.account(b.dataset.acc2); if (!acc || acc.logo !== 'none') b.insertAdjacentHTML('beforeend', picImg(p)); });
    Native.getPic(LOGOS[k]).then(p => { localStorage.setItem('logo_' + k, p); show(p); }).catch(() => { logoUrl[k] = LOGOS[k]; show(LOGOS[k]); });
  }
  const picImg = (src) => `<img class="lg" src="${src}" alt="" referrerpolicy="no-referrer" onload="this.classList.add('on')" onerror="picGone(this)">`;
  // a logo that does not load: the short name shows instead, and it is asked for again next time
  window.picGone = (img) => { const u = img.src; img.remove(); if (window.caches && /^https/.test(u)) caches.open('pl-pics-1').then(c => c.delete(u)).catch(() => {}); };
  function accBadge(a, cls = '') {
    const k = accLook(a), p = accPic(a), pic = p ? picImg(p) : '', bk = k.text && !k.who ? k.text : '';
    return k.e ? `<i class="badge emoji ${cls}">${k.e}${pic}</i>` : `<i class="badge ${k.who ? 'who' : ''} n${k.text.length} ${cls}" data-bank="${esc(bk)}" data-acc2="${esc(a.id || '')}" style="background:${k.bg};color:${k.fg}">${esc(k.text)}${pic}</i>`;
  }
  // two accounts at the same bank: the last digits are shown with the name, everywhere
  const lastNo = (a) => (String(a.acctNo || '').match(/\d{3,4}(?=\D*$)/) || String(a.cardNo || '').match(/\d{4}/) || [''])[0];
  function accLabel(a) {
    const n = splitEmoji(a.name).emoji ? splitEmoji(a.name).label : a.name, no = lastNo(a), b = no && !n.includes(no) && !isPerson(a) && Sms.bankBadge(a.name);
    return b && D().accounts.some(x => x !== a && x.id !== a.id && !x.hidden && !isPerson(x) && (Sms.bankBadge(x.name) || {}).text === b.text) ? `${n} ••${no}` : n;
  }
  const accName = (a) => accBadge(a, 'in-chip') + esc(accLabel(a));
  const accTail = (a) => { const l = [...new Set([a.acctNo, a.cardNo].map(x => (String(x || '').match(/\d{3,4}(?=\D*$)/) || [''])[0]).filter(x => x && !a.name.includes(x)))]; return l.map(x => '•• ' + x).join('  '); };
  const signed = (tx) => tx.type === 'income' ? tx.amount : tx.type === 'expense' ? -tx.amount : tx.type === 'adjust' ? tx.amount : 0;
  const amtClass = (tx) => tx.type === 'income' || (tx.type === 'adjust' && tx.amount >= 0) ? 'inc' : tx.type === 'transfer' ? 'tr' : 'exp';
  const IC = (n, size = 18, cls = '') => UIcons.ui(n, size, cls);   // a line icon for buttons and menus
  const sortTx = (a, b) => b.date.localeCompare(a.date) || (b.time || 0) - (a.time || 0);
  // ---------- MONTHS: a month can start on salary day ----------
  // settings.monthDay: 1-28, 31 = the last day. A start after the 15th gets the name of the next month (26 Nov to 25 Dec = December).
  // settings.monthFix {"2027-01": "2026-12-29"}: one month that starts on another day (at most 13 days away, so months never overlap).
  // settings.monthOpen "2027-01": salary is late, this month starts when it comes. settings.monthNo[]: questions answered with No.
  const FAR = 13, mday = () => D().settings.monthDay || 1, ownMonth = () => mday() > 1;
  const daysFrom = (a, b) => Math.round((parseDate(b) - parseDate(a)) / 864e5);
  const dm = (iso) => `${+iso.slice(8)} ${MONTHS[+iso.slice(5, 7) - 1]}`;
  const ord = (d) => d === 31 ? 'last day' : d + (d > 3 && d < 21 ? 'th' : ['th', 'st', 'nd', 'rd'][d % 10] || 'th');
  function usualStart(y, m, d = mday()) { const [a, b] = d > 15 ? monthOf(y, m, 1) : [y, m]; return isoDate(new Date(a, b, Math.min(d, new Date(a, b + 1, 0).getDate()))); }
  let memo = {};   // asked for every entry, so the answers are kept for a second
  function mStart(y, m) {
    const s = D().settings, t = Date.now();
    if (memo.s !== s || memo.d !== s.monthDay || memo.f !== s.monthFix || memo.o !== s.monthOpen || Math.abs(t - memo.t) > 1000) memo = { s, d: s.monthDay, f: s.monthFix, o: s.monthOpen, t, v: new Map(), e: new Map() };
    const k = y * 12 + m; let v = memo.v.get(k); if (v) return v;
    v = usualStart(y, m);
    const id = monthKey(y, m), f = (s.monthFix || {})[id];
    if (f && Math.abs(daysFrom(v, f)) <= FAR) v = f;
    else if (ownMonth() && s.monthOpen === id && today() >= v) { const nx = addDays(today(), 1), cap = addDays(v, FAR); v = nx < cap ? nx : cap; }
    memo.v.set(k, v); return v;
  }
  function mEnd(y, m) { const a = mStart(...monthOf(y, m, -1)), k = y * 12 + m; let v = memo.e.get(k); if (!v) memo.e.set(k, v = addDays(a, -1)); return v; }
  const inPeriod = (tx, y, m) => tx.date >= mStart(y, m == null ? 0 : m) && tx.date <= mEnd(y, m == null ? 11 : m);
  const daysIn = (y, m) => daysFrom(mStart(y, m), mEnd(y, m)) + 1;
  // the [year, month] a day belongs to
  function monthOfDate(iso) { const y = +iso.slice(0, 4), m = +iso.slice(5, 7) - 1; for (const b of [0, -1, 1]) { const x = monthOf(y, m, b); if (inPeriod({ date: iso }, ...x)) return x; } return [y, m]; }
  const curMonth = () => monthOfDate(today());
  const oddMonth = (y, m) => mStart(y, m).slice(8) !== '01' || mStart(...monthOf(y, m, -1)).slice(8) !== '01';   // not a plain calendar month: show its dates
  const range = (y, m) => `${dm(mStart(y, m))} to ${dm(mEnd(y, m))}`;
  // a month up to the same day as today in the running month
  const sameDay = (y, m) => { const d = addDays(mStart(y, m), daysFrom(mStart(...curMonth()), today())), e = mEnd(y, m); return d < e ? d : e; };

  const PAY = /salar|\bwages?\b|\bpay ?(roll|day|che(ck|que))\b/i;
  const isSalary = (t) => t.type === 'income' && !pjOfCat(t.categoryId) && PAY.test([t.note, t.shop, (Store.category(t.categoryId) || {}).name, (Store.topCategory(t.categoryId) || {}).name].join(' '));
  // the salary nearest to the usual first day of a month (typed or from an SMS, it is the same)
  function salaryNear(y, m) {
    const u = usualStart(y, m), a = addDays(u, -10), b = addDays(u, FAR), td = today();
    return D().txs.filter(t => t.date >= a && t.date <= b && t.date <= td && isSalary(t)).sort((p, q) => Math.abs(daysFrom(u, p.date)) - Math.abs(daysFrom(u, q.date)))[0];
  }
  function setFix(id, date) { const s = D().settings; s.monthFix = { ...s.monthFix, [id]: date }; if (s.monthOpen === id) delete s.monthOpen; }
  // the question for the bell: salary came on another day, or did not come yet
  function monthAsk() {
    const s = D().settings; if (!ownMonth() || s.monthOpen) return null;
    const cur = curMonth(), no = s.monthNo || [], td = today();
    for (const [y, m] of [monthOf(...cur, -1), cur]) {
      const k = monthKey(y, m), u = usualStart(y, m); if ((s.monthFix || {})[k]) continue;
      const pay = salaryNear(y, m);
      if (pay) { if (pay.date !== u && !no.includes(k + pay.date)) return { y, m, k, u, pay }; continue; }
      if (u <= td && daysFrom(u, td) < FAR && !no.includes(k) && D().txs.some(t => t.date >= addDays(td, -100) && isSalary(t))) return { y, m, k, u };
    }
    return null;
  }
  // a month kept open starts by itself when the salary is here
  function monthSettle() {
    const s = D().settings, id = s.monthOpen; if (!id) return;
    const y = +id.slice(0, 4), m = +id.slice(5) - 1, u = usualStart(y, m), pay = ownMonth() && salaryNear(y, m);
    if (ownMonth() && !pay && daysFrom(u, today()) < FAR) return;
    if (ownMonth()) setFix(id, pay ? pay.date : addDays(u, FAR)); delete s.monthOpen; Store.save();
    if (pay) { [S.y, S.m] = curMonth(); toast(`${FULL[m]} started on ${dm(pay.date)}, your salary day`); }
  }

  // savings accounts: ticked by you, or (until you untick it) anything in a "Savings" group / named like one
  const isSavings = (a) => !!a && (a.savings === true || (a.savings !== false && !isPerson(a)
    && /sav|money ?market|fixed|\bfd\b/i.test(((D().groups.find(g => g.id === a.groupId) || {}).name || '') + ' ' + a.name)));
  // how much your savings grew in these transactions: money moved in (or earned there) minus money taken out (or spent there)
  function savedIn(list) {
    let s = 0;
    for (const t of list) {
      if (t.type === 'transfer') {
        const f = isSavings(Store.account(t.accountId)), to = isSavings(Store.account(t.toAccountId));
        if (to && !f) s += t.amount; else if (f && !to) s -= t.amount;
      } else if (t.type === 'income' && isSavings(Store.account(t.accountId))) s += t.amount;
      else if (t.type === 'expense' && isSavings(Store.account(t.accountId))) s -= t.amount;
    }
    return s;
  }
  // ---------- MY SPLIT: how much of the income is for needs, wants and savings ----------
  // settings.plans = [{ from: '2027-01', needs, wants, save }], each one counts from its month on, so older months keep the numbers they had.
  // Without one (or before the first one): needs 50, savings = settings.saveTarget (20), wants = the rest of 50, as it always was.
  const planKey = (y, m) => `${y}-${pad(m + 1)}`;
  function planOf(y, m) {
    if (y == null) [y, m] = curMonth();
    const k = planKey(y, m), p = (D().settings.plans || []).filter(x => x.from <= k).sort((a, b) => a.from < b.from ? 1 : -1)[0]; if (p) return p;
    const v = +D().settings.saveTarget, save = v > 0 && v <= 90 ? v : 20; return { needs: 50, wants: Math.max(0, 50 - save), save };
  }
  const saveTarget = (y, m) => planOf(y, m).save;
  const planText = (p) => `${p.needs} / ${p.wants} / ${p.save}`;
  const PLANS = [[50, 30, 20, 'The usual one'], [70, 20, 10, 'When needs take most of your income'], [60, 20, 20, 'Fewer wants, same savings']];
  // from this month or the next one. A change planned for later is replaced
  async function setPlan(p, next) {
    const s = D().settings, k = planKey(...monthOf(...curMonth(), next ? -1 : 0));
    s.plans = [...(s.plans || []).filter(x => x.from < k), { from: k, needs: p.needs, wants: p.wants, save: p.save }]; await Store.save();
  }
  function totals(list) {
    let inc = 0, exp = 0;
    for (const t of list) { if (t.type === 'income') inc += t.amount; else if (t.type === 'expense') exp += t.amount; }
    return { inc, exp, net: inc - exp };
  }

  function monthNav(label, sub = '') {
    return `<div class="month-nav"><button class="icon-btn" data-nav="-1" aria-label="Previous">‹</button>
      <button class="month-label" data-nav="pick">${esc(label)}${/ /.test(label) ? '<i>▼</i>' : ''}${sub ? `<small>${esc(sub)}</small>` : ''}</button>
      <button class="icon-btn" data-nav="1" aria-label="Next">›</button></div>`;
  }
  function bindMonthNav(root, yearOnly = false) {
    $$('[data-nav]', root).forEach(b => b.onclick = () => {
      const v = b.dataset.nav;
      if (v === 'pick' && !yearOnly) return openMyMonths(S.y);
      if (v === 'pick') [S.y, S.m] = curMonth();
      else if (yearOnly) S.y += +v;
      else { S.m += +v; if (S.m < 0) { S.m = 11; S.y--; } if (S.m > 11) { S.m = 0; S.y++; } }
      render();
    });
  }

  // ---------- SHOPS: the same shop is written in many ways ("chat gpt", "OPENAI *CHATGPT") ----------
  const SHOPS = [[/chat\s*-?gpt|open\s*-?ai\b/i, 'chatgpt', 'ChatGPT'], [/claude|anthropic/i, 'claude', 'Claude'], [/hig+s*f[ie]+ld/i, 'higgsfield', 'Higgsfield'], [/you\s*tube/i, 'youtube', 'YouTube'],
    [/netflix/i, 'netflix', 'Netflix'], [/spotify/i, 'spotify', 'Spotify'], [/\bsuno\b/i, 'suno', 'Suno'], [/\bcanva\b/i, 'canva', 'Canva'], [/\bicloud\b|apple\.com|itunes|app store/i, 'apple', 'Apple'], [/\bgoogle\b/i, 'google', 'Google'],
    [/\bke+l+s\b/i, 'keells', 'Keells'], [/food\s*city/i, 'foodcity', 'Food City'], [/\bglomark\b/i, 'glomark', 'Glomark'], [/pick\s?me\b/i, 'pickme', 'PickMe'], [/facebk|facebook\s*ads?\b|meta\s*ads?\b/i, 'facebookads', 'Facebook ads'], [/uber\s*eats/i, 'ubereats', 'Uber Eats'], [/\buber\b(?!\s*fee)/i, 'uber', 'Uber'], [/\bslt\b/i, 'slt', 'SLT']];
  const brandAt = new Map();
  const brand = (text) => { const s = String(text || ''); if (!s) return null; if (!brandAt.has(s)) brandAt.set(s, SHOPS.find(([re]) => re.test(s)) || null); return brandAt.get(s); };
  // the shop of an entry: from the note, else from a subcategory named like one
  function shopFor(t) {
    if ((t.type !== 'expense' && t.type !== 'income') || t.feeOf) return null;
    const c = t.categoryId && Store.category(t.categoryId), cb = c && brand(c.name), b = brand(shopOf(t.note)) || (t.shop && brand(t.shop)) || (cb && shopKey(splitEmoji(c.name).label) === cb[1] ? cb : null); if (b) return { k: b[1], name: b[2] };
    const n = shopText(t), k = shopKey(n); return k.length >= 3 ? { k, name: n } : null;
  }
  function shopPic(t) {
    const s = D().settings.shopPics && shopFor(t), k = s && LOGOS['s_' + s.k] ? 's_' + s.k : ''; if (!k) return ['', ''];
    const p = siteLogo(k); return [` data-bank="${k}"`, p ? picImg(p) : ''];
  }
  const txIcon = (t, c) => { const [at, pic] = shopPic(t); return `<span class="tx-ic ico"${at} style="--ic:${Icons.color(c.icon)}">${Icons.svg(c.icon, 22, c.emoji)}${pic}</span>`; };
  // shops you pay often: [[key, name, how many]], most used first
  function shopList(min) {
    const by = new Map();
    for (const t of [...D().txs].sort(sortTx)) { const s = shopFor(t); if (!s || t.type !== 'expense') continue; const x = by.get(s.k) || by.set(s.k, [s.k, s.name, 0]).get(s.k); x[2]++; }
    return [...by.values()].filter(x => x[2] >= min).sort((a, b) => b[2] - a[2]);
  }
  function shopAsk() {   // shops you use that have a logo, when the question was not answered yet
    if (D().settings.shopPics != null) return '';
    const from = isoDate(new Date(Date.now() - 60 * 864e5)), names = new Set();
    for (const t of D().txs) if (t.date >= from) { const s = shopFor(t); if (s && LOGOS['s_' + s.k]) names.add(s.name); }
    return [...names].slice(0, 3).join(', ') + (names.size > 3 ? '…' : '');
  }

  // ---------- SPLIT: one payment shared with friends ----------
  // Saved like a transfer fee: the expense keeps only MY part (t.split = how it was shared), and each friend's part is a normal
  // transfer to that friend's account (splitOf = the expense). So totals, balances and Money Manager need nothing special.
  // A friend paid: one expense of my part from the friend's account (split.by).
  const cents = (n) => Math.round(n * 100) / 100;
  const splitParts = (t) => t && t.split && !t.split.by ? D().txs.filter(x => x.splitOf === t.id) : [];
  const splitMain = (t) => t && t.splitOf && D().txs.find(x => x.id === t.splitOf && x.split && !x.split.by && x.type === 'expense') || null;
  // what really left the bank: my part and the parts of my friends
  const paidOf = (t) => t.split && !t.split.by ? cents(splitParts(t).reduce((s, x) => s + x.amount, t.amount)) : t.amount;
  const hidePart = (t) => !!t.splitOf && !F.accs.length && !F.types.includes('transfer') && !!splitMain(t);   // shown inside its expense
  const splitNames = (t) => !t.split ? '' : t.split.by ? `${accLabel(Store.account(t.split.by) || { name: '?' })} paid` : splitParts(t).map(x => accLabel(Store.account(x.toAccountId) || { name: '?' })).join(', ');
  // s = { who: [account ids], by: '' (me) or a friend's id, how: half|amount|percent|all, val: {id: amount}, pct: {id: %} } → { me, val }
  function splitCalc(s, total) {
    const n = s.who.length, val = {}; let me = total;
    if (s.how === 'all' && s.by) s.who.forEach(id => val[id] = 0);
    else s.who.forEach((id, i) => {
      val[id] = s.how === 'amount' ? +s.val[id] || 0 : s.how === 'percent' ? cents(total * (+s.pct[id] || 0) / 100)
        : s.how === 'all' ? (i === n - 1 ? cents(me) : cents(total / n)) : cents(total / (n + 1));
      me -= val[id];
    });
    return { me: cents(me), val };
  }
  function splitBad(s, total) {
    const c = splitCalc(s, total), v = Object.values(c.val);
    if (!s.who.length) return 'Pick a friend';
    if (c.me < 0 || v.some(x => x < 0)) return 'The parts are more than the payment';
    if (s.by) return c.me > 0 ? '' : 'Your part is 0, so there is nothing to add';
    return v.some(x => x > 0) ? '' : 'Add your friend\'s part';
  }
  // how a saved entry was split, for the editor. null = not split (or the friend's part is gone)
  function splitState(t) {
    if (!t || !t.split || t.type !== 'expense') return null;
    const s = t.split, val = {}; if (s.by && (s.by !== t.accountId || !Store.account(s.by))) return null;
    if (s.by) Object.assign(val, s.val); else for (const x of splitParts(t)) val[x.toAccountId] = cents((val[x.toAccountId] || 0) + x.amount);
    const who = (s.by ? s.who || [s.by] : Object.keys(val)).filter(id => Store.account(id)); if (!who.length) return null;
    const total = cents(who.reduce((a, id) => a + (val[id] || 0), t.amount)), o = { who, by: s.by || '', how: s.how, val, pct: { ...s.pct }, total }, c = splitCalc(o, total);
    if (Math.abs(c.me - t.amount) > 0.011 || who.some(id => Math.abs(c.val[id] - (val[id] || 0)) > 0.011)) o.how = 'amount';   // changed somewhere else
    return o;
  }
  // the people you can share with, the last one first
  function friends(also = []) {
    const last = new Map(); D().txs.forEach(t => { const id = t.splitOf ? t.toAccountId : t.split && t.split.by; if (id) last.set(id, Math.max(last.get(id) || 0, t.created || t.time || 0)); });
    return D().accounts.filter(a => also.includes(a.id) || (!a.hidden && isPerson(a))).sort((a, b) => (last.get(b.id) || 0) - (last.get(a.id) || 0) || (a.order || 0) - (b.order || 0));
  }
  async function newFriend() {
    const name = ((await UI.prompt('Friend\'s name', '', 'e.g. Sam')) || '').replace(/\s+/g, ' ').trim(); if (!name) return null;
    const old = D().accounts.find(a => isPerson(a) && accLabel(a).toLowerCase() === name.toLowerCase()); if (old) return old.id;
    const gs = [...D().groups].sort((x, y) => x.order - y.order), g = gs.find(x => KINDS.person[2].test(x.name)) || gs.find(x => /other/i.test(x.name)) || gs[gs.length - 1];
    const a = { name, groupId: g && g.id, hidden: false, person: true, savings: false }; await Store.upsertAccount(a); return a.id;
  }
  // the Split page. done(s) = split like this, done(null) = not shared
  function openSplit(total, cur, done) {
    const s = cur ? JSON.parse(JSON.stringify(cur)) : { who: [], by: '', how: 'half', val: {}, pct: {} }, nm = (id) => esc(accLabel(Store.account(id))), num = (v) => { const n = parseFloat(String(v).replace(/,/g, '')); return n > 0 ? cents(n) : 0; };
    sheet(`<div class="same split"><div class="add-top"><button class="add-x" data-a="back" aria-label="Back">‹</button><h3>👥 Split ${money(total, false)}</h3></div><div class="same-mid" id="sp-box"></div>
      <div class="same-foot"><button class="save-big" data-a="ok">Done</button>${cur ? '<button class="btn block" data-a="no">Don\'t split</button>' : ''}</div></div>`, { full: true, onMount: (el, close) => {
      const box = el.querySelector('#sp-box');
      const sum = () => {
        const c = splitCalc(s, total), bad = splitBad(s, total); if (bad) return `<div class="sp-sum bad">${esc(bad)}</div>`;
        return `<div class="sp-sum">✓ Your spending: <b>${money(c.me)}</b>${s.by ? `<br>✓ You owe ${nm(s.by)}: <b>${money(c.me)}</b>` : s.who.filter(id => c.val[id] > 0).map(id => `<br>✓ ${nm(id)} owes you: <b>${money(c.val[id])}</b>`).join('')}</div>`;
      };
      const live = () => {   // numbers only, so the keyboard stays open
        const c = splitCalc(s, total), pct = 100 - s.who.reduce((a, id) => a + (+s.pct[id] || 0), 0);
        $$('[data-sm]', box).forEach(n => n.textContent = money(n.dataset.sm ? c.val[n.dataset.sm] : c.me, false));
        $$('[data-sv]', box).forEach(n => { if (n !== document.activeElement) n.value = s.how === 'percent' ? cents(n.dataset.sv ? +s.pct[n.dataset.sv] || 0 : pct) : n.dataset.sv ? c.val[n.dataset.sv] : c.me; });
        box.querySelector('#sp-sum').innerHTML = sum();
      };
      const paint = () => {
        const n = s.who.length, c = splitCalc(s, total), edit = s.how === 'amount' || s.how === 'percent', seg = (k, l) => `<div class="seg sp-seg">${l.map(([v, t]) => `<button data-${k}="${esc(v)}" class="${s[k] === v ? 'on' : ''}">${t}</button>`).join('')}</div>`;
        const line = (id, pic, name) => { const box2 = edit && (id || n === 1); return `<label class="sp-row">${pic}<b>${name}</b>${s.how === 'amount' && box2 ? '' : `<em data-sm="${esc(id)}"></em>`}${box2 ? `<input class="input" data-sv="${esc(id)}" inputmode="decimal" autocomplete="off">${s.how === 'percent' ? '<i>%</i>' : ''}` : ''}</label>`; };
        box.innerHTML = `<p class="add-h">With who? One or more</p><div class="chip-row wrap">${friends(s.who).map(a => `<button class="chip sp-who ${s.who.includes(a.id) ? 'sel' : ''}" data-who="${esc(a.id)}" aria-pressed="${s.who.includes(a.id)}">${accBadge(a, 'in-chip')}${esc(accLabel(a))}${s.who.includes(a.id) ? ' ✓' : ''}</button>`).join('')}<button class="chip ghost" id="sp-new">＋ New friend</button></div>
          ${!n ? '<p class="muted small">Each friend gets a balance: who owes who. You see it in Accounts.</p>' : `<p class="add-h">Who paid?</p>${seg('by', [['', 'I paid'], ...s.who.map(id => [id, nm(id) + ' paid'])])}
          <p class="add-h">How?</p>${seg('how', [['half', n > 1 ? 'Equal' : 'Half'], ['amount', 'Amount'], ['percent', 'Percent'], ['all', s.by ? 'All mine' : 'All theirs']])}
          <div class="sp-card">${line('', '<i class="badge who sp-me">Me</i>', 'My part')}${s.who.map(id => line(id, accBadge(Store.account(id)), nm(id))).join('')}</div><div id="sp-sum"></div>`}`;
        $$('[data-who]', box).forEach(b => b.onclick = () => { const id = b.dataset.who, i = s.who.indexOf(id); if (i < 0) s.who.push(id); else { s.who.splice(i, 1); delete s.val[id]; delete s.pct[id]; if (s.by === id) s.by = ''; } paint(); });
        box.querySelector('#sp-new').onclick = async () => { const id = await newFriend(); if (id && !s.who.includes(id)) s.who.push(id); paint(); };
        $$('[data-by]', box).forEach(b => b.onclick = () => { s.by = b.dataset.by; paint(); });
        $$('[data-how]', box).forEach(b => b.onclick = () => {
          const h = b.dataset.how; if (h === s.how) return;
          if (h === 'amount') s.val = { ...c.val }; if (h === 'percent') s.who.forEach(id => s.pct[id] = total ? Math.round(c.val[id] / total * 100) : 0);   // start from what is shown now
          s.how = h; paint();
        });
        $$('[data-sv]', box).forEach(i => { i.onfocus = () => i.select(); i.onblur = () => setTimeout(live, 0); i.oninput = () => {
          const v = num(i.value), id = i.dataset.sv || s.who[0], full = s.how === 'percent' ? 100 : total; s[s.how === 'percent' ? 'pct' : 'val'][id] = i.dataset.sv ? v : cents(full - v); live();
        }; });
        if (n) live();
      };
      el.querySelector('[data-a=back]').onclick = close;
      const no = el.querySelector('[data-a=no]'); if (no) no.onclick = () => { close(); done(null); };
      el.querySelector('[data-a=ok]').onclick = () => { const bad = splitBad(s, total); if (bad) return toast(bad); close(); done(s); };
      paint();
    } });
  }
  // what is still open with a friend, oldest first: [{ t, left }]. Money that came back closes the oldest ones first
  function friendOpen(id) {
    const q = []; let credit = 0;
    for (const t of D().txs.filter(t => t.accountId === id || t.toAccountId === id).sort((a, b) => sortTx(b, a))) {
      let e = Store.effect(t, id);
      if (e > 0) { const c = Math.min(credit, e); credit -= c; if (e - c > 0.004) q.push({ t, left: cents(e - c) }); continue; }
      e = -e;
      while (e > 0.004 && q.length) { const c = Math.min(e, q[0].left); q[0].left = cents(q[0].left - c); e -= c; if (q[0].left < 0.005) q.shift(); }
      credit += Math.max(0, e);
    }
    return q;
  }
  const friendDays = (a) => a.remind == null ? 14 : a.remind;   // 0 = no reminder
  const friendHidden = () => { try { return JSON.parse(localStorage.getItem('friendHide')) || {}; } catch (e) { return {}; } };
  const friendHide = (id) => localStorage.setItem('friendHide', JSON.stringify({ ...friendHidden(), [id]: today() }));
  // friends who owe you from a split for longer than you want to wait
  function friendsLate(bals) {
    const hide = friendHidden(), out = [];
    for (const a of D().accounts) {
      if (!friendDays(a) || !((bals[a.id] || 0) > 0.99) || !isPerson(a)) continue;
      const first = friendOpen(a.id).find(x => x.t.splitOf), n = first ? daysFrom(first.t.date, today()) : 0;
      if (n >= friendDays(a) && !(hide[a.id] && daysFrom(hide[a.id], today()) < friendDays(a))) out.push({ a, n, bal: bals[a.id] });
    }
    return out;
  }
  // the friend gave you the money back (or you gave it): a normal transfer, so it is not income or spending
  // back = money marked as lost that came after all: it is owed again, and its expense goes away when this is saved
  function openSettle(id, back = 0) {
    const a = Store.account(id), bal = cents((Store.balances()[id] || 0) + back), got = bal > 0, all = Math.abs(bal), accs = homeAccs(), last = localStorage.getItem('lastSettle');
    let acc = (accs.find(x => x.id === last) || accs.find(x => /cash|wallet/i.test(x.name)) || accs[0] || {}).id, part = back > 0 && back < all;
    sheet(`<div class="sheet-body settle"><h3>🤝 ${got ? `${esc(accLabel(a))} gave you` : `You gave ${esc(accLabel(a))}`}</h3><div id="st-box"></div><button class="save-big" data-a="ok">✓ Save</button></div>`, { onMount: (el, close) => {
      const box = el.querySelector('#st-box'); let v = part ? back : all, busy = false;
      const sum = () => { const r = cents(all - v); box.querySelector('#st-sum').innerHTML = !(v > 0) || r < 0 ? `<div class="sp-sum bad">Type an amount up to ${money(all)}</div>` : `<div class="sp-sum">✓ ${esc(accLabel(a))}: ${r ? `<b>${money(r)}</b> still open` : 'settled'}<br>✓ Not counted as ${got ? 'income' : 'spending'}</div>`; };
      const paint = () => {
        box.innerHTML = `<div class="seg sp-seg"><button data-p="" class="${part ? '' : 'on'}">All · ${money(all, false)}</button><button data-p="1" class="${part ? 'on' : ''}">Only a part</button></div>
          ${part ? `<input class="input st-in" inputmode="decimal" autocomplete="off" placeholder="How much?" value="${v || ''}">` : ''}
          <p class="add-h">${got ? 'Where did the money come?' : 'From where?'}</p>${accs.map(x => `<button class="big-row ${x.id === acc ? 'on' : ''}" data-to="${esc(x.id)}">${accBadge(x)}<span>${esc(accLabel(x))}</span>${x.id === acc ? '<u>✓</u>' : ''}</button>`).join('')}<div id="st-sum"></div>`;
        $$('[data-p]', box).forEach(b => b.onclick = () => { part = !!b.dataset.p; v = part ? 0 : all; paint(); const i = box.querySelector('.st-in'); if (i) i.focus(); });
        $$('[data-to]', box).forEach(b => b.onclick = () => { acc = b.dataset.to; paint(); });
        const i = box.querySelector('.st-in'); if (i) i.oninput = () => { v = cents(parseFloat(i.value.replace(/,/g, '')) || 0); sum(); };
        sum();
      };
      el.querySelector('[data-a=ok]').onclick = async () => {
        if (busy) return; if (!acc) return toast('Add an account first'); if (!(v > 0) || v > all + 0.004) return toast('Check the amount');
        busy = true; localStorage.setItem('lastSettle', acc);
        const t = { type: 'transfer', amount: v, date: today(), time: Date.now(), note: 'Settled', accountId: got ? id : acc, toAccountId: got ? acc : id }; await Store.upsertTx(t);
        if (back) for (const x of lostList(id)) await Store.deleteTx(x.id);
        close(); render(); setTimeout(() => offerShare(t), 700); toast(v >= all ? `🎉 Settled with ${accLabel(a)}` : `Saved · ${money(cents(all - v))} still open`);
      };
      paint();
    } });
  }
  // money a person will not pay back: an expense paid from their account, in its own category (made the first time it is needed)
  const LOST = /lost loans/i;
  const isLost = (t) => t.type === 'expense' && !!t.lost && isPerson(Store.account(t.accountId));
  const lostList = (id) => D().txs.filter(t => isLost(t) && t.accountId === id);
  const lostOf = (id) => cents(lostList(id).reduce((s, t) => s + t.amount, 0));
  async function loanLostCategory() {
    const find = () => D().categories.find(c => c.type === 'expense' && !c.deleted && !c.pj && LOST.test(c.name));
    if (!find()) await Store.upsertCategory({ name: '💔 Lost loans', type: 'expense', parentId: null });
    return find().id;
  }
  function openLost(id) {
    const a = Store.account(id), all = cents(Store.balances()[id] || 0), nm = accLabel(a);
    let part = false, v = all, cat = null, day = today(), busy = false;
    sheet(`<div class="sheet-body settle"><h3>💔 ${esc(nm)} won't pay back</h3><p class="muted small">${esc(nm)} owes you ${money(all)}</p><div id="lo-box"></div><button class="save-big" data-a="ok">Save as expense</button></div>`, { onMount: (el, close) => {
      const box = el.querySelector('#lo-box');
      const sum = () => { const r = cents(all - v); box.querySelector('#lo-sum').innerHTML = !(v > 0) || r < 0 ? `<div class="sp-sum bad">Type an amount up to ${money(all)}</div>` : `<div class="sp-sum">✓ Your spending: <b>+${money(v)}</b><br>✓ ${esc(nm)}: ${r ? `still owes you <b>${money(r)}</b>` : 'nothing left to pay'}</div>`; };
      const paint = () => {
        box.innerHTML = `<div class="seg sp-seg"><button data-p="" class="${part ? '' : 'on'}">All · ${money(all, false)}</button><button data-p="1" class="${part ? 'on' : ''}">Only a part</button></div>
          ${part ? `<input class="input st-in" inputmode="decimal" autocomplete="off" placeholder="How much is lost?" value="${v || ''}">` : ''}
          <p class="add-h">Category</p><button class="big-row" data-a="cat"><i class="badge li-b">${cat ? esc(splitEmoji(Store.category(cat).name).emoji || '🏷') : '💔'}</i><span>${cat ? esc(splitEmoji(Store.category(cat).name).label) : 'Lost loans<small>Added by the app</small>'}</span><em>Change ›</em></button>
          <button class="big-row" data-a="day"><i class="badge li-b">${IC('calendar', 20)}</i><span><small>Date</small>${esc(dayLabel(day))}</span><u>›</u></button><div id="lo-sum"></div>`;
        $$('[data-p]', box).forEach(b => b.onclick = () => { part = !!b.dataset.p; v = part ? 0 : all; paint(); const i = box.querySelector('.st-in'); if (i) i.focus(); });
        box.querySelector('[data-a=cat]').onclick = () => pickCategory('expense', (c) => { cat = c; paint(); });
        box.querySelector('[data-a=day]').onclick = () => chooseDay(day, (x) => { day = x; paint(); });
        const i = box.querySelector('.st-in'); if (i) i.oninput = () => { v = cents(parseFloat(i.value.replace(/,/g, '')) || 0); sum(); };
        sum();
      };
      el.querySelector('[data-a=ok]').onclick = async () => {
        if (busy) return; if (!(v > 0) || v > all + 0.004) return toast('Check the amount');
        busy = true; const c = cat || await loanLostCategory();
        await Store.upsertTx({ type: 'expense', amount: v, accountId: id, categoryId: c, date: day, time: Date.now(), note: `${nm} didn't pay back`, lost: true });
        close(); render(); toast('Saved as an expense');
      };
      paint();
    } });
  }
  // they paid after all: the expense goes away, then the normal "gave you" screen
  function openLostBack(id) {
    const nm = accLabel(Store.account(id)), v = lostOf(id), there = (Store.balances()[id] || 0) + v < 0.005;   // there: the payment was already added by hand or by a link
    sheet(`<div class="sheet-body settle"><h3>🎉 ${esc(nm)} paid after all?</h3><p class="muted small">Take ${money(v)} out of your spending</p>
      <div class="sp-sum">✓ The ${money(v)} expense is removed<br>✓ ${there ? `The payment is already in ${esc(nm)}'s account` : 'Next: choose where the money came'}</div><button class="save-big" data-a="ok">Yes, ${esc(nm)} paid</button><div class="sh-links"><button class="link-btn" data-a="no">Not yet</button></div></div>`, { onMount: (el, close) => {
      let busy = false; el.querySelector('[data-a=no]').onclick = close;
      el.querySelector('[data-a=ok]').onclick = async () => {
        if (busy) return; busy = true;
        if (!there) { close(); return setTimeout(() => openSettle(id, v), 240); }
        for (const t of lostList(id)) await Store.deleteTx(t.id);
        close(); render(); toast('Taken out of your spending');
      };
    } });
  }
  // a ready text; you choose where it goes
  function openFriendMsg(id) {
    const a = Store.account(id), bal = cents(Store.balances()[id] || 0), l = friendOpen(id).slice(-6);
    const name = (t) => { const m = splitMain(t), c = m && catInfo(m); return m ? niceShop(m.note) || c.sub || c.title : shopOf(t.note) || 'money I lent you'; };
    const text = bal > 0 ? `Hi ${accLabel(a)}, you owe me ${money(bal)}${l.length ? ' for ' + l.map(x => `${name(x.t)} (${dm(x.t.date)}) ${money(x.left, false)}`).join(', ') : ''}. Thank you!` : `Hi ${accLabel(a)}, I owe you ${money(-bal)}. I will pay you soon.`;
    openShareSend(id, null, { text });
  }
  // ---------- SHARE: a loan, a split or a pay back sent to the friend as a link (js/share.js) ----------
  // t.sh = the same short id on both phones, so an entry is never added twice. t.shT = the time of the link it came from.
  // account.shareIds = the friends' apps that belong to this person. settings.shareId / shareName = me.
  const shWord = (v, who) => v > 0.004 ? `${who} owes you` : 'You owe ' + who;
  const rs = (n) => `${D().settings.currency} ${money(Math.abs(n), false).replace(/\.00$/, '')}`, plain = (n) => money(Math.abs(n), false).replace(/\.00$/, '');
  const shPeople = (t) => [...new Set([...(t.split && !t.split.by ? splitParts(t).map(p => p.toAccountId) : []), t.accountId, t.toAccountId])].filter(id => id && isPerson(Store.account(id)));
  // the entry that touches this friend: for a split I paid, the friend's part
  const shPart = (t, id) => Store.effect(t, id) ? t : splitParts(t).find(p => p.toAccountId === id) || null;
  // what goes in the link: this entry first, then what is still open from before (a link the friend missed is repaired by the next one)
  function shEntries(id, main) {
    const l = D().txs.filter(t => Store.effect(t, id) && !isLost(t)).sort((a, b) => sortTx(b, a)); let run = 0, from = 0;
    const before = new Map(); l.forEach((t, i) => { before.set(t, run); run = cents(run + Store.effect(t, id)); if (Math.abs(run) < 0.005 && t !== main && !(main && i > l.indexOf(main))) from = i + 1; });
    const open = l.slice(from).filter(t => t !== main && t.type !== 'adjust').reverse();
    return [...(main ? [main] : []), ...open].slice(0, 6).map(t => {
      const a = Store.effect(t, id), b = before.get(t), m = splitMain(t) || t, share = m !== t || t.type === 'expense', c = catInfo(m);
      return { t, a, date: t.date, k: share ? 's' : a > 0 === b < 0 && Math.abs(b) > 0.004 ? 'b' : 'l', total: !share ? 0 : m !== t ? paidOf(m) : t.split ? cents(t.amount + Object.values(t.split.val || {}).reduce((s, v) => s + v, 0)) : 0,
        note: share ? niceShop(m.note) || splitEmoji(c.sub || c.title).label : '' };   // the note of a loan is private: it stays here
    });
  }
  async function shLink(id, list) {
    const st = D().settings; let dirty = false;
    if (!st.shareId) { st.shareId = Share.rid(); dirty = true; }
    for (const e of list) if (!e.t.sh) { e.t.sh = Share.rid(); dirty = true; }
    if (dirty) await Store.save();
    return Share.url({ id: st.shareId, name: st.shareName, cur: st.currency, bal: cents((Store.balances()[id] || 0) + lostOf(id)), at: Date.now(), list: list.map(e => ({ ...e, sh: e.t.sh })) });
  }
  function shText(id, e) {
    const a = Store.account(id), bal = cents(Store.balances()[id] || 0), day = e.date === today() ? 'today' : 'on ' + dm(e.date), of = e.note ? ' for ' + e.note : '';
    const what = e.k === 's' ? (e.a > 0 ? (e.total > e.a + 0.004 ? `I paid ${rs(e.total)}${of} ${day}. Your part is ${rs(e.a)}.` : `I paid ${rs(e.a)}${of} for you ${day}.`) : `You paid my part${of} ${day}: ${rs(e.a)}.`)
      : e.k === 'b' ? (e.a > 0 ? `I paid you back ${rs(e.a)} ${day}.` : `You paid me back ${rs(e.a)} ${day}.`) : e.a > 0 ? `I lent you ${rs(e.a)} ${day}.` : `You lent me ${rs(e.a)} ${day}.`;
    return `Hi ${shName(a)}, ${what.replace(/^You/, 'you')} ${Math.abs(bal) < 0.005 ? 'We are settled now.' : bal > 0 ? `You now owe me ${rs(bal)}.` : `I now owe you ${rs(bal)}.`}`;
  }
  // the friend's name without "lend", "loan"… : "Sam lend" → Sam
  const shName = (a) => accLabel(a).replace(/\(.*?\)|\b(lend\w*|lent|loan\w*|borrow\w*|debt|owe[sd]?)\b/gi, ' ').replace(/\s+/g, ' ').trim() || accLabel(a);
  // my name is the friend's own name: typed in the wrong box, so ask again
  const shSame = (name, a) => !!name && nameKey(name).length > 1 && nameKey(name) === nameKey(shName(a));
  const shBadName = (a) => !D().settings.shareName || shSame(D().settings.shareName, a);
  // More → Your name
  function openMyName(done) {
    const st = D().settings;
    sheet(`<div class="sheet-body sh"><h3>Your name</h3><p class="muted small">Friends see it when you send them a loan or a split. Type your own name, not your friend's.</p>
      <input class="input" id="mn-in" maxlength="24" autocomplete="name" placeholder="Your own name" value="${esc(st.shareName || '')}"><div class="sp-sum" id="mn-see"></div><button class="save-big" data-a="ok">✓ Save</button></div>`, { onMount: (el, close) => {
      const i = el.querySelector('#mn-in'), see = () => { const v = Share.clean(i.value, 24); el.querySelector('#mn-see').innerHTML = `Your friend sees: <b>${esc(v || '…')} lent you Rs. 500</b>`; }; i.oninput = see; see();
      el.querySelector('[data-a=ok]').onclick = async () => { const v = Share.clean(i.value, 24); if (!v) { i.focus(); return toast('Type your name first'); } st.shareName = v; await Store.save(); close(); toast('Saved. Your next links say ' + v); if (done) done(); else render(); };
    } });
  }
  const SH_TAP = '\n\nTap to add it to your MoneyTalk:\n';
  const waOpen = (text) => window.open('https://wa.me/?text=' + encodeURIComponent(text), '_blank');   // opens WhatsApp, or its page when it is not installed
  const balLine = (who, was, now) => { const same = was * now >= 0, v = Math.abs(now) > 0.004 ? now : was;
    return `<div class="sh-bal"><span>${same ? esc(shWord(v, who)) : `You and ${esc(who)}`}</span><div>${was == null ? '' : `<s>${same ? '' : was > 0 ? 'owes you ' : 'you owe '}${plain(was)}</s><i>→</i>`}<b class="${now > 0.004 ? 'inc' : now < -0.004 ? 'exp' : ''}">${same ? '' : now > 0 ? 'owes you ' : 'you owe '}${plain(now)}${Math.abs(now) < 0.005 ? ' ✓' : ''}</b></div></div>`; };

  // a shared entry whose amount for a friend changed: the friend should hear about it
  const shShared = (out, old) => { const now = [D().txs.find(t => t.id === out.id) || out, ...splitParts(out)]; return now.some(t => t.sh && old.some(o => o.id === t.id && cents(o.amount) !== cents(t.amount))); };
  // after Save: "Tell Sam?"
  function offerShare(t, edited) {
    if (isLost(t)) return;   // money given up is private: the friend is never told
    const ids = shPeople(t).filter(id => !Store.account(id).shareOff); if (!ids.length) return;
    if (ids.length === 1) return openShareSend(ids[0], t, { edited });
    const sent = new Set();
    sheet(`<div class="sheet-body sh"><h3>✓ Saved. Tell your friends?</h3><p class="muted small">Each friend gets only their own part.</p><div id="sh-l"></div><button class="btn block" data-a="ok">Done</button></div>`, { onMount: (el, close) => {
      const paint = () => { el.querySelector('#sh-l').innerHTML = ids.map(id => `<button class="big-row" data-to="${esc(id)}">${accBadge(Store.account(id))}<span>${esc(accLabel(Store.account(id)))}<small>${plain(Store.effect(shPart(t, id), id))}</small></span>${sent.has(id) ? '<u>✓</u>' : '<em>Send ›</em>'}</button>`).join('');
        $$('[data-to]', el).forEach(b => b.onclick = () => openShareSend(b.dataset.to, t, { edited, onSent: () => { sent.add(b.dataset.to); paint(); } })); };
      paint(); el.querySelector('[data-a=ok]').onclick = close;
    } });
  }
  // tx = the entry just saved. null = a message about everything that is open (text = what to write)
  function openShareSend(id, tx, { edited, onSent, text: open } = {}) {
    const main = tx && shPart(tx, id); if (tx && !main) return;
    const a = Store.account(id), who = shName(a), list = shEntries(id, main), e = list[0], bal = cents(Store.balances()[id] || 0), st = D().settings, last = main && D().txs.filter(t => Store.effect(t, id)).sort(sortTx)[0] === main;
    const did = !tx ? '' : e.k === 's' ? (e.a > 0 ? `${who}'s part is ${rs(e.a)}` : `${who} paid ${rs(e.a)} for you`) : e.k === 'b' ? (e.a > 0 ? `You paid ${who} back ${rs(e.a)}` : `${who} paid you back ${rs(e.a)}`) : e.a > 0 ? `You lent ${who} ${rs(e.a)}` : `${who} lent you ${rs(e.a)}`;
    sheet(`<div class="sheet-body sh"><div class="sh-top">${accBadge(a, 'big')}<div><h3>${tx ? `✓ ${edited ? 'Updated' : 'Saved'}. Tell ${esc(who)}?` : `Message for ${esc(who)}`}</h3>${did ? `<small>${esc(did)}</small>` : ''}</div></div>${balLine(who, !last || edited ? null : cents(bal - e.a), bal)}
      ${!e ? '' : shBadName(a) ? `<label class="lbl">Your own name, so ${esc(who)} knows it is you</label><input class="input" id="sh-name" maxlength="24" autocomplete="name" placeholder="Not ${esc(who)}'s name">${st.shareName ? `<p class="muted small sh-oops">Your links said they are from "${esc(st.shareName)}". Type your own name to fix it.</p>` : ''}` : `<div class="sh-from"><span>From <b id="sh-me">${esc(st.shareName)}</b></span><button class="link-btn" data-a="me">Change name</button></div>`}
      <label class="lbl">Your message. You can change it</label><textarea class="input sp-msg" id="sh-text" rows="${tx ? 3 : 5}">${esc(open || shText(id, e))}</textarea>
      ${e ? '<p class="muted small">The link to add it goes below your message.</p>' : ''}
      <button class="save-big sh-wa" data-a="wa">${IC('send', 20)} Send on WhatsApp</button>
      <div class="sh-links"><button class="link-btn" data-a="other">Other app</button><button class="link-btn" data-a="no">Not now</button>${tx ? `<button class="link-btn" data-a="never">Don't ask for ${esc(who)}</button>` : ''}</div></div>`, { onMount: (el, close) => {
      $('#toast').classList.remove('show');   // "Saved" is in the title already
      const go = (send) => async () => {
        const n = el.querySelector('#sh-name');
        if (n) { const v = Share.clean(n.value, 24); if (!v) { n.focus(); return toast('Type your name first'); } if (shSame(v, a) && v !== n.dataset.sure) { n.dataset.sure = v; n.focus(); return toast(`That is ${who}'s name. Type your own name. Same name? Tap Send again`); } st.shareName = v; await Store.save(); }
        const text = el.querySelector('#sh-text').value.trim() + (e ? SH_TAP + await shLink(id, list) : '');
        try { await send(text); } catch (err) { if (/abort|cancel/i.test(err.name + ' ' + err.message)) return; try { await navigator.clipboard.writeText(text); toast('Copied. Paste it in a chat'); } catch (e2) { return toast('Could not open it'); } }
        close(); if (!tx && a.shareOff) await Store.upsertAccount({ id, shareOff: false }); if (onSent) onSent();
      };
      const me = el.querySelector('[data-a=me]'); if (me) me.onclick = () => openMyName(() => { el.querySelector('#sh-me').textContent = st.shareName; });
      el.querySelector('[data-a=wa]').onclick = go(async (t) => { waOpen(t); });
      el.querySelector('[data-a=other]').onclick = go((t) => Native.on ? Native.shareText(t) : navigator.share ? navigator.share({ text: t }) : Promise.reject(new Error('no share')));
      el.querySelector('[data-a=no]').onclick = close;
      const nv = el.querySelector('[data-a=never]'); if (nv) nv.onclick = async () => { await Store.upsertAccount({ id, shareOff: true }); close(); toast(`OK. You can still send it: ${who} → Message`); };
    } });
  }

  // ---- a link from a friend was tapped ----
  const shTitle = (L, e) => e.k === 's' ? (e.a > 0 ? `${L.name} paid for you` : `You paid for ${L.name}`) : e.k === 'b' ? (e.a > 0 ? `${L.name} paid you back` : `You paid ${L.name} back`) : e.a > 0 ? `${L.name} lent you` : `You lent ${L.name}`;
  const shWho = (L, big) => `<i class="badge who ${big ? 'big' : ''}" style="background:${UI.colorFor([...L.name].reduce((s, c) => s + c.charCodeAt(0), 0))};color:#1d1a18">${esc(([...L.name][0] || '?').toUpperCase())}</i>`;
  const shHead = (L, title, sub) => `<div class="sh-top">${shWho(L, true)}<div><h3>${esc(title)}</h3><small>${esc(sub)}</small></div></div>`;
  function openShared(raw) {
    const L = Share.unpack(raw), note = (h, p) => sheet(`<div class="sheet-body sh"><h3>${esc(h)}</h3><p class="muted">${esc(p)}</p><button class="btn primary block" data-a="ok">OK</button></div>`, { onMount: (el, close) => { el.querySelector('[data-a=ok]').onclick = close; } });
    if (!L) return note('This link is not complete', 'Ask your friend to send it again, and tap the whole link.');
    if (L.id === D().settings.shareId) return note('You sent this link', 'It is already in your app. Your friend taps it to add it to theirs.');
    const go = () => {
      const acc = D().accounts.find(a => (a.shareIds || []).includes(L.id));
      if (acc) return openShareAdd(L, acc.id);
      if (!D().accounts.some(a => isPerson(a))) return openShareAdd(L, null);   // no people yet: a new account with the friend's name
      openShareWho(L, undefined, (id) => openShareAdd(L, id));
    };
    if (!D().txs.length) return openShareNew(L, go);
    go();
  }
  // a friend who does not use MoneyTalk yet
  function openShareNew(L, go) {
    const e = L.list[0], droid = !Native.on && /android/i.test(navigator.userAgent), raw = Share.pack(L);
    sheet(`<div class="same sh"><div class="same-mid"><div class="sh-app"><img src="icons/icon-192.png" alt="" width="58" height="58"><h2>Welcome to MoneyTalk</h2><p class="muted">${esc(L.name)} sent you this</p></div>
      <div class="sp-card sh-card">${shHead(L, shTitle(L, e), [e.note, dayLabel(e.date)].filter(Boolean).join(' · '))}<div class="sh-amt">${esc(L.cur)} ${plain(e.a)}</div>${balLine(L.name, null, -L.bal)}</div>
      <p class="sh-q">Want to keep track of it?</p><button class="save-big" data-a="go">Add it to MoneyTalk</button>
      <p class="muted small">Free, no sign-up. ${Native.on ? '' : 'Opens here in the browser. '}Your entries stay on your phone.</p>
      ${droid ? `<button class="big-row" data-a="open"><i class="badge li-b">${IC('smartphone', 20)}</i><span>I have the Android app<small>Open it there</small></span><u>›</u></button><button class="big-row" data-a="apk"><i class="badge li-b">${IC('download', 20)}</i><span>Get the Android app<small>Then tap your friend's link again</small></span><u>›</u></button>` : ''}
      <p class="muted small center">Only looking? You can close this page.</p></div></div>`, { full: true, onMount: (el, close) => {
      const on = (k, fn) => { const b = el.querySelector(`[data-a=${k}]`); if (b) b.onclick = fn; };
      on('go', () => { close(); setTimeout(go, 230); });
      on('open', () => shInApp(raw));
      on('apk', async () => { try { const j = await (await fetch('android.json', { cache: 'no-store' })).json(); if (!/^https:\/\/github\.com\//.test(j.test.url)) throw 0; location.href = j.test.url; } catch (e2) { toast('No internet. Try again later'); } });
    } });
  }
  // the website and the Android app keep their own entries, so on the website you can move the link to the app
  const shInApp = (raw) => { location.href = `intent://add?d=${raw}#Intent;scheme=moneytalk;end`; };
  // the account whose total is what the friend's app says, before or after the new entry (only when it is one account)
  function shByTotal(L) {
    const bal = Store.balances(), now = -L.bal, was = cents(L.list[0].a - L.bal), hit = (v) => Math.abs(v) < 0.005 ? [] : D().accounts.filter(a => isPerson(a) && Math.abs(cents((bal[a.id] || 0) + lostOf(a.id)) - v) < 0.005);
    const l = [...new Set([...hit(was), ...hit(now)])]; return l.length === 1 ? l[0].id : null;
  }
  // cur = the account used until now (undefined = the first link from this friend). Nothing is ticked when the app can't tell
  function openShareWho(L, cur, done) {
    const first = cur === undefined, bal = Store.balances(), e = L.list[0], ppl = friends(cur ? [cur] : []), byName = first ? personAcc(L.name) : null, byTotal = first && !byName ? shByTotal(L) : null, guess = first ? byName || byTotal : cur; let pick = guess || (first ? undefined : null);
    if (guess && !ppl.some(a => a.id === guess)) ppl.push(Store.account(guess));
    ppl.sort((a, b) => (b.id === guess) - (a.id === guess));
    const own = D().settings.shareName && nameKey(D().settings.shareName) === nameKey(L.name);
    const say = (a) => { const v = cents(bal[a.id] || 0); return [v > 0 ? `Owes you ${plain(v)}` : v < 0 ? `You owe ${plain(v)}` : 'Nothing open', first && a.id === guess ? (byName ? 'name matches' : 'same total') : ''].filter(Boolean).join(' · '); };
    sheet(`<div class="sheet-body sh">${shHead(L, 'Who sent you this link?', first ? 'Asked only once for each friend' : 'Pick the right person')}
      <div class="sh-said"><small>The link says</small><b>${esc(shTitle(L, e))} ${esc(L.cur)} ${plain(e.a)}</b><small>${esc([e.note, dayLabel(e.date)].filter(Boolean).join(' · '))}</small></div>
      ${own ? `<div class="sp-sum bad">"${esc(L.name)}" is your own name. Maybe your friend typed it by mistake. Pick the friend who sent it.</div>` : ''}
      <p class="add-h">Tap this person in your accounts</p><div id="sw-l"></div>
      <button class="save-big" data-a="ok">Next</button><div class="sh-links"><button class="link-btn" data-a="no">${first ? "I don't know this person" : 'Cancel'}</button></div></div>`, { onMount: (el, close) => {
      const ok = el.querySelector('[data-a=ok]');
      const paint = () => { el.querySelector('#sw-l').innerHTML = ppl.map(a => `<button class="big-row ${a.id === pick ? 'on' : ''}" data-p="${esc(a.id)}">${accBadge(a)}<span>${esc(accLabel(a))}<small>${say(a)}</small></span>${a.id === pick ? '<u>✓</u>' : ''}</button>`).join('')
          + `<button class="big-row acc-new ${pick === null ? 'on' : ''}" data-p=""><i class="badge">${IC('plus', 20)}</i><span>Not in my list<small>Make a new account "${esc(L.name)}"</small></span>${pick === null ? '<u>✓</u>' : ''}</button>`;
        ok.textContent = pick === undefined ? 'Pick a person first' : pick ? `Yes, it is ${accLabel(Store.account(pick))}` : 'Make a new account'; ok.classList.toggle('wait', pick === undefined);
        $$('[data-p]', el).forEach(b => b.onclick = () => { pick = b.dataset.p || null; paint(); }); };
      paint();
      ok.onclick = () => { if (pick === undefined) return toast('Tap the person who sent it'); close(); setTimeout(() => done(pick), 230); };
      el.querySelector('[data-a=no]').onclick = close;
    } });
  }
  // the wrong person was picked before: the entries that came by link move to the right one. My own entries stay
  const shCame = (id) => D().txs.filter(t => t.shT && !t.mineSh && !t.lost && !t.split && (t.accountId === id || t.toAccountId === id));
  async function shMove(L, from, to) {
    const l = shCame(from); to = to || await shNewAcc(L.name);
    for (const t of l) { if (t.accountId === from) t.accountId = to; if (t.toAccountId === from) t.toAccountId = to; t.utime = Date.now(); }
    const a = Store.account(from), b = Store.account(to); a.shareIds = (a.shareIds || []).filter(i => i !== L.id); b.shareIds = [...new Set([...(b.shareIds || []), L.id])]; b.shLast = Math.max(a.shLast || 0, b.shLast || 0);
    const empty = !D().txs.some(t => t.accountId === from || t.toAccountId === from); if (empty) a.hidden = true; a.utime = b.utime = Date.now();
    await Store.save(); return { n: l.length, to, empty };
  }
  async function shNewAcc(name) {
    const g = [...D().groups].sort((x, y) => x.order - y.order), gr = g.find(x => KINDS.person[2].test(x.name)) || g.find(x => /other/i.test(x.name)) || g[g.length - 1], n = { name, groupId: gr && gr.id, hidden: false, person: true, savings: false };
    await Store.upsertAccount(n); return n.id;
  }
  // "Wrong person?": pick again. done(id) when the links go to another account from now on
  function shFix(L, acc, done) {
    openShareWho(L, acc, async (id) => {
      if (id === acc) return done(acc);
      const n = shCame(acc).length, was = accLabel(Store.account(acc)), now = id ? accLabel(Store.account(id)) : L.name;
      if (n && !await UI.confirm(`Move to ${now}?`, `${n} ${n > 1 ? 'entries' : 'entry'} from links ${n > 1 ? 'are' : 'is'} in "${was}". ${n > 1 ? 'They go' : 'It goes'} to "${now}". What you typed yourself stays.`, 'Move')) return done(acc);
      const r2 = await shMove(L, acc, id); render(); toast(`Moved to ${now} ✓${r2.empty ? ` "${was}" is empty and hidden now` : ''}`); setTimeout(() => done(r2.to), 260);
    });
  }
  // what each entry in the link means here. acc = the friend's account (null = a new one)
  function shItems(L, acc) {
    const A = acc && Store.account(acc), skip = D().settings.shSkip || [], used = new Set(), all = acc ? D().txs.filter(t => Store.effect(t, acc) && t.type !== 'adjust') : [];
    return L.list.map((e, i) => {
      const v = cents(-e.a), x = { e, i, v, st: 'new', on: !i || !skip.includes(e.sh) }, t = D().txs.find(y => y.sh === e.sh);
      if (t) { const has = shPeople(t).map(id => Store.effect(t, id)).find(n => n) || 0; x.t = t;
        x.st = !i && acc && !t.splitOf && !t.split && has * v > 0 && Math.abs(has - v) > 0.004 && L.at > (t.shT || t.utime || 0) ? 'chg' : 'done'; x.was = has; x.on = !!t.shT; return x; }
      if (i && A && A.shOld === 'skip' && e.date < A.shFrom) { x.st = 'skip'; x.on = false; return x; }   // my old entries are complete
      // typed by hand before: same friend, same amount, same direction, 3 days apart at most
      const h = all.filter(y => !y.sh && !used.has(y) && Math.abs(Store.effect(y, acc) - v) < 0.005 && Math.abs(daysFrom(y.date, e.date)) <= 3).sort((p, q) => Math.abs(daysFrom(p.date, e.date)) - Math.abs(daysFrom(q.date, e.date)))[0];
      if (h) { used.add(h); x.st = 'typed'; x.t = h; return x; }
      // I paid the bill and typed all of it: the friend's part can come off that entry
      if (e.k === 's' && e.a < 0 && e.total > 0) { const w = D().txs.find(y => y.type === 'expense' && !y.feeOf && !(y.split && y.split.by) && !isPerson(Store.account(y.accountId)) && y.amount >= v - 0.004 && Math.abs(paidOf(y) - e.total) < 0.005 && Math.abs(daysFrom(y.date, e.date)) <= 3); if (w) { x.whole = w; x.cut = true; return x; } }
      // nearly the same: maybe the friend wrote it a little different. The app asks, it never decides
      const k = all.filter(y => shMine(y) && !y.sh && !used.has(y) && shNear(Store.effect(y, acc), v) && Math.abs(daysFrom(y.date, e.date)) <= 10).sort((p, q) => Math.abs(Store.effect(p, acc) - v) - Math.abs(Store.effect(q, acc) - v) || Math.abs(daysFrom(p.date, e.date)) - Math.abs(daysFrom(q.date, e.date)))[0];
      if (k) { used.add(k); x.like = k; if (i) x.on = false; }
      return x;
    });
  }
  const shNear = (a, b) => a * b > 0 && Math.abs(a - b) <= Math.abs(b) * 0.1 + 0.004;
  const shMine = (t) => !t.split && !t.splitOf && !t.feeOf && !t.lost && t.type !== 'adjust';   // a plain entry: its amount can be replaced
  const shOwn = (id) => D().txs.filter(t => Store.effect(t, id) && t.type !== 'adjust' && !(t.shT && !t.mineSh));   // written by hand, not from a link
  // the first link to an account with many entries: are the old ones complete? Asked once
  function openShareOld(L, acc, done) {
    const a = Store.account(acc), n = shOwn(acc).length, b = cents(Store.balances()[acc] || 0), day = L.list[0].date, from = day === today() ? 'today' : dm(day); let v = 'skip';
    sheet(`<div class="sheet-body sh">${shHead(L, `You already have ${n} entries with ${shName(a)}`, 'Asked only once')}<div class="sh-said"><small>${Math.abs(b) < 0.005 ? 'Between you two' : esc(shWord(b, shName(a)))}</small><b>${Math.abs(b) < 0.005 ? 'All settled ✓' : money(Math.abs(b), false)}</b></div>
      <p class="add-h">What should links from ${esc(shName(a))} add?</p><div id="so-l"></div><div class="sp-sum">✓ Your ${n} entries are not changed</div><button class="save-big" data-a="ok">Next</button><div class="sh-links"><button class="link-btn" data-a="no">Not now</button></div></div>`, { onMount: (el, close) => {
      const paint = () => { el.querySelector('#so-l').innerHTML = [['skip', `Only new ones from ${from}`, `My ${n} old entries are complete. Older ones in a link are skipped`], ['ask', 'Older ones too', 'Show me older ones that look missing']].map(([k, t, sub]) => `<button class="big-row ${v === k ? 'on' : ''}" data-v="${k}"><span>${t}<small>${sub}</small></span>${v === k ? '<u>✓</u>' : ''}</button>`).join('');
        $$('[data-v]', el).forEach(b2 => b2.onclick = () => { v = b2.dataset.v; paint(); }); };
      paint(); el.querySelector('[data-a=no]').onclick = close;
      el.querySelector('[data-a=ok]').onclick = async () => { await Store.upsertAccount({ id: acc, shOld: v, shFrom: day }); close(); setTimeout(done, 230); };
    } });
  }
  // "Do you have this one already?" done('rep' | 'keep' | 'diff', my entry)
  function openShareLike(L, x, acc, mine, done) {
    let how = 'rep'; const v = x.v, was = cents(Store.balances()[acc] || 0), m = Store.effect(mine, acc), c = catInfo(mine), same = Math.abs(m - v) < 0.005;
    sheet(`<div class="sheet-body sh">${shHead(L, 'Do you have this one already?', `${shTitle(L, x.e)} ${plain(v)} · ${dayLabel(x.e.date).split(' · ')[0]}`)}<p class="add-h">You wrote this yourself</p><div class="big-row">${txIcon(mine, c)}<span>${plain(m)}<small>${esc([dayLabel(mine.date).split(' · ').pop(), mine.note || c.sub].filter(Boolean).join(' · '))}</small></span></div>
      <p class="add-h">What should the app do?</p><div id="sl-l"></div><div id="sl-b"></div><button class="save-big" data-a="ok"></button><div class="sh-links"><button class="link-btn" data-a="pick">Pick another entry</button><button class="link-btn" data-a="no">Cancel</button></div></div>`, { onMount: (el, close) => {
      if (same) how = 'keep';
      const paint = () => { el.querySelector('#sl-l').innerHTML = [...(same ? [] : [['rep', 'Same one: replace mine', `${plain(m)} becomes ${plain(v)}. No second entry`]]), ['keep', 'Same one: keep mine', 'Nothing changes'], ['diff', 'It is a different one', `Add ${plain(v)} too`]].map(([k, t, sub]) => `<button class="big-row ${how === k ? 'on' : ''}" data-v="${k}"><span>${t}<small>${sub}</small></span>${how === k ? '<u>✓</u>' : ''}</button>`).join('');
        el.querySelector('#sl-b').innerHTML = balLine(L.name, was, cents(was + (how === 'rep' ? v - m : how === 'diff' ? v : 0)));
        el.querySelector('[data-a=ok]').textContent = { rep: '✓ Replace mine', keep: '✓ Keep mine', diff: 'Next' }[how];
        $$('[data-v]', el).forEach(b => b.onclick = () => { how = b.dataset.v; paint(); }); };
      paint(); let once = false;
      el.querySelector('[data-a=ok]').onclick = () => { if (once) return; once = true; close(); setTimeout(() => done(how, mine), 230); };
      el.querySelector('[data-a=no]').onclick = close;
      el.querySelector('[data-a=pick]').onclick = () => { close(); setTimeout(() => openSharePick(L, x, acc, done), 230); };
    } });
  }
  const shPicks = (x, acc) => acc ? shOwn(acc).filter(t => shMine(t) && !t.sh && Store.effect(t, acc) * x.v > 0) : [];
  function openSharePick(L, x, acc, done) {
    const l = shPicks(x, acc).sort((a, b) => shNear(Store.effect(b, acc), x.v) - shNear(Store.effect(a, acc), x.v) || sortTx(a, b)).slice(0, 60);
    sheet(`<div class="sheet-body sh"><h3>Which one is it?</h3><p class="muted small">Your own entries with ${esc(L.name)}. The closest amounts come first.</p>${l.map((t, i) => { const c = catInfo(t); return `<button class="big-row" data-i="${i}">${txIcon(t, c)}<span>${plain(Store.effect(t, acc))}<small>${esc([dayLabel(t.date).split(' · ').pop(), t.note || c.sub].filter(Boolean).join(' · '))}</small></span><u>›</u></button>`; }).join('') || '<p class="empty-msg">No entries</p>'}</div>`, { full: true, onMount: (el, close) => {
      $$('[data-i]', el).forEach(b => b.onclick = () => { close(); setTimeout(() => openShareLike(L, x, acc, l[+b.dataset.i], done), 230); }); } });
  }
  // ans = what I answered about the first entry: { how, t }
  function openShareAdd(link, acc, ans) {
    // the friend is called what I call them, also when the name in the link is wrong
    const L = { ...link }, named = () => { L.name = acc ? shName(Store.account(acc)) : link.name; }, known = !!acc && (Store.account(acc).shareIds || []).includes(link.id); named();
    const items = shItems(L, acc); let wallet = null, busy = false; const cat = {}, main = items[0], accs = homeAccs(), last = localStorage.getItem('lastSettle'), mine = () => acc ? accLabel(Store.account(acc)) : L.name;
    wallet = (accs.find(x => x.id === last) || accs.find(x => /cash|wallet/i.test(x.name)) || accs[0] || {}).id || null;
    const setCats = () => items.forEach(x => { if (x.e.k === 's' && x.v < 0 && !cat[x.i]) cat[x.i] = guessCategory(x.e.note, x.e.date) || (D().categories.find(c => c.type === 'expense' && !c.deleted && !c.pj && splitEmoji(c.name).label.toLowerCase() === x.e.note.toLowerCase()) || {}).id || null; });
    setCats();
    if (ans && main.st !== 'done') { main.like = null; main.whole = null; if (ans.how === 'diff') main.st = 'new'; else { main.st = ans.how === 'rep' ? 'rep' : 'typed'; main.t = ans.t; main.was = Store.effect(ans.t, acc); } }
    const fresh = () => items.some(x => x.st !== 'done' && x.st !== 'skip'), again = (how, t) => openShareAdd(link, acc, { how, t });
    // save, then say what happened, with Undo
    const commit = async () => {
      const was = cents(acc && Store.balances()[acc] || 0), undo = await shSave(L, items, acc, wallet, cat, (id) => { acc = id; }), n = undo.added.length, me = cents(Store.balances()[acc] || 0);
      render(); openShareDone(L, acc, { undo, n, rep: items.filter(x => x.st === 'rep').length, chg: items.some(x => x.st === 'chg' && x.on), was, me, first: undo.added[0] || (main.t && main.t.id), title: `${shTitle(L, main.e)} ${plain(main.v)}` });
    };
    if (acc && fresh() && Store.account(acc).shOld === undefined && shOwn(acc).length >= 5) return openShareOld(L, acc, () => openShareAdd(link, acc, ans));
    if (main.st === 'new' && main.like && !ans) return openShareLike(L, main, acc, main.like, again);
    if (ans && ans.how !== 'diff' && !items.some(x => x.i && (x.st === 'new' || x.st === 'typed'))) return commit().catch(err => { console.error(err); toast('Could not save: ' + err.message); });
    if (!fresh()) return sheet(`<div class="sheet-body sh">${shHead(L, 'Already added ✓', `${shTitle(L, main.e)} ${plain(main.e.a)} · ${dm(main.e.date)}`)}<div class="sp-sum">Nothing was added again.<br>${(b => Math.abs(b) < 0.005 ? 'All settled ✓' : `${esc(shWord(b, mine()))}: <b>${money(Math.abs(b))}</b>`)(cents(Store.balances()[acc] || 0))}</div>
      <button class="save-big" data-a="ok">OK</button><div class="sh-links"><button class="link-btn" data-a="see">See the entry</button>${known && main.t.shT ? '<button class="link-btn" data-a="fix">Wrong person?</button>' : ''}</div></div>`, { onMount: (el, close) => {
      const fx = el.querySelector('[data-a=fix]'); if (fx) fx.onclick = () => { close(); setTimeout(() => shFix(link, acc, () => {}), 230); };
      el.querySelector('[data-a=ok]').onclick = close; el.querySelector('[data-a=see]').onclick = () => { close(); setTimeout(() => openEditor(main.t), 230); }; } });
    sheet(`<div class="sheet-body sh"><div id="sa-box"></div><button class="save-big" data-a="ok"></button><div class="sh-links"><button class="link-btn" data-a="no">Not mine</button>${main.st === 'new' && shPicks(main, acc).length ? '<button class="link-btn" data-a="have">I have this already</button>' : ''}${!Native.on && /android/i.test(navigator.userAgent) ? '<button class="link-btn" data-a="open">Open in the Android app</button>' : ''}</div></div>`, { full: !D().txs.length, onMount: (el, close) => {
      const box = el.querySelector('#sa-box'), ok = el.querySelector('[data-a=ok]');
      const adds = () => items.filter(x => x.st === 'new' && x.on), delta = () => cents(items.reduce((s, x) => s + (x.st === 'new' && x.on ? x.v : (x.st === 'chg' && x.on) || x.st === 'rep' ? x.v - x.was : 0), 0));
      const paint = () => {
        const e = main.e, one = items.filter(x => x.st !== 'done' && x.st !== 'skip').length === 1 && main.st === 'new', old = items.filter(x => x.st === 'skip'), show = items.filter(x => (x.st !== 'done' && x.st !== 'skip') || x === main), a = adds(), was = cents(acc && Store.balances()[acc] || 0), spend = a.filter(x => x.e.k === 's' && x.v < 0), move = a.filter(x => !spend.includes(x) && !(x.whole && x.cut)), missed = items.some(x => x.i && x.st === 'new');
        const row = (x) => { const t = [x.e.note, dayLabel(x.e.date).split(' · ').pop()].filter(Boolean).join(' · ');
          if (x.st === 'done') return `<div class="big-row"><i class="sh-t eq">✓</i><span>${esc(shTitle(L, x.e))}<small>${esc(t)} · already added</small></span><b class="muted">${plain(x.v)}</b></div>`;
          if (x.st === 'rep') return `<div class="big-row"><i class="sh-t eq">✓</i><span>${esc(shTitle(L, x.e))}<small>${esc(t)} · replaces your ${plain(x.was)}</small></span><b>${plain(x.v)}</b></div>`;
          if (x.st === 'typed') return `<div class="big-row"><i class="sh-t eq">=</i><span>You typed this before<small>${esc(t)} · not added again</small></span><b class="muted">${plain(x.v)}</b></div><button class="link-btn sh-too" data-too="${x.i}">Not the same? Add it too</button>`;
          if (x.st === 'chg') return `<button class="big-row ${x.on ? 'on' : ''}" data-i="${x.i}"><i class="sh-t ${x.on ? '' : 'off'}">${x.on ? '✓' : ''}</i><span>${esc(L.name)} has another amount<small>${esc(t)} · you have ${plain(x.was)}</small></span><b>${plain(x.v)}</b></button>`;
          return `<button class="big-row ${x.on ? 'on' : ''}" data-i="${x.i}"><i class="sh-t ${x.on ? '' : 'off'}">${x.on ? '✓' : ''}</i><span>${esc(shTitle(L, x.e))}<small>${esc(t)}${x.like ? ` · looks like your ${plain(Store.effect(x.like, acc))} on ${dm(x.like.date)}` : x.i ? ' · missed before' : ''}</small></span><b>${plain(x.v)}</b></button>`; };
        const wAsk = move.length && (move.every(x => x.v < 0) ? (move.every(x => x.e.k === 'b') ? 'Where did the money come?' : 'Where did you put the money?') : move.every(x => x.v > 0) ? 'Where did you take it from?' : 'Which account?');
        box.innerHTML = shHead(L, one ? shTitle(L, e) : `From ${L.name}`, one ? [e.note, dayLabel(e.date)].filter(Boolean).join(' · ') : missed ? 'Some earlier entries are missing here' : 'Check them, then add')
          + (one ? `<div class="sh-amt">${esc(L.cur)} ${plain(e.a)}</div>${e.k === 's' && e.total > Math.abs(e.a) + 0.004 ? `<p class="muted small center">${e.a > 0 ? 'Your part' : `${esc(L.name)}'s part`} of ${plain(e.total)}</p>` : ''}` : show.map(row).join(''))
          + (L.cur !== D().settings.currency ? `<div class="sp-sum bad">${esc(L.name)} uses ${esc(L.cur)}, you use ${esc(D().settings.currency)}. The number is not changed.</div>` : '')
          + balLine(mine(), was, cents(was + delta()))
          + (old.length ? `<button class="big-row" data-a="old"><i class="sh-t eq">✓</i><span>${old.length} older ${old.length > 1 ? 'ones' : 'one'} skipped<small>In your old entries</small></span><em>Show ›</em></button>` : '')
          + `<p class="add-h">${esc(L.name)}'s account</p><button class="big-row" data-a="who">${acc ? accBadge(Store.account(acc)) : shWho(L)}<span>${esc(mine())}<small>${acc ? ((Store.account(acc).shareIds || []).includes(L.id) ? 'Remembered' : 'The next links go here too') : 'New account'}</small></span><em>Change ›</em></button>`
          + spend.map(x => { const l = [...new Set([cat[x.i], ...usualCats('expense', 4)].filter(Boolean))].slice(0, 4); return `<p class="add-h">Category${spend.length > 1 ? ` · ${esc(x.e.note || plain(x.v))}` : ''}</p><div class="chip-row wrap">${l.map(id => `<button class="chip ${cat[x.i] === id ? 'sel' : ''}" data-cat="${x.i}" data-id="${esc(id)}">${esc(catLabel(id))}</button>`).join('')}<button class="chip ghost" data-cat="${x.i}">More ›</button></div>`; }).join('')
          + a.filter(x => x.whole).map(x => `<button class="big-row ${x.cut ? 'on' : ''}" data-cut="${x.i}"><i class="sh-t ${x.cut ? '' : 'off'}">${x.cut ? '✓' : ''}</i><span>Take it off my ${plain(paidOf(x.whole))} entry<small>Your spending there becomes ${plain(cents(x.whole.amount - x.v))}</small></span></button>`).join('')
          + (wAsk ? `<p class="add-h">${wAsk}</p><button class="big-row" data-a="wal">${wallet ? accBadge(Store.account(wallet)) : ''}<span>${wallet ? esc(accLabel(Store.account(wallet))) : 'Pick an account'}</span><em>Change ›</em></button>` : '')
          + (a.length ? `<div class="sp-sum">${[spend.length && `✓ Your spending: <b>${money(cents(-spend.reduce((s, x) => s + x.v, 0)))}</b>`, move.length && `✓ Not counted as ${move.every(x => x.v < 0) ? 'income' : move.every(x => x.v > 0) ? 'spending' : 'income or spending'}`].filter(Boolean).join('<br>') || '✓ Your spending gets smaller'}</div>` : '');
        const n = a.length, chg = items.some(x => x.st === 'chg' && x.on);
        const ob = box.querySelector('[data-a=old]'); if (ob) ob.onclick = () => { old.forEach(x => { x.st = 'new'; x.on = false; }); paint(); };
        ok.textContent = n > 1 ? `✓ Add ${n === 2 ? 'both' : 'all ' + n}` : n && !one ? `✓ Add ${plain(a[0].v)}` : n ? '✓ Add' : chg ? '✓ Update' : 'OK';
        $$('[data-i]', box).forEach(b => b.onclick = () => { const x = items[+b.dataset.i]; x.on = !x.on; paint(); });
        $$('[data-too]', box).forEach(b => b.onclick = () => { const x = items[+b.dataset.too]; x.st = 'new'; x.on = true; x.t = null; paint(); });
        $$('[data-cut]', box).forEach(b => b.onclick = () => { const x = items[+b.dataset.cut]; x.cut = !x.cut; paint(); });
        $$('[data-cat]', box).forEach(b => b.onclick = () => { const i = b.dataset.cat; if (b.dataset.id) { cat[i] = b.dataset.id; return paint(); } pickCategory('expense', (id) => { cat[i] = id; paint(); }, '', items[i].e.note); });
        box.querySelector('[data-a=who]').onclick = () => { const set = (id) => { close(); setTimeout(() => openShareAdd(link, id), 230); }; if (known) shFix(link, acc, set); else openShareWho(link, acc, set); };
        const w = box.querySelector('[data-a=wal]'); if (w) w.onclick = () => chooseAccount(wAsk, { cur: wallet, type: 'transfer', skip: acc }, (id) => { wallet = id; paint(); });
      };
      paint();
      const hv = el.querySelector('[data-a=have]'); if (hv) hv.onclick = () => { close(); setTimeout(() => openSharePick(L, main, acc, again), 230); };
      el.querySelector('[data-a=no]').onclick = () => { close(); render(); }; const op = el.querySelector('[data-a=open]'); if (op) op.onclick = () => shInApp(Share.pack(L));
      ok.onclick = async () => {
        const a = adds(), spend = a.filter(x => x.e.k === 's' && x.v < 0), move = a.filter(x => !spend.includes(x) && !(x.whole && x.cut));
        if (busy) return; if (spend.some(x => !cat[x.i])) return toast('Choose a category'); if (move.length && (!wallet || wallet === acc)) return toast('Pick an account');
        busy = true;
        if (move.length) localStorage.setItem('lastSettle', wallet);
        try { await commit(); } catch (err) { busy = false; console.error(err); return toast('Could not save: ' + err.message); }
        close();
      };
    } });
  }
  // "Added ✓" with Undo, then the totals when they are not the same
  function openShareDone(L, acc, o) {
    const next = () => { const a = Store.account(acc); if (!a) return; const me = cents((Store.balances()[acc] || 0) + lostOf(acc)), them = cents(-L.bal);   // money I gave up is still open in the friend's app
      if (L.at >= (a.shLast || 0) && L.cur === D().settings.currency && Math.abs(me - them) > 0.99 && !(a.shKeep != null && Math.abs(a.shKeep - (me - them)) < 0.99)) setTimeout(() => openShareDiff(L, acc, me, them), 260); };
    const did = o.n ? `${o.n} ${o.n > 1 ? 'entries' : 'entry'} added. Your old entries are the same.` : o.rep ? 'Your entry has the new amount now. No second entry.' : o.chg ? 'The amount is updated.' : 'Your entry stays the same. Nothing was added.';
    sheet(`<div class="sheet-body sh">${shHead(L, o.n ? 'Added ✓' : o.rep ? 'Replaced ✓' : o.chg ? 'Updated ✓' : 'Saved ✓', o.title)}${balLine(accLabel(Store.account(acc)), o.was, o.me)}<div class="sp-sum">${did}</div><button class="save-big" data-a="done">Done</button>
      <div class="sh-links"><button class="link-btn" data-a="undo">↶ Undo</button>${o.first ? '<button class="link-btn" data-a="see">See the entry</button>' : ''}</div></div>`, { onMount: (el, close) => {
      el.querySelector('[data-a=done]').onclick = () => { close(); next(); };
      el.querySelector('[data-a=undo]').onclick = async (e) => { e.target.disabled = true; await o.undo(); close(); render(); toast('Undone. Tap the link again if you need it'); };
      const s2 = el.querySelector('[data-a=see]'); if (s2) s2.onclick = () => { close(); setTimeout(() => { const t = D().txs.find(x => x.id === o.first); if (t) openEditor(t); }, 230); };
    } });
  }
  // everything from one link in one save. Answers a function that takes it all back (undo.added = the new ids)
  async function shSave(L, items, acc, wallet, cat, onAcc) {
    const d = D(), now = Date.now(), st = d.settings, copy = (o) => JSON.parse(JSON.stringify(o));
    const old = items.flatMap(x => [x.t, x.whole]).filter(Boolean).map(copy), accs = d.accounts.map(a => copy({ id: a.id, shareIds: a.shareIds, shLast: a.shLast })), skipWas = copy(st.shSkip || []);
    if (!acc) { acc = await shNewAcc(L.name); onAcc(acc); }
    for (const x of d.accounts) if (x.shareIds && x.id !== acc) x.shareIds = x.shareIds.filter(i => i !== L.id);
    const p = Store.account(acc); p.shareIds = [...new Set([...(p.shareIds || []), L.id])]; p.shLast = Math.max(p.shLast || 0, L.at);
    const skip = new Set(st.shSkip || []), add = [];
    for (const x of items) {
      const { e, v } = x, amt = Math.abs(v), sh = { sh: e.sh, shT: L.at };
      if (x.st === 'typed') Object.assign(x.t, sh, { mineSh: true });
      else if (x.st === 'rep') Object.assign(x.t, sh, { amount: amt, mineSh: true, utime: now });
      else if (x.st === 'chg' && x.on) Object.assign(x.t, { amount: amt, shT: L.at, utime: now });
      else if (x.st === 'new' && !x.on) skip.add(e.sh);
      else if (x.st === 'new') {
        skip.delete(e.sh); const base = { id: Store.uid(), date: e.date, time: e.date === today() ? now - x.i : new Date(e.date + 'T12:00').getTime(), ...sh };
        if (x.whole && x.cut) { const w = x.whole; Object.assign(w, { amount: cents(w.amount - amt), split: { how: 'amount' }, utime: now }); add.push({ ...base, date: w.date, time: w.time, type: 'transfer', amount: amt, accountId: w.accountId, toAccountId: acc, note: w.note || '', splitOf: w.id }); }
        else if (e.k === 's' && v < 0) add.push({ ...base, type: 'expense', amount: amt, accountId: acc, categoryId: cat[x.i], note: e.note, ...(catNw(cat[x.i]) ? { nw: catNw(cat[x.i]) } : {}) });
        else add.push({ ...base, type: 'transfer', amount: amt, accountId: v < 0 ? acc : wallet, toAccountId: v < 0 ? wallet : acc, note: e.k === 'b' ? 'Settled' : e.note });
      }
    }
    st.shSkip = [...skip].slice(-200);
    await Store.addTxs(add);
    if (add.length) [S.y, S.m] = monthOfDate(add[0].date);
    const undo = async () => {
      const ids = new Set(add.map(t => t.id)); d.txs = d.txs.filter(t => !ids.has(t.id));
      for (const o of old) { const t = d.txs.find(x => x.id === o.id); if (t) { Object.keys(t).forEach(k => delete t[k]); Object.assign(t, o, { utime: Date.now() }); } }
      for (const o of accs) { const a = Store.account(o.id); if (a) for (const k of ['shareIds', 'shLast']) if (o[k] === undefined) delete a[k]; else a[k] = o[k]; }
      d.accounts = d.accounts.filter(a => accs.some(o => o.id === a.id) || a.id !== acc || d.txs.some(t => t.accountId === acc || t.toAccountId === acc));   // an account made for this link
      st.shSkip = skipWas; await Store.save();
    };
    undo.added = add.map(t => t.id); return undo;
  }
  function openShareDiff(L, acc, me, them) {
    const say = (v) => Math.abs(v) < 0.005 ? 'Settled' : v > 0 ? `Owes you ${plain(v)}` : `You owe ${plain(v)}`;
    const n = shOwn(acc).length, who = L.name, old = new Date(L.at), day = isoDate(old) === today() ? '' : ` on ${dm(isoDate(old))}`; let use = true;
    sheet(`<div class="sheet-body sh">${shHead(L, 'Your totals are not the same', `You and ${who}`)}<div class="sp-card"><div class="sp-row"><b>Your app</b><em>${say(me)}</em></div><div class="sp-row"><b>${esc(who)}'s app${day}</b><em>${say(them)}</em></div></div>
      <p class="add-h">${n >= 5 ? `No need to check ${n} entries` : 'What should the app do?'}</p><div id="sd-l"></div><button class="save-big" data-a="ok"></button><div class="sh-links"><button class="link-btn" data-a="see">See my entries</button></div></div>`, { onMount: (el, close) => {
      const ok = el.querySelector('[data-a=ok]'), paint = () => { el.querySelector('#sd-l').innerHTML = [[true, `Use ${esc(who)}'s total`, `Adds one balance fix of ${plain(them - me)}. Not income or spending`], [false, 'Keep my total', 'Don\'t tell me again until it changes']].map(([k, t, sub]) => `<button class="big-row ${use === k ? 'on' : ''}" data-v="${k ? 1 : ''}"><span>${t}<small>${sub}</small></span>${use === k ? '<u>✓</u>' : ''}</button>`).join('');
        ok.textContent = use ? (Math.abs(them) < 0.005 ? '✓ Set to settled' : `✓ Use ${plain(them)}`) : 'Keep mine'; $$('[data-v]', el).forEach(b => b.onclick = () => { use = !!b.dataset.v; paint(); }); };
      paint(); let busy = false;
      ok.onclick = async () => { if (busy) return; busy = true;
        if (use) await Store.upsertTx({ type: 'adjust', amount: cents(them - me), accountId: acc, date: today(), time: Date.now(), note: `Same total as ${who}` }); else await Store.upsertAccount({ id: acc, shKeep: cents(me - them) });
        close(); render(); toast(use ? 'Your totals are the same now ✓' : 'OK. Your total stays'); };
      el.querySelector('[data-a=see]').onclick = () => { close(); setTimeout(() => openAccount(acc), 230); }; } });
  }

  function openRemind(id) {
    const a = Store.account(id), cur = friendDays(a);
    sheet(`<div class="sheet-body settle"><h3>🔔 Remind me about ${esc(accLabel(a))}</h3><p class="muted small">Under the bell, when money from a split stays open.</p>${[[7, 'After 1 week'], [14, 'After 2 weeks'], [30, 'After 1 month'], [0, 'Never']].map(([d, l]) => `<button class="big-row ${d === cur ? 'on' : ''}" data-d="${d}"><span>${l}</span>${d === cur ? '<u>✓</u>' : ''}</button>`).join('')}</div>`, { onMount: (el, close) => {
      $$('[data-d]', el).forEach(b => b.onclick = async () => { a.remind = +b.dataset.d; await Store.save(); close(); render(); toast('Saved'); });
    } });
  }
  function openFriends() {
    const bal = Store.balances(), l = friends().sort((a, b) => Math.abs(bal[b.id] || 0) - Math.abs(bal[a.id] || 0)), to = cents(l.reduce((s, a) => s + Math.max(0, bal[a.id] || 0), 0)), by = cents(l.reduce((s, a) => s + Math.max(0, -(bal[a.id] || 0)), 0));
    const row = (a) => { const v = cents(bal[a.id] || 0); return `<button class="big-row" data-fr="${esc(a.id)}">${accBadge(a)}<span>${esc(accLabel(a))}<small>${v > 0 ? 'owes you' : v < 0 ? 'you owe' : 'nothing open'}</small></span><b class="${v > 0 ? 'inc' : v < 0 ? 'exp' : 'muted'}">${v > 0 ? '+' : v < 0 ? '−' : ''}${v ? money(Math.abs(v), false) : 'settled ✓'}</b></button>`; };
    sheet(`<div class="same"><div class="add-top"><button class="add-x" data-a="back" aria-label="Back">‹</button><h3>🤝 Friends</h3><button class="chip" data-a="new">＋ New</button></div><div class="same-mid">
      <div class="fr-two"><div><small>They owe you</small><b class="inc">${money(to, false)}</b></div><div><small>You owe</small><b class="exp">${money(by, false)}</b></div></div>
      ${l.map(row).join('') || '<p class="empty-msg">No friends yet. Tap ＋ New, or split a payment.</p>'}
      <p class="muted small">This is not counted as spending or income.</p></div></div>`, { full: true, onMount: (el, close) => {
      el.querySelector('[data-a=back]').onclick = close;
      el.querySelector('[data-a=new]').onclick = async () => { const id = await newFriend(); if (!id) return; close(); render(); setTimeout(openFriends, 240); };
      $$('[data-fr]', el).forEach(b => b.onclick = () => { close(); setTimeout(() => openAccount(b.dataset.fr), 230); });
    } });
  }

  function txRow(t, extra = '') {
    const c = catInfo(t);
    const acc = Store.account(t.accountId);
    const paid = t.split && !extra ? paidOf(t) : t.amount; if (paid !== t.amount) extra = `<small>paid ${money(paid, false)}</small>`;
    const pj = pjOn() && S.page !== 'pj' && pjGet(pjOf(t));
    const meta = (pj ? `<b class="tx-pj">${esc(pj.name)}</b> · ` : '') + [t.split && '👥 ' + splitNames(t), c.sub, t.type !== 'transfer' && acc && !(t.split && t.split.by) ? accLabel(acc) : '', t.note, t.shop, t.fx, (t.tags || []).map(g => '#' + g).join(' ')].filter(Boolean).map(esc).join(' · ');
    const sign = t.type === 'income' ? '+' : t.type === 'expense' ? '−' : t.type === 'adjust' ? (t.amount >= 0 ? '+' : '−') : '';
    return `<button class="tx" data-tx="${esc(t.id)}">
      ${txIcon(t, c)}
      <span class="tx-main"><span class="tx-title">${esc(c.title)}</span><span class="tx-meta">${meta || '&nbsp;'}</span></span>
      <span class="tx-amt ${amtClass(t)}">${sign}${money(Math.abs(t.amount), false)}${extra}</span></button>`;
  }
  function bindTxRows(root) { $$('[data-tx]', root).forEach(b => b.onclick = () => openEditor(D().txs.find(t => t.id === b.dataset.tx))); }

  function dayGroups(list, sum) {   // sum = the entries that count in the day's total
    const by = new Map();
    for (const t of list) { if (!by.has(t.date)) by.set(t.date, []); by.get(t.date).push(t); }
    let html = '';
    for (const [date, ts] of by) {
      const tt = totals(sum ? ts.filter(t => sum.has(t)) : ts);
      html += `<section class="day" id="day-${date}"><header class="day-h"><span>${esc(dayLabel(date))}</span>
        <span class="day-tot">${tt.inc ? `<span class="inc">+${short(tt.inc)}</span>` : ''}${tt.exp ? `<span class="exp">−${short(tt.exp)}</span>` : ''}</span></header>
        ${ts.map(t => txRow(t)).join('')}</section>`;
    }
    return html;
  }

  // ---------- FILTER ----------
  const F = { types: [], cats: [], accs: [], nw: [], tags: [], shops: [], pjs: [], min: '', max: '', period: 'month' };
  const filterCount = () => F.types.length + F.cats.length + F.accs.length + F.nw.length + F.tags.length + F.shops.length + F.pjs.length + (F.min !== '' ? 1 : 0) + (F.max !== '' ? 1 : 0) + (F.period !== 'month' ? 1 : 0);
  const filterOn = () => filterCount() > 0;
  function inFilterPeriod(t) {
    return F.period === 'all' ? true : F.period === 'year' ? inPeriod(t, S.y, null) : inPeriod(t, S.y, S.m);
  }
  function matchFilter(t) {
    if (F.types.length && !F.types.includes(t.type)) return false;
    if (F.cats.length) { const top = t.categoryId && Store.topCategory(t.categoryId); if (!top || !F.cats.includes(top.id)) return false; }
    if (F.pjs.length && !F.pjs.includes(pjOf(t))) return false;
    if (F.accs.length && !F.accs.includes(t.accountId) && !F.accs.includes(t.toAccountId)) return false;
    if (F.nw.length) { if (t.type !== 'expense') return false; if (!F.nw.includes(nwOf(t) || 'none')) return false; }
    if (F.shops.length) { const s = shopFor(t); if (!s || !F.shops.includes(s.k)) return false; }
    if (F.tags.length && !(t.tags || []).some(g => F.tags.includes(g))) return false;
    const a = Math.abs(t.amount);
    if (F.min !== '' && a < +F.min) return false;
    if (F.max !== '' && a > +F.max) return false;
    return true;
  }
  const shopTitle = (k) => (SHOPS.find(s => s[1] === k) || [])[2] || (shopList(1).find(s => s[0] === k) || [])[1] || k;
  function filterChips() {
    const chips = [];
    const nm = (c) => c ? splitEmoji(c.name).label : '?';
    F.types.forEach(v => chips.push(['types', v, v[0].toUpperCase() + v.slice(1)]));
    F.nw.forEach(v => chips.push(['nw', v, v === 'need' ? '✅ Need' : v === 'want' ? '🎈 Want' : 'Not set']));
    F.cats.forEach(v => chips.push(['cats', v, nm(Store.category(v))]));
    F.accs.forEach(v => chips.push(['accs', v, Store.account(v) ? accLabel(Store.account(v)) : '?']));
    F.pjs.forEach(v => chips.push(['pjs', v, (pjGet(v) || { name: '?' }).name]));
    F.shops.forEach(v => chips.push(['shops', v, '🛍️ ' + shopTitle(v)]));
    F.tags.forEach(v => chips.push(['tags', v, '#' + v]));
    if (F.min !== '') chips.push(['min', '', '≥ ' + money(+F.min, false)]);
    if (F.max !== '') chips.push(['max', '', '≤ ' + money(+F.max, false)]);
    if (F.period !== 'month') chips.push(['period', '', F.period === 'all' ? 'All time' : 'Whole ' + S.y]);
    return `<div class="chip-row filter-chips">${chips.map(([k, v, l]) => `<button class="chip fchip" data-fk="${k}" data-fv="${esc(v)}">${esc(l)} ✕</button>`).join('')}
      <button class="chip ghost" id="f-clear">Clear all</button></div>`;
  }
  function openFilter() {
    const d = D();
    const draft = JSON.parse(JSON.stringify(F));
    const toggle = (arr, v) => { const i = arr.indexOf(v); if (i >= 0) arr.splice(i, 1); else arr.push(v); };
    sheet(`<div class="sheet-body filter-sheet"><div class="fs-head"><h3>Filter</h3><button class="link-btn" id="fs-reset">Reset</button></div>
      <div id="fs-body"></div></div>
      <div class="ed-foot"><button class="save-big" id="fs-apply">Show results</button></div>`, { full: true, onMount: (el, close) => {
        const body = el.querySelector('#fs-body');
        const count = () => d.txs.filter(t => (draft.period === 'all' || (draft.period === 'year' ? inPeriod(t, S.y, null) : inPeriod(t, S.y, S.m))) && (() => {
          const save = { ...F }; Object.assign(F, draft); const r = matchFilter(t); Object.assign(F, save); return r; })()).length;
        const chip = (group, v, label) => `<button class="chip ${draft[group].includes(v) ? 'sel' : ''}" data-g="${group}" data-v="${esc(v)}">${label}</button>`;
        const shops = shopList(1); let allShops = false;
        const paint = () => {
          const few = allShops ? shops.slice(0, 60) : shops.filter((s, i) => i < 10 || draft.shops.includes(s[0]));
          for (const k of draft.shops) if (!few.some(s => s[0] === k)) few.push([k, shopTitle(k), 0]);
          const types = draft.types.length ? draft.types : ['expense', 'income'];
          const cats = d.categories.filter(c => !c.parentId && (!c.deleted && !c.pj || draft.cats.includes(c.id)) && types.includes(c.type)).sort((a, b) => a.type.localeCompare(b.type) || a.order - b.order);
          const accs = d.accounts.filter(a => !a.hidden).sort((a, b) => a.order - b.order);
          body.innerHTML = `
            <label class="lbl">Period</label><div class="chip-row">
              ${[['month', `${MONTHS[S.m]} ${S.y}`], ['year', `${S.y}`], ['all', 'All time']].map(([v, l]) => `<button class="chip ${draft.period === v ? 'sel' : ''}" data-p="${v}">${l}</button>`).join('')}</div>
            <label class="lbl">Type</label><div class="chip-row wrap">${chip('types', 'expense', 'Expense')}${chip('types', 'income', 'Income')}${chip('types', 'transfer', 'Transfer')}</div>
            <label class="lbl">Need or Want</label><div class="chip-row wrap">${chip('nw', 'need', '✅ Need')}${chip('nw', 'want', '🎈 Want')}${chip('nw', 'none', 'Not set')}</div>
            ${allTags().length ? `<label class="lbl">Tag</label><div class="chip-row wrap">${allTags().map(g => chip('tags', g, '#' + esc(g))).join('')}</div>` : ''}
            ${few.length ? `<label class="lbl">Shop or note</label><div class="chip-row wrap">${few.map(s => chip('shops', s[0], esc(s[1]))).join('')}${!allShops && shops.length > few.length ? '<button class="chip ghost" data-moreshops>More ▾</button>' : ''}</div>` : ''}
            ${pjOn() && pjAll().length ? `<label class="lbl">Project</label><div class="chip-row wrap">${pjAll().map(p => chip('pjs', p.id, esc(p.name))).join('')}</div>` : ''}
            <label class="lbl">Category</label><div class="chip-row wrap">${cats.map(c => { const s = splitEmoji(c.name); return chip('cats', c.id, `<span class="chip-ic">${s.emoji || Icons.emoji(Icons.forName(c.name, c.type))}</span>${esc(s.label)}`); }).join('')}</div>
            <label class="lbl">Account</label><div class="chip-row wrap">${accs.map(a => chip('accs', a.id, accName(a))).join('')}</div>
            <label class="lbl">Amount</label><div class="amt-range">
              <input class="input" id="fs-min" inputmode="decimal" placeholder="Min" value="${esc(draft.min)}"><span>to</span>
              <input class="input" id="fs-max" inputmode="decimal" placeholder="Max" value="${esc(draft.max)}"></div>`;
          $$('[data-g]', body).forEach(b => b.onclick = () => { toggle(draft[b.dataset.g], b.dataset.v); paint(); });
          const ms = body.querySelector('[data-moreshops]'); if (ms) ms.onclick = () => { allShops = true; paint(); };
          $$('[data-p]', body).forEach(b => b.onclick = () => { draft.period = b.dataset.p; paint(); });
          const num = (v) => { const n = parseFloat(String(v).replace(/,/g, '')); return n >= 0 ? String(n) : ''; };
          body.querySelector('#fs-min').onchange = (e) => { draft.min = num(e.target.value); paintCount(); };
          body.querySelector('#fs-max').onchange = (e) => { draft.max = num(e.target.value); paintCount(); };
          paintCount();
        };
        const paintCount = () => { el.querySelector('#fs-apply').textContent = `Show ${count()} transactions`; };
        el.querySelector('#fs-reset').onclick = () => { Object.assign(draft, { types: [], cats: [], accs: [], nw: [], tags: [], shops: [], pjs: [], min: '', max: '', period: 'month' }); paint(); };
        el.querySelector('#fs-apply').onclick = () => {
          const num = (v) => { const n = parseFloat(String(v).replace(/,/g, '')); return n >= 0 ? String(n) : ''; };
          draft.min = num(body.querySelector('#fs-min').value); draft.max = num(body.querySelector('#fs-max').value);
          Object.assign(F, draft); S.homeMode = 'list'; close(); render();
        };
        paint();
      } });
  }

  // ---------- BANK SMS → transaction ----------
  // shop name from a card (POS) SMS → category: first what you picked last time for that shop, else common Sri Lankan shops
  // each shop type has words to look for in YOUR category names, best match first
  const SHOP_RULES = [
    [/pick\s*me\s*food|uber\s*eats|food\s*delivery/i, /deliver/, /eating out|restaurant|dining/, /^food/],
    [/pick\s*me|uber|kangaroo|taxi|\btuk\b|cab\b/i, /taxi|\bcabs?\b|\brides?\b/, /transport|travel/],
    [/fuel|filling|ceypetco|\bioc\b|petrol|sinopec|shed\b/i, /fuel|petrol/, /transport|vehicle|\bcar\b/],
    [/keells|cargills|arpico|glomark|\bspar\b|food\s*city|super\s*market|supermarket/i, /grocer|supermarket/, /food \(home\)/, /^food/, /household|home/],
    [/dialog|mobitel|airtel|hutch|\bslt\b/i, /reload/, /internet|phone|mobile/, /communication/, /\bbills?\b|utilit/],
    [/hospital|asiri|nawaloka|durdans|hemas|channel/i, /hospital/, /doctor/, /health|medical/],
    [/pharm|osu\s*sala|healthguard|medic/i, /medicine|pharma/, /health|medical/],
    [/facebk|facebook\s*ads?\b|google\s*ads\b/i, /advert|marketing|\bads\b/, /business|side hustle|freelance/],
    [/openai|chatgpt|claude|anthropic|suno|midjourney|elevenlabs|higgsfield/i, /\bai\b/, /subscription|software/],
    [/netflix|spotify|google|apple|youtube|canva|icloud/i, /streaming/, /subscription/, /entertain|\bfun\b/],
    [/kfc|pizza|mcdonald|burger|domino|cafe|caf\u00e9|restaurant|bakery|hotel|java lounge|barista/i, /restaurant/, /eating out|dining/, /^food/],
    [/daraz|amazon|aliexpress|temu|shein|odel|nolimit|fashion bug|cool planet/i, /shopping/, /cloth|apparel/],
  ];
  // the subcategory you nearly always pick there (6 of 10 times or more)
  function usualSub(top) {
    const n = new Map(); let all = 0;
    for (const t of D().txs) { const c = t.categoryId && Store.category(t.categoryId); if (!c || (c.id !== top.id && c.parentId !== top.id)) continue; all++; if (c.parentId && !c.deleted) n.set(c.id, (n.get(c.id) || 0) + 1); }
    const best = [...n.entries()].sort((a, b) => b[1] - a[1])[0];
    return best && best[1] >= 5 && best[1] / all >= 0.6 ? best[0] : top.id;
  }
  const shopKey = (n) => String(n || '').toLowerCase().replace(/[^a-z0-9]/g, '');
  // a template can send a shop to different places by day and time: 'work' = a weekday, going to or from work (or lunch), else 'free'
  function slotOf(on, date, hm) {
    const d = parseDate(date || today()).getDay(), week = d > 0 && d < 6, h = hm ? +String(hm).split(':')[0] : null;
    return week && (on === 'lunch' ? h != null && h >= 11 && h < 15 : h == null || (h >= 5 && h < 20)) ? 'work' : 'free';
  }
  const tplRule = (shop) => { const l = D().settings.tpl || []; for (const t of TEMPLATES) if (t.id !== 'basic' && l.includes(t.id)) { const r = t.sms.find(([re]) => re.test(shop)); if (r) return r[1]; } return null; };
  // a category by the name it had in the template (it may have another name now)
  const catByKey = (key) => { const k = key.toLowerCase(), live = D().categories.filter(c => c.type === 'expense' && !c.deleted && !c.pj && (!c.parentId || !(Store.category(c.parentId) || { deleted: true }).deleted)), is = (f) => live.find(c => String(f(c) || '').toLowerCase() === k); const c = is(c => c.tk) || is(c => splitEmoji(c.name).label.trim()); return c ? c.id : null; };
  const hmOf = (t) => { const w = new Date(t.time || 0); return isoDate(w) === t.date ? pad(w.getHours()) + ':' + pad(w.getMinutes()) : null; };
  // the template is not sure (a weekend ride): the choices to show
  function askCats(shop, date, hm) {
    const r = shop && tplRule(shop); if (!r) return [];
    const v = r.on ? r[slotOf(r.on, date, hm)] : r; return Array.isArray(v) ? v.map(catByKey).filter(Boolean) : [];
  }
  // ref = the phone number a reload was for: what you chose for that number wins, and a choice for another number does not count
  function guessCategory(shop, date, hm, ref) {
    if (!shop) return null;
    const last = ref && D().txs.filter(t => t.type === 'expense' && t.ref === ref && t.categoryId).sort(sortTx)[0], lc = last && Store.category(last.categoryId); if (lc && !lc.deleted && pjLive(lc)) return lc.id;
    const k = shopKey(shop), d = D(), r = tplRule(shop), slot = r && r.on ? slotOf(r.on, date, hm) : '';
    if (k.length >= 3) {
      const past = d.txs.filter(t => t.type === 'expense' && t.categoryId && !t.ref && shopKey(shopText(t)) === k && pjLive(Store.category(t.categoryId)) && (!slot || slotOf(r.on, t.date, hmOf(t)) === slot)).sort(sortTx)[0];
      if (past && Store.category(past.categoryId) && !Store.category(past.categoryId).deleted) return past.categoryId;
    }
    if (r) { const v = slot ? r[slot] : r; if (Array.isArray(v)) { if (askCats(shop, date, hm).length > 1) return null; } else { const c = catByKey(v); if (c) return c; } }
    const live = (c) => c && !c.deleted, cats = d.categories.filter(c => live(c) && !c.pj && c.type === 'expense' && (!c.parentId || live(Store.category(c.parentId))));
    const label = (c) => splitEmoji(c.name).label.toLowerCase().trim();
    const rule = SHOP_RULES.find(([re]) => re.test(shop)); if (!rule) return null;
    for (const w of rule.slice(1)) {
      const top = cats.find(c => !c.parentId && w.test(label(c))); if (top) return usualSub(top);
      const sub = cats.find(c => c.parentId && w.test(label(c))); if (sub) return sub.id;
    }
    return null;
  }
  // where this shop went before, most used first: [[categoryId, how many times]]
  function shopHistory(note, type) {
    const k = shopKey(shopOf(note)); if (k.length < 3) return [];
    const n = new Map(), live = (c) => c && !c.deleted;
    for (const t of D().txs) if (t.type === type && t.categoryId && shopKey(shopText(t)) === k) {
      const c = Store.category(t.categoryId);
      if (live(c) && pjLive(c) && (!c.parentId || live(Store.category(c.parentId)))) n.set(c.id, (n.get(c.id) || 0) + 1);
    }
    return [...n].sort((a, b) => b[1] - a[1]);
  }
  const cardsOf = (a) => String(a.cardNo || '').match(/\d{4}/g) || [];
  // your account in this SMS. Several at that bank: by its digits, else the one you picked before, else ask once (ask = { key, ids })
  function ownAccount(r, text) {
    const accs = D().accounts, tail = Sms.ownTail(text), name = Sms.bankName(r.sourceBank);
    const hit = (r.card && accs.find(a => !a.hidden && cardsOf(a).includes(r.card))) || Sms.accountByNumber(text, 'from', accs); if (hit) return { acc: hit };
    const all = Sms.accountsFor(r.sourceBank, accs.filter(a => !isPerson(a))); if (!all.length) return { name };
    const key = (name || r.sourceBank) + '|' + (r.card || tail), was = Store.account((D().settings.smsAcc || {})[key]);
    if (was && !was.hidden) return { acc: was };
    const no = (a) => String(a.acctNo || '').replace(/\D/g, '');
    const left = !r.card && tail.length >= 3 ? all.filter(a => no(a).length < 3) : all;   // the others have another number
    if (!left.length) return { name: name ? `${name} ••${tail.slice(-4)}` : '' };
    return left.length === 1 ? { acc: left[0] } : { ask: { key, ids: left.map(a => a.id) } };
  }
  // you picked the account for an SMS: next time it is known
  function ownLearn(draft, id) {
    const a = Store.account(id), tail = draft.accAsk && draft.accAsk.key.split('|').pop(); if (!draft.accAsk || !a) return;
    D().settings.smsAcc = Object.assign({}, D().settings.smsAcc, { [draft.accAsk.key]: id });
    if (!draft.cardNo && tail.length >= 3 && !a.acctNo) { a.acctNo = tail; a.utime = Date.now(); }
  }
  const lastPurse = () => (D().settings.smsMap || {}).ATM;   // the cash account of your last ATM withdrawal
  const noBank = () => (localStorage.getItem('noBank') || '').split('|');
  function smsToDraft(text, fallbackDate, sender) {
    const r = Sms.parse(text, sender); if (!r) return null;
    const accs = D().accounts;
    const own = ownAccount(r, text), from = own.acc;
    const draft = { type: r.type, amount: r.amount, date: r.date || fallbackDate || today(), note: r.note || '', fee: r.fee || 0 };
    if (from) draft.accountId = from.id;
    else if (own.ask) { draft.accAsk = own.ask; draft.banner = `📩 You have more than one ${Sms.bankName(r.sourceBank) || 'account'} account. Pick which one this was. I'll remember it.`; }
    else draft.newBank = own.name;   // we know the bank, but it is not one of your accounts yet
    if (r.type === 'expense' && r.note) { draft.tm = r.time; if (r.ref) draft.ref = r.ref; const c = guessCategory(r.note, draft.date, r.time, r.ref); if (c) draft.categoryId = c; }
    if (r.type === 'income' && /^(ceft|slips|tfr|transfer|lpay)$/i.test(draft.note)) draft.note = '';   // the bank's word for a transfer, not a name
    if (r.card) draft.cardNo = r.card;
    if (r.debitOnly) draft.debitOnly = true;
    if (r.paid) draft.paid = true;
    if (r.maybeCash && !draft.banner) draft.banner = '📩 Card payment from your bank SMS. Pick a category, then Save. If it was cash from an ATM, tap Transfer and pick your cash account in "To".';
    if (r.fx) {   // paid in dollars: you type the rupees
      draft.fx = r.fx; draft.note = `${r.note} · ${r.fx}`;
      draft.banner = `💵 ${r.note} took ${r.fx}. Check the rupee amount in your bank app, type it here, then Save.`;
    }
    const otherAtm = r.atmAt && Sms.bankName(r.atmAt) && Sms.bankName(r.atmAt) !== Sms.bankName(r.sourceBank);
    // cash put into your bank at a machine: from your cash account. Not sure which account it is: stays "money in"
    const purse = r.cashIn && from && (accs.find(a => !a.hidden && !isPerson(a) && !isSavings(a) && a.id === lastPurse()) || accs.find(a => !a.hidden && !isPerson(a) && !isSavings(a) && /\bcash\b/i.test(a.name) && !Sms.bankBadge(a.name)));
    if (purse) {
      Object.assign(draft, { type: 'transfer', accountId: purse.id, toAccountId: from.id, cashIn: true, feeKnown: true, banner: `💵 Cash you put into ${accLabel(from)}. If someone else put it in, tap Income. Then Save.` });
    } else if (r.atm) {
      // cash withdrawal: into the cash account you picked last time, else the everyday cash one (not "Cash saving")
      const map = D().settings.smsMap || {}, grp = (a) => (D().groups.find(g => g.id === a.groupId) || {}).name || '';
      const cash = accs.filter(a => !a.hidden && !a.person && !isSavings(a) && !/sav/i.test(a.name) && (!from || a.id !== from.id));
      if (!from && !draft.newBank) {   // bank not recognised: the only bank-like account, never a cash one
        const banks = accs.filter(a => !a.hidden && !a.person && !isSavings(a) && !/\b(cash|wallet|sav)/i.test(grp(a) + ' ' + a.name));
        const b = banks.find(a => /bank/i.test(a.name)) || banks[0];
        if (b) { draft.accountId = b.id; }
      }
      const last = map.ATM && cash.find(a => a.id === map.ATM);
      const to = last || cash.find(a => /\bcash\b/i.test(a.name)) || cash.find(a => /\b(cash|wallet)\b/i.test(grp(a) + ' ' + a.name));
      if (to) draft.toAccountId = to.id;
      draft.toNo = 'ATM'; draft.feeKnown = !otherAtm;
      draft.banner = '🏧 Cash withdrawal from your bank SMS' + (r.fee ? ` (bank charge Rs ${r.fee})` : '') + (!draft.accountId ? '. Pick your bank in "From" (add it in Accounts if it is missing), then Save.' : to ? '. Check it, tap Save.' : '. Pick your cash account in "To", then Save.') + (otherAtm ? ` This was a ${Sms.bankName(r.atmAt)} machine: if your bank took a fee, type it in Transfer fee.` : '');
    } else if (r.type === 'transfer') {
      // the account number it went to: a number you used before → that account (your own savings account, or a person you lend to)
      const no = Sms.toNumber(text), map = D().settings.smsMap || {};
      const known = no && map[no] && Store.account(map[no]), toAll = Sms.accountsFor(r.toBank, accs.filter(a => !isPerson(a) && a !== from));
      const to = known || Sms.accountByNumber(text, 'to', accs) || (!no && toAll.length === 1 ? toAll[0] : null);
      if (to) draft.toAccountId = to.id; else if (toAll.length > 1) draft.toAsk = true;   // more than one at that bank: you pick
      if (no) { draft.toNo = no; if (!to) draft.banner = `📩 Transfer to ${r.toBank ? r.toBank + ' ' : ''}account ${no}. Pick where it went in "To" (your own account, or a person if you lent it). I'll remember this number next time.`; }
      if (r.debitOnly) draft.banner = '📩 Bank transfer from your bank SMS. Pick where it went in "To"' + (r.amount > 25 ? ' (the amount may include a Rs 25 fee)' : '') + ', then Save.';
    }
    draft.dupe = draft.cashIn ? D().txs.some(t => t.date === draft.date && Math.abs(t.amount - r.amount) < 0.01 && (t.toAccountId === from.id || (t.type === 'income' && t.accountId === from.id)))
      : D().txs.some(t => t.date === draft.date && Math.abs(paidOf(t) - r.amount) < 0.01 && (!from || t.accountId === from.id) && t.type === r.type)
      // the "debited Rs. 16025 (LPAY TFR)" SMS of a transfer you already added from the "Fund transfer" SMS
      || (r.debitOnly && D().txs.some(t => t.type === 'transfer' && t.date === draft.date && (!from || t.accountId === from.id) && r.amount - t.amount >= 0 && r.amount - t.amount <= 500));
    // a card payment you typed in yourself, maybe a few days off or rounded
    if (r.card && r.type === 'expense' && !draft.dupe) draft.dupe = D().txs.some(t => t.type === 'expense' && Math.abs(dayGap(t.date, draft.date)) <= 5 && (!from || t.accountId === from.id)
      && (r.fx ? t.date === draft.date && t.note === draft.note : Math.abs(paidOf(t) - r.amount) < 1));
    if (r.fx && draft.dupe) draft.banner = `💵 ${r.note} ${r.fx} · looks already added! You can close this.`;
    if ((r.maybeCash || draft.cashIn) && draft.dupe) draft.banner = '📩 This looks already added! You can close this.';
    if (r.atm && draft.dupe) draft.banner = '🏧 Cash withdrawal · looks already added! You can close this.';
    if (r.debitOnly && draft.dupe) draft.banner = '📩 This is the bank\'s "debited" SMS for a transfer you already added (amount + fee). You can close this.';
    if (draft.ref && !draft.dupe && !draft.banner) draft.banner = `📱 For number ••${draft.ref.slice(-4)}. Pick a category. I'll use it for this number next time.`;
    return draft;
  }
  // first SMS from this bank: offer to make the account, then fill the entry again
  async function askBank(text, draft, day, sender) {
    const name = draft && draft.newBank; if (!name) return draft;
    const no = localStorage.getItem('noBank') || '';
    if (noBank().includes(name)) return draft;
    const tail = Sms.ownTail(text), card = Sms.cardNumber(text);
    if (!await UI.confirm(`Add ${name} to your accounts?`, `This SMS is from ${name}${/••/.test(name) ? '' : card ? ` (card ••${card})` : tail ? ` (account ••${tail})` : ''}, and you don't have that account in the app yet.`, 'Add account')) {
      localStorage.setItem('noBank', no + '|' + name); return draft;
    }
    const d = D(), g = d.groups.find(x => /bank/i.test(x.name)) || d.groups.find(x => /account/i.test(x.name)) || d.groups[0];
    await Store.upsertAccount({ name, groupId: g && g.id, hidden: false, acctNo: card ? '' : tail, cardNo: card });
    render();
    return Object.assign(smsToDraft(text, day, sender), draft.onSaved ? { onSaved: draft.onSaved } : {});
  }
  async function fromSms(prefill) {
    await Store.ready;   // the accounts must be there first
    let text = prefill || '';
    if (!text) { try { text = await Promise.race([navigator.clipboard.readText(), new Promise(r => setTimeout(() => r(''), 2500))]) || ''; } catch (e) { text = ''; } }
    const refused = () => toast('That card payment was declined, so there is nothing to add');
    const back = () => toast('That payment was cancelled, so there is nothing to add');
    if (prefill && Sms.declined(text)) return refused();
    if (prefill && Sms.cancelled(text)) return back();
    let draft = text && smsToDraft(text);
    if (!draft) {
      text = await UI.prompt('Paste bank SMS', '', 'Long-press the SMS → Copy, then paste here');
      if (!text) return;
      if (Sms.declined(text)) return refused();
      if (Sms.cancelled(text)) return back();
      draft = smsToDraft(text);
      if (!draft) { toast("Couldn't read an amount from that message"); return; }
    }
    draft = await askBank(text, draft);
    if (noteBal(text)) Store.save();
    const x = smsList([{ id: 'paste' + Date.now(), from: '', body: text, date: Date.now() }])[0], edit = () => setTimeout(() => openEditor(null, null, null, draft), 260);
    if (x && x.same) return setTimeout(() => openSame(x, (r) => { if (r === 'merged') return render(); if (draft.dupe) { draft.dupe = false; if (/already added/.test(draft.banner || '')) delete draft.banner; } edit(); }), 260);
    edit();
  }


  // ---------- BANK SMS INBOX (Android app, install-it-yourself version only) ----------
  // Reads new bank SMS on this phone and offers them as ready-made entries. Nothing is added until you tap Save.
  function smsSt() {
    try { return Object.assign({ on: false, since: 0, done: [] }, JSON.parse(localStorage.getItem('smsInbox') || '{}')); }
    catch (e) { return { on: false, since: 0, done: [] }; }
  }
  const smsSave = (st) => { st.done = st.done.slice(-5000); localStorage.setItem('smsInbox', JSON.stringify(st)); };
  let smsNew = [], smsRaw = [], smsCan = [];   // smsCan = cancelled payments that are still in the app
  // turn the bank SMS into entries. Done again each time the list opens, because accounts change after a restore or sync
  function smsBuild() {
    const done = smsSt().done;
    smsNew = smsList(smsRaw.filter(m => !done.includes(m.id)), smsRaw);
    smsCan = smsRaw.some(m => Sms.cancelled(m.body)) ? smsList(smsRaw).filter(x => x.cancel && x.hit) : [];
    let b = false; for (const m of [...smsRaw].reverse()) b = noteBal(m.body, m.date, m.from) || b;   // oldest first
    if (b) Store.save();
  }
  // can the phone show our notifications, and does it tell the app when an SMS arrives? (Xiaomi and others stop apps in the background)
  let smsPhone = null;
  async function smsHealth() {
    if (!Native.info.sms || !Native.info.smsAllowed) { smsPhone = null; return; }
    try {
      const h = await Native.smsHealth(); let since = +localStorage.getItem('smsWatch') || 0;
      if (!since) { since = Date.now(); localStorage.setItem('smsWatch', since); }
      h.missed = (await Native.readSms(Math.max(since, h.seen) + 6e4, 1)).length > 0;   // an SMS came, and the phone did not tell us
      smsPhone = h;
    } catch (e) { smsPhone = null; }
  }
  const smsBlocked = () => !!smsPhone && (!smsPhone.notif || smsPhone.missed) && Date.now() - (+localStorage.getItem('smsHelpHide') || 0) > 7 * 864e5;
  const xiaomi = () => /xiaomi|redmi|poco/i.test((smsPhone || {}).maker || '');
  function openSmsHelp() {
    sheet('<div class="sheet-body"><h3>🔔 Bank SMS check</h3><div id="sh"><p class="muted">Checking…</p></div></div>', { onMount: (el) => {
      const box = el.querySelector('#sh'), when = (t) => esc(dayLabel(isoDate(new Date(t)))) + ', ' + time12(`${String(new Date(t).getHours()).padStart(2, '0')}:${String(new Date(t).getMinutes()).padStart(2, '0')}`);
      const paint = async () => {
        await smsHealth(); const h = smsPhone, on = smsSt().on; if (!h) { box.innerHTML = '<p class="muted">First allow SMS: More → Scan messages.</p>'; return; }
        let l = []; try { l = await Native.readSms(Date.now() - 30 * 864e5, 10000); } catch (e) {}
        const by = new Map(); for (const m of l) if (Sms.bankName(m.from)) { const b = by.get(m.from) || { n: 0, at: 0 }; b.n++; b.at = Math.max(b.at, m.date); by.set(m.from, b); }
        const row = (ok, t, s, btn) => `<div class="sh-row"><i>${ok ? '✅' : '⚠️'}</i><span><b>${t}</b><small>${s}</small></span>${btn || ''}</div>`;
        box.innerHTML = row(h.notif, 'Notifications', h.notif ? 'Allowed' : 'Off, so no bank SMS can show', h.notif ? '' : '<button class="btn" data-sh="notif">Turn on</button>')
          + row(on, 'New bank SMS under the 🔔', on ? 'On' : 'Off', on ? '' : '<button class="btn" data-sh="on">Turn on</button>')
          + row(!h.missed, 'Your phone tells the app about a new SMS', h.missed ? 'No. An SMS came, but the phone did not tell the app' : h.seen ? 'Yes. Last one: ' + when(h.seen) : 'No new SMS since this update yet. Look here again after the next one')
          + row(by.size > 0, 'Bank messages the app can see (30 days)', [...by].sort((a, b) => b[1].at - a[1].at).map(([f, b]) => `${esc(f)}: ${b.n}, last ${when(b.at)}`).join('<br>') || 'None')
          + '<p class="muted small">Is a newer bank SMS in your Messages app than the last one here? Then your phone hides it from the app.</p>'
          + (xiaomi() ? `<div class="sh-fix"><b>On Xiaomi, Redmi and POCO phones</b><p>An update can turn these off again.</p>
              <p><b>1.</b> Turn on <b>Autostart</b> for this app. Then new SMS can show when the app is closed.</p><button class="btn block" data-sh="autostart">Open Autostart</button>
              <p><b>2.</b> Open <b>Other permissions</b> and allow everything about <b>SMS</b>, also <b>Notification SMS</b> or <b>Service SMS</b> if you see it. Bank messages can be in that group.</p><button class="btn block" data-sh="perms">Open permissions</button></div>`
            : '<button class="btn block" data-sh="app">Open the app settings of your phone</button><p class="muted small">There, allow SMS and Notifications, and set Battery to "Unrestricted".</p>');
        $$('[data-sh]', box).forEach(b => b.onclick = async () => {
          const k = b.dataset.sh;
          if (k === 'on') { const s = smsSt(); s.on = true; if (!s.since) s.since = Date.now() - 7 * 864e5; smsSave(s); await checkSms(); return paint(); }
          if (k === 'notif') { const p = await Native.notifState(true).catch(() => ''); await smsHealth(); if (p === 'granted' && smsPhone && smsPhone.notif) { render(); return paint(); } }
          Native.openPhone(k).catch(() => toast('Open it in your phone Settings → Apps'));
        });
      };
      paint(); const again = () => { if (document.body.contains(box)) { if (!document.hidden) paint(); } else document.removeEventListener('visibilitychange', again); }; document.addEventListener('visibilitychange', again);
    } });
  }
  async function checkSms() {
    await Native.ready; await smsHealth();
    const st = smsSt();
    if (!Native.info.sms || !st.on || !Native.info.smsAllowed) { smsNew = []; smsRaw = []; smsCan = []; return; }
    try {
      smsRaw = await Native.readSms(st.since);
      await Store.ready;
      smsBuild();
    } catch (e) { smsNew = []; smsCan = []; }
    if (S.tab === 'trans' && !document.querySelector('.sheet-wrap.open')) render();
  }
  // one transfer → 2 SMS (the transfer + the debit with the fee). Keep one entry: amount from the first, fee = the difference.
  function smsPairs(list) {
    const out = [], used = new Set();
    list.forEach((x) => {
      if (used.has(x.id) || x.draft.type !== 'transfer' || x.draft.banner && /Bank transfer from/.test(x.draft.banner)) return;
      const deb = list.find(y => !used.has(y.id) && y !== x && /debited/i.test(y.body) && /\b(tfr|transfer)\b/i.test(y.body)
        && Math.abs(y.at - x.at) < 15 * 60000 && y.draft.amount >= x.draft.amount && y.draft.amount - x.draft.amount <= 500);
      if (deb) {
        used.add(deb.id);
        x.ids = [x.id, deb.id];
        x.draft = Object.assign({}, x.draft, { fee: +(deb.draft.amount - x.draft.amount).toFixed(2), accountId: x.draft.accountId || deb.draft.accountId });
        x.body = x.body + '\n' + deb.body;
      }
    });
    // a payment in the bank's app can also send 2 SMS ("Payment Successful" + the debit): keep the one that names the shop, with what left the account
    list.forEach((x) => {
      if (used.has(x.id) || !x.draft.paid) return;
      const deb = list.find(y => !used.has(y.id) && y !== x && !y.draft.paid && /debited/i.test(y.body) && Math.abs(y.at - x.at) < 15 * 60000 && (!x.draft.accountId || !y.draft.accountId || x.draft.accountId === y.draft.accountId)
        && (y.draft.type === 'expense' ? y.draft.amount >= x.draft.amount && y.draft.amount - x.draft.amount <= 50 : y.draft.debitOnly && y.draft.amount === x.draft.amount));
      if (!deb) return;
      used.add(deb.id); x.ids = [x.id, deb.id]; x.body += '\n' + deb.body; x.draft = { ...x.draft, amount: deb.draft.amount, accountId: x.draft.accountId || deb.draft.accountId };
    });
    list.forEach(x => { if (!used.has(x.id)) out.push(x); });
    return out;
  }
  function smsDone(ids) {
    const st = smsSt(); ids.forEach(id => { if (!st.done.includes(id)) st.done.push(id); }); smsSave(st);
    smsNew = smsNew.filter(x => !ids.includes(x.id));
  }
  const smsSame = () => smsNew.filter(x => x.same);      // typed by you, the SMS can fill in the rest
  const smsFresh = () => smsNew.filter(x => !x.old && !x.same);   // waiting, without the ones already added
  // a payment you added, and the shop cancelled it later: remove it, or keep it
  async function cancelDrop(x) { const t = D().txs.find(t => t.id === x.hit.id); if (t) await Store.deleteTx(t.id); smsDone([x.id]); smsBuild(); toast('Removed'); }
  async function cancelKeep(x) { const st = smsSt(); st.keep = [...(st.keep || []), x.id].slice(-500); smsSave(st); smsBuild(); }
  const cancelText = (x) => { const t = x.hit, a = Store.account(t.accountId), c = catInfo(t); return { t: `${esc(shopOf(x.draft.note) || 'Payment')} ${money(paidOf(t), false)} was cancelled`, s: `${[c.sub || c.title, a && accLabel(a), dayLabel(t.date)].filter(Boolean).map(esc).join(' · ')}` }; };
  function openCancelled(l, done) {
    l = [...l];
    sheet(`<div class="sheet-body"><h3>↩️ Cancelled payments</h3><p class="muted small">You added these, and the bank said later that they were cancelled.</p><div id="cx"></div></div>`, { onMount: (el, close) => {
      const box = el.querySelector('#cx');
      const paint = () => {
        box.innerHTML = l.map((x, i) => { const c = cancelText(x); return `<div class="card cancel-item"><b>${c.t}</b><small>${c.s}</small><div class="todo-two"><button class="yes" data-cx="${i}">Remove it</button><button data-ck="${i}">Keep it</button></div></div>`; }).join('');
        const go = (k, fn) => $$('[data-' + k + ']', box).forEach(b => b.onclick = async () => { const x = l[+b.dataset[k]]; if (!x || b.disabled) return; b.disabled = true; await fn(x); l = l.filter(y => y !== x); x.hit = null; render(); if (done) done(); if (l.length) paint(); else close(); });
        go('cx', cancelDrop); go('ck', cancelKeep);
      };
      paint();
    } });
  }
  function smsBanner() {
    const n = smsFresh().length; if (!n) return '';
    return `<div class="rem-banner" id="sms-open"><span class="rem-e">📩</span><span class="rem-t"><b>${n} new bank SMS</b>
      <small>Tap to add ${n > 1 ? 'them' : 'it'} in a few seconds</small></span><button class="btn primary rem-add">Review</button></div>`;
  }
  // ---------- SCAN MESSAGES: many bank SMS → tick the ones you want → add them together ----------
  // a real money message, not an advert or a bill reminder
  function smsIsMoney(m) {
    if (Sms.cancelled(m.body)) return false;
    if (Sms.isPaid(m.body) && (Sms.bankName(m.from) || /\bcall 1961\b/i.test(m.body))) return !!Sms.parse(m.body, m.from);   // "Payment Successful": only from a bank, shops write it too
    const hard = Sms.isMove(m.body) || /\b(debited|credited|authori[sz]ed|withdraw\w*|deposited)\b/i.test(m.body);
    if (!hard && (!/\b(transfer\w*|purchase)\b/i.test(m.body) || /% ?off|\boffers?\b|discount|cash\s?back|\bwin\b|apply now|t&c/i.test(m.body))) return false;
    const r = Sms.parse(m.body, m.from); if (!r) return false;
    return !!(r.card || Sms.bankName(r.sourceBank) || (hard && /\ba\/c\b|\bacc(?:oun)?t\b|\bac\b|\bcard\b/i.test(m.body)));
  }
  // payments that were cancelled afterwards (a ride cancelled before it started): id of the payment SMS → the cancel SMS
  function smsCancels(all) {
    const out = new Map(), no = all.map(m => ({ m, c: Sms.cancelled(m.body) })).filter(x => x.c && x.c.card).sort((a, b) => a.m.date - b.m.date); if (!no.length) return out;
    const buys = all.filter(m => /purchase\s+at/i.test(m.body)).map(m => ({ m, r: Sms.parse(m.body, m.from) })).filter(x => x.r && x.r.card && x.r.type === 'expense').sort((a, b) => b.m.date - a.m.date);
    for (const { m, c } of no) {
      const k = shopKey(c.shop), near = buys.filter(b => !out.has(b.m.id) && b.r.card === c.card && b.m.date <= m.date && m.date - b.m.date <= 6 * 3600e3), key = (b) => shopKey(b.r.note);
      const hit = near.find(b => key(b) === k) || near.find(b => k.length > 2 && key(b).length > 2 && (key(b).startsWith(k) || k.startsWith(key(b))));
      if (hit) out.set(hit.m.id, m);
    }
    return out;
  }
  const smsEntry = (m) => ({ id: m.id, from: m.from, body: m.body, at: m.date, draft: smsToDraft(m.body, isoDate(new Date(m.date)), m.from) });
  // all = every message we have, so a cancel SMS finds its own payment also when that one was added before
  function smsList(raw, all = raw) {
    const off = smsCancels(all), make = (l) => l.filter(smsIsMoney).map(smsEntry).filter(x => x.draft && (x.draft.amount > 0 || x.draft.fx));
    const dead = make(raw.filter(m => off.has(m.id)));
    let list = smsPairs(make(raw.filter(m => !off.has(m.id))));
    // money sent from one of your banks to another = two SMS (out of one, into the other). Keep the transfer only.
    const gone = new Set();
    for (const t of list.filter(x => x.draft.type === 'transfer' && x.draft.toNo !== 'ATM' && !x.draft.cashIn)) {
      const c = list.find(y => !gone.has(y) && y.draft.type === 'income' && y.draft.amount === t.draft.amount && y.draft.accountId && y.draft.accountId !== t.draft.accountId
        && (!t.draft.toAccountId || t.draft.toAccountId === y.draft.accountId) && Math.abs(y.at - t.at) < 24 * 3600e3);
      if (!c) continue;
      gone.add(c); t.ids = [...(t.ids || [t.id]), c.id]; t.body += '\n' + c.body; t.draft.toAccountId = c.draft.accountId;
    }
    list = list.filter(x => !gone.has(x));
    // already in the app? One entry can only answer for one SMS, so two bus rides of Rs 100 stay two.
    const used = new Set(), { done, no = [], keep = [] } = smsSt(), isNew = (x) => (x.ids || [x.id]).some(id => no.includes(id)), txs = D().txs.filter(t => t.type !== 'adjust' && !(t.split && t.split.by) && !splitMain(t));
    const claim = (x, ok) => { const t = !x.old && !isNew(x) && txs.find(t => !used.has(t.id) && ok(t, x.draft)); if (t) { used.add(t.id); x.old = 'Already added'; x.hit = t; } };
    const same = (t, d) => t.type === d.type && (!d.accountId || t.accountId === d.accountId), near = (t, d, n) => Math.abs(dayGap(t.date, d.date)) <= n;
    list.forEach(x => claim(x, (t, d) => same(t, d) && t.date === d.date && (d.fx ? t.note === d.note : Math.abs(paidOf(t) - d.amount) < 0.01)));
    // cancelled payments: never offered. x.hit = it is in the app already, so the app asks to remove it
    for (const x of dead) {
      const d = x.draft, key = shopKey(shopOf(d.note)), gap = (t) => Math.abs((t.time || 0) - x.at), other = (t) => { const s = shopFor(t); return s && brand(s.name) && shopKey(s.name) !== key; };
      x.cancel = true; x.old = '↩️ Cancelled, so it is not added';
      const t = txs.filter(t => !used.has(t.id) && same(t, d) && t.date === d.date && (d.fx ? t.note === d.note || t.fx === d.fx : Math.abs(paidOf(t) - d.amount) < 0.01) && !other(t)).sort((a, b) => gap(a) - gap(b))[0];
      if (t) { used.add(t.id); if (!keep.includes(x.id)) x.hit = t; }
    }
    list.forEach(x => claim(x, (t, d) => !d.fx && same(t, d) && near(t, d, d.cardNo ? 5 : 2) && Math.abs(paidOf(t) - d.amount) < 1));
    list.forEach(x => claim(x, (t, d) => d.debitOnly && same(t, d) && t.date === d.date && d.amount - t.amount >= 0 && d.amount - t.amount <= 500));
    list.forEach(x => claim(x, (t, d) => d.type === 'income' && t.type === 'transfer' && t.toAccountId === d.accountId && near(t, d, 1) && Math.abs(t.amount - d.amount) < 0.01));
    // an entry you typed yourself: the bank SMS can fill in what is missing (shop, time, card). x.same = the two belong together, x.ask = not sure, so the app asks
    const fxOf = (d) => /^([A-Z]{3}) ([\d,.]+)$/.exec(d.fx || ''), seen = (x) => (x.ids || [x.id]).some(id => done.includes(id));
    for (const x of list) {
      if (x.hit && !seen(x) && samePay(x, x.hit).some(a => a.k !== 'time')) x.same = x.hit;
      if (x.old || seen(x) || isNew(x) || x.draft.type !== 'expense') continue;
      const d = x.draft, shop = shopKey(shopOf(d.note)), f = fxOf(d);
      const other = (t) => { const s = shopFor(t); return s && brand(s.name) && shopKey(s.name) !== shop; };   // it names another shop
      let best = null, top = 0;
      if (f) for (const t of txs) {
        if (t.type !== 'expense' || t.feeOf || t.fx || used.has(t.id) || (d.accountId && t.accountId !== d.accountId) || !near(t, d, 4) || /\b[A-Z]{3} \d/.test(t.note || '') || other(t)) continue;
        const rate = paidOf(t) / parseFloat(f[2].replace(/,/g, '')), s = shopFor(t), mine = !!s && shopKey(s.name) === shop;
        if (f[1] === 'USD' ? rate < 200 || rate > 500 : !mine) continue;   // only to leave out amounts that can't be it
        const score = 1 + (mine ? 4 : 0) + (d.categoryId && t.categoryId === d.categoryId ? 2 : 0) + (4 - Math.abs(dayGap(t.date, d.date))) / 5;
        if (score > top) { top = score; best = t; }
      } else best = txs.find(t => t.type === 'expense' && !t.feeOf && !used.has(t.id) && t.date === d.date && Math.abs(paidOf(t) - d.amount) < 0.01 && !other(t)) || null;
      if (best) { used.add(best.id); x.same = best; x.ask = true; }
    }
    for (const x of list) {
      if (!x.old && seen(x)) {
        const d = x.draft, t = d.fx && txs.find(t => !used.has(t.id) && near(t, d, 5) && (t.fx === d.fx || (t.note || '').includes(d.fx)));
        if (t) { used.add(t.id); x.old = 'Already added'; } else x.again = true;
      }
      if (!x.old && !x.same && !x.again && !isNew(x) && !x.draft.fx && txs.some(t => !used.has(t.id) && t.date === x.draft.date && Math.abs(paidOf(t) - x.draft.amount) < 0.01)) x.maybe = true;   // same day and amount, another account or type
      if (x.draft.newBank && noBank().includes(x.draft.newBank)) delete x.draft.newBank;
    }
    return [...list, ...dead];
  }
  const smsMissing = (d) => !(d.amount > 0) ? 'amount' : !d.accountId && !d.newBank ? 'account'
    : d.type === 'transfer' ? (!d.toAccountId || d.toAccountId === d.accountId ? 'to' : '') : !d.categoryId ? 'category' : '';
  const catLabel = (id, plain) => { const c = Store.category(id); if (!c) return ''; const top = Store.topCategory(id), s = splitEmoji(top.name), p = !plain && pjGet(pjOfCat(id)); return `${s.emoji || Icons.emoji(Icons.forName(top.name, top.type))} ${top.id === id ? s.label : splitEmoji(c.name).label}`.trim() + (p ? ` · ${pjName(p)}` : ''); };

  function pickList(title, html, onPick) {
    sheet(`<div class="sheet-body"><h3>${esc(title)}</h3>${html}</div>`, { onMount: (el, close) => {
      $$('[data-pick]', el).forEach(b => b.onclick = () => { close(); onPick(b.dataset.pick); });
    } });
  }
  // o.pj = only this project's categories; else your own first, then those of each project
  function pickCategory(type, onPick, turn, note, o = {}) {
    const cats = D().categories.filter(c => c.type === type && !c.deleted), tops = cats.filter(c => !c.parentId && (o.pj ? c.pj === o.pj : !c.pj)).sort((a, b) => a.order - b.order);
    const hist = note ? shopHistory(note, type).filter(([id]) => !o.pj || pjOfCat(id) === o.pj).slice(0, 2) : [];   // the 2 categories this shop had most
    const row = (t) => `<div class="pick-cat"><button class="chip pick-top" data-pick="${esc(t.id)}">${esc(catLabel(t.id, true))}</button>${
      cats.filter(c => c.parentId === t.id).sort((a, b) => a.order - b.order).map(c => `<button class="chip ghost" data-pick="${esc(c.id)}">${esc(splitEmoji(c.name).label)}</button>`).join('')}</div>`;
    const pjs = o.pj || o.own ? '' : pjActive().map(p => { const l = pjCats(p.id, type); return l.length ? `<label class="lbl">${esc(p.name)}</label><div class="chip-row wrap">${l.map(c => `<button class="chip" data-pick="${esc(c.id)}">${esc(catLabel(c.id, true))}</button>`).join('')}</div>` : ''; }).join('');
    pickList('Pick a category', (hist.length ? `<label class="lbl">${esc(shopOf(note))} <span class="lbl-hint">you used before</span></label><div class="chip-row wrap pick-hist">${hist.map(([id, n]) => `<button class="chip pick-top" data-pick="${esc(id)}">${esc(catLabel(id, !!o.pj))} (${n})</button>`).join('')}</div>` : '')
      + (o.pj ? `<div class="chip-row wrap">${tops.map(c => `<button class="chip" data-pick="${esc(c.id)}">${esc(catLabel(c.id, true))}</button>`).join('')}</div>` : tops.map(row).join('')) + pjs
      + (turn ? `<button class="link-btn" data-pick="turn">${turn}</button>` : ''), onPick);
  }
  function pickAccount(title, skip, onPick, turn) {
    const d = D(), ord = (a) => ((d.groups.find(g => g.id === a.groupId) || {}).order || 0) * 1000 + (a.order || 0);
    pickList(title, `<div class="chip-row wrap">${d.accounts.filter(a => !a.hidden && a.id !== skip).sort((a, b) => ord(a) - ord(b)).map(a => `<button class="chip" data-pick="${esc(a.id)}">${accName(a)}</button>`).join('')}</div>`
      + (turn ? `<button class="link-btn" data-pick="turn">${turn}</button>` : ''), onPick);
  }

  // which shop or app was it? One tap for the usual ones, or type it
  const shopChip = (k) => D().settings.shopPics && LOGOS['s_' + k] ? `<i class="badge in-chip emoji" data-bank="s_${k}">${picImg(siteLogo('s_' + k) || LOGOS['s_' + k])}</i>` : '';
  function pickShop(cur, onPick) {
    const known = SHOPS.map(s => s[1]), used = shopList(1), n = (k) => (used.find(u => u[0] === k) || [0, 0, 0])[2];
    const usual = [...SHOPS].sort((a, b) => n(b[1]) - n(a[1])), mine = used.filter(u => !known.includes(u[0])).slice(0, 12);
    sheet(`<div class="sheet-body"><h3>What was it?</h3>
      <div class="shop-in"><input class="input" id="ps-in" placeholder="Type a shop or app" value="${esc(cur)}" autocomplete="off"><button class="btn primary" id="ps-ok">OK</button></div>
      <div class="chip-row wrap">${usual.map(s => `<button class="chip ${cur === s[2] ? 'sel' : ''}" data-pick="${esc(s[2])}">${shopChip(s[1])}${esc(s[2])}</button>`).join('')}</div>
      ${mine.length ? `<label class="lbl">You used before</label><div class="chip-row wrap">${mine.map(u => `<button class="chip" data-pick="${esc(u[1])}">${esc(u[1])}</button>`).join('')}</div>` : ''}</div>`, { onMount: (el, close) => {
      const done = (v) => { close(); onPick(v.trim()); }, box = el.querySelector('#ps-in');
      $$('[data-pick]', el).forEach(b => b.onclick = () => done(b.dataset.pick));
      el.querySelector('#ps-ok').onclick = () => done(box.value);
      box.onkeydown = (e) => { if (e.key === 'Enter') done(box.value); };
    } });
  }
  function pickTags(cur, onPick) {
    let tags = [...cur]; const all = [...new Set([...cur, ...allTags(), ...TAG_RULES.map(r => r[1])])];
    sheet(`<div class="sheet-body"><h3>Tags</h3><div class="chip-row wrap" id="pt"></div><div class="row-btns"><button class="btn primary" id="pt-ok">Done</button></div></div>`, { onMount: (el, close) => {
      const box = el.querySelector('#pt');
      const paint = () => {
        box.innerHTML = all.map(g => `<button class="chip ${tags.includes(g) ? 'sel' : ''}" data-tg="${esc(g)}">#${esc(g)}</button>`).join('') + '<button class="chip ghost" data-tg="">＋ New tag</button>';
        $$('[data-tg]', box).forEach(b => b.onclick = async () => {
          let g = b.dataset.tg;
          if (!g) { g = normTag(await UI.prompt('New tag', '', 'e.g. trip')); if (!g) return; if (!all.includes(g)) all.push(g); if (!tags.includes(g)) tags.push(g); }
          else tags = tags.includes(g) ? tags.filter(x => x !== g) : [...tags, g];
          paint();
        });
      };
      paint(); el.querySelector('#pt-ok').onclick = () => { close(); onPick(tags); };
    } });
  }

  // add the ticked ones in one go. Returns what is needed to undo it.
  async function smsAddAll(items) {
    const d = D(), out = [], made = [], before = JSON.stringify([d.subs || [], d.settings.smsMap || {}, d.settings.smsAcc || {}]);
    for (const x of [...items].sort((a, b) => a.draft.date.localeCompare(b.draft.date) || a.at - b.at)) {
      const r = x.draft;
      if (!r.accountId) {   // a bank that is not in the app yet: one new account for it
        let a = d.accounts.find(y => !y.hidden && y.name === r.newBank);
        if (!a) {
          const g = d.groups.find(y => /bank/i.test(y.name)) || d.groups.find(y => /account/i.test(y.name)) || d.groups[0], card = Sms.cardNumber(x.body);
          await Store.upsertAccount({ name: r.newBank, groupId: g && g.id, hidden: false, acctNo: card ? '' : Sms.ownTail(x.body), cardNo: card });
          a = d.accounts[d.accounts.length - 1];
        }
        r.accountId = a.id;
      }
      ownLearn(r, r.accountId);
      const t = { id: Store.uid(), type: r.type, amount: r.amount, date: r.date, time: x.at, note: r.note || '', accountId: r.accountId };
      if (r.type === 'transfer') {
        t.toAccountId = r.toAccountId;
        if (r.toNo) d.settings.smsMap = Object.assign({}, d.settings.smsMap, { [r.toNo]: r.toAccountId });   // remember where this number goes
      } else {
        t.categoryId = r.categoryId; if (r.tagsSet) t.tags = r.tags; if (r.ref && r.type === 'expense') t.ref = r.ref;
        if (r.type === 'expense') { const v = catNw(r.categoryId); if (v) t.nw = v; }
      }
      if (r.cardNo && (r.type === 'expense' || r.toNo === 'ATM') && !d.accounts.some(a => cardsOf(a).includes(r.cardNo))) { const a = Store.account(t.accountId); a.cardNo = [...cardsOf(a), r.cardNo].join(', '); }
      out.push(t); made.push(t);
      if (r.fee > 0) {
        const c = await feeCategory();
        out.push({ id: Store.uid(), type: 'expense', amount: r.fee, date: t.date, time: t.time + 1, accountId: t.accountId, categoryId: c.id, nw: 'need',
          note: 'Transfer fee' + (t.note ? ' · ' + t.note : ''), ...(t.type === 'transfer' ? { feeOf: t.id } : {}) });
      }
    }
    await Store.addTxs(out);
    for (const t of made) await subLearn(t, true);
    const ids = items.flatMap(x => x.ids || [x.id]); smsDone(ids);
    return { txIds: out.map(t => t.id), smsIds: ids, made, before };
  }
  async function smsUndo(u) {
    [D().subs, D().settings.smsMap, D().settings.smsAcc] = JSON.parse(u.before);
    await Store.removeTxs(new Set(u.txIds)); subNotify();
    const st = smsSt(); st.done = st.done.filter(i => !u.smsIds.includes(i)); smsSave(st); smsBuild();
  }

  // ---------- MERGE: one payment, typed by you and also in a bank SMS ----------
  const niceShop = (note) => { const s = shopOf(note); return (brand(s) || [])[2] || s; };   // KEELLS SUPER → Keells
  // what the SMS can add to your entry: [{ k, t }]
  function samePay(x, t) {
    const d = x.draft, out = [], shop = d.type === 'expense' ? niceShop(d.note) : '', has = shopFor({ ...t, categoryId: null }), a = Store.account(t.accountId), to = Store.account(d.accountId);
    if (shop && !t.shop && !(has && (brand(has.name) || shopKey(has.name) === shopKey(shop)))) out.push({ k: 'shop', t: 'Shop: ' + shop });
    if (d.fx && !t.fx && !(t.note || '').includes(d.fx)) out.push({ k: 'fx', t: d.fx });
    if (to && a && to.id !== a.id && t.type === 'expense') out.push({ k: 'acc', t: 'Paid from ' + accLabel(to) });
    const at = d.tm && t.date === d.date ? new Date(d.date + 'T' + d.tm).getTime() : 0;
    if (at && Math.abs(at - (t.time || 0)) > 6e5) out.push({ k: 'time', t: 'Time: ' + time12(d.tm), at });
    const card = d.cardNo && t.type === 'expense' && (to || a); if (card && !D().accounts.some(y => cardsOf(y).includes(d.cardNo))) out.push({ k: 'card', t: 'Card ••' + d.cardNo, acc: card.id });
    return out;
  }
  // your entry after the merge (a copy). Amount, category, note and tags stay yours
  function merged(x) {
    const t = { ...x.same }, d = x.draft, l = samePay(x, t), get = (k) => l.find(a => a.k === k), shop = niceShop(d.note);
    if (!t.note && get('shop')) t.note = [shop, get('fx') && d.fx].filter(Boolean).join(' · ');
    else { if (get('shop')) t.shop = shop; if (get('fx')) t.fx = d.fx; }
    if (get('acc')) t.accountId = d.accountId; if (get('time')) t.time = get('time').at; if (d.ref && t.type === 'expense') t.ref = d.ref;
    return t;
  }
  const smsIds = (l) => l.flatMap(x => x.ids || [x.id]).filter(id => !/^paste/.test(id));
  const splitMove = (t) => splitParts(t).forEach(p => { if (p.accountId !== t.accountId) Object.assign(p, { accountId: t.accountId, utime: Date.now() }); });   // paid from another account: the friend's part too
  async function mergeAll(l) {
    const undo = { txs: l.map(x => JSON.stringify(x.same)), cards: JSON.stringify(D().accounts.map(a => [a.id, a.cardNo])), ids: smsIds(l) };
    for (const x of l) {
      const card = samePay(x, x.same).find(a => a.k === 'card'), t = D().txs.find(y => y.id === x.same.id); if (!t) continue;
      Object.assign(t, merged(x), { utime: Date.now() }); splitMove(t);
      if (card) { const a = Store.account(card.acc); a.cardNo = [...cardsOf(a), x.draft.cardNo].join(', '); }
    }
    await Store.save(); smsDone(undo.ids); return undo;
  }
  async function mergeUndo(u) {
    for (const s of u.txs) { const was = JSON.parse(s), t = D().txs.find(y => y.id === was.id); if (t) { Object.keys(t).forEach(k => delete t[k]); Object.assign(t, was, { utime: Date.now() }); splitMove(t); } }
    for (const [id, no] of JSON.parse(u.cards)) { const a = Store.account(id); if (a) { if (no) a.cardNo = no; else delete a.cardNo; } }
    await Store.save(); const st = smsSt(); st.done = st.done.filter(i => !u.ids.includes(i)); smsSave(st); smsBuild();
  }
  // "Same payment?": the SMS, your entry, and what it becomes. done('merged', undo) or done('new')
  function openSame(x, done) {
    const t = x.same, d = x.draft, m = merged(x), adds = samePay(x, t), bank = Store.account(d.accountId), fx = !!d.fx;
    const line = (icon, title, sub, amt) => `<div class="same-row">${icon}<span><b>${title}</b><small>${sub}</small></span><strong>${amt}</strong></div>`;
    const mine = (t) => { const c = catInfo(t), a = Store.account(t.accountId); return line(txIcon(t, c), esc(c.sub || c.title), `${a ? esc(accLabel(a)) + ' · ' : ''}${esc(dayLabel(t.date))}`, money(paidOf(t), false)); };
    sheet(`<div class="same"><div class="add-top"><button class="add-x" data-a="back" aria-label="Back">‹</button><h3>${x.ask ? 'Is this the same payment?' : 'Same payment?'}</h3></div>
      <div class="same-mid"><p class="same-l">📩 Bank SMS${/^USD/.test(d.fx || '') ? ' in dollars' : ''}</p>
        <div class="same-card">${fx ? line(txIcon({ type: 'expense', note: d.note, categoryId: d.categoryId }, catInfo({ type: 'expense', note: d.note, categoryId: d.categoryId || t.categoryId })), esc(shopOf(d.note)), [d.cardNo && 'Card ••' + d.cardNo, esc(dayLabel(d.date)) + (d.tm ? ', ' + time12(d.tm) : '')].filter(Boolean).join(' · '), esc(d.fx)) : `<p class="same-sms">${esc(x.body.split('\n')[0])}</p>`}</div>
        <p class="same-l">✍️ ${x.ask ? `Is it your ${esc(D().settings.currency)} ${money(paidOf(t), false)} entry on ${esc(dayLabel(t.date).split(' · ').pop())}?` : 'You already added'}</p>
        <div class="same-card">${mine(t)}${t.note ? `<p class="same-note">${esc(t.note)}</p>` : ''}</div>
        <div class="same-arrow">↓</div><p class="same-l">✅ After merge: one entry</p>
        <div class="same-card good">${mine(m)}<div class="same-adds">${adds.map(a => `<span>＋ ${esc(a.t)}</span>`).join('') || '<span>Nothing to add</span>'}</div></div>
        <p class="muted small">${fx ? `Your rupee amount stays ${money(paidOf(t), false)}. ` : ''}Your category, note and tags stay the same.</p></div>
      <div class="same-foot"><button class="save-big" data-a="yes">${x.ask ? 'Yes, merge' : 'Merge'}</button><button class="btn block" data-a="no">No, it is a new one</button></div></div>`, { full: true, onMount: (el, close) => {
        const on = (a, fn) => { el.querySelector(`[data-a=${a}]`).onclick = fn; };
        on('back', close);
        on('yes', async (e) => { e.target.disabled = true; const u = await mergeAll([x]); close(); toast('✓ Merged into one entry'); done('merged', u); });
        on('no', () => { const st = smsSt(); st.no = [...(st.no || []), ...smsIds([x])].slice(-500); smsSave(st); x.same = null; x.ask = x.maybe = false; x.old = ''; close(); done('new'); });
      } });
  }

  const SCAN_DAYS = [['7', 'Last 7 days'], ['30', 'Last 30 days'], ['90', 'Last 3 months'], ['pick', '📅 Pick dates']];
  // mode 'new' = the SMS waiting on Home; mode 'scan' = look through older messages
  function openScan(mode) {
    let list = [], span = '30', busy = false, showOld = false, allSame = false;
    let from = isoDate(new Date(Date.now() - 30 * 864e5)), to = today();
    sheet(`<div class="sheet-body scan"><h3>${mode === 'new' ? '📩 New bank SMS' : '🔍 Scan messages'}</h3>
      <p class="muted small">${mode === 'new' ? 'Tick the ones you want and add them together.' : 'Find bank SMS on this phone, tick the ones you want and add them together.'}</p>
      ${mode === 'new' ? '' : '<div id="sc-span"></div>'}<div id="sc-list"></div></div>
      <div class="ed-foot"><button class="save-big" id="sc-add"></button></div>`, { full: true, onMount: (el, close) => {
      const box = el.querySelector('#sc-list'), add = el.querySelector('#sc-add'), foot = el.querySelector('.ed-foot');
      const prep = (raw, all) => { const old = new Map(list.map(x => [x.id, x])); list = smsList(raw, all).map(x => old.get(x.id) && !x.old && !x.same ? old.get(x.id) : Object.assign(x, { on: !x.old && !x.same && !x.maybe && !x.again && !smsMissing(x.draft) })); };
      const load = async () => {
        if (mode === 'new') { const ids = new Set(smsRaw.map(m => m.id)), done = smsSt().done; prep(smsRaw.filter(m => ids.has(m.id) && !done.includes(m.id)), smsRaw); return paint(); }
        busy = true; paint();
        const a = new Date(from + 'T00:00'), b = new Date(to + 'T23:59:59');
        try { const raw = (await Native.readSms(+a, 10000)).filter(m => m.date <= +b); list = []; prep(raw); }
        catch (e) { list = []; toast('Could not read the messages: ' + e.message); }
        busy = false; paint();
      };
      const paintSpan = () => {
        const s = el.querySelector('#sc-span'); if (!s) return;
        s.innerHTML = `<div class="chip-row wrap">${SCAN_DAYS.map(([v, l]) => `<button class="chip ${span === v ? 'sel' : ''}" data-span="${v}">${l}</button>`).join('')}</div>
          ${span === 'pick' ? `<div class="scan-dates"><input class="input" type="date" id="sc-from" value="${from}" max="${today()}"><span>to</span><input class="input" type="date" id="sc-to" value="${to}" max="${today()}"></div>` : ''}`;
        $$('[data-span]', s).forEach(b => b.onclick = () => {
          span = b.dataset.span; paintSpan(); if (span === 'pick') return;
          from = isoDate(new Date(Date.now() - span * 864e5)); to = today(); load();
        });
        const f = s.querySelector('#sc-from'), t = s.querySelector('#sc-to');
        if (f) f.onchange = t.onchange = () => { if (!f.value || !t.value) return; [from, to] = [f.value, t.value].sort(); load(); };
      };
      const tagsOf = (d) => d.tagsSet ? d.tags : [];
      const row = (x) => {
        const d = x.draft, i = list.indexOf(x), miss = smsMissing(d), a = Store.account(d.accountId), b = Store.account(d.toAccountId);
        const title = d.toNo === 'ATM' ? '🏧 Cash withdrawal' : d.cashIn && d.type === 'transfer' ? '💵 Cash deposit' : d.type === 'transfer' ? '🔁 Transfer' : d.note ? esc(shopOf(d.note)) : d.type === 'income' ? 'Money in' : 'Payment';
        const chip = (k, txt, need) => `<button class="chip sc-chip ${need ? 'need' : ''}" data-set="${k}" data-i="${i}">${txt}</button>`;
        const acc = chip('acc', a ? accName(a) : d.newBank ? `${esc(d.newBank)} <small>new</small>` : 'Pick account', !a && !d.newBank);
        return `<div class="card scan-item ${x.on ? 'on' : ''}">
          <button class="scan-tick" data-tick="${i}" role="checkbox" aria-checked="${!!x.on}" aria-label="Add this one"><i>${x.on ? '✓' : ''}</i></button>
          <div class="scan-main"><div class="sms-top"><b class="scan-t">${title}</b><b class="scan-a ${d.type === 'income' ? 'inc' : d.type === 'expense' ? 'exp' : ''}">${d.fx ? esc(d.fx) : (d.type === 'income' ? '+' : d.type === 'expense' ? '−' : '') + money(d.amount, false)}</b></div>
            ${x.old ? `<p class="small muted">${x.old}</p>` : x.maybe ? '<p class="small"><b class="exp">Maybe already added</b> · same day and amount</p>' : x.again ? '<p class="small"><b class="exp">Not in the app now</b> · you added or skipped it before</p>' : ''}
            ${!x.old && d.type === 'expense' && !d.categoryId && askCats(shopOf(d.note), d.date, d.tm).length > 1 ? `<div class="scan-ask"><p>Which one? It is suggested next time.</p>${askCats(shopOf(d.note), d.date, d.tm).map(c => `<button data-quick="${esc(c)}" data-i="${i}">${esc(catLabel(c))}</button>`).join('')}</div>` : ''}
            ${d.ref && !x.old ? `<p class="small muted">📱 For number ••${esc(d.ref.slice(-4))}. Your category is used for this number next time.</p>` : ''}
            ${d.fx ? `<label class="scan-fx">Paid in rupees <input class="input" inputmode="decimal" data-fx="${i}" placeholder="from your bank app" value="${d.amount || ''}"></label>` : ''}
            <div class="chip-row wrap">${acc}${d.type === 'transfer' ? `<span class="scan-arrow">→</span>${chip('to', b ? accName(b) : d.toNo && d.toNo !== 'ATM' ? `acct ${esc(d.toNo)}: pick` : 'Pick where to', miss === 'to')}`
              : chip('cat', d.categoryId ? esc(catLabel(d.categoryId)) : 'Pick category', !d.categoryId) + (d.type === 'expense' ? chip('shop', d.note ? (shopChip((brand(shopOf(d.note)) || [])[1]) || '🛍️ ') + esc(shopOf(d.note)) : '＋ Shop') : '') + chip('tag', tagsOf(d).length ? tagsOf(d).map(g => '#' + esc(g)).join(' ') : '＋ Tag')}${d.fee ? `<span class="small muted">fee ${money(d.fee, false)}</span>` : ''}</div>
            <div class="scan-foot"><p class="muted small scan-sms" data-sms>${esc(x.body)}</p><button class="scan-edit" data-edit="${i}" aria-label="Edit">✏️</button></div></div></div>`;
      };
      // payments you typed yourself that a bank SMS can fill in
      const sameRow = (x) => `<button class="big-row" data-same="${list.indexOf(x)}">${txIcon(merged(x), catInfo(merged(x)))}<span>${x.draft.fx ? `Is ${esc(x.draft.fx)} your ${money(paidOf(x.same), false)}?` : `${esc(niceShop(x.draft.note) || 'Payment')} ${money(x.same.amount, false)}`}<small>${esc(dayLabel(x.same.date))} · adds ${esc(samePay(x, x.same).map(a => ({ shop: 'the shop', fx: 'the dollars', acc: 'the account', time: 'the time', card: 'the card' })[a.k]).slice(0, 3).join(', '))}</small></span><u>›</u></button>`;
      const sameHtml = (l) => { if (!l.length) return ''; const sure = l.filter(x => !x.ask), show = allSame ? l : [...l.filter(x => x.ask), ...sure].slice(0, 4);
        return `<div class="scan-head"><b>🔗 ${l.length} you already added</b>${sure.length > 1 ? `<button class="link-btn" id="sc-merge">Merge ${sure.length === l.length ? 'all ' : ''}${sure.length}</button>` : ''}</div><p class="small muted">The SMS fills in what is missing. Nothing is counted twice.</p>${show.map(sameRow).join('')}${l.length > show.length ? `<button class="link-btn" id="sc-more">Show ${l.length - show.length} more</button>` : ''}`; };
      const days = (l) => { let last = ''; return l.map(x => { const h = x.draft.date !== last ? `<div class="scan-day">${esc(dayLabel(x.draft.date))}</div>` : ''; last = x.draft.date; return h + row(x); }).join(''); };
      const paint = () => {
        const byDay = (l) => l.sort((a, b) => b.draft.date.localeCompare(a.draft.date) || b.at - a.at);
        for (const x of list) if (x.same && !samePay(x, x.same).some(a => a.k !== 'time')) { x.same = null; x.old = 'Already added'; }   // an earlier merge answered it (the card)
        const same = byDay(list.filter(x => x.same)), fresh = byDay(list.filter(x => !x.old && !x.same)), old = byDay(list.filter(x => x.old && !x.same)), on = list.filter(x => x.on), can = fresh.filter(x => !smsMissing(x.draft) && !x.maybe);
        const need = fresh.filter(x => smsMissing(x.draft)).length;
        if (mode === 'new' && !list.length) { close(); render(); return; }
        const off = list.filter(x => x.cancel), still = mode === 'new' ? smsCan : off.filter(x => x.hit);
        box.innerHTML = busy ? '<p class="muted center scan-empty">Looking through your messages…</p>' : `
          ${still.length ? `<button class="big-row" id="sc-cancel"><i class="cancel-e">↩️</i><span>${still.length} cancelled payment${still.length > 1 ? 's are' : ' is'} in the app<small>Remove ${still.length > 1 ? 'them' : 'it'}, or keep ${still.length > 1 ? 'them' : 'it'}</small></span><u>›</u></button>` : ''}
          ${sameHtml(same)}
          ${fresh.length ? `<div class="scan-head"><b>${fresh.length} to add</b><button class="link-btn" id="sc-all">${can.length && can.every(x => x.on) ? 'Untick all' : 'Tick all'}</button></div>
            ${need ? `<p class="small muted">${need} need${need > 1 ? '' : 's'} one more detail. Tap the orange button on ${need > 1 ? 'them' : 'it'}.</p>` : ''}${days(fresh)}`
            : same.length ? '' : `<p class="muted center scan-empty">${list.length ? '✅ Everything here is already added' : 'No bank SMS in these dates'}</p>`}
          ${old.length ? `<button class="link-btn" id="sc-old">${showOld ? 'Hide' : 'Show'} ${old.length} already added${off.length ? ', skipped or cancelled' : ' or skipped'}</button>${showOld ? days(old) : ''}` : ''}
          ${mode === 'new' && fresh.length ? '<button class="link-btn" id="sc-skip">Skip the ones without a tick</button>' : ''}${mode !== 'new' && Native.info.sms ? '<button class="link-btn" id="sc-help">Is a bank SMS missing here?</button>' : ''}`;
        foot.style.display = list.length && !busy && (fresh.length || !same.length) ? '' : 'none';
        add.disabled = !on.length; add.textContent = on.length ? `＋ Add ${on.length} ${on.length > 1 ? 'entries' : 'entry'}` : 'Tick what you want to add';
        bind();
      };
      const ask = { amount: 'Type the rupee amount first', account: 'Pick the account first', to: 'Pick where the money went first', category: 'Pick a category first' };
      const ready = (x) => { x.on = !smsMissing(x.draft); };
      const bind = () => {
        $$('[data-tick]', box).forEach(b => b.onclick = () => { const x = list[+b.dataset.tick], m = smsMissing(x.draft); if (!x.on && m) return toast(ask[m]); x.on = !x.on; paint(); });
        $$('[data-sms]', box).forEach(p => p.onclick = () => p.classList.toggle('open'));
        $$('[data-fx]', box).forEach(n => n.onchange = () => { const x = list[+n.dataset.fx], v = parseFloat(n.value.replace(/,/g, '')); x.draft.amount = v > 0 ? Math.round(v * 100) / 100 : 0; ready(x); paint(); });
        $$('[data-quick]', box).forEach(b => b.onclick = () => { const x = list[+b.dataset.i]; x.draft.categoryId = b.dataset.quick; x.draft.catSet = true; ready(x); paint(); });
        $$('[data-set]', box).forEach(b => b.onclick = () => {
          const x = list[+b.dataset.i], d = x.draft, k = b.dataset.set;
          const others = (ok, fn) => list.forEach(y => { if (y !== x && !y.old && ok(y.draft)) { const had = smsMissing(y.draft); fn(y.draft); if (had && !y.maybe && !y.again) ready(y); } });
          if (k === 'acc') pickAccount(d.type === 'transfer' ? 'Where did it come from?' : 'Which account?', null, (id) => {
            const nb = d.newBank; d.accountId = id; delete d.newBank;
            const q = d.accAsk && d.accAsk.key;   // the same account in other messages
            if (q || nb || d.cardNo) others(y => !y.accountId && (q ? y.accAsk && y.accAsk.key === q : nb ? y.newBank === nb : y.cardNo === d.cardNo), y => { y.accountId = id; delete y.newBank; });
            ready(x); paint();
          });
          else if (k === 'to') pickAccount('Where did the money go?', d.accountId, (id) => {
            if (id === 'turn') { d.type = 'expense'; delete d.toAccountId; delete d.categoryId; d.note = d.toNo && d.toNo !== 'ATM' ? 'Account ' + d.toNo : d.note; delete d.toNo; }
            else { d.toAccountId = id; if (d.toNo) others(y => y.toNo === d.toNo && !y.toAccountId, y => { y.toAccountId = id; }); }
            ready(x); paint();
          }, d.toNo === 'ATM' ? '' : 'It was a payment, not my own account');
          else if (k === 'shop') pickShop(shopOf(d.note), (name) => {
            const was = shopKey(shopOf(d.note));
            const set = (y) => { y.note = [name, y.fx].filter(Boolean).join(' · '); if (!y.catSet) { const c = guessCategory(name, y.date, y.tm, y.ref); if (c) y.categoryId = c; } };
            if (was.length >= 3) others(y => y.type === 'expense' && shopKey(shopOf(y.note)) === was, set);   // the same shop in other messages
            set(d); ready(x); paint();
          });
          else if (k === 'tag') pickTags(tagsOf(d), (tags) => {
            const s = shopKey(shopOf(d.note)), set = (y) => { y.tags = [...tags]; y.tagsSet = true; };
            if (s.length >= 3) list.forEach(y => { if (y !== x && !y.old && !y.draft.tagsSet && y.draft.type === d.type && shopKey(shopOf(y.draft.note)) === s) set(y.draft); });
            set(d); paint();
          });
          else pickCategory(d.type, (id) => {
            if (id === 'turn') { if (d.type === 'income') { d.toAccountId = d.accountId; delete d.accountId; } d.type = 'transfer'; delete d.categoryId; }
            else { d.categoryId = id; d.catSet = true; const s = shopKey(shopOf(d.note)); if (s.length >= 3) others(y => y.type === d.type && (d.ref || y.ref ? y.ref === d.ref && !y.catSet : !y.categoryId) && shopKey(shopOf(y.note)) === s, y => { y.categoryId = id; }); }
            ready(x); paint();
          }, d.cardNo ? '' : 'It was between my own accounts', d.note);
        });
        $$('[data-edit]', box).forEach(b => b.onclick = async () => {
          const x = list[+b.dataset.edit];
          if (x.draft.newBank) { await askBank(x.body, x.draft, x.draft.date, x.from); const n = smsEntry({ id: x.id, from: x.from, body: x.body.split('\n')[0], date: x.at }).draft; if (n && n.accountId) { x.draft.accountId = n.accountId; delete x.draft.newBank; } }
          setTimeout(() => openEditor(null, null, null, Object.assign({}, x.draft, { onSaved: () => { smsDone(x.ids || [x.id]); list = list.filter(y => y !== x); paint(); render(); } })), 60);
        });
        const on = (id, fn) => { const b = box.querySelector(id); if (b) b.onclick = fn; };
        // after a merge: that SMS is answered. A "no" puts it with the ones to add
        const after = (l) => { list = list.filter(x => !l.includes(x)); render(); if (Native.on && Drive.due(D())) driveBackup(true); paint(); };
        $$('[data-same]', box).forEach(b => b.onclick = () => { const x = list[+b.dataset.same]; openSame(x, (r) => { if (r === 'merged') after([x]); else { x.on = !smsMissing(x.draft); paint(); } }); });
        on('#sc-cancel', () => openCancelled(mode === 'new' ? smsCan : list.filter(x => x.cancel && x.hit), () => paint()));
        on('#sc-help', openSmsHelp);
        on('#sc-more', () => { allSame = true; paint(); });
        on('#sc-merge', async () => {
          const l = list.filter(x => x.same && !x.ask), u = await mergeAll(l);
          sheet(`<div class="sheet-body"><h3>✅ ${l.length} merged</h3><p class="muted">The shop, time and card came from the bank SMS. Amounts and categories did not change.</p>
            <div class="row-btns"><button class="btn" data-a="undo">Undo</button><button class="btn primary" data-a="ok">Done</button></div></div>`, { onMount: (e2, c2) => {
              e2.querySelector('[data-a=ok]').onclick = () => { c2(); setTimeout(() => after(l), 240); };
              e2.querySelector('[data-a=undo]').onclick = async () => { await mergeUndo(u); for (const x of l) x.same = D().txs.find(t => t.id === x.same.id); c2(); render(); paint(); toast('Undone'); };
            } });
        });
        on('#sc-all', () => { const can = list.filter(x => !x.old && !x.same && !x.maybe && !smsMissing(x.draft)), v = !can.every(x => x.on) || !can.length; (v ? can : list).forEach(x => { x.on = v; }); if (v && !can.length) toast('Pick the missing details first'); paint(); });
        on('#sc-old', () => { showOld = !showOld; paint(); });
        on('#sc-skip', () => { const l = list.filter(x => !x.on && !x.same); smsDone(l.flatMap(x => x.ids || [x.id])); list = list.filter(x => x.on || x.same); paint(); });
      };
      add.onclick = async () => {
        const go = list.filter(x => x.on && !smsMissing(x.draft)); if (!go.length || add.disabled) return;
        add.disabled = true; add.textContent = 'Adding…';
        let u; try { u = await smsAddAll(go); } catch (e) { console.error(e); toast('Could not add them: ' + e.message); return paint(); }
        list = list.filter(x => !go.includes(x));
        for (const x of list) { const a = !x.draft.accountId && x.draft.newBank && D().accounts.find(y => !y.hidden && y.name === x.draft.newBank); if (a) { x.draft.accountId = a.id; delete x.draft.newBank; } }   // that bank is in the app now
        render(); subNotify(); if (Native.on && Drive.due(D())) driveBackup(true);
        const sum = (t) => u.made.filter(x => x.type === t).reduce((s, x) => s + x.amount, 0), part = [['expense', 'spent'], ['income', 'came in'], ['transfer', 'moved']].filter(([t]) => sum(t)).map(([t, w]) => `${money(sum(t))} ${w}`).join(' · ');
        sheet(`<div class="sheet-body"><h3>✅ ${go.length} ${go.length > 1 ? 'entries' : 'entry'} added</h3><p class="muted">${part}</p>
          <div class="row-btns"><button class="btn" data-a="undo">Undo</button><button class="btn primary" data-a="ok">Done</button></div></div>`, { onMount: (e2, c2) => {
            e2.querySelector('[data-a=ok]').onclick = () => { c2(); if (!list.some(x => !x.old || x.same)) setTimeout(() => { close(); render(); }, 240); else paint(); };
            e2.querySelector('[data-a=undo]').onclick = async () => { await smsUndo(u); list = [...list, ...go]; c2(); render(); paint(); toast('Undone'); };
          } });
        paint0();
      };
      const paint0 = () => { if (list.length || mode !== 'new') paint(); };
      paintSpan(); load();
    } });
  }
  // from the More screen: needs the SMS permission, but not the "new SMS" notifications
  async function startScan() {
    if (!Native.info.smsAllowed) {
      let ok = false; try { ok = await Native.askSms(); } catch (e) {}
      if (!ok) return toast('Allow SMS in phone Settings → Apps → MoneyTalk → Permissions');
      if (S.tab === 'more') render();
    }
    openScan('scan');
  }
  function openSmsInbox() { smsBuild(); if (!smsNew.length) return toast('No new bank SMS'); openScan('new'); }
  function openSmsSettings() {
    sheet(`<div class="sheet-body"><h3>📩 Read bank SMS</h3><div id="smss"></div></div>`, { onMount: (el, close) => {
      const box = el.querySelector('#smss');
      const paint = () => {
        const st = smsSt(), on = st.on && Native.info.smsAllowed;
        box.innerHTML = `<p class="muted">When a bank SMS arrives (People's Bank, BOC, Commercial…), MoneyTalk reads the amount, account and date
          and shows it under the 🔔 on Home, ready to add. Nothing is saved until you tap <b>Save</b>, and the SMS never leave your phone.</p>
          <p class="small">${on ? '✅ On' : 'Off'}</p>
          ${on ? `<button class="btn block" id="smss-help">🔔 No notification? Check it</button><button class="btn block" id="smss-back">🔍 Scan older messages</button>
                 <button class="btn block" id="smss-off">Turn off</button>`
               : '<button class="btn primary block" id="smss-on">Turn on</button>'}`;
        const bOn = box.querySelector('#smss-on');
        if (bOn) bOn.onclick = async () => {
          let ok = false; try { ok = await Native.askSms(); } catch (e) {}
          if (!ok) return toast('Allow SMS in phone Settings → Apps → MoneyTalk → Permissions');
          const s2 = smsSt(); s2.on = true; if (!s2.since) s2.since = Date.now() - 7 * 864e5; smsSave(s2);
          await Native.notifState(true).catch(() => {});
          await checkSms(); paint(); render(); toast(smsNew.length ? `Found ${smsNew.length} bank SMS from the last week` : 'On ✓ New bank SMS will show up under the 🔔 on Home');
        };
        const bHelp = box.querySelector('#smss-help'); if (bHelp) bHelp.onclick = openSmsHelp;
        const bBack = box.querySelector('#smss-back');
        if (bBack) bBack.onclick = () => { close(); setTimeout(startScan, 260); };
        const bOff = box.querySelector('#smss-off');
        if (bOff) bOff.onclick = () => { const s2 = smsSt(); s2.on = false; smsSave(s2); smsNew = []; smsRaw = []; paint(); render(); };
      };
      paint();
    } });
  }

  // ---------- TAGS ----------
  // your own groups, like #trip. Only added by hand; these names are offered.
  const TAG_RULES = [
    [/claude|anthropic|chatgpt|openai|\bsuno\b|midjourney|elevenlabs|higgsfield|perplexity|cursor ai|copilot/i, 'AI-subscriptions'],
    [/netflix|spotify|youtube|canva|icloud|apple|google one|disney/i, 'Subscriptions'],
    [/pick\s*me\s*food|uber\s*eats/i, 'Food-delivery'],
    [/pick\s*me|\buber\b|kangaroo/i, 'Rides'],
  ];
  const shopText = (t) => t.shop || shopOf(t.note);
  const shopOf = (note) => String(note || '').split(' · ')[0].trim();   // "Claude · USD 20.00" → Claude
  function allTags() {
    const m = new Map();
    for (const t of D().txs) for (const g of t.tags || []) m.set(g, (m.get(g) || 0) + 1);
    return [...m.entries()].sort((a, b) => b[1] - a[1]).map(x => x[0]);
  }
  function normTag(s) {
    const v = String(s || '').trim().replace(/^#+/, '').replace(/[\s,#]+/g, '-').replace(/^-+|-+$/g, '').slice(0, 30);
    return v && ([...allTags(), ...TAG_RULES.map(r => r[1])].find(x => x.toLowerCase() === v.toLowerCase()) || v);
  }
  function tagCard(list, spent) {
    const m = new Map(); let tagged = 0, multi = false;
    for (const t of list) {
      if (t.type !== 'expense' || !(t.tags || []).length) continue;
      tagged += t.amount; if (t.tags.length > 1) multi = true;
      for (const g of t.tags) { const e = m.get(g) || { v: 0, n: 0 }; e.v += t.amount; e.n++; m.set(g, e); }
    }
    const rows = [...m.entries()].sort((a, b) => b[1].v - a[1].v), max = rows.length ? rows[0][1].v : 1;
    return `<div class="card tag-card"><div class="card-h">Spending by tag ${rows.length ? '<small class="muted">tap to see</small>' : ''}</div>
      ${rows.map(([g, e]) => `<button class="tag-row" data-tag="${esc(g)}"><span class="tag-l">#${esc(g)} <small>${e.n}×</small></span><b>${money(e.v, false)}</b>
        <span class="tag-bar"><i style="width:${Math.max(2, e.v / max * 100)}%"></i></span></button>`).join('')
        || '<p class="muted small">No tagged spending in this period. Add a tag in any entry, like #trip.</p>'}
      ${rows.length ? `<p class="muted small">Not tagged: ${money(Math.max(0, spent - tagged), false)}${multi ? ' · entries with 2 tags count under both' : ''}</p>` : ''}</div>`;
  }
  // one tag: month by month, then its entries
  function openTag(tag) {
    const yearOnly = S.statsMode === 'year', has = (t) => t.type === 'expense' && (t.tags || []).includes(tag);
    const months = [];
    for (let i = yearOnly ? 11 : 5; i >= 0; i--) {
      const d = new Date(S.y, (yearOnly ? 11 : S.m) - i, 1);
      months.push({ l: MONTHS[d.getMonth()], v: myTxs().filter(t => has(t) && inPeriod(t, d.getFullYear(), d.getMonth())).reduce((s, t) => s + t.amount, 0) });
    }
    const max = Math.max(1, ...months.map(x => x.v));
    const list = myTxs().filter(t => has(t) && inPeriod(t, S.y, yearOnly ? null : S.m)).sort(sortTx);
    sheet(`<div class="sheet-body"><h3>#${esc(tag)}</h3>
      <p class="muted">${yearOnly ? S.y : MONTHS[S.m] + ' ' + S.y} · ${list.length} ${list.length === 1 ? "entry" : "entries"} · <b>${money(list.reduce((s, t) => s + t.amount, 0))}</b></p>
      <div class="tag-months">${months.map((x, i) => `<div class="${!yearOnly && i === months.length - 1 ? 'cur' : ''}"><small>${x.v ? short(x.v) : ''}</small><i style="height:${x.v ? Math.max(3, x.v / max * 74) : 0}px"></i><span>${x.l}</span></div>`).join('')}</div></div>
      <div class="list sheet-list">${dayGroups(list)}</div>`, { full: true, onMount: (el, close) => {
        $$('[data-tx]', el).forEach(b => b.onclick = () => { close(); setTimeout(() => openEditor(D().txs.find(t => t.id === b.dataset.tx)), 230); });
      } });
  }

  // ---------- SUBSCRIPTIONS ----------
  // D().subs: {id, key, name, every month|year, day, due (next), last, amount, fx, accountId, categoryId, txId, off}
  const SUB_SHOP = /claude|chatgpt|suno|midjourney|elevenlabs|higgsfield|netflix|spotify|youtube|canva|icloud|perplexity|disney/i;
  const subList = () => (D().subs || []).filter(s => !s.off);
  const dayGap = (a, b) => Math.round((parseDate(b) - parseDate(a)) / 864e5);
  function nextDate(iso, every, day) {
    const [y, m] = iso.split('-').map(Number), d = new Date(y + (every === 'year' ? 1 : 0), m - 1 + (every === 'year' ? 0 : 1), 1);
    return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(Math.min(day, new Date(d.getFullYear(), d.getMonth() + 1, 0).getDate()))}`;
  }
  // a payment we never saw stays "due" for a week, then we look at the next one
  function subDue(s) { let d = s.due, i = 0; while (dayGap(d, today()) > 7 && i++ < 400) d = nextDate(d, s.every, s.day); return d; }
  const subWhen = (n) => n === 0 ? 'today' : n === 1 ? 'tomorrow' : n > 1 ? `in ${n} days` : n === -1 ? 'yesterday' : `${-n} days ago`;
  function subFrom(t, every = 'month') {
    const day = +t.date.slice(8), fx = (String(t.note || '').match(/\b[A-Z]{3} [\d,]+\.\d\d\b/) || [])[0] || '';
    const s = shopFor(t) || { name: '' };
    return { key: subKey(s.name), name: s.name, every, day, last: t.date, due: nextDate(t.date, every, day), amount: paidOf(t), fx,
      accountId: t.accountId, categoryId: t.categoryId, txId: t.id };
  }
  // the same subscription can be written in different ways, so known names are compared first
  const subKey = (n) => { const b = brand(n); return b && SUB_SHOP.test(b[2]) ? b[1] : shopKey(n); };
  const subAny = (key) => (D().subs || []).find(x => x.key === key || subKey(x.name) === key);
  const txSubKey = (t) => { const s = shopFor(t); return s ? subKey(s.name) : ''; };
  const subOf = (t) => { const s = subAny(txSubKey(t)) || (D().subs || []).find(x => x.txId === t.id); return s && !s.off ? s : null; };
  function showShop(k) {   // Home with only this shop, all time
    Object.assign(F, { types: [], cats: [], accs: [], nw: [], tags: [], shops: [k], min: '', max: '', period: 'all' });
    Object.assign(S, { tab: 'trans', searching: false, search: '', homeMode: 'list', page: 'list' });
    document.querySelectorAll('.sheet-wrap').forEach(w => w._close && w._close()); window.scrollTo(0, 0); render();
  }
  // everything in your history that looks like a subscription, old ones too: [{ t: newest entry, n, every }]
  function subFind() {
    const by = new Map(), out = [];
    for (const t of D().txs) { const k = t.type === 'expense' && !t.feeOf && txSubKey(t); if (k && k.length >= 3 && !subAny(k)) (by.get(k) || by.set(k, []).get(k)).push(t); }
    for (const l of by.values()) {
      l.sort(sortTx); const a = l[0], c = Store.category(a.categoryId), top = c && Store.topCategory(c.id);
      const gaps = l.slice(1).map((t, i) => dayGap(t.date, l[i].date)), like = (lo, hi) => gaps.filter((g, i) => g >= lo && g <= hi && Math.abs(l[i].amount - l[i + 1].amount) <= Math.max(l[i].amount, l[i + 1].amount) * 0.2).length;
      const month = like(26, 35), year = like(350, 380);
      const known = SUB_SHOP.test(shopFor(a).name) || [c, top].some(x => x && /subscri/i.test(x.name));
      if (known || (month >= 2 && month >= gaps.length * 0.6) || (year && year === gaps.length)) out.push({ t: a, n: l.length, every: year > month ? 'year' : 'month' });
    }
    return out.sort((a, b) => sortTx(a.t, b.t));
  }
  // after saving an expense: move the due date on, or start tracking a known subscription
  async function subLearn(t, quiet) {
    const mine = subList().find(s => s.fix && s.txId === t.id);   // the payment was edited
    if (mine) { Object.assign(mine, { amount: paidOf(t), last: t.date, accountId: t.accountId, categoryId: t.categoryId || mine.categoryId }); await Store.save(); subNotify(); return; }
    const bill = subList().filter(s => s.fix && billHit(s, t)).sort((a, b) => Math.abs(a.amount - paidOf(t)) - Math.abs(b.amount - paidOf(t)))[0];
    if (bill) { await billPaid(bill, t); if (!quiet) setTimeout(() => toast(billDone(bill)), 1600); return; }
    const key = t.type === 'expense' && !(t.split && t.split.by) ? txSubKey(t) : ''; if (key.length < 3) return;
    const all = D().subs = D().subs || [], s = subAny(key);
    if (s) {
      if (s.off || s.fix) return;
      const same = s.txId === t.id, gap = s.last ? dayGap(s.last, t.date) : 99;
      if (!same && gap < (s.every === 'year' ? 300 : 20)) return;   // an extra purchase, not the next bill
      const f = subFrom(t, s.every); Object.assign(s, f, { name: s.name, key: s.key }); await Store.save(); subNotify(); return;
    }
    const c = Store.category(t.categoryId);
    if (!(SUB_SHOP.test(shopFor(t).name) || (c && /subscri/i.test(c.name))) || dayGap(t.date, today()) > 45) return;
    const n = { id: Store.uid(), ...subFrom(t) }; all.push(n); await Store.save(); subNotify();
    if (!quiet) setTimeout(() => toast(`🔁 ${n.name} added to Bills · next ${dayLabel(subDue(n))}`), 1600);
  }
  // looks like a monthly bill: same shop, about a month apart, about the same amount
  function subGuesses() {
    const by = new Map(), from = isoDate(new Date(Date.now() - 130 * 864e5));
    for (const t of D().txs) {
      if (t.type !== 'expense' || t.date < from || t.feeOf) continue;
      const k = txSubKey(t); if (k.length < 3 || subAny(k)) continue;
      (by.get(k) || by.set(k, []).get(k)).push(t);
    }
    const out = [];
    for (const l of by.values()) {
      l.sort(sortTx); const [a, b] = l;
      if (dayGap(a.date, today()) > 40) continue;
      const g = b ? dayGap(b.date, a.date) : 0, near = b && Math.abs(a.amount - b.amount) <= Math.max(a.amount, b.amount) * 0.15;
      if (SUB_SHOP.test(shopFor(a).name) || (b && l.length <= 5 && g >= 26 && g <= 35 && near)) out.push(a);
    }
    return out.slice(0, 5);
  }
  // ---------- BILLS: the same list as subscriptions (D().subs), with more to it ----------
  // fix: it keeps its own due day (else the next date follows the last payment) · vary: the amount changes · left: payments to go (EMI)
  // rem: remind so many days before · pre: ready name from BILLS · toId: paying this card is a transfer, not spending
  // prev: how it was before the last payment, so deleting that entry makes the bill due again
  const BILLS = [   // [name, picture, the bill's words in a note, its words in a category name]
    ['Dialog', '📶', /dialog/i, /phone|mobile|reload/i], ['SLT', '🌐', /\bslt\b|mobitel/i, /internet|fibre/i], ['EMI', '📱', /\bemi\b|install?ment|leasing/i, /\bemi\b|instal|leasing|\bloans?\b/i],
    ['Electricity', '💡', /\bceb\b|\bleco\b|electric/i, /electric/i], ['Water', '💧', /water\s*(board|bill)|nwsdb/i, /^water$/i], ['Rent', '🏠', /\brent\b|boarding\s*fee/i, /\brent\b|boarding\s*(or hostel\s*)?fee/i], ['Credit card', '💳', /credit\s*card/i, null]];
  const billPre = (s) => BILLS.find(b => b[0] === s.pre) || BILLS.find(b => b[2].test(s.name) || b[0].toLowerCase() === s.name.trim().toLowerCase()) || null;
  const billRem = (s) => Array.isArray(s.rem) ? s.rem : [1];
  const billDay = (d) => { const n = dayGap(today(), d); return n === 0 ? 'Today' : n === 1 ? 'Tomorrow' : `${UI.DAYS[parseDate(d).getDay()]}, ${dm(d)}${Math.abs(n) > 300 ? ' ' + d.slice(0, 4) : ''}`; };
  const billAmt = (s) => (s.vary ? 'about ' : '') + money(s.amount, false);
  const cardAcc = (a) => !!a && (a.loan || a.kind === 'card' || /\bcard\b/i.test(a.name));
  // the entry of the last payment was deleted: the bill is due again
  function billHeal() {
    const l = (D().subs || []).filter(s => s.prev && s.txId); if (!l.length) return;
    const have = new Set(D().txs.map(t => t.id));
    for (const s of l) if (!have.has(s.txId)) { const p = s.prev; delete s.prev; if (s.done) { delete s.done; delete s.off; } Object.assign(s, p); }
  }
  // could this entry be the payment of this bill?
  function billHit(s, t) {
    if (s.toId ? t.type !== 'transfer' || t.toAccountId !== s.toId : t.type !== 'expense' || t.feeOf || (t.split && t.split.by)) return false;
    if (t.id === s.txId || Math.abs(dayGap(t.date, subDue(s))) > 20) return false;
    if (s.toId) return true;   // a card is often paid in part
    if (Math.abs(paidOf(t) - s.amount) > s.amount * (s.vary ? 0.6 : 0.1)) return false;   // a small reload is not the Dialog bill
    const p = billPre(s), c = t.categoryId && Store.category(t.categoryId);
    return txSubKey(t) === s.key || !!p && (p[2].test(`${t.note || ''} ${t.shop || ''}`) || !!(p[3] && c && p[3].test(splitEmoji(c.name).label)));
  }
  async function billPaid(s, t) {
    const due = subDue(s), prev = {}; for (const k of ['due', 'last', 'txId', 'amount', 'left', 'accountId', 'categoryId']) prev[k] = s[k];
    Object.assign(s, { prev, last: t.date, txId: t.id, amount: paidOf(t), accountId: t.accountId, categoryId: t.categoryId || s.categoryId, due: nextDate(due, s.every, s.day) });
    if (s.left > 0 && !--s.left) Object.assign(s, { off: true, done: true });   // the last EMI: it stops by itself
    await Store.save(); subNotify(); if (Native.on) Native.setOne(billLater(s), null);
  }
  const billDone = (s) => s.done ? `✓ ${s.name}: that was the last payment 🎉` : `✓ ${s.name} is paid · next ${billDay(subDue(s))}`;
  // the account does not have enough for this bill. Only for accounts whose balance is kept in the app
  function billShort(s, bals) {
    const a = Store.account(s.accountId), b = a ? bals[a.id] || 0 : 0;
    return a && !s.fx && !cardAcc(a) && !isPerson(a) && b > 0 && b < s.amount ? { a, b, gap: s.amount - b } : null;
  }
  function subNotify() {
    if (!Native.on) return;
    const items = [], bals = Store.balances(); billHeal();
    for (const s of subList()) {
      let d = subDue(s); const a = Store.account(s.accountId);
      for (let i = 0; i < (s.left > 0 ? Math.min(3, s.left) : 3); i++, d = nextDate(d, s.every, s.day)) for (const r of billRem(s)) {
        const at = new Date(parseDate(d).getTime()); at.setDate(at.getDate() - r); at.setHours(9, 0, 0, 0); if (at <= new Date()) continue;
        const low = !i && billShort(s, bals);
        items.push({ at, title: `${s.name} is due ${r ? r === 1 ? 'tomorrow' : `in ${r} days` : 'today'}`, extra: { bill: s.id, due: d }, type: low ? 'bill-low' : 'bill',
          body: low ? `You need ${money(s.amount, false)}. ${accLabel(low.a)} has ${money(low.b, false)}, so ${money(low.gap, false)} is missing.` : `${s.fx || (s.vary ? 'About ' : '') + money(s.amount)}${a ? ' from ' + accLabel(a) : ''}` });
      }
    }
    weekNotify();
    return Native.setSubs(items.sort((x, y) => x.at - y.at).slice(0, 60));
  }
  const billLater = (s) => 9310 + [...s.id].reduce((a, c) => (a * 31 + c.charCodeAt(0)) % 80, 0);   // the id of its "remind me tomorrow"
  // a tap on a bill notification, or on one of its buttons
  function billTap(action, x) {
    const s = subList().find(y => y.id === (x && x.bill)); if (!s) return;
    if (x.due && s.due > x.due && s.last) return toast(`${s.name} is already paid ✓`);
    if (action === 'later') {
      const at = new Date(); at.setDate(at.getDate() + 1); at.setHours(9, 0, 0, 0);
      Native.setOne(billLater(s), { at, title: `${s.name} is not paid yet`, body: `${s.fx || (s.vary ? 'About ' : '') + money(s.amount)} · due ${billDay(subDue(s))}`, type: 'bill', extra: x });
      return toast('OK, again tomorrow at 9 AM');
    }
    if (action === 'move') { const low = billShort(s, Store.balances()); return openEditor(null, null, null, { type: 'transfer', amount: low ? Math.ceil(low.gap) : 0, toAccountId: s.accountId, note: '', banner: `For ${s.name}. Pick where the money comes from, then Save.` }); }
    openPaid(s);
  }
  const subHidden = () => { try { return JSON.parse(localStorage.getItem('subHide') || '[]'); } catch (e) { return []; } };
  const subNext = () => { billHeal(); return subList().map(s => ({ s, d: subDue(s) })).map(x => ({ ...x, n: dayGap(today(), x.d) })).sort((a, b) => a.n - b.n); };
  // on the bell: from its first reminder day until it is paid. Hidden early, it comes back the day before
  const subHide = (x) => x.s.id + x.d + (x.n > 1 ? 'e' : '');
  const subSoon = () => { const hid = subHidden(); return subNext().filter(x => x.n <= Math.max(1, ...billRem(x.s)) && !hid.includes(subHide(x))); };
  function subAdd(s) {
    openEditor(null, null, null, { type: 'expense', amount: s.fx ? 0 : s.amount, fx: s.fx, accountId: s.accountId, categoryId: s.categoryId, note: s.name + (s.fx ? ' · ' + s.fx : ''),
      banner: `🔁 ${s.name}${s.fx ? ' (' + s.fx + '). Type the rupee amount from your bank app' : '. Check the amount'}, then Save.` });
  }
  const billPic = (s) => { const p = billPre(s); return s.toId && Store.account(s.toId) ? accBadge(Store.account(s.toId)) : p ? txIcon({ type: 'expense', note: s.name }, { emoji: p[1], icon: 'receipt' }) : subIcon(s); };
  // money for the next 2 weeks, account by account
  function billCover(l) {
    const bals = Store.balances(), need = new Map(); for (const { s } of l) { const a = Store.account(s.accountId); if (a && !s.fx && !cardAcc(a) && !isPerson(a) && (bals[a.id] || 0) > 0) need.set(a.id, (need.get(a.id) || 0) + s.amount); }
    const all = [...need].map(([id, v]) => ({ a: Store.account(id), v, b: bals[id] })), low = all.filter(x => x.b < x.v);
    if (low.length) return low.map(x => `<p class="bl-low">${IC('triangle-alert', 15)} <span>${esc(accLabel(x.a))} has ${money(x.b, false)}. <b>${money(x.v - x.b, false)} is missing</b></span></p>`).join('');
    return all.length ? `<p class="bl-ok">✓ ${all.length === 1 ? `${esc(accLabel(all[0].a))} has ${money(all[0].b, false)}, enough` : 'Your accounts have enough'}</p>` : '';
  }
  function openSubs() {
    sheet(`<div class="sheet-body bl"><div class="vo-head"><h3>Bills</h3><button class="add-x" id="bl-x" aria-label="Close">${IC('x', 20)}</button></div><div id="subs"></div></div><div class="ed-foot"><button class="save-big" id="sub-new">${IC('plus', 20)} Add a bill</button></div>`, { full: true, onMount: (el, close) => {
      const box = el.querySelector('#subs'), then = (fn) => { close(); setTimeout(fn, 230); }; let perm = 'granted';
      const paint = () => {
        const l = subNext(), g = subGuesses(), two = l.filter(x => x.n <= 14), sum = (a) => a.reduce((t, { s }) => t + s.amount, 0);
        const [y, m] = curMonth(), from = mStart(y, m), paid = (D().subs || []).filter(s => (!s.off || s.done) && s.last >= from && s.last <= today()).map(s => ({ s, t: D().txs.find(t => t.id === s.txId) })).filter(x => x.t).sort((a, b) => b.t.date.localeCompare(a.t.date));
        const month = l.reduce((t, { s }) => t + (s.every === 'year' ? s.amount / 12 : s.amount), 0);
        const row = ({ s, d, n }) => `<button class="bl-row" data-s="${esc(s.id)}">${billPic(s)}<span><b>${esc(s.name)}</b><small${n < 0 ? ' class="exp"' : ''}>${esc(billDay(d))}${Math.abs(n) > 1 ? ' · ' + subWhen(n) : ''}</small></span><span class="bl-amt"><b>${billAmt(s)}</b><small>${s.fx ? esc(s.fx) : s.left ? `${s.left} payment${s.left > 1 ? 's' : ''} left` : s.every === 'year' ? 'yearly' : ''}</small></span></button>`;
        const part = (t, a) => a.length ? `<div class="bl-h"><span>${t}</span><small>${money(sum(a), false)}</small></div><div class="card bl-list">${a.map(row).join('')}</div>` : '';
        box.innerHTML = (l.length ? `<div class="bl-top"><small>To pay in the next 2 weeks</small><b>${money(sum(two), false)}</b>${billCover(two)}</div>` : `<div class="bl-none"><i>🧾</i><b>No bills yet</b><p class="muted">Add Dialog, electricity, EMI or rent once. The app reminds you before each one.</p></div>`)
          + part('Not paid yet', l.filter(x => x.n < 0)) + part('Next 7 days', l.filter(x => x.n >= 0 && x.n <= 7)) + part('Later', l.filter(x => x.n > 7))
          + (paid.length ? `<div class="bl-h"><span>Paid in ${MONTH_FULL[m]}</span><small>${money(paid.reduce((a, x) => a + paidOf(x.t), 0), false)}</small></div><div class="card bl-list">${paid.map(({ s, t }) => `<button class="bl-row" data-t="${esc(t.id)}">${billPic(s)}<span><b>${esc(s.name)}</b><small>${esc(billDay(t.date))}${s.done ? ' · last payment' : ''}</small></span><span class="bl-amt inc"><b>✓ ${money(paidOf(t), false)}</b></span></button>`).join('')}</div>` : '')
          + (g.length ? `<label class="lbl">Looks like a bill</label>${g.map(t => `<div class="card sub-item"><span><b>${esc(shopFor(t).name)}</b><small>${money(t.amount, false)} · ${esc(dayLabel(t.date))}</small></span><span><button class="btn" data-no="${esc(t.id)}">No</button> <button class="btn primary" data-yes="${esc(t.id)}">＋ Add</button></span></div>`).join('')}` : '')
          + `<button class="btn block" id="sub-find">🔍 Find in my old entries</button>${l.length ? `<p class="muted small">All together about ${money(month, false)} a month.</p>` : ''}`
          + (Native.on ? perm === 'granted' ? '<p class="muted small">🔔 Reminders come at 9 AM.</p>' : '<button class="btn primary block" id="sub-perm">🔔 Allow notifications</button><p class="muted small">Needed to remind you.</p>'
            : '<p class="muted small">🔔 Reminders show under the 🔔 on Home. The Android app also sends a notification at 9 AM.</p>');
        const tx = (id) => D().txs.find(t => t.id === id), add = async (id, off) => { (D().subs = D().subs || []).push({ id: Store.uid(), ...subFrom(tx(id)), ...(off ? { off: true } : {}) }); await Store.save(); subNotify(); paint(); };
        $$('[data-s]', box).forEach(b => b.onclick = () => then(() => openPaid(subList().find(s => s.id === b.dataset.s), openSubs)));
        $$('[data-t]', box).forEach(b => b.onclick = () => then(() => openEditor(tx(b.dataset.t))));
        $$('[data-yes]', box).forEach(b => b.onclick = () => add(b.dataset.yes));
        $$('[data-no]', box).forEach(b => b.onclick = () => add(b.dataset.no, true));
        box.querySelector('#sub-find').onclick = () => then(openSubFind);
        const p = box.querySelector('#sub-perm'); if (p) p.onclick = async () => { perm = await Native.notifState(true); if (perm !== 'granted') toast('Allow it in phone Settings → Apps → MoneyTalk → Notifications'); subNotify(); paint(); };
      };
      el.querySelector('#bl-x').onclick = close; el.querySelector('#sub-new').onclick = () => then(() => editSub(null));
      paint();
      if (Native.on) Native.notifState(false).then(p => { perm = p; paint(); });
    } });
  }
  // "Paid": check the amount, then it becomes a normal expense (or a transfer to the card)
  function openPaid(s, after) {
    const due = subDue(s), near = (t) => Math.abs(dayGap(t.date, due)) <= 10 && Math.abs(paidOf(t) - s.amount) < 1 && t.accountId === s.accountId, used = new Set((D().subs || []).map(x => x.txId));
    let acc = s.accountId, cat = s.categoryId && Store.category(s.categoryId) && !Store.category(s.categoryId).deleted ? s.categoryId : billCat(billPre(s), s.name), day = today(), amt = s.fx ? '' : +(+s.amount).toFixed(2);
    // the bank SMS (or you) may have added it already
    let hit = D().txs.filter(t => !used.has(t.id) && (billHit(s, t) || (t.type === 'expense' && !s.toId && near(t)))).sort(sortTx)[0] || null;
    sheet('<div class="sheet-body bl-paid"></div>', { onMount: (el, close) => {
      const box = el.querySelector('.bl-paid'), end = (msg) => { close(); render(); toast(msg); if (after) setTimeout(after, 260); };
      const paint = () => {
        const a = Store.account(acc), n = dayGap(today(), due);
        box.innerHTML = `<div class="bl-ph">${billPic(s)}<span><h3>Paid ${esc(s.name)}?</h3><small class="muted">Due ${esc(billDay(due))}${Math.abs(n) > 1 ? ' · ' + subWhen(n) : ''}</small></span><button class="link-btn" data-a="edit">Edit bill</button></div>
          ${hit ? `<div class="bl-hit"><b>Is this the payment?</b>${txRow(hit).replace('data-tx=', 'data-x=')}<div class="row-btns"><button class="btn" data-a="no">No</button><button class="btn primary" data-a="yes">Yes, this is it</button></div><small>Then nothing is added twice.</small></div>`
          : `<label class="bl-big"><span>Rs.</span><input id="bl-amt" inputmode="decimal" value="${amt}" placeholder="0" aria-label="Amount"></label><p class="muted small center">${s.fx ? `${esc(s.fx)}. Type the rupee amount from your bank app` : s.vary ? 'Last time’s amount. Type the new one' : 'Tap the amount to change it'}</p>
          <button class="big-row" data-a="acc">${a ? accBadge(a) : `<i class="badge li-b">${IC('wallet', 20)}</i>`}<span><small>Paid from</small>${a ? esc(accLabel(a)) : 'Pick an account'}</span><u>›</u></button>
          ${s.toId ? '' : `<button class="big-row" data-a="cat">${cat ? txIcon({ type: 'expense', categoryId: cat }, catInfo({ type: 'expense', categoryId: cat })) : `<i class="badge li-b">${IC('tag', 20)}</i>`}<span><small>Category</small>${cat ? esc(catLabel(cat)) : 'Pick a category'}</span><u>›</u></button>`}
          <button class="big-row" data-a="day"><i class="badge li-b">${IC('calendar', 20)}</i><span><small>Date</small>${esc(dayLabel(day))}</span><u>›</u></button>
          <button class="save-big" data-a="ok">✓ Save as paid</button><button class="link-btn" data-a="close">Not yet</button>`}`;
        const on = (k, fn) => { const b = box.querySelector(`[data-a=${k}]`); if (b) b.onclick = fn; }, inp = box.querySelector('#bl-amt');
        if (inp) { const fit = () => { inp.style.width = Math.max(2, inp.value.length + 0.6) + 'ch'; }; fit(); inp.onfocus = () => inp.select(); inp.oninput = () => { amt = inp.value; fit(); }; }
        on('edit', () => { close(); setTimeout(() => editSub(s, null, null, after), 230); }); on('close', () => { close(); if (after) setTimeout(after, 230); });
        on('no', () => { hit = null; paint(); }); on('yes', async () => { await billPaid(s, hit); end(billDone(s)); });
        on('acc', () => chooseAccount('Paid from', { type: 'expense', cur: acc, skip: s.toId }, (v) => { acc = v; paint(); }));
        on('cat', () => pickCategory('expense', (v) => { cat = v; paint(); })); on('day', () => chooseDay(day, (v) => { day = v; paint(); }));
        on('ok', async (e) => {
          const v = Math.round(parseFloat(String(amt).replace(/,/g, '')) * 100) / 100;
          if (!(v > 0)) return toast('Type the amount'); if (!Store.account(acc)) return toast('Pick an account'); if (!s.toId && !cat) return toast('Pick a category');
          e.currentTarget.disabled = true; const nw = catNw(cat), base = { amount: v, accountId: acc, date: day, time: Date.now(), note: s.name + (s.fx ? ' · ' + s.fx : '') };
          const t = s.toId ? { ...base, type: 'transfer', toAccountId: s.toId } : { ...base, type: 'expense', categoryId: cat, ...(nw ? { nw } : {}) };
          await Store.upsertTx(t); await billPaid(s, t); end(billDone(s)); if (Native.on && Drive.due(D())) driveBackup(true);
        });
      };
      paint();
    } });
  }
  // the category a ready bill usually belongs to
  function billCat(p, name) {
    const cats = D().categories.filter(c => c.type === 'expense' && !c.deleted && !c.pj && (!c.parentId || !(Store.category(c.parentId) || { deleted: true }).deleted)), lab = (c) => splitEmoji(c.name).label.trim();
    const hit = p && p[3] && (cats.find(c => c.parentId && p[3].test(lab(c))) || cats.find(c => p[3].test(lab(c)))); return (hit || (SUB_SHOP.test(name || '') && (cats.find(c => /^streaming|^software/i.test(lab(c)) && !/ai/i.test(name)) || cats.find(c => /subscri/i.test(lab(c))))) || cats.find(c => !c.parentId && /^(bills?|utilities)\b/i.test(lab(c))) || {}).id || null;
  }
  function openSubFind() {
    sheet(`<div class="sheet-body"><h3>🔍 Found in your entries</h3><div id="sf"></div></div>`, { full: true, onMount: (el, close) => {
      const box = el.querySelector('#sf');
      const paint = () => {
        const l = subFind();
        box.innerHTML = (l.length ? '<p class="muted small">Add the ones you still pay. Tap a name to see its entries.</p>' : '<p class="muted center">Nothing more found. You can also open any old entry and tap "Make it a subscription".</p>')
          + l.map(({ t, n, every }, i) => { const ago = dayGap(t.date, today()), old = ago > (every === 'year' ? 400 : 45);
            return `<div class="card sub-item"><button class="sf-n" data-see="${i}">${txIcon(t, catInfo(t))}<span><b>${esc(shopFor(t).name)}</b><small>${n} payment${n > 1 ? 's' : ''} · last ${esc(dayLabel(t.date))}${old ? ' · maybe stopped' : ''}</small></span></button>
              <span class="sub-amt sf-a"><b>${money(t.amount, false)}</b><button class="btn primary" data-add="${i}">＋ Add</button></span></div>`; }).join('');
        $$('[data-see]', box).forEach(b => b.onclick = () => { const k = shopFor(l[+b.dataset.see].t).k; close(); setTimeout(() => showShop(k), 230); });
        $$('[data-add]', box).forEach(b => b.onclick = () => { const x = l[+b.dataset.add]; editSub(null, x.t, x.every, paint); });
      };
      paint();
    } });
  }
  // s = one to change · from = make it out of this entry
  function editSub(s, from, how, after) {
    const pre = from && subFrom(from, how || 'month'), preDue = (ev) => { const p = subFrom(from, ev); let d = p.due, i = 0; while (d < today() && i++ < 600) d = nextDate(d, ev, p.day); return d; };   // an old entry: the next date that is still to come
    const accs = D().accounts.filter(a => !a.hidden && !isPerson(a)).sort((a, b) => a.order - b.order), cards = accs.filter(cardAcc);
    const src = s || pre || {}, st = { pre: s ? s.pre || '' : '', name: src.name || '', amt: src.amount ? +(+src.amount).toFixed(2) : '', vary: !!src.vary, due: s ? subDue(s) : from ? preDue(how || 'month') : '', every: s ? s.every : how || 'month', left: s && s.left || 0, rem: s ? [...billRem(s)] : from ? [1] : [3, 1],
      acc: s ? s.accountId : pre && accs.some(a => a.id === pre.accountId) ? pre.accountId : (accs.find(a => a.id === usualAcc('expense')) || accs[0] || {}).id, toId: s && s.toId || '', touched: false };
    sheet(`<div class="sheet-body bl"><div class="vo-head"><h3>${s ? 'Edit bill' : from ? 'Make it a bill' : 'Add a bill'}</h3><button class="add-x" id="sb-x" aria-label="Close">${IC('x', 20)}</button></div><div id="sb"></div></div><div class="ed-foot"><button class="save-big" id="sb-ok">✓ Save</button></div>`, { full: true, onMount: (el, close) => {
      const box = el.querySelector('#sb'), chip = (k, v, on, t) => `<button class="chip ${on ? 'sel' : ''}" data-k="${k}" data-v="${esc(v)}">${t}</button>`;
      const emi = () => st.left > 0 || (BILLS.find(b => b[0] === st.pre) || [])[0] === 'EMI';
      const paint = () => {
        box.innerHTML = `${s || from ? '' : `<div class="chip-row wrap">${BILLS.map(b => chip('pre', b[0], st.pre === b[0], `${b[1]} ${b[0]}`)).join('')}</div>`}
          <label class="lbl">Name</label><input class="input" id="sb-name" value="${esc(st.name)}" placeholder="e.g. Dialog, Gym, School van" maxlength="40">
          ${st.pre === 'Credit card' || st.toId ? `<label class="lbl">Which card? <span class="lbl-hint">paying it is a transfer, not new spending</span></label><div class="chip-row wrap">${cards.map(a => chip('to', a.id, st.toId === a.id, accName(a))).join('')}${chip('to', '', !st.toId, 'Not in the app')}</div>` : ''}
          <label class="lbl">Amount in rupees</label><input class="input" id="sb-amt" inputmode="decimal" value="${st.amt}" placeholder="e.g. 1500">
          <div class="chip-row wrap bl-gap">${chip('vary', '', !st.vary, 'Same every time')}${chip('vary', '1', st.vary, 'It changes')}</div>
          <label class="lbl">Next payment</label><input class="input" type="date" id="sb-due" value="${st.due}">
          <div class="chip-row wrap bl-gap">${chip('every', 'month', st.every === 'month', 'Monthly')}${chip('every', 'year', st.every === 'year', 'Yearly')}</div>
          ${emi() ? `<label class="lbl">Payments left <span class="lbl-hint">then it stops by itself</span></label><div class="bl-step"><button data-n="-1" aria-label="One less">−</button><input id="sb-left" inputmode="numeric" value="${st.left || ''}" placeholder="No end" aria-label="Payments left"><button data-n="1" aria-label="One more">＋</button></div>` : ''}
          <label class="lbl">Remind me</label><div class="chip-row wrap">${[[3, '3 days before'], [1, '1 day before'], [0, 'On the day']].map(([v, t]) => chip('rem', v, st.rem.includes(v), t)).join('')}</div>
          <label class="lbl">Paid from</label><div class="chip-row wrap">${accs.filter(a => a.id !== st.toId).map(a => chip('acc', a.id, st.acc === a.id, accName(a))).join('')}</div>
          ${s ? '<button class="btn danger block" id="sb-del">Stop this bill</button>' : ''}`;
        const v = (id) => box.querySelector(id); v('#sb-name').oninput = (e) => { st.name = e.target.value; }; v('#sb-amt').oninput = (e) => { st.amt = e.target.value; }; v('#sb-due').onchange = (e) => { st.due = e.target.value; st.touched = true; };
        const lf = v('#sb-left'); if (lf) { lf.oninput = () => { st.left = Math.min(600, parseInt(lf.value) || 0); }; $$('[data-n]', box).forEach(b => b.onclick = () => { st.left = Math.max(0, st.left + +b.dataset.n); lf.value = st.left || ''; }); }
        $$('[data-k]', box).forEach(b => b.onclick = () => {
          const k = b.dataset.k, x = b.dataset.v;
          if (k === 'pre') { if (!st.name || BILLS.some(y => y[0] === st.name)) st.name = x; st.pre = x; st.vary = ['Electricity', 'Water', 'Credit card'].includes(x); st.toId = x === 'Credit card' && cards.length ? cards[0].id : ''; if (x !== 'EMI') st.left = 0; if (st.acc === st.toId) st.acc = (accs.find(a => a.id !== st.toId) || {}).id; }
          else if (k === 'to') { st.toId = x; if (st.acc === x) st.acc = (accs.find(a => a.id !== x) || {}).id; } else if (k === 'vary') st.vary = !!x; else if (k === 'every') { st.every = x; if (from && !st.touched) st.due = preDue(x); }
          else if (k === 'rem') { const n = +x; st.rem = st.rem.includes(n) ? st.rem.filter(y => y !== n) : [...st.rem, n]; } else st.acc = x;
          const sc = el.querySelector('.sheet-body'), top = sc.scrollTop; paint(); sc.scrollTop = top;
        });
        const del = v('#sb-del'); if (del) del.onclick = () => { s.off = true; delete s.prev; if (Native.on) Native.setOne(billLater(s), null); done(`${s.name} is stopped`); };
      };
      const done = async (msg) => {
        await Store.save(); close(); toast(msg); render(); if (after) after(); else setTimeout(openSubs, 260);
        if (Native.on && D().subs.some(x => !x.off)) await Native.notifState(true).catch(() => {}); subNotify();
      };
      el.querySelector('#sb-x').onclick = close;
      el.querySelector('#sb-ok').onclick = () => {
        const name = st.name.trim(), amount = Math.round(parseFloat(String(st.amt).replace(/,/g, '')) * 100) / 100, due = st.due;
        if (!name) return toast('Type a name'); if (!(amount > 0)) return toast(st.vary ? 'Type about how much it is' : 'Type the amount'); if (!due) return toast('Pick the next payment date');
        const fix = (s ? s.fix : !from) || st.touched || st.left > 0;
        const v = { name, amount, every: st.every, accountId: st.acc, vary: st.vary, left: st.left, rem: [...st.rem].sort((a, b) => b - a), pre: st.pre, toId: st.toId, ...(fix ? { fix: true } : {}), ...(s && due === subDue(s) ? {} : { due, day: +due.slice(8) }) };
        if (s) { if (v.due) delete s.prev; Object.assign(s, v); }
        else {
          const all = D().subs = D().subs || [], key = pre && pre.key || subKey(name), old = subAny(key), n = { ...(pre ? { fx: pre.fx, categoryId: pre.categoryId, txId: pre.txId, last: pre.last } : { categoryId: st.toId ? null : billCat(billPre({ name, pre: st.pre }), name) }), ...v };
          if (old && (old.off || from)) { delete old.prev; delete old.done; Object.assign(old, n, { off: false }); }
          else { let k = key; if (old) for (let i = 2; subAny(k); i++) k = key + ' ' + i; all.push({ id: Store.uid(), fx: '', ...n, key: k }); }   // two EMIs, two Dialog numbers
        }
        done('Saved');
      };
      paint();
    } });
  }

  // ---------- BALANCE CHECK ----------
  // People's Bank SMS end with the balance (Av_Bal). Keep the newest one per account and compare it with the app.
  function noteBal(text, ms, sender) {
    const r = Sms.parse(text, sender); if (!r || r.balanceAfter == null) return false;
    const a = ownAccount(r, text).acc; if (!a) return false;
    const w = new Date(ms || Date.now()), at = r.date ? r.date + ' ' + (r.time || '00:00') : isoDate(w) + ' ' + [w.getHours(), w.getMinutes(), w.getSeconds()].map(pad).join(':');   // no time in the SMS: when it arrived
    const all = D().settings.bankBal = D().settings.bankBal || {}, old = all[a.id];
    if (old && (old.at > at || (old.at === at && old.bal === r.balanceAfter))) return false;
    all[a.id] = { bal: r.balanceAfter, at }; return true;
  }
  function balDiff(id) {
    const b = (D().settings.bankBal || {})[id], a = Store.account(id); if (!b || !a) return null;
    const day = b.at.slice(0, 10);
    let app = Store.balances()[id] || 0;
    for (const t of D().txs) if (t.date > day) app -= Store.effect(t, id);   // newer than the SMS: the bank did not know it yet
    return { a, b, day, app, diff: +(b.bal - app).toFixed(2) };
  }
  const balKey = (x) => x.a.id + '|' + x.b.at + '|' + Math.round(x.diff);
  function balOff() {
    if (smsFresh().length || smsSame().some(x => x.ask)) return null;   // first add the SMS that are waiting
    return Object.keys(D().settings.bankBal || {}).map(balDiff).find(x => x && Math.abs(x.diff) >= 1 && dayGap(x.day, today()) <= 30 && localStorage.getItem('balHide') !== balKey(x)) || null;
  }
  function openBal(id) {
    const x = balDiff(id); if (!x) return;
    const low = x.diff < 0, gap = money(Math.abs(x.diff));
    const twice = D().txs.filter(t => t.date <= x.day && dayGap(t.date, x.day) <= 60 && Math.abs(Store.effect(t, id) + x.diff) < 0.01).sort(sortTx).slice(0, 3);
    sheet(`<div class="sheet-body"><h3>⚖️ ${esc(x.a.name)}</h3>
      <div class="bal-rows"><div><span>Bank SMS <small>${esc(dayLabel(x.day))} ${esc(x.b.at.slice(11, 16))}</small></span><b>${money(x.b.bal, false)}</b></div>
        <div><span>This app <small>up to that day</small></span><b>${money(x.app, false)}</b></div>
        <div><span>Difference</span><b class="${low ? 'exp' : 'inc'}">${low ? '−' : '+'}${money(Math.abs(x.diff), false)}</b></div></div>
      <p class="small">${low ? `The bank has ${gap} less. You may have missed a payment or a bank charge, or added money in twice.` : `The bank has ${gap} more. You may have missed money coming in, or added a payment twice.`}</p></div>
      ${twice.length ? `<div class="sheet-body"><label class="lbl">Same amount as the difference. Added twice?</label></div><div class="list sheet-list">${dayGroups(twice)}</div>` : ''}
      <div class="sheet-body"><button class="btn primary block" data-a="see">Look through the entries</button>
        <button class="btn block" data-a="fix">Make the app match the bank</button>
        <button class="link-btn" data-a="hide">Hide until the next bank SMS</button>
        <p class="muted small">"Make the app match" adds one balance correction. You choose if it counts as spending or income.</p></div>`, { full: true, onMount: (el, close) => {
        $$('[data-tx]', el).forEach(b => b.onclick = () => { close(); setTimeout(() => openEditor(D().txs.find(t => t.id === b.dataset.tx)), 230); });
        el.querySelector('[data-a=see]').onclick = () => { close(); setTimeout(() => openAccount(id), 230); };
        el.querySelector('[data-a=hide]').onclick = () => { localStorage.setItem('balHide', balKey(x)); close(); render(); };
        el.querySelector('[data-a=fix]').onclick = () => { close(); setTimeout(() => openAdjust(id, { diff: x.diff, date: x.day, note: 'Balance correction (bank SMS)' }), 230); };
      } });
  }

  // ---------- DAILY REMINDERS ----------
  // Saved on this phone. A web app can't wake itself up at a set time, so the phone alert comes from
  // a repeating calendar event; the app also nudges you when you open it and while it's open.
  const DAYS = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];
  const RD = ['SU', 'MO', 'TU', 'WE', 'TH', 'FR', 'SA'];
  const REM = () => ({ on: true, times: ['20:00'], days: [0, 1, 2, 3, 4, 5, 6] });   // on until the person turns it off
  function remGet() {
    try { return Object.assign(REM(), JSON.parse(localStorage.getItem('reminder') || '{}')); } catch (e) { return REM(); }
  }
  const remSet = (r) => { localStorage.setItem('reminder', JSON.stringify(r)); return remRefresh(); };
  const time12 = (t) => { const [h, m] = t.split(':').map(Number); return `${((h + 11) % 12) + 1}:${pad(m)} ${h < 12 ? 'AM' : 'PM'}`; };
  const remSummary = (r) => !r.on ? 'Off' : r.times.map(time12).join(', ') + (r.days.length === 7 ? ' · every day' : ' · ' + r.days.map(d => DAYS[d]).join(' '));
  // What the reminder says. How (learned from Duolingo's published work): one real fact, a new line every day,
  // stronger after some empty days, then it goes quiet. Every line must be TRUE: no invented losses, nothing about stolen or deleted money.
  // g = days in a row with nothing added (that day too), n = logging streak it would end, left = money left this month when the app was last open
  function remText(g, n, left, last, turn) {
    if (last) return ['🔕 Last reminder from us', `${g} days with nothing added. We stop here, but your spending does not. Open MoneyTalk to start again.`];
    const m = left > 0 ? money(left) : '';
    const l = g < 2 ? [
      ['⚠️ Nothing added today', 'Money you don\'t write down is money you lose track of. It takes 10 seconds.'],
      n > 2 ? [`🔥 Your ${n}-day streak ends at midnight`, 'Add one thing you spent today to save it.'] : ['💸 Where did today\'s money go?', 'Write it down now. Tomorrow you may not remember.'],
      m ? [`👀 ${m} left this month. Sure?`, 'You added nothing today, so this number can be wrong. Check it now.'] : ['👀 Is your money still OK?', 'You added nothing today, so the app can\'t tell you.'],
      ['🕳️ Small spending makes big holes', 'Tea, bus, snacks. Add today\'s before you forget it.'],
    ] : g < 4 ? [
      [`⚠️ ${g} days with nothing added`, 'You are losing track of your money. Add what you remember now.'],
      m ? [`🚨 Is ${m} really still left?`, `${g} days are missing. You could be spending too much and not see it.`] : ['🚨 You could be spending too much', `${g} days are missing, so the app can't see it.`],
      ['😬 Your month has holes in it', `${g} days are missing. The longer you wait, the less you remember.`],
    ] : [
      [`🚨 ${g} days without writing your spending`, 'This is how a month\'s money disappears without you noticing.'],
      ['😟 Can you say where your money went?', `${g} days are empty. Take it back with just one entry.`],
      ['⏳ Month end will come. Will your money last?', `${g} days are missing, so the app can't warn you.`],
    ];
    return l[turn % l.length];
  }
  // the next 7 reminder days, each with its text: [{ at, date, title, body }]. A day with something added has none
  function remPlan() {
    const r = remGet(), out = []; if (!r.on || (!D().settings.tpl && D().txs.every(t => t.shT))) return out;   // not set up yet
    const td = today(), days = logDays(), past = [...days].filter(d => d <= td).sort().pop() || addDays(td, -1);
    const s = D().settings.hideSave ? 0 : logStreak().n, [y, m] = curMonth(), end = mEnd(y, m), ml = monthLeft(), left = ml.inc ? ml.left : 0;
    for (let i = 0, k = 0; k < 7 && i < 60; i++) {
      const date = addDays(td, i); if (days.has(date) || !r.days.includes(parseDate(date).getDay())) continue;
      const ats = [...r.times].sort().map(t => new Date(date + 'T' + t)).filter(at => at > new Date()); if (!ats.length) continue;
      k++; const g = daysFrom(past, date);
      ats.forEach((at, j) => { const [title, body] = remText(g, s, date <= end ? left : 0, k === 7 && j === ats.length - 1, Math.round(parseDate(date) / 864e5) + j); out.push({ at: at.getTime(), date, title, body }); });
    }
    return out;
  }
  const remRefresh = () => Store.ready.then(() => { scheduleReminder(); return remToWorker(); });
  let remT = null;
  const remSoon = () => { clearTimeout(remT); remT = setTimeout(() => { remT = null; remRefresh(); }, 600); };   // after every save: something added = no reminder today
  // Android 13+ needs a yes for notifications: ask once, when nothing else is open
  async function remAsk() {
    if (!Native.on || !remGet().on || localStorage.getItem('remAsk') || !D().txs.length) return;
    if (await Native.notifState(false) !== 'default' || document.querySelector('#sheet-root .sheet-wrap')) return;
    localStorage.setItem('remAsk', '1');
    if (await UI.confirm('Remind you every day?', `If you add nothing by ${time12(remGet().times[0])}, MoneyTalk sends you a notification.`, 'Yes, remind me')) { await Native.notifState(true); remRefresh(); }
  }
  // a reminder notification, or one of its buttons, was tapped
  async function remTap(action, x) {
    await Store.ready; document.querySelectorAll('#sheet-root .sheet-wrap').forEach(w => w.remove());
    if (action === 'none') { if (x.date === today()) { await checkIn(); render(); return toast('OK, nothing spent today ✓'); } return toast('That reminder was from another day'); }
    if (action === 'add') return openEditor(null, x.date);
    if (!logDays().has(today())) openReminderNow(new Date(x.at).toTimeString().slice(0, 5));
  }
  // the latest reminder time that has already passed today (or null)
  function dueReminder() {
    const r = remGet(); if (!r.on || !r.days.includes(new Date().getDay()) || logDays().has(today())) return null;
    const now = new Date(), hm = pad(now.getHours()) + ':' + pad(now.getMinutes());
    const passed = r.times.filter(t => t <= hm).sort().pop();
    if (!passed) return null;
    if (localStorage.getItem('remDismissed') === today() + ' ' + passed) return null;
    return passed;
  }
  let remTimer = null;
  function scheduleReminder() {
    clearTimeout(remTimer);
    const x = remPlan()[0]; if (!x || x.at - Date.now() > 2 ** 31 - 1) return;
    remTimer = setTimeout(() => {
      if (S.tab === 'trans' && !document.querySelector('#sheet-root .sheet-wrap')) render();
      if (Native.on) { /* Android shows the notification itself */ }
      else if (window.Notification && Notification.permission === 'granted' && navigator.serviceWorker) {
        navigator.serviceWorker.ready.then(reg => reg.showNotification(x.title, { body: x.body, icon: 'icons/icon-192.png', tag: 'daily-reminder' })).catch(() => {});
      } else toast(x.title);
      scheduleReminder();
    }, x.at - Date.now() + 500);
  }
  // hand the reminder settings to the service worker so it can check in the background
  async function remToWorker() {
    const r = remGet();
    const list = remPlan();
    if (Native.on) return Native.setReminders(r.on, list);
    try {
      const c = await caches.open('pl-settings');
      await c.put('/__reminder', new Response(JSON.stringify({ on: r.on, list }), { headers: { 'Content-Type': 'application/json' } }));
    } catch (er) {}
    try {
      const reg = await navigator.serviceWorker.ready;
      if (!reg.periodicSync) return 'unsupported';
      if (!r.on) { await reg.periodicSync.unregister('daily-reminder'); return 'off'; }
      const p = await navigator.permissions.query({ name: 'periodic-background-sync' });
      if (p.state !== 'granted') return 'denied';
      await reg.periodicSync.register('daily-reminder', { minInterval: 60 * 60 * 1000 });
      return 'ok';
    } catch (er) { return 'unsupported'; }
  }
  async function testNotification() {
    if (Native.on) { toast(await Native.testNotification() ? 'Sent — check your notifications' : 'Notifications are blocked — allow them in phone Settings'); return; }
    if (!window.Notification) { toast('This phone does not support notifications here'); return; }
    if (Notification.permission === 'default') await Notification.requestPermission();
    if (Notification.permission !== 'granted') { toast('Notifications are blocked — allow them in phone Settings'); return; }
    try {
      const reg = await navigator.serviceWorker.ready;
      await reg.showNotification('MoneyTalk', { body: "This is how your reminder will look 💰", icon: 'icons/icon-192.png', badge: 'icons/icon-192.png', tag: 'test-reminder' });
      toast('Sent — check your notifications');
    } catch (er) { toast('Could not show a notification: ' + er.message); }
  }
  function openReminders() {
    const r = remGet();
    let nperm = 'default', paint = () => {};
    if (Native.on) Native.notifState(false).then(st => { nperm = st; if (document.querySelector('#rem-body')) paint(); });
    sheet(`<div class="sheet-body rem-sheet"><h3>⏰ Daily reminder</h3><div id="rem-body"></div></div>`, { full: true, onMount: (el, close) => {
      const body = el.querySelector('#rem-body');
      paint = () => {
        const perm = Native.on ? nperm : !window.Notification ? 'unsupported' : Notification.permission;
        body.innerHTML = `
          <label class="check rem-on"><input type="checkbox" id="rem-on" ${r.on ? 'checked' : ''}> Remind me if I added nothing that day</label>
          <div class="${r.on ? '' : 'rem-off'}">
          <label class="lbl">Times</label>
          <div class="chip-row wrap">${r.times.map((t, i) => `<button class="chip sel" data-rt="${i}">${time12(t)}${r.times.length > 1 ? ' ✕' : ''}</button>`).join('')}
            <label class="chip ghost rem-addtime">＋ Add time<input type="time" id="rem-time"></label></div>
          <div class="chip-row wrap rem-quick">${['13:00', '20:00', '21:00', '22:00'].filter(t => !r.times.includes(t)).map(t => `<button class="chip" data-qt="${t}">${time12(t)}</button>`).join('')}</div>
          <label class="lbl">Days</label>
          <div class="chip-row wrap">${[1, 2, 3, 4, 5, 6, 0].map(d => `<button class="chip day-chip ${r.days.includes(d) ? 'sel' : ''}" data-rd="${d}">${DAYS[d]}</button>`).join('')}</div>
          <div class="rem-card">
            <b>🔔 Notifications</b>
            <p class="small" id="rem-perm">${perm === 'unsupported' ? '❌ Not supported on this phone/browser.'
              : perm === 'granted' ? '✅ Allowed' : perm === 'denied'
              ? '🚫 Blocked. Turn them on in phone <b>Settings → Apps → MoneyTalk → Notifications</b>.' : 'Not allowed yet.'}</p>
            ${perm === 'default' || (Native.on && perm === 'denied') ? '<button class="btn primary block" id="rem-allow">🔔 Allow notifications</button>' : ''}
            <button class="btn block" id="rem-test">Send a test notification</button>
            <p class="muted small" id="rem-bg">Checking background reminders…</p>
          </div>
          <p class="muted small">After your reminder time the reminder also shows under the 🔔 on Home (tap ✕ to hide it for the day)${Native.on ? '' : window.Notification ? ', and pops a notification if the app is open' : ''}.</p>
          </div>`;
        body.querySelector('#rem-on').onchange = async (e) => {
          r.on = e.target.checked; remSet(r); paint();
          if (r.on && Native.on) { nperm = await Native.notifState(true); remSet(r); paint(); }
          else if (r.on && window.Notification && Notification.permission === 'default') { try { await Notification.requestPermission(); } catch (er) {} }
        };
        $$('[data-rt]', body).forEach(b => b.onclick = () => { if (r.times.length < 2) return; r.times.splice(+b.dataset.rt, 1); remSet(r); paint(); });
        $$('[data-qt]', body).forEach(b => b.onclick = () => { r.times.push(b.dataset.qt); r.times.sort(); remSet(r); paint(); });
        body.querySelector('#rem-time').onchange = (e) => { const v = e.target.value; if (v && !r.times.includes(v)) { r.times.push(v); r.times.sort(); remSet(r); paint(); } };
        $$('[data-rd]', body).forEach(b => b.onclick = () => {
          const d = +b.dataset.rd, i = r.days.indexOf(d);
          if (i >= 0) { if (r.days.length > 1) r.days.splice(i, 1); } else r.days.push(d);
          r.days.sort(); remSet(r); paint();
        });
        const al = body.querySelector('#rem-allow'); if (al) al.onclick = async () => { if (Native.on) nperm = await Native.notifState(true); else await Notification.requestPermission(); paint(); };
        body.querySelector('#rem-test').onclick = async () => { await testNotification(); paint(); };
        remToWorker().then(st => { const el2 = body.querySelector('#rem-bg'); if (!el2) return;
          el2.innerHTML = st === 'ok' && Native.on ? '✅ Reminders are set. They arrive on time, even when the app is closed.'
            : st === 'ok' ? '✅ Background reminders are on. When the app is closed, Android lets it check a few times a day, so a reminder can come a little after the set time.'
            : st === 'off' ? 'Turn the reminder on to start background checks.'
            : st === 'denied' && Native.on ? '⚠️ Allow notifications above so the reminder can pop up.'
            : st === 'denied' ? '⚠️ Your phone is not letting the app check in the background yet (Android allows it once you use the app regularly). Until then you get the reminder when you open the app, or right on time if the app is open.'
            : '⚠️ This phone/browser does not allow background checks, so the reminder pops up when the app is open at that time, or when you next open it.'; });
      };
      paint();
    } });
  }

  // ---------- BUDGETS · SAFE TO SPEND · TAGGING ----------
  const budgetCats = () => D().categories.filter(c => c.type === 'expense' && !c.parentId && !c.deleted && !c.pj && +c.budget > 0).sort((x, y) => x.order - y.order);
  // spending per top category for one month
  function spentByTop(y, m) {
    const out = new Map();
    for (const t of myTxs()) if (t.type === 'expense' && inPeriod(t, y, m)) {
      const top = t.categoryId && Store.topCategory(t.categoryId); if (!top) continue;
      out.set(top.id, (out.get(top.id) || 0) + t.amount);
    }
    return out;
  }
  const isThisMonth = () => isNow(S.y, S.m);
  function budgetRows(y, m, tap) {
    const spent = spentByTop(y, m);
    return budgetCats().map(c => {
      const s = spent.get(c.id) || 0, b = +c.budget, p = s / b * 100, st = p >= 100 ? 'over' : p >= 80 ? 'near' : 'ok';
      const e = budLabel(c), tag = tap ? 'button' : 'div', f = tap ? (n) => m0(Math.round(n)) : (n) => money(n, false);
      return { p, s, html: `<${tag} class="bud-row ${st}"${tap ? ` data-one="${esc(c.id)}"` : ''}><span class="bud-e">${esc(e.e)}</span><div class="bud-mid"><div class="bud-top"><b>${esc(e.n)}</b>
        <small>${st === 'over' ? `over by ${f(s - b)}` : `${f(b - s)} left`}${tap ? ' ›' : ''}</small></div>
        <div class="bud-bar">${p > 100 ? `<i style="width:${10000 / p}%"></i><u style="width:${100 - 10000 / p}%"></u>` : `<i style="width:${p}%"></i>`}</div><small class="bud-sub">${f(s)} of ${f(b)}</small></div></${tag}>` };
    }).sort((a, b) => b.p - a.p);
  }
  function budgetsCard() {
    const rows = budgetRows(S.y, S.m);
    if (!rows.length) return localStorage.getItem('budgetHint') === 'off' ? '' :
      `<button class="budget-hint" id="bud-open">🎯 <span><b>Set monthly budgets</b><small>e.g. Food delivery Rs 5,000 — get warned before you overspend</small></span><i id="bud-hint-x">✕</i></button>`;
    const over = rows.filter(r => r.p >= 100).length;
    return `<div class="card budgets"><div class="card-h">Budgets ${over ? `<small class="bud-warn">${over} over</small>` : ''}<button class="link-btn" id="bud-open">Edit</button></div>${rows.map(r => r.html).join('')}</div>`;
  }
  // what's left this month: income − spent − still to pay − savings goal. Always the real month, whatever month is on screen
  function monthLeft() {
    const [y, m] = curMonth(), list = myTxs().filter(t => inPeriod(t, y, m)), tt = totals(list), spent = spentByTop(y, m);
    const end = mEnd(y, m), bills = subNext().filter(x => x.d <= end && !x.s.toId && !pjApart(x.s.categoryId));   // subscriptions not paid yet
    const inCat = (id) => bills.filter(x => (x.s.categoryId && Store.topCategory(x.s.categoryId) || {}).id === id).reduce((a, x) => a + x.s.amount, 0);
    let reserve = 0;   // Need budgets not used yet (rent, bills…), without the subscriptions already counted
    for (const c of budgetCats()) if (catNw(c.id) === 'need') reserve += Math.max(0, +c.budget - (spent.get(c.id) || 0) - inCat(c.id));
    const toPay = bills.reduce((a, x) => a + x.s.amount, 0), saved = Math.max(0, savedIn(list)), goal = saveTarget() / 100 * tt.inc;
    // last month up to the same day
    const pm = monthOf(y, m, 1), upto = sameDay(...pm), was = totals(myTxs().filter(t => inPeriod(t, ...pm) && t.date <= upto)).exp;
    const sofar = totals(list.filter(t => t.date <= today())).exp;
    return { inc: tt.inc, exp: tt.exp, bills, toPay, reserve, saved, goal, left: tt.inc - tt.exp - toPay - reserve - Math.max(goal, saved), was, sofar };
  }
  function openLeft() {
    const s = monthLeft(), r = (l, v, cls = '') => `<div class="safe-r ${cls}"><span>${l}</span><b>${v}</b></div>`;
    sheet(`<div class="sheet-body"><h3>${s.inc ? 'Left this month' : 'This month'}</h3>
      ${r('Income this month', money(s.inc, false))}
      ${r('− Spent so far', money(s.exp, false))}
      ${s.toPay ? r('− Still to pay this month', money(s.toPay, false)) + `<p class="safe-list">${s.bills.map(x => `🔁 ${esc(x.s.name)} ${money(x.s.amount, false)} · ${esc(dayLabel(x.d))}`).join('<br>')}</p>` : ''}
      ${s.reserve ? r('− Need budgets not used yet', money(s.reserve, false)) : ''}
      ${s.inc ? r(s.saved > s.goal ? '− Moved to savings' : `− Savings goal (${saveTarget()}%)`, money(Math.max(s.goal, s.saved), false)) : ''}
      ${s.inc ? r('= Left this month', money(s.left, false), 'tot ' + (s.left >= 0 ? 'inc' : 'exp')) : ''}
      <p class="muted small">${s.inc ? 'No daily limit. Some days you spend more, some days less.' : 'Add your income to see how much is left this month.'}</p>
      <div class="row-btns"><button class="btn ghost" id="safe-bud">🎯 Budgets</button><button class="btn primary" data-a="ok">OK</button></div></div>`, { onMount: (el, close) => {
        el.querySelector('[data-a=ok]').onclick = close;
        el.querySelector('#safe-bud').onclick = () => { close(); setTimeout(openBudgets, 240); };
      } });
  }
  // ---------- MAKE A BUDGET: the app fills it in from the last 3 months, you check it ----------
  const budStep = (v) => v >= 300 ? 100 : v >= 50 ? 10 : 1;
  const budUp = (v) => { const s = budStep(v); return Math.ceil(v / s - 1e-9) * s; };
  const m0 = (n) => Number.isInteger(+n) ? (+n).toLocaleString('en-US') : money(n, false);
  const budLabel = (c) => { const e = splitEmoji(c.name); return { e: e.emoji || '🏷️', n: e.label.replace(/\s*-\s*(needs|wants)\s*$/i, '') }; };
  const middle = (l) => { const a = [...l].sort((x, y) => x - y), h = a.length >> 1; return !a.length ? 0 : a.length % 2 ? a[h] : (a[h - 1] + a[h]) / 2; };
  // what is usual: the middle one of the last 3 full months (one very big month does not count, as it would in an average)
  function budUsual() {
    const cur = curMonth(), first = D().txs.reduce((a, t) => !a || t.date < a ? t.date : a, ''), months = [];
    for (let i = 3; i >= 1; i--) { const p = monthOf(...cur, i); if (first && mEnd(...p) >= first) months.push({ m: p[1], spent: spentByTop(...p), inc: totals(myTxs().filter(t => inPeriod(t, ...p))).inc }); }
    const all = D().categories.filter(c => c.type === 'expense' && !c.parentId && !c.deleted && !c.pj).sort((x, y) => x.order - y.order);
    const cats = all.map(c => { const l = months.map(x => Math.round((x.spent.get(c.id) || 0) * 100) / 100); return { c, ...budLabel(c), l, usual: Math.round(middle(l)), nw: catNw(c.id) }; });
    const total = cats.reduce((s, x) => s + x.usual, 0);
    for (const x of cats) {
      const top = Math.max(0, ...x.l);
      x.fill = x.usual > 0 && x.usual >= total * 0.005;                                          // very small ones only on request
      x.some = top > 0 && !x.fill && (!x.usual || (top >= total * 0.005 && top >= x.usual * 5));   // a big cost in some months only (bills, a trip)
      x.last = x.some ? `${m0(Math.round(top))} in ${FULL[months[x.l.lastIndexOf(top)].m]}` : x.usual > 0 ? `Usually ${m0(x.usual)}` : 'Nothing in the last 3 months';
    }
    return { months, cats, inc: Math.round(middle(months.map(x => x.inc)) / 100) * 100 };
  }
  // usual income = budgets + savings + what has no plan yet
  function budSum(tot, inc) {
    if (!(inc > 0)) return `<div class="nb-sum"><div class="nb-top"><small>All budgets together</small><small>a month</small></div><b class="nb-tot">${m0(tot)}</b></div>`;
    const p = planOf().save, sav = Math.round(p / 100 * inc), free = Math.round((inc - sav - tot) * 100) / 100, w = (v) => Math.min(100, v / Math.max(inc, tot + sav) * 100) + '%';
    return `<div class="nb-sum"><div class="nb-top"><small>Usual income ${m0(inc)}</small><small>a month</small></div>
      <div class="nb-bar"><i class="b" style="width:${w(tot)}"></i><i class="s" style="width:${w(sav)}"></i></div>
      <div class="nb-k"><span><i class="b"></i>Budgets<b>${m0(tot)}</b></span><span><i class="s"></i>Savings ${p}%<b>${m0(sav)}</b></span><span><i></i>${free < 0 ? 'Too much by' : 'Not planned'}<b class="${free < 0 ? 'exp' : ''}">${m0(Math.abs(free))}</b></span></div></div>`;
  }
  // mode: 'fill' = suggested numbers, 'pick' = start empty, nothing = the budgets you have (or suggested ones when there are none)
  function openBudgets(done, mode, toAdd) {
    const u = budUsual(), has = budgetCats().length > 0, val = new Map(), own = new Set();
    let fill = false, less = false;
    if (mode !== 'fill' && mode !== 'pick') mode = has ? '' : 'fill';
    const suggest = () => { for (const x of u.cats) if (!own.has(x.c.id)) { if (x.fill) val.set(x.c.id, budUp(less && x.nw !== 'need' ? x.usual * 0.9 : x.usual)); else val.delete(x.c.id); } };
    if (mode === 'fill' && u.cats.some(x => x.fill)) { fill = true; suggest(); }
    else if (mode !== 'pick') for (const x of u.cats) if (+x.c.budget > 0) val.set(x.c.id, +x.c.budget);
    sheet(`<div class="same bp nb"><div class="add-top"><button class="add-x" data-a="back" aria-label="Back">‹</button><h3 id="nb-title"></h3></div><div class="same-mid" id="nb-box"></div><div class="same-foot"><button class="save-big" id="bud-save"></button></div></div>`, { full: true, onMount: (el, close) => {
      const box = el.querySelector('#nb-box'), save = el.querySelector('#bud-save');
      el.querySelector('[data-a=back]').onclick = close;
      const row = (x, v) => `<button class="nb-r" data-nb="${esc(x.c.id)}"><span class="bud-e">${esc(x.e)}</span><span class="nb-n">${esc(x.n)}<small>${v ? (x.usual ? `Usually ${m0(x.usual)}` : 'No usual amount') : x.last}</small></span>${v ? `<b>${m0(v)}</b>` : '<b class="add">＋ Add</b>'}</button>`;
      const group = (t, l, on) => l.length ? `<div class="nb-h">${t}${on ? `<span>${m0(l.reduce((s, x) => s + val.get(x.c.id), 0))}</span>` : ''}</div><div class="nb-l">${l.map(x => row(x, on && val.get(x.c.id))).join('')}</div>` : '';
      const paint = () => {
        const top = box.scrollTop, on = u.cats.filter(x => val.has(x.c.id)).sort((a, b) => val.get(b.c.id) - val.get(a.c.id)), off = u.cats.filter(x => !val.has(x.c.id));
        const some = off.filter(x => x.some), free = off.filter(x => !x.some && x.usual > 0), none = off.filter(x => !x.some && !(x.usual > 0));
        el.querySelector('#nb-title').textContent = fill ? 'Check your budget' : on.length ? 'My budgets' : 'Pick categories';
        box.innerHTML = `${budSum(on.reduce((s, x) => s + val.get(x.c.id), 0), u.inc)}
          ${fill ? `<div class="seg nb-seg"><button data-less="" class="${less ? '' : 'on'}">Same as usual</button><button data-less="1" class="${less ? 'on' : ''}">Spend 10% less</button></div>${less ? '<p class="muted small center nb-note">Needs stay the same. Only the others go down.</p>' : ''}` : ''}
          ${group('🎈 Wants', on.filter(x => x.nw === 'want'), 1)}${group('✅ Needs', on.filter(x => x.nw === 'need'), 1)}${group('🏷️ Other', on.filter(x => x.nw !== 'want' && x.nw !== 'need'), 1)}
          ${group(fill ? '🪙 Small costs' : '＋ No budget yet', free)}${group('📅 Not every month', some)}${group('💤 Not used lately', none)}
          ${!fill && u.cats.some(x => x.fill) ? '<button class="btn block nb-re" id="nb-re">✨ Fill in from my last 3 months</button>' : ''}`;
        save.textContent = on.length ? `✓ Save ${on.length} budget${on.length > 1 ? 's' : ''}` : '✓ Save with no budgets';
        $$('[data-nb]', box).forEach(b => b.onclick = () => { const x = u.cats.find(c => c.c.id === b.dataset.nb); editBudget(x, val.get(x.c.id) || 0, u.months, (v) => { own.add(x.c.id); if (v > 0) val.set(x.c.id, v); else val.delete(x.c.id); paint(); }); });
        $$('[data-less]', box).forEach(b => b.onclick = () => { less = !!b.dataset.less; suggest(); paint(); });
        const re = box.querySelector('#nb-re'); if (re) re.onclick = () => { fill = true; less = false; own.clear(); suggest(); paint(); box.scrollTop = 0; };
        box.scrollTop = top;
      };
      paint();
      if (toAdd) { const a = box.querySelector('.nb-r .add'), h = a && a.closest('.nb-l').previousElementSibling; if (h) box.scrollTop = h.offsetTop - box.offsetTop - 8; }
      save.onclick = async () => {
        for (const x of u.cats) { const c = Store.category(x.c.id), v = val.get(x.c.id); if (v > 0) c.budget = v; else delete c.budget; }
        await Store.save(); close(); toast('Budgets saved'); render(); if (typeof done === 'function') done();
      };
    } });
  }
  // one budget: type it, − / +, or a ready choice. ok(value), 0 = no budget
  function editBudget(x, now, months, ok) {
    const low = Math.min(...x.l.filter(v => v > 0)), seen = new Set(), top = Math.max(0, ...x.l);
    const picks = (x.some ? [['Average', x.l.reduce((a, n) => a + n, 0) / x.l.length], ['Highest', top]] : [['Usual', x.usual], ['10% less', x.usual * 0.9], ['Lowest', low]]).map(([t, v]) => [t, v > 0 && isFinite(v) ? budUp(v) : 0]).filter(([, v]) => v > 0 && !seen.has(v) && seen.add(v));
    let v = now || (picks[0] ? picks[0][1] : top > 0 ? budUp(top) : 0);
    sheet(`<div class="sheet-body nb-ed"><div class="nb-eh"><span class="bud-e">${esc(x.e)}</span><h3>${esc(x.n)}</h3><span class="muted small">a month</span></div>
      <div class="nb-num"><button data-d="-1" aria-label="Less">−</button><input class="nb-in" inputmode="decimal" autocomplete="off" aria-label="Budget a month" placeholder="0"><button data-d="1" aria-label="More">+</button></div><p class="muted small center nb-wk"></p>
      ${picks.length ? `<div class="nb-c">${picks.map(([t, p]) => `<button data-p="${p}">${t}<b>${m0(p)}</b></button>`).join('')}</div>` : ''}
      ${top > 0 ? `<p class="muted small nb-l3">Your last ${months.length > 1 ? months.length + ' months' : 'month'}</p><div class="nb-g"></div><div class="nb-m">${months.map(q => `<span>${FULL[q.m].slice(0, 3)}</span>`).join('')}</div><p class="small center nb-say"></p>` : '<p class="muted small center">Nothing spent here in the last 3 months.</p>'}
      <div class="nb-f"><button class="btn" data-a="none">No budget</button><button class="save-big" data-a="ok">✓ Done</button></div></div>`, { onMount: (el, close) => {
      const inp = el.querySelector('.nb-in'), g = el.querySelector('.nb-g');
      const live = (typing) => {
        if (!typing) inp.value = v ? m0(v) : '';
        inp.style.fontSize = inp.value.length > 9 ? '27px' : '';
        const wk = v * 12 / 52, s = budStep(wk); el.querySelector('.nb-wk').textContent = v > 0 ? `About ${m0(Math.round(wk / s) * s)} a week` : 'Type an amount';
        $$('[data-p]', el).forEach(b => b.classList.toggle('on', +b.dataset.p === v));
        if (!g) return;
        const max = Math.max(top, Math.min(v, top * 1.6)), h = (n) => Math.min(100, n / max * 100), over = x.l.filter(n => n > v).length, n = x.l.length;
        g.innerHTML = x.l.map(q => `<div class="${v > 0 && q > v ? 'o' : ''}" style="height:${h(q)}%"><b>${m0(Math.round(q))}</b></div>`).join('') + (v > 0 ? `<hr style="bottom:${h(v)}%">` : '');
        el.querySelector('.nb-say').textContent = !(v > 0) ? '' : over ? `With ${m0(v)} you would go over in ${over} of ${n} month${n > 1 ? 's' : ''}.` : n > 1 ? `You stayed inside ${m0(v)} in all ${n} months.` : `You stayed inside ${m0(v)} last month.`;
      };
      inp.oninput = () => { const q = parseFloat(inp.value.replace(/,/g, '')); v = q > 0 ? Math.round(q * 100) / 100 : 0; live(true); };
      inp.onfocus = () => inp.select(); inp.onblur = () => live();
      inp.onkeydown = (e) => { if (e.key === 'Enter') inp.blur(); };
      $$('[data-d]', el).forEach(b => b.onclick = () => { const up = +b.dataset.d > 0, s = v >= 20000 ? 1000 : v >= 5000 ? 500 : v >= 300 ? 100 : v >= 50 ? 10 : 1; v = Math.max(0, up ? (Math.floor(v / s + 1e-9) + 1) * s : (Math.ceil(v / s - 1e-9) - 1) * s); live(); });
      $$('[data-p]', el).forEach(b => b.onclick = () => { v = +b.dataset.p; live(); });
      el.querySelector('[data-a=none]').onclick = () => { close(); ok(0); };
      el.querySelector('[data-a=ok]').onclick = () => { close(); ok(v); };
      live();
    } });
  }
  // ---------- BUDGET AND SAVINGS: everything in one place (More, or the 🎯 button in Stats) ----------
  const planBar = (p) => `<div class="mp-bar"><i class="needs" style="width:${p.needs}%"></i><i class="wants" style="width:${p.wants}%"></i><i class="saved" style="width:${p.save}%"></i></div>`;
  const planKeyHtml = '<div class="bp-key"><span><i class="needs"></i>Needs</span><span><i class="wants"></i>Wants</span><span><i class="saved"></i>Savings</span></div>';
  function openBudgetPage() {
    sheet(`<div class="same bp"><div class="add-top"><button class="add-x" data-a="back" aria-label="Back">‹</button><h3>🎯 Budget and savings</h3></div><div class="same-mid" id="bp-box"></div></div>`, { full: true, onMount: (el, close) => {
      const box = el.querySelector('#bp-box');
      el.querySelector('[data-a=back]').onclick = close;
      let more = false, open = false, was = 0;
      const again = () => { paint(); render(); };
      const paint = () => {
        const [y, m] = curMonth(), p = planOf(y, m), [ny, nm] = monthOf(y, m, -1), n = planOf(ny, nm), inc = totals(myTxs().filter(t => inPeriod(t, y, m))).inc;
        const savs = D().accounts.filter(a => !a.hidden && isSavings(a)), rows = budgetRows(y, m, true), row = (id, e, t, s, v) => `<button class="big-row" id="${id}"><i class="bp-e">${e}</i><span>${t}<small>${s}</small></span>${v}</button>`;
        const plan = `<button class="bp-card" id="bp-split"><span class="bp-top"><b>My split</b><em>Change ›</em></span>${planBar(p)}<small>Needs ${p.needs}% · Wants ${p.wants}% · Savings ${p.save}%</small>${planText(n) !== planText(p) ? `<small class="bp-next">From ${FULL[nm]}: ${planText(n)}</small>` : ''}</button>
          <p class="add-h">🐷 Savings</p>
          ${row('bp-goal', '🎯', 'Monthly goal', `${p.save}% of your income`, `<b>${inc ? money(Math.round(p.save / 100 * inc), false) : p.save + '%'} ›</b>`)}
          ${row('bp-accs', '🏦', 'Savings accounts', 'Money moved here counts as saved', `<b>${savs.length || 'None'} ›</b>`)}
          <label class="big-row"><i class="bp-e">👀</i><span>Show savings card<small>In Stats</small></span><span class="switch"><input type="checkbox" id="bp-show" data-save-card ${D().settings.hideSave ? '' : 'checked'}><i></i></span></label>`;
        const used = rows.filter(r => r.s > 0), idle = rows.filter(r => !(r.s > 0)), fold = !more && used.length > 0 && idle.length > 1, top = box.scrollTop;
        box.innerHTML = rows.length ? `${budSum(budgetCats().reduce((s, c) => s + +c.budget, 0), budUsual().inc)}
          <p class="add-h">📊 Category budgets · ${FULL[m]}</p>
          <div class="bp-card bp-buds" id="bp-buds">${[...used, ...(fold ? [] : idle)].map(r => r.html).join('')}${fold ? `<button class="nb-more" id="bp-more">${idle.length} more, nothing spent yet ⌄</button>` : ''}</div>
          <div class="nb-two"><button class="btn" id="bp-edit">✏️ Change all</button><button class="btn" id="bp-add">＋ Add one more</button></div>
          <button class="big-row" id="bp-plan" aria-expanded="${open}"><i class="bp-e">🐷</i><span>My split and savings<small>${planText(p)} · ${savs.length || 'no'} savings account${savs.length === 1 ? '' : 's'}</small></span><b>${open ? '⌃' : '›'}</b></button>
          ${open ? plan : ''}<p class="muted small center">Your entries stay the same when you change this.</p>`
          : `${plan}
          <p class="add-h">📊 Category budgets</p>
          <div class="nb-hero"><h4>✨ Make a budget for me</h4><p>MoneyTalk looks at your last 3 months and fills in every number. You only check them.</p><button class="save-big" id="bp-start">Start</button><button class="btn block" id="bp-pick">Pick categories myself</button></div>
          <p class="muted small center">Your entries stay the same when you change this.</p>`;
        box.scrollTop = rows.length === was || was > 0 && rows.length ? top : 0; was = rows.length;
        const on = (id, fn) => { const b = box.querySelector(id); if (b) b.onclick = fn; };
        on('#bp-more', () => { more = true; paint(); }); on('#bp-plan', () => { open = !open; paint(); if (open) box.querySelector('#bp-plan').scrollIntoView({ block: 'start' }); });
        on('#bp-edit', () => openBudgets(again)); on('#bp-add', () => openBudgets(again, '', true)); on('#bp-pick', () => openBudgets(again, 'pick'));
        on('#bp-start', () => budUsual().cats.some(x => x.fill) ? openBudgets(again, 'fill') : (toast('Not enough entries yet. Pick your categories'), openBudgets(again, 'pick')));
        $$('[data-one]', box).forEach(b => b.onclick = () => { const u = budUsual(), x = u.cats.find(c => c.c.id === b.dataset.one); editBudget(x, +x.c.budget, u.months, async (v) => { const c = Store.category(x.c.id); if (v > 0) c.budget = v; else delete c.budget; await Store.save(); again(); toast(v > 0 ? 'Budget saved' : 'Budget removed'); }); });
        if (rows.length && !open) return;
        box.querySelector('#bp-split').onclick = () => openPlan(again);
        box.querySelector('#bp-goal').onclick = async () => {
          const v = await UI.prompt('Savings goal (% of income)', String(p.save), 'e.g. 20'); if (v === null || v === '') return;
          const s = Math.round(parseFloat(v)); if (!(s >= 1 && s <= 90)) return toast('Enter a number from 1 to 90');
          const needs = Math.min(p.needs, 100 - s); await setPlan({ needs, wants: 100 - s - needs, save: s }); again(); toast(`Saved · ${planText(planOf())}`);
        };
        box.querySelector('#bp-accs').onclick = () => openSavAccs(again);
        box.querySelector('#bp-show').onchange = async (e) => { D().settings.hideSave = !e.target.checked; await Store.save(); render(); };
      };
      paint();
    } });
  }
  // the three numbers: ready ones or your own. st = { p: {needs, wants, save}, own }; also a step of the new-user setup
  const planSt = (p) => ({ p: { needs: p.needs, wants: p.wants, save: p.save }, own: !PLANS.some(l => l[0] === p.needs && l[1] === p.wants && l[2] === p.save) });
  const planBad = (p) => p.needs + p.wants + p.save !== 100 ? `Together ${p.needs + p.wants + p.save}%. It must be 100%` : p.save < 1 || p.save > 90 ? 'Savings must be 1% to 90%' : '';
  function planPick(st) {
    const on = (l) => !st.own && l[0] === st.p.needs && l[1] === st.p.wants && l[2] === st.p.save;
    return `${planKeyHtml}<div class="bp-opts">${PLANS.map((l, i) => `<button class="bp-card ${on(l) ? 'on' : ''}" data-pl="${i}" aria-pressed="${on(l)}"><span class="bp-top"><b>${l.slice(0, 3).join(' / ')}</b><em>${on(l) ? '✓' : ''}</em></span>${planBar({ needs: l[0], wants: l[1], save: l[2] })}<small>${l[3]}</small></button>`).join('')}
      ${st.own ? `<div class="bp-card on"><span class="bp-top"><b>✏️ My own</b><em>✓</em></span><span id="pl-bar"></span>${[['needs', '✅ Needs'], ['wants', '🎈 Wants'], ['save', '🐷 Savings']].map(([k, l]) => `<div class="sp-row"><b>${l}</b><button class="bp-step" data-step="-5" data-k="${k}" aria-label="Less">−</button><input class="input" inputmode="numeric" autocomplete="off" data-own="${k}" value="${st.p[k]}"><i>%</i><button class="bp-step" data-step="5" data-k="${k}" aria-label="More">+</button></div>`).join('')}<div id="pl-sum"></div></div>`
        : '<button class="bp-card" id="pl-own"><span class="bp-top"><b>✏️ My own</b><em>›</em></span><small>Pick every number yourself</small></button>'}</div>`;
  }
  function planBind(box, st, paint) {
    const live = () => { const bad = planBad(st.p); box.querySelector('#pl-sum').innerHTML = `<div class="sp-sum ${bad ? 'bad' : ''}">${bad || '✓ Together 100%'}</div>`; box.querySelector('#pl-bar').innerHTML = planBar(st.p); };
    const set = (k, v) => { st.p[k] = Math.min(100, Math.max(0, Math.round(v) || 0)); };
    $$('[data-pl]', box).forEach(b => b.onclick = () => { const l = PLANS[+b.dataset.pl]; st.p = { needs: l[0], wants: l[1], save: l[2] }; st.own = false; paint(); });
    const o = box.querySelector('#pl-own'); if (o) o.onclick = () => { st.own = true; paint(); const x = document.querySelector('#pl-sum'); if (x) x.scrollIntoView({ block: 'center' }); };
    $$('[data-own]', box).forEach(i => { i.onfocus = () => i.select(); i.oninput = () => { set(i.dataset.own, parseFloat(i.value)); live(); }; i.onblur = () => { i.value = st.p[i.dataset.own]; }; });
    $$('[data-step]', box).forEach(b => b.onclick = () => { const k = b.dataset.k; set(k, st.p[k] + +b.dataset.step); box.querySelector(`[data-own=${k}]`).value = st.p[k]; live(); });
    if (st.own) live();
  }
  function openPlan(done) {
    const [y, m] = curMonth(), [ny, nm] = monthOf(y, m, -1), st = { ...planSt(planOf()), next: false };
    sheet(`<div class="same bp"><div class="add-top"><button class="add-x" data-a="back" aria-label="Back">‹</button><h3>My split</h3></div><div class="same-mid" id="pl-box"></div>
      <div class="same-foot"><button class="save-big" data-a="ok">✓ Save</button></div></div>`, { full: true, onMount: (el, close) => {
      const box = el.querySelector('#pl-box'); el.querySelector('[data-a=back]').onclick = close;
      const paint = () => {
        const top = box.scrollTop;
        box.innerHTML = `${planPick(st)}<p class="add-h">Use it from</p><div class="seg sp-seg"><button data-nx="" class="${st.next ? '' : 'on'}">This month (${FULL[m]})</button><button data-nx="1" class="${st.next ? 'on' : ''}">Next month (${FULL[nm]})</button></div>
          <p class="muted small">Older months keep the numbers they had. These are common ways to split, not financial advice.</p>`;
        planBind(box, st, paint);
        $$('[data-nx]', box).forEach(b => b.onclick = () => { st.next = !!b.dataset.nx; paint(); });
        box.scrollTop = top;
      };
      el.querySelector('[data-a=ok]').onclick = async () => { const bad = planBad(st.p); if (bad) return toast(bad); await setPlan(st.p, st.next); close(); done(); toast(st.next ? `From ${FULL[nm]}: ${planText(st.p)}` : `Saved · ${planText(st.p)}`); };
      paint();
    } });
  }
  function openSavAccs(done) {
    const l = D().accounts.filter(a => !a.hidden && !isPerson(a)).sort((a, b) => isSavings(b) - isSavings(a) || (a.order || 0) - (b.order || 0));
    sheet(`<div class="sheet-body bp"><h3>🏦 Savings accounts</h3><p class="muted small">Money you move to these accounts counts as saved, in every month.</p>${l.map(a => `<label class="big-row">${accBadge(a)}<span>${esc(accLabel(a))}</span><span class="switch"><input type="checkbox" data-sav="${esc(a.id)}" ${isSavings(a) ? 'checked' : ''}><i></i></span></label>`).join('')}
      <button class="btn block" data-a="new">＋ New account</button><button class="save-big" data-a="ok">Done</button></div>`, { onMount: (el, close) => {
      $$('[data-sav]', el).forEach(i => i.onchange = async () => { const a = Store.account(i.dataset.sav); await Store.upsertAccount({ ...a, savings: i.checked }); done(); });
      el.querySelector('[data-a=ok]').onclick = close; el.querySelector('[data-a=new]').onclick = () => { close(); setTimeout(newAccount, 240); };
    } });
  }

  // untagged spending: tap Need or Want on each
  function openTagger(y, m) {
    const pick = () => myTxs().filter(t => t.type === 'expense' && inPeriod(t, y, m) && !nwOf(t)).sort(sortTx);
    sheet(`<div class="sheet-body tag-sheet"><h3>Tag your spending</h3><p class="muted small">Was it something you needed, or a want? This makes your money plan accurate.</p><div id="tag-list"></div></div>`,
      { full: true, onMount: (el, close) => {
        const paint = () => {
          const list = pick();
          el.querySelector('#tag-list').innerHTML = list.length ? list.map(t => { const c = catInfo(t);
            return `<div class="tag-row"><span class="tx-ic ico" style="--ic:${Icons.color(c.icon)}">${Icons.svg(c.icon, 20, c.emoji)}</span>
              <span class="tag-mid"><b>${esc(c.title)}${c.sub ? ' · ' + esc(c.sub) : ''}</b><small>${esc(dayLabel(t.date))}${t.note ? ' · ' + esc(t.note) : ''}</small></span>
              <span class="tag-amt">${money(t.amount, false)}</span>
              <span class="tag-btns"><button class="chip need" data-tg="need" data-id="${esc(t.id)}">✅ Need</button><button class="chip want" data-tg="want" data-id="${esc(t.id)}">🎈 Want</button></span></div>`; }).join('')
            : '<p class="empty-msg">🎉 All tagged!</p>';
          $$('[data-tg]', el).forEach(b => b.onclick = async () => {
            const t = D().txs.find(x => x.id === b.dataset.id); if (!t) return;
            await Store.upsertTx({ ...t, nw: b.dataset.tg });
            const row = b.closest('.tag-row'); row.classList.add('done'); setTimeout(paint, 180);
          });
        };
        paint();
        el.closest('.sheet-wrap')._onClose = () => render();
      } });
  }

  // ---------- SAVING GAME: piggy bank, streaks, day dots, skipped jar ----------
  const dstr = (dt) => `${dt.getFullYear()}-${pad(dt.getMonth() + 1)}-${pad(dt.getDate())}`;
  const addDays = (iso, n) => { const x = new Date(iso + 'T00:00'); x.setDate(x.getDate() + n); return dstr(x); };
  // logging streak: days you added something (or said "nothing to add")
  function logDays() {
    const s = new Set(D().settings.checkins || []);
    for (const t of D().txs) if (t.created) s.add(dstr(new Date(t.created)));
    return s;
  }
  function logStreak() {
    const s = logDays(), td = today();
    let day = s.has(td) ? td : addDays(td, -1), n = 0;
    while (s.has(day)) { n++; day = addDays(day, -1); }
    return { n, today: s.has(td) };
  }
  async function checkIn() {
    const c = D().settings.checkins || (D().settings.checkins = []);
    if (!c.includes(today())) { c.push(today()); if (c.length > 400) c.splice(0, c.length - 400); await Store.save(); }
  }
  // day dots: wants spending per day vs a daily wants allowance (income × wants share ÷ days)
  function wantsAllowance(y, m) {
    let inc = totals(myTxs().filter(t => inPeriod(t, y, m))).inc;
    if (!inc) inc = totals(myTxs().filter(t => inPeriod(t, ...monthOf(y, m, 1)))).inc;
    return inc * planOf(y, m).wants / 100 / daysIn(y, m);
  }
  function dayStates(y, m) {
    const days = daysIn(y, m), from = mStart(y, m), allow = wantsAllowance(y, m), td = today(), wants = {};
    for (const t of myTxs()) if (t.type === 'expense' && inPeriod(t, y, m) && nwOf(t) === 'want') wants[t.date] = (wants[t.date] || 0) + t.amount;
    const out = [];
    for (let i = 0; i < days; i++) {
      const ds = addDays(from, i), w = wants[ds] || 0;
      out.push({ ds, w, st: ds > td ? 'future' : !allow ? 'none' : w === 0 ? 'zero' : w <= allow ? 'ok' : 'over' });
    }
    return { out, allow };
  }
  function greenStreak() {
    let n = 0, day = today(); const cache = {};
    for (let i = 0; i < 400; i++) {
      const [y, m] = monthOfDate(day), k = y + '-' + m;
      const st = (cache[k] || (cache[k] = dayStates(y, m))).out[daysFrom(mStart(y, m), day)].st;
      if (st !== 'ok' && st !== 'zero') break;
      n++; day = addDays(day, -1);
    }
    return n;
  }
  // skipped jar: money you didn't spend, waiting to be moved to savings
  const skips = () => D().skips || (D().skips = []);
  function jarPending() {
    const now = curMonth(), cur = mStart(...now), last = mStart(...monthOf(...now, 1));
    const items = skips().filter(s => !s.moved && !s.gone && s.date >= last);
    return { items, total: items.reduce((a, s) => a + s.amount, 0), old: items.some(s => s.date < cur) };
  }
  const savingsAcc = () => {
    const savs = D().accounts.filter(x => !x.hidden && isSavings(x));
    const used = (x) => D().txs.filter(t => t.type === 'transfer' && t.toAccountId === x.id).length;
    return savs.sort((p, q) => used(q) - used(p))[0] || null;
  };
  const piggy = (p) => `<span class="pig"><svg viewBox="0 0 44 44"><circle cx="22" cy="22" r="19" class="pig-bg"/><circle cx="22" cy="22" r="19" class="pig-fg" stroke-dasharray="${(p * 119.4).toFixed(1)} 200"/></svg><span>🐷</span></span>`;
  function savingCard() {
    if (!isThisMonth() || D().settings.hideSave) return '';
    const list = myTxs().filter(t => inPeriod(t, S.y, S.m)), tt = totals(list);
    const saved = Math.max(0, savedIn(list)), goal = saveTarget(S.y, S.m) / 100 * tt.inc, p = goal ? Math.min(1, saved / goal) : 0;
    const ls = logStreak(), gs = greenStreak(), { out, allow } = dayStates(S.y, S.m), jar = jarPending();
    return `<div class="save-card">
      <button class="sc-top" id="sc-open">${piggy(p)}
        <span class="sc-mid"><b>${goal ? (saved >= goal ? '🎉 Savings goal reached!' : `Saved ${money(saved, false)} of ${money(goal, false)}`) : 'Add income to start your savings goal'}</b>
          <span class="sc-bar"><i style="width:${p * 100}%"></i></span>
          <small>${goal ? `${Math.round(p * 100)}% of your ${saveTarget(S.y, S.m)}% goal this month` : ''}</small></span>
        <span class="sc-fire ${ls.today ? 'on' : ''}"><b>🔥 ${ls.n}</b><small>day${ls.n === 1 ? '' : 's'}</small></span></button>
      <button class="sc-days" id="sc-days" aria-label="Day dots">${out.map(d => `<i class="${d.st}${d.ds === today() ? ' td' : ''}"></i>`).join('')}</button>
      <div class="sc-foot"><small>${allow ? `🟢 <b>${gs}</b> day${gs === 1 ? '' : 's'} in a row under ${money(Math.round(allow), false)} on wants` : 'Day dots start once you add income'}</small>
        <button class="sc-skip" id="sc-skip">🙅 I skipped it</button></div>
      ${jar.total ? `<button class="sc-jar" id="sc-jar">🫙 <span><b>${money(jar.total, false)}</b> skipped${jar.old ? ' (incl. last month)' : ''} · not saved yet</span><i>Move ›</i></button>` : ''}
    </div>`;
  }
  // ---- little celebrations ----
  const calm = () => window.matchMedia && matchMedia('(prefers-reduced-motion: reduce)').matches;
  function confetti() {
    if (calm()) return;
    const c = document.createElement('canvas'), ctx = c.getContext('2d'), W = c.width = innerWidth, H = c.height = innerHeight;
    c.className = 'confetti'; document.body.appendChild(c);
    const cols = ['#e07a5f', '#f2cc8f', '#81b29a', '#3d9be9', '#f28482', '#ffd166'];
    const ps = Array.from({ length: 140 }, () => ({ x: W / 2 + (Math.random() - .5) * 80, y: H * .35, vx: (Math.random() - .5) * 13, vy: -Math.random() * 14 - 4,
      r: Math.random() * 6 + 4, c: cols[Math.random() * cols.length | 0], a: Math.random() * 6, va: (Math.random() - .5) * .4 }));
    const t0 = performance.now();
    (function frame(t) {
      ctx.clearRect(0, 0, W, H);
      for (const p of ps) { p.vy += .38; p.vx *= .99; p.x += p.vx; p.y += p.vy; p.a += p.va;
        ctx.save(); ctx.translate(p.x, p.y); ctx.rotate(p.a); ctx.fillStyle = p.c; ctx.fillRect(-p.r / 2, -p.r / 4, p.r, p.r / 2); ctx.restore(); }
      if (t - t0 < 2200) requestAnimationFrame(frame); else c.remove();
    })(t0);
  }
  function coinDrop(target = '🐷', label = '') {
    if (navigator.vibrate) navigator.vibrate([15, 60, 15, 60, 25]);
    if (calm()) { if (label) toast(label); return; }
    const o = document.createElement('div'); o.className = 'coin-drop';
    o.innerHTML = `${Array.from({ length: 6 }, (_, i) => `<i style="--d:${i * 0.09}s;--x:${(i - 2.5) * 14}px">🪙</i>`).join('')}<span class="cd-t">${target}</span>${label ? `<b>${esc(label)}</b>` : ''}`;
    document.body.appendChild(o);
    setTimeout(() => o.remove(), 1700);
  }
  function celebrateStreak() {
    if (D().settings.hideSave) return;   // card hidden: no streak messages either
    const ls = logStreak(), marks = [3, 7, 14, 21, 30, 50, 75, 100, 150, 200, 365];
    if (!ls.today || !marks.includes(ls.n) || localStorage.getItem('streakCel') === today()) return;
    localStorage.setItem('streakCel', today());
    setTimeout(() => { confetti(); toast(`🔥 ${ls.n}-day streak! Keep it going`); }, 500);
  }
  // after saving a new transaction: coins for savings, confetti for goals and streaks
  function afterSaveFx(out, before) {
    const to = out.type === 'transfer' && Store.account(out.toAccountId), from = Store.account(out.accountId);
    if (to && isSavings(to) && !isSavings(from)) {
      const list = myTxs().filter(t => inPeriod(t, S.y, S.m)), tt = totals(list), goal = saveTarget(S.y, S.m) / 100 * tt.inc, now = savedIn(list);
      setTimeout(() => coinDrop('🐷', `+${money(out.amount, false)} saved`), 300);
      if (goal && now >= goal && before < goal) setTimeout(() => { confetti(); toast('🎉 You reached this month\'s savings goal!'); }, 1300);
    }
    celebrateStreak();
  }
  function openSkip() {
    const wants = D().categories.filter(c => c.type === 'expense' && !c.parentId && !c.deleted && !c.pj && catNw(c.id) === 'want').sort((x, y) => x.order - y.order);
    let cat = null;
    sheet(`<div class="sheet-body skip-sheet"><h3>🙅 I skipped it</h3><p class="muted small">Wanted to buy something but didn't? Add it here. It goes into your skipped jar until you move it to savings.</p>
      <label class="lbl">How much would it have cost?</label>
      <div class="fee-row"><span class="cur">${esc(D().settings.currency)}</span><input class="input" id="sk-amt" inputmode="decimal" placeholder="e.g. 1500" autocomplete="off"></div>
      <label class="lbl">What was it?</label>
      <div class="chip-row wrap">${wants.map(c => { const e = splitEmoji(c.name); return `<button class="chip" data-skc="${esc(c.id)}">${e.emoji || '🏷️'} ${esc(e.label)}</button>`; }).join('')}</div>
      <input class="input" id="sk-note" placeholder="Note (optional) e.g. PickMe Food" style="margin-top:8px">
      <div class="row-btns"><button class="btn ghost" data-a="no">Cancel</button><button class="btn primary" data-a="yes">🫙 Add to jar</button></div></div>`,
      { onMount: (el, close) => {
        setTimeout(() => el.querySelector('#sk-amt').focus(), 250);
        $$('[data-skc]', el).forEach(b => b.onclick = () => { cat = cat === b.dataset.skc ? null : b.dataset.skc; $$('[data-skc]', el).forEach(x => x.classList.toggle('sel', x.dataset.skc === cat)); });
        el.querySelector('[data-a=no]').onclick = close;
        el.querySelector('[data-a=yes]').onclick = async () => {
          const v = parseFloat(el.querySelector('#sk-amt').value.replace(/,/g, ''));
          if (!(v > 0)) { toast('Enter an amount'); return; }
          skips().push({ id: Store.uid(), date: today(), amount: Math.round(v * 100) / 100, catId: cat, note: el.querySelector('#sk-note').value.trim(), time: Date.now() });
          await checkIn(); await Store.save();
          close(); render();
          setTimeout(() => coinDrop('🫙', `${money(v, false)} into the jar`), 250);
          celebrateStreak();
        };
      } });
  }
  function moveJar() {
    const jar = jarPending(), sav = savingsAcc();
    if (!jar.total) return;
    if (!sav) { toast('Mark a savings account first: Accounts → Edit → 🐷 Savings account'); return; }
    const ids = jar.items.map(s => s.id);
    const la = localStorage.getItem('lastAcc_transfer'), from = (la && Store.account(la) && !isSavings(Store.account(la)) ? la : null)
      || (D().accounts.find(a => !a.hidden && !isSavings(a) && !isPerson(a)) || {}).id;
    openEditor(null, null, null, { type: 'transfer', amount: jar.total, accountId: from, toAccountId: sav.id, note: 'Skipped spending → savings',
      banner: `🫙 Moving your skipped money to ${sav.name} — change it if you like, then tap Save`,
      onSaved: async () => { skips().forEach(s => { if (ids.includes(s.id)) s.moved = true; }); await Store.save(); render(); } });
  }
  function openJar() {
    const jar = jarPending();
    sheet(`<div class="sheet-body"><h3>🫙 Skipped jar · ${money(jar.total, false)}</h3>
      <p class="muted small">Money you didn't spend. It only counts as <b>saved</b> once you move it to your savings account.</p>
      <div class="jar-list">${jar.items.slice().reverse().map(s => { const c = s.catId && Store.category(s.catId), e = c ? splitEmoji(c.name) : null;
        return `<div class="jar-row"><span>${e ? e.emoji || '🏷️' : '🙅'}</span><span class="jar-mid"><b>${esc(e ? e.label : 'Skipped')}${s.note ? ' · ' + esc(s.note) : ''}</b><small>${esc(dayLabel(s.date))}</small></span><b class="inc">${money(s.amount, false)}</b></div>`; }).join('')}</div>
      ${jar.old ? '<p class="muted small">Some of this is from last month. Move it now, or let it go if you already spent that money.</p>' : ''}
      <div class="row-btns"><button class="btn ghost" data-a="gone">Let it go</button><button class="btn primary" data-a="move">Move to savings 🐷</button></div></div>`,
      { onMount: (el, close) => {
        el.querySelector('[data-a=move]').onclick = () => { close(); setTimeout(moveJar, 260); };
        el.querySelector('[data-a=gone]').onclick = async () => {
          if (!await UI.confirm('Let it go?', 'The jar will be emptied without moving money. Your skipped total for the month stays in your history.', 'Empty jar')) return;
          const ids = jar.items.map(s => s.id); skips().forEach(s => { if (ids.includes(s.id)) s.gone = true; }); await Store.save(); close(); render();
        };
      } });
  }
  function openSaving() {
    const ls = logStreak(), gs = greenStreak(), { out, allow } = dayStates(S.y, S.m);
    const cnt = (st) => out.filter(d => d.st === st).length;
    const monthSkips = skips().filter(s => inPeriod(s, ...curMonth())).reduce((a, s) => a + s.amount, 0);
    sheet(`<div class="sheet-body saving-sheet"><h3>🐷 Your saving game</h3>
      <div class="sg-row"><span class="sg-big">🔥 ${ls.n}</span><span><b>day logging streak</b><small>${ls.today ? 'Done for today ✓' : 'Add something today (or tap below) to keep it'}</small></span></div>
      <div class="sg-row"><span class="sg-big">🟢 ${gs}</span><span><b>days in a row under budget on wants</b><small>${allow ? `Your wants budget is about ${money(Math.round(allow), false)} a day (${planOf(S.y, S.m).wants}% of income)` : 'Starts once you add income'}</small></span></div>
      <div class="sc-days big">${out.map(d => `<i class="${d.st}${d.ds === today() ? ' td' : ''}" title="${d.ds}"></i>`).join('')}</div>
      <div class="sg-leg"><span><i class="zero"></i>No wants ${cnt('zero')}</span><span><i class="ok"></i>Under ${cnt('ok')}</span><span><i class="over"></i>Over ${cnt('over')}</span></div>
      ${monthSkips ? `<p class="muted small">🫙 You skipped ${money(monthSkips, false)} of wants this month. Nice!</p>` : ''}
      <div class="row-btns">${ls.today ? '' : '<button class="btn ghost" data-a="none">✓ Nothing to add today</button>'}<button class="btn primary" data-a="ok">OK</button></div>
      <button class="link-btn" data-a="hide">Hide this card</button></div>`,
      { onMount: (el, close) => {
        el.querySelector('[data-a=ok]').onclick = close;
        el.querySelector('[data-a=hide]').onclick = async () => { D().settings.hideSave = true; await Store.save(); close(); render(); toast('Hidden. Turn it on again in More → Budget and savings'); };
        const nb = el.querySelector('[data-a=none]');
        if (nb) nb.onclick = async () => { await checkIn(); close(); render(); toast('🔥 Streak kept!'); celebrateStreak(); };
      } });
  }

  function budgetsLine() {
    const cats = budgetCats();
    if (!cats.length) return localStorage.getItem('budgetHint') === 'off' ? '' :
      `<button class="bud-line hint" id="bud-open">🎯 <span>Set monthly budgets</span><i id="bud-hint-x" aria-label="Hide">✕</i></button>`;
    const spent = spentByTop(S.y, S.m);
    let over = 0, near = 0, ok = 0;
    for (const c of cats) { const p = (spent.get(c.id) || 0) / +c.budget; if (p >= 1) over++; else if (p >= 0.8) near++; else ok++; }
    const parts = [over ? `<b class="exp">${over} over</b>` : '', near ? `<b class="warn">${near} close</b>` : '', ok ? `${ok} on track` : ''].filter(Boolean);
    return `<button class="bud-line ${over ? 'over' : near ? 'near' : ''}" id="bud-view">🎯 <span>Budgets · ${parts.join(' · ')}</span><i>›</i></button>`;
  }
  // up to 5 budgets as rings, the fullest first. Orange from 80%, red when over
  function budgetRings() {
    const spent = spentByTop(...curMonth()), all = budgetCats().map(c => { const s = spent.get(c.id) || 0, b = +c.budget; return { c, s, b, p: s / b }; }).sort((x, y) => y.p - x.p);
    if (!all.length) return '';
    const over = all.filter(x => x.p >= 1).length, C = 2 * Math.PI * 25;
    return `<div class="home-lbl"><span>Budgets${over ? ` <i class="bg-over">${over} over</i>` : ''}</span> <button id="bud-view">See all</button></div>
      <div class="bg-row">${all.slice(0, 5).map(x => { const e = budLabel(x.c), st = x.p >= 1 ? 'over' : x.p >= .8 ? 'near' : 'ok';
        return `<button class="bg-r ${st}" data-ring="${esc(x.c.id)}" data-st="${st}"><span class="bg-c"><svg viewBox="0 0 60 60"><circle cx="30" cy="30" r="25"/><circle class="v" cx="30" cy="30" r="25" stroke-dasharray="${C}" stroke-dashoffset="${C * (1 - Math.min(1, x.p))}"/></svg><em>${esc(e.e)}</em>${st === 'over' ? '<u>!</u>' : ''}</span><b>${esc(e.n)}</b><small>${st === 'over' ? short(x.s - x.b) + ' over' : short(x.b - x.s) + ' left'}</small></button>`; }).join('')}</div>`;
  }
  function openBudgetView() {
    sheet(`<div class="sheet-body">${budgetsCard()}<div class="row-btns"><button class="btn ghost" id="bv-edit">Edit budgets</button><button class="btn primary" data-a="ok">Done</button></div></div>`,
      { onMount: (el, close) => {
        el.querySelector('[data-a=ok]').onclick = close;
        const go = () => { close(); setTimeout(openBudgets, 240); };
        el.querySelector('#bv-edit').onclick = go;
        const b = el.querySelector('#bud-open'); if (b) b.onclick = go;
      } });
  }
  function openReminderNow(t) {   // t: "20:00"
    sheet(`<div class="sheet-body rem-now"><div class="rem-now-e">⏰</div><h3>Time to add today's spending</h3>
      <p class="muted">Your ${time12(t)} reminder</p>
      <div class="row-btns"><button class="btn ghost" data-a="done">I spent nothing</button><button class="btn primary" data-a="add">＋ Add now</button></div></div>`,
      { onMount: (el, close) => {
        const dismiss = () => localStorage.setItem('remDismissed', today() + ' ' + t);
        el.querySelector('[data-a=done]').onclick = async () => { dismiss(); await checkIn(); close(); render(); celebrateStreak(); };
        el.querySelector('[data-a=add]').onclick = () => { dismiss(); close(); render(); setTimeout(() => openEditor(null), 240); };
      } });
  }

  // ---------- TEMPLATES: categories that fit how you live (js/templates.js) ----------
  const tplLabel = (n) => splitEmoji(n).label.trim().toLowerCase();
  // everything the picked templates would add: [{ name, type, nw, subs: [{ name, nw }] }] and savings accounts. Nothing twice
  function tplBuild(st) {
    const live = st.fresh ? [] : D().categories.filter(c => !c.deleted && !c.pj && (!c.parentId || !(Store.category(c.parentId) || { deleted: true }).deleted));
    const have = { expense: new Set(), income: new Set() }, tops = [], save = []; for (const c of live) have[c.type].add(tplLabel(c.name));
    const exists = (n, type) => live.some(c => c.type === type && !c.parentId && tplLabel(c.name) === tplLabel(n));
    const add = (name, type, nw, subs) => {
      const key = tplLabel(name), had = have[type].has(key), list = [];
      for (const s of subs) {
        for (const x of s === '@people' ? (st.people.length ? st.people : exists(name, type) ? [] : ['Money to family']) : s === '@projects' ? st.projects : [s]) {
          const m = /^(.*?)(?::([wa]))?$/.exec(x), n = s[0] === '@' ? x : m[1], l = n.toLowerCase(); if (have[type].has(l)) continue;
          have[type].add(l); list.push({ name: n, nw: s[0] !== '@' && m[2] ? (m[2] === 'w' ? 'want' : 'ask') : nw, who: s === '@people' });
        }
      }
      const t = tops.find(t => t.type === type && tplLabel(t.name) === key); if (t) { t.subs.push(...list); return; }
      if (exists(name, type)) { if (list.length) tops.push({ name, type, nw, subs: list, old: true }); return; }
      if (had || (subs.length && !list.length && subs[0] !== '@projects')) { if (!had || !list.length) return; }   // every part of it is in another category already
      have[type].add(key); tops.push({ name, type, nw, subs: list });
    };
    const picked = TEMPLATES.filter(t => st.picks.includes(t.id));
    for (const t of picked) for (const g of t.id === 'basic' ? Store.START.filter(x => x[0] === 'income').map(x => x[1]) : t.income) add(g, 'income', '', []);
    for (const t of picked) for (const g of t.id === 'basic' ? Store.START.filter(x => x[0] === 'expense').map(([, n, nw, s]) => [n, nw, s || []]) : t.groups) add(g[0], 'expense', g[1], g[2]);
    if (st.people.length && !tops.some(t => t.subs.some(s => s.who))) add('👪 Family', 'expense', 'need', ['@people']);
    for (const t of picked) for (const s of t.save || []) if (!save.includes(s) && !D().accounts.some(a => a.name.toLowerCase() === s.toLowerCase())) save.push(s);
    return { tops, save };
  }
  async function tplApply(st) {
    const d = D(), { tops, save } = tplBuild(st), off = (k) => st.off.has(k), now = Date.now();
    if (st.fresh) d.categories = d.categories.filter(c => c.pj);
    let order = Math.max(0, ...d.categories.map(c => c.order || 0)), n = 0;
    for (const t of tops) {
      const kt = t.type + t.name; let p = t.old && d.categories.find(c => c.type === t.type && !c.parentId && !c.deleted && tplLabel(c.name) === tplLabel(t.name));
      if (!p) { if (off(kt)) continue; p = { id: Store.uid(), name: t.name, type: t.type, parentId: null, order: ++order, deleted: false, utime: now, tk: splitEmoji(t.name).label, ...(t.nw ? { nw: t.nw } : {}) }; d.categories.push(p); n++; }
      let k = Math.max(0, ...d.categories.filter(c => c.parentId === p.id).map(c => c.order || 0));
      for (const s of t.subs) if (!off(kt + '/' + s.name)) { d.categories.push({ id: Store.uid(), name: s.name, type: t.type, parentId: p.id, order: ++k, deleted: false, utime: now, tk: s.name, ...(s.nw !== p.nw ? { nw: s.nw } : {}) }); n++; }
    }
    d.settings.tpl = [...new Set([...(d.settings.tpl || []), ...st.picks])];
    for (const s of save) if (!off('save/' + s)) { const g = d.groups.find(g => /sav|invest/i.test(g.name)) || d.groups[d.groups.length - 1]; await Store.upsertAccount({ name: s, groupId: g && g.id, hidden: false, savings: true }); }
    await Store.save(); return n;
  }
  const OPENING = 'Opening balance';
  const tplCards = (st, l) => l.map(t => `<button class="tp-card ${st.picks.includes(t.id) ? 'on' : ''}" data-tp="${t.id}" role="checkbox" aria-checked="${st.picks.includes(t.id)}"><i>${t.e}</i><span><b>${t.name}</b><small>${t.about}</small></span><u>${st.picks.includes(t.id) ? '✓' : ''}</u></button>`).join('');
  const tplNew = (fresh) => ({ fresh, step: 0, picks: fresh ? ['basic'] : [], people: [], projects: [], off: new Set() });
  function tplHtml(st) {
    const bar = `<div class="tp-bar">${[0, 1, 2].map(i => `<i class="${i <= st.step ? 'on' : ''}"></i>`).join('')}</div>`;
    if (st.step === 0) return `${bar}<h2>How do you live and work?</h2><p class="muted">Pick one or more. You get categories that fit you.</p>
      ${tplCards(st, TEMPLATES.filter(t => t.id !== 'basic'))}
      <div class="tp-foot"><button class="save-big" data-a="next">Next</button></div>`;
    const names = (k, list) => `<div class="tp-in"><input class="input" id="tp-${k}" placeholder="Type a name" autocomplete="off" maxlength="30"><button class="btn primary" data-add="${k}">＋ Add</button></div>
      ${list.map((n, i) => `<div class="tp-name"><i>${k === 'people' ? '💝' : '📁'}</i><span><b>${esc(n)}</b><small>${k === 'people' ? 'Family' : 'Projects'} › ${esc(n)}</small></span><button data-del="${k}" data-i="${i}" aria-label="Remove ${esc(n)}">✕</button></div>`).join('')}`;
    if (st.step === 1) return `${bar}<h2>Who do you send money to?</h2><p class="muted">You will see how much went to each person.</p>${names('people', st.people)}
      <p class="muted small">🔒 Names stay only on your phone and in your backups.</p>
      ${st.picks.includes('home') ? `<h3 class="tp-h3">Your projects</h3><p class="muted">See what each one costs you.</p>${names('projects', st.projects)}` : ''}
      <div class="tp-foot"><button class="save-big" data-a="next">Next</button></div>`;
    const { tops, save } = tplBuild(st), chip = (k, n, c) => `<button class="tp-chip ${st.off.has(k) ? 'off' : c}" data-off="${esc(k)}" aria-pressed="${!st.off.has(k)}">${st.off.has(k) ? '' : '✓ '}${esc(n)}</button>`;
    const inc = tops.filter(t => t.type === 'income'), exp = tops.filter(t => t.type === 'expense');
    return `${bar}<h2>New categories</h2><p class="muted">Tap one to leave it out. You can change all later.</p><p class="tp-key"><span class="tp-chip need">Need</span><span class="tp-chip want">Want</span> already marked for you</p>
      ${!tops.length && !save.length ? '<p class="empty-msg">You already have all of these.</p>' : ''}
      ${inc.length ? `<div class="tp-group"><b>💰 Income</b><div>${inc.map(t => chip('income' + t.name, splitEmoji(t.name).label, '')).join('')}</div></div>` : ''}
      ${exp.map(t => { const k = 'expense' + t.name, out = st.off.has(k); return `<div class="tp-group ${out ? 'out' : ''}"><b>${esc(t.name)}${t.old ? ' <small>you have this one</small>' : ` <button data-off="${esc(k)}">${out ? 'Put back' : 'Leave out'}</button>`}</b>${t.subs.length && !out ? `<div>${t.subs.map(s => chip(k + '/' + s.name, s.name, s.nw)).join('')}</div>` : ''}</div>`; }).join('')}
      ${save.length ? `<div class="tp-group"><b>🐷 Savings accounts</b><div>${save.map(s => chip('save/' + s, s, '')).join('')}</div><small>Money you move here does not count as spending.</small></div>` : ''}
      <div class="tp-foot"><button class="save-big" data-a="start">✓ Add them</button></div>`;
  }
  function tplBind(el, st, paint, done) {
    $$('[data-tp]', el).forEach(b => b.onclick = () => { const i = st.picks.indexOf(b.dataset.tp); if (i < 0) st.picks.push(b.dataset.tp); else st.picks.splice(i, 1); paint(); });
    const addName = (k) => { const n = el.querySelector('#tp-' + k).value.trim().replace(/\s+/g, ' '); if (!n) return false; if (!st[k].some(x => x.toLowerCase() === n.toLowerCase())) st[k].push(n); return true; };
    $$('[data-add]', el).forEach(b => { const k = b.dataset.add, go = () => { if (addName(k)) { paint(); el.querySelector('#tp-' + k).focus(); } }; b.onclick = go; el.querySelector('#tp-' + k).onkeydown = (e) => { if (e.key === 'Enter') go(); }; });
    $$('[data-del]', el).forEach(b => b.onclick = () => { st[b.dataset.del].splice(+b.dataset.i, 1); paint(); });
    $$('[data-off]', el).forEach(b => b.onclick = () => { const k = b.dataset.off; if (st.off.has(k)) st.off.delete(k); else st.off.add(k); const y = scrollY; paint(); window.scrollTo(0, y); });
    const on = (a, fn) => { const b = el.querySelector(`[data-a=${a}]`); if (b) b.onclick = fn; };
    on('next', () => { if (!st.step && !st.picks.length) return toast('Pick at least one'); if (st.step === 1) ['people', 'projects'].forEach(k => el.querySelector('#tp-' + k) && addName(k)); st.step++; paint(); window.scrollTo(0, 0); });
    on('start', async (e) => { e.target.disabled = true; done(await tplApply(st)); });
  }
  // ---------- EASY START: your money, how you live, the first entry. The rest waits on Home ("Finish when you like") ----------
  // settings.setup 2 = accounts and categories are saved, only the first entry is left
  let setup = null;
  const inSetup = () => S.tab === 'trans' && !S.noSetup && (D().settings.setup === 2 || (!D().settings.tpl && D().txs.every(t => t.shT)));   // shT: it came from a friend's link, before any setup
  const setupNew = () => ({ ...tplNew(true), step: D().settings.setup === 2 ? 2 : 0, text: '', cats: {}, money: [{ k: 'cash', name: 'Cash', on: true, amt: '' }, ...["People's Bank", 'BOC', 'Commercial Bank', 'HNB'].map(n => ({ k: 'bank', name: n, amt: '' })), { k: 'card', name: 'Credit card', amt: '' }] });
  function setupHtml(st) {
    const bar = `<div class="tp-bar">${[0, 1, 2].map(i => `<i class="${i <= st.step ? 'on' : ''}"></i>`).join('')}</div>`;
    if (st.step === 0) return `${bar}<h2>Where is your money?</h2><p class="muted">Tap what you use. Type about how much is in it.</p>
      ${st.money.map((m, i) => `<div class="tp-card es-m ${m.on ? 'on' : ''}"><button class="es-t" data-m="${i}" role="checkbox" aria-checked="${!!m.on}">${accBadge({ name: m.name, ...(m.k === 'card' ? { logo: 'e:💳' } : {}) })}<span><b>${esc(m.name)}</b><small>${m.on ? m.k === 'card' ? 'How much do you owe on it?' : m.k === 'cash' ? 'In your wallet' : 'In the bank now' : 'Tap to add'}</small></span>${m.on ? '' : '<u></u>'}</button>${m.on ? `<input class="input" data-amt="${i}" inputmode="decimal" value="${esc(m.amt)}" placeholder="0" aria-label="${esc(m.name)} amount">` : ''}</div>`).join('')}
      <button class="link-btn es-more" data-a="more">＋ Another bank or account</button>
      <div class="tp-foot"><button class="save-big" data-a="money">Next</button>${D().txs.length ? '<button class="link-btn" data-a="later">Not now</button>' : '<button class="link-btn" data-a="have">I already have data to bring in</button>'}</div>`;
    if (st.step === 1) return `${bar}<h2>How do you live and work?</h2><p class="muted">Pick one or more. You get categories that fit you.</p>${tplCards(st, TEMPLATES)}
      <div class="tp-foot"><button class="save-big" data-a="live">Next</button><button class="btn block" data-a="skip">Skip, I will make my own</button></div>`;
    return `${bar}<h2>What did you spend today?</h2><p class="muted">Just write it like you say it.</p><textarea class="input es-text" id="es-text" rows="3" placeholder="Lunch 500, bus 80" aria-label="What you spent">${esc(st.text)}</textarea>
      <label class="lbl">Or try one of these</label><div class="chip-row wrap">${['Lunch 500', 'PickMe 900', 'Groceries 2500'].map(t => `<button class="chip" data-try="${t}">${t}</button>`).join('')}</div>
      <div id="es-list"></div><p class="muted small">Talking in Sinhala needs the free Smart voice. You can turn it on later.</p>
      <div class="tp-foot"><button class="save-big" data-a="add"></button><button class="btn block" data-a="end">Skip</button></div>`;
  }
  // the accounts they ticked. An amount becomes a balance, never income
  async function setupMoney(list) {
    const d = D(), gs = [...d.groups].sort((a, b) => a.order - b.order), on = list.filter(m => m.on), at = Date.now() - 6e4;
    const cash = Store.account('a-cash'); if (cash && on.length && !on.some(m => m.k === 'cash') && !d.txs.some(t => [t.accountId, t.toAccountId].includes('a-cash'))) d.accounts = d.accounts.filter(a => a !== cash);
    for (const m of on) {
      let a = d.accounts.find(x => !isPerson(x) && x.name.toLowerCase() === m.name.toLowerCase());
      if (!a) { const g = gs.find(x => (m.k === 'cash' ? /cash/i : m.k === 'other' ? /other/i : /bank/i).test(x.name)) || gs[0]; a = { name: m.name, groupId: g && g.id, hidden: false, person: false, ...(m.k === 'card' ? { savings: false, logo: 'e:💳' } : {}) }; await Store.upsertAccount(a); }
      const v = Math.round(parseFloat(String(m.amt).replace(/,/g, '')) * 100) / 100; if (!Number.isFinite(v) || String(m.amt).trim() === '') continue;
      const diff = Math.round(((m.k === 'card' ? -Math.abs(v) : v) - (Store.balances()[a.id] || 0)) * 100) / 100;
      if (diff) await Store.upsertTx({ type: 'adjust', amount: diff, accountId: a.id, date: today(), time: at, note: OPENING });
    }
  }
  function viewSetup() { setup = setup || setupNew(); return `<div class="tp">${setupHtml(setup)}</div>`; }
  function bindSetup(root) {
    const st = setup, on = (a, fn) => { const b = root.querySelector(`[data-a=${a}]`); if (b) b.onclick = fn; }, stay = () => { const y = scrollY; render(); window.scrollTo(0, y); };
    const go = (n) => { st.step = n; window.scrollTo(0, 0); render(); };
    const end = async (msg) => { const s = D().settings; delete s.setup; s.finish = 1; await Store.save(); setup = null; window.scrollTo(0, 0); render(); toast(msg); };
    $$('[data-m]', root).forEach(b => b.onclick = () => { const i = +b.dataset.m, m = st.money[i]; m.on = !m.on; stay(); if (m.on) { const x = document.querySelector(`[data-amt="${i}"]`); if (x) x.focus(); } });
    $$('[data-amt]', root).forEach(x => x.oninput = () => { st.money[+x.dataset.amt].amt = x.value; });
    const more = (n, k = 'bank') => { if (n && !st.money.some(m => m.name.toLowerCase() === n.toLowerCase())) st.money.splice(st.money.length - 1, 0, { k, name: n, amt: '', on: true }); stay(); };
    on('more', () => pickList('Which one?', `<div class="chip-row wrap">${Sms.BANK_NAMES.filter(n => !st.money.some(m => m.name === n)).map(n => `<button class="chip" data-pick="${esc(n)}">${accBadge({ name: n }, 'in-chip')}&nbsp;${esc(n)}</button>`).join('')}<button class="chip" data-pick="_own">＋ Another name</button></div>`,
      async (v) => { if (v !== '_own') return more(v); const n = await UI.prompt('Name of the account'); if (n && n.trim()) more(n.trim().slice(0, 40), 'other'); }));
    on('money', () => { if (!st.money.some(m => m.on)) return toast('Tick at least one'); const bad = st.money.find(m => m.on && String(m.amt).trim() && !Number.isFinite(parseFloat(String(m.amt).replace(/,/g, '')))); if (bad) return toast(`Check the amount of ${bad.name}`); go(1); });
    on('later', async () => { D().settings.tpl = []; await end('OK. You can do it later in More'); });
    on('have', () => { S.noSetup = true; setup = null; window.scrollTo(0, 0); render(); });
    $$('[data-tp]', root).forEach(b => b.onclick = () => { const i = st.picks.indexOf(b.dataset.tp); if (i < 0) st.picks.push(b.dataset.tp); else st.picks.splice(i, 1); stay(); });
    const save = async (b, tpl) => {
      if (tpl && !st.picks.length) return toast('Pick at least one'); b.disabled = true;
      await setupMoney(st.money);
      if (tpl) { for (const s of tplBuild(st).save) st.off.add('save/' + s); await tplApply({ ...st, fresh: !D().txs.some(t => t.categoryId) }); } else D().settings.tpl = [];
      D().settings.setup = 2; await Store.save(); go(2);
    };
    on('live', (e) => save(e.currentTarget, true)); on('skip', (e) => save(e.currentTarget, false)); on('end', () => end('You are ready. Tap ＋ to add your first entry'));
    const ta = root.querySelector('#es-text'); if (!ta) return;
    const box = root.querySelector('#es-list'), ok = root.querySelector('[data-a=add]'); let list = [];
    const paint = () => {
      const first = (accsMine()[0] || {}).id;
      list = vLocal(st.text, 'expense').map(x => { if (st.cats[x.text]) { x.categoryId = st.cats[x.text]; x.ask = null; }
        if (!x.categoryId) x.categoryId = (x.ask || [])[0] || (x.type === 'income' && (D().categories.find(c => c.type === 'income' && !c.deleted && /salary/i.test(c.name)) || {}).id) || null;   // they can tap it to change
        if (x.type !== 'transfer' && !x.accountId) x.accountId = first; return x; });
      box.innerHTML = list.length ? `<label class="lbl">MoneyTalk understood</label><div class="card bl-list">${list.map((x, i) => `<button class="bl-row" data-c="${i}">${x.categoryId ? txIcon(x, catInfo(x)) : `<i class="badge li-b">${IC('tag', 20)}</i>`}<span><b${x.categoryId ? '' : ' class="exp"'}>${x.categoryId ? esc(splitEmoji(Store.category(x.categoryId).name).label) : 'Tap to pick a category'}</b><small>${esc([x.note, accLabel(Store.account(x.accountId) || { name: '' })].filter(Boolean).join(' · '))}</small></span><span class="bl-amt ${x.type === 'income' ? 'inc' : 'exp'}"><b>${x.type === 'income' ? '+' : '−'}${money(x.amount, false)}</b></span></button>`).join('')}</div>`
        : st.text.trim() ? '<p class="muted small">Write a word and a number, like “Lunch 500”.</p>' : '';
      const n = list.filter(vReady).length; ok.disabled = !n || n < list.length; ok.textContent = list.length > 1 ? `✓ Add ${list.length} entries` : '✓ Add it';
      $$('[data-c]', box).forEach(b => b.onclick = () => { const x = list[+b.dataset.c]; pickCategory(x.type, (v) => { st.cats[x.text] = v; paint(); }); });
    };
    ta.oninput = () => { st.text = ta.value; paint(); }; $$('[data-try]', root).forEach(b => b.onclick = () => { st.text = (st.text.trim() ? st.text.trim().replace(/,$/, '') + ', ' : '') + b.dataset.try; ta.value = st.text; paint(); });
    ok.onclick = async () => {
      const items = list.filter(vReady); if (!items.length) return; ok.disabled = true;
      await Store.addTxs(items.flatMap((x, k) => vTxs(x, k)).map(p => p.tx)); voiceLearn(items.filter(x => x.categoryId));
      await end(`✓ ${items.length > 1 ? items.length + ' entries' : 'Your first entry is'} added`);
    };
    paint();
  }
  const accsMine = () => D().accounts.filter(a => !a.hidden && !isPerson(a)).sort((a, b) => (/cash/i.test(b.name) - /cash/i.test(a.name)) || (a.order || 0) - (b.order || 0));
  // what is left to set up, on Home until it is done or closed
  function finishList() {
    const s = D().settings; if (!s.finish) return [];
    return [['👛', 'Accounts and categories', 'Done', true], ...(Drive.configured() ? [['☁️', 'Copy in Google Drive', 'So you never lose your data', Drive.connected(), openDrivePage]] : []),
      ['🎙️', 'Smart voice', 'Talk in සිංහල, Singlish or English', gemOn(), () => openGemini(render)], ['🎯', 'Split your money', '50 / 30 / 20 or your own', !!(s.plans || []).length, () => openPlan(render)],
      ['💝', 'People you send money to', 'See how much went to each', !!s.finPeople, () => openTemplates(async () => { D().settings.finPeople = 1; await Store.save(); render(); }, 1)]];
  }
  function finishCard() {
    const l = finishList(), n = l.filter(x => x[3]).length; if (!l.length || n === l.length) return '';
    return `<div class="card fin"><div class="fin-h"><b>Finish when you like</b><small>${n} of ${l.length}</small><button data-fx aria-label="Hide">${IC('x', 16)}</button></div>${l.map((x, i) => `<button class="fin-r" ${x[3] ? 'disabled' : `data-fin="${i}"`}><i>${x[0]}</i><span><b>${x[1]}</b><small>${x[3] ? 'Done' : x[2]}</small></span>${x[3] ? '<u class="inc">✓</u>' : '<u>Set up ›</u>'}</button>`).join('')}</div>`;
  }
  function bindFinish(root) {
    const x = root.querySelector('[data-fx]'); if (!x) return; const l = finishList();
    x.onclick = async () => { delete D().settings.finish; await Store.save(); render(); toast('Hidden. Everything is in More'); };
    $$('[data-fin]', root).forEach(b => b.onclick = () => l[+b.dataset.fin][4]());
  }
  function openTemplates(after, step) {
    const st = tplNew(false); if (step) st.step = step;
    sheet('<div class="sheet-body tp"></div>', { full: true, onMount: (el, close) => {
      const box = el.querySelector('.tp'), paint = () => { const y = box.scrollTop; box.innerHTML = tplHtml(st); tplBind(box, st, paint, (n) => { close(); toast(n ? `✓ ${n} categories added` : 'Nothing new to add'); render(); if (after) after(); }); box.scrollTop = y; };
      paint();
    } });
  }

  // ---------- HOME: only the important things ----------
  const MONTH_FULL = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December'];
  function goPage(p) {
    if (p !== 'list') Object.assign(F, { types: [], cats: [], accs: [], nw: [], tags: [], shops: [], pjs: [], min: '', max: '', period: 'month' });
    pjMonths = false; Object.assign(S, { tab: 'trans', page: p, searching: false, search: '', homeMode: 'list' }); window.scrollTo(0, 0); render();
  }
  function homeAccs() {   // the accounts you use most come first
    const from = isoDate(new Date(Date.now() - 60 * 864e5)), n = {};
    for (const t of D().txs) if (t.date >= from) for (const id of [t.accountId, t.toAccountId]) if (id) n[id] = (n[id] || 0) + 1;
    return D().accounts.filter(a => !a.hidden && !isPerson(a)).sort((a, b) => (n[b.id] || 0) - (n[a.id] || 0) || (a.order || 0) - (b.order || 0)).slice(0, 8);
  }
  const newest = () => D().txs.filter(t => t.date <= today() && !(t.splitOf && splitMain(t))).sort(sortTx);
  // the picture of a subscription: its shop logo when shop logos are on, else the category picture
  function subIcon(s) { const t = { type: 'expense', note: s.name, categoryId: s.categoryId }; return txIcon(t, Store.category(s.categoryId) ? catInfo(t) : { emoji: '🔁', icon: 'ticket' }); }
  // ---------- HOME TIPS: when this month's entries change (at most every 15 minutes) Gemini looks at this month's spending and writes 3 short tips ----------
  const tipsOn = () => gemOn() && localStorage.getItem('geminiTipsOff') !== '1';
  const tipsCache = () => { try { return JSON.parse(localStorage.getItem('gemTips') || 'null'); } catch (e) { return null; } };
  // totals per category for this month, last month and the 3 months before: no balances, no account names.
  // The app works out every number (differences too), so Gemini only puts them into words. nums: every number it may use.
  function tipFacts() {
    const [y, m] = curMonth(), s = monthLeft(), day = daysFrom(mStart(y, m), today()) + 1, len = daysFrom(mStart(y, m), mEnd(y, m)) + 1, early = day <= 5;
    const pm = monthOf(y, m, 1), upto = sameDay(...pm), mon = [0, 1, 2, 3].map(k => spentByTop(...monthOf(y, m, k)));
    const byDay = new Map(), wk = new Map(), times = new Map(), notes = new Map(), nums = new Set();
    const r = (v) => Math.round(v || 0), R = (v) => { v = r(v); nums.add(Math.abs(v)); return 'Rs ' + Math.abs(v).toLocaleString('en-US'); };
    const P = (a, b) => { if (!b) return ''; const v = Math.round(Math.abs(a - b) / b * 100); nums.add(v); return ` (${v}%)`; };
    for (const t of myTxs()) if (t.type === 'expense') {
      const top = t.categoryId && Store.topCategory(t.categoryId); if (!top) continue;
      if (inPeriod(t, ...pm) && t.date <= upto) byDay.set(top.id, (byDay.get(top.id) || 0) + t.amount);
      if (inPeriod(t, y, m)) {
        times.set(top.id, (times.get(top.id) || 0) + 1);
        const g = parseDate(t.date).getDay(); if (g === 0 || g === 6) wk.set(top.id, (wk.get(top.id) || 0) + t.amount);
        const k = shopOf(t.note).trim().slice(0, 24); if (k.length >= 2 && !/^[\d.,\s]+$/.test(k)) { const n = notes.get(top.id) || new Map(); notes.set(top.id, n); n.set(k, (n.get(k) || 0) + t.amount); }
      }
    }
    const ids = [...new Set([...mon[0].keys(), ...mon[1].keys()])].sort((a, b) => (mon[0].get(b) || 0) + (mon[1].get(b) || 0) - (mon[0].get(a) || 0) - (mon[1].get(a) || 0)).slice(0, 14);
    const rows = ids.map(id => { const c = Store.category(id), now = r(mon[0].get(id)), was = r(byDay.get(id)), avg = (r(mon[1].get(id)) + r(mon[2].get(id)) + r(mon[3].get(id))) / 3, n = notes.get(id);
      const vs = early ? '' : was === now ? ' | same as last month by the same day' : ` | ${R(now - was)}${P(now, was)} ${now > was ? 'MORE' : 'LESS'} than last month by the same day (${R(was)})`;
      return `${splitEmoji(c.name).label} (${catNw(id) || 'not set'}) | this month ${R(now)} in ${times.get(id) || 0} entries, ${R(wk.get(id))} on weekends${vs} | last month in total ${R(mon[1].get(id))} | average of the last 3 full months ${R(avg)}${n ? ' | what the notes say it was for: ' + [...n.entries()].sort((a, b) => b[1] - a[1]).slice(0, 4).map(([k, x]) => `${k} ${R(x)}`).join(', ') : ''}`; });
    const tot = early ? '' : ` Spent last month by the same day: ${R(s.was)}, so this month is ${Math.abs(r(s.sofar) - r(s.was)) < 1 ? 'the same' : `${R(s.sofar - s.was)}${P(s.sofar, s.was)} ${s.sofar > s.was ? 'MORE' : 'LESS'}`}.`;
    const text = `Today is day ${day} of ${len} of this month.${early ? ' It is early in the month: do not compare with last month.' : ''}
Income this month: ${R(s.inc)}. Spent this month: ${R(s.exp)}.${tot}${s.inc ? ` Left to spend this month after bills and saving: ${R(s.left)}.` : ''}
Spending by category (name (need or want) | money in rupees):
${rows.join('\n')}`;
    for (let i = 0; i <= 31; i++) nums.add(i);   // days, entries, "3 tips"
    return { text, nums: [...nums] };
  }
  // a tip may only use numbers that are in today's facts (a rupee either way for rounding)
  function tipOk(text, nums) {
    const got = String(text).match(/\d[\d,]*(\.\d+)?/g) || [];
    return got.every(x => { const v = +x.replace(/,/g, ''); return nums.some(n => Math.abs(n - v) <= 1); });
  }
  // this month's entries, in a few characters: when they change, the tips are made again
  const tipSig = () => { const [y, m] = curMonth(); let n = 0, v = 0; for (const t of myTxs()) if ((t.type === 'expense' || t.type === 'income') && inPeriod(t, y, m)) { n++; v += t.amount; } return n + ':' + Math.round(v); };
  let tipsBusy = false;
  async function tipsLoad() {
    if (!tipsOn() || tipsBusy || !navigator.onLine || D().txs.length < 20) return;
    const sig = tipSig(), c = tipsCache(); if (c && c.day === today() && c.key === gemKey().slice(-6) && c.sig === sig) return;
    const last = +localStorage.getItem('gemTipsAt') || 0; if (Date.now() - last < 15 * 60e3) return;   // at most every 15 minutes, also when it fails
    localStorage.setItem('gemTipsAt', String(Date.now())); tipsBusy = true;
    // tips of the last days: never the same tip again, and a topic can't come back for 7 days
    let hist = []; try { hist = JSON.parse(localStorage.getItem('gemTipsHist') || '[]'); } catch (e) { hist = []; }
    const week = new Set(hist.filter(h => daysFrom(h.d, today()) < 7).map(h => String(h.topic || '').toLowerCase()));
    const S2 = (t, extra) => Object.assign({ type: t }, extra || {});
    const facts = tipFacts();
    try {
      const j = await gemCall(gemKey(), {
        contents: [{ role: 'user', parts: [{ text: `You are a friendly helper inside a Sri Lankan person's money app. From the facts below, write up to 3 short tips about their spending this month. Fewer is fine when there is nothing useful to say.
Each tip: one or two simple English sentences, at most 120 characters, about one category or the whole month. Make them different, for example something that went up, something going well, or one small practical idea.
Use the notes to understand what the money was really for (for example "Protein" is gym and fitness, "Barber" and "Hair oil" are hair care, "Pol" is coconuts) and talk about that when it helps.
Every number must be copied exactly from the facts. Never add, subtract or work out a new number or percentage yourself. Only say MORE or LESS where the facts say it.
Write money as "Rs 6,200". Put the most important number or words in **double stars**. Be kind, not preachy. No advice about investments, loans, tax or insurance.
emoji: one emoji that fits the tip (for example 🍔 for food).
topic: the category the tip is about, written exactly as in the list below, or "whole month".
${hist.length ? `Tips you already gave on earlier days. Never repeat them or say the same thing in other words. Talk about other categories or other ideas. Topics used in the last 7 days, do not use them again unless nothing else is worth saying: ${[...week].filter(Boolean).join(', ') || 'none'}.
${hist.slice(-21).map(h => `- ${h.d}: [${h.topic || ''}] ${h.t}`).join('\n')}
` : ''}
${facts.text}` }] }],
        generationConfig: { temperature: 0.3, responseMimeType: 'application/json', responseSchema: S2('OBJECT', { properties: { tips: S2('ARRAY', { items: S2('OBJECT', { properties: { emoji: S2('STRING'), topic: S2('STRING'), text: S2('STRING') }, required: ['emoji', 'topic', 'text'] }) }) }, required: ['tips'] }) },
      });
      const raw = (((j.candidates || [])[0] || {}).content || {}).parts || [], ans = JSON.parse(raw.map(p => p.text || '').join(''));
      const said = new Set(hist.map(h => String(h.t).toLowerCase().replace(/[^a-z0-9]/g, '')));
      let all = (ans.tips || []).filter(t => t && t.text && tipOk(t.text, facts.nums) && !said.has(String(t.text).toLowerCase().replace(/[^a-z0-9]/g, '')));
      const fresh = all.filter(t => !week.has(String(t.topic || '').toLowerCase())); if (fresh.length) all = fresh;
      const tips = all.slice(0, 3).map(t => ({ e: String(t.emoji || '✨').slice(0, 4), t: String(t.text).slice(0, 180), topic: String(t.topic || '').slice(0, 40) }));
      const old = tipsCache(), kept = old && old.day === today() ? old.tips || [] : [];
      if (tips.length) localStorage.setItem('gemTipsHist', JSON.stringify([...hist, ...tips.map(t => ({ d: today(), t: t.t, topic: t.topic }))].slice(-30)));
      // keep today's earlier tips that are still true, after the new ones
      const out = [...tips, ...kept.filter(t => tipOk(t.t, facts.nums) && !tips.some(n => n.t === t.t))].slice(0, 3);
      localStorage.setItem('gemTips', JSON.stringify({ day: today(), key: gemKey().slice(-6), sig, tips: out })); localStorage.setItem('gemTipI', '0');
      if (S.tab === 'trans' && S.page === 'home') render();
    } catch (e) { /* no new tip now: today's tips that are still true stay */ }
    tipsBusy = false;
  }
  function tipCard() {
    const c = tipsOn() && tipsCache(); if (!c || !c.tips || !c.tips.length || c.day !== today()) return '';
    const nums = c.sig === tipSig() ? null : tipFacts().nums, list = nums ? c.tips.filter(t => tipOk(t.t, nums)) : c.tips;   // entries changed: only tips that are still true
    if (!list.length) return '';
    const i = (+localStorage.getItem('gemTipI') || 0) % list.length, t = list[i];
    const txt = esc(t.t).replace(/\*\*(.+?)\*\*/g, '<b>$1</b>');
    return `<button class="home-tip" id="home-tip" aria-label="Next tip"><i>${esc(t.e)}</i><p><s>${IC('sparkles', 12)} GEMINI</s>${txt}</p>
      ${list.length > 1 ? `<span class="tip-dots">${list.map((_, k) => `<u class="${k === i ? 'on' : ''}"></u>`).join('')}</span>` : ''}</button>`;
  }
  function viewHome() {
    const s = monthLeft(), todo = todoList().filter(x => !x.soft).length, bal = Store.balances(), accs = homeAccs(), nx = subNext()[0], latest = newest().filter(t => t.note !== OPENING).slice(0, 4), d = s.was - s.sofar;
    const cmp = !s.was ? '' : Math.abs(d) < 1 ? ' · same as last month by today' : ` · <b class="${d > 0 ? 'inc' : 'exp'}">${money(Math.abs(d), false)} ${d > 0 ? 'less' : 'more'}</b> than last month by today`;
    const near = s.inc && s.left >= 0 && s.left < s.inc * 0.1;
    const big = !s.inc ? [money(s.exp, false), 'spent this month', ''] : s.left >= 0 ? [money(s.left, false), near ? 'left this month. Go slow!' : 'left this month', near ? 'near' : 'ok'] : [money(-s.left, false), 'over your plan this month', 'bad']; const used = s.inc ? Math.max(0, Math.min(100, (s.inc - s.left) / s.inc * 100)) : 0;
    const no = (a) => lastNo(a) && !a.name.includes(lastNo(a)) ? '•• ' + lastNo(a) : ((D().groups.find(g => g.id === a.groupId) || {}).name || '').replace(/^accounts?$/i, '');
    const [cy, cm] = curMonth(), own = ownMonth(), open = D().settings.monthOpen === monthKey(...monthOf(cy, cm, -1)), gone = daysFrom(mStart(cy, cm), today()), to = daysFrom(today(), mEnd(cy, cm)) + 1;
    if (own && s.inc && s.left >= 0) big[1] = open ? 'left until your salary comes' : 'left until salary day';
    const head = `<header class="top"><button class="top-mo" id="home-mo"><h1>${MONTH_FULL[cm]}<span class="mo-dd">${IC('chevron-down', 20)}</span></h1>${oddMonth(cy, cm) ? `<small>${range(cy, cm)}</small>` : ''}</button>
        <span class="top-r">${bakLine()}<button class="ask-pill" id="ask-open" aria-label="Ask about your money">${IC('sparkles', 16)}Ask</button><button class="icon-btn bell" id="bell" aria-label="To do${todo ? ', ' + todo : ''}">${IC('bell', 20)}${todo ? `<i>${todo}</i>` : ''}</button></span></header>`;
    const heroHtml = `<div class="home-hero ${big[2]}" data-state="${big[2]}"><i class="hh-wash"></i><button class="hh-main" id="left-open"><b class="hh-big" data-roll="hero" data-v="${big[0].replace(/,/g, '')}">${big[0]}</b><span>${big[2] === 'bad' ? IC('triangle-alert', 16) + ' ' : ''}${big[1]}</span>${s.inc ? `<em class="hh-pace"><i style="width:${used}%"></i></em>` : ''}<span class="hh-io"><em><i>Income</i><b data-roll="inc" data-v="${s.inc}">${money(s.inc, false)}</b></em><em><i>Expense</i><b data-roll="exp" data-v="${s.exp}">${money(s.exp, false)}</b></em></span>${cmp || !s.inc ? `<small>${s.inc ? cmp.replace(/^ · /, '') : `Add your income to see what is left${cmp}`}</small>` : ''}${own ? `<em class="hh-bar"><i style="width:${Math.round(gone / (gone + to) * 100)}%"></i></em><small>${open ? 'Waiting for your salary' : `${to} day${to === 1 ? '' : 's'} left`}</small>` : ''}</button>
        ${nx && nx.n <= 31 ? `<button class="hh-next" id="next-sub">${subIcon(nx.s)}<span><b>${esc(nx.s.name)}</b> ${money(nx.s.amount, false)}</span><small>${nx.n < 0 ? 'was due ' : ''}${subWhen(nx.n)}</small></button>` : ''}</div>${finishCard()}`;
    const vp = vPending();
    const B = {
      hero: heroHtml,
      tip: tipCard(),
      buds: budgetRings(),
      accs: accs.length ? `<div class="home-lbl">Accounts <button id="accs-all">See all</button></div>
      <div class="home-accs">${accs.map(a => `<button class="home-acc" data-hacc="${esc(a.id)}"><span>${accBadge(a)}<span>${esc(splitEmoji(a.name).emoji ? splitEmoji(a.name).label : a.name)}<small>${esc(no(a))}</small></span></span><b class="${(bal[a.id] || 0) < 0 ? 'exp' : ''}">${money(bal[a.id] || 0, false)}</b></button>`).join('')}</div>` : '',
      latest: `<div class="home-lbl">Latest <button id="list-all">See all</button></div>
      ${latest.length ? `<section class="day home-latest">${latest.map(t => txRow(t)).join('')}</section>` : '<p class="empty-msg">No entries yet.</p>'}`,
      goals: homeGoals(),
      pjs: homeProjects(),
      cards: yourCards(),
    };
    return head + (vp ? `<button class="home-vo" id="home-vo">${IC('mic', 18)}<span><b>${vp} voice entr${vp === 1 ? 'y' : 'ies'}</b> not added yet</span><u>Open</u></button>` : '')
      + homeOrder().map(k => B[k] ? `<div class="hblk" data-blk="${k}">${B[k]}</div>` : '').join('');
  }
  // ---------- HOME BLOCKS: hold any block to change their order ----------
  const HOME_BLOCKS = { hero: ['wallet', 'Top card', 'Left this month and the next bill'], tip: ['lightbulb', 'Tip of the day', 'One Gemini tip'], buds: ['target', 'Budgets', 'Turns red when you go over'], latest: ['list', 'Latest entries', 'Your 4 newest entries'], goals: ['piggy-bank', 'Goals', 'What you are saving for'], pjs: ['chart-column', 'Projects', 'Profit or loss of your projects'], accs: ['landmark', 'Accounts', 'Your accounts, side by side'], cards: ['pin', 'Your cards', 'Week check-in and pinned questions'] };
  const homeOrder = () => { let l = []; try { l = JSON.parse(localStorage.getItem('homeOrder') || '[]'); } catch (e) { l = []; } l = l.filter(k => HOME_BLOCKS[k]); if (l.length && !l.includes('buds')) l.splice(Math.max(l.indexOf('hero'), l.indexOf('tip')) + 1, 0, 'buds'); if (l.length && !l.includes('pjs')) l.splice(l.indexOf('latest') + 1, 0, 'pjs'); if (l.length && !l.includes('goals')) l.splice(l.indexOf('latest') + 1, 0, 'goals'); for (const k of Object.keys(HOME_BLOCKS)) if (!l.includes(k)) l.push(k); return l; };
  function arrangeHome() {
    sheet(`<div class="sheet-body arr"><div class="vo-head"><h3>Arrange Home</h3><button class="add-x" data-a="ok" aria-label="Done">${IC('x', 20)}</button></div>
      <p class="muted small">Drag a block by its handle to move it.</p><div class="arr-list" id="arr"></div>
      <button class="link-btn" id="arr-reset">${IC('rotate-ccw', 14)} Back to the normal order</button>
      ${localStorage.getItem('weekCardOff') === '1' ? `<button class="link-btn" id="arr-week">${IC('calendar-check', 14)} Show the week check-in again</button>` : ''}
      <button class="btn primary block" data-a="ok">Done</button></div>`, { onMount: (el, close) => {
      const box = el.querySelector('#arr');
      const paint = (order) => { box.innerHTML = order.filter(k => (k !== 'pjs' || homeProjects()) && (k !== 'goals' || homeGoals())).map(k => `<div class="arr-row" data-k="${k}"><span class="arr-h" aria-label="Drag">${IC('grip-vertical', 22)}</span><i>${IC(HOME_BLOCKS[k][0], 20)}</i><span><b>${HOME_BLOCKS[k][1]}</b><small>${HOME_BLOCKS[k][2]}</small></span></div>`).join(''); bind(); };
      const save = () => { localStorage.setItem('homeOrder', JSON.stringify($$('.arr-row', box).map(r => r.dataset.k))); render(); };
      function bind() {
        $$('.arr-row', box).forEach(row => {
          row.onpointerdown = (e) => {   // moving the row in the page loses the pointer, so the page listens
            if (e.button > 0) return; e.preventDefault(); row.classList.add('lift'); if (navigator.vibrate) navigator.vibrate(10);
            const move = (ev) => { let at = null; for (const r of box.children) { if (r === row) continue; const b = r.getBoundingClientRect(); if (ev.clientY < b.top + b.height / 2) { at = r; break; } } if (row.nextSibling !== at && at !== row) box.insertBefore(row, at); };
            const up = () => { document.removeEventListener('pointermove', move); document.removeEventListener('pointerup', up); document.removeEventListener('pointercancel', up); row.classList.remove('lift'); save(); };
            document.addEventListener('pointermove', move); document.addEventListener('pointerup', up); document.addEventListener('pointercancel', up);
          };
        });
      }
      paint(homeOrder());
      el.querySelector('#arr-reset').onclick = () => { localStorage.removeItem('homeOrder'); paint(homeOrder()); render(); toast('Back to the normal order'); };
      const wk = el.querySelector('#arr-week'); if (wk) wk.onclick = () => { localStorage.removeItem('weekCardOff'); wk.remove(); render(); weekNotify(); toast('The week check-in is back'); };
      $$('[data-a=ok]', el).forEach(b => b.onclick = close);
    } });
  }
  // hold a block for half a second → Arrange Home (a normal tap still works)
  function holdToArrange(root) {
    let t = 0, x0 = 0, y0 = 0, fired = false;
    const stop = () => { clearTimeout(t); t = 0; };
    $$('[data-blk]', root).forEach(b => {
      b.addEventListener('pointerdown', (e) => { if (e.button > 0) return; fired = false; x0 = e.clientX; y0 = e.clientY; stop(); t = setTimeout(() => { fired = true; if (navigator.vibrate) navigator.vibrate(20); arrangeHome(); }, 550); });
      b.addEventListener('pointermove', (e) => { if (t && Math.hypot(e.clientX - x0, e.clientY - y0) > 10) stop(); });
      ['pointerup', 'pointercancel', 'pointerleave'].forEach(ev => b.addEventListener(ev, stop));
      b.addEventListener('click', (e) => { if (fired) { e.stopPropagation(); e.preventDefault(); fired = false; } }, true);
      b.addEventListener('contextmenu', (e) => e.preventDefault());
    });
  }
  // ---------- YOUR CARDS: the week check-in and pinned Ask questions ----------
  function weekNums() {
    const t = today(), d = parseDate(t), dow = (d.getDay() + 6) % 7, mon = isoDate(new Date(d.getTime() - dow * 864e5));   // the week starts on Monday
    const pMon = isoDate(new Date(parseDate(mon).getTime() - 7 * 864e5)), pTo = isoDate(new Date(parseDate(t).getTime() - 7 * 864e5));
    const sp = (a, b) => myTxs().filter(x => x.type === 'expense' && x.date >= a && x.date <= b && x.note !== 'Difference').reduce((s, x) => s + x.amount, 0);
    return { now: sp(mon, t), was: sp(pMon, pTo), day: dow, sunday: dow === 6 };
  }
  function weekLine(w) {
    if (!w.was) return w.now ? 'The first week to compare' : 'Nothing spent yet this week';
    const p = Math.round((w.now - w.was) / w.was * 100);
    return Math.abs(p) < 3 ? 'About the same as last week' : p < 0 ? `${-p}% less than last week by today 👏` : `${p}% more than last week by today`;
  }
  const billSig = (l) => l.map(x => x.s.id + x.d).join();
  function yourCards() {
    const l = pins(), wkOn = localStorage.getItem('weekCardOff') !== '1';
    const wk7 = subNext().filter(x => x.n <= 7), bills = wk7.length && localStorage.getItem('billCardHide') !== billSig(wk7);
    if (!l.length && !wkOn && !bills) return '';
    const card = (id, icon, ttl, big, sub, cls = '') => `<div class="ycard ${cls}"><button class="yc-main" data-yc="${id}"><small>${IC(icon, 14)}${esc(ttl)}</small><b>${big}</b>${sub ? `<span>${sub}</span>` : ''}</button><button class="yc-x" data-ycx="${id}" aria-label="Remove">${IC('x', 15)}</button></div>`;
    let h = bills ? card('bills', 'receipt', 'Bills in the next 7 days', money(wk7.reduce((t, x) => t + x.s.amount, 0), false), wk7.slice(0, 3).map(x => `${esc(x.s.name)} ${subWhen(x.n)}`).join(' · ') + (wk7.length > 3 ? ` · ${wk7.length - 3} more` : ''), 'bill') : '';
    if (wkOn) { const w = weekNums(); h += card('week', 'calendar-check', w.sunday ? 'Sunday check-in' : 'This week so far', money(w.now, false), esc(weekLine(w)).replace('👏', '👏'), 'wk'); }
    for (const p of l) { const f = pinNow(p), r = askRun(f), hd = askHead(f, r); h += card(p.id, 'pin', p.title || p.q, hd.big, [hd.lbl, hd.sub].filter(Boolean).join(' · ')); }
    return `<div class="home-lbl">Your cards</div><div class="ycards">${h}</div>`;
  }
  // a notification on Sunday evening with the week (Android app only)
  function weekNotify() {
    if (!Native.on || !Native.setOne) return;
    if (localStorage.getItem('weekCardOff') === '1') return Native.setOne(9300, null);
    const w = weekNums(), d = new Date(); d.setDate(d.getDate() + (7 - ((d.getDay() + 6) % 7) - 1)); d.setHours(19, 0, 0, 0);
    if (d <= new Date()) d.setDate(d.getDate() + 7);
    const same = w.day === 6 || d.getTime() - Date.now() < 7 * 864e5;
    Native.setOne(9300, { at: d, title: 'Your week in MoneyTalk 📊', body: same && w.now ? `${money(w.now)} spent this week · ${weekLine(w).replace(' by today', '')}` : 'Tap to see how your week went' });
  }
  function bindHome(root) {
    { const bv = $('#bud-view', root); if (bv) bv.onclick = openBudgetView; $$('[data-ring]', root).forEach(b => b.onclick = openBudgetView); }
    bindTxRows(root);
    const on = (id, fn) => { const b = $(id, root); if (b) b.onclick = fn; };
    on('#bell', () => goPage('todo')); on('#ask-open', () => openAsk()); on('#bak-line', () => bakWaits() ? driveBackup(false) : openDrivePage()); on('#left-open', openLeft); on('#home-mo', () => openMyMonths()); on('#next-sub', openSubs);
    on('#accs-all', () => { S.tab = 'accounts'; window.scrollTo(0, 0); render(); });
    on('#list-all', () => {   // opens on the month of the newest entry
      const l = newest()[0]; if (l) [S.y, S.m] = monthOfDate(l.date);
      goPage('list');
    });
    $$('[data-hacc]', root).forEach(b => b.onclick = () => openAccount(b.dataset.hacc));
    on('#home-vo', () => openVoice()); on('#pj-all', () => { S.pjMore = false; goPage('pjs'); }); on('#gl-all', () => { S.glMore = false; goPage('goals'); }); $$('[data-gl]', root).forEach(b => b.onclick = () => { S.glMore = false; glOpen(b.dataset.gl); });
    $$('[data-pj]', root).forEach(b => b.onclick = () => pjOpen(b.dataset.pj));
    $$('[data-yc]', root).forEach(b => b.onclick = () => { const id = b.dataset.yc; if (id === 'bills') return openSubs(); if (id === 'week') { const [a, c] = [isoDate(new Date(parseDate(today()).getTime() - ((parseDate(today()).getDay() + 6) % 7) * 864e5)), today()]; return openAsk(null, { q: 'This week', f: { what: 'spent', cats: [], people: [], accs: [], words: '', from: a, to: c, title: 'This week' } }); }
      const p = pins().find(x => x.id === id); if (p) openAsk(null, p); });
    $$('[data-ycx]', root).forEach(b => b.onclick = () => { const id = b.dataset.ycx; if (id === 'bills') { localStorage.setItem('billCardHide', billSig(subNext().filter(x => x.n <= 7))); toast('Hidden until the next bill comes near'); } else if (id === 'week') { localStorage.setItem('weekCardOff', '1'); weekNotify(); toast('Hidden. Hold any block on Home to bring it back'); } else { pinsSave(pins().filter(x => x.id !== id)); toast('Removed from Home'); } render(); });
    holdToArrange(root); bindFinish(root);
    const tip = () => on('#home-tip', () => { localStorage.setItem('gemTipI', (+localStorage.getItem('gemTipI') || 0) + 1); const t = $('#home-tip', root); if (t) t.outerHTML = tipCard(); tip(); });
    tip();
    tipsLoad();
  }

  // ---------- THE BELL: everything that needs you, in one place ----------
  // entries of the last 90 days without a category
  const noCat = () => { const from = isoDate(new Date(Date.now() - 90 * 864e5)); return D().txs.filter(t => (t.type === 'expense' || t.type === 'income') && t.date >= from && t.note !== 'Difference' && !Store.category(t.categoryId)).sort(sortTx); };
  const newCards = () => [...new Set(smsFresh().filter(x => x.draft.cardNo && !x.draft.accountId).map(x => x.draft.cardNo))];
  // ---------- BACKUP REMINDER under the bell: the Drive backup is off, waits for a tap, or is late ----------
  const bakHide = (k, days) => localStorage.setItem('bakHide_' + k, Date.now() + days * 864e5), bakHidden = (k) => +localStorage.getItem('bakHide_' + k) > Date.now();
  const agoText = (ms) => { const m = Math.floor((Date.now() - ms) / 6e4), h = Math.floor(m / 60), d = daysFrom(isoDate(new Date(ms)), today()); return m < 2 ? 'just now' : m < 60 ? m + ' min ago' : d < 1 ? `${h} hour${h === 1 ? '' : 's'} ago` : d === 1 ? 'yesterday' : d + ' days ago'; };
  // the website can't back up by itself (Google opens a window), so it waits for your tap
  const bakWaits = () => Drive.connected() && !Drive.silent() && Drive.due(D());
  function backupWarn() {
    if (!Drive.configured() || D().txs.length < 10) return null;
    if (!Drive.connected()) return bakHidden('off') ? null : { e: '☁️', t: 'Drive backup is off', s: 'A lost phone would mean lost data', u: 'Turn on', go: openDrivePage, hide: () => bakHide('off', 30) };
    const i = Drive.info(), last = i.lastBackup || i.since || 0, n = last ? Math.floor((Date.now() - last) / 864e5) : 0, max = Drive.autoOn() && Drive.freq() === 'weekly' ? 10 : 3;
    if (!last) { Drive.mark({ since: Date.now() }); return null; }   // just signed in: count from now
    const late = n >= max && Drive.changed(D()); if (bakHidden('late') || !(late || bakWaits())) return null;
    const why = !late ? `Last backup: ${agoText(last)}` : !Drive.autoOn() ? 'Automatic backup is off' : Drive.wifiOnly() && i.err === 'wifi' ? 'Waiting for Wi-Fi' : 'Your newest entries are only on this phone';
    return { e: late ? '⚠️' : '☁️', t: late ? `No backup for ${n} days` : 'Back up to Google Drive', s: why, u: 'Back up', go: () => driveBackup(false), hide: () => bakHide('late', 1) };
  }
  // the small line next to the bell
  // a small cloud next to Ask: ✓ and how long ago ("1h"); the full time is in its label and on the Drive page
  const agoShort = (ms) => { const m = Math.floor((Date.now() - ms) / 6e4), h = Math.floor(m / 60), d = Math.floor(h / 24); return m < 2 ? 'now' : m < 60 ? m + 'm' : h < 24 ? h + 'h' : d + 'd'; };
  const bakLine = () => { const l = Drive.connected() && Drive.info().lastBackup; return !l ? '' : bakWaits() ? `<button class="bak-line wait" id="bak-line" aria-label="Back up now">${IC('cloud-upload', 18)}</button>` : `<button class="bak-line" id="bak-line" aria-label="Backed up ${agoText(l)}" title="Backed up ${agoText(l)}">${IC('cloud-check', 18)}<small>${agoShort(l)}</small></button>`; };
  // { e, t, s, u, go, hide, part, soft }: soft = only to know, not counted on the bell
  function todoList() {
    const out = [], n = smsFresh().length, nc = noCat().length, rem = dueReminder(), off = balOff(), names = shopAsk(), bals = Store.balances();
    const about = (s, low) => { const a = Store.account(s.accountId), b = a ? bals[a.id] || 0 : 0; return `${esc(s.fx ? s.fx + ' · ' : '')}About ${money(s.amount, false)}${a ? ' from ' + esc(accLabel(a)) : ''}${low && a && b < s.amount ? ` · ⚠️ the app shows only ${money(b, false)} there` : ''}`; };
    const q = monthAsk(); if (q) {
      const say = async (f) => { f(D().settings); await Store.save(); [S.y, S.m] = curMonth(); render(); }, no = (id) => () => say(s => { s.monthNo = [...(s.monthNo || []), id].slice(-30); });
      if (q.pay) { const a = Store.account(q.pay.accountId); out.push({ e: '💰', t: `Salary came on ${UI.DAYS[parseDate(q.pay.date).getDay()]}, ${dm(q.pay.date)}`, s: `${money(q.pay.amount, false)}${a ? ' to ' + esc(accLabel(a)) : ''}. Start ${FULL[q.m]} from this day?`, yes: 'Yes, start it', no: `No, keep ${dm(q.u)}`, go: () => say(() => setFix(q.k, q.pay.date)), hide: no(q.k + q.pay.date) }); }
      else out.push({ e: '⏳', t: 'No salary yet', s: `Salary day was ${dm(q.u)}. Keep ${FULL[monthOf(q.y, q.m, 1)[1]]} open until it comes? If you have it, add it with ＋ → Income → Salary.`, yes: 'Yes, keep it open', no: `No, start ${FULL[q.m]}`, go: () => say(s => { s.monthOpen = q.k; }), hide: no(q.k) });
    }
    const rec = !(q && !q.pay) && recapDue(); if (rec) out.push({ e: '🎉', t: `Your ${FULL[rec.m]} is ready`, s: 'What you spent and saved', u: 'See', go: () => openRecap(rec.y, rec.m), hide: () => recapSeen(rec.y, rec.m) });
    if (n) out.push({ e: '📩', t: `${n} new bank SMS`, s: n > 1 ? 'Tick them and add together' : 'Check it and add it', u: 'Add', go: openSmsInbox });
    if (smsCan.length === 1) { const x = smsCan[0], c = cancelText(x); out.push({ e: '↩️', t: c.t, s: `${c.s}. Remove it from the app?`, yes: 'Yes, remove it', no: 'No, keep it', go: async () => { await cancelDrop(x); render(); }, hide: () => cancelKeep(x) }); }
    else if (smsCan.length) out.push({ e: '↩️', t: `${smsCan.length} cancelled payments are in the app`, s: 'Remove them, or keep them', u: 'Check', go: () => openCancelled(smsCan) });
    if (smsBlocked()) out.push({ e: '🔕', t: 'Bank SMS notifications do not work', s: smsPhone.notif ? 'Your phone stops them' : 'They are off', u: 'Fix', go: openSmsHelp, hide: () => localStorage.setItem('smsHelpHide', Date.now()) });
    const same = smsSame().length; if (same) out.push({ e: '🔗', t: `${same} payment${same > 1 ? 's' : ''} you already added`, s: 'The bank SMS can add the shop', u: 'Merge', go: openSmsInbox });
    for (const c of newCards()) out.push({ e: '💳', t: '1 card to link', s: `Card ••${esc(c)}: which account?`, u: 'Link', go: () => linkCard(c) });
    if (nc) out.push({ e: '🏷️', t: `${nc} need${nc > 1 ? '' : 's'} a category`, s: 'One tap each', u: 'Sort', go: openSort });
    for (const { s, d, n } of subSoon()) out.push({ e: '🔁', t: `${esc(s.name)} ${n < 0 ? 'was' : 'is'} due ${subWhen(n)}`, s: about(s, n >= 0), u: n > 1 ? 'View' : 'Paid?', go: () => n > 1 ? openSubs() : openPaid(s),
      hide: () => localStorage.setItem('subHide', JSON.stringify([...subHidden(), subHide({ s, d, n })].slice(-40))) });
    for (const f of friendsLate(bals)) out.push({ e: '🤝', t: `${esc(accLabel(f.a))} owes you ${money(f.bal, false)}`, s: `Open for ${f.n} days`, u: 'Open', go: () => openAccount(f.a.id), hide: () => friendHide(f.a.id) });
    if (rem) out.push({ e: '⏰', t: "Add today's spending", s: `Your ${time12(rem)} reminder`, u: 'Open', go: () => openReminderNow(rem), hide: () => localStorage.setItem('remDismissed', today() + ' ' + rem) });
    for (const { s, n } of subNext().filter(x => x.n > Math.max(1, ...billRem(x.s)) && x.n <= 14).slice(0, 4)) out.push({ part: 'Coming up', soft: true, e: '🔁', t: `${esc(s.name)} ${subWhen(n)}`, s: about(s), u: 'View', go: openSubs });
    if (upd) out.push({ part: 'Checks', e: '<img class="upd-i" src="icons/icon-192.png" alt="">', t: `Version ${esc(upd.versionName)} is ready`, s: `You have version ${APP_VERSION}`, u: 'Update', go: () => nativeUpdate(true) });
    const bak = backupWarn(); if (bak) out.push({ part: 'Checks', ...bak });
    if (off) out.push({ part: 'Checks', e: '⚖️', t: `${esc(accLabel(off.a))} doesn't match the bank`, s: `Bank SMS ${money(off.b.bal, false)} · app ${money(off.app, false)}`, u: 'Check', go: () => openBal(off.a.id) });
    for (const p of pjActive()) { const w = pjWorth(p)[0], s = w || p.kind === 'invest' ? pjSum(p) : null; if (!s || !s.n || bakHidden('pj' + p.id) || (w && daysFrom(w.d, today()) < 30)) continue;
      out.push({ part: 'Projects', soft: true, e: esc(pjEmoji(p)), t: `What is ${esc(pjName(p))} worth now?`, s: w ? `Last time ${money(w.v, false)} on ${dm(w.d)}` : 'To see its profit or loss', u: 'Update', go: () => pjWorthSheet(p), hide: () => bakHide('pj' + p.id, 30) }); }
    const shops = async (v) => { D().settings.shopPics = v; await Store.save(); render(); toast(v ? 'Shop logos are on' : 'You can turn them on in More → Shop logos'); };
    if (names) out.push({ part: 'Idea', soft: true, e: '🛍️', t: 'Show shop logos?', s: `${esc(names)} · loaded from their own websites`, u: 'Show', go: () => shops(true), hide: () => shops(false) });
    return out;
  }
  let todos = [];
  function viewTodo() {
    todos = todoList(); let part = '';
    return `<header class="top"><h1>To do</h1><button class="icon-btn" id="todo-x" aria-label="Close">${IC('x', 20)}</button></header>
      ${todos.some(x => !x.soft) ? '' : '<div class="todo-ok">🎉<b>All done</b><small>Nothing needs you now.</small></div>'}
      ${todos.map((x, i) => {
        const h = x.part && x.part !== part ? `<div class="todo-lbl">${x.part}</div>` : ''; part = x.part;
        if (x.yes) return `${h}<div class="todo ask"><div class="todo-go"><i>${x.e}</i><span><b>${x.t}</b><small>${x.s}</small></span></div><div class="todo-two"><button class="yes" data-todo="${i}">${x.yes}</button><button data-todo-x="${i}">${x.no}</button></div></div>`;
        return `${h}<div class="todo"><button class="todo-go" data-todo="${i}"><i>${x.e}</i><span><b>${x.t}</b><small>${x.s}</small></span><u>${x.u} ›</u></button>${x.hide ? `<button class="rem-x" data-todo-x="${i}" aria-label="Hide">✕</button>` : ''}</div>`;
      }).join('')}`;
  }
  function bindTodo(root) {
    $('#todo-x', root).onclick = () => goPage('home');
    $$('[data-todo]', root).forEach(b => b.onclick = () => todos[+b.dataset.todo].go());
    $$('[data-todo-x]', root).forEach(b => b.onclick = async () => { await todos[+b.dataset.todoX].hide(); render(); });
  }
  // a card the app does not know yet: pick its account once
  function linkCard(no) {
    pickAccount(`Card ••${no}: which account?`, null, async (id) => {
      if (id === 'turn') { setTimeout(newAccount, 260); return; }
      const a = Store.account(id); await Store.upsertAccount({ ...a, cardNo: [...cardsOf(a), no].join(', ') });
      smsBuild(); render(); toast(`Card ••${no} = ${accLabel(a)} from now on`);
    }, 'This account is not in the app yet');
  }
  // entries without a category: the likely ones as buttons, one tap each
  function openSort() {
    const often = (type) => { const n = new Map(); for (const t of D().txs) if (t.type === type) { const c = Store.category(t.categoryId); if (c && !c.deleted && pjLive(c)) n.set(c.id, (n.get(c.id) || 0) + 1); } return [...n].sort((a, b) => b[1] - a[1]).map(x => x[0]); };
    const top = { expense: often('expense'), income: often('income') };
    sheet('<div class="sheet-body tag-sheet"><h3>Pick a category</h3><div id="sort-list"></div></div>', { full: true, onMount: (el, close) => {
      const box = el.querySelector('#sort-list');
      const paint = () => {
        const list = noCat();
        if (!list.length) { close(); toast('🎉 All sorted'); return; }
        box.innerHTML = list.slice(0, 60).map(t => {
          const a = Store.account(t.accountId), ids = [...new Set([...shopHistory(t.note, t.type).slice(0, 2).map(x => x[0]), t.type === 'expense' && guessCategory(shopOf(t.note), t.date, hmOf(t)), ...(t.type === 'expense' ? askCats(shopOf(t.note), t.date, hmOf(t)) : []), ...top[t.type]].filter(Boolean))].slice(0, 3);
          return `<div class="sort-row"><div><span><b>${esc(t.note || (t.type === 'income' ? 'Income' : 'Spending'))}</b><small>${esc(dayLabel(t.date))}${a ? ' · ' + esc(accLabel(a)) : ''}</small></span><b class="${amtClass(t)}">${t.type === 'income' ? '+' : '−'}${money(t.amount, false)}</b></div>
            <div class="chip-row wrap">${ids.map(id => `<button class="chip" data-id="${esc(t.id)}" data-cat="${esc(id)}">${esc(catLabel(id))}</button>`).join('')}<button class="chip ghost" data-id="${esc(t.id)}" data-cat="">All ›</button></div></div>`;
        }).join('');
        $$('[data-cat]', box).forEach(b => b.onclick = () => {
          const t = D().txs.find(x => x.id === b.dataset.id), set = async (id) => { await Store.upsertTx({ ...t, categoryId: id }); render(); paint(); };
          if (b.dataset.cat) set(b.dataset.cat); else pickCategory(t.type, set, '', t.note);
        });
      };
      paint();
    } });
  }

  // ---------- ALL ENTRIES: months, calendar, filter, search ----------
  function viewTrans() {
    if (inSetup()) return viewSetup();
    if (S.page === 'pj' && !pjGet(S.pj)) S.page = 'pjs'; if (/^pjs?$/.test(S.page) && !pjOn()) S.page = 'home';
    if (S.page === 'pjs') return viewProjects(); if (S.page === 'pj') return viewProject();
    if (S.page === 'goal' && !glGet(S.gl)) S.page = 'goals'; if (S.page === 'goals') return viewGoals(); if (S.page === 'goal') return viewGoal();
    if (!D().txs.length) return emptyState();
    if (filterOn() || S.searching) S.page = 'list';
    return S.page === 'todo' ? viewTodo() : S.page === 'list' ? viewList() : viewHome();
  }
  function viewList() {
    const all = D().txs;
    const list = all.filter(t => (filterOn() ? inFilterPeriod(t) && matchFilter(t) : inPeriod(t, S.y, S.m)) && !hidePart(t)).sort(sortTx);
    const own = filterOn() || S.searching ? null : new Set(myTxs()), mine = own ? list.filter(t => own.has(t)) : list, apart = list.length - mine.length;   // project money is not in the month's numbers
    const tt = totals(mine);
    let body;
    if (S.searching && S.search.trim()) {
      const q = S.search.trim().toLowerCase();
      const found = all.filter(t => {
        if ((filterOn() && !matchFilter(t)) || hidePart(t)) return false;
        const c = catInfo(t), a = Store.account(t.accountId);
        return [c.title, c.sub, t.note, t.shop, t.fx, a && a.name, String(t.amount), ...(t.split ? [splitNames(t), String(paidOf(t))] : []), ...(t.tags || []).map(g => '#' + g)].join(' ').toLowerCase().includes(q);
      }).sort(sortTx).slice(0, 300);
      const ft = totals(found);
      body = `<div class="search-sum">${found.length} found · <span class="inc">+${money(ft.inc, false)}</span> · <span class="exp">−${money(ft.exp, false)}</span></div>` +
        (found.length ? dayGroups(found) : `<p class="empty-msg">No matches</p>`);
    } else if (S.homeMode === 'calendar') {
      body = calendar(mine);
    } else {
      body = list.length ? dayGroups(list.slice(0, 600), own) : filterOn() ? `<p class="empty-msg">Nothing matches these filters.</p>`
        : `<p class="empty-msg">No transactions in ${MONTHS[S.m]} ${S.y}.<br>Tap <b>+</b> to add one.</p>`;
    }
    const fc = filterCount();
    const periodLbl = F.period === 'all' ? 'All time' : F.period === 'year' ? `${S.y}` : `${MONTHS[S.m]} ${S.y}`;
    return `<header class="top">
        ${S.searching ? `<input class="search-in" id="search" placeholder="Search notes, categories, accounts…" value="${esc(S.search)}">`
                      : monthNav(`${MONTHS[S.m]} ${S.y}`, oddMonth(S.y, S.m) ? range(S.y, S.m) : '')}
        <span class="top-btns">
          ${S.searching ? '' : `<button class="icon-btn" id="cal-btn" aria-label="${S.homeMode === 'calendar' ? 'List' : 'Calendar'}">${S.homeMode === 'calendar' ? IC('list', 19) : IC('calendar', 19)}</button>`}
          <button class="icon-btn filter-btn ${fc ? 'on' : ''}" id="filter-btn" aria-label="Filter"><svg viewBox="0 0 24 24" width="19" height="19" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"><path d="M4 5h16l-6 7.5V19l-4 1.5v-8z"/></svg>${fc ? `<i class="badge">${fc}</i>` : ''}</button>
          <button class="icon-btn" id="search-btn" aria-label="Search">${S.searching ? IC('x', 19) : IC('search', 19)}</button></span>
      </header>
      <button class="crumb" id="to-home">‹ Home</button>
      ${fc ? filterChips() : ''}
      ${S.searching ? '' : `<div class="summary">${fc ? `<small class="filter-note">Filtered · ${list.length} transactions · ${esc(periodLbl)}</small>` : ''}
        <div><label>Income</label><b class="inc">${money(tt.inc, false)}</b></div>
        <div><label>Expenses</label><b class="exp">${money(tt.exp, false)}</b></div>
        <div><label>Balance</label><b>${money(tt.net, false)}</b></div></div>${apart && pjOn() ? `<button class="link-btn pj-note" id="pj-note">${apart} project entr${apart === 1 ? 'y is' : 'ies are'} not in these numbers ›</button>` : ''}`}
      <div class="list">${body}</div>`;
  }
  function bindTrans(root) {
    if (inSetup()) return bindSetup(root);
    if (S.page === 'pjs') return bindProjects(root); if (S.page === 'pj') return bindProject(root);
    if (S.page === 'goals') return bindGoals(root); if (S.page === 'goal') return bindGoal(root);
    if (D().txs.length && S.page !== 'list') return S.page === 'todo' ? bindTodo(root) : bindHome(root);
    const pn = $('#pj-note', root); if (pn) pn.onclick = () => { S.pjMore = false; goPage('pjs'); };
    const th = $('#to-home', root); if (th) th.onclick = () => goPage('home');
    bindMonthNav(root);
    bindTxRows(root);
    const sb = $('#search-btn', root);
    if (sb) sb.onclick = () => { S.searching = !S.searching; S.search = ''; render(); if (S.searching) setTimeout(() => $('#search').focus(), 50); };
    const si = $('#search', root);
    if (si) si.oninput = () => { S.search = si.value; const pos = si.selectionStart; render(); const n = $('#search'); n.focus(); n.setSelectionRange(pos, pos); };
    $$('[data-hm]', root).forEach(b => b.onclick = () => { S.homeMode = b.dataset.hm; render(); });
    const fb = $('#filter-btn', root); if (fb) fb.onclick = openFilter;
    const cb = $('#cal-btn', root); if (cb) cb.onclick = () => { S.homeMode = S.homeMode === 'calendar' ? 'list' : 'calendar'; render(); };
    const smo = $('#sms-open', root); if (smo) smo.onclick = openSmsInbox;
    $$('.fchip', root).forEach(b => b.onclick = () => {
      const k = b.dataset.fk;
      if (k === 'min' || k === 'max') F[k] = ''; else if (k === 'period') F.period = 'month'; else F[k] = F[k].filter(v => v !== b.dataset.fv);
      render();
    });
    const fcl = $('#f-clear', root); if (fcl) fcl.onclick = () => { Object.assign(F, { types: [], cats: [], accs: [], nw: [], tags: [], shops: [], pjs: [], min: '', max: '', period: 'month' }); render(); };
    $$('[data-day]', root).forEach(b => b.onclick = () => {
      S.homeMode = 'list'; render();
      const el = document.getElementById('day-' + b.dataset.day);
      if (el) el.scrollIntoView({ behavior: 'smooth', block: 'start' }); else openEditor(null, b.dataset.day);
    });
    const en = $('#empty-new', root); if (en) en.onclick = () => openEditor(null);
    const ea = $('#empty-acc', root); if (ea) ea.onclick = () => { S.tab = 'accounts'; render(); };
    const eg = $('#empty-drive', root); if (eg) eg.onclick = openDrivePage;
    const er = $('#empty-restore', root); if (er) er.onclick = () => $('#file-restore').click();
    const imp = $('#empty-import', root); if (imp) imp.onclick = () => $('#file-import').click();
  }
  function calendar(list) {
    const from = mStart(S.y, S.m), days = daysIn(S.y, S.m), odd = oddMonth(S.y, S.m);
    const by = {};
    list.forEach(t => { const d = by[t.date] || (by[t.date] = { inc: 0, exp: 0 }); if (t.type === 'income') d.inc += t.amount; if (t.type === 'expense') d.exp += t.amount; });
    let cells = UI.DAYS.map(d => `<div class="cal-h">${d[0]}</div>`).join('');
    for (let i = 0; i < parseDate(from).getDay(); i++) cells += '<div></div>';
    for (let i = 0; i < days; i++) {
      const key = addDays(from, i), d = +key.slice(8), v = by[key];
      cells += `<button class="cal-d ${key === today() ? 'today' : ''}" data-day="${key}"><span${odd && (!i || d === 1) ? ` class="mo">${dm(key)}` : `>${d}`}</span>
        ${v && v.inc ? `<small class="inc">${short(v.inc)}</small>` : ''}${v && v.exp ? `<small class="exp">${short(v.exp)}</small>` : ''}</button>`;
    }
    return `<div class="cal">${cells}</div>`;
  }
  function emptyState() {
    return `${smsBanner()}<div class="welcome"><div class="welcome-ic">👛</div><h2>Welcome to MoneyTalk</h2>
      <p class="muted">See where your money goes. Everything stays on this phone.</p>
      <button class="btn primary block" id="empty-new">＋ Add my first entry</button>
      <button class="btn block" id="empty-acc">🏦 Set up my accounts</button>
      <p class="muted small">Already have data?</p>
      <button class="btn block" id="empty-import">Import from Money Manager (.mmbak)</button>
      <button class="btn block" id="empty-drive">☁️ Restore from Google Drive</button>
      <button class="btn block" id="empty-restore">Restore a MoneyTalk backup file</button>
      <p class="muted small">In Money Manager: <b>More → Backup → Export</b>, then pick that file here.</p></div>`;
  }

  // ---------- STATS ----------
  function bindSaving(root) {
    const on = (id, fn) => { const b = $(id, root); if (b) b.onclick = fn; };
    on('#sc-open', openSaving); on('#sc-days', openSaving); on('#sc-skip', openSkip); on('#sc-jar', openJar); on('#bud-view', openBudgetView);
    on('#bud-open', (e) => { if (e.target.closest('#bud-hint-x')) { localStorage.setItem('budgetHint', 'off'); render(); return; } openBudgets(); });
  }
  function viewStats() {
    const yearOnly = S.statsMode === 'year';
    const list = myTxs().filter(t => inPeriod(t, S.y, yearOnly ? null : S.m));
    const tt = totals(list);
    const type = S.statsType;
    const rows = list.filter(t => t.type === type);
    // group by top category (or by sub category when drilled in)
    const groups = new Map();
    for (const t of rows) {
      let key, name;
      if (S.statsParent) {
        const top = Store.topCategory(t.categoryId);
        if (!top || top.id !== S.statsParent) continue;
        const c = Store.category(t.categoryId);
        key = c.id === top.id ? '_self' : c.id; name = c.id === top.id ? '(no subcategory)' : c.name;
      } else {
        const top = Store.topCategory(t.categoryId);
        key = top ? top.id : '_none'; name = top ? top.name + (pjOfCat(top.id) ? ` · ${pjName(pjGet(top.pj))}` : '') : 'Uncategorized';
      }
      const g = groups.get(key) || { key, name, value: 0, count: 0 };
      g.value += t.amount; g.count++; groups.set(key, g);
    }
    const items = [...groups.values()].sort((a, b) => b.value - a.value).map((g, i) => ({ ...g, color: colorFor(i) }));
    const sum = items.reduce((s, i) => s + i.value, 0);
    const parent = S.statsParent && Store.category(S.statsParent);

    // Needs vs Wants (each transaction's tag, or its category's default)
    let nw = '';
    if (type === 'expense' && !S.statsParent) {
      let needs = 0, wants = 0, other = 0;
      for (const t of rows) { const v = nwOf(t); if (v === 'need') needs += t.amount; else if (v === 'want') wants += t.amount; else other += t.amount; }
      if (needs || wants) {
        const tot = needs + wants + other || 1, p = (v) => (v / tot * 100).toFixed(0);
        nw = `<div class="card"><div class="card-h">Needs vs Wants <small class="muted">tap to see</small></div>
          <div class="nw-bar"><i class="needs" style="width:${p(needs)}%"></i><i class="wants" style="width:${p(wants)}%"></i><i class="other" style="width:${p(other)}%"></i></div>
          <div class="nw-leg"><button data-nwl="need"><i class="needs"></i>Needs ${p(needs)}% · ${short(needs)}</button><button data-nwl="want"><i class="wants"></i>Wants ${p(wants)}% · ${short(wants)}</button>${other ? `<button data-nwl="none"><i class="other"></i>Not set ${p(other)}% · ${short(other)}</button>` : ''}</div></div>`;
      }
    }

    // Money plan: Needs / Wants / Saved as a share of income (50 / 30 / 20 style)
    let plan = '';
    if (type === 'expense' && !S.statsParent) {
      let needs = 0, wants = 0, other = 0;
      for (const t of list) if (t.type === 'expense') { const v = nwOf(t); if (v === 'need') needs += t.amount; else if (v === 'want') wants += t.amount; else other += t.amount; }
      const cm = curMonth(), pl = yearOnly ? planOf(S.y, S.y === cm[0] ? cm[1] : 11) : planOf(S.y, S.m), inc = tt.inc, saved = savedIn(list), T = pl.save, wantT = pl.wants, needT = pl.needs;
      const hasSav = D().accounts.some(x => !x.hidden && isSavings(x));
      const pc = (v) => inc ? Math.round(v / inc * 100) : 0;
      const goal = T / 100 * inc, prog = goal ? Math.max(0, Math.min(100, saved / goal * 100)) : 0;
      const row = (cls, label, v, note, ok) => `<div class="mp-row"><i class="${cls}"></i><span class="mp-l">${label}</span>
        <span class="mp-v"><b>${inc ? pc(v) + '%' : short(v)}</b><small>${money(v, false)}</small></span><span class="mp-goal ${ok === null ? '' : ok ? 'ok' : 'bad'}">${note}</span></div>`;
      const W = (v) => inc ? Math.max(0, Math.min(100, v / inc * 100)) : 0;
      plan = `<div class="card money-plan"><div class="card-h">${yearOnly ? 'This year' : 'This month'}'s money plan <button class="mp-target" id="mp-target">🎯 ${planText(pl)}</button></div>
        ${inc ? `<div class="mp-bar"><i class="needs" style="width:${W(needs)}%"></i><i class="wants" style="width:${W(wants)}%"></i><i class="other" style="width:${W(other)}%"></i><i class="saved" style="width:${W(Math.max(0, saved))}%"></i></div>`
              : '<p class="muted small">No income recorded yet for this period, so percentages will show once you add some.</p>'}
        ${row('needs', '✅ Needs', needs, `goal ≤ ${needT}%`, inc ? pc(needs) <= needT : null)}
        ${row('wants', '🎈 Wants', wants, `goal ≤ ${wantT}%`, inc ? pc(wants) <= wantT : null)}
        ${other ? row('other', '❔ Not tagged', other, `<button class="mp-tag" id="mp-tag">Tag ${list.filter(t => t.type === 'expense' && !nwOf(t)).length} ›</button>`, null) : ''}
        ${row('saved', '🐷 Saved', saved, `goal ≥ ${T}%`, inc ? pc(saved) >= T : null)}
        ${inc ? `<div class="mp-prog"><div class="mp-pbar"><i style="width:${prog}%"></i></div>
          <small>${saved >= goal ? `🎉 Goal reached: saved ${money(saved, false)} of ${money(goal, false)}` : `Saved ${money(Math.max(0, saved), false)} of ${money(goal, false)} goal · ${money(goal - Math.max(0, saved), false)} to go`}</small></div>` : ''}
        ${hasSav ? '' : '<p class="muted small">Tip: mark your savings account (Accounts → tap it → Edit → 🐷 Savings account) so money you move there counts as saved.</p>'}
      </div>`;
    }

    // 6-month trend
    const series = [];
    for (let i = 5; i >= 0; i--) {
      const d = new Date(S.y, S.m - i, 1);
      const t2 = totals(myTxs().filter(t => inPeriod(t, d.getFullYear(), d.getMonth())));
      series.push({ label: MONTHS[d.getMonth()], inc: t2.inc, exp: t2.exp });
    }

    S._donut = { items, sum };
    return `<header class="top">${monthNav(yearOnly ? `${S.y}` : `${MONTHS[S.m]} ${S.y}`, !yearOnly && oddMonth(S.y, S.m) ? range(S.y, S.m) : '')}
        <div class="seg tiny"><button data-sm="month" class="${!yearOnly ? 'on' : ''}">Month</button><button data-sm="year" class="${yearOnly ? 'on' : ''}">Year</button></div></header>
      ${!yearOnly && !parent && list.some(t => t.type === 'expense') && mEnd(S.y, S.m) < today() ? `<button class="recap-link" id="recap-open">🎉 Your ${FULL[S.m]} in short ›</button>` : ''}
      ${yearOnly || parent ? '' : savingCard() + budgetsLine()}
      <div class="seg big">
        <button data-st="income" class="${type === 'income' ? 'on inc-on' : ''}">Income<b>${money(tt.inc, false)}</b></button>
        <button data-st="expense" class="${type === 'expense' ? 'on exp-on' : ''}">Expenses<b>${money(tt.exp, false)}</b></button></div>
      ${parent ? `<button class="crumb" id="crumb">‹ All categories / <b>${esc(parent.name)}</b></button>` : ''}
      <div class="chart-wrap">${UI.donut(items.map(it => ({ ...it, icon: splitEmoji(it.name).emoji || Icons.emoji(Icons.forName(it.name, type)) })), short(sum), parent ? splitEmoji(parent.name).label : (type === 'expense' ? 'spent' : 'earned'))}</div>
      ${items.length ? `<div class="donut-leg">${items.map((it, i) => `<button data-dl="${i}"><i style="background:${it.color}"></i>${esc(splitEmoji(it.name).label)} <b>${sum ? (it.value / sum * 100).toFixed(0) : 0}%</b></button>`).join('')}</div>` : ''}
      <div class="list">${items.map(it => {
        const pct = sum ? it.value / sum * 100 : 0;
        const canDrill = !S.statsParent && D().categories.some(c => c.parentId === it.key);
        return `<button class="stat-row" data-cat="${esc(it.key)}" ${canDrill ? '' : 'data-nodrill="1"'}>
          <span class="pct" style="background:${it.color}">${pct.toFixed(0)}%</span>
          <span class="stat-name"><span class="stat-title">${Icons.tile(Icons.forName(it.name, type), 'sm', 17, splitEmoji(it.name).emoji)}${esc(splitEmoji(it.name).label)}</span><small>${it.count} transaction${it.count > 1 ? 's' : ''}${(() => { const c = !yearOnly && type === 'expense' && !S.statsParent && Store.category(it.key); return c && +c.budget && it.value > +c.budget ? ` · <b class="st-over">${short(it.value - c.budget)} over budget</b>` : ''; })()}</small>
            <span class="stat-bar"><i style="width:${pct}%;background:${it.color}"></i></span></span>
          <span class="stat-amt">${money(it.value, false)}${canDrill || (!yearOnly && it.key !== '_none') ? ' ›' : ''}</span></button>`;
      }).join('') || '<p class="empty-msg">Nothing here for this period.</p>'}</div>
      ${plan}
      ${nw}
      ${type === 'expense' && !S.statsParent ? tagCard(list, tt.exp) : ''}
      <div class="card"><div class="card-h">Last 6 months <span class="leg"><i style="background:var(--inc)"></i>Income <i style="background:var(--exp)"></i>Expense</span></div>${UI.bars(series)}</div>`;
  }
  function bindStats(root) {
    const rc = $('#recap-open', root); if (rc) rc.onclick = () => openRecap(S.y, S.m);
    bindSaving(root);
    $$('[data-tag]', root).forEach(b => b.onclick = () => openTag(b.dataset.tag));
    const mtag = $('#mp-tag', root); if (mtag) mtag.onclick = () => openTagger(S.y, S.statsMode === 'year' ? null : S.m);
    const mt = $('#mp-target', root);
    if (mt) mt.onclick = openBudgetPage;
    const dn = S._donut, t1 = $('#donut-t1', root), t2 = $('#donut-t2', root);
    if (dn && t1) {
      const base = [t1.textContent, t2.textContent];
      let cur = -1;
      const pick = (i) => {
        cur = cur === i ? -1 : i;
        $$('[data-di]', root).forEach(p => p.classList.toggle('dim', cur >= 0 && +p.dataset.di !== cur));
        $$('[data-dl]', root).forEach(b => b.classList.toggle('on', +b.dataset.dl === cur));
        if (cur < 0) { t1.textContent = base[0]; t2.textContent = base[1]; return; }
        const it = dn.items[cur], lbl = splitEmoji(it.name).label;
        t1.textContent = short(it.value);
        t2.textContent = (lbl.length > 16 ? lbl.slice(0, 15) + '…' : lbl) + ' · ' + (dn.sum ? (it.value / dn.sum * 100).toFixed(0) : 0) + '%';
      };
      $$('[data-di]', root).forEach(p => p.addEventListener('click', () => pick(+p.dataset.di)));
      $$('[data-dl]', root).forEach(b => b.onclick = () => pick(+b.dataset.dl));
    }
    bindMonthNav(root, S.statsMode === 'year');
    $$('[data-sm]', root).forEach(b => b.onclick = () => { S.statsMode = b.dataset.sm; S.statsParent = null; render(); });
    $$('[data-st]', root).forEach(b => b.onclick = () => { S.statsType = b.dataset.st; S.statsParent = null; render(); });
    const cr = $('#crumb', root); if (cr) cr.onclick = () => { S.statsParent = null; render(); };
    $$('[data-nwl]', root).forEach(b => b.onclick = () => {
      const k = b.dataset.nwl, yearOnly = S.statsMode === 'year';
      const list = myTxs().filter(t => t.type === 'expense' && inPeriod(t, S.y, yearOnly ? null : S.m) && (nwOf(t) || 'none') === k).sort(sortTx);
      sheet(`<div class="sheet-body"><h3>${k === 'need' ? 'Needs' : k === 'want' ? 'Wants' : 'Not set'}</h3>
        <p class="muted">${list.length} transactions · ${money(list.reduce((s, t) => s + t.amount, 0))}</p></div>
        <div class="list sheet-list">${dayGroups(list)}</div>`, { full: true, onMount: (el, close) => {
          $$('[data-tx]', el).forEach(x => x.onclick = () => { close(); setTimeout(() => openEditor(D().txs.find(t => t.id === x.dataset.tx)), 230); });
        } });
    });
    $$('[data-cat]', root).forEach(b => b.onclick = () => {
      if (S.statsMode !== 'year' && Store.category(b.dataset.cat)) return openCat(b.dataset.cat);
      if (!S.statsParent && !b.dataset.nodrill) { S.statsParent = b.dataset.cat; render(); return; }
      showCategoryTx(b.dataset.cat);
    });
  }
  // ---------- CATEGORY PAGE: tap a category in Stats ----------
  const FULL = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December'];
  const sumOf = (l) => l.reduce((s, t) => s + t.amount, 0);
  const monthOf = (y, m, back = 0) => { const d = new Date(y, m - back, 1); return [d.getFullYear(), d.getMonth()]; };
  const isNow = (y, m) => { const [a, b] = curMonth(); return y === a && m === b; };
  // a list of entries; tapping one opens it (and closes the pages under it)
  function txSheet(title, list) {
    sheet(`<div class="sheet-body"><h3>${title}</h3><p class="muted">${list.length} ${list.length === 1 ? 'entry' : 'entries'} · ${money(sumOf(list))}</p></div>
      <div class="list sheet-list">${dayGroups(list)}</div>`, { full: true, onMount: (el) => {
        $$('[data-tx]', el).forEach(b => b.onclick = () => { $$('.sheet-wrap').reverse().forEach(w => w._close && !w._gone && w._close()); setTimeout(() => openEditor(D().txs.find(t => t.id === b.dataset.tx)), 260); });
      } });
  }
  // "1,800 less". Less spending and more income are good (green)
  const moreLess = (diff, type) => { const good = type === 'income' ? diff > 0 : diff < 0; return `<span class="${good ? 'good' : 'bad'}">${diff < 0 ? '▼' : '▲'} ${money(Math.abs(diff), false)} ${diff < 0 ? 'less' : 'more'}</span>`; };
  // six months as one line: the running month is not finished, so its part is dotted. Tap a month to read it
  function sixLine(pts, live) {
    const max = Math.max(1, ...pts.map(p => p.v)), X = (i) => 26 + i * 52, Y = (v) => 96 - Math.max(0, v) / max * 68, xy = pts.map((p, i) => `${X(i)},${Y(p.v).toFixed(1)}`);
    return `<svg viewBox="0 0 312 124" class="cp-line" role="img" aria-label="${pts.map(p => `${p.l} ${Math.round(p.v)}`).join(', ')}"><line x1="6" x2="306" y1="96" y2="96" class="cp-base"/>
      <polyline points="${xy.slice(0, live ? 5 : 6).join(' ')}"/>${live ? `<polyline points="${xy.slice(4).join(' ')}" stroke-dasharray="3 5"/>` : ''}
      ${pts.map((p, i) => `<g data-mo="${i}" class="${i > 3 ? 'on' : ''}"><rect x="${X(i) - 26}" y="0" width="52" height="124"/><circle cx="${X(i)}" cy="${Y(p.v).toFixed(1)}" r="4.5"/><text class="cp-v" x="${X(i)}" y="${(Y(p.v) - 11).toFixed(1)}">${short(p.v)}</text><text x="${X(i)}" y="116">${p.l}</text></g>`).join('')}</svg>`;
  }
  // a note can be anything ("new shoes"), so a name counts as a shop when it is a known one, came from an SMS, or is used again
  function realShop() {
    const often = new Set(shopList(2).map(x => x[0]));
    return (t) => { const s = shopFor({ ...t, categoryId: null }); return s && (brand(s.name) || t.shop || often.has(s.k)) ? s : null; };
  }
  function openCat(id, type = S.statsType, y = S.y, m = S.m) {
    const c = Store.category(id); if (!c) return;
    const top = Store.topCategory(id), isSub = top && top.id !== id, name = splitEmoji(c.name).label;
    const mine = (pjOfCat(id) ? D().txs : myTxs()).filter(t => { if (t.type !== type) return false; if (isSub) return t.categoryId === id; const p = Store.topCategory(t.categoryId); return p && p.id === id; });
    const inM = (back) => { const [a, b] = monthOf(y, m, back); return mine.filter(t => inPeriod(t, a, b)); };
    const live = isNow(y, m), [py, pm] = monthOf(y, m, 1), end = today(), pend = sameDay(py, pm), upto = (l, e) => live ? l.filter(t => t.date <= e) : l;
    const list = inM(0).sort(sortTx), now = sumOf(upto(list, end)), was = sumOf(upto(inM(1), pend)), diff = now - was, whole = (a, b) => oddMonth(a, b) ? range(a, b) : 'whole month';
    const pts = [5, 4, 3, 2, 1, 0].map(b => ({ l: MONTHS[monthOf(y, m, b)[1]], v: b ? sumOf(inM(b)) : now }));
    const bars = (rows) => { const max = Math.max(1, ...rows.map(r => r.v)); return rows.map(r => `<${r.go ? 'button' : 'div'} class="cp-bar" ${r.go || ''}>${r.icon}<span>${esc(r.n)}<u style="width:${Math.max(2, r.v / max * 100)}%"></u></span><b>${money(r.v, false)}</b></${r.go ? 'button' : 'div'}>`).join(''); };
    // where the money went inside this category
    const subs = new Map(); if (!isSub) for (const t of list) subs.set(t.categoryId, (subs.get(t.categoryId) || 0) + t.amount);
    const subRows = [...subs].sort((a, b) => b[1] - a[1]).map(([k, v]) => { const s = Store.category(k), self = k === id, e = splitEmoji(s.name); return { n: self ? 'No subcategory' : e.label, v, go: self ? '' : `data-sub="${esc(k)}"`, icon: Icons.tile(Icons.forName(s.name, type), 'sm', 17, e.emoji || splitEmoji(c.name).emoji) }; });
    const by = new Map(), shopIn = realShop(); let other = 0;
    for (const t of list) { const s = shopIn(t); if (!s) { other += t.amount; continue; } const x = by.get(s.k) || by.set(s.k, { k: s.k, n: s.name, v: 0, t }).get(s.k); x.v += t.amount; }
    const all = [...by.values()].sort((a, b) => b.v - a.v), shops = all.slice(0, 5); other += sumOf(all.slice(5).map(x => ({ amount: x.v })));
    const shopRows = shops.map(x => ({ n: x.n, v: x.v, go: `data-shop="${esc(x.k)}"`, icon: txIcon({ type, note: x.n, categoryId: x.t.categoryId }, catInfo(x.t)) }));
    if (other && shops.length) shopRows.push({ n: 'Other', v: other, icon: Icons.tile('tag', 'sm', 17, '🧾') });
    const when = live ? 'this month' : `in ${FULL[m]}`, box = (a, v, b) => `<div><small>${a}</small><b>${money(v, false)}</b><small>${b}</small></div>`;
    sheet(`<div class="same cp"><div class="add-top"><button class="add-x" data-a="back" aria-label="Back">‹</button>${Icons.tile(Icons.forName(c.name, type), 'sm', 20, splitEmoji(c.name).emoji || splitEmoji(top.name).emoji)}<h3>${esc(name)}</h3></div>
      <div class="same-mid">
        <div class="cp-two">${live ? box('This month', now, `up to ${dm(end)}`) + box('Last month', was, `up to ${dm(pend)}`) : box(`${FULL[m]}`, now, whole(y, m)) + box(`${FULL[pm]}`, was, whole(py, pm))}</div>
        <p class="cp-diff">${!was && !now ? `Nothing here ${when}.` : !was ? `Nothing ${live ? 'last month by the same day' : 'in ' + FULL[pm]}` : Math.abs(diff) < 0.5 ? `The same as ${live ? 'last month by the same day' : FULL[pm]}` : `${moreLess(diff, type)} than ${live ? 'last month by the same day' : FULL[pm]}`}</p>
        <div class="card"><div class="card-h">Last 6 months <small class="muted" id="cp-mo">${live ? MONTHS[m] + ' so far' : 'tap a month'}</small></div>${sixLine(pts, live)}</div>
        ${subRows.length > 1 || (subRows[0] && subRows[0].go) ? `<div class="card"><div class="card-h">Inside ${esc(name)} <small class="muted">${when}</small></div>${bars(subRows)}</div>` : ''}
        ${type === 'expense' && list.length ? `<div class="card"><div class="card-h">Top shops <small class="muted">${when}</small></div>${shopRows.length ? bars(shopRows) : '<p class="muted small">No shops yet. They show here when an entry has the shop in its note, or comes from a bank SMS.</p>'}</div>` : ''}
        ${list.length ? `<button class="big-row cp-all" data-a="all"><span>${list.length} ${list.length === 1 ? 'entry' : 'entries'} ${when}</span><em>See all ›</em></button>` : ''}
      </div></div>`, { full: true, onMount: (el, close) => {
        el.querySelector('[data-a=back]').onclick = close;
        const allB = el.querySelector('[data-a=all]'); if (allB) allB.onclick = () => txSheet(esc(name), list);
        $$('[data-sub]', el).forEach(b => b.onclick = () => openCat(b.dataset.sub, type, y, m));
        $$('[data-shop]', el).forEach(b => b.onclick = () => { const l = list.filter(t => (shopIn(t) || {}).k === b.dataset.shop); txSheet(esc(shops.find(x => x.k === b.dataset.shop).n), l); });
        $$('[data-mo]', el).forEach(g => g.onclick = () => { const i = +g.dataset.mo; $$('[data-mo]', el).forEach(x => x.classList.toggle('on', x === g)); $('#cp-mo', el).textContent = `${pts[i].l}${live && i === 5 ? ' so far' : ''}: ${money(pts[i].v, false)}`; });
      } });
  }

  // ---------- MY MONTH: the usual day, and one month that is different ----------
  function openMonthDay(done) {
    let d = mday(); const [y, m] = curMonth(), ny = monthOf(y, m, -1);
    sheet('<div class="sheet-body md-sheet"></div>', { onMount: (el, close) => {
      const box = el.querySelector('.md-sheet'), line = ([a, b]) => `<b>${FULL[b]}</b> will be ${dm(usualStart(a, b, d))} to ${dm(addDays(usualStart(...monthOf(a, b, -1), d), -1))}`;
      const paint = () => {
        box.innerHTML = `<h3>📅 Usual start day</h3><p class="muted small">Pick your salary day. It is used for every month you didn't change yourself.</p>
          <div class="md-days">${Array.from({ length: 28 }, (_, i) => `<button data-d="${i + 1}" class="${d === i + 1 ? 'on' : ''}">${i + 1}</button>`).join('')}</div>
          <button class="md-last ${d === 31 ? 'on' : ''}" data-d="31">Last day of the month</button>
          <p class="md-eg">${line([y, m])}<br>${line(ny)}</p><button class="save-big" data-a="save">Save</button>`;
        $$('[data-d]', box).forEach(b => b.onclick = () => { d = +b.dataset.d; paint(); });
        box.querySelector('[data-a=save]').onclick = async () => {
          const s = D().settings; if (d !== mday()) { delete s.monthOpen; if (d === 1) delete s.monthFix; }   // back to the 1st = all months normal again
          if (d > 1) s.monthDay = d; else delete s.monthDay;
          await Store.save(); [S.y, S.m] = curMonth(); close(); render(); if (done) done(); toast(d > 1 ? `Your month starts on the ${ord(d)}` : 'Your month starts on the 1st');
        };
      };
      paint();
    } });
  }
  // all months of a year, each with its start and end. A month ends the day before the next one starts, so there is never a gap
  function openMyMonths(y = curMonth()[0]) {
    sheet('<div class="same cp my-months"></div>', { full: true, onMount: (el, close) => {
      const box = el.querySelector('.my-months');
      const paint = (first) => {
        const moved = (a, b) => mStart(a, b) !== usualStart(a, b), top = first ? 0 : box.querySelector('.same-mid').scrollTop, wait = D().settings.monthOpen;
        box.innerHTML = `<div class="add-top"><button class="add-x" data-a="back" aria-label="Back">‹</button><h3>📅 My months</h3></div><div class="same-mid">
          <button class="big-row" data-a="usual"><span>Usual start day<small>For months you don't change</small></span><b>The ${ord(mday())}</b><em>Change ›</em></button>
          <div class="day-m"><button data-yr="-1" aria-label="Year before">‹</button><b>${y}</b><button data-yr="1" aria-label="Next year">›</button></div>
          <div class="mm-h"><span>Starts</span><span>Ends</span></div>
          <div class="mm-l">${[11, 10, 9, 8, 7, 6, 5, 4, 3, 2, 1, 0].map(m => { const n = monthOf(y, m, -1), now = isNow(y, m);
            return `<div class="mm-r ${now ? 'now' : ''}"><button class="mm-n" data-see="${m}">${FULL[m]}${now ? '<small>now</small>' : wait === monthKey(y, m) ? '<small>when salary comes</small>' : ''}</button><button class="mm-d ${moved(y, m) ? 'ch' : ''}" data-s="${m}" aria-label="${FULL[m]} starts ${dm(mStart(y, m))}">${dm(mStart(y, m))}</button><i>→</i><button class="mm-d ${moved(...n) ? 'ch' : ''}" data-e="${m}" aria-label="${FULL[m]} ends ${dm(mEnd(y, m))}">${dm(mEnd(y, m))}</button></div>`; }).join('')}</div>
          <p class="mm-ok">✓ <span>No gaps. When one month ends, the next one starts the day after.</span></p><p class="muted small center">Tap a month's name to see it in Stats.</p></div>`;
        const mid = box.querySelector('.same-mid'), now = box.querySelector('.mm-r.now'); mid.scrollTop = top;
        if (first && now && now.offsetTop + 60 > mid.clientHeight) mid.scrollTop = now.offsetTop - mid.clientHeight / 2;
        box.querySelector('[data-a=back]').onclick = close;
        box.querySelector('[data-a=usual]').onclick = () => openMonthDay(() => paint());
        $$('[data-yr]', box).forEach(b => b.onclick = () => { y += +b.dataset.yr; paint(); });
        $$('[data-s]', box).forEach(b => b.onclick = () => openMonthDates(y, +b.dataset.s, 0, () => paint()));
        $$('[data-e]', box).forEach(b => b.onclick = () => openMonthDates(y, +b.dataset.e, 1, () => paint()));
        $$('[data-see]', box).forEach(b => b.onclick = () => { close(); Object.assign(S, { y, m: +b.dataset.see, tab: 'stats', statsMode: 'month', statsParent: null }); window.scrollTo(0, 0); render(); });
      };
      paint(true);
    } });
  }
  // the start (side 0) and end (side 1) of one month. The month next to it moves along
  function openMonthDates(y, m, side, done) {
    const nx = monthOf(y, m, -1), pm = monthOf(y, m, 1), us = [usualStart(y, m), addDays(usualStart(...nx), -1)], was = [mStart(y, m), mEnd(y, m)], v = [...was]; let cy, cm;
    const go = () => { cy = +v[side].slice(0, 4); cm = +v[side].slice(5, 7) - 1; }; go();
    sheet('<div class="sheet-body day-sheet"></div>', { onMount: (el, close) => {
      const box = el.querySelector('.day-sheet'), key = (d) => `${cy}-${pad(cm + 1)}-${pad(d)}`;
      const paint = () => {
        const first = new Date(cy, cm, 1).getDay(), days = new Date(cy, cm + 1, 0).getDate(), lo = addDays(us[side], -FAR), hi = addDays(us[side], FAR);
        box.innerHTML = `<h3>${FULL[m]} ${y}</h3><div class="mm-two">${['Starts', 'Ends'].map((l, i) => `<button data-side="${i}" class="${i === side ? 'on' : ''}"><small>${l}</small>${dm(v[i])}</button>`).join('')}</div>
          <div class="day-m"><button data-mv="-1" aria-label="Month before" ${key(1) <= lo ? 'disabled' : ''}>‹</button><b>${FULL[cm]} ${cy}</b><button data-mv="1" aria-label="Next month" ${key(days) >= hi ? 'disabled' : ''}>›</button></div>
          <div class="day-cal">${UI.DAYS.map(x => `<i>${x[0]}</i>`).join('')}${'<span></span>'.repeat(first)}${Array.from({ length: days }, (_, i) => key(i + 1)).map((k, i) => `<button data-day="${k}" class="${k === v[side] ? 'on' : ''} ${k === us[side] ? 'now' : ''}" ${k < lo || k > hi ? 'disabled' : ''}>${i + 1}</button>`).join('')}</div>
          <p class="md-eg">${side ? `<b>${FULL[m]}</b> ends on ${dm(v[1])}<br><b>${FULL[nx[1]]}</b> then starts on ${dm(addDays(v[1], 1))}, by itself` : `<b>${FULL[m]}</b> starts on ${dm(v[0])}<br><b>${FULL[pm[1]]}</b> then ends on ${dm(addDays(v[0], -1))}, by itself`}</p><button class="save-big" data-a="save">Save</button>`;
        $$('[data-side]', box).forEach(b => b.onclick = () => { side = +b.dataset.side; go(); paint(); });
        $$('[data-day]', box).forEach(b => b.onclick = () => { v[side] = b.dataset.day; paint(); });
        $$('[data-mv]', box).forEach(b => b.onclick = () => { [cy, cm] = monthOf(cy, cm, -b.dataset.mv); paint(); });
        box.querySelector('[data-a=save]').onclick = async () => {
          if (v[0] !== was[0]) setFix(monthKey(y, m), v[0]);
          if (v[1] !== was[1]) setFix(monthKey(...nx), addDays(v[1], 1));
          await Store.save(); close(); render(); if (done) done(); toast(`${FULL[m]}: ${range(y, m)}`);
        };
      };
      paint();
    } });
  }

  // ---------- MONTHLY RECAP ----------
  // months in a row, ending with this one, where you saved at least your goal
  function goalRun(y, m) {
    let n = 0; for (; n < 120; n++) { const [a, b] = monthOf(y, m, n), l = myTxs().filter(t => inPeriod(t, a, b)), inc = totals(l).inc; if (!inc || savedIn(l) < saveTarget(a, b) / 100 * inc) break; }
    return n;
  }
  function recapOf(y, m) {
    const list = myTxs().filter(t => inPeriod(t, y, m)), ex = list.filter(t => t.type === 'expense'), [py, pm] = monthOf(y, m, 1), tt = totals(list), cats = [...spentByTop(y, m)].sort((a, b) => b[1] - a[1]), by = new Map();
    const shopIn = realShop(); for (const t of ex) { const s = shopIn(t); if (s) { const x = by.get(s.k) || by.set(s.k, { n: s.name, v: 0, t }).get(s.k); x.v += t.amount; } }
    return { n: ex.length, exp: tt.exp, inc: tt.inc, was: totals(myTxs().filter(t => inPeriod(t, py, pm))).exp, pm, cat: cats[0], shop: [...by.values()].sort((a, b) => b.v - a.v)[0], saved: savedIn(list), goal: saveTarget(y, m) / 100 * tt.inc, run: goalRun(y, m) };
  }
  // the month that just ended, in the first 10 days of the new one, until you looked at it
  function recapDue() {
    const cur = curMonth(); if (daysFrom(mStart(...cur), today()) > 9) return null;
    const [y, m] = monthOf(...cur, 1); if (localStorage.getItem('recapSeen') === monthKey(y, m)) return null;
    return myTxs().filter(t => t.type === 'expense' && inPeriod(t, y, m)).length >= 3 ? { y, m } : null;
  }
  const recapSeen = (y, m) => { const k = monthKey(y, m); if (k > (localStorage.getItem('recapSeen') || '')) localStorage.setItem('recapSeen', k); };
  function openRecap(y, m) {
    const r = recapOf(y, m), d = r.exp - r.was, cat = r.cat && Store.category(r.cat[0]); recapSeen(y, m);
    const row = (icon, sm, t, v = '') => `<div class="big-row">${icon}<span><small>${sm}</small>${t}</span>${v ? `<b>${v}</b>` : ''}</div>`, e = (x) => Icons.tile('tag', 'menu-ic', 22, x);
    sheet(`<div class="same cp"><div class="add-top"><h3>🎉 Your ${FULL[m]}</h3><button class="add-x" data-a="x" aria-label="Close">${IC('x', 20)}</button></div>
      <div class="same-mid">
        <div class="cp-hero"><small>You spent</small><b>${money(r.exp, false)}</b><small>${!r.was ? `${r.n} ${r.n === 1 ? 'entry' : 'entries'}` : Math.abs(d) < 0.5 ? `the same as ${FULL[r.pm]}` : `${moreLess(d, 'expense')} than ${FULL[r.pm]}`}</small></div>
        ${cat ? row(e(splitEmoji(cat.name).emoji || Icons.emoji(Icons.forName(cat.name, 'expense'))), 'Biggest category', esc(splitEmoji(cat.name).label), money(r.cat[1], false)) : ''}
        ${r.shop ? row(txIcon({ type: 'expense', note: r.shop.n, categoryId: r.shop.t.categoryId }, catInfo(r.shop.t)), 'Top shop', esc(r.shop.n), money(r.shop.v, false)) : ''}
        ${r.inc && !D().settings.hideSave ? row(e('🐷'), `Saved · goal was ${money(r.goal, false)}`, `${money(r.saved, false)}${r.saved >= r.goal ? ' <em class="good">✓ goal reached</em>' : ''}`) : ''}
        ${r.run > 1 && !D().settings.hideSave ? row(e('🔥'), 'Savings goal streak', `${r.run} months in a row`) : ''}
      </div>
      <div class="same-foot"><button class="save-big" data-a="stats">See ${FULL[m]} in Stats</button><button class="btn block" data-a="x">Done</button></div></div>`, { full: true, onMount: (el, close) => {
        $$('[data-a=x]', el).forEach(b => b.onclick = () => { close(); render(); });
        el.querySelector('[data-a=stats]').onclick = () => { close(); Object.assign(S, { y, m, tab: 'stats', statsMode: 'month', statsType: 'expense', statsParent: null }); window.scrollTo(0, 0); render(); };
      } });
  }

  function showCategoryTx(key) {
    const yearOnly = S.statsMode === 'year';
    const list = myTxs().filter(t => t.type === S.statsType && inPeriod(t, S.y, yearOnly ? null : S.m)).filter(t => {
      const top = Store.topCategory(t.categoryId);
      if (S.statsParent) return key === '_self' ? t.categoryId === S.statsParent : t.categoryId === key;
      return key === '_none' ? !top : top && top.id === key;
    }).sort(sortTx);
    const c = Store.category(key === '_self' ? S.statsParent : key);
    sheet(`<div class="sheet-body"><h3>${esc(c ? c.name : 'Uncategorized')}</h3>
      <p class="muted">${list.length} transactions · ${money(list.reduce((s, t) => s + t.amount, 0))}</p></div>
      <div class="list sheet-list">${dayGroups(list)}</div>`, { full: true, onMount: (el, close) => {
        $$('[data-tx]', el).forEach(b => b.onclick = () => { close(); setTimeout(() => openEditor(D().txs.find(t => t.id === b.dataset.tx)), 230); });
      } });
  }

  // ---------- ACCOUNTS ----------
  // ---------- ACCOUNTS: a cheering line under the total. Worked out on this phone, no Gemini ----------
  const MILES = [100000, 500000, 1000000, 2000000, 5000000, 10000000];
  const kShort = (v) => v >= 1e6 ? (v / 1e6) + 'M' : (v / 1e3) + 'k';
  function motive(nw, counted) {
    const st = D().settings, t = today(), [y, m] = curMonth(), miles = st.miles || {};
    const at = (day) => { let v = nw; for (const x of D().txs) if (x.date > day) {   // the total on a day = today's total minus what happened after it
      if (x.type === 'transfer') { if (counted.has(x.accountId)) v += x.amount; if (counted.has(x.toAccountId)) v -= x.amount; }
      else if (counted.has(x.accountId)) v -= x.type === 'expense' ? -x.amount : x.amount; } return v; };
    const lines = [];
    const fresh = MILES.filter(v => miles[v] && daysFrom(miles[v], t) <= 30).pop();
    if (fresh) lines.push(['party', fresh === 1e6 ? '🎉 <b>You\'re a millionaire now!</b>' : `🎉 <b>You passed ${kShort(fresh)}!</b> First time ever.`, `First time over ${money(fresh, false)} · ${dayLabel(miles[fresh]).replace(/^\w+ · /, '')}`]);
    else {
      const d = nw - at(isoDate(new Date(parseDate(mStart(y, m)).getTime() - 864e5)));
      if (d >= 1) lines.push(['up', `📈 <b>+${money(d, false)}</b> more than last month`]);
      else if (d <= -1) lines.push(['down', `🌱 A bit down this month (−${money(-d, false)}). Big months happen. Next month is a fresh start.`]);
    }
    const extra = [], next = MILES.find(v => v > nw);
    if (next && nw > 0) extra.push(`🎯 <b>${money(next - nw, false)} to go</b> until ${kShort(next)}. You're ${Math.floor(nw / next * 100)}% there.`);
    let streak = 0;
    for (let k = 1; k <= 24; k++) { const [yy, mm] = monthOf(y, m, k); let inc = 0, exp = 0, n = 0; for (const x of myTxs()) if ((x.type === 'income' || x.type === 'expense') && inPeriod(x, yy, mm)) { n++; if (x.type === 'income') inc += x.amount; else exp += x.amount; } if (!n || inc <= exp) break; streak++; }
    if (streak >= 2) extra.push(`💪 <b>${streak} months in a row</b> saving more than you spend.`);
    const old = MILES.filter(v => miles[v] && v !== fresh).pop();
    if (old) { const dd = parseDate(miles[old]); extra.push(`🏅 You crossed <b>${kShort(old)}</b> in ${MONTH_FULL[dd.getMonth()]} ${dd.getFullYear()}. Look how far you've come.`); }
    if (extra.length) lines.push(['more', extra[daysFrom('2026-01-01', t) % extra.length]]);
    return lines.map(([k, h, sm]) => `<div class="nw-mot ${k}"><span>${h}</span>${sm ? `<small>${esc(sm)}</small>` : ''}</div>`).join('');
  }
  // the first time the total passes a milestone: remember the day, and confetti once
  async function milesCheck(nw) {
    const st = D().settings, t = today();
    if (!st.miles) {   // already past some before this version: one party for the biggest, the others just count
      st.miles = {}; const past = MILES.filter(v => nw >= v); past.forEach(v => { st.miles[v] = ''; });
      if (past.length) st.miles[past[past.length - 1]] = t;
      await Store.save(); if (past.length) { render(); confetti(); } return;
    }
    const nu = MILES.filter(v => nw >= v && !(v in st.miles)); if (!nu.length) return;
    for (const v of nu) st.miles[v] = t; await Store.save(); render(); confetti();
  }
  function viewAccounts() {
    const bal = Store.balances();
    const accs = D().accounts.filter(a => !a.hidden || Math.abs(bal[a.id] || 0) > 0.004);
    let assets = 0, liab = 0; const counted = new Set();
    accs.forEach(a => { if (a.noTotal) return; counted.add(a.id); const v = bal[a.id] || 0; if (v >= 0) assets += v; else liab += v; });
    S.nwNow = assets + liab;
    const groups = [...D().groups].sort((a, b) => a.order - b.order).map(g => {
      const list = accs.filter(a => a.groupId === g.id).sort((a, b) => a.order - b.order);
      if (!list.length) return '';
      const gt = list.reduce((s, a) => s + (bal[a.id] || 0), 0);
      return `<section class="acc-group"><header><span>${esc(g.name)}</span><b class="${gt < 0 ? 'exp' : ''}">${money(gt, false)}</b></header>
        ${list.map(a => { const v = bal[a.id] || 0, p = isPerson(a);
          const owe = a.loan && !p ? `<small class="owe ${v < -0.004 ? 'exp' : ''}">${v < -0.004 ? 'you owe' : 'loan'}</small>` : a.noTotal && !p ? '<small class="owe">not in total</small>' : !p ? '' : v > 0.004 ? '<small class="owe inc">owes you</small>' : v < -0.004 ? '<small class="owe exp">you owe</small>' : '<small class="owe">settled ✓</small>';
          return `<button class="acc" data-acc="${esc(a.id)}">${accBadge(a)}<span class="acc-n">${esc(splitEmoji(a.name).emoji ? splitEmoji(a.name).label : a.name)}${owe || (accTail(a) ? `<small class="owe">${accTail(a)}</small>` : '')}</span>
          <b class="${v < 0 ? 'exp' : 'inc'}">${money(p ? Math.abs(v) : v, false)}</b></button>`; }).join('')}</section>`;
    }).join('');
    let owedToMe = 0, iOwe = 0;
    accs.filter(isPerson).forEach(a => { const v = bal[a.id] || 0; if (v > 0) owedToMe += v; else iOwe -= v; });
    const peopleCard = accs.some(isPerson) ? `<button class="owe-card" id="friends"><span>🤝 People owe you <b class="inc">${money(owedToMe, false)}</b></span><span>You owe <b class="exp">${money(iOwe, false)}</b> ›</span></button>` : '';
    return `<header class="top"><h1>Accounts</h1><button class="icon-btn" id="add-acc" aria-label="Add account">${IC('plus', 22)}</button></header>
      <div class="networth"><label>Net worth</label><div class="nw-big">${money(assets + liab)}</div>
        <div class="nw-row"><span>Assets <b class="inc">${money(assets, false)}</b></span><span>Liabilities <b class="exp">${money(Math.abs(liab), false)}</b></span></div>${motive(assets + liab, counted)}</div>
      ${peopleCard}
      ${D().settings.logos == null && accs.some(a => a.logo == null && bankLogo(a)) ? `<div class="rem-banner logo-ask"><span class="rem-e">🏦</span><span class="rem-t"><b>Show real bank logos?</b><small>Loaded from each bank's own website</small></span>
        <button class="btn primary rem-add" id="logo-yes">Show</button><button class="rem-x" id="logo-no" aria-label="No thanks">✕</button></div>` : ''}
      ${groups || '<p class="empty-msg">No accounts yet.</p>'}`;
  }
  function bindAccounts(root) {
    $$('[data-acc]', root).forEach(b => b.onclick = () => openAccount(b.dataset.acc));
    milesCheck(S.nwNow || 0);
    $('#add-acc', root).onclick = newAccount; const fr = $('#friends', root); if (fr) fr.onclick = openFriends;
    [['yes', true], ['no', false]].forEach(([k, v]) => { const b = $('#logo-' + k, root); if (b) b.onclick = async () => { D().settings.logos = v; await Store.save(); render(); if (v) toast('Bank logos are on'); }; });
  }
  // the coloured card on top of an account's page
  function accCard(a, bal) {
    const k = accLook(a), tail = accTail(a);
    return `<div class="acc-card ${k.e ? 'plain' : ''}" style="${k.e ? '' : `--bk:${k.bg};--bf:${k.fg}`}"><div>${accBadge(a, 'big')}<h3>${esc(splitEmoji(a.name).emoji ? splitEmoji(a.name).label : a.name)}${tail ? `<small>${tail}</small>` : ''}</h3></div><b>${money(bal)}</b></div>`;
  }
  function openAccount(id) {
    const a = Store.account(id);
    const list = D().txs.filter(t => t.accountId === id || t.toAccountId === id).sort(sortTx);
    const bal = Store.balances()[id] || 0;
    let running = bal;
    const rows = list.slice(0, 400).map(t => {
      const eff = Store.effect(t, id), r = running; running -= eff;
      const m = splitMain(t), c = catInfo(m || t);
      if (m) Object.assign(c, { title: niceShop(m.note) || c.sub || c.title, sub: `${accLabel(Store.account(t.toAccountId) || { name: '?' })}'s part of ${money(paidOf(m), false)}` });
      else if (t.split) c.sub = [c.sub, t.split.by ? 'your part' : `your part of ${money(paidOf(t), false)}`].filter(Boolean).join(' · ');
      const sign = eff >= 0 ? '+' : '−';
      return `<button class="tx" data-tx="${esc(t.id)}">${txIcon(m || t, c)}
        <span class="tx-main"><span class="tx-title">${esc(c.title)}</span><span class="tx-meta">${esc(t.date)}${c.sub ? ' · ' + esc(c.sub) : ''}${t.note && !m ? ' · ' + esc(t.note) : ''}</span></span>
        <span class="tx-amt ${eff >= 0 ? 'inc' : 'exp'}">${sign}${money(Math.abs(eff), false)}<small>${money(r, false)}</small></span></button>`;
    }).join('');
    const oweTxt = !isPerson(a) ? '' : bal > 0.004 ? `<p class="inc">${esc(a.name)} owes you ${money(bal)}</p>` : bal < -0.004 ? `<p class="exp">You owe ${esc(a.name)} ${money(-bal)}</p>` : '<p class="muted">All settled ✓</p>';
    sheet(`<div class="sheet-body">${accCard(a, bal)}${oweTxt}${(() => { const x = balDiff(id); return !x ? '' : Math.abs(x.diff) < 1 ? `<p class="muted small">✅ Matches the bank SMS of ${esc(dayLabel(x.day))}</p>` : `<button class="link-btn" data-a="bal">⚖️ ${money(Math.abs(x.diff), false)} different from the bank SMS ›</button>`; })()}
      ${isPerson(a) && Math.abs(bal) > 0.004 ? '<div class="fr-go"><button class="btn primary" data-a="settle">✓ Settle up</button><button class="btn" data-a="msg">💬 Message</button></div>' : ''}
      ${lostOf(id) ? `<button class="big-row lost-row" data-a="lostback"><i class="badge li-b">💔</i><span>Lost loans ${money(lostOf(id), false)}<small>Did ${esc(accLabel(a))} pay after all?</small></span><u>›</u></button>` : ''}
      <div class="chip-row wrap">${isPerson(a) ? `<button class="chip" data-a="remind">${IC('bell', 15)} ${friendDays(a) ? { 7: '1 week', 14: '2 weeks', 30: '1 month' }[friendDays(a)] || friendDays(a) + ' days' : 'Off'}</button>` : ''}${isPerson(a) && bal > 0.004 ? `<button class="chip" data-a="lost">💔 Won't pay back</button>` : ''}<button class="chip" data-a="adjust">${IC('scale', 15)} Adjust balance</button><button class="chip" data-a="edit">${IC('pencil', 15)} Edit</button>
      <button class="chip" data-a="add">${IC('plus', 15)} Add here</button></div></div>
      <div class="list sheet-list">${rows || '<p class="empty-msg">No transactions</p>'}</div>`, { full: true, onMount: (el, close) => {
        const later = (fn) => { close(); setTimeout(fn, 230); };
        $$('[data-tx]', el).forEach(b => b.onclick = () => later(() => openEditor(D().txs.find(t => t.id === b.dataset.tx))));
        for (const [k, fn] of [['settle', openSettle], ['msg', openFriendMsg], ['remind', openRemind], ['lost', openLost], ['lostback', openLostBack]]) { const b = el.querySelector(`[data-a=${k}]`); if (b) b.onclick = () => later(() => fn(id)); }
        const bb = el.querySelector('[data-a=bal]'); if (bb) bb.onclick = () => later(() => openBal(id));
        el.querySelector('[data-a=edit]').onclick = () => later(() => editAccount(id));
        el.querySelector('[data-a=add]').onclick = () => later(() => openEditor(null, null, id));
        el.querySelector('[data-a=adjust]').onclick = () => later(() => openAdjust(id));
      } });
  }
  // a small copy (max 128 px) of a picture from the phone
  function pickPicture() {
    return new Promise(done => {
      const f = document.createElement('input'); f.type = 'file'; f.accept = 'image/*';
      f.oncancel = () => done('');
      f.onchange = () => {
        const file = f.files[0]; if (!file) return done('');
        const url = URL.createObjectURL(file), i = new Image();
        i.onload = () => {
          const k = Math.min(1, 128 / Math.max(i.width, i.height)), c = document.createElement('canvas');
          c.width = Math.max(1, Math.round(i.width * k)); c.height = Math.max(1, Math.round(i.height * k));
          const g = c.getContext('2d'); g.imageSmoothingQuality = 'high'; g.drawImage(i, 0, 0, c.width, c.height);
          URL.revokeObjectURL(url); done(c.toDataURL('image/webp', .88));
        };
        i.onerror = () => { URL.revokeObjectURL(url); toast('That picture could not be opened'); done(''); };
        i.src = url;
      };
      f.click();
    });
  }
  const KINDS = { cash: ['💵', 'Cash', /cash|wallet/i], bank: ['🏦', 'Bank', /bank/i], save: ['🐷', 'Savings', /sav/i], card: ['💳', 'Card', /card/i], person: ['🤝', 'Person', /people|lend|loan|debt|owe/i], other: ['📦', 'Other', /other/i] };
  function newAccount() {
    sheet(`<div class="sheet-body"><h3>New account</h3><p class="muted small center">What kind is it?</p>
      <div class="kind-grid">${Object.entries(KINDS).map(([k, [e, l]]) => `<button class="kind" data-kind="${k}"><span>${e}</span>${l}</button>`).join('')}</div></div>`, { onMount: (el, close) => {
      $$('[data-kind]', el).forEach(b => b.onclick = () => { const k = b.dataset.kind; close(); setTimeout(() => /bank|save|card/.test(k) ? newBankAccount(k) : newAccountForm(k, k === 'cash' ? 'Cash' : ''), 230); });
    } });
  }
  function newBankAccount(kind) {
    const title = { bank: 'Which bank?', save: 'Savings at which bank?', card: 'Card from which bank?' }[kind];
    sheet(`<div class="sheet-body"><h3>${title}</h3><div id="nb-list"></div></div>`, { full: true, onMount: (el, close) => {
      const box = el.querySelector('#nb-list');
      const paint = () => {
        box.innerHTML = `<div class="bank-grid">${Sms.BANK_NAMES.map(n => `<button class="bank-pick" data-bank-name="${esc(n)}">${accBadge({ name: n }, 'big')}<span>${esc(n)}</span></button>`).join('')}
          <button class="bank-pick" data-bank-name=""><i class="badge big emoji">${KINDS[kind][0]}</i><span>${kind === 'save' ? 'Other / at home' : 'Other bank'}</span></button></div>
          ${D().settings.logos ? '' : '<button class="link-btn" id="nb-logos">Show the real bank logos</button>'}`;
        $$('[data-bank-name]', box).forEach(b => b.onclick = () => { close(); setTimeout(() => newAccountForm(kind, b.dataset.bankName), 230); });
        const lb = box.querySelector('#nb-logos'); if (lb) lb.onclick = async () => { D().settings.logos = true; await Store.save(); render(); paint(); };
      };
      paint();
    } });
  }
  function newAccountForm(kind, bank) {
    const gs = [...D().groups].sort((x, y) => x.order - y.order), g = gs.find(x => KINDS[kind][2].test(x.name)) || (/bank|card/.test(kind) && (gs.find(x => /bank/i.test(x.name)) || gs.find(x => /account/i.test(x.name)))) || (kind === 'person' && gs.find(x => /other/i.test(x.name))) || gs[0];
    const add = { save: ' savings', card: ' card' }[kind] || '';
    editAccount(null, { name: bank && bank + add, groupId: g && g.id, hidden: false, kind, savings: kind === 'save', person: kind === 'person', ...(kind === 'card' && !bank ? { logo: 'e:💳' } : {}) });
  }
  // the picture of an account: icons, banks, a photo, or just letters. Gives back the new a.logo
  const ACC_ICONS = '💵 👛 💳 🏦 🐷 💰 🪙 💎 🏠 🚗 🛵 ✈️ 🎓 💍 👶 🎁 🛒 💼 💻 📱 🏥 🌾 🔒 ⭐'.split(' ');
  function pickAccPic(t, onPick) {
    const bank = Sms.bankBadge(t.name);
    sheet(`<div class="sheet-body"><h3>Choose a picture</h3><div id="pp"></div></div>`, { full: true, onMount: (el, close) => {
      const box = el.querySelector('#pp'), done = (v) => { close(); onPick(v); };
      const tile = (v, html, label) => `<button class="pic-tile ${(t.logo || '') === v ? 'sel' : ''}" data-v="${esc(v)}" aria-label="${esc(label)}">${html}</button>`;
      const plain = accLook({ ...t, logo: 'none' });
      box.innerHTML = `<div class="chip-row wrap"><button class="chip" id="pp-own">🖼️ From my phone</button>${bank && BANK_LOGOS[bank.text] ? '<button class="chip" data-v="bank">🏦 This bank\'s logo</button>' : ''}<button class="chip" data-v="none">${plain.e ? plain.e + ' Usual icon' : 'Letters'}</button></div>
        <label class="lbl">Icons</label><div class="pic-grid">${ACC_ICONS.map(e => tile('e:' + e, `<i class="badge big emoji">${e}</i>`, e)).join('')}</div>
        <label class="lbl">Banks</label><div class="pic-grid">${Sms.BANK_NAMES.map(n => tile('b:' + n, accBadge({ name: n }, 'big'), n)).join('')}</div>`;
      $$('[data-v]', box).forEach(b => b.onclick = () => done(b.dataset.v));
      box.querySelector('#pp-own').onclick = async () => { const p = await pickPicture(); if (p) done(p); };
    } });
  }
  function editAccount(id, preset) {
    const a = id ? Store.account(id) : preset || { name: '', groupId: D().groups[0] && D().groups[0].id, hidden: false };
    const k = a.kind, off = (x) => x ? ' style="display:none"' : '';   // a new account only shows what fits its kind
    const groups = [...D().groups].sort((x, y) => x.order - y.order);
    sheet(`<div class="sheet-body"><h3>${id ? 'Edit account' : k ? 'New ' + { cash: 'cash account', bank: 'bank account', save: 'savings account', card: 'card', person: 'person', other: 'account' }[k] : 'New account'}</h3>
      <div class="ac-head"><button id="ac-pic" aria-label="Change the picture"></button><div><label class="lbl">Name</label><input class="input" id="ac-name" value="${esc(a.name)}" placeholder="${k === 'person' ? 'e.g. Kamal' : 'e.g. Peoples Bank'}"></div></div>
      <p class="muted small center">Tap the picture to change it</p>
      ${k === 'other' && !id ? `<label class="lbl">Ideas</label><div class="chip-row wrap" id="ac-ideas">${[['📱', 'eZ Cash'], ['🪙', 'Gold'], ['📈', 'Shares'], ['🏠', 'Housing loan'], ['🚗', 'Vehicle loan'], ['💼', 'Office claims'], ['🎓', 'Kids fund'], ['🧧', 'Seettu']].map(([e, n]) => `<button class="chip" data-idea="${e}">${e} ${n}</button>`).join('')}</div>` : ''}
      <label class="lbl">Group</label><div class="chip-row wrap" id="ac-groups">${groups.map(g => `<button class="chip ${g.id === a.groupId ? 'sel' : ''}" data-g="${esc(g.id)}">${esc(g.name)}</button>`).join('')}
        <button class="chip" data-g="_new">＋ New group</button></div>
      <div${off(/cash|card|person|other/.test(k))}><label class="lbl">Account number <span class="lbl-hint">optional · last 4 digits is enough</span></label>
      <input class="input" id="ac-no" inputmode="numeric" value="${esc(a.acctNo || '')}" placeholder="e.g. 4567 — helps match bank SMS"></div>
      <div${off(/cash|person|other/.test(k))}><label class="lbl">Card number <span class="lbl-hint">optional · last 4 digits of your debit card</span></label>
      <input class="input" id="ac-card" inputmode="numeric" value="${esc(a.cardNo || '')}" placeholder="e.g. 1234 — card SMS then pick this account"></div>
      <label class="check"${off(k && k !== 'save' && k !== 'bank')}><input type="checkbox" id="ac-sav" ${isSavings(a) ? 'checked' : ''}> 🐷 This is a savings account
        <small class="muted">Money you move here counts as saved in Stats</small></label>
      <label class="check"${off(k)}><input type="checkbox" id="ac-person" ${a.person ? 'checked' : ''}> 🤝 This is a person I lend to / borrow from
        <small class="muted">＋ balance = they owe you · − balance = you owe them</small></label>
      <label class="check"${off(!(k === 'other' || id))}><input type="checkbox" id="ac-total" ${a.noTotal ? '' : 'checked'}> Count in my total
        <small class="muted">Turn off for money that isn't really yours to spend</small></label>
      <label class="check"${off(!(k === 'other' || a.loan))}><input type="checkbox" id="ac-loan" ${a.loan ? 'checked' : ''}> This is money I owe (a loan)
        <small class="muted">A − balance shows as “you owe”</small></label>
      ${id ? `<label class="check"><input type="checkbox" id="ac-hidden" ${a.hidden ? 'checked' : ''}> Hide this account when its balance is 0</label>` : ''}
      <div class="row-btns"><button class="btn ghost" data-a="no">Cancel</button><button class="btn primary" data-a="yes">Save</button></div></div>`, {
      onMount: (el, close) => {
        let gid = a.groupId, logo = a.logo;
        const nameIn = el.querySelector('#ac-name'), who = el.querySelector('#ac-person');
        const paintPic = () => {
          const t = { ...a, name: nameIn.value.trim() || a.name || '?', groupId: gid, logo, person: who.checked };
          const box = el.querySelector('#ac-pic'); box.innerHTML = accBadge(t, 'big') + '<span class="ac-pen">✏️</span>';
          box.onclick = () => pickAccPic(t, (v) => { logo = v; paintPic(); });
        };
        nameIn.addEventListener('change', paintPic); who.addEventListener('change', paintPic); paintPic();
        $$('[data-idea]', el).forEach(b => b.onclick = () => { nameIn.value = b.textContent.replace(/^\S+\s/, ''); logo = 'e:' + b.dataset.idea; el.querySelector('#ac-loan').checked = /loan/i.test(nameIn.value); paintPic(); });
        $$('[data-g]', el).forEach(b => b.onclick = async () => {
          if (b.dataset.g === '_new') {
            const n = await UI.prompt('New group name'); if (!n) return;
            const g = { id: Store.uid(), name: n, order: Math.max(0, ...D().groups.map(x => x.order)) + 1 };
            D().groups.push(g); await Store.save(); gid = g.id;
            b.insertAdjacentHTML('beforebegin', `<button class="chip sel" data-g="${g.id}">${esc(n)}</button>`);
          } else gid = b.dataset.g;
          $$('[data-g]', el).forEach(x => x.classList.toggle('sel', x.dataset.g === gid));
        });
        el.querySelector('[data-a=no]').onclick = close;
        el.querySelector('[data-a=yes]').onclick = async () => {
          let name = el.querySelector('#ac-name').value.trim();
          if (!name) return toast('Enter a name');
          const h = el.querySelector('#ac-hidden'), cd = el.querySelector('#ac-card').value.trim(), cards = cd.match(/\d{4}(?!\d)/g) || [];
          if (cd && !cards.length) return toast('Type the last 4 digits of the card');
          if (!id) {   // a second one with the same name: add its digits, so you can tell them apart
            const no = (el.querySelector('#ac-no').value.match(/\d{3,4}(?=\D*$)/) || [])[0] || cards[0], same = D().accounts.some(x => x.name.toLowerCase() === name.toLowerCase());
            if (same && !no && k !== 'cash') return toast(`You already have "${name}". Add the last 4 digits or change the name`);
            if (same && no) name += ' ••' + no;
          }
          await Store.upsertAccount({ ...(id ? { id } : {}), name, groupId: gid, hidden: h ? h.checked : false, person: el.querySelector('#ac-person').checked, savings: el.querySelector('#ac-sav').checked, acctNo: el.querySelector('#ac-no').value.replace(/[^0-9*]/g, ''), cardNo: cards.join(', '), noTotal: !el.querySelector('#ac-total').checked, loan: el.querySelector('#ac-loan').checked, ...(k === 'other' ? { kind: 'other' } : {}), ...(logo ? { logo } : {}) });
          close(); toast('Saved'); render();
        };
      }
    });
  }

  // ---------- MORE ----------
  function viewMore() {
    const d = D();
    const pending = d.settings.lastSync ? Store.pendingChanges() : 0;
    const syncCard = `<div class="card">
        <div class="card-h left">${Icons.tile('sync', 'sm', 17)} Sync with Money Manager</div>
        <div class="sync-step"><b>1</b><span>Bring in changes from Money Manager
          <small>In Money Manager: <b>More → Backup → Export</b> (or use a .mmbak from Google Drive), then pick the file here. New, edited and deleted entries are merged; your entries here are kept.</small></span></div>
        <button class="btn primary block" id="m-import">${Icons.svg('upload', 18)} Pick Money Manager backup</button>
        <div class="sync-step"><b>2</b><span>Send changes to Money Manager
          <small>Makes a <b>.mmbak</b> file. In Money Manager: <b>More → Backup → Restore</b> and pick it. Do step 1 right before this so nothing new in Money Manager is lost.</small></span></div>
        <button class="btn block" id="m-export-mm" ${d.settings.lastSync ? '' : 'disabled'}>${Icons.svg('download', 18)} Create file for Money Manager${pending ? ` · ${pending} change${pending > 1 ? 's' : ''}` : ''}</button>
        ${d.settings.lastSync ? `<p class="muted small">Last synced from: ${esc(d.settings.importedFrom || '')} · ${new Date(d.settings.lastSync).toLocaleString()}</p>`
                              : `<p class="muted small">Do step 1 once first.</p>`}
        <button class="link-btn" id="m-replace">Replace everything with a backup instead of merging</button>
      </div>`;
    // bank SMS first. An Android phone without it (the website, also as an app) is told where it is
    const sms = Native.info.sms ? `<button id="m-scan">${menuIc('search')}<span>Scan messages<small>Find bank SMS, tick them and add them together</small></span></button>
        <button id="m-sms">${menuIc('message-square')}<span>Read new bank SMS<small>${smsSt().on && Native.info.smsAllowed ? 'On · new bank SMS show up under the 🔔' : 'Off · tap to turn on'}</small></span></button>`
      : !Native.on && /android/i.test(navigator.userAgent) ? `<button id="m-nosms">${menuIc('search')}<span>Scan messages<small>Not in this app · tap to see why</small></span></button>` : '';
    return `<header class="top"><h1>More</h1></header>
      ${sms ? `<div class="menu" style="margin-bottom:12px">${sms}</div>` : ''}
      ${d.settings.lastSync ? syncCard : ''}
      <div class="menu">
        <button id="m-drive">${menuIc('cloud-upload')}<span>Google Drive backup<small>${esc(driveStatus())}</small></span></button>
        <button id="m-export">${menuIc('share-2')}<span>Save backup file<small>${Native.on ? 'Keep a .json file on this phone, or send it' : 'Download all your data as a .json file'}</small></span></button>
        <button id="m-restore">${menuIc('rotate-ccw')}<span>Restore backup file<small>Load a .json backup made by this app</small></span></button>
        ${Tidy.needed(d) ? `<button id="m-tidy">${menuIc('wand-sparkles')}<span>Tidy up categories<small>Simpler, cleaner categories — see every change first</small></span></button>` : ''}
        <button id="m-subs">${menuIc('repeat')}<span>Bills and subscriptions<small>${subList().length ? `${subList().length} bill${subList().length > 1 ? 's' : ''} · next: ${esc((() => { const n = subList().map(s => [subDue(s), s.name]).sort()[0]; return n[1] + ', ' + dayLabel(n[0]); })())}` : 'Dialog, electricity, EMI, with a reminder'}</small></span></button>
        <div class="pj-mrow"><button id="m-pjs">${menuIc('chart-column')}<span>Projects<small>${pjOn() && pjAll().length ? `${pjAll().length} project${pjAll().length === 1 ? '' : 's'} · tap to open` : 'Profit or loss for a business or investment'}</small></span></button><label class="switch"><input type="checkbox" id="m-pjon" aria-label="Projects" ${pjOn() ? 'checked' : ''}><i></i></label></div>
        <button id="m-budget">${menuIc('target')}<span>Budget and savings<small>${planText(planOf())} · ${(n => n ? n + ' category budget' + (n > 1 ? 's' : '') : 'no category budgets')(budgetCats().length)}</small></span></button>
        <button id="m-goals">${menuIc('piggy-bank')}<span>Savings goals<small>${glActive().length ? `${glActive().length} goal${glActive().length === 1 ? '' : 's'} · tap to open` : 'Save for one thing, like a phone or a trip'}</small></span></button>
        <button id="m-balert">${menuIc('bell')}<span>Budget alerts<small>${baGet().on ? `On · at ${baGet().at}%${baGet().over ? ' and when you go over' : ''}` : 'Off'}</small></span></button>
        ${Native.on ? `<button id="m-lock">${menuIc('lock')}<span>App lock<small>${lkOn() ? 'On · fingerprint or phone PIN' : 'Off · open the app with your fingerprint'}</small></span></button>` : ''}
        <button id="m-month">${menuIc('calendar-days')}<span>My months<small>Now: ${range(...curMonth())} · change the dates</small></span></button>
        <button id="m-cats">${menuIc('tag')}<span>Categories<small>Add, rename or remove categories</small></span></button>
        <div class="theme-row"><span class="theme-lbl">${menuIc('sun')}Look</span><div class="seg small theme-seg">${[['light', IC('sun', 15) + ' Light'], ['dark', IC('moon', 15) + ' Dark'], ['auto', IC('smartphone', 15) + ' Auto']].map(([v, l]) => `<button data-theme-pick="${v}" class="${(localStorage.getItem('theme') || 'light') === v ? 'on' : ''}">${l}</button>`).join('')}</div></div>
        <div class="theme-row"><span class="theme-lbl">${menuIc('type')}Size</span><div class="seg small theme-seg">${[['compact', 'Compact'], ['comfy', 'Bigger']].map(([v, l]) => `<button data-size-pick="${v}" class="${(localStorage.getItem('size') || 'compact') === v ? 'on' : ''}">${l}</button>`).join('')}</div></div>
        ${[['logos', 'landmark', 'Bank logos'], ['shopPics', 'store', 'Shop logos']].map(([k, e, l]) => `<div class="theme-row"><span class="theme-lbl">${menuIc(e)}${l}</span><div class="seg small theme-seg"><button data-logo-set="${k}" data-v="1" class="${d.settings[k] ? 'on' : ''}">Show</button><button data-logo-set="${k}" data-v="" class="${d.settings[k] ? '' : 'on'}">Hide</button></div></div>`).join('')}
        <button id="m-ai">${menuIc('sparkles')}<span>Smart voice (Gemini)<small>${gemOn() ? 'On · Gemini reads what you say' : gemKey() ? 'Off · using the app\'s own reader' : 'Free · understands Sinhala better · tap to set up'}</small></span></button>
        <button id="m-remind">${menuIc('clock')}<span>Daily reminder<small>${esc(remSummary(remGet()))}</small></span></button>
        <button id="m-name">${menuIc('user')}<span>Your name<small>${d.settings.shareName ? `Friends see "${esc(d.settings.shareName)}" on your links` : 'For links you send to friends'}</small></span></button>
        <button id="m-cur">${menuIc('coins')}<span>Currency symbol<small>Now: ${esc(d.settings.currency)}</small></span></button>
        <button id="m-wipe" class="danger-t">${menuIc('trash-2', 'danger-ic')}<span>Erase all data<small>Start again from zero</small></span></button>
      </div>
      ${d.settings.lastSync ? '' : syncCard}
      <p class="muted small center">${d.txs.length} transactions · ${d.accounts.length} accounts · ${d.categories.filter(c => !c.deleted).length} categories<br>Data is stored only on this phone. Save a backup file regularly.${Native.on ? '<br>Daily safety copies: Files → Documents → Pocket Ledger' : ''}</p>
      <div class="update-row"><span>App version <b>${APP_VERSION}</b>${Native.on ? ' · Android' + (Native.info.sms ? ' (SMS)' : '') : ' · website'}</span>${Native.on && !Native.info.sms ? '' : '<button class="btn" id="m-update">🔄 Check for update</button>'}</div>`;
  }
  // ---------- Google Drive backup (like Money Manager's "Google Drive automated backup") ----------
  const fmtWhen = (t) => t ? new Date(t).toLocaleString([], { dateStyle: 'medium', timeStyle: 'short' }) : 'Never';
  function driveStatus() {
    if (!Drive.configured()) return 'Coming soon';
    if (!Drive.connected()) return 'Not signed in · back up to your own Google Drive';
    return 'Last backup: ' + fmtWhen(Drive.info().lastBackup) + (Drive.autoOn() ? ` · Auto ${Drive.freq()}` : '');
  }
  let driveBusy = false;
  async function driveBackup(quiet) {
    if (driveBusy) return;
    if (!D().txs.length) { if (!quiet) toast('Nothing to back up yet'); return; }
    driveBusy = true;
    try {
      if (!quiet) toast('Backing up to Google Drive…');
      await Drive.backup(D(), quiet);
      toast('Backed up to Google Drive ✓');
    } catch (err) { if (!quiet) toast('Backup failed: ' + err.message); else console.warn('auto backup', err); }
    driveBusy = false;
    if (S.tab === 'more' || (S.tab === 'trans' && S.page !== 'list')) render();
    if (drivePaint) drivePaint();
  }
  let drivePaint = null;
  function openDrivePage() {
    sheet(`<div class="drive-page"><div class="drive-top"><h2>Google Drive</h2><span id="dp-signout"></span></div>
      <div class="drive-scroll" id="dp-body"></div>
      <div class="drive-actions" id="dp-actions"></div></div>`, { full: true, onMount: (el, close) => {
        const body = el.querySelector('#dp-body'), act = el.querySelector('#dp-actions'), so = el.querySelector('#dp-signout');
        const paint = () => {
          if (!el.isConnected) { drivePaint = null; return; }
          const i = Drive.info(), on = Drive.connected();
          so.innerHTML = on ? `<button class="btn ghost small-btn" id="dp-out">Sign out</button>` : '';
          body.innerHTML = `<h1 class="drive-h">Google Drive automated backup</h1>
            <p class="muted">When you open MoneyTalk for the first time in the day, it can back up your data to <b>your own</b> Google Drive automatically.
              Up to ${Drive.KEEP} backups are kept; older ones are moved to Drive's trash as new backups are made.</p>
            <div class="drive-info">
              <div><span>Last backup</span><b class="acc-blue">${esc(on ? fmtWhen(i.lastBackup) : '—')}</b></div>
              <div><span>Folder</span><a href="${esc(Drive.folderUrl())}" target="_blank" rel="noopener">${on && i.folderId ? 'Pocket Ledger Backups' : 'drive.google.com'}</a></div>
            </div>
            ${!Drive.configured() ? `<p class="muted small">Google Drive backup is being set up and will work soon.</p>` : on ? `
            <div class="drive-opt"><span>Google Drive automated backup</span>
              <label class="switch"><input type="checkbox" id="dp-auto" ${Drive.autoOn() ? 'checked' : ''}><i></i></label></div>
            <div class="drive-radios ${Drive.autoOn() ? '' : 'off'}">
              <label><input type="radio" name="dp-f" value="daily" ${Drive.freq() === 'daily' ? 'checked' : ''}> Daily</label>
              <label><input type="radio" name="dp-f" value="weekly" ${Drive.freq() === 'weekly' ? 'checked' : ''}> Weekly</label></div>
            <label class="check"><input type="checkbox" id="dp-wifi" ${Drive.wifiOnly() ? 'checked' : ''}> Automatic backup only on Wi-Fi</label>`
            : `<p class="muted">Sign in with your Google account to start. MoneyTalk can only see the backup files it creates — nothing else in your Drive.</p>`}`;
          act.innerHTML = !Drive.configured() ? '' : on
            ? `<button class="btn outline" id="dp-restore">Restore</button><button class="btn primary" id="dp-backup">Backup</button>`
            : `<button class="btn primary block" id="dp-in"><span class="g-logo">G</span> Sign in with Google</button>`;
          bindPage();
        };
        const bindPage = () => {
          const q = (s) => el.querySelector(s);
          if (q('#dp-in')) q('#dp-in').onclick = async () => {
            const b = q('#dp-in'); b.disabled = true;
            try {
              await Drive.getToken(true); toast('Signed in ✓'); paint(); render();
              // a new phone with backups waiting in Drive: offer them instead of backing up an empty app
              if (D().txs.length) await driveBackup(); else if ((await Drive.list()).length) await driveRestore();
            } catch (err) { toast(err.message); }
            paint();
          };
          if (q('#dp-out')) q('#dp-out').onclick = async () => {
            if (!await UI.confirm('Sign out of Google Drive?', 'Backups already in your Drive stay there. Automatic backup stops on this phone.', 'Sign out')) return;
            Drive.disconnect(); paint(); render();
          };
          if (q('#dp-auto')) q('#dp-auto').onchange = (e) => { Drive.setAuto(e.target.checked); paint(); };
          $$('[name=dp-f]', el).forEach(r => r.onchange = () => { Drive.setFreq(r.value); toast(r.value === 'weekly' ? 'Weekly backup' : 'Daily backup'); });
          if (q('#dp-wifi')) q('#dp-wifi').onchange = (e) => Drive.setWifiOnly(e.target.checked);
          if (q('#dp-backup')) q('#dp-backup').onclick = () => driveBackup(false);
          if (q('#dp-restore')) q('#dp-restore').onclick = () => driveRestore();
        };
        drivePaint = paint;
        paint();
      } });
  }
  async function driveRestore() {
    let files;
    try { toast('Loading backups…'); files = await Drive.list(); } catch (err) { return toast(err.message); }
    if (!files.length) return toast('No backups in Google Drive yet');
    sheet(`<div class="sheet-body"><h3>Restore from Google Drive</h3><p class="muted small">Pick a backup. It replaces the data on this phone.</p></div>
      <div class="list sheet-list"><div class="menu">${files.map(f => `<button data-f="${esc(f.id)}">☁️ <span>${esc(fmtWhen(Date.parse(f.createdTime)))}
        <small>${esc(f.name)} · ${Math.max(1, Math.round((+f.size || 0) / 1024))} KB</small></span></button>`).join('')}</div></div>`, { full: true, onMount: (el, close) => {
        $$('[data-f]', el).forEach(b => b.onclick = async () => {
          try {
            const data = await Drive.download(b.dataset.f);
            if (!data || !Array.isArray(data.txs)) throw new Error('Not a MoneyTalk backup');
            if (!await UI.confirm('Restore this backup?', `It has ${data.txs.length} transactions. The ${D().txs.length} transactions on this phone will be replaced.`, 'Restore', true)) return;
            await Store.replace(data); close(); goPage('home'); toast('Restored from Google Drive ✓');
          } catch (err) { toast('Restore failed: ' + err.message); }
        });
      } });
  }
  // "first time in the day": the Android app backs up by itself. The website only does when Google needs no window,
  // else the bell reminds (bakWaits): a tap somewhere must never open Google's account window
  function armAutoBackup() {
    if (!Drive.silent() || !Drive.due(D())) return;
    return void setTimeout(() => { if (Drive.due(D())) driveBackup(true); }, 2500);   // Android needs no tap
  }

  // "Check for update": compare with the version on the website, and if newer, load it now
  async function checkForUpdate() {
    if (!navigator.onLine) return toast('No internet connection');
    if (Native.on) return nativeUpdate(true);
    toast('Checking for update…');
    try {
      const txt = await (await fetch('sw.js?check=' + Date.now(), { cache: 'no-store' })).text();
      const latest = +((txt.match(/pocket-ledger-v(\d+)/) || [])[1] || 0);
      if (latest <= APP_VERSION) return toast(`You have the latest version (${APP_VERSION}) ✓`);
      toast(`Updating to version ${latest}…`);
      const reg = navigator.serviceWorker && await navigator.serviceWorker.getRegistration();
      if (reg) { await reg.update().catch(() => {}); }
      for (const k of await caches.keys()) await caches.delete(k);   // drop the old saved copy (your data is not touched)
      setTimeout(() => location.reload(), 400);
    } catch (err) { toast('Could not check: ' + err.message); }
  }

  // the update message: logo, version, what is new. Answers true for the main button
  let upd = null, updT = null;   // upd: a newer Android version that waits (also under the bell)
  function updSheet({ title, sub, news, safe, ok, later, backup }) {
    return new Promise(res => sheet(`<div class="sheet-body upd"><img src="icons/icon-192.png" alt=""><h3>${esc(title)}</h3><p class="upd-v">${esc(sub)}</p>
      <ul>${news.filter(Boolean).map(x => `<li>${esc(x)}</li>`).join('')}</ul>${safe ? `<p class="upd-s">${esc(safe)}</p>` : ''}
      ${backup ? `<button class="btn block upd-b" data-a="bk">${IC('download', 17)} Save a backup first</button>` : ''}<div class="row-btns">${later ? '<button class="btn ghost" data-a="no">Later</button>' : ''}<button class="btn primary" data-a="yes">${esc(ok)}</button></div></div>`, { onMount: (el, close) => {
      const no = el.querySelector('[data-a=no]'); if (no) no.onclick = () => { res(false); close(); };
      el.querySelector('[data-a=yes]').onclick = () => { res(true); close(); };
      const bk = el.querySelector('[data-a=bk]'); if (bk) bk.onclick = async () => {   // the same file as More → Save backup file; the message stays open
        bk.disabled = true; bk.textContent = 'Saving…';
        const n = await Native.saveDoc(JSON.stringify(D()), `pocket-ledger-backup-${today()}.json`).catch(() => null);
        if (n) bk.innerHTML = '✓ Backup saved in Documents'; else { bk.disabled = false; bk.textContent = 'Save a backup first'; exportJson(); }
      };
    } }));
  }
  // the website updates by itself: say so once, when nothing else is open. New people never see it
  function webUpdated() {
    if (Native.on) return;
    const seen = +localStorage.getItem('seenVer') || 0, mark = () => localStorage.setItem('seenVer', APP_VERSION);
    if (seen >= APP_VERSION) return;
    if (inSetup() || (!seen && !D().txs.length)) return mark();
    if (document.querySelector('#sheet-root .sheet-wrap')) return;   // next time
    mark(); updSheet({ title: 'MoneyTalk is updated', sub: `You now have version ${APP_VERSION}`, news: WHATS_NEW, ok: 'OK' });
  }

  // Android app (install-it-yourself version): download the newer APK and open Android's installer
  async function nativeUpdate(manual) {
    try {
      if (manual) toast('Checking for update…');
      const u = await Native.checkUpdate();
      if (!u) return;
      const had = !!upd; upd = u.newer ? u : null;
      if (had !== !!upd && S.tab === 'trans' && !S.searching && !document.querySelector('#sheet-root .sheet-wrap')) render();   // the bell shows it too
      if (!u.newer) { if (manual) toast(`You have the latest version (${APP_VERSION}) ✓`); return; }
      if (!manual) {
        const k = today() + ' ' + u.versionCode; if (localStorage.getItem('updNag') === k || inSetup()) return;
        // something is open (you may be typing): try again in a minute
        if (document.querySelector('#sheet-root .sheet-wrap')) { clearTimeout(updT); updT = setTimeout(() => nativeUpdate(false), 60e3); return; }
        localStorage.setItem('updNag', k);
      }
      if (!await updSheet({ title: `Version ${u.versionName} is ready`, sub: `You have version ${APP_VERSION}`, news: Array.isArray(u.news) ? u.news : [u.notes], safe: 'Your data stays. Android asks you to confirm.', ok: 'Update now', later: true, backup: D().txs.length > 0 })) return;
      manual = true;   // from here on, show any problem
      toast('Downloading update…');
      await safetyCopyNow();
      const r = await Native.installUpdate(u.url);
      if (r && r.needsPermission) { localStorage.removeItem('updNag'); toast('Allow "Install unknown apps" for this app, then come back here'); }
    } catch (err) { if (manual) toast('Could not update: ' + err.message); }
  }

  // Android app: keep a copy of everything outside the app's database
  let copyT = null;
  async function safetyCopyNow() {
    clearTimeout(copyT); copyT = null;
    if (!Native.on) return 0;
    await Store.ready;
    return D().txs.length ? Native.safetyCopy(JSON.stringify(D()), today(), D().txs.length) : 0;
  }
  async function offerCopy() {
    if (D().txs.length || localStorage.getItem('erased')) return;
    const c = await Native.lastCopy();
    if (!c || D().txs.length) return;
    if (!await UI.confirm('Bring your data back?', `The app is empty, but there is a safety copy from ${fmtWhen(c.at)} with ${c.data.txs.length} transactions.`, 'Bring it back')) return;
    await Store.replace(c.data); render(); checkSms(); toast('Your data is back ✓');
  }

  function bindMore(root) {
    const msc = $("#m-scan", root); if (msc) msc.onclick = startScan;
    $('#m-month', root).onclick = () => openMyMonths();
    const mno = $('#m-nosms', root); if (mno) mno.onclick = () => sheet(`<div class="sheet-body"><h3>🔍 Scan messages</h3><p>This is the website version of MoneyTalk, and a website can't read SMS, also when it is installed as an app.</p>
      <p>The Android version can. The two apps don't share entries: make a backup here, then restore it there.</p><p class="muted">Here you can still copy one SMS: tap <b>＋</b>, then <b>More</b>, then <b>Fill from a bank SMS</b>.</p>
      <div class="row-btns"><button class="btn primary" data-a="ok">OK</button></div></div>`, { onMount: (el, close) => { el.querySelector('[data-a=ok]').onclick = close; } });
    const mdr = $("#m-drive", root); if (mdr) mdr.onclick = openDrivePage;
    const mup = $("#m-update", root); if (mup) mup.onclick = checkForUpdate;
    const msm = $('#m-sms', root); if (msm) msm.onclick = openSmsSettings;
    $('#m-import', root).onclick = () => { importMode = 'merge'; $('#file-import').click(); };
    $('#m-replace', root).onclick = () => { importMode = 'replace'; $('#file-import').click(); };
    $('#m-export-mm', root).onclick = exportMmbak;
    $('#m-restore', root).onclick = () => $('#file-restore').click();
    $('#m-export', root).onclick = exportJson;
    $('#m-cats', root).onclick = () => manageCategories('expense');
    $('#m-remind', root).onclick = () => { openReminders(); };
    $('#m-ai', root).onclick = () => openGemini();
    $$('[data-theme-pick]', root).forEach(b => b.onclick = () => { localStorage.setItem('theme', b.dataset.themePick); applyTheme(); render(); });
    $$('[data-logo-set]', root).forEach(b => b.onclick = async () => { D().settings[b.dataset.logoSet] = !!b.dataset.v; await Store.save(); render(); });
    $('#m-pjon', root).onchange = (e) => pjSwitch(e.target.checked);
    $('#m-pjs', root).onclick = () => { if (!pjOn()) return pjSwitch(true); S.pjMore = true; goPage('pjs'); };
    $('#m-budget', root).onclick = openBudgetPage;
    $('#m-goals', root).onclick = () => { S.glMore = true; goPage('goals'); }; $('#m-balert', root).onclick = openBudAlerts; const mlk = $('#m-lock', root); if (mlk) mlk.onclick = openLock;
    $$('[data-size-pick]', root).forEach(b => b.onclick = () => { localStorage.setItem('size', b.dataset.sizePick); document.documentElement.dataset.size = b.dataset.sizePick; render(); });
    const td = $('#m-tidy', root); if (td) td.onclick = openTidy;
    $('#m-subs', root).onclick = openSubs;
    $('#m-name', root).onclick = () => openMyName();
    $('#m-cur', root).onclick = async () => {
      const v = await UI.prompt('Currency symbol', D().settings.currency); if (!v) return;
      D().settings.currency = v; await Store.save(); render();
    };
    $('#m-wipe', root).onclick = async () => {
      if (!await UI.confirm('Erase all data?', 'This deletes every transaction, account and category in this app. Save a backup file first if you might need it.', 'Erase', true)) return;
      await Store.replace(Store.emptyData()); localStorage.setItem('erased', '1'); toast('All data erased'); render();
    };
  }
  // preview the tidy-up on a copy, then (after saving a backup file) apply it for real
  function openTidy() {
    const log = Tidy.run(JSON.parse(JSON.stringify(D())));
    const li = (s) => `<li>${s}</li>`;
    const lent = log.lending.reduce((s, m) => s + m[1], 0);
    sheet(`<div class="sheet-body"><h3>🧹 Tidy up categories</h3>
      <p class="muted small">Here is everything that will change. A backup file is saved first, so you can undo it with <b>Restore backup file</b>.</p></div>
      <div class="sheet-body tidy-list">
        ${log.renamed.length ? `<h4>Renamed (${log.renamed.length})</h4><ul>${log.renamed.map(([a, b]) => li(`${esc(a)} → <b>${esc(b)}</b>`)).join('')}</ul>` : ''}
        ${log.lending.length ? `<h4>Lending → transfers (${lent})</h4><ul>${log.lending.map(([a, n]) => li(`${esc(a)} · ${n}`)).join('')}</ul>
          <p class="muted small">Person accounts: ${log.accounts.map(esc).join(', ')}. These old entries are from before you made the person accounts, so one
          “settled before this account” correction is added per person — <b>every account balance stays exactly the same</b>; only your past spending/income totals get fixed.</p>` : ''}
        <p class="muted small">Need/Want defaults are set on each category. Your Money Manager gets the same changes the next time you send it a file (step 2).</p>
      </div>
      <div class="sheet-body"><div class="row-btns"><button class="btn ghost" data-a="no">Not now</button><button class="btn primary" data-a="yes">Save backup &amp; apply</button></div></div>`,
      { full: true, onMount: (el, close) => {
        el.querySelector('[data-a=no]').onclick = close;
        el.querySelector('[data-a=yes]').onclick = async () => {
          exportJson();
          Tidy.run(D()); await Store.save();
          close(); render(); toast('Categories tidied ✓');
        };
      } });
  }
  const darkQ = window.matchMedia ? matchMedia('(prefers-color-scheme: dark)') : null;
  if (darkQ && darkQ.addEventListener) darkQ.addEventListener('change', () => { if (localStorage.getItem('theme') === 'auto') applyTheme(); });
  function applyTheme() {
    const pref = localStorage.getItem('theme') || 'light';
    const t = pref === 'auto' ? (darkQ && darkQ.matches ? 'dark' : 'light') : pref;
    document.documentElement.dataset.theme = t;
    const m = document.querySelector('meta[name=theme-color]'); if (m) m.content = t === 'dark' ? '#131020' : '#f4f2fa';
    if (Native.on) Native.statusBar(t === 'dark', t === 'dark' ? '#131020' : '#f4f2fa');
  }
  applyTheme();
  // Android: the file is saved on the phone first; sending it somewhere is a choice, not the only way
  async function saveOnPhone(blob, name) {
    const saved = await Native.saveDoc(await blob.text(), name);
    if (!saved) return saveBlob(blob, name);
    sheet(`<div class="sheet-body"><h3>✅ Backup file saved</h3>
      <p class="muted">It is on this phone: <b>Files → Documents → Pocket Ledger</b><br><small>${esc(saved)}</small></p>
      <button class="btn block" data-a="drive">☁️ Google Drive backup</button>
      <button class="btn block" data-a="send">📤 Send the file</button>
      <button class="btn primary block" data-a="ok">Done</button></div>`, { onMount: (el, close) => {
        const on = (a, fn) => { el.querySelector(`[data-a=${a}]`).onclick = () => { close(); if (fn) setTimeout(fn, 260); }; };
        on('ok'); on('send', () => saveBlob(blob, name)); on('drive', openDrivePage);
      } });
  }
  async function exportJson() {
    const blob = new Blob([JSON.stringify(D())], { type: 'application/json' });
    if (Native.on) return saveOnPhone(blob, `pocket-ledger-backup-${today()}.json`);
    const a = document.createElement('a');
    a.href = URL.createObjectURL(blob);
    a.download = `pocket-ledger-backup-${today()}.json`;
    document.body.appendChild(a); a.click(); a.remove();
    setTimeout(() => URL.revokeObjectURL(a.href), 2000);
    toast('Backup file saved');
  }
  // ---------- CATEGORIES ----------
  const EMOJI_SETS = [
    ['Food', '🍔 🍕 🍛 🍜 🍱 🥗 🍰 🍩 ☕ 🧋 🍺 🛒 🥦 🍎 🥖 🍗 🛵 🍽️'],
    ['Home & bills', '🏡 🏠 💡 🔌 🚰 🔥 🧹 🛋️ 🧺 📶 📱 💻 📺 🧾 🪴 🔧'],
    ['Transport', '🚖 🚗 🚌 🚆 🛺 🏍️ ⛽ 🅿️ ✈️ 🧳 🚲 🛞'],
    ['Shopping', '🛍️ 👕 👗 👟 💄 💍 🎁 💎 📦 🕶️ ⌚ 🧸'],
    ['Health & fun', '🧘 💊 🏥 🏋️ 🦷 💇 🎉 🎬 🎮 🎵 🎟️ 🏖️ ⚽ 🎰 🐶 🐱'],
    ['Money & work', '💼 💰 💵 💳 🏦 📈 🤖 🛠️ 📘 🎓 🏪 📊 🪙 🧑‍💻 🎨 📷'],
    ['People', '👪 🙏 ❤️ 🤝 👶 🧓 💝 🕌 ⛪ 🛕'],
    ['Other', '🏷️ ⭐ 📌 ❓ 🔁 ⚖️ 🗂️ ✨'],
  ];
  const nwLabel = (v) => v === 'need' ? '✅ Need' : v === 'want' ? '🎈 Want' : '❔ Ask';
  function manageCategories(type) {
    const render2 = (el) => {
      const tops = D().categories.filter(c => c.type === type && !c.parentId && !c.deleted && !c.pj).sort((a, b) => a.order - b.order);
      el.querySelector('#cat-list').innerHTML = tops.map(t => {
        const subs = D().categories.filter(c => c.parentId === t.id && !c.deleted).sort((a, b) => a.order - b.order);
        const s = splitEmoji(t.name), ik = Icons.forName(t.name, t.type);
        const def = t.nw === 'need' || t.nw === 'want' || t.nw === 'ask' ? t.nw : (catNw(t.id) || 'ask');
        return `<div class="cm-item">
          <button class="cm-top" data-edit="${esc(t.id)}">${Icons.tile(ik, 'cm-ic', 24, s.emoji || Icons.emoji(ik))}
            <span class="cm-name">${esc(s.label)}${type === 'expense' ? `<small class="cm-nw nw-${def}">${nwLabel(def)}</small>` : ''}</span><span class="cm-go">✎</span></button>
          <div class="cm-subs">${subs.map(x => `<button class="cm-sub" data-edit="${esc(x.id)}">${esc(x.name)}</button>`).join('')}
            <button class="cm-sub add" data-addsub="${esc(t.id)}">＋ sub</button></div></div>`;
      }).join('') || '<p class="empty-msg">No categories yet.</p>';
      $$('[data-edit]', el).forEach(b => b.onclick = () => editCategory(b.dataset.edit, null, type, () => render2(el)));
      $$('[data-addsub]', el).forEach(b => b.onclick = () => editCategory(null, b.dataset.addsub, type, () => render2(el)));
    };
    sheet(`<div class="sheet-body cm-sheet"><h3>Categories</h3><p class="muted small">Tap a category to change its emoji, name${type === 'expense' ? ', Need/Want' : ''} or order.</p>
      <div class="seg small"><button data-ct="expense" class="${type === 'expense' ? 'on' : ''}">Expense</button><button data-ct="income" class="${type === 'income' ? 'on' : ''}">Income</button></div>
      <div id="cat-list"></div></div>
      <div class="ed-foot cm-foot"><button class="btn" id="cat-tpl">🧩 Add a template</button><button class="save-big" id="cat-add">＋ New category</button></div>`, { full: true, onMount: (el, close) => {
        render2(el);
        $$('[data-ct]', el).forEach(b => b.onclick = () => { close(); setTimeout(() => manageCategories(b.dataset.ct), 230); });
        el.querySelector('#cat-tpl').onclick = () => openTemplates(() => render2(el));
        el.querySelector('#cat-add').onclick = () => editCategory(null, null, type, () => render2(el));
      } });
  }
  // edit (or create) one category: emoji picker, name, Need/Want default, order, remove
  function editCategory(id, parentId, type, done, pj) {   // pj = a new category of this project
    const c = id ? Store.category(id) : { name: '', type, parentId: parentId || null, ...(pj ? { pj } : {}) };
    const isTop = !c.parentId, own = !pjOfCat(id) && !pj;   // own = not a project's: it has Need/Want and a budget
    const parts = splitEmoji(c.name);
    let emoji = parts.emoji || '', label = parts.emoji ? parts.label : (c.name || '');
    let nw = c.nw === 'need' || c.nw === 'want' || c.nw === 'ask' ? c.nw : isTop ? (id && catNw(id) || 'ask') : '';
    const parent = c.parentId ? Store.category(c.parentId) : null;
    sheet(`<div class="sheet-body ce-sheet">
      <h3>${id ? 'Edit' : 'New'} ${isTop ? 'category' : 'subcategory'}${parent ? ` <small class="muted">in ${esc(splitEmoji(parent.name).label)}</small>` : ''}</h3>
      <div class="ce-head"><button class="ce-big" id="ce-big" title="Pick an emoji">${emoji || '＋'}</button>
        <input class="input ce-name" id="ce-name" value="${esc(label)}" placeholder="Name, e.g. Gym" autocomplete="off"></div>
      <div class="ce-own"><span class="muted small">Pick below, or type any emoji:</span>
        <input class="input ce-type" id="ce-type" maxlength="8" placeholder="🙂" value="">
        ${emoji ? '<button class="link-btn" id="ce-clear">No emoji</button>' : ''}</div>
      <div class="ce-grid">${EMOJI_SETS.map(([t, list]) => `<div class="ce-sec">${t}</div>${list.split(' ').map(e => `<button class="ce-e ${e === emoji ? 'sel' : ''}" data-e="${e}">${e}</button>`).join('')}`).join('')}</div>
      ${own && isTop && type === 'expense' ? `<label class="lbl">Monthly budget <span class="lbl-hint">optional</span></label><input class="input" id="ce-bud" inputmode="decimal" value="${+c.budget > 0 ? +c.budget : ''}" placeholder="No budget">` : ''}
      ${own && type === 'expense' ? `<label class="lbl">New transactions are</label><div class="seg small ce-nw">${[...(isTop ? [] : ['']), 'need', 'want', 'ask'].map(v => `<button data-nw="${v}" class="${nw === v ? 'on' : ''}">${v ? nwLabel(v) : 'Same'}</button>`).join('')}</div>` : ''}
      ${id ? `<div class="row-btns ce-move"><button class="btn ghost" data-mv="-1">↑ Move up</button><button class="btn ghost" data-mv="1">↓ Move down</button></div>
        <button class="btn danger block" id="ce-del">Remove ${isTop ? 'category' : 'subcategory'}</button>` : ''}
      </div>
      <div class="ed-foot"><button class="save-big" id="ce-save">✓ Save</button></div>`, { full: true, onMount: (el, close) => {
        const big = el.querySelector('#ce-big');
        const setEmoji = (e) => {
          emoji = e; big.textContent = e || '＋';
          $$('[data-e]', el).forEach(b => b.classList.toggle('sel', b.dataset.e === e));
        };
        $$('[data-e]', el).forEach(b => b.onclick = () => setEmoji(b.dataset.e));
        big.onclick = () => el.querySelector('.ce-grid').scrollIntoView({ behavior: 'smooth', block: 'start' });
        const typed = el.querySelector('#ce-type');
        typed.oninput = () => { const m = typed.value.match(/\p{Extended_Pictographic}(?:\uFE0F|\u200D\p{Extended_Pictographic}|\p{Emoji_Modifier})*/u); if (m) { setEmoji(m[0]); typed.value = ''; typed.blur(); } };
        const clr = el.querySelector('#ce-clear'); if (clr) clr.onclick = () => setEmoji('');
        $$('[data-nw]', el).forEach(b => b.onclick = () => { nw = b.dataset.nw; $$('[data-nw]', el).forEach(x => x.classList.toggle('on', x === b)); });
        $$('[data-mv]', el).forEach(b => b.onclick = async () => {
          const sibs = D().categories.filter(x => x.type === c.type && (x.parentId || null) === (c.parentId || null) && !x.deleted && (x.pj || null) === (c.pj || null)).sort((p, q) => p.order - q.order);
          const i = sibs.findIndex(x => x.id === id), j = i + +b.dataset.mv;
          if (j < 0 || j >= sibs.length) return toast(b.dataset.mv < 0 ? 'Already first' : 'Already last');
          [sibs[i], sibs[j]] = [sibs[j], sibs[i]];
          sibs.forEach((x, k) => { x.order = k + 1; x.utime = Date.now(); });
          await Store.save(); toast(b.dataset.mv < 0 ? 'Moved up' : 'Moved down'); done && done();
        });
        const del = el.querySelector('#ce-del');
        if (del) del.onclick = async () => {
          if (!await UI.confirm(`Remove “${label}”?`, 'Old transactions keep this category; it just will not be offered for new ones.', 'Remove', true)) return;
          await Store.upsertCategory({ id, deleted: true }); close(); done && done();
        };
        el.querySelector('#ce-save').onclick = async () => {
          const name = el.querySelector('#ce-name').value.trim();
          if (!name) { toast('Enter a name'); return; }
          const full = (emoji ? emoji + ' ' : '') + name;
          const bIn = el.querySelector('#ce-bud'), bud = bIn ? parseFloat(bIn.value.replace(/,/g, '')) : 0;
          const applyBud = (cat) => { if (!bIn) return; if (bud > 0) cat.budget = Math.round(bud * 100) / 100; else delete cat.budget; };
          const subNw = async (cat) => { if (!own || isTop || type !== 'expense') return; cat.nw = nw || undefined; await Store.save(); };   // empty = the same as its category
          if (id) { await Store.upsertCategory({ id, name: full }); await subNw(Store.category(id)); if (own && isTop && type === 'expense') { Store.category(id).nw = nw; applyBud(Store.category(id)); await Store.save(); } }
          else { await Store.upsertCategory({ name: full, type, parentId: c.parentId || null, ...(pj ? { pj } : {}) }); await subNw(D().categories[D().categories.length - 1]); if (own && isTop && type === 'expense') { const nc = D().categories[D().categories.length - 1]; nc.nw = nw; applyBud(nc); await Store.save(); } }
          close(); toast('Saved'); done && done();
        };
        if (!id) setTimeout(() => el.querySelector('#ce-name').focus(), 300);
      } });
  }

  // ---------- SAVINGS GOALS: save for one thing ----------
  // D().goals = [{ id, name, target, by: '2027-06' or '', acc: the account it is kept in, base: saved before, done, created }]
  // Money put in is a normal transfer with goal = its id (out of that account = money taken out), so changing or deleting the entry changes the goal.
  const glAll = () => D().goals || [], glGet = (id) => glAll().find(g => g.id === id) || null, glActive = () => glAll().filter(g => !g.done);
  const glName = (g) => splitEmoji(g.name).label || g.name, glEmoji = (g) => splitEmoji(g.name).emoji || '🎯';
  const glTxs = (g) => D().txs.filter(t => t.goal === g.id && t.type === 'transfer'), glV = (g, t) => t.toAccountId === g.acc ? t.amount : t.accountId === g.acc ? -t.amount : 0;
  const glUp = (v) => { const s = v >= 1000 ? 10 : 1; return Math.ceil(v / s - 1e-9) * s; };   // rounded up, so the last month is never short
  const ymAdd = (n) => { const [y, m] = monthOf(...curMonth(), -n); return monthKey(y, m); };
  const ymName = (k) => `${FULL[+k.slice(5) - 1]}${+k.slice(0, 4) === curMonth()[0] ? '' : ' ' + k.slice(0, 4)}`;
  const ymLeft = (k) => { const [y, m] = curMonth(); return (+k.slice(0, 4) - y) * 12 + +k.slice(5) - 1 - m + 1; };   // months to save in, this one too
  // { saved, left, n: months left, month: to put away every month, put: put away this month, due: still to put this month, p: 0-1 }
  function glSum(g) {
    const cur = curMonth(); let saved = +g.base || 0, put = 0;
    for (const t of glTxs(g)) { const v = glV(g, t); saved += v; if (inPeriod(t, ...cur)) put += v; }
    saved = cents(Math.max(0, saved)); put = cents(put);
    const left = cents(Math.max(0, g.target - saved)), n = g.by ? ymLeft(g.by) : 0, rest = Math.max(0, g.target - Math.max(0, saved - put));
    const month = n > 0 ? Math.min(cents(rest), glUp(rest / n)) : 0;
    return { saved, left, n, month, put, rest, due: cents(Math.min(left, Math.max(0, month - put))), p: g.target ? Math.min(1, saved / g.target) : 0, late: !!g.by && n <= 0 && left > 0 };
  }
  function glRow(g) {
    const s = glSum(g), r = !s.left ? ['✓', 'Reached'] : s.late ? [pjM(s.left), 'to go'] : s.n ? [pjM(s.month), 'a month'] : [pjM(s.left), 'to go'];
    return `<button class="pj gl" data-gl="${esc(g.id)}"><span class="pj-e">${esc(glEmoji(g))}</span><span class="pj-m"><b>${esc(glName(g))}</b><small>${pjM(s.saved)} of ${pjM(g.target)}</small><span class="gl-bar"><i style="width:${s.p * 100}%"></i></span></span>
      <span class="pj-r ${s.left ? '' : 'pj-g'}">${r[0]}<small>${r[1]}</small></span></button>`;
  }
  function homeGoals() {
    const l = glActive(); if (!l.length) return '';
    return `<div class="home-lbl">Goals <button id="gl-all">See all</button></div>${l.slice(0, 3).map(glRow).join('')}`;
  }
  const glOpen = (id) => { S.gl = id; goPage('goal'); };
  function glBack() {
    if (S.page === 'goal') return goPage('goals');
    if (S.glMore) { S.glMore = false; goPage('home'); S.tab = 'more'; render(); } else goPage('home');
  }
  const glHead = (t, right = '') => `<header class="top pj-top"><button class="icon-btn" id="gl-back" aria-label="Back">${IC('arrow-left', 20)}</button><h1>${t}</h1>${right}</header>`;
  function viewGoals() {
    const act = glActive(), done = glAll().filter(g => g.done), sums = act.map(glSum), sum = (k) => cents(sums.reduce((a, s) => a + s[k], 0));
    return glHead('Savings goals') + (act.length ? `<div class="pj-hero"><small>Saved for your goals</small><b>${pjM(sum('saved'))}</b><small>${sum('due') ? `${pjM(sum('due'))} more to put away this month` : sum('put') > 0 && sum('left') ? 'Done for this month ✓' : sum('left') ? `${pjM(sum('left'))} to go` : 'All reached 🎉'}</small></div>${act.map(glRow).join('')}`
      : `<div class="pj-none"><i>🎯</i><b>No goals yet</b><small>Save for one thing, like a phone or a trip. See how much to put away each month.</small></div>`)
      + `<button class="btn primary block" id="gl-new">${IC('plus', 18)} New goal</button>${done.length ? `<details class="pj-done"><summary>Finished goals (${done.length})</summary>${done.map(glRow).join('')}</details>` : ''}`;
  }
  function bindGoals(root) {
    $('#gl-back', root).onclick = glBack; $('#gl-new', root).onclick = () => editGoal();
    $$('[data-gl]', root).forEach(b => b.onclick = () => glOpen(b.dataset.gl));
  }
  // what if you save another amount: [[a month, 'May']]
  function glWhat(s) {
    if (!s.left) return [];
    const nice = (v) => { const k = Math.pow(10, Math.max(0, Math.floor(Math.log10(v)) - 1)) * 5; return v >= 100 ? Math.round(v / k) * k : Math.ceil(v); };
    const base = s.month || s.rest / 12, l = s.month ? [nice(base * 1.25), s.month, nice(base * .75)] : [nice(s.rest / 3), nice(s.rest / 6), nice(base)];
    return [...new Set(l)].filter(v => v > 0).sort((a, b) => b - a).map(v => [v, Math.max(1, Math.ceil(s.rest / v - 1e-9))]).filter(x => x[1] <= 600).map(([v, k]) => [v, ymName(ymAdd(k - 1))]);
  }
  function viewGoal() {
    const g = glGet(S.gl), s = glSum(g), C = 2 * Math.PI * 70, what = glWhat(s), list = glTxs(g).sort(sortTx), [, cm] = curMonth();
    const card = !s.left ? ['🎉 You have all the money', pjM(s.saved), g.done ? 'This goal is finished' : 'Bought it? Finish the goal in its settings', 'good']
      : s.late ? ['The date has passed', `${pjM(s.left)} to go`, 'Pick a new date in its settings', 'bad'] : !s.n ? ['Still to save', pjM(s.left), 'No date. Save when you can', '']
      : s.due ? ['To put away this month', pjM(s.due), `${pjM(s.left)} to go · ${s.n} month${s.n === 1 ? '' : 's'} left`, ''] : [`Done for ${FULL[cm]} ✓`, pjM(s.put), `${pjM(s.left)} to go · ${s.n} month${s.n === 1 ? '' : 's'} left`, 'good'];
    return glHead(esc(glName(g)), `<button class="icon-btn" id="gl-menu" aria-label="Goal settings">${IC('settings', 20)}</button>`) + `
      <div class="gl-top"><div class="gl-ring"><svg viewBox="0 0 170 170" aria-hidden="true"><circle cx="85" cy="85" r="70"/>${s.p ? `<circle class="v" cx="85" cy="85" r="70" stroke-dasharray="${C * s.p} ${C}"/>` : ''}</svg><em>${esc(glEmoji(g))}</em></div>
        <b>${pjM(s.saved)}</b><small>of ${pjM(g.target)}${g.by ? ` · by ${FULL[+g.by.slice(5) - 1]} ${g.by.slice(0, 4)}` : ''}</small></div>
      <div class="pj-hero ${card[3]}"><small>${card[0]}</small><b>${card[1]}</b><small>${card[2]}</small></div>
      ${g.done || !s.left ? '' : `<button class="save-big gl-add" id="gl-add">＋ Add money</button>`}
      ${what.length ? `<div class="pj-c"><h4>If you save</h4>${what.map(([v, w]) => `<div class="pj-ln"><span>${pjM(v)} a month</span><b>Ready in ${w}</b></div>`).join('')}</div>` : ''}
      ${list.length || +g.base > 0 ? `<div class="pj-c"><h4>Money in this goal</h4>${list.slice(0, 30).map(t => `<button class="pj-ln" data-gt="${esc(t.id)}"><span>${esc(dayLabel(t.date))}</span><b>${pjSign(glV(g, t))}</b></button>`).join('')}${+g.base > 0 ? `<div class="pj-ln"><span>Already saved</span><b>${pjM(+g.base)}</b></div>` : ''}</div>` : ''}`;
  }
  function bindGoal(root) {
    const g = glGet(S.gl), a = $('#gl-add', root);
    $('#gl-back', root).onclick = glBack; $('#gl-menu', root).onclick = () => glMenu(g); if (a) a.onclick = () => glMoney(g);
    $$('[data-gt]', root).forEach(b => b.onclick = () => openEditor(D().txs.find(t => t.id === b.dataset.gt)));
  }
  const numIn = (v) => { const n = parseFloat(String(v).replace(/[, ]/g, '')); return n > 0 ? cents(n) : 0; };
  // 150000 is shown as 150,000 while you type
  function commas(i) { i.addEventListener('input', () => { const raw = i.value.replace(/[^\d.]/g, ''), [a, ...b] = raw.split('.'), at = i.value.length - (i.selectionStart || 0); i.value = a.replace(/^0+(?=\d)/, '').replace(/\B(?=(\d{3})+$)/g, ',') + (b.length ? '.' + b.join('').slice(0, 2) : ''); const p = Math.max(0, i.value.length - at); try { i.setSelectionRange(p, p); } catch (e) { } }); }
  const glHome = () => (D().accounts.filter(a => !a.hidden && isSavings(a))[0] || {}).id || '';
  const glAcc = (id) => { const a = Store.account(id); return a ? accName(a) : '🐷 New account: Savings'; };
  function editGoal(g) {
    let emoji = g ? glEmoji(g) : '🎯', by = g ? g.by : ymAdd(5), acc = g ? g.acc : glHome(), busy = false; const was = g ? glSum(g) : null;
    sheet(`<div class="same"><div class="add-top"><button class="add-x" data-a="x" aria-label="Close">✕</button><h3>${g ? 'Edit goal' : 'New goal'}</h3></div><div class="same-mid gl-ed">
      <label class="add-h" for="gl-n">What are you saving for?</label><div class="ce-head"><button class="ce-big" id="gl-e" aria-label="Pick a picture">${esc(emoji)}</button><input class="input ce-name" id="gl-n" value="${esc(g ? glName(g) : '')}" maxlength="40" placeholder="Name, e.g. Phone" autocomplete="off"></div>
      <label class="add-h" for="gl-t">How much?</label><input class="input" id="gl-t" inputmode="decimal" autocomplete="off" placeholder="0" value="${g ? pjM(g.target) : ''}">
      <p class="add-h">By when?</p><div class="chip-row wrap" id="gl-by"></div>
      ${g ? '' : `<label class="add-h" for="gl-b">Already saved <small>optional</small></label><input class="input" id="gl-b" inputmode="decimal" autocomplete="off" placeholder="0">
      <p class="add-h">Where do you keep it?</p><button class="big-row" id="gl-a"></button>`}
      <div class="pj-hero" id="gl-r"></div></div><div class="same-foot"><button class="save-big" data-a="ok">${g ? '✓ Save' : 'Save goal'}</button></div></div>`, { full: true, onMount: (el, close) => {
      const q = (s) => el.querySelector(s), nm = q('#gl-n'), tg = q('#gl-t'), bs = q('#gl-b');
      const have = () => g ? cents(Math.max(0, was.saved - was.put)) : bs ? numIn(bs.value) : 0;
      const calc = () => {
        const t = numIn(tg.value), rest = Math.max(0, t - have()), n = by ? ymLeft(by) : 0, box = q('#gl-r'); box.hidden = !t;
        const [a, b, c] = !rest ? ['You already have it', pjM(t), ''] : n > 0 ? ['Put away every month', pjM(Math.min(rest, glUp(rest / n))), n === 1 ? `Only this month, ${ymName(by)}` : `${n} months, ${FULL[curMonth()[1]]} to ${ymName(by)}`] : by ? ['The date has passed', `${pjM(rest)} to go`, 'Pick a new date'] : ['Still to save', pjM(rest), 'No date. Save when you can'];
        box.innerHTML = `<small>${a}</small><b>${b}</b>${c ? `<small>${c}</small>` : ''}`;
      };
      const dates = () => {
        const l = [[ymAdd(2), '3 months'], [ymAdd(5), '6 months'], [ymAdd(11), '1 year'], ['', 'No date']], own = !l.some(x => x[0] === by);
        q('#gl-by').innerHTML = l.map(([k, t]) => `<button class="chip ${k === by ? 'sel' : ''}" data-by="${k}">${t}</button>`).join('') + `<button class="chip ${own ? 'sel' : ''}" data-by="pick">${own ? ymName(by) : 'Pick a month'}</button>`;
        $$('[data-by]', el).forEach(b => b.onclick = () => {
          const set = (k) => { by = k; dates(); calc(); }; if (b.dataset.by !== 'pick') return set(b.dataset.by);
          pickList('By which month?', `<div class="chip-row wrap">${Array.from({ length: 36 }, (_, i) => ymAdd(i)).map(k => `<button class="chip ${k === by ? 'sel' : ''}" data-pick="${k}">${ymName(k)}</button>`).join('')}</div>`, set);
        });
      };
      const where = () => { const b = q('#gl-a'); if (b) b.innerHTML = `<span>${glAcc(acc)}</span><u>›</u>`; };
      dates(); calc(); where(); commas(tg); tg.addEventListener('input', calc); if (bs) { commas(bs); bs.addEventListener('input', calc); }
      q('#gl-e').onclick = () => pickEmoji(e => { emoji = e; q('#gl-e').textContent = e; });
      if (q('#gl-a')) q('#gl-a').onclick = () => pickAccount('Where do you keep it?', null, (id) => { acc = id === 'turn' ? '' : id; where(); }, glHome() ? '' : '＋ Make a new account called Savings');
      q('[data-a=x]').onclick = close;
      q('[data-a=ok]').onclick = async () => {
        const typed = splitEmoji(nm.value.trim()), name = (typed.emoji ? typed.label : nm.value).trim(), t = numIn(tg.value);
        if (!name) { toast('Give it a name'); return nm.focus(); } if (!t) { toast('How much does it cost?'); return tg.focus(); } if (busy) return; busy = true;
        const full = `${typed.emoji || emoji} ${name}`;
        if (g) { Object.assign(g, { name: full, target: t, by }); await Store.save(); close(); render(); return toast('Saved'); }
        if (!Store.account(acc)) { const gs = D().groups, gr = gs.find(x => /sav/i.test(x.name)) || gs[gs.length - 1], a = { name: 'Savings', groupId: gr && gr.id, hidden: false, person: false, savings: true }; await Store.upsertAccount(a); acc = a.id; }
        const ng = { id: Store.uid(), name: full, target: t, by, acc, base: have(), done: false, created: Date.now() };
        D().goals = [...glAll(), ng]; await Store.save(); close(); toast('Goal saved'); glOpen(ng.id);
      };
      if (!g) setTimeout(() => nm.focus(), 350);
    } });
  }
  // put money in (out = take money out of the goal)
  function glMoney(g, out) {
    const s = glSum(g), usual = localStorage.getItem('lastAcc_transfer'), ok = (id) => { const a = Store.account(id); return a && !a.hidden && !isPerson(a) && id !== g.acc; };
    const keep = Store.account(g.acc), bal = Store.balances(), cand = [usual, ...homeAccs().filter(a => !isSavings(a)).map(a => a.id), ...D().accounts.map(a => a.id)].filter(ok);
    let other = (!out && cand.find(id => (bal[id] || 0) >= Math.max(1, s.due))) || cand[0] || '', busy = false;   // one with enough money in it
    const line = (l, id, tap) => `<${tap ? 'button' : 'div'} class="big-row" ${tap ? 'id="gm-a"' : ''}><span><small>${l}</small>${Store.account(id) ? accName(Store.account(id)) : 'Pick an account'}</span>${Store.account(id) ? `<em>${money(bal[id] || 0, false)}</em>` : ''}${tap ? '<u>›</u>' : ''}</${tap ? 'button' : 'div'}>`;
    if (!keep) return toast('The account of this goal is gone. Pick another one in its settings');
    sheet(`<div class="same"><div class="add-top"><button class="add-x" data-a="x" aria-label="Close">✕</button><h3>${out ? 'Take money out of' : 'Add money to'} ${esc(glName(g))}</h3></div><div class="same-mid gl-ed">
      <div class="gl-amt"><small>${esc(D().settings.currency)}</small><input id="gm-v" inputmode="decimal" autocomplete="off" aria-label="Amount" placeholder="0" value="${out ? '' : pjM(s.due || (s.n > 0 ? Math.min(s.month, s.left) : 0)).replace(/^0$/, '')}"></div>
      <div id="gm-box"></div><div class="pj-c"><h4>${esc(glEmoji(g))} ${esc(glName(g))}</h4><div class="pj-ln"><span>Now</span><b>${pjM(s.saved)}</b></div><div class="pj-ln"><span>After this</span><b id="gm-n"></b></div><span class="gl-bar"><i id="gm-i"></i></span></div>
      <p class="pj-hint">This moves your own money. It does not count as spending.</p>${out ? '' : `<button class="link-btn" id="gm-c">It is already in ${esc(accLabel(keep))}. Only count it</button>`}</div>
      <div class="same-foot"><button class="save-big" data-a="ok"></button></div></div>`, { full: true, onMount: (el, close) => {
      const q = (x) => el.querySelector(x), inp = q('#gm-v'), val = () => numIn(inp.value);
      const calc = () => { const v = val(), a = cents(Math.max(0, s.saved + (out ? -v : v))); q('#gm-n').textContent = `${pjM(a)} of ${pjM(g.target)}`; q('#gm-i').style.width = Math.min(100, a / g.target * 100) + '%'; q('[data-a=ok]').textContent = v ? `✓ Move ${pjM(v)}` : '✓ Move'; };
      const rows = () => { q('#gm-box').innerHTML = out ? line('From', g.acc) + line('To', other, true) : line('From', other, true) + line('To', g.acc); q('#gm-a').onclick = () => pickAccount(out ? 'Where does it go?' : 'Where is it now?', g.acc, (id) => { other = id; rows(); }); };
      const end = async (f) => { const v = val(); if (!v) { toast('Type the amount'); return inp.focus(); } if (out && v > s.saved) return toast(`This goal has only ${pjM(s.saved)}`); if (busy) return; busy = true; await f(v); close(); render(); const now = glSum(g); if (!now.left && s.left) { setTimeout(confetti, 250); toast(`🎉 You reached your goal: ${glName(g)}`); } else toast(out ? 'Money taken out' : 'Saved for your goal ✓'); };
      rows(); calc(); commas(inp); inp.addEventListener('input', calc); q('[data-a=x]').onclick = close;
      q('[data-a=ok]').onclick = () => { if (!other) return toast('Pick an account'); end((v) => Store.upsertTx({ type: 'transfer', amount: v, date: today(), time: Date.now(), accountId: out ? g.acc : other, toAccountId: out ? other : g.acc, note: `Goal: ${glName(g)}`, goal: g.id })); };
      if (q('#gm-c')) q('#gm-c').onclick = () => end(async (v) => { g.base = cents((+g.base || 0) + v); await Store.save(); });
      if (!inp.value) setTimeout(() => inp.focus(), 350);
    } });
  }
  function glMenu(g) {
    sheet(`<div class="sheet-body pj-menu"><h3>${esc(glEmoji(g))} ${esc(glName(g))}</h3>${[['edit', 'pencil', 'Name, amount and date', ''], ['acc', 'landmark', 'Where you keep it', Store.account(g.acc) ? esc(accLabel(Store.account(g.acc))) : 'Pick an account'], ['out', 'undo-2', 'Take money out', 'Back to another account'], ['done', g.done ? 'rotate-ccw' : 'circle-check', g.done ? 'Open it again' : 'Finish goal', g.done ? 'To add more money' : 'You bought it, or you stop saving for it'], ['del', 'trash-2', 'Delete goal', 'Your money and entries stay']]
      .filter(x => !(x[0] === 'out' && (g.done || !glSum(g).saved))).map(([k, i, t, s]) => `<button class="big-row ${k === 'del' ? 'pj-del' : ''}" data-a="${k}"><i class="badge li-b">${IC(i, 20)}</i><span>${t}${s ? `<small>${s}</small>` : ''}</span><u>›</u></button>`).join('')}</div>`, { onMount: (el, close) => {
      const later = (f) => { close(); setTimeout(f, 230); };
      const go = { edit: () => later(() => editGoal(g)), out: () => later(() => glMoney(g, true)),
        // what was moved there stays counted: it becomes "already saved", because the old entries belong to the old account
        acc: () => later(() => pickAccount('Where do you keep it?', g.acc, async (id) => { const v = glSum(g).saved; for (const t of glTxs(g)) { delete t.goal; t.utime = Date.now(); } Object.assign(g, { acc: id, base: v }); await Store.save(); render(); toast('Saved'); })),
        done: async () => { g.done = !g.done; await Store.save(); close(); render(); toast(g.done ? 'Goal finished' : 'Goal is open again'); },
        del: async () => { if (!await UI.confirm(`Delete ${glName(g)}?`, 'Your money stays in your accounts, and your entries stay in the app.', 'Delete', true)) return; for (const t of glTxs(g)) { delete t.goal; t.utime = Date.now(); } D().goals = glAll().filter(x => x !== g); await Store.save(); close(); goPage('goals'); toast('Goal deleted'); } };
      $$('button[data-a]', el).forEach(b => b.onclick = go[b.dataset.a]);
    } });
  }

  // ---------- BUDGET ALERTS: a notification when a budget is nearly used, and one when it is passed ----------
  // kept on this phone: budAl = { on, at: 80, over }, budSeen = { m: '2027-01', c: { category: [level 0-2, budget] } }
  const baGet = () => { const d = { on: true, at: 80, over: true }; try { return Object.assign(d, JSON.parse(localStorage.getItem('budAl') || '{}')); } catch (e) { return d; } };
  const baLevel = (p, a) => p > 1 ? 2 : p >= a.at / 100 ? 1 : 0;
  // quiet = only remember how things are now (the first start, another percent, a changed budget), so nothing old is told
  async function baCheck(quiet) {
    const a = baGet(), [y, m] = curMonth(), key = monthKey(y, m), spent = spentByTop(y, m), out = [], c = {}; let seen = null;
    try { seen = JSON.parse(localStorage.getItem('budSeen')); } catch (e) { }
    if (!seen || !seen.c) quiet = true; const old = !quiet && seen.m === key ? seen.c : {};
    for (const k of budgetCats()) {
      const s = spent.get(k.id) || 0, b = +k.budget, l = baLevel(s / b, a), w = old[k.id] || (seen && seen.c && seen.m === key && !quiet ? [l, b] : [0, b]);   // a new budget starts as it is now
      c[k.id] = [w[1] === b ? Math.max(l, w[0]) : l, b];
      if (!quiet && w[1] === b && l > w[0] && (!w[0] || a.over)) out.push({ k, s, b, l });
    }
    localStorage.setItem('budSeen', JSON.stringify({ m: key, c }));
    if (!a.on || !out.length) return;
    const list = out.length > 3 ? [{ title: `${out.length} budgets need a look`, body: out.map(x => `${budLabel(x.k).n}: ${x.l > 1 ? 'over' : Math.floor(x.s / x.b * 100) + '%'}`).join(', '), id: 9400 }]
      : out.map(x => { const n = budLabel(x.k), t = `${n.e} ${n.n}`; return { id: 9401 + [...x.k.id].reduce((h, ch) => (h * 31 + ch.charCodeAt(0)) % 90, 0), title: x.l > 1 ? `${t} is over budget` : `${t}: ${Math.floor(x.s / x.b * 100)}% used`,
        body: `You spent ${pjM(x.s)} of ${pjM(x.b)}. ` + (x.l > 1 ? `That is ${pjM(cents(x.s - x.b))} over.` : x.s < x.b ? `${pjM(cents(x.b - x.s))} left until ${+mEnd(y, m).slice(8)} ${FULL[+mEnd(y, m).slice(5, 7) - 1]}.` : 'Nothing is left.') }; });
    for (const x of list) if (!await baShow(x)) setTimeout(() => toast(`${x.title}. ${x.body}`), 1600);   // no notifications here: say it in the app
  }
  async function baShow(x) {
    if (Native.on) return Native.notify({ ...x, extra: { bud: 1 } });
    if (!window.Notification || Notification.permission !== 'granted' || !navigator.serviceWorker || !navigator.serviceWorker.controller) return false;
    try { await (await navigator.serviceWorker.ready).showNotification(x.title, { body: x.body, icon: 'icons/icon-192.png', tag: 'bud' + x.id }); return true; } catch (e) { return false; }
  }
  let baT = null; const baSoon = () => { clearTimeout(baT); baT = setTimeout(baCheck, 900); };
  const sw2 = (id, t, s, on) => `<label class="big-row"><span>${t}<small>${s}</small></span><span class="switch"><input type="checkbox" id="${id}" ${on ? 'checked' : ''}><i></i></span></label>`;
  const setPage = (title, paint) => sheet(`<div class="same bp st-p"><div class="add-top"><button class="add-x" data-a="back" aria-label="Back">‹</button><h3>${title}</h3></div><div class="same-mid"></div></div>`, { full: true, onMount: (el, close) => { el.querySelector('[data-a=back]').onclick = () => { close(); render(); }; paint(el.querySelector('.same-mid'), close); } });
  function openBudAlerts() {
    setPage('🔔 Budget alerts', (box, close) => {
      const set = async (v) => { localStorage.setItem('budAl', JSON.stringify({ ...baGet(), ...v })); await baCheck(true); paint(); };
      const paint = () => {
        const a = baGet(), sp = spentByTop(...curMonth()), l = budgetCats().map(c => [c, (sp.get(c.id) || 0) / +c.budget]).sort((p, q) => q[1] - p[1]);
        box.innerHTML = sw2('ba-on', 'Budget alerts', 'A message on your phone when a budget is nearly used', a.on)
          + (a.on ? `<p class="add-h">First alert at</p><div class="st-seg">${[70, 80, 90].map(n => `<button data-at="${n}" class="${n === a.at ? 'on' : ''}">${n}%</button>`).join('')}</div>${sw2('ba-over', 'Also when I go over', 'A second message when a budget is passed', a.over)}` : '')
          + (l.length ? `<div class="pj-c"><h4>Your budgets now</h4>${l.map(([c, p]) => { const n = budLabel(c); return `<div class="pj-ln"><span>${esc(n.e)} ${esc(n.n)}</span><b class="${p > 1 ? 'pj-x' : ''}">${Math.floor(p * 100)}%</b></div>`; }).join('')}</div><p class="pj-hint">The alert comes when you save an entry. You get each alert once a month for each budget.</p>`
            : `<p class="pj-hint">You have no category budgets yet. Make one first, then the alerts can watch it.</p><button class="btn primary block" id="ba-mk">Make a budget</button>`) + '<div id="ba-perm"></div>';
        box.querySelector('#ba-on').onchange = async (e) => { const on = e.target.checked; if (on) await askNotes(); set({ on }); };
        const o = box.querySelector('#ba-over'); if (o) o.onchange = (e) => set({ over: e.target.checked });
        $$('[data-at]', box).forEach(b => b.onclick = () => set({ at: +b.dataset.at }));
        const mk = box.querySelector('#ba-mk'); if (mk) mk.onclick = () => { close(); setTimeout(openBudgetPage, 240); };
        if (a.on) noteState().then(s => { const p = box.querySelector('#ba-perm'); if (s === 'granted' || !p) return;
          p.innerHTML = `<p class="pj-hint"><b>Notifications are off on this ${Native.on ? 'phone' : 'browser'}.</b> Until you turn them on, the alert shows only inside the app.</p>${s === 'unsupported' ? '' : '<button class="btn primary block">Turn on notifications</button>'}`;
          const b = p.querySelector('button'); if (b) b.onclick = async () => { if (await askNotes() !== 'granted' && Native.on) Native.openPhone('notif').catch(() => {}); paint(); }; });
      }; paint();
    });
  }
  const noteState = async () => Native.on ? Native.notifState(false) : window.Notification ? Notification.permission : 'unsupported';
  const askNotes = async () => Native.on ? Native.notifState(true) : window.Notification ? Notification.requestPermission() : 'unsupported';

  // ---------- APP LOCK (Android): the phone's own fingerprint, face or PIN ----------
  // localStorage appLock = minutes away before it locks again ('' = off). The cover goes on whenever you leave, so the recent apps list shows no money
  const lkMin = () => { const v = localStorage.getItem('appLock'); return v === null || v === '' ? null : +v; }, lkOn = () => Native.on && lkMin() !== null;
  const LK = { locked: false, asking: false, left: 0, ended: 0 };
  function lkCover(on) {
    let c = document.getElementById('lock');
    if (on && !c) { c = document.createElement('div'); c.id = 'lock'; c.innerHTML = `<img src="icons/icon-192.png" alt=""><h2>MoneyTalk is locked</h2><p>Your money stays private</p><button class="btn primary">Unlock</button>`; c.querySelector('button').onclick = lkAsk; document.body.append(c); if (document.activeElement) document.activeElement.blur(); }
    if (!on && c) c.remove();
    for (const e of document.body.children) if (e.id !== 'lock' && e.tagName !== 'SCRIPT') e.inert = on;
    if (on) c.classList.toggle('ask', LK.locked);
  }
  async function lkAsk() {
    if (LK.asking) return; LK.asking = true; let r;
    try { r = await Native.unlock('Unlock MoneyTalk'); } catch (e) { r = { ok: false }; }
    LK.asking = false; LK.ended = Date.now();
    if (r.none) { localStorage.removeItem('appLock'); Native.hideRecents(false); toast('Your phone has no screen lock now, so the app lock is off'); }   // never locked out
    if (r.ok || r.none) { LK.locked = false; LK.left = 0; lkCover(false); }
  }
  function lkStart() {
    if (!Native.on) return;
    if (lkOn()) { LK.locked = true; lkCover(true); Native.hideRecents(true); lkAsk(); }
    Native.onPause(() => { if (!lkOn() || LK.asking || LK.locked) return; LK.left = Date.now(); lkCover(true); });
    Native.onResume(() => {
      if (!lkOn() || LK.asking) return;
      if (!LK.locked) { const gone = Date.now() - LK.left; if (!LK.left || (gone >= 0 && gone < lkMin() * 60e3)) { LK.left = 0; return lkCover(false); } LK.locked = true; lkCover(true); }
      if (Date.now() - (LK.ended || 0) > 1500) lkAsk();   // just cancelled: wait for a tap on Unlock
    });
  }
  function openLock() {
    setPage('🔒 App lock', (box) => {
      const paint = () => {
        const on = lkOn(), m = lkMin();
        box.innerHTML = sw2('lk-on', 'Lock MoneyTalk', 'Ask for my fingerprint when the app opens', on)
          + (on ? `<p class="add-h">Lock again</p><div class="st-seg">${[[0, 'Right away'], [1, 'After 1 min'], [5, 'After 5 min']].map(([v, t]) => `<button data-m="${v}" class="${v === m ? 'on' : ''}">${t}</button>`).join('')}</div>` : '')
          + `<p class="pj-hint">It uses the fingerprint, face or PIN you already use to unlock your phone. There is no new PIN to remember.</p><div id="lk-no"></div>`;
        $$('[data-m]', box).forEach(b => b.onclick = () => { localStorage.setItem('appLock', b.dataset.m); paint(); });
        box.querySelector('#lk-on').onchange = async (e) => {   // both ways need your finger, so nobody else can turn it off
          const want = e.target.checked; LK.asking = true; let r; try { r = await Native.unlock(want ? 'Turn on the app lock' : 'Turn off the app lock'); } catch (x) { r = { ok: false }; } LK.asking = false;
          if (r.ok || (r.none && !want)) { if (want) localStorage.setItem('appLock', '1'); else localStorage.removeItem('appLock'); Native.hideRecents(want); toast(want ? 'App lock is on' : 'App lock is off'); }
          paint();
          if (r.none && want) { const n = box.querySelector('#lk-no'); n.innerHTML = '<p class="pj-hint"><b>Your phone has no screen lock.</b> Set a PIN or fingerprint for the phone first, then come back here.</p><button class="btn primary block">Open phone settings</button>'; n.querySelector('button').onclick = () => Native.openPhone('security').catch(() => {}); }
        };
      }; paint();
    });
  }

  // ---------- PROJECTS: profit or loss ----------
  // kind: [picture, name, examples, money out, money in]
  const PJ_KINDS = {
    store: ['🛍️', 'Online store', 'Products, ads, delivery', ['📦 Products', '📣 Ads', '🚚 Delivery', '🎁 Packing', '💻 Store plan', '💳 Payment fees', '↩️ Refunds'], ['🛒 Sales', '💵 Other income']],
    channel: ['🎬', 'YouTube channel', 'AI tools, editing, camera', ['🤖 AI tools', '✂️ Editing apps', '📷 Camera and mic', '🖼️ Thumbnails', '📣 Ads'], ['💰 YouTube payments', '🤝 Sponsors', '🎵 Selling music']],
    biz: ['💼', 'Small business', 'Shop, food, class, service', ['📦 Stock', '🏪 Shop rent', '👥 Wages', '💡 Bills', '🚚 Transport'], ['🛒 Sales', '🛠️ Services']],
    job: ['💻', 'Freelance job', 'Client pay, tools, tax', ['🛠️ Tools', '📶 Internet', '🧾 Tax', '🤝 Helpers'], ['💰 Client payments']],
    rent: ['🔑', 'Something I rent out', 'Vehicle, room, house', ['🔧 Repairs', '⛽ Fuel', '📘 Insurance', '🏦 Loan interest'], ['💰 Rent']],
    invest: ['📈', 'Investment', 'Gold, land, shares, FD', ['🪙 Buying', '💳 Fees', '🧾 Tax'], ['💰 Selling', '🏦 Interest', '💵 Dividends']],
    other: ['📁', 'Other', 'Start with two categories', ['🧾 Costs'], ['💰 Income']],
  };
  const pjCats = (id, type) => D().categories.filter(c => c.pj === id && !c.parentId && !c.deleted && (!type || c.type === type)).sort((a, b) => a.order - b.order);
  const pjTxs = (id) => D().txs.filter(t => pjOf(t) === id);
  const pjWorth = (p) => [...(p.worth || [])].sort((a, b) => b.d.localeCompare(a.d) || (b.at || 0) - (a.at || 0));
  // { inn, out, have, p: profit, n: entries, ask: an investment without "worth today" }
  // money put in or taken out after the last "worth today" moves that number too, so buying more is not a loss
  function pjSum(p, list = pjTxs(p.id)) {
    const t = totals(list), w = pjWorth(p)[0], inv = p.kind === 'invest', r = { inn: t.inc, out: t.exp, n: list.length, have: w ? w.v : 0, when: w ? w.d : '' };
    if (inv && w) for (const x of list) if (x.date >= w.d && (x.created || 0) > (w.at || 0)) { const c = Store.topCategory(x.categoryId); if (c && c.hold) r.have += x.type === 'expense' ? x.amount : -x.amount; }
    r.have = cents(Math.max(0, r.have)); r.ask = inv && !w && r.out > r.inn; if (r.ask) r.have = cents(r.out - r.inn);
    r.p = cents(r.inn - r.out + r.have); return r;
  }
  const pjM = (v) => money(v, false).replace(/\.00$/, '');
  const pjSign = (v) => `${v > 0 ? '+' : v < 0 ? '−' : ''}${pjM(Math.abs(v))}`, pjCls = (v) => v > 0 ? 'pj-g' : v < 0 ? 'pj-x' : '';
  const pjLine = (p, s) => p.kind === 'invest' ? `Paid ${pjM(s.out)}${s.inn ? ` · Got ${pjM(s.inn)}` : ''}${s.ask ? '' : ` · Worth ${pjM(s.have)}`}` : `In ${pjM(s.inn)} · Out ${pjM(s.out)}`;
  function pjRow(p) {
    const s = pjSum(p);
    return `<button class="pj" data-pj="${esc(p.id)}"><span class="pj-e">${esc(pjEmoji(p))}</span><span class="pj-m"><b>${esc(pjName(p))}</b><small>${s.n ? pjLine(p, s) : 'Nothing added yet'}</small></span>
      <span class="pj-r ${s.ask ? '' : pjCls(s.p)}">${s.ask ? '?' : pjSign(s.p)}<small>${s.ask ? 'Add its worth' : !s.n && !s.have ? '' : s.p > 0 ? 'Profit' : s.p < 0 ? 'Loss' : 'Even'}</small></span></button>`;
  }
  function homeProjects() {
    const l = pjActive(); if (!l.length || localStorage.getItem('pjHomeOff') === '1') return '';
    return `<div class="home-lbl">Projects <button id="pj-all">See all</button></div>${l.slice(0, 3).map(pjRow).join('')}`;
  }
  const pjHead = (t, right = '') => `<header class="top pj-top"><button class="icon-btn" id="pj-back" aria-label="Back">${IC('arrow-left', 20)}</button><h1>${t}</h1>${right}</header>`;
  function viewProjects() {
    const act = pjAll().filter(p => !p.done), done = pjAll().filter(p => p.done), sums = act.map(p => pjSum(p)), tot = cents(sums.reduce((s, x) => s + x.p, 0)), n = (f) => sums.filter(x => !x.ask && f(x.p)).length;
    return pjHead('Projects') + (act.length ? `<div class="pj-hero ${tot < 0 ? 'bad' : tot > 0 ? 'good' : ''}"><small>All projects together</small><b>${pjSign(tot)}</b><small>${[n(v => v > 0) && `${n(v => v > 0)} in profit`, n(v => v < 0) && `${n(v => v < 0)} in loss`].filter(Boolean).join(' · ') || 'No profit or loss yet'}</small></div>${act.map(pjRow).join('')}`
      : `<div class="pj-none"><i>📁</i><b>No projects yet</b><small>Make one for a shop, a YouTube channel, a job or an investment. Add what you spend and earn, and see the profit or loss.</small></div>`)
      + `<button class="btn primary block" id="pj-new">${IC('plus', 18)} New project</button>
      ${done.length ? `<details class="pj-done"><summary>Finished projects (${done.length})</summary>${done.map(pjRow).join('')}</details>` : ''}
      ${act.length ? `<label class="big-row pj-home"><i class="badge li-b">${IC('house', 20)}</i><span>Show on Home<small>Your first 3 projects</small></span><span class="switch"><input type="checkbox" id="pj-home" ${localStorage.getItem('pjHomeOff') === '1' ? '' : 'checked'}><i></i></span></label>` : ''}`;
  }
  const pjOpen = (id) => { S.pj = id; goPage('pj'); };
  function bindProjects(root) {
    $('#pj-back', root).onclick = pjBack;
    $('#pj-new', root).onclick = () => editProject();
    $$('[data-pj]', root).forEach(b => b.onclick = () => pjOpen(b.dataset.pj));
    const h = $('#pj-home', root); if (h) h.onchange = () => { if (h.checked) localStorage.removeItem('pjHomeOff'); else localStorage.setItem('pjHomeOff', '1'); toast(h.checked ? 'Projects show on Home' : 'Hidden from Home'); };
  }
  function pjBack() {
    if (S.page === 'pj') return goPage('pjs');
    if (S.pjMore) { S.pjMore = false; goPage('home'); S.tab = 'more'; render(); } else goPage('home');
  }
  let pjMonths = false;   // all months are shown
  function viewProject() {
    const p = pjGet(S.pj), list = pjTxs(p.id).sort(sortTx), s = pjSum(p, list), inv = p.kind === 'invest', back = cents(-s.p), ws = pjWorth(p);
    const ln = (a, b, c = '', at = '') => `<${at ? 'button' : 'div'} class="pj-ln ${c}" ${at}><span>${a}</span><b>${b}</b></${at ? 'button' : 'div'}>`, col = (v) => `<span class="${pjCls(v)}">${pjSign(v)}</span>`;
    const pct = s.out ? Math.round(Math.abs(s.p) / s.out * 1000) / 10 : 0;
    const say = s.ask ? ['You have put in', pjM(s.have), 'Add what it is worth today to see profit or loss', ''] : !s.n && !s.have ? ['Profit so far', '0', 'Add the first money in or out', '']
      : s.p < 0 ? [inv ? 'Loss if you sell today' : 'Loss so far', pjSign(s.p), inv ? `${pct}% less than you paid` : `Earn ${pjM(back)} more to get your money back`, 'bad']
      : s.p > 0 ? [inv && s.have ? 'Profit if you sell today' : 'Profit so far', pjSign(s.p), inv && s.out ? `${pct}% more than you paid` : 'You earned back everything you spent', 'good'] : ['Profit so far', '0', 'You have your money back', ''];
    const by = new Map(), ms = new Map();
    for (const t of list) { const c = Store.topCategory(t.categoryId), k = by.get(c.id) || { c, v: 0 }; k.v += t.amount; by.set(c.id, k); const [y, m] = monthOfDate(t.date), mk = monthKey(y, m), e = ms.get(mk) || { y, m, v: 0 }; e.v += t.type === 'income' ? t.amount : -t.amount; ms.set(mk, e); }
    const part = (type) => [...by.values()].filter(x => x.c.type === type).sort((a, b) => b.v - a.v).map(x => ln(esc(catLabel(x.c.id, true)), pjM(x.v), '', `data-pjc="${esc(x.c.id)}"`)).join('');
    const months = [...ms].sort((a, b) => b[0].localeCompare(a[0])).map(x => x[1]), shown = pjMonths ? months : months.slice(0, 6), outs = part('expense'), ins = part('income');
    return pjHead(`${esc(pjEmoji(p))} ${esc(pjName(p))}`, `<button class="icon-btn" id="pj-menu" aria-label="Project settings">${IC('settings', 20)}</button>`) + `
      <div class="pj-hero ${say[3]}"><small>${say[0]}</small><b>${say[1]}</b>${say[2] ? `<small>${say[2]}</small>` : ''}<div class="pj-io">${inv ? `<span>You paid<b>${pjM(s.out)}</b></span>${s.inn ? `<span>You got<b>${pjM(s.inn)}</b></span>` : ''}<span>Worth today<b>${s.ask ? '?' : pjM(s.have)}</b></span>` : `<span>Money in<b>${pjM(s.inn)}</b></span><span>Money out<b>${pjM(s.out)}</b></span>`}</div></div>
      ${p.done ? '<p class="muted small center">This project is finished. Open it again in its settings to add more.</p>' : `<div class="pj-two">${inv ? `<button data-a="worth">${s.ask ? 'Add worth today' : 'Update worth'}</button><button data-a="sold">I sold some</button>` : ''}<button data-a="in">${IC('plus', 16)} Money in</button><button data-a="out">− Money out</button></div>`}
      ${s.have && !s.ask ? `<div class="pj-c"><h4>How this is counted</h4>${ln('Money in', pjM(s.inn))}${ln('Money out', '−' + pjM(s.out))}${ln(`What you still have${s.when ? ` <small>${dm(s.when)}</small>` : ''}`, '+' + pjM(s.have), '', p.done ? '' : 'data-a="worth"')}${ln(s.p < 0 ? 'Loss' : 'Profit', col(s.p), 'tot')}</div>` : ''}
      ${months.length ? `<div class="pj-c"><h4>Month by month</h4>${shown.map(x => ln(`${FULL[x.m]}${x.y === new Date().getFullYear() ? '' : ' ' + x.y}`, inv ? pjSign(x.v) : col(x.v))).join('')}${months.length > shown.length ? '<button class="link-btn" id="pj-mm">Show all months</button>' : ''}</div>` : ''}
      ${outs ? `<div class="pj-c"><h4>Where the money went</h4>${outs}</div>` : ''}${ins ? `<div class="pj-c"><h4>Where the money came from</h4>${ins}</div>` : ''}
      ${ws.length > 1 ? `<div class="pj-c"><h4>Worth over time</h4>${ws.slice(0, 12).map(w => ln(`${dm(w.d)} ${w.d.slice(0, 4)}`, pjM(w.v))).join('')}</div>` : ''}
      ${!inv && !s.have && !p.done && s.n ? `<button class="pj-hint" data-a="worth">${['store', 'biz'].includes(p.kind) ? 'Products not sold yet?' : 'Something you could still sell?'} <b>Add what it is worth ›</b></button>` : ''}
      ${list.length ? `<div class="home-lbl">Latest <button id="pj-list">See all ${list.length}</button></div><section class="day">${list.slice(0, 5).map(t => txRow(t)).join('')}</section>` : `<button class="pj-hint" id="pj-old">Did you already add some of this money to the app? <b>Put old entries in ›</b></button>`}`;
  }
  function bindProject(root) {
    const p = pjGet(S.pj), on = (q, f) => { const b = $(q, root); if (b) b.onclick = f; }, all = (cat) => { const c = cat && Store.category(cat); goPage('list'); Object.assign(F, { types: c ? [c.type] : [], cats: c ? [c.id] : [], pjs: [p.id], period: 'all' }); render(); };
    on('#pj-back', pjBack); on('#pj-menu', () => pjMenu(p)); on('#pj-mm', () => { pjMonths = true; render(); }); on('#pj-list', () => all()); on('#pj-old', () => pjOld(p));
    $$('[data-pjc]', root).forEach(b => b.onclick = () => all(b.dataset.pjc));
    const go = { in: () => openEditor(null, null, null, null, 'income', p.id), out: () => openEditor(null, null, null, null, 'expense', p.id), worth: () => pjWorthSheet(p), sold: () => pjSold(p) };
    $$('[data-a]', root).forEach(b => b.onclick = go[b.dataset.a]);
    bindTxRows(root);
  }
  const pjNum = (v) => { const n = parseFloat(String(v).replace(/,/g, '')); return n >= 0 ? cents(n) : null; };
  const pjSetWorth = (p, v, d = today()) => { p.worth = [...(p.worth || []).filter(w => w.d !== d), { d, v, at: Date.now() }]; };
  function pjWorthSheet(p) {
    const s = pjSum(p), inv = p.kind === 'invest';
    sheet(`<div class="sheet-body"><h3>${inv ? `What is it worth today?` : 'What do you still have?'}</h3><p class="muted small">${inv ? `Type what you would get if you sold all of ${esc(pjName(p))} today.` : 'Products or things you could still sell. Type about what they are worth today.'}</p>
      <div class="fee-row"><span class="cur">${esc(D().settings.currency)}</span><input class="input" id="pw-in" inputmode="decimal" autocomplete="off" placeholder="0" value="${s.have && !s.ask ? s.have : ''}"></div>
      ${s.when ? `<p class="muted small">Last time: ${pjM(pjWorth(p)[0].v)} on ${dm(s.when)}</p>` : ''}
      <button class="btn primary block" data-a="ok">Save</button>${s.when ? '<button class="link-btn" data-a="no">Remove the last one</button>' : ''}</div>`, { onMount: (el, close) => {
      const inp = el.querySelector('#pw-in'); setTimeout(() => inp.focus(), 300);
      const ok = async () => { const v = pjNum(inp.value); if (v == null) return toast('Enter an amount'); pjSetWorth(p, v); await Store.save(); close(); render(); toast('Saved'); };
      el.querySelector('[data-a=ok]').onclick = ok; inp.onkeydown = (e) => { if (e.key === 'Enter') ok(); };
      const no = el.querySelector('[data-a=no]'); if (no) no.onclick = async () => { const w = pjWorth(p)[0]; p.worth = p.worth.filter(x => x !== w); await Store.save(); close(); render(); toast('Removed'); };
    } });
  }
  function pjSold(p) {
    let acc = usualAcc('income') || (D().accounts.find(a => !a.hidden) || {}).id, day = today(), busy = false;
    sheet(`<div class="sheet-body pj-sold"><h3>I sold some</h3><label class="lbl">How much did you get?</label><div class="fee-row"><span class="cur">${esc(D().settings.currency)}</span><input class="input" id="ps-amt" inputmode="decimal" autocomplete="off" placeholder="0"></div>
      <label class="lbl">What is the rest worth now?</label><div class="fee-row"><span class="cur">${esc(D().settings.currency)}</span><input class="input" id="ps-rest" inputmode="decimal" autocomplete="off" placeholder="0 if you sold everything"></div>
      <div id="ps-box"></div><button class="save-big" data-a="ok">✓ Save</button></div>`, { onMount: (el, close) => {
      const box = el.querySelector('#ps-box'), paint = () => {
        const a = Store.account(acc); box.innerHTML = `<button class="big-row" data-a="acc">${a ? accBadge(a) : '<i class="badge emoji">👛</i>'}<span><small>Into account</small>${a ? esc(accLabel(a)) : 'Pick the account'}</span><u>›</u></button><button class="big-row" data-a="day"><i class="badge li-b">${IC('calendar', 20)}</i><span><small>Date</small>${esc(dayLabel(day))}</span><u>›</u></button>`;
        box.querySelector('[data-a=acc]').onclick = () => chooseAccount('Into which account?', { cur: acc, type: 'income' }, (id) => { acc = id; paint(); });
        box.querySelector('[data-a=day]').onclick = () => chooseDay(day, (d) => { day = d; paint(); });
      }; paint();
      el.querySelector('[data-a=ok]').onclick = async () => {
        const v = pjNum(el.querySelector('#ps-amt').value), raw = el.querySelector('#ps-rest').value.trim(), rest = raw ? pjNum(raw) : 0;
        if (!(v > 0)) return toast('Enter how much you got'); if (rest == null) return toast('Enter what the rest is worth'); if (!Store.account(acc)) return toast('Choose an account'); if (busy) return; busy = true;
        let c = pjCats(p.id, 'income').find(x => x.hold) || pjCats(p.id, 'income')[0];
        if (!c) { await Store.upsertCategory({ name: '💰 Selling', type: 'income', parentId: null, pj: p.id, hold: true }); c = D().categories[D().categories.length - 1]; }
        await Store.upsertTx({ type: 'income', amount: v, date: day, accountId: acc, categoryId: c.id, note: '', time: Date.now() });
        await new Promise(r => setTimeout(r, 2)); pjSetWorth(p, rest); await Store.save(); close(); render(); toast('Saved');
      };
    } });
  }
  // a picture for the project
  function pickEmoji(onPick) {
    sheet(`<div class="sheet-body ce-sheet"><h3>Pick a picture</h3><input class="input" id="pe-in" maxlength="8" placeholder="Or type any emoji"><div class="ce-grid">${EMOJI_SETS.map(([t, l]) => `<div class="ce-sec">${t}</div>${l.split(' ').map(e => `<button class="ce-e" data-e="${e}">${e}</button>`).join('')}`).join('')}</div></div>`, { full: true, onMount: (el, close) => {
      $$('[data-e]', el).forEach(b => b.onclick = () => { close(); onPick(b.dataset.e); });
      const t = el.querySelector('#pe-in'); t.oninput = () => { const e = splitEmoji(t.value + ' x').emoji; if (e) { close(); onPick(e); } };
    } });
  }
  const pjCount = (on) => `<label class="big-row pj-count"><i class="badge li-b">${IC('calendar-check', 20)}</i><span>Count in my month<small>${on ? 'On: this money is in your own monthly income, spending and budgets' : 'Off: this money stays out of your own monthly spending and budgets'}</small></span><span class="switch"><input type="checkbox" data-count ${on ? 'checked' : ''}><i></i></span></label>`;
  // make a project, or change its name, picture and "Count in my month"
  function editProject(p) {
    let kind = 'store', emoji = p ? pjEmoji(p) : '', name = p ? pjName(p) : '', count = !!(p && p.count), off = new Set(), busy = false;
    sheet(`<div class="same"><div class="add-top"><button class="add-x" data-a="x" aria-label="Close">✕</button><h3>${p ? 'Edit project' : 'New project'}</h3></div><div class="same-mid pj-ed">
      <div class="ce-head"><button class="ce-big" id="pn-e" aria-label="Pick a picture"></button><input class="input ce-name" id="pn-n" value="${esc(name)}" maxlength="40" autocomplete="off"></div>
      <div id="pn-box"></div></div><div class="same-foot"><button class="save-big" data-a="ok">${p ? '✓ Save' : 'Create project'}</button></div></div>`, { full: true, onMount: (el, close) => {
      const box = el.querySelector('#pn-box'), inp = el.querySelector('#pn-n'), big = el.querySelector('#pn-e');
      const paint = () => {
        const k = PJ_KINDS[kind]; big.textContent = emoji || k[0]; inp.placeholder = 'Name, e.g. ' + ({ store: 'My online store', channel: 'My YouTube channel', biz: 'My shop', job: 'Website for a client', rent: 'Van for rent', invest: 'Gold coins', other: 'My project' })[kind];
        const chips = (i) => k[i].map(n => `<button class="chip ${off.has(n) ? '' : 'sel'}" data-c="${esc(n)}">${esc(n)}</button>`).join('');
        box.innerHTML = (p ? '' : `<p class="add-h">What is it?</p><div class="pj-kinds">${Object.entries(PJ_KINDS).map(([id, x]) => `<button data-k="${id}" class="${id === kind ? 'on' : ''}"><b>${x[0]} ${x[1]}</b><small>${x[2]}</small></button>`).join('')}</div>
          <p class="add-h">Ready-made categories <small>tap one to leave it out</small></p><div class="pj-c"><h4>Money out</h4><div class="chip-row wrap">${chips(3)}</div><h4>Money in</h4><div class="chip-row wrap">${chips(4)}</div><p class="muted small">You can rename, add or remove them any time.</p></div>`) + pjCount(count);
        $$('[data-k]', box).forEach(b => b.onclick = () => { kind = b.dataset.k; off = new Set(); paint(); });
        $$('[data-c]', box).forEach(b => b.onclick = () => { const n = b.dataset.c; if (off.has(n)) off.delete(n); else off.add(n); b.classList.toggle('sel', !off.has(n)); });
        box.querySelector('[data-count]').onchange = (e) => { count = e.target.checked; const sm = box.querySelector('.pj-count'); sm.outerHTML = pjCount(count); paint(); };
      }; paint();
      big.onclick = () => pickEmoji((e) => { emoji = e; big.textContent = e; });
      el.querySelector('[data-a=x]').onclick = close;
      el.querySelector('[data-a=ok]').onclick = async () => {
        const typed = splitEmoji(inp.value.trim()), nm = (typed.emoji ? typed.label : inp.value).trim(); if (!nm) { toast('Give it a name'); inp.focus(); return; } if (busy) return; busy = true;
        const full = `${typed.emoji || emoji || PJ_KINDS[kind][0]} ${nm}`;
        if (p) { Object.assign(p, { name: full, count }); await Store.save(); close(); render(); toast('Saved'); return; }
        const k = PJ_KINDS[kind], d = D(), np = { id: Store.uid(), name: full, kind, count, done: false, worth: [], created: Date.now() }; d.projects = [...pjAll(), np];
        for (const [i, type] of [[3, 'expense'], [4, 'income']]) for (const n of k[i]) if (!off.has(n)) await Store.upsertCategory({ name: n, type, parentId: null, pj: np.id, ...(kind === 'invest' && n === k[i][0] ? { hold: true } : {}) });
        await Store.save(); close(); toast('Project created'); pjOpen(np.id);
      };
      if (!p) setTimeout(() => inp.focus(), 350);
    } });
  }
  function pjMenu(p) {
    sheet(`<div class="sheet-body pj-menu"><h3>${esc(pjEmoji(p))} ${esc(pjName(p))}</h3><div class="pj-cw">${pjCount(!!p.count)}</div>
      ${[['edit', 'pencil', 'Name and picture', ''], ['cats', 'tag', 'Categories', 'Add, rename or remove'], ['old', 'undo-2', 'Put old entries in', 'Entries you already added to the app'], ['done', p.done ? 'rotate-ccw' : 'circle-check', p.done ? 'Open it again' : 'Finish project', p.done ? 'To add more money' : 'Keeps the result, and hides it from the Add screen'], ['del', 'trash-2', 'Delete project', 'Its entries stay as your own entries']]
        .filter(x => !(p.done && x[0] === 'old')).map(([k, i, t, s]) => `<button class="big-row ${k === 'del' ? 'pj-del' : ''}" data-a="${k}"><i class="badge li-b">${IC(i, 20)}</i><span>${t}${s ? `<small>${s}</small>` : ''}</span><u>›</u></button>`).join('')}</div>`, { onMount: (el, close) => {
      const later = (f) => { close(); setTimeout(f, 230); }, wrap = el.querySelector('.pj-cw');
      const sw = () => { wrap.querySelector('[data-count]').onchange = async (e) => { p.count = e.target.checked; await Store.save(); wrap.innerHTML = pjCount(p.count); sw(); render(); toast(p.count ? 'This money is now in your month' : 'This money is now out of your month'); }; }; sw();
      const go = { edit: () => later(() => editProject(p)), cats: () => later(() => pjCatSheet(p)), old: () => later(() => pjOld(p)),
        done: async () => { p.done = !p.done; await Store.save(); close(); render(); toast(p.done ? 'Project finished' : 'Project is open again'); },
        del: async () => {
          const n = pjTxs(p.id).length;
          if (!await UI.confirm(`Delete ${pjName(p)}?`, n ? `Its ${n} entr${n === 1 ? 'y stays' : 'ies stay'} in the app as your own, in a category called ${pjName(p)}, and ${n === 1 ? 'counts' : 'count'} in your months. Your account balances do not change.` : 'It has no entries.', 'Delete', true)) return;
          await pjDelete(p); close(); goPage('pjs'); toast('Project deleted');
        } };
      $$('button[data-a]', el).forEach(b => b.onclick = go[b.dataset.a]);
    } });
  }
  // its entries stay: the used categories go under one normal category with the project's name
  async function pjDelete(p) {
    const d = D(), used = new Set([...d.txs.map(t => t.categoryId), ...(d.subs || []).map(s => s.categoryId)].filter(Boolean)), now = Date.now();
    for (const type of ['expense', 'income']) {
      const mine = d.categories.filter(c => c.pj === p.id && !c.parentId && c.type === type), keep = mine.filter(c => used.has(c.id) || d.categories.some(x => x.parentId === c.id && used.has(x.id)));
      let top = null; if (keep.length) { await Store.upsertCategory({ name: p.name, type, parentId: null }); top = d.categories[d.categories.length - 1]; }
      for (const c of mine) { delete c.pj; delete c.hold; c.utime = now; if (keep.includes(c)) { c.parentId = top.id; for (const x of d.categories) if (x.parentId === c.id) { x.parentId = top.id; x.utime = now; } } else c.deleted = true; }
    }
    d.projects = pjAll().filter(x => x !== p); await Store.save();
  }
  function pjCatSheet(p) {
    sheet(`<div class="sheet-body"><h3>Categories</h3><p class="muted small">Only for ${esc(pjName(p))}. Tap one to change it.</p><div id="pc-box"></div></div>`, { onMount: (el) => {
      const paint = () => {
        el.querySelector('#pc-box').innerHTML = [['expense', 'Money out'], ['income', 'Money in']].map(([type, l]) => `<div class="pj-c"><h4>${l}</h4><div class="chip-row wrap">${pjCats(p.id, type).map(c => `<button class="chip" data-id="${esc(c.id)}">${esc(catLabel(c.id, true))}</button>`).join('')}<button class="chip ghost" data-new="${type}">＋ New</button></div></div>`).join('');
        $$('[data-id]', el).forEach(b => b.onclick = () => editCategory(b.dataset.id, null, Store.category(b.dataset.id).type, () => { paint(); render(); }));
        $$('[data-new]', el).forEach(b => b.onclick = () => editCategory(null, null, b.dataset.new, paint, p.id));
      }; paint();
    } });
  }
  // entries that are already in the app: tick them, then pick one of the project's categories
  function pjOld(p) {
    let type = 'expense', q = '', n = 60; const on = new Set();
    sheet(`<div class="same"><div class="add-top"><button class="add-x" data-a="x" aria-label="Close">✕</button><h3>Put old entries in</h3></div>
      <div class="pj-oh"><div class="seg small"><button data-t="expense">Money out</button><button data-t="income">Money in</button></div><input class="input" id="po-q" placeholder="Search a note, shop or category" autocomplete="off"></div>
      <div class="same-mid pj-old" id="po-box"></div><div class="same-foot"><button class="save-big" data-a="ok"></button></div></div>`, { full: true, onMount: (el, close) => {
      const box = el.querySelector('#po-box'), ok = el.querySelector('[data-a=ok]');
      const btn = () => { ok.textContent = on.size ? `Pick a category for ${on.size}` : 'Tick the entries'; ok.disabled = !on.size; };
      const paint = () => {
        $$('[data-t]', el).forEach(b => b.classList.toggle('on', b.dataset.t === type));
        const k = q.trim().toLowerCase(), l = D().txs.filter(t => t.type === type && !t.feeOf && !t.lost && pjOf(t) !== p.id && (!k || [catLabel(t.categoryId), t.note, t.shop, String(t.amount), (t.tags || []).join(' ')].join(' ').toLowerCase().includes(k))).sort(sortTx);
        box.innerHTML = l.slice(0, n).map(t => { const c = catInfo(t); return `<button class="pj-pick ${on.has(t.id) ? 'on' : ''}" data-id="${esc(t.id)}" role="checkbox" aria-checked="${on.has(t.id)}"><i>${IC('check', 15)}</i><span><b>${esc(t.note || c.sub || c.title)}</b><small>${esc([dm(t.date) + (t.date.slice(0, 4) === today().slice(0, 4) ? '' : ' ' + t.date.slice(0, 4)), Store.category(t.categoryId) ? catLabel(t.categoryId).replace(/^\S+ /, '') : c.title].join(' · '))}</small></span><u>${pjM(t.amount)}</u></button>`; }).join('') + (l.length > n ? '<button class="link-btn" id="po-more">Show more</button>' : '') || '<p class="empty-msg">Nothing here</p>';
        $$('[data-id]', box).forEach(b => b.onclick = () => { const id = b.dataset.id, x = !on.has(id); if (x) on.add(id); else on.delete(id); b.classList.toggle('on', x); b.setAttribute('aria-checked', x); btn(); });
        const m = box.querySelector('#po-more'); if (m) m.onclick = () => { n += 100; paint(); }; btn();
      };
      $$('[data-t]', el).forEach(b => b.onclick = () => { if (type === b.dataset.t) return; type = b.dataset.t; on.clear(); n = 60; paint(); });
      const inp = el.querySelector('#po-q'); inp.oninput = () => { q = inp.value; n = 60; paint(); };
      el.querySelector('[data-a=x]').onclick = close;
      ok.onclick = () => on.size && pickCategory(type, async (id) => {
        if (id === 'turn') return editCategory(null, null, type, () => ok.onclick(), p.id);
        const k = on.size; for (const t of D().txs) if (on.has(t.id)) { t.categoryId = id; delete t.nw; t.utime = Date.now(); }
        await Store.save(); close(); render(); toast(`${k} entr${k === 1 ? 'y' : 'ies'} put in ${pjName(p)}`);
      }, '＋ New category', null, { pj: p.id });
      paint();
    } });
  }
  // the switch in More
  async function pjSwitch(on) {
    D().settings.projects = on; await Store.save(); render();
    toast(on ? 'Projects are on' : pjAll().length ? 'Projects are hidden. Nothing is deleted' : 'Projects are off');
    if (on && !pjAll().length) { S.pjMore = true; goPage('pjs'); }
  }
  // which project on the Add screen
  function pickProject(cur, onPick) {
    const l = pjAll().filter(p => pjActive().includes(p) || p.id === cur), r = (id, i, t, s) => `<button class="big-row ${id === (cur || '') ? 'on' : ''}" data-pick="${esc(id)}"><i class="badge emoji">${i}</i><span>${esc(t)}${s ? `<small>${s}</small>` : ''}</span>${id === (cur || '') ? '<u>✓</u>' : ''}</button>`;
    sheet(`<div class="sheet-body"><h3>Which project?</h3>${r('', '👛', 'None', 'Your own money')}${l.map(p => r(p.id, esc(pjEmoji(p)), pjName(p), PJ_KINDS[p.kind] ? PJ_KINDS[p.kind][1] : '')).join('')}</div>`, { onMount: (el, close) => { $$('[data-pick]', el).forEach(b => b.onclick = () => { close(); onPick(b.dataset.pick || null); }); } });
  }

  // ---------- TRANSACTION EDITOR ----------
  // where bank charges go; made once if there is none
  async function feeCategory() {
    const ex = D().categories.filter(c => c.type === 'expense' && !c.deleted && !c.pj);
    const c = ex.find(c => /bank\s*fee|transfer\s*fee/i.test(c.name)) || ex.find(c => /\bfees?\b|fines/i.test(c.name));
    if (c) return c;
    await Store.upsertCategory({ name: '💸 Transfer fee', type: 'expense', parentId: null });
    return D().categories[D().categories.length - 1];
  }
  // the categories you use most; the ones for this kind of day and this time come first
  function usualCats(type, n, pj = null) {
    const since = isoDate(new Date(Date.now() - 120 * 864e5)), now = new Date(), weekend = (x) => x.getDay() % 6 === 0, score = new Map();
    const live = (c) => !!c && !c.deleted && (Store.topCategory(c.id).pj || null) === pj && (!c.parentId || live(Store.category(c.parentId)));
    for (const t of D().txs) {
      if (t.type !== type || t.feeOf || !t.categoryId || t.date < since) continue;
      const hm = hmOf(t), near = hm && Math.abs(+hm.slice(0, 2) - now.getHours()) <= 2;
      score.set(t.categoryId, (score.get(t.categoryId) || 0) + 1 + (weekend(parseDate(t.date)) === weekend(now) ? 1 : 0) + (near ? 2 : 0));
    }
    const l = [...score].sort((a, b) => b[1] - a[1]).map(x => x[0]).filter(id => live(Store.category(id)));
    const tops = D().categories.filter(c => c.type === type && !c.parentId && !c.deleted && (c.pj || null) === pj).sort((a, b) => a.order - b.order);
    for (const c of tops) if (!l.some(id => Store.topCategory(id).id === c.id)) l.push(c.id);
    return l.slice(0, n);
  }
  // pick an account from big rows. o: { cur, skip, ids: these first, type }
  // a menu row's icon: a line icon in a soft tile
  const menuIc = (k, cls = '') => `<span class="ico menu-ic li-tile ${cls}">${IC(k, 20)}</span>`;
  function chooseAccount(title, o, onPick) {
    const d = D(), last = o.type === 'transfer' ? localStorage.getItem('lastAcc_transfer') : usualAcc(o.type), n = new Map(), since = isoDate(new Date(Date.now() - 120 * 864e5));
    for (const t of d.txs) if (t.date >= since) { const id = o.to ? t.toAccountId : t.type === o.type && t.accountId; if (id) n.set(id, (n.get(id) || 0) + 1); }
    const grp = (a) => d.groups.find(g => g.id === a.groupId) || {}, rank = (a) => (o.ids && !o.ids.includes(a.id) ? 2 : 0) + (o.type !== 'transfer' && accLook(a).who ? 1 : 0);   // people go last for spending
    const accs = d.accounts.filter(a => (!a.hidden || a.id === o.cur) && a.id !== o.skip).sort((a, b) => rank(a) - rank(b) || (!o.to && (b.id === last) - (a.id === last)) || (n.get(b.id) || 0) - (n.get(a.id) || 0) || (grp(a).order || 0) - (grp(b).order || 0) || a.order - b.order);
    sheet(`<div class="sheet-body"><h3>${esc(title)}</h3>${accs.map(a => `<button class="big-row ${a.id === o.cur ? 'on' : ''}" data-pick="${esc(a.id)}">${accBadge(a)}<span>${esc(splitEmoji(a.name).emoji ? splitEmoji(a.name).label : a.name)}<small>${[accTail(a) || esc(isPerson(a) ? 'person' : grp(a).name || ''), !o.to && a.id === last ? (o.type === 'transfer' ? 'used last time' : 'used most') : ''].filter(Boolean).join(' · ')}</small></span>${a.id === o.cur ? '<u>✓</u>' : ''}</button>`).join('') || '<p class="empty-msg">No accounts yet.</p>'}</div>`, { onMount: (el, close) => {
      $$('[data-pick]', el).forEach(b => b.onclick = () => { close(); onPick(b.dataset.pick); });
      const nb = document.createElement('button'); nb.className = 'big-row acc-new'; nb.innerHTML = `<i class="badge">${IC('plus', 20)}</i><span>New account<small>${o.newName ? `Add “${esc(o.newName)}”` : 'Not in the list? Add it here'}</small></span>`;
      el.querySelector('.sheet-body').appendChild(nb); nb.onclick = () => { close(); setTimeout(() => quickAccount(o.newName || '', onPick, o.person), 230); };
    } });
  }
  // Today, Yesterday or any day
  function chooseDay(cur, onPick) {
    const t = today(), yst = isoDate(new Date(parseDate(t).getTime() - 432e5)), short = (s) => { const d = parseDate(s); return `${UI.DAYS[d.getDay()]}, ${d.getDate()} ${UI.MONTHS[d.getMonth()]}`; };
    let y = +cur.slice(0, 4), m = +cur.slice(5, 7) - 1;
    sheet('<div class="sheet-body day-sheet"></div>', { onMount: (el, close) => {
      const box = el.querySelector('.day-sheet'), paint = () => {
        const first = new Date(y, m, 1).getDay(), days = new Date(y, m + 1, 0).getDate(), key = (d) => `${y}-${pad(m + 1)}-${pad(d)}`;
        box.innerHTML = `<h3>Which day?</h3><div class="day-two"><button data-day="${t}" class="${cur === t ? 'on' : ''}">Today<small>${short(t)}</small></button><button data-day="${yst}" class="${cur === yst ? 'on' : ''}">Yesterday<small>${short(yst)}</small></button></div>
          <div class="day-m"><button data-mv="-1" aria-label="Month before">‹</button><b>${MONTH_FULL[m]} ${y}</b><button data-mv="1" aria-label="Next month">›</button></div>
          <div class="day-cal">${UI.DAYS.map(x => `<i>${x[0]}</i>`).join('')}${'<span></span>'.repeat(first)}${Array.from({ length: days }, (_, i) => key(i + 1)).map((k, i) => `<button data-day="${k}" class="${k === cur ? 'on' : ''} ${k === t ? 'now' : ''} ${k > t ? 'later' : ''}">${i + 1}</button>`).join('')}</div>`;
        $$('[data-day]', box).forEach(b => b.onclick = () => { close(); onPick(b.dataset.day); });
        $$('[data-mv]', box).forEach(b => b.onclick = () => { const n = new Date(y, m + +b.dataset.mv, 1); y = n.getFullYear(); m = n.getMonth(); paint(); });
      };
      paint();
    } });
  }

  // ---------- SAY IT: one sentence (Sinhala, Singlish or English) → many entries ----------
  // words → what kind of spending, tested against your own category names
  const VOICE_KINDS = [
    [/^(කෑම|කෑව|බත්|ලන්ච්|ඩිනර්|බ්‍රේක්ෆස්ට්|කොත්තු|රොටී|රොටි|ආප්ප|බනිස්|තේ|කෝපි|කොපි|lunch|dinner|breakfast|kema|kæma|bath|food|meal|coffee|tea)/i, /\b(eat|food|meal|lunch|dining|restaurant)/],
    [/^(බස්|බස්සෙ|කෝච්චි|කොච්චි|ට්‍රේන්|bus|train)/i, /\b(bus|train|transport|travel)\b/],
    [/^(ටැක්සි|ටුක්|ත්‍රීවීල්|ත්‍රීරෝද|පික්මී|උබර්|taxi|tuk|pickme|uber|cab|three)/i, /\b(taxi|ride|transport|travel)/],
    [/^(පෙට්‍රල්|පෙට්රල්|ඉන්ධන|ඩීසල්|ඔයිල්|petrol|fuel|diesel)/i, /\b(fuel|petrol|vehicle)/],
    [/^(රීලෝඩ්|රිලෝඩ්|ඩේටා|reload|data)/i, /\b(reload|mobile|phone|data|communication)/],
    [/^(gift|තෑගි|තෑග්ග|ගිෆ්ට්|present)/i, /\b(gifts?)\b/],
    [/^(බඩු|එළවළු|එළවලු|එලවලු|සහල්|හාල්|පාන්|පිටි|කිරි|සුපර්|groceries|grocery|supermarket|keells|cargills|arpico|vegetables)/i, /\b(grocer|supermarket|vegetable)/],
    [/^(ගෙදර|home)/i, /\b(home|house|household)\b/],
    [/^(අම්ම|තාත්ත|අප්පච්චි|අක්ක|අයිය|මල්ලි|නංගි|පවුල|amma|ammi|thaththa|appachchi|family)/i, /\b(family|parent|amma|appach)/],
    [/^(බෙහෙත්|ඖෂධ|ෆාමසි|ඕසුසල|medicine|pharmacy|tablets?)/i, /\b(medic|pharm)/],
    [/^(දොස්තර|ඩොක්ටර්|ඉස්පිරිතාල|රෝහල|චැනල්|doctor|hospital|channel)/i, /\b(hospital|doctor|channel)/],
    [/^(බෙහෙත්|ඖෂධ|ෆාමසි|දොස්තර|ඩොක්ටර්|ඉස්පිරිතාල|රෝහල|චැනල්|medicine|pharmacy|doctor|hospital|channel)/i, /\b(health)/],
    [/^(කරන්ට්|ලයිට්|විදුලි|වතුර|ගෑස්|බිල|current|light|electric|water|gas|bill)/i, /\b(util|electric|water|bill)/],
    [/^(වයිෆයි|ඉන්ටර්නෙට්|රවුටර්|wifi|internet|router)/i, /\b(internet|wifi|broadband)/],
    [/^(ඇඳුම්|ඇදුම්|කමිස|සපත්තු|ෂූස්|clothes|shirt|shoes|dress)/i, /\b(cloth|shopping|apparel)/],
    [/^(කුලිය|කුලී|බෝඩිම|rent|boarding)/i, /\b(rent|boarding|house)\b/],
    [/^(ජිම්|gym)/i, /\b(gym)\b/],
    [/^(යාලු|යාළු|friend)/i, /\b(friend)/],
    [/^(ෆිල්ම්|චිත්‍රපට|ට්‍රිප්|ගමන|film|movie|trip|party)/i, /\b(entertain|fun|movie|trip|travel)/],
    [/^(ඩිලිවරි|delivery|ubereats)/i, /\b(deliver)/],
    [/^(හෝටල්|රෙස්ටුරන්ට්|කේඑෆ්සී|පීසා|hotel|restaurant|kfc|pizza|burger)/i, /\b(eat|restaurant|dining)/],
    [/^(ඔෆිස්|කාර්යාල|office|work)/i, /\b(office|work)/],
    [/^(ලොතරැ|ලොතරි|lottery)/i, /\b(lottery)/],
    [/^(බල්ල|පූස|dog|cat|pet)/i, /\b(pets?)\b/],
    [/^(පන්ති|ටියුෂන්|පොත්|පොත|class|tuition|book|exam)/i, /\b(educat|class|school|book|tuition)/],
    [/^(පිං|දානෙ|දානය|පන්සල|charity|temple|donation)/i, /\b(charity|donat|temple)/],
    [/^(පඩිය|පඩි|salary|සැලරි)/i, /\b(salary)/],
    [/^(බෝනස්|bonus)/i, /\b(bonus)/],
  ];
  const vKey = (w) => Voice.flat(Voice.roman(w)).slice(0, 5);
  // the best category for one piece: { id } when sure, { ask: [ids] } when it could be a few
  // the project they named: "shopify ads 6500"
  function voiceProject(p) {
    const said = p.words.map(w => Voice.flat(Voice.roman(w)));
    for (const x of pjActive()) { const ws = pjName(x).toLowerCase().split(/[^a-z0-9]+/).filter(w => w.length >= 4 && !['store', 'shop', 'project', 'business', 'channel', 'online', 'investment'].includes(w)).map(Voice.flat); if (said.some(r => r.length >= 4 && ws.some(w => r.startsWith(w)))) return x.id; }
    return null;
  }
  function voiceCategory(p, type) {
    const d = D(), live = (c) => c && !c.deleted;
    const pj = voiceProject(p), cats = d.categories.filter(c => live(c) && (pj ? c.pj === pj : !c.pj) && c.type === type && (!c.parentId || live(Store.category(c.parentId))));
    const label = (c) => splitEmoji(c.name).label.toLowerCase();
    const hits = new Map();   // category id → set of reasons it matched
    const add = (c, why, said) => { if (!hits.has(c.id)) hits.set(c.id, new Map()); hits.get(c.id).set(why, said); };
    // 1. what you picked before for these words
    const learnt = d.settings.voiceWords || {}, pts = new Map();
    for (const w of p.words) for (const [id, n] of Object.entries(learnt[vKey(w)] || {})) if (live(Store.category(id)) && pjLive(Store.category(id)) && (!pj || pjOfCat(id) === pj) && Store.category(id).type === type) pts.set(id, (pts.get(id) || 0) + n);
    const known = [...pts.entries()].sort((a, b) => b[1] - a[1]);
    if (!pj && known.length && (known.length === 1 || known[0][1] >= known[1][1] * 2)) return { id: known[0][0] };
    // 2. kinds of spending, and names: "අම්මට" → a category called Amma
    const kinds = VOICE_KINDS.filter(([re]) => p.words.some(w => re.test(w)));
    for (const c of cats) {
      const own = label(c), words = own.split(/[^a-z0-9]+/).filter(w => w.length >= 3 && !['needs', 'wants', 'and', 'the'].includes(w)).map(Voice.flat);
      kinds.forEach(([, re], i) => { const m = re.exec(own); if (m) add(c, 'k' + i, m[0].trim()); });
      for (const w of p.words) { const r = Voice.flat(Voice.roman(w)); if (r.length >= 3 && words.some(x => x.length >= 3 && r.startsWith(x))) add(c, 'n' + x2(r), r); }
    }
    function x2(r) { return r.slice(0, 4); }
    if (!hits.size && pj) { const rule = SHOP_RULES.find(([re]) => re.test(p.words.join(' '))), c = rule && rule.slice(1).map(re => cats.find(x => re.test(label(x)))).find(Boolean); if (c) return { id: c.id }; }
    if (!hits.size && pj) { const l = usualCats(type, 3, pj); return l.length > 1 ? { ask: l } : l.length ? { id: l[0] } : {}; }   // the project is sure, the category is not
    if (!hits.size) return known.length ? { ask: known.slice(0, 3).map(([id]) => id) } : {};
    // a subcategory also counts what its main category matched
    const score = (c) => { const s = new Set((hits.get(c.id) || new Map()).keys()); if (c.parentId) for (const y of (hits.get(c.parentId) || new Map()).keys()) s.add(y); return s.size; };
    const ranked = cats.map(c => [c, score(c)]).filter(([, n]) => n).sort((a, b) => b[1] - a[1]);
    const best = ranked[0][1], top = ranked.filter(([, n]) => n === best).map(([c]) => c);
    const tops = [...new Set(top.map(c => c.parentId || c.id))];
    // a subcategory wins only for what its main category did not match itself ("Groceries" for බඩු, "Amma" for අම්මට)
    // (the same word in both does not count: "Party Food" under "Food" for කෑම; "Medicine" under "Health" does)
    const extra = (c) => { const up = hits.get(c.parentId) || new Map(), pl = label(Store.category(c.parentId) || { name: '' }); return [...(hits.get(c.id) || new Map())].filter(([y, w]) => !up.has(y) || !pl.includes(w)).length; };
    const pick = (topId) => { const subs = cats.filter(c => c.parentId === topId && extra(c)).sort((a, b) => extra(b) - extra(a)); return subs.length && (subs.length === 1 || extra(subs[0]) > extra(subs[1])) ? subs[0].id : usualSub(Store.category(topId)); };
    if (tops.length === 1) return { id: pick(tops[0]) };
    return { ask: tops.slice(0, 3).map(pick) };
  }
  function voiceLearn(items) {
    const st = D().settings, m = st.voiceWords = st.voiceWords || {};
    for (const x of items) if (x.categoryId) for (const w of x.words) { const k = vKey(w); if (k.length < 2) continue; m[k] = m[k] || {}; m[k][x.categoryId] = (m[k][x.categoryId] || 0) + 1; }
    st.voiceLog = [...(st.voiceLog || []), ...items.filter(x => x.categoryId && x.note).map(x => ({ n: x.note, c: x.categoryId }))].slice(-40);
    const ks = Object.keys(m); if (ks.length > 800) for (const k of ks.slice(0, ks.length - 800)) delete m[k];   // keep it small
  }
  // only when you say where it came from: "සම්පත් එකෙන්", "cash වලින්", "from Sampath"
  const voiceAccount = (text) => {
    const t = text.split(/\s+/).filter(Boolean), said = [];
    t.forEach((w, i) => {
      if (/^(එකෙන්|වලින්|කාඩ්එකෙන්)$/.test(t[i + 1] || '')) said.push(w);
      else if (/^from$/i.test(w) && t[i + 1]) said.push(t[i + 1]);
      else { const m = /^(.{2,}?)(එකෙන්|වලින්)$/.exec(w); if (m) said.push(m[1]); }
    });
    if (!said.length) return null;
    const words = said.map(w => Voice.flat(Voice.roman(w))).filter(w => w.length >= 3);
    const accs = D().accounts.filter(a => !a.hidden && !isPerson(a) && !/lend|loan|owe/i.test(a.name));
    if (words.some(w => /^(cash|kesh|kas|sali)/.test(w))) { const c = accs.find(a => /\bcash\b/i.test(a.name)); if (c) return c.id; }
    for (const a of accs) { const n = splitEmoji(a.name).label.toLowerCase().split(/[^a-z0-9]+/).filter(x => x.length >= 3 && !['bank', 'account', 'card', 'savings', 'my'].includes(x)).map(Voice.flat); if (n.some(x => words.some(w => w.startsWith(x) || x.startsWith(w)))) return a.id; }
    return null;
  };
  // ---------- SMART VOICE: Gemini reads the sentence (your own free key, kept only on this phone) ----------
  const GEMINI_MODELS = ['gemini-3.5-flash-lite', 'gemini-3.8-flash', 'gemini-3.1-flash-lite'];
  const GEMINI_KEY_PAGE = 'https://aistudio.google.com/apikey';
  const gemKey = () => localStorage.getItem('geminiKey') || '';
  const gemOn = () => !!gemKey() && localStorage.getItem('geminiOff') !== '1';
  // Gemini is sometimes busy ("overloaded", 503) or a model's free limit is used up (429): wait a moment and try again,
  // then the next model. Only when all fail: an error with .busy, so the screen can show a Retry button
  async function gemCall(key, body, wait = 25000) {
    let last = null, busy = 0, limit = 0;
    const nap = (ms) => new Promise(r => setTimeout(r, ms));
    for (const m of [localStorage.getItem('geminiModel'), ...GEMINI_MODELS].filter((x, i, l) => x && l.indexOf(x) === i)) {
      for (let tries = 0; tries < 2; tries++) {
        const ctl = new AbortController(), timer = setTimeout(() => ctl.abort(), wait);
        let r;
        try { r = await fetch(`https://generativelanguage.googleapis.com/v1beta/models/${m}:generateContent`, { method: 'POST', signal: ctl.signal, headers: { 'content-type': 'application/json', 'x-goog-api-key': key }, body: JSON.stringify(body) }); }
        catch (e) { const er = new Error(navigator.onLine ? 'Gemini did not answer. Try again' : 'No internet'); er.busy = navigator.onLine; throw er; }
        finally { clearTimeout(timer); }
        const j = await r.json().catch(() => ({}));
        if (r.ok) { localStorage.setItem('geminiModel', m); return j; }
        const msg = (j.error && j.error.message) || 'HTTP ' + r.status;
        if (/API_KEY|api key not valid|PERMISSION_DENIED/i.test(JSON.stringify(j.error || {}))) throw new Error('This key does not work. Copy it again from Google AI Studio');
        last = msg;
        if (r.status === 503 || r.status === 500 || r.status === 504) { busy++; if (!tries) { await nap(1500); continue; } break; }   // busy: once more, then the next model
        if (r.status === 429) { limit++; break; }   // each model has its own free limit
        break;   // 404 / 400: a model that is gone, try the next one
      }
    }
    const e = new Error(limit && !busy ? 'Gemini free limit reached for now. Try again in a few minutes' : busy ? 'Gemini is busy right now' : 'Gemini: ' + last);
    e.busy = !!(busy || limit); throw e;
  }
  // what you usually spend on, from your own entries: Gemini forgets everything between uses, so this goes with each request
  // "c12 | Keells ×14, Cargills ×3 | usually 450". Notes and amounts only, never balances
  function gemHabits(cats) {
    const from = isoDate(new Date(Date.now() - 200 * 864e5)), by = new Map();
    for (const t of D().txs) {
      if ((t.type !== 'expense' && t.type !== 'income') || !t.categoryId || t.date < from || t.feeOf || !(t.amount > 0)) continue;
      const i = cats.findIndex(c => c.id === t.categoryId); if (i < 0) continue;
      const e = by.get(i) || { n: 0, amts: [], notes: new Map() }; by.set(i, e);
      e.n++; e.amts.push(t.amount);
      const k = shopOf(t.note).replace(/\s+/g, ' ').trim().slice(0, 24); if (k.length >= 2 && !/^\d+$/.test(k)) e.notes.set(k, (e.notes.get(k) || 0) + 1);
    }
    const mid = (l) => { const s = [...l].sort((a, b) => a - b); return Math.round(s[Math.floor(s.length / 2)]); };
    return [...by.entries()].filter(([, e]) => e.n >= 2).sort((a, b) => b[1].n - a[1].n).slice(0, 70)
      .map(([i, e]) => ({ i, cat: cats[i], n: e.n, usual: mid(e.amts), notes: [...e.notes.entries()].sort((a, b) => b[1] - a[1]).slice(0, 5) }));
  }
  const gemCats = () => { const live = (c) => c && !c.deleted; return D().categories.filter(c => live(c) && pjLive(c) && (!c.parentId || live(Store.category(c.parentId)))); };
  // a project's category is sent with the project's name
  const gemName = (c) => { const p = pjGet(pjOfCat(c.id)); return (p ? `Project ${pjName(p)} > ` : '') + (c.parentId ? splitEmoji(Store.category(c.parentId).name).label + ' > ' : '') + splitEmoji(c.name).label; };
  function gemProfile(cats) {
    return gemHabits(cats).map(h => `c${h.i} | ${h.notes.map(([k, n]) => `${k} ×${n}`).join(', ') || '-'} | usually ${h.usual}`).join('\n');
  }
  // what each voice entry can be. Lending and paying back are transfers with the person's account, never spending or income
  const VKINDS = ['expense', 'income', 'transfer', 'lend', 'borrow', 'paid_back_to_me', 'i_paid_back', 'paid_for_me'];
  // → { heard, list: [raw entries, see vBuild] }. audio = { data (base64), mime } when they talked to the app
  async function gemRead(text, type, audio) {
    const d = D(), cats = gemCats();
    const accs = d.accounts.filter(a => !a.hidden);
    const cName = gemName;
    const log = (d.settings.voiceLog || []).filter(x => Store.category(x.c)).slice(-25), prof = gemProfile(cats);
    const prompt = `You turn what a Sri Lankan person said about their money into entries for their money app. They may speak Sinhala, Singlish (Sinhala written in English letters) or English, often mixed, with no full stops.
Make one entry for each amount of money. Amounts are in rupees: "50ක්", "රුපියල් 500", "පන්සීයක්" (500), "දාහක්" (1000). In Singlish "500k" or "500ක" means 500 rupees (the Sinhala ක්), not 500,000. Only "5k", "1.5k", "දාහ", "thousand" or "lakh" make thousands.
kind, one of:
- expense: money spent or given away for good (shops, food, bills, taxi, a gift to someone).
- income: money earned or received for good. Salary: "පඩිය ආවා", "පඩි වැටුණා", "padi watuna", "padi awa", "salary came". Also bonus, a gift to them.
- transfer: money moved between two of THEIR OWN accounts, like "ComBank එකෙන් cash ගත්තා" (ATM, from ComBank to Cash). Fill accountId (from) and toAccountId (to).
- lend: they lent money to a person ("Nimal ta 3000 ණයට දුන්නා", "lent Nimal 3000").
- borrow: a person lent money to them ("Nimal මට 5000ක් ණයට දුන්නා").
- paid_back_to_me: a person paid back money they owed them ("Kasun 2000 return kala", "Kasun 2000 ආපහු දුන්නා").
- i_paid_back: they paid back money they owed a person ("Kasun ta 500 dunna" after Kasun paid for them, "paid Kasun back").
- paid_for_me: someone else paid for something of theirs, and they will pay that person later. "mama kasun ta 500k denna tiyenawa transport walata, office wage ewa" = Kasun paid 500 for their transport (office), they owe Kasun: kind paid_for_me, person Kasun, the category of what was bought (Transport), note "office".
person: the person's name for lend, borrow, paid_back_to_me, i_paid_back and paid_for_me, in English letters (කසුන් → Kasun). Else "".
accountId: only if they said which of THEIR accounts was used ("cash වලින්", "card එකෙන්", "ComBank එකෙන්", "from Sampath"). For lend and i_paid_back it is where the money left; for income, borrow and paid_back_to_me where it went in. Else "". Never guess.
A shop, app or company (Keells, Cargills, Arpico, Food City, PickMe, Uber, Daraz, Dialog) is NOT an account, even with "එකෙන්": put it in shop. "Keells එකෙන් 2500ක බඩු ගත්තා" = shop "Keells", note "බඩු".
toAccountId: only for transfer: the account the money went to. Only an account whose name they really said. When they send money to a person ("Nimalta 5000 transfer kala"), write the person's name in person, exactly as said, and leave toAccountId "" unless that person's account name clearly matches. Never pick a different person.
accountName and toAccountName: when they name one of their accounts that is NOT in the list below (for example "Sampath eken" and there is no Sampath account), the name as said, in English letters. Else "".
categoryId: for expense, income and paid_for_me, the best id from the list below. Prefer the most specific subcategory (for example a person's name like Amma). "" if none fits or for the other kinds.${pjActive().length ? ' Categories that start with "Project" belong to one project (a business or investment). Use them only when they name that project or clearly talk about it, or when their past entries show it. When they name a project, use only its categories.' : ''}
note: a short note in their own words, without the amount, the shop and filler words like "මේ ඔක්කොම කරේ", "ඇඩ් කරන්න".
daysAgo: 0 today, 1 for ඊයේ (yesterday), 2 for පෙරේදා.
splitWith and friendPays: when a friend pays part of an expense ("Nimal pays half", "Nimal half denawa", "බාගයක් නිමල් දෙනවා"): splitWith = the friend's name, friendPays = the friend's part in rupees (half the amount for half). amount is always the whole bill. Else "" and 0.
pay: when one bill was paid with two of their accounts ("Supermarket 15000, 10000 cash 5000 card"): one {accountId, amount} for each, adding up to the amount. Else [].
question and options: only when you really can't tell what kind of entry it is or which category ("Sunil 5000 දුන්නා" could be a gift, a loan or paid back; "Dialog 1500" could be a bill or a reload): a short simple English question and 2 to 4 options, each with a 1 to 3 word label, its kind and its categoryId. Else question "" and options [].
said: the exact part of the text this entry came from.
Ignore anything that is not an amount of money, such as greetings or "add these".

Categories (id | name | type):
${cats.map(c => `c${cats.indexOf(c)} | ${cName(c)} | ${c.type}`).join('\n')}

Accounts (id | name):
${accs.map((a, i) => `a${i} | ${accLabel(a)}${isWho(a) ? ' (a person)' : ''}`).join('\n')}
${prof ? `\nWhat this person usually spends on, from their past entries (category id | their usual notes or shops ×times | usual amount in rupees). Use it to pick the category they would pick:\n${prof}\n` : ''}
${log.length ? `\nWhat this person chose before in this voice screen (note → category):\n${log.map(x => `${x.n} → c${cats.findIndex(c => c.id === x.c)}`).join('\n')}\n` : ''}
heard: ${audio ? 'write down exactly what they said, in the script they used (Sinhala in Sinhala letters, English in English), with amounts as digits.' : 'copy the text below.'}
${audio ? 'Their voice recording is attached.' : 'Text: ' + text}`;
    const S = (t, extra) => Object.assign({ type: t }, extra || {});
    const opt = S('OBJECT', { properties: { label: S('STRING'), kind: S('STRING', { enum: VKINDS }), categoryId: S('STRING') }, required: ['label', 'kind', 'categoryId'] });
    const j = await gemCall(gemKey(), {
      contents: [{ role: 'user', parts: [{ text: prompt }, ...(audio ? [{ inlineData: { mimeType: audio.mime, data: audio.data } }] : [])] }],
      generationConfig: { temperature: 0, responseMimeType: 'application/json', responseSchema: S('OBJECT', { properties: { heard: S('STRING'), entries: S('ARRAY', { items: S('OBJECT', { properties: {
        amount: S('NUMBER'), kind: S('STRING', { enum: VKINDS }), categoryId: S('STRING'), accountId: S('STRING'), toAccountId: S('STRING'), accountName: S('STRING'), toAccountName: S('STRING'), person: S('STRING'), shop: S('STRING'), note: S('STRING'), daysAgo: S('INTEGER'),
        splitWith: S('STRING'), friendPays: S('NUMBER'), pay: S('ARRAY', { items: S('OBJECT', { properties: { accountId: S('STRING'), amount: S('NUMBER') }, required: ['accountId', 'amount'] }) }),
        question: S('STRING'), options: S('ARRAY', { items: opt }), said: S('STRING') },
        required: ['amount', 'kind', 'categoryId', 'accountId', 'toAccountId', 'accountName', 'toAccountName', 'person', 'shop', 'note', 'daysAgo', 'splitWith', 'friendPays', 'pay', 'question', 'options', 'said'] }) }) }, required: ['heard', 'entries'] }) },
    }, audio ? 60000 : 30000);
    const raw = (((j.candidates || [])[0] || {}).content || {}).parts || [];
    let ans; try { ans = JSON.parse(raw.map(p => p.text || '').join('')); } catch (e) { throw new Error('Gemini gave an answer the app could not read'); }
    const list = Array.isArray(ans) ? ans : ans && ans.entries, heard = String(ans && ans.heard || text || '').trim();
    if (!Array.isArray(list)) throw new Error('Gemini gave an answer the app could not read');
    const pick = (l, id, p) => { const m = new RegExp('^' + p + '(\\d+)$').exec(String(id || '').trim()); return m ? l[+m[1]] : null; };
    const cat = (id, kind) => { const c = pick(cats, id, 'c'), t = kind === 'income' ? 'income' : 'expense'; return c && c.type === t ? c.id : null; };
    const acc = (id) => { const a = pick(accs, id, 'a'); return a ? a.id : null; };
    const kindOf = (k) => VKINDS.includes(k) ? k : 'expense';
    return { heard, list: list.filter(x => +x.amount > 0).map(x => {
      const kind = kindOf(x.kind), amount = Math.round(+x.amount * 100) / 100;
      const pay = (x.pay || []).map(p => ({ accountId: acc(p.accountId), amount: Math.round(+p.amount * 100) / 100 })).filter(p => p.amount > 0);
      const nm = (v) => String(v || '').replace(/\s+/g, ' ').trim().slice(0, 30);
      return { amount, kind, categoryId: cat(x.categoryId, kind), accountId: acc(x.accountId), toAccountId: acc(x.toAccountId), accountName: acc(x.accountId) ? '' : nm(x.accountName), toAccountName: acc(x.toAccountId) ? '' : nm(x.toAccountName), person: String(x.person || '').trim(),
        shop: String(x.shop || '').trim().slice(0, 30), note: String(x.note || '').slice(0, 60), back: Math.max(0, Math.min(60, +x.daysAgo || 0)),
        splitWith: String(x.splitWith || '').trim(), friendPays: Math.max(0, Math.min(amount, +x.friendPays || 0)),
        pay: pay.length > 1 && Math.abs(pay.reduce((s, p) => s + p.amount, 0) - amount) < 0.01 ? pay : [],
        question: String(x.question || '').trim(), options: (x.options || []).filter(o => o && o.label).slice(0, 4).map(o => ({ label: String(o.label).slice(0, 24), kind: kindOf(o.kind), categoryId: cat(o.categoryId, kindOf(o.kind)) })),
        text: String(x.said || x.note || '') };
    }) };
  }
  // the same summary that goes with each Gemini request, in plain words
  function gemSees() {
    const h = gemHabits(gemCats()); if (!h.length) return '';
    const nm = (c) => c.parentId ? catLabel(c.parentId) + ' › ' + splitEmoji(c.name).label : catLabel(c.id);
    const row = (x) => `<li><b>${esc(nm(x.cat))}</b> <span>usually ${money(x.usual, false)} · ${x.n} times</span>${x.notes.length ? `<small>${x.notes.map(([k, n]) => esc(k) + ' ×' + n).join(', ')}</small>` : ''}</li>`;
    return `<details class="gem-sees"><summary>👀 What Gemini sees about your spending <small>${h.length} categories</small></summary>
      <p class="muted small">So it picks the categories you would pick, each voice or typed request also sends this summary of your last 6 months. Never your account balances.</p>
      <ul>${h.slice(0, 20).map(row).join('')}</ul>${h.length > 20 ? `<p class="muted small">…and ${h.length - 20} more categories like these.</p>` : ''}</details>`;
  }
  function openGemini(after) {
    sheet(`<div class="sheet-body gem"></div>`, { full: true, onMount: (el, close) => {
      if (after) el.closest('.sheet-wrap')._onClose = after;
      const box = el.querySelector('.gem');
      const paint = () => {
        const k = gemKey();
        box.innerHTML = `<h3>✨ Smart voice with Gemini</h3>
          <p>When you use <b>🎤 Say it</b> on the ＋ screen, Google's Gemini reads your sentence instead of the app's own word list. It understands Sinhala much better: mixed words, long sentences, people's names and numbers said as words. You still see the tick list and check everything before it is added.</p>
          ${k ? `<div class="gem-state ${gemOn() ? 'on' : ''}"><b>${gemOn() ? '✅ On' : '⏸️ Off'}</b><span>Key ••••${esc(k.slice(-4))} · only on this phone</span></div>
            <div class="seg small gem-seg"><button data-on="1" class="${gemOn() ? 'on' : ''}">Use Gemini</button><button data-on="" class="${gemOn() ? '' : 'on'}">Use the app's reader</button></div>
            <div class="big-row gem-tips"><span><b>💡 Daily tips on Home</b><small>3 short notes about your month, one at a time. Tap the card for the next one.</small></span><button class="chip" id="gm-tips">${localStorage.getItem('geminiTipsOff') === '1' ? 'Off' : 'On'}</button></div>
            <div class="row-btns"><button class="btn" id="gm-test">Test it</button><button class="btn" id="gm-del">Remove key</button></div>`
          : `<div class="gem-state"><b>Not set up yet</b><span>It is free. You need a Google account and about 2 minutes.</span></div>`}
          <h4>How to get your free key</h4>
          <ol class="gem-steps">
            <li><b>Open Google AI Studio</b> with the button below. It opens in your browser.</li>
            <li><b>Sign in</b> with your Google account (the same one as Gmail is fine). The first time, tick the box to accept Google's terms and tap <b>Continue</b>.</li>
            <li>Tap <b>Create API key</b>. If it asks for a project, pick the one it shows, or tap <b>Create project</b> first.</li>
            <li>Your key appears. It is a long code, often starting with <b>AIza</b>. Tap the <b>copy</b> button next to it (📋).</li>
            <li>Come back to MoneyTalk and tap <b>Paste my key</b>, or long-press the box below and choose Paste.</li>
            <li>Tap <b>Save and test</b>. When you see ✅, you're done.</li>
          </ol>
          <a class="btn primary block gem-open" href="${GEMINI_KEY_PAGE}" target="_blank" rel="noopener">🔑 Open Google AI Studio</a>
          <div class="gem-key"><input class="input" id="gm-key" placeholder="Paste your key here (AIza…)" autocomplete="off" autocapitalize="off" spellcheck="false">
            <button class="btn" id="gm-paste">📋 Paste my key</button></div>
          <button class="btn primary block" id="gm-save">Save and test</button>
          ${gemSees()}
          <h4>Good to know</h4>
          <ul class="gem-notes">
            <li><b>Free:</b> the free key is enough for many entries a day. If you reach the limit, the app uses its own reader until the next day.</li>
            <li><b>What is sent:</b> what you said (your typed sentence, or your voice recording when you use <b>Tap and talk</b>), your category, account and project names (with the last digits when you have two at one bank), the notes and categories of your last 25 voice entries, and a short summary of your usual spending from the last 6 months: for each category, the notes or shops you use most and the usual amount. Gemini forgets it after each answer, so this is sent every time. For the <b>daily tips</b>, when your entries change (at most every 15 minutes): how much you spent in each category this month and in the last 3 months, your income this month, what is left to spend, and the notes or shops you used most this month with how much went on each, but no account names. Your account balances are never sent.</li>
            <li><b>✨ Ask:</b> your question (typed, or your voice recording), with your category and account names and the words in your notes (so "picme" finds PickMe and "hair" finds Barber and Shampoo). Never your entries, amounts or balances: the app finds and adds them up itself. Reminder messages are written on your phone.</li>
            <li><b>Privacy:</b> on the free key, Google may read and keep what is sent, to improve its products. Don't say passwords, card numbers or anything private.</li>
            <li><b>Your key stays on this phone.</b> It is not in your backups. Don't share it with anyone. You can delete it any time in Google AI Studio.</li>
            <li>No internet? The app's own reader works without it.</li>
          </ul>`;
        const q = (s) => box.querySelector(s), inp = q('#gm-key');
        q('#gm-paste').onclick = async () => { try { const t = (await navigator.clipboard.readText() || '').trim(); if (!t) return toast('Nothing copied yet'); inp.value = t; toast('Pasted'); } catch (e) { inp.focus(); toast('Long-press the box and choose Paste'); } };
        q('#gm-save').onclick = async () => {
          const v = inp.value.trim().replace(/\s+/g, '');
          if (!v) return toast('Paste your key first');
          if (!/^(AIza|AQ\.)[\w.-]{20,}$/.test(v)) return toast('That does not look like a Gemini key. Copy it again');
          const b = q('#gm-save'); b.disabled = true; b.textContent = 'Testing…';
          try { await gemCall(v, { contents: [{ role: 'user', parts: [{ text: 'Reply with OK' }] }] }); localStorage.setItem('geminiKey', v); localStorage.removeItem('geminiOff'); toast('✅ Gemini is on'); paint(); render(); }
          catch (e) { b.disabled = false; b.textContent = 'Save and test'; toast(e.message); }
        };
        $$('[data-on]', box).forEach(b => b.onclick = () => { if (b.dataset.on) localStorage.removeItem('geminiOff'); else localStorage.setItem('geminiOff', '1'); paint(); render(); });
        const tp = q('#gm-tips'); if (tp) tp.onclick = () => { if (localStorage.getItem('geminiTipsOff') === '1') localStorage.removeItem('geminiTipsOff'); else localStorage.setItem('geminiTipsOff', '1'); paint(); render(); };
        const t = q('#gm-test'); if (t) t.onclick = async () => { t.disabled = true; t.textContent = 'Testing…'; try { await gemCall(gemKey(), { contents: [{ role: 'user', parts: [{ text: 'Reply with OK' }] }] }); toast('✅ It works'); } catch (e) { toast(e.message); } t.disabled = false; t.textContent = 'Test it'; };
        const del = q('#gm-del'); if (del) del.onclick = async () => { if (!await UI.confirm('Remove the key?', 'Say it goes back to the app\'s own reader. You can paste the key again later.', 'Remove', true)) return; localStorage.removeItem('geminiKey'); localStorage.removeItem('geminiOff'); paint(); render(); };
      };
      paint();
    } });
  }
  // ---------- talk to the app: record a WAV for Gemini (no keyboard) ----------
  async function recStart() {
    const stream = await navigator.mediaDevices.getUserMedia({ audio: { channelCount: 1, echoCancellation: true, noiseSuppression: true } });
    const ac = new (window.AudioContext || window.webkitAudioContext)(), src = ac.createMediaStreamSource(stream), node = ac.createScriptProcessor(4096, 1, 1), bufs = [];
    node.onaudioprocess = (e) => bufs.push(new Float32Array(e.inputBuffer.getChannelData(0)));
    src.connect(node); node.connect(ac.destination);
    return {
      started: Date.now(),
      level: () => { const b = bufs[bufs.length - 1]; if (!b) return 0; let m = 0; for (let i = 0; i < b.length; i += 16) m = Math.max(m, Math.abs(b[i])); return m; },
      async stop(keep = true) {
        node.disconnect(); src.disconnect(); stream.getTracks().forEach(t => t.stop()); const rate = ac.sampleRate; await ac.close().catch(() => {});
        if (!keep) return null;
        const all = new Float32Array(bufs.reduce((n, b) => n + b.length, 0)); let o = 0; for (const b of bufs) { all.set(b, o); o += b.length; }
        const R = 16000, n = Math.floor(all.length * R / rate), pcm = new Int16Array(n);
        for (let i = 0; i < n; i++) { const v = Math.max(-1, Math.min(1, all[Math.floor(i * rate / R)])); pcm[i] = v < 0 ? v * 0x8000 : v * 0x7fff; }
        const h = new DataView(new ArrayBuffer(44)), w = (p, s) => [...s].forEach((c, i) => h.setUint8(p + i, c.charCodeAt(0)));
        w(0, 'RIFF'); h.setUint32(4, 36 + pcm.byteLength, true); w(8, 'WAVE'); w(12, 'fmt '); h.setUint32(16, 16, true); h.setUint16(20, 1, true); h.setUint16(22, 1, true);
        h.setUint32(24, R, true); h.setUint32(28, R * 2, true); h.setUint16(32, 2, true); h.setUint16(34, 16, true); w(36, 'data'); h.setUint32(40, pcm.byteLength, true);
        const bytes = new Uint8Array(44 + pcm.byteLength); bytes.set(new Uint8Array(h.buffer), 0); bytes.set(new Uint8Array(pcm.buffer), 44);
        let bin = ''; for (let i = 0; i < bytes.length; i += 0x8000) bin += String.fromCharCode.apply(null, bytes.subarray(i, i + 0x8000));
        return { data: btoa(bin), mime: 'audio/wav', secs: n / R };
      },
    };
  }
  const canRecord = () => !!(navigator.mediaDevices && navigator.mediaDevices.getUserMedia && (window.AudioContext || window.webkitAudioContext));
  const canSpeak = () => !Native.on && !!(window.SpeechRecognition || window.webkitSpeechRecognition);
  // ---------- one voice entry: what Gemini (or the app's own reader) found → a card you can check ----------
  // the person someone talked about: their account in the app, or null (the card offers to make it)
  // a person: marked as one, or an account like "Amma Lending"
  const isWho = (a) => isPerson(a) || (!!a && /\b(lending|lent|borrow\w*|owes?)\b/i.test(a.name));
  // names as said: "nimslta" (a typo of Nimalta) → Nimal. Sinhala endings (ta, ge, gen…) are dropped, small typos are allowed,
  // but the first letter must match, and when two people are equally close nobody is picked (the card asks instead)
  const lev = (a, b) => { const d = Array.from({ length: a.length + 1 }, (_, i) => [i]); for (let j = 1; j <= b.length; j++) d[0][j] = j;
    for (let i = 1; i <= a.length; i++) for (let j = 1; j <= b.length; j++) d[i][j] = Math.min(d[i - 1][j] + 1, d[i][j - 1] + 1, d[i - 1][j - 1] + (a[i - 1] === b[j - 1] ? 0 : 1)); return d[a.length][b.length]; };
  const nameKey = (s) => Voice.flat(Voice.roman(String(s || '')));
  const personName = (a) => nameKey(splitEmoji(a.name).label.replace(/\(.*?\)|\b(lending|lent|loan|borrow\w*|owes?)\b/gi, ''));
  function nameScore(said, nm) {   // 0 = the same … 3 = close enough; -1 = not this one
    if (!said || !nm) return -1; if (said === nm) return 0;
    const forms = [said, ...['tavat', 'ta', 'ge', 'gen', 'gan', 'la', 'va', 't', 'e'].filter(e => said.length - e.length >= 3 && said.endsWith(e)).map(e => said.slice(0, -e.length))];
    if (forms.includes(nm)) return 0;
    if (Math.min(said.length, nm.length) >= 3 && (nm.startsWith(said) || forms.some(f => f.length >= 3 && nm.startsWith(f)))) return 1;
    if (said[0] !== nm[0] || nm.length < 4) return -1;
    const best = Math.min(...forms.map(f => lev(f, nm))); return best <= (nm.length >= 5 ? 2 : 1) ? 1 + best : -1;
  }
  function personAcc(name) {
    const n = nameKey(name); if (n.length < 2) return null;
    const ppl = D().accounts.filter(isWho).map(a => [a, nameScore(n, personName(a))]).filter(([, sc]) => sc >= 0).sort((x, y) => x[1] - y[1] || !!x[0].hidden - !!y[0].hidden);
    if (!ppl.length || (ppl[1] && ppl[1][1] === ppl[0][1] && ppl[0][1] > 0)) return null;
    return ppl[0][0].id;
  }
  // is this person's name in what they said? (Gemini sometimes picks a wrong person for a typo)
  const nameSaid = (text, a) => { const nm = personName(a); return String(text || '').split(/[\s,.;:!?]+/).some(w => nameScore(nameKey(w), nm) >= 0); };
  async function addPerson(name) {
    name = String(name || '').replace(/\s+/g, ' ').trim(); if (!name) return null;
    name = name[0].toUpperCase() + name.slice(1);
    const old = D().accounts.find(a => isPerson(a) && accLabel(a).toLowerCase() === name.toLowerCase()); if (old) return old.id;
    const gs = [...D().groups].sort((x, y) => x.order - y.order), g = gs.find(x => KINDS.person[2].test(x.name)) || gs.find(x => /other/i.test(x.name)) || gs[gs.length - 1];
    const a = { name, groupId: g && g.id, hidden: false, person: true, savings: false }; await Store.upsertAccount(a); return a.id;
  }
  // when you don't say the account: the one you used last time at the same shop; else the one you nearly always use
  // for that category (7 of the last 10); else the account you use most (usually Cash)
  function accGuess(type, shop, note, categoryId) {
    const ok = (id) => { const a = Store.account(id); return a && !a.hidden && !isWho(a); }, key = (s) => shopOf(s).toLowerCase().replace(/\s+/g, ' ').trim();
    const k = key(shop || note), inCat = [];
    for (const t of [...D().txs].sort(sortTx)) {
      if (t.type !== type || t.feeOf || t.splitOf || !ok(t.accountId)) continue;
      if (k.length >= 3 && t.note && key(t.note) === k) return { id: t.accountId, why: shopOf(shop || note) };
      if (categoryId && t.categoryId === categoryId && inCat.length < 10) inCat.push(t.accountId);
    }
    if (inCat.length >= 3) { const n = new Map(); inCat.forEach(id => n.set(id, (n.get(id) || 0) + 1)); const [id, c] = [...n.entries()].sort((a, b) => b[1] - a[1])[0];
      if (c / inCat.length >= 0.7) return { id, why: catLabel(categoryId).replace(/^\S+\s/, '') }; }
    const u = usualAcc(type); return u ? { id: u, why: '', most: true } : null;
  }
  // the account you use most for spending (or income) in the last 30 days; a tie goes to the newest
  function usualAcc(type) {
    const from = isoDate(new Date(Date.now() - 30 * 864e5)), n = new Map(), last = new Map();
    for (const t of D().txs) if (t.type === type && t.date >= from && !t.feeOf && !t.splitOf && t.accountId) {
      const a = Store.account(t.accountId); if (!a || a.hidden || isWho(a)) continue;
      n.set(t.accountId, (n.get(t.accountId) || 0) + 1); const w = t.date + String(t.time || 0).padStart(15, '0'); if (!(last.get(t.accountId) > w)) last.set(t.accountId, w);
    }
    const l = [...n.keys()].sort((a, b) => n.get(b) - n.get(a) || (last.get(b) > last.get(a) ? 1 : -1));
    if (l.length) return l[0];
    const la = localStorage.getItem('lastAcc_' + type), a = Store.account(la); return a && !a.hidden ? la : null;
  }
  // a new account from just a name (said in voice, or typed): its kind guessed from the name
  const kindGuess = (name) => /cash|salli|wallet|purse/i.test(name) ? 'cash' : /card|visa|master|amex/i.test(name) ? 'card' : /sav|fd\b|fixed/i.test(name) ? 'save' : (Sms.bankBadge(name) || /bank/i.test(name)) ? 'bank' : 'other';
  async function addAccNamed(name, kind) {
    name = String(name || '').replace(/\s+/g, ' ').trim(); if (!name) return null;
    name = name[0].toUpperCase() + name.slice(1); kind = kind || kindGuess(name);
    if (kind === 'person') return addPerson(name);
    const old = D().accounts.find(a => !isWho(a) && accLabel(a).toLowerCase() === name.toLowerCase()); if (old) return old.id;
    const gs = [...D().groups].sort((x, y) => x.order - y.order), g = gs.find(x => KINDS[kind][2].test(x.name)) || (/bank|card|save/.test(kind) && (gs.find(x => /bank/i.test(x.name)) || gs.find(x => /account/i.test(x.name)))) || gs[0];
    const a = { name, groupId: g && g.id, hidden: false, kind, savings: kind === 'save', person: false, ...(kind === 'card' ? { logo: 'e:💳' } : kind === 'other' ? { logo: 'e:📦' } : {}) };
    await Store.upsertAccount(a); return a.id;
  }
  // "＋ New account" from any account list: a name and a kind, then it is picked
  function quickAccount(name, onDone, person) {
    let kind = person ? 'person' : kindGuess(name || '');
    sheet(`<div class="sheet-body"><h3>New account</h3><label class="lbl">Name</label><input class="input" id="qa-name" value="${esc(name || '')}" placeholder="e.g. Sampath Bank, Nimal" autocomplete="off">
      <label class="lbl">What kind is it?</label><div class="chip-row wrap" id="qa-kinds">${Object.entries(KINDS).map(([k, [e, l]]) => `<button class="chip ${k === kind ? 'sel' : ''}" data-k="${k}">${e} ${l}</button>`).join('')}</div>
      <p class="muted small">You can add the picture, number and more later in Accounts.</p>
      <div class="row-btns"><button class="btn" data-a="no">Cancel</button><button class="btn primary" data-a="yes">Add</button></div></div>`, { onMount: (el, close) => {
      const inp = el.querySelector('#qa-name');
      $$('[data-k]', el).forEach(b => b.onclick = () => { kind = b.dataset.k; $$('[data-k]', el).forEach(x => x.classList.toggle('sel', x === b)); });
      el.querySelector('[data-a=no]').onclick = close;
      el.querySelector('[data-a=yes]').onclick = async () => { const n = inp.value.trim(); if (!n) return toast('Type a name first'); const id = await addAccNamed(n, kind); close(); toast(`Added ${accLabel(Store.account(id))} to your accounts`); render(); onDone(id); };
      if (!name) setTimeout(() => inp.focus(), 200);
    } });
  }
  // my side of a transfer with a person: the account I used with them last time
  function accWith(pid) {
    const ok = (id) => { const a = Store.account(id); return a && !a.hidden && !isWho(a); };
    for (const t of [...D().txs].sort(sortTx)) if (t.type === 'transfer') { const o = t.toAccountId === pid ? t.accountId : t.accountId === pid ? t.toAccountId : null; if (o && ok(o)) return o; }
    return usualAcc('expense');
  }
  // raw = { amount, kind, categoryId, accountId, toAccountId, person, shop, note, back, splitWith, friendPays, pay, question, options, text, ask, words }
  function vBuild(raw) {
    const r = { ...raw }, dateOf = (back) => isoDate(new Date(Date.now() - (back || 0) * 864e5));
    const words = r.words || (Voice.parse(r.text || '')[0] || { words: String(r.text || '').split(/\s+/) }).words;
    const x = { raw: r, kind: r.kind, amount: r.amount, date: r.date || dateOf(r.back), note: r.note || '', shop: r.shop || '', text: r.text || '', words, nw: null, q: null, who: '', whoId: null, sp: null, pays: [], accHow: '', toHow: '' };
    if (r.question && r.options && r.options.length > 1) x.q = { text: r.question, opts: r.options };
    let K = r.kind; const mine = (said) => said && !isPerson(Store.account(said)) ? said : null;
    if (K === 'transfer') {   // money sent to a person: like lending, with their account
      const to = Store.account(r.toAccountId);
      if (to && (isWho(to) || r.person) && !nameSaid(r.text || '', to) && !(r.person && personAcc(r.person) === to.id)) r.toAccountId = null;   // a person (or account) nobody said
      if (r.person && !(r.toAccountId && !isWho(Store.account(r.toAccountId)))) K = 'send';
      else if (!r.person && r.toAccountId && isWho(Store.account(r.toAccountId))) { r.person = accLabel(Store.account(r.toAccountId)); K = 'send'; }
    }
    if (r.accountName && !r.accountId) x.newAcc = r.accountName;
    if (r.toAccountName && !r.toAccountId && K === 'transfer') x.newTo = r.toAccountName;
    if (['lend', 'borrow', 'paid_back_to_me', 'i_paid_back', 'send'].includes(K)) {
      x.type = 'transfer'; x.who = r.person; x.whoId = personAcc(r.person);
      let my = mine(r.accountId); x.accHow = my ? 'said' : '';
      if (!my && x.whoId) { my = accWith(x.whoId); x.accHow = my ? 'auto' : ''; }
      const out = K === 'lend' || K === 'i_paid_back' || K === 'send';   // money leaves me
      x.mySide = my; x.accountId = out ? my : x.whoId; x.toAccountId = out ? x.whoId : my; x.out = out;
    } else if (K === 'transfer') {
      x.type = 'transfer'; x.accountId = r.accountId; x.toAccountId = r.toAccountId; x.accHow = r.accountId ? 'said' : ''; x.toHow = r.toAccountId ? 'said' : '';
    } else {
      x.type = K === 'income' ? 'income' : 'expense'; x.categoryId = r.categoryId || null; x.ask = r.ask || null;
      if (!x.categoryId && !x.ask && !x.q) { const g = voiceCategory({ words }, x.type); x.categoryId = g.id || null; x.ask = g.ask || null; }
      if (K === 'paid_for_me') { x.who = r.person; x.whoId = personAcc(r.person); if (x.whoId) x.sp = { who: [x.whoId], by: x.whoId, how: 'all', val: {}, pct: {} }; x.accountId = x.whoId; }
      else {
        if (r.pay && r.pay.length > 1) x.pays = r.pay.map(p => ({ ...p, how: p.accountId ? 'said' : '' }));
        x.accountId = mine(r.accountId); x.accHow = x.accountId ? 'said' : '';
        if (!x.accountId && !x.newAcc) { const g = accGuess(x.type, r.shop, r.note, x.categoryId); if (g) { x.accountId = g.id; x.accHow = 'auto'; x.accWhy = g.why; } }   // a said account that is not in the app: ask, never guess
        if (r.splitWith && r.friendPays > 0 && x.type === 'expense') { x.who = r.splitWith; x.whoId = personAcc(r.splitWith); x.split = true; if (x.whoId) x.sp = vHalf(x.whoId, r.amount, r.friendPays); }
      }
    }
    x.on = vReady(x) && !x.q;
    return x;
  }
  // reading a sentence on the phone, without Gemini
  const vLocal = (text, type) => Voice.parse(text).map(p => {
    const t = p.income ? 'income' : (type === 'income' ? 'income' : 'expense'), g = voiceCategory(p, t), said = voiceAccount(p.text || text);
    const shop = SHOPS.find(s => p.words.some(w => Voice.flat(Voice.roman(w)).startsWith(Voice.flat(s[2])) && Voice.flat(s[2]).length >= 3));
    return vBuild({ amount: p.amount, kind: t, categoryId: g.id || null, ask: g.ask || null, accountId: said, back: p.back, note: p.note, shop: shop ? shop[2] : '', text: p.text, words: p.words });
  });
  const vHalf = (id, total, theirs) => Math.abs(theirs * 2 - total) < 0.01 ? { who: [id], by: '', how: 'half', val: {}, pct: {} } : { who: [id], by: '', how: 'amount', val: { [id]: theirs }, pct: {} };
  // everything needed to add it: else the card stays orange
  function vReady(x) {
    if (!(x.amount > 0) || x.q || (x.who && !x.whoId)) return false;
    if (x.type === 'transfer') return !!(Store.account(x.accountId) && Store.account(x.toAccountId) && x.accountId !== x.toAccountId);
    if (!x.categoryId) return false;
    if (x.pays.length) return x.pays.every(p => Store.account(p.accountId));
    return !!(x.sp && x.sp.by ? Store.account(x.sp.by) : Store.account(x.accountId));
  }
  // one card → what is saved: [{ tx, parts }] (parts = a friend's share of a split)
  function vTxs(x, k) {
    const base = { type: x.type, date: x.date, time: Date.now() + k * 5, note: (x.shop && !x.note.includes(x.shop) ? x.shop + (x.note ? ' · ' + x.note : '') : x.note).trim() };
    if (x.type === 'transfer') return [{ tx: { ...base, id: Store.uid(), amount: x.amount, accountId: x.accountId, toAccountId: x.toAccountId } }];
    const nw = x.type === 'expense' ? (x.nw || catNw(x.categoryId)) : null;
    const one = (amount, acc, extra) => ({ ...base, id: Store.uid(), amount, accountId: acc, categoryId: x.categoryId, ...(nw ? { nw } : {}), ...(x.tags && x.tags.length ? { tags: x.tags } : {}), ...(extra || {}) });
    if (x.pays.length > 1) return x.pays.map((p, i) => ({ tx: one(p.amount, p.accountId, { time: base.time + i }) }));
    if (x.sp && x.type === 'expense') {
      const c = splitCalc(x.sp, x.amount), by = x.sp.by;
      const out = one(c.me, by || x.accountId, { split: { how: x.sp.how, ...(by ? { by, who: x.sp.who, val: c.val } : {}), ...(x.sp.how === 'percent' ? { pct: x.sp.pct } : {}) } });
      const parts = by ? [] : x.sp.who.filter(id => c.val[id] > 0).map(id => ({ type: 'transfer', amount: c.val[id], date: out.date, time: out.time, accountId: out.accountId, toAccountId: id, note: out.note }));
      return [{ tx: out, parts }];
    }
    return [{ tx: one(x.amount, x.accountId) }];
  }
  // the cards stay until they are added or cleared: Back, leaving the app or the phone closing it never loses them
  const vLoad = () => { try { const v = JSON.parse(localStorage.getItem('voiceState') || 'null'); return v && Date.now() - v.t < 3 * 864e5 && Array.isArray(v.list) && v.list.length ? v : null; } catch (e) { return null; } };
  const vPending = () => { const v = vLoad(); return v ? v.list.length : 0; };
  function openVoice(type) {
    const kept = vLoad();
    let list = kept ? kept.list : [], text = localStorage.getItem('voiceDraft') || (kept && kept.text) || '';
    localStorage.setItem('voiceOpen', '1');
    // talking is the main way; typing is the small option (and the only one where the phone can't record)
    let mode = kept && kept.mode ? kept.mode : canRecord() && !text && localStorage.getItem('voiceMode') !== 'type' ? 'talk' : 'type';
    const bars = Array.from({ length: 28 }, () => '<i></i>').join('');
    sheet(`<div class="sheet-body voice"><div class="vo-head"><h3 id="vo-h">Say it</h3><button class="add-x" id="vo-x" aria-label="Close">${IC('x', 20)}</button></div>
      <p class="muted small vo-sub" id="vo-sub"></p>
      <div class="vo-stage"><div class="vo-orb"><i></i><i></i><i></i><button class="vo-big" id="vo-talk" aria-label="Tap to talk">${IC('mic', 44)}</button>
          <div class="vo-sparks">${'<span>✨</span>'.repeat(6)}</div></div>
        <b class="vo-lbl" id="vo-lbl"></b><small class="vo-hint" id="vo-hint"></small><div class="vo-wave" id="vo-wave">${bars}</div>
        <button class="vo-stop" id="vo-stop"><i></i>Stop</button></div>
      <div class="vo-heard card"><small>What you said</small><p id="vo-heard"></p></div>
      <div class="voice-box"><textarea class="input" id="vo-text" rows="5" placeholder="Example: අද කෑමට 500ක් ගියා. PickMe 900. Nimal ta 2000 ණයට දුන්නා…" lang="si"></textarea>
        <button class="vo-clear" id="vo-clear" aria-label="Clear everything">${IC('x', 16)}</button>
        ${canSpeak() ? `<button class="voice-mic" id="vo-mic" aria-label="Speak">${IC('mic', 20)}</button>` : ''}</div>
      ${canRecord() ? `<button class="vo-back" id="vo-back"><i>${IC('mic', 18)}</i><span>Back to talking</span></button>` : ''}
      <div id="vo-list"></div></div>
      <div class="ed-foot vo-foot"><div class="vo-two"><button class="btn" id="vo-again">${IC('mic', 17)} Talk again</button><button class="btn" id="vo-edit">${IC('keyboard', 17)} Edit text</button></div>
        <button class="btn vo-cancel" id="vo-cancel">Cancel</button>
        <button class="vo-typeb" id="vo-typeb">${IC('keyboard', 16)} <u>Type instead</u></button>
        <button class="save-big" id="vo-go"></button>
        <p class="muted small voice-tip" id="vo-tip"></p></div>`, { full: true, onMount: (el, close) => {
      const q = (s) => el.querySelector(s), ta = q('#vo-text'), box = q('#vo-list'), go = q('#vo-go'), talk = q('#vo-talk');
      ta.value = text;
      let by = kept ? kept.by || '' : '', busy = false, st = 'idle', rec = null, raf = 0, ticket = 0, asking = false, gone = false, gerr = null;
      const vSave = () => { if (list.length) localStorage.setItem('voiceState', JSON.stringify({ t: Date.now(), list, by, text, mode })); else localStorage.removeItem('voiceState'); };
      const local = () => vLocal(text, type);
      const setSt = (s) => { st = s; el.dataset.st = list.length && s === 'idle' ? 'list' : s; el.dataset.mode = mode; };
      const stage = () => {   // the words under the big mic
        const L = { idle: 'Tap to talk', rec: 'Listening… <em id="vo-time">0:00</em>', wait: 'Gemini is listening…' }[st] || '';
        q('#vo-lbl').innerHTML = L;
        q('#vo-hint').textContent = st === 'rec' ? 'Say everything at once · up to 1 minute' : st === 'wait' ? 'Picking the categories and accounts you usually use'
          : gemOn() ? 'e.g. “padi watuna 150000, Keells එකෙන් 2500ක බඩු, PickMe 900…”' : 'First turn on Smart voice (Gemini, free, about 2 minutes)';
        q('#vo-h').textContent = list.length ? `${list.length} ${list.length > 1 ? 'entries' : 'entry'}` : mode === 'type' ? 'Type it' : 'Say it';
        q('#vo-sub').textContent = mode === 'type' && !list.length ? (canSpeak() ? 'Type it, or tap the mic in the box.' : 'Type it, or use your keyboard\'s mic.')
          : st === 'rec' ? 'Talk now. Tap Stop when you finish.' : st === 'wait' ? 'Got it. Making your entries…'
          : list.length ? 'Tap a card to change anything. ✕ removes it.'
          : 'Say everything at once, in සිංහල, Singlish or English.';
      };
      // the live sound wave: the newest loudness on the right
      const lv = new Array(28).fill(0);
      const wave = () => {
        if (!rec) return; raf = requestAnimationFrame(wave);
        lv.shift(); lv.push(Math.min(1, rec.level() * 3.2));
        const bs = q('#vo-wave').children; for (let i = 0; i < bs.length; i++) { const h = 6 + lv[i] * 50 * (0.75 + 0.25 * Math.sin(i * 1.7)); bs[i].style.height = h.toFixed(0) + 'px'; }
        talk.style.setProperty('--lvl', lv[27].toFixed(2));
        const s = Math.floor((Date.now() - rec.started) / 1000), t = q('#vo-time'); if (t) t.textContent = `0:${String(Math.min(s, 60)).padStart(2, '0')}`;
        if (s >= 60) stopRec(true);
      };
      const fromGemini = (res) => res.list.map(vBuild);
      const stopRec = async (keep) => {
        const r = rec; rec = null; cancelAnimationFrame(raf); talk.style.removeProperty('--lvl'); if (!r) return;
        const a = await r.stop(keep); if (!a) { setSt('idle'); return paint(); }
        if (a.secs < 0.8) { setSt('idle'); paint(); return toast('Too short. Tap, talk, then tap Stop'); }
        const my = ++ticket; busy = true; setSt('wait'); paint();
        try {
          const res = await gemRead('', type, a);
          if (my !== ticket) return;
          text = res.heard; ta.value = text; localStorage.setItem('voiceDraft', text);
          by = 'gemini'; list = fromGemini(res);
          if (!list.length) toast(text ? 'No amount heard. Say a number, like 500' : 'Nothing heard. Try again closer to the phone');
          gerr = null;
        } catch (e) { if (my === ticket) { if (e.busy) gerr = { msg: e.message, audio: a }; else toast(e.message); } }
        if (my !== ticket) return;
        busy = false; setSt('idle'); paint();
      };
      // Gemini was busy: the same recording (or text) once more
      const retry = async () => {
        const g = gerr; if (!g || busy) return; gerr = null;
        if (!g.audio) return make();
        const my = ++ticket; busy = true; setSt('wait'); paint();
        try { const res = await gemRead('', type, g.audio); if (my !== ticket) return; text = res.heard; ta.value = text; localStorage.setItem('voiceDraft', text); by = 'gemini'; list = fromGemini(res); }
        catch (e) { if (my === ticket) { if (e.busy) gerr = g; toast(e.message); } }
        if (my !== ticket) return; busy = false; setSt('idle'); paint();
      };
      const startRec = async () => {
        if (!gemOn()) return openGemini(() => paint());
        if (!navigator.onLine) return toast('No internet. Tap “Type instead” and use your keyboard\'s 🎤');
        if (asking || rec) return; asking = true;   // the phone may be asking for the microphone
        let got; try { got = await recStart(); } catch (e) { asking = false; if (gone) return; return toast(/denied|NotAllowed|Permission/i.test(e.name + e.message) ? 'Allow the microphone: phone Settings → Apps → MoneyTalk → Permissions' : 'Could not use the microphone: ' + e.message); }
        asking = false; if (gone || document.hidden) { got.stop(false); return; }   // closed while the phone was asking: never record unseen
        rec = got;
        list = []; lv.fill(0); setSt('rec'); paint(); raf = requestAnimationFrame(wave);
      };
      talk.onclick = () => { if (st === 'wait') return; if (rec) return stopRec(true); startRec(); };
      q('#vo-stop').onclick = () => { if (rec) stopRec(true); };
      q('#vo-cancel').onclick = () => { if (rec) return stopRec(false); ticket++; busy = false; setSt('idle'); paint(); };
      q('#vo-again').onclick = () => { list = []; startRec(); };
      const toMode = (m) => { mode = m; localStorage.setItem('voiceMode', m); setSt('idle'); paint(); if (m === 'type') setTimeout(() => ta.focus(), 150); };
      q('#vo-typeb').onclick = () => toMode('type');
      q('#vo-edit').onclick = () => { list = []; toMode('type'); };
      if (q('#vo-back')) q('#vo-back').onclick = () => { list = []; toMode('talk'); };
      q('#vo-x').onclick = close;
      q('#vo-clear').onclick = () => { ta.value = ''; text = ''; list = []; gerr = null; localStorage.removeItem('voiceDraft'); setSt('idle'); paint(); ta.focus(); };
      el.closest('.sheet-wrap')._onClose = () => { gone = true; localStorage.removeItem('voiceOpen'); render(); ticket++; document.removeEventListener('visibilitychange', away); if (rec) stopRec(false); };
      const away = () => { if (document.hidden && rec) { stopRec(false); toast('Recording stopped because you left the app'); } };
      document.addEventListener('visibilitychange', away);
      const make = async () => {
        text = ta.value.trim(); localStorage.setItem('voiceDraft', text);
        if (!text) return toast('Say or type what you spent first');
        by = 'app';
        if (gemOn() && navigator.onLine) {
          busy = true; go.disabled = true; go.innerHTML = IC('sparkles', 18) + ' Gemini is reading…';
          gerr = null;
          try { list = fromGemini(await gemRead(text, type)); by = 'gemini'; } catch (e) { if (e.busy) gerr = { msg: e.message }; toast(e.message + ' · used the app\'s reader'); list = []; }
          busy = false; go.disabled = false;
        }
        if (by === 'app') list = local();
        setSt('idle'); paint();
        if (!list.length) toast('No amount found. Say a number, like 500');
      };
      const nwOf = (x) => x.nw || (x.type === 'expense' && x.categoryId ? catNw(x.categoryId) : null);
      const bal = () => Store.balances();
      const accChip = (i, key, acc, how, label, why) => { const a = Store.account(acc);
        return `<button class="chip sc-chip ${a ? (how === 'auto' ? 'vo-auto' : '') : 'need'}" data-acc="${i}" data-k="${key}">${a ? (how === 'auto' ? IC('sparkles', 14) : '') + accName(a) : IC('triangle-alert', 15) + label}${a && how === 'auto' && why ? ` <small>· usual for ${esc(why.slice(0, 16))}</small>` : ''}</button>`; };
      const owes = (id, add) => { const b = bal()[id] || 0, n = (v) => v > 0.004 ? `owes you ${money(v, false)}` : v < -0.004 ? `you owe ${money(-v, false)}` : 'settled';
        return `<span class="chip vo-who">${IC('user', 15)}${esc(accLabel(Store.account(id)))}: ${n(b)} → <b>${n(b + add)}</b></span>`; };
      const title = (x) => {
        if (x.type === 'transfer') { const a = Store.account(x.accountId), b = Store.account(x.toAccountId), nm = (y, w) => y ? esc(accLabel(y)) : w ? esc(w) : '?';
          return `${nm(a, x.out ? '' : x.who)} → ${nm(b, x.out ? x.who : '')}`; }
        return x.categoryId ? esc(catLabel(x.categoryId)) : x.q ? esc(x.who || x.raw.person || x.shop || x.note || 'Which one?') : 'Which category?';
      };
      const KIND_TAG = { expense: ['EXPENSE', 't-exp'], income: ['INCOME', 't-inc'], transfer: ['TRANSFER', 't-tr'] };
      const row = (x, i) => {
        const tg = KIND_TAG[x.type], sign = x.type === 'income' ? '+' : x.type === 'transfer' ? '' : '−', ready = vReady(x);
        let chips = '';
        if (x.type !== 'transfer' && !x.categoryId && !x.q) chips += `<button class="chip sc-chip need" data-cat="${i}">Pick category</button>`;
        if (x.shop) chips += `<span class="chip">${IC('store', 15)}${esc(x.shop)}</span>`;
        if (x.note && x.note !== x.shop) chips += `<span class="chip">${IC('pencil', 15)}${esc(x.note)}</span>`;
        if (x.type === 'transfer') {
          if (x.who && x.whoId) chips += accChip(i, x.out ? 'from' : 'to', x.mySide, x.accHow, x.out ? 'From which account?' : 'Into which account?') + owes(x.whoId, x.out ? x.amount : -x.amount);
          else if (!x.who) chips += accChip(i, 'from', x.accountId, x.accHow, 'From which account?') + accChip(i, 'to', x.toAccountId, x.toHow, 'To which account?');
        } else if (x.sp && x.sp.by) chips += `<span class="chip vo-who">${IC('user', 15)}Paid by ${esc(accLabel(Store.account(x.sp.by)))}</span>`;
        else if (x.pays.length) chips += `<span class="chip">${IC('credit-card', 15)}${x.pays.length} ways to pay</span>`;
        else if (x.q) chips += '';
        else if (!x.who || x.whoId) chips += accChip(i, 'acc', x.accountId, x.accHow, x.type === 'income' ? 'Into which account?' : 'Paid from?', x.accWhy);
        if (x.type === 'expense' && x.categoryId) chips += `<button class="chip sc-chip vo-nw ${nwOf(x) ? 'vo-' + nwOf(x) : ''}" data-nw="${i}">${nwOf(x) === 'need' ? IC('circle-check', 15) + 'Need' : nwOf(x) === 'want' ? IC('heart', 15) + 'Want' : 'Need or want?'}</button>`;
        chips += `<button class="chip sc-chip" data-day="${i}">${IC('calendar', 15)}${esc(dayLabel(x.date))}</button>`;
        let more = '';
        if (x.sp && !x.sp.by) { const c = splitCalc(x.sp, x.amount), id = x.sp.who[0];
          more += `<div class="vo-split"><div><span>You paid${Store.account(x.accountId) ? ' (' + esc(accLabel(Store.account(x.accountId))) + ')' : ''}</span><b>${money(x.amount, false)}</b></div><div><span>Your share → spending</span><b class="exp">${money(c.me, false)}</b></div><div><span>${esc(accLabel(Store.account(id)))} owes you</span><b class="inc">${money(c.val[id], false)}</b></div></div>`; }
        if (x.sp && x.sp.by) { const b = bal()[x.sp.by] || 0;
          more += `<div class="vo-split"><div><span>Paid from ${esc(accLabel(Store.account(x.sp.by)))}'s account</span><b class="exp">${money(b, false)} → ${money(b - x.amount, false)}</b></div><div><span>You will owe ${esc(accLabel(Store.account(x.sp.by)))}</span><b>${money(x.amount, false)}</b></div></div>`; }
        if (x.pays.length) { const s = x.pays.reduce((a, p) => a + p.amount, 0);
          more += `<div class="vo-split">${x.pays.map((p, k) => `<div>${accChip(i, 'pay' + k, p.accountId, p.how, 'Which account?')}<b>${money(p.amount, false)}</b></div>`).join('')}<div class="${Math.abs(s - x.amount) < 0.01 ? 'inc' : 'exp'}"><span>${Math.abs(s - x.amount) < 0.01 ? 'Adds up to the bill ✓' : 'Does not add up to the bill'}</span><b>${money(s, false)}</b></div></div>`; }
        const miss = x.newTo && !Store.account(x.toAccountId) ? ['to', x.newTo] : x.newAcc && !x.who && !Store.account(x.accountId) ? [x.type === 'transfer' ? 'from' : 'acc', x.newAcc] : null;
        if (miss) more += `<div class="vo-ask"><p><b>No account called “${esc(miss[1])}” yet.</b><br><small>Add it, or pick one of your accounts.</small></p><div class="vo-qb"><button class="on" data-mka="${i}" data-k="${miss[0]}">${IC('plus', 15)} Create “${esc(miss[1])}”</button><button data-acc="${i}" data-k="${miss[0]}">Pick another</button></div></div>`;
        if (x.who && !x.whoId) more += `<div class="vo-ask"><p><b>No account called “${esc(x.who)}” yet.</b><br><small>It keeps track of what you and ${esc(x.who)} owe each other.</small></p><div class="vo-qb"><button class="on" data-mkp="${i}">${IC('plus', 15)} Create “${esc(x.who)}”</button><button data-pkp="${i}">Pick another</button></div></div>`;
        if (x.q) more += `<div class="vo-ask"><p><b>${esc(x.q.text)}</b></p><div class="vo-qb">${x.q.opts.map((o, k) => `<button data-opt="${i}" data-k="${k}">${esc(o.label)}</button>`).join('')}</div></div>`;
        else if (!x.categoryId && x.ask && x.ask.length && x.type !== 'transfer') more += `<div class="vo-ask"><p><b>Which one?</b> <small>It is remembered next time.</small></p><div class="vo-qb">${x.ask.map(c => `<button data-quick="${esc(c)}" data-i="${i}">${esc(catLabel(c))}</button>`).join('')}</div></div>`;
        return `<div class="card scan-item vo-card ${x.on ? 'on' : ''} ${ready ? '' : 'vo-need'}">
          <button class="scan-tick" data-tick="${i}" role="checkbox" aria-checked="${!!x.on}" aria-label="Add this one"><i>${x.on ? '✓' : ''}</i></button>
          <div class="scan-main"><div class="sms-top vo-top" data-open="${i}"><b class="scan-t">${title(x)}</b><s class="vo-tag ${tg[1]}">${tg[0]}</s><b class="scan-a ${x.type === 'income' ? 'inc' : x.type === 'transfer' ? 'tr' : 'exp'}">${sign}${money(x.amount, false)}</b></div>
            <div class="chip-row wrap">${chips}</div>${more}
            <p class="muted small scan-sms vo-said" data-open="${i}"><span>“${esc(x.text)}”</span><u>${IC('pencil', 13)} Edit</u></p></div>
          <button class="vo-rm" data-rm="${i}" aria-label="Remove">${IC('x', 16)}</button></div>`;
      };
      // a card → the full Add screen; Done brings the changes back here
      const openCard = (i) => {
        const x = list[i]; if (!x) return;
        const sp = x.sp ? { ...JSON.parse(JSON.stringify(x.sp)), total: x.amount } : null;
        openEditor(null, null, null, { type: x.type, amount: x.amount, date: x.date, note: (x.shop && !x.note.includes(x.shop) ? x.shop + (x.note ? ' · ' + x.note : '') : x.note), categoryId: x.categoryId || '', accountId: x.pays.length ? x.pays[0].accountId : x.accountId || '', toAccountId: x.toAccountId || '', nw: nwOf(x), sp, tags: x.tags,
          accAsk: x.type !== 'transfer' && !Store.account(x.accountId) ? { ids: null } : null,
          banner: `✨ From your voice · entry ${i + 1} of ${list.length}.${x.pays.length ? ' Paid with ' + x.pays.length + ' accounts: change those on the card.' : ''} Change anything, then tap Done.`,
          hold: (o) => {
            const same = Math.abs(o.amount - x.amount) < 0.01;
            Object.assign(x, { type: o.type, amount: o.amount, date: o.date, categoryId: o.categoryId || null, nw: o.nw || null, tags: o.tags, ask: null, q: null, who: o.sp ? x.who : '', whoId: o.sp ? x.whoId : null });
            const sh = shopOf(o.note); x.shop = o.note.includes(' · ') ? sh : (x.shop && o.note === x.shop ? x.shop : ''); x.note = x.shop ? o.note.split(' · ').slice(1).join(' · ') : o.note;
            if (o.type === 'transfer') { x.accountId = o.accountId; x.toAccountId = o.toAccountId; x.accHow = x.toHow = 'said'; x.sp = null; x.pays = []; x.mySide = null; x.who = ''; x.whoId = null; }
            else { x.sp = o.sp; if (!(x.pays.length && same && o.accountId === x.pays[0].accountId)) { x.pays = []; x.accountId = o.sp && o.sp.by ? o.sp.by : o.accountId; } x.accHow = 'said'; if (o.sp) { x.who = accLabel(Store.account(o.sp.who[0])); x.whoId = o.sp.who[0]; } }
            x.on = vReady(x); x.picked = true; paint();
          },
          onRemove: () => { list.splice(i, 1); paint(); },
        });
      };
      const paint = () => {
        setSt(st); stage();
        const on = list.filter(x => x.on);
        ta.classList.toggle('made', !!list.length);
        q('#vo-heard').textContent = text;
        q('#vo-clear').style.display = ta.value ? '' : 'none';
        vSave();
        const busyBox = gerr ? `<div class="vo-ask vo-busy"><p><b>${esc(gerr.msg)}</b><br><small>${gerr.audio ? 'Your recording is kept. Try again in a moment.' : list.length ? 'The app\'s own reader made these instead.' : 'Try again in a moment.'}</small></p><div class="vo-qb"><button class="on" id="vo-retry">${IC('refresh-cw', 15)} Try again with Gemini</button></div></div>` : '';
        box.innerHTML = busyBox + (list.length ? `<div class="scan-head"><b>${list.length} ${list.length > 1 ? 'entries' : 'entry'} found <small class="vo-by">${by === 'gemini' ? IC('sparkles', 13) + ' by Gemini' : ''}</small></b><span class="small">Spent <b>${money(on.reduce((s, x) => s + (x.type === 'expense' ? x.amount : 0), 0))}</b></span></div>${list.map(row).join('')}` : '');
        const rb = q('#vo-retry'); if (rb) rb.onclick = retry;
        q('#vo-tip').innerHTML = list.length || mode === 'talk' ? (list.length ? `<span class="vo-legend"><i class="vo-auto">${IC('sparkles', 13)}</i> = the account you usually use · <i class="need">${IC('triangle-alert', 13)}</i> = pick one</span>` : '') : 'No 🎤 for සිංහල on your keyboard? Gboard → Settings → Languages → add සිංහල.';
        if (!list.length && !gemKey()) q('#vo-tip').innerHTML += '<br><button class="link-btn" id="vo-gem">✨ Talk without the keyboard: turn on Gemini (free)</button>';
        const vg = q('#vo-gem'); if (vg) vg.onclick = () => openGemini(() => paint());
        if (!busy) {
          const left = list.filter(x => !x.on && !vReady(x)).length;
          go.innerHTML = !list.length ? IC('sparkles', 18) + (gemOn() ? ' Make entries with Gemini' : ' Make entries') : on.length ? `${IC('plus', 18)} Add ${on.length} ${on.length > 1 ? 'entries' : 'entry'}${left ? ` · ${left} to check` : ''}` : 'Tick what you want to add';
          go.disabled = !!list.length && !on.length;
        }
        const it = (b, k = 'i') => list[+b.dataset[k]];
        $$('[data-tick]', box).forEach(b => b.onclick = () => { const x = list[+b.dataset.tick]; if (!x.on && !vReady(x)) return toast(x.q ? 'Answer the question first' : x.who && !x.whoId ? `Create “${x.who}” or pick another account first` : x.type !== 'transfer' && !x.categoryId ? 'Pick a category first' : 'Pick the account first'); x.on = !x.on; paint(); });
        $$('[data-open]', box).forEach(b => b.onclick = () => openCard(+b.dataset.open));
        $$('[data-rm]', box).forEach(b => b.onclick = () => { list.splice(+b.dataset.rm, 1); paint(); });
        $$('[data-quick]', box).forEach(b => b.onclick = () => { const x = it(b); x.categoryId = b.dataset.quick; x.picked = true; if (!x.accountId && !x.sp) { const g = accGuess(x.type, x.shop, x.note, x.categoryId); if (g) { x.accountId = g.id; x.accHow = 'auto'; x.accWhy = g.why; } } x.on = vReady(x); paint(); });
        $$('[data-opt]', box).forEach(b => b.onclick = () => { const i = +b.dataset.opt, x = list[i], o = x.q.opts[+b.dataset.k];
          const y = vBuild({ ...x.raw, kind: o.kind, categoryId: o.categoryId, question: '', options: [], date: x.date }); y.picked = !!o.categoryId; y.on = vReady(y); list[i] = y; paint(); });
        $$('[data-cat]', box).forEach(b => b.onclick = () => { const x = list[+b.dataset.cat]; pickCategory(x.type, (id) => { x.categoryId = id; x.picked = true; x.nw = null; x.ask = null; if (!x.accountId && !x.sp) { const g = accGuess(x.type, x.shop, x.note, id); if (g) { x.accountId = g.id; x.accHow = 'auto'; x.accWhy = g.why; } } x.on = vReady(x); paint(); }); });
        $$('[data-nw]', box).forEach(b => b.onclick = () => { const x = list[+b.dataset.nw]; x.nw = nwOf(x) === 'need' ? 'want' : 'need'; paint(); });
        $$('[data-day]', box).forEach(b => b.onclick = () => { const x = list[+b.dataset.day]; chooseDay(x.date, (v) => { x.date = v; paint(); }); });
        // any account: the same full list as the Add screen
        $$('[data-acc]', box).forEach(b => b.onclick = () => { const x = list[+b.dataset.acc], k = b.dataset.k;
          const t = x.type === 'transfer' ? 'transfer' : x.type, cur = k === 'to' ? x.toAccountId : k === 'from' ? x.accountId : /^pay/.test(k) ? x.pays[+k.slice(3)].accountId : x.accountId;
          const ttl = k === 'to' ? 'Where did the money go?' : k === 'from' ? 'From which account?' : x.type === 'income' ? 'Into which account?' : 'Paid from';
          chooseAccount(ttl, { cur, type: t, to: k === 'to', newName: k === 'to' ? x.newTo : x.newAcc }, (id) => {
            if (/^pay/.test(k)) { const p = x.pays[+k.slice(3)]; p.accountId = id; p.how = 'said'; }
            else if (x.who && x.whoId && x.type === 'transfer') { x.mySide = id; if (x.out) x.accountId = id; else x.toAccountId = id; x.accHow = 'said'; }
            else if (k === 'to') { x.toAccountId = id; x.toHow = 'said'; }
            else { x.accountId = id; x.accHow = 'said'; if (x.sp && x.sp.by) x.sp = null; }
            x.on = vReady(x); paint();
          });
        });
        // an account that is not in the app yet: made from its name, then used on every card that said it
        $$('[data-mka]', box).forEach(b => b.onclick = () => { const x = list[+b.dataset.mka], to = b.dataset.k === 'to', name = to ? x.newTo : x.newAcc;
          quickAccount(name, (id) => {
            for (const y of list) { if (y.newTo && y.newTo.toLowerCase() === name.toLowerCase() && !Store.account(y.toAccountId)) { y.toAccountId = id; y.toHow = 'said'; }
              if (y.newAcc && y.newAcc.toLowerCase() === name.toLowerCase() && !Store.account(y.accountId)) { y.accountId = id; y.accHow = 'said'; } y.on = vReady(y) && !y.q; }
            paint(); }); });
        // a person who is not in the app yet
        $$('[data-mkp]', box).forEach(b => b.onclick = () => { const i = +b.dataset.mkp, x = list[i], said = x.who;   // the name can be fixed before it is added
          quickAccount(said, (id) => { const nm2 = accLabel(Store.account(id)), same = (v) => v && v.toLowerCase() === said.toLowerCase();
            list = list.map(y => y.who && !y.whoId && same(y.who) ? vBuild({ ...y.raw, date: y.date, person: same(y.raw.person) ? nm2 : y.raw.person, splitWith: same(y.raw.splitWith) ? nm2 : y.raw.splitWith }) : y); paint(); }, true); });
        $$('[data-pkp]', box).forEach(b => b.onclick = () => { const i = +b.dataset.pkp, x = list[i];
          chooseAccount(`Who is ${x.who}?`, { type: 'transfer' }, (id) => { const y = vBuild({ ...x.raw, date: x.date, person: accLabel(Store.account(id)), splitWith: x.raw.splitWith ? accLabel(Store.account(id)) : '' }); if (!y.whoId) { y.whoId = id; } list[i] = y; paint(); }); });
      };
      ta.oninput = () => { if (list.length) { list = []; } localStorage.setItem('voiceDraft', ta.value); paint(); };
      const mic = q('#vo-mic');
      if (mic) mic.onclick = () => {   // the website in Chrome can listen itself; the Android app uses the keyboard's 🎤
        const R = window.SpeechRecognition || window.webkitSpeechRecognition, r = new R();
        r.lang = 'si-LK'; r.interimResults = false; r.continuous = false;
        mic.classList.add('on'); r.onend = () => mic.classList.remove('on');
        r.onerror = (e) => { mic.classList.remove('on'); if (e.error !== 'no-speech' && e.error !== 'aborted') toast('Could not listen: ' + e.error); };
        r.onresult = (e) => { const s = [...e.results].map(x => x[0].transcript).join(' '); ta.value = (ta.value.trim() + ' ' + s).trim(); ta.oninput(); };
        try { r.start(); } catch (e) { mic.classList.remove('on'); }
      };
      go.onclick = async () => {
        if (busy) return;
        if (!list.length) return make();
        const items = list.filter(x => x.on && vReady(x)); if (!items.length) return;
        go.disabled = true;
        const plan = items.flatMap((x, k) => vTxs(x, k)), plain = plan.filter(p => !p.parts).map(p => p.tx), ids = plan.map(p => p.tx.id);
        try { if (plain.length) await Store.addTxs(plain); for (const p of plan.filter(p => p.parts)) await Store.saveSplit(p.tx, p.parts); }
        catch (e) { go.disabled = false; return toast('Could not add them: ' + e.message); }
        const keep = localStorage.getItem('voiceState');
        voiceLearn(items.filter(x => x.categoryId)); await Store.save(); localStorage.removeItem('voiceDraft'); list = []; localStorage.removeItem('voiceState');
        for (const x of items) { const a = x.type === 'transfer' ? null : x.sp && x.sp.by ? null : x.pays.length ? x.pays[0].accountId : x.accountId; if (a) localStorage.setItem('lastAcc_' + x.type, a); }
        for (const p of plan) await subLearn(p.tx, true);
        close(); render(); subNotify(); if (Native.on && Drive.due(D())) driveBackup(true);
        const sum = plan.reduce((s, p) => s + (p.tx.type === 'expense' ? p.tx.amount : 0), 0);
        sheet(`<div class="sheet-body"><h3>✅ ${items.length} ${items.length > 1 ? 'entries' : 'entry'} added</h3><p class="muted">${sum ? money(sum) + ' spent' : ''}</p>
          <div class="row-btns"><button class="btn" data-a="undo">Undo</button><button class="btn primary" data-a="ok">Done</button></div></div>`, { onMount: (e2, c2) => {
            e2.querySelector('[data-a=ok]').onclick = () => { c2(); const l = plan.map(p => p.tx).filter(t => shPeople(t).length); if (l.length === 1) setTimeout(() => offerShare(l[0]), 250); };
            e2.querySelector('[data-a=undo]').onclick = async () => { await Store.removeTxs(new Set(ids)); localStorage.setItem('voiceDraft', text); if (keep) localStorage.setItem('voiceState', keep); c2(); render(); toast('Undone · your cards are kept in Say it'); };
          } });
      };
      paint();
      if (mode === 'type' && !text) setTimeout(() => ta.focus(), 250);
    } });
  }
  // ---------- ASK: questions about your own entries ("last 7 days gift walata kiyada giye?") ----------
  // Gemini only turns the question into a search (what, which categories, which days). The app finds and adds up the entries itself,
  // so no entries, amounts or balances are sent. It opens empty every time; the last few questions are kept as "Recent" chips.
  const askRecent = () => { try { return JSON.parse(localStorage.getItem('askRecent') || '[]'); } catch (e) { return []; } };
  const askKeep = (qn) => { const l = [qn, ...askRecent().filter(x => x.toLowerCase() !== qn.toLowerCase())].slice(0, 5); localStorage.setItem('askRecent', JSON.stringify(l)); };
  const ASK_WHATS = ['spent', 'earned', 'owe', 'biggest', 'count', 'top', 'last', 'average', 'afford', 'forecast', 'compare', 'remind', 'project'];
  // shops and words they use in notes, most used first: so "picme" finds "PickMe"
  function noteWords() {
    const from = isoDate(new Date(Date.now() - 400 * 864e5)), n = new Map();
    for (const t of D().txs) if (t.date >= from && t.note && t.note !== 'Difference' && (t.type === 'expense' || t.type === 'income')) { const k = shopOf(t.note).replace(/\s+/g, ' ').trim().slice(0, 24); if (k.length >= 2 && !/^\d+$/.test(k)) n.set(k, (n.get(k) || 0) + 1); }
    return [...n.entries()].sort((a, b) => b[1] - a[1]).slice(0, 400).map(([k]) => k);   // also notes used once: "Hair oil" is hair care
  }
  async function askRead(question, audio) {
    const d = D(), cats = gemCats(), accs = d.accounts.filter(a => !a.hidden || isWho(a)), words = noteWords(), pjs = pjOn() ? pjAll() : [];
    const cName = gemName;
    const [y, m] = curMonth(), [py, pm] = monthOf(y, m, 1), t = today();
    const prompt = `A person asks a question about their own entries in their money app, in Sinhala, Singlish or English, often mixed. Do not answer it. Turn it into a search the app runs itself.
Today is ${UI.DAYS[new Date().getDay()]} ${t}. "This month" (මේ මාසේ) is ${mStart(y, m)} to ${mEnd(y, m)}. "Last month" (පහුගිය මාසේ) is ${mStart(py, pm)} to ${mEnd(py, pm)}. "Last 7 days" is ${isoDate(new Date(Date.now() - 6 * 864e5))} to ${t}. "This year" is ${t.slice(0, 4)}-01-01 to ${t}.
what, one of:
- spent: money they spent ("kiyada giye", "කීයද ගියේ"). The usual one.
- earned: money that came in, like salary.
- owe: how much people owe them or they owe people ("Nimal mata kiyada denna thiyenne", "who owes me", "mama kaatada naya").
- remind: they want a message to remind a person to pay back ("Amal ta remind karanna message ekak", "write a reminder to Kasun").
- biggest: their biggest expenses.
- count: how many times.
- top: their top shops or categories ("top 5 shops", "wadiyenma viyadam karapu").
- last: when they last paid for something ("Dialog ekata anthimata gewwe kawadada", "when did I last pay rent").
- average: average spending ("dawasakata saamaanyen kiyada", "average per month on food").
- afford: whether they can spend an amount ("can I afford 3000 shoes", "mata 5000k viyadam karanna puluwanda").
- forecast: how much they will save or have left by the end of the month.
- compare: two times side by side ("this month vs last month food", "November ekai December ekai").${pjs.length ? `
- project: the profit or loss of one of their projects, or whether it makes money ("is my store in profit", "mage store eka labada", "YouTube eken kiyada hambune"). Only money in or only money out of a project is earned or spent, with the categories of that project.` : ''}
categoryIds: the categories the question is about, from the list (a main category covers its subcategories). [] for all categories.
words: the notes to count, copied exactly from the list of note words below. Use it when they ask about a shop, app, person, hobby or thing that is not one of the categories, or is only a part of one ("hair", "gym", "PickMe", "Amma", "coconut"). Understand what each note means, in Sinhala, Singlish or English, and put EVERY note that fits: "hair" → Barber, Hair oil, Shampoo; "gym" → Protein, Gym fee; "picme" → PickMe; "pol" or "coconut" → Pol. Then leave categoryIds []. If a category fits the question well, use categoryIds and leave words []. If no note fits, [].
meant: when words is used, the thing they asked about in one or two English words, like "hair care" or "PickMe". Else "".
${pjs.length ? 'projectIds: for project, which of their projects it is about, from the list. [] for all of them.\n' : ''}personIds: for owe and remind, the people it is about (accounts marked "a person"). [] for everyone.
accountIds: only when they ask about one of their accounts ("card eken kiyada giye"). Else [].
from and to: dates YYYY-MM-DD. When no time is said: this month for spent, earned, biggest, count, forecast and afford; the last 3 months for top and average; the last 12 months for last; for owe and remind, 2000-01-01 to today.
vsFrom and vsTo: for compare, the other time (when not said: the one just before). Else "".
amount: for afford, the amount in rupees ("5000k" or "5000ක්" = 5000). Else 0.
per: for average: day, week or month. Else "".
by: for top: shop or category. Else "".
lang: the language they asked in: en, si (Sinhala letters) or singlish.
title: a short English title of what is counted, like "Gifts · last 7 days" or "PickMe · this month".
Only if you really can't tell what they mean: question = a short English question, options = 2 to 4 short answers. Else question "" and options [].
heard: ${audio ? 'write down exactly what they said, in the script they used.' : 'copy their question.'}

Categories (id | name | type):
${cats.map((c, i) => `c${i} | ${cName(c)} | ${c.type}`).join('\n')}

Accounts (id | name):
${accs.map((a, i) => `a${i} | ${accLabel(a)}${isWho(a) ? ' (a person)' : ''}`).join('\n')}
${pjs.length ? `\nProjects (id | name):\n${pjs.map((p, i) => `p${i} | ${pjName(p)}`).join('\n')}\n` : ''}${words.length ? `\nNote words they wrote on their entries (most used first): ${words.join(', ')}\n` : ''}
${audio ? 'Their voice recording is attached.' : 'Question: ' + question}`;
    const S = (tp, extra) => Object.assign({ type: tp }, extra || {}), SA = S('ARRAY', { items: S('STRING') });
    const j = await gemCall(gemKey(), {
      contents: [{ role: 'user', parts: [{ text: prompt }, ...(audio ? [{ inlineData: { mimeType: audio.mime, data: audio.data } }] : [])] }],
      generationConfig: { temperature: 0, responseMimeType: 'application/json', responseSchema: S('OBJECT', { properties: {
        heard: S('STRING'), what: S('STRING', { enum: pjs.length ? ASK_WHATS : ASK_WHATS.filter(w => w !== 'project') }), categoryIds: SA, ...(pjs.length ? { projectIds: SA } : {}), personIds: SA, accountIds: SA, words: SA, meant: S('STRING'),
        from: S('STRING'), to: S('STRING'), vsFrom: S('STRING'), vsTo: S('STRING'), amount: S('NUMBER'), per: S('STRING'), by: S('STRING'), lang: S('STRING'),
        title: S('STRING'), question: S('STRING'), options: SA },
        required: ['heard', 'what', 'categoryIds', 'personIds', 'accountIds', 'words', 'meant', 'from', 'to', 'vsFrom', 'vsTo', 'amount', 'per', 'by', 'lang', 'title', 'question', 'options'] }) },
    }, audio ? 45000 : 25000);
    const raw = (((j.candidates || [])[0] || {}).content || {}).parts || [];
    let a; try { a = JSON.parse(raw.map(p => p.text || '').join('')); } catch (e) { throw new Error('Gemini gave an answer the app could not read'); }
    const ids = (l, list, p) => (l || []).map(id => { const mm = new RegExp('^' + p + '(\\d+)$').exec(String(id).trim()); return mm && list[+mm[1]] ? list[+mm[1]].id : null; }).filter(Boolean);
    const day = (s, dflt) => /^\d{4}-\d\d-\d\d$/.test(s || '') ? s : dflt;
    const what = ASK_WHATS.includes(a.what) ? a.what : 'spent';
    const f = { heard: String(a.heard || question || '').trim(), what,
      cats: ids(a.categoryIds, cats, 'c'), pjs: ids(a.projectIds, pjs, 'p'), people: ids(a.personIds, accs, 'a').filter(id => isWho(Store.account(id))), accs: ids(a.accountIds, accs, 'a').filter(id => !isWho(Store.account(id))),
      words: [...new Set((Array.isArray(a.words) ? a.words : [a.words]).map(w => String(w || '').replace(/\|/g, ' ').trim()).filter(Boolean))].slice(0, 30).join('|'), meant: String(a.meant || '').trim().slice(0, 30), from: day(a.from, mStart(y, m)), to: day(a.to, t), vsFrom: day(a.vsFrom, ''), vsTo: day(a.vsTo, ''),
      amount: Math.max(0, +a.amount || 0), per: ['day', 'week', 'month'].includes(a.per) ? a.per : 'month', by: a.by === 'category' ? 'category' : 'shop',
      lang: ['en', 'si', 'singlish'].includes(a.lang) ? a.lang : 'en', title: String(a.title || '').slice(0, 50),
      question: String(a.question || '').trim(), options: (a.options || []).map(String).filter(Boolean).slice(0, 4) };
    if (f.words && f.cats.length) f.cats = [];   // a shop name: its entries, whatever their category
    if (f.what === 'compare' && (!f.vsFrom || !f.vsTo)) { const n = daysFrom(f.from, f.to) + 1; f.vsTo = isoDate(new Date(parseDate(f.from).getTime() - 864e5)); f.vsFrom = isoDate(new Date(parseDate(f.from).getTime() - n * 864e5)); }
    return f;
  }
  const askKey = (s) => Voice.flat(Voice.roman(String(s || '')));
  // the entries a search finds, between two days
  function askList(f, from, to) {
    const cats = new Set(f.cats), accs = new Set(f.accs), ws = String(f.words || '').split('|').map(askKey).filter(Boolean), type = f.what === 'earned' ? 'income' : 'expense';
    const inCat = (id) => !cats.size || (!!id && (cats.has(id) || cats.has((Store.topCategory(id) || {}).id)));
    const all = ws.length || f.cats.some(pjOfCat) ? D().txs : myTxs();   // money of a project only when they ask about it
    return all.filter(t => t.type === type && t.date >= from && t.date <= to && t.note !== 'Difference' && !(t.splitOf && splitMain(t)) && inCat(t.categoryId) && (!accs.size || accs.has(t.accountId))
      && (!ws.length || ws.some(w => askKey(t.note).includes(w) || askKey(shopOf(t.note)) === w))).sort(sortTx);
  }
  const askSum = (l) => cents(l.reduce((s, t) => s + t.amount, 0));
  // the search, on this phone
  function askRun(f) {
    const bal = Store.balances();
    if (f.what === 'project') return { pj: (f.pjs || []).map(pjGet).filter(Boolean).concat((f.pjs || []).length ? [] : pjAll().filter(p => !p.done)).map(p => ({ p, s: pjSum(p) })) };
    if (f.what === 'owe' || f.what === 'remind') {
      const ppl = f.people.length ? f.people : D().accounts.filter(a => isWho(a) && Math.abs(bal[a.id] || 0) > 0.004).map(a => a.id);
      return { owe: ppl.map(id => [id, bal[id] || 0]).sort((a, b) => b[1] - a[1]) };
    }
    if (f.what === 'afford' || f.what === 'forecast') {
      const s = monthLeft(), [y, m] = curMonth(), gone = daysFrom(mStart(y, m), today()) + 1, left = Math.max(1, daysFrom(today(), mEnd(y, m)));
      const pace = s.sofar / gone, end = s.inc - s.exp - pace * left;
      return { plan: true, s, left, pace, end, after: s.left - (f.amount || 0) };
    }
    const list = askList(f, f.from, f.to), total = askSum(list), n = daysFrom(f.from, f.to) + 1;
    const r = { list, total, days: n, prev: null };
    if (f.what === 'compare') { r.vs = askList(f, f.vsFrom, f.vsTo); r.vsTotal = askSum(r.vs); }
    else if (f.from > '2001' && n <= 400) { const pf = isoDate(new Date(parseDate(f.from).getTime() - n * 864e5)), pt = isoDate(new Date(parseDate(f.from).getTime() - 864e5)); r.prev = askSum(askList(f, pf, pt)); }
    if (f.what === 'biggest') r.list = [...list].sort((a, b) => b.amount - a.amount);
    if (f.what === 'top') {
      const g = new Map();
      for (const t of list) { const k = f.by === 'category' ? (Store.topCategory(t.categoryId) || {}).id || '' : shopOf(t.note).replace(/\s+/g, ' ').trim() || ''; if (!k) continue; const kk = f.by === 'category' ? k : k.toLowerCase(); const e = g.get(kk) || { k, v: 0, n: 0 }; e.v += t.amount; e.n++; g.set(kk, e); }
      r.top = [...g.values()].sort((a, b) => b.v - a.v).slice(0, 5);
    }
    if (f.what === 'average') { const span = f.per === 'day' ? n : f.per === 'week' ? n / 7 : n / 30.44; r.avg = total / Math.max(1, span); }
    return r;
  }
  const ASK_TIMES = [['Today', 0, 0], ['Last 7 days', 6, 0], ['This month', 'm', 0], ['Last month', 'm', 1], ['Last 3 months', 'm3', 0], ['Last 6 months', 'm6', 0], ['This year', 'y', 0], ['All time', 'all', 0]];
  function askTime([, k, b]) {
    const t = today(), [y, m] = curMonth();
    if (k === 'm') { const [yy, mm] = monthOf(y, m, b); return [mStart(yy, mm), b ? mEnd(yy, mm) : t]; }
    if (k === 'm3' || k === 'm6') { const [yy, mm] = monthOf(y, m, k === 'm3' ? 2 : 5); return [mStart(yy, mm), t]; }
    if (k === 'y') return [t.slice(0, 4) + '-01-01', t];
    if (k === 'all') return ['2000-01-01', t];
    return [isoDate(new Date(Date.now() - k * 864e5)), t];
  }
  // which of the times above these days are ("this month"), so a pinned question moves on with the calendar
  const askTimeOf = (f) => { const i = ASK_TIMES.findIndex(tm => { const [a, b] = askTime(tm); return a === f.from && (b === f.to || (tm[1] !== 'm' || !tm[2]) && f.to >= today()); }); return i < 0 ? null : i; };
  const askWhen = (f) => { const i = askTimeOf(f); if (i != null) return ASK_TIMES[i][0]; const s = (d) => `${+d.slice(8)} ${UI.MONTHS[+d.slice(5, 7) - 1]}`; return f.from <= '2001' ? 'All time' : f.from === f.to ? s(f.from) : f.from.slice(0, 4) !== f.to.slice(0, 4) ? `${s(f.from)} ${f.from.slice(0, 4)} – ${s(f.to)} ${f.to.slice(0, 4)}` : `${s(f.from)} – ${s(f.to)}`; };
  const askWhenOf = (from, to) => askWhen({ from, to });
  // a mini bar chart of the entries: by day (2 weeks), week (4 months) or month
  function askBars(list, from, to, earned) {
    const n = daysFrom(from, to) + 1; if (n < 3 || !list.length || from <= '2001') return '';
    const unit = n <= 31 ? 'd' : n <= 120 ? 'w' : 'm', buckets = [];
    if (unit === 'd') for (let i = 0; i < n; i++) { const d = isoDate(new Date(parseDate(from).getTime() + i * 864e5)); buckets.push({ a: d, b: d, l: n <= 7 ? UI.DAYS[parseDate(d).getDay()] : String(+d.slice(8)) }); }
    else if (unit === 'w') for (let i = 0; i < n; i += 7) { const a = isoDate(new Date(parseDate(from).getTime() + i * 864e5)), b = isoDate(new Date(Math.min(parseDate(to).getTime(), parseDate(from).getTime() + (i + 6) * 864e5))); buckets.push({ a, b, l: `${+a.slice(8)} ${UI.MONTHS[+a.slice(5, 7) - 1]}` }); }
    else { let y = +from.slice(0, 4), m = +from.slice(5, 7) - 1; for (let k = 0; k < 24; k++) { const a = `${y}-${pad(m + 1)}-01`; if (a > to) break; const b = isoDate(new Date(y, m + 1, 0)); buckets.push({ a: a < from ? from : a, b: b > to ? to : b, l: UI.MONTHS[m] }); m++; if (m > 11) { m = 0; y++; } } }
    if (buckets.length < 2 || buckets.length > 31) return '';
    for (const k of buckets) k.v = list.filter(t => t.date >= k.a && t.date <= k.b).reduce((s, t) => s + t.amount, 0);
    const max = Math.max(...buckets.map(k => k.v)); if (!max) return '';
    const every = buckets.length > 20 ? 5 : buckets.length > 14 ? 3 : buckets.length > 9 ? 2 : 1;
    return `<div class="ask-bars ${earned ? 'inc' : ''}">${buckets.map((k, i) => `<div class="ab" title="${esc(k.l)}: ${money(k.v, false)}"><i class="${k.v === max ? 'hi' : ''}" style="height:${Math.max(k.v ? 4 : 0, Math.round(k.v / max * 100))}%"></i><small>${i % every ? '' : esc(k.l)}</small></div>`).join('')}</div>`;
  }
  // a short message to remind a person to pay back, written on this phone (nothing is sent to Gemini)
  const cleanName = (a) => { const l = splitEmoji(a.name).label; return l.replace(/\(.*?\)|\b(lending|lent|loan|borrow\w*|owes?)\b/gi, '').replace(/\s+/g, ' ').trim() || l; };
  const rupees = (v) => 'Rs. ' + Math.round(v).toLocaleString('en-US');
  function remindText(name, amount, since, lang, soft) {
    const d = since ? `${+since.slice(8)} ${UI.MONTHS[+since.slice(5, 7) - 1]}` : '', a = rupees(amount);
    if (lang === 'si') return soft ? `${name}, කොහොමද? ${d ? d + ' දුන්න ' : 'ඔයා දෙන්න තියෙන '}${a} ගැන මතක් කරන්න හිතුවා. පුළුවන් වෙලාවක දෙන්න 🙏`
      : `හායි ${name} 😊 ${d ? d + ' දුන්න ' : 'ඔයා දෙන්න තියෙන '}${a} ගැන පොඩි මතක් කිරීමක් විතරයි. ඔයාට පහසු වෙලාවක දෙන්න, හදිසියක් නෑ. ස්තූතියි!`;
    if (lang === 'singlish') return soft ? `${name}, kohomada? ${d ? d + ' dunna ' : 'oya denna thiyena '}${a} gana mathak karanna hithuwa. Puluwan welawaka denna 🙏`
      : `Hi ${name} 😊 ${d ? d + ' dunna ' : 'oya denna thiyena '}${a} gana podi mathak kireemak vitharai. Oyata lesi welawaka denna, hadisiyak na. Thanks!`;
    return soft ? `Hey ${name}, hope you're doing well! Just checking on the ${a}${d ? ' from ' + d : ''} when you get a chance. Thank you 🙏`
      : `Hi ${name} 😊 just a small reminder about the ${a}${d ? ' from ' + d : ''}. Whenever it's easy for you, no rush. Thanks!`;
  }
  // when the money they owe was given: the newest payment to them
  const oweSince = (pid) => { const t = [...D().txs].sort(sortTx).find(x => x.type === 'transfer' && x.toAccountId === pid || x.split && x.split.who && x.split.who.includes(pid) && !x.split.by); return t ? t.date : ''; };
  // the next questions, worked out on this phone (no Gemini)
  function askNext(f) {
    const out = [], [y, m] = curMonth(), [py, pm] = monthOf(y, m, 1), tm = askTimeOf(f), base = { ...f, question: '', options: [], title: '' };
    if (['spent', 'earned', 'count', 'biggest', 'average'].includes(f.what) && f.from > '2001') {
      const n = daysFrom(f.from, f.to) + 1, vt = isoDate(new Date(parseDate(f.from).getTime() - 864e5)), vf = isoDate(new Date(parseDate(f.from).getTime() - n * 864e5));
      out.push([tm === 2 ? 'Compare with last month' : 'Compare with the time before', { ...base, what: 'compare', vsFrom: tm === 2 ? mStart(py, pm) : vf, vsTo: tm === 2 ? mEnd(py, pm) : vt }]);
    }
    if (['spent', 'earned', 'count'].includes(f.what) && tm !== 5) { const [a, b] = askTime(ASK_TIMES[5]); out.push(['Last 6 months', { ...base, from: a, to: b }]); }
    if (f.what === 'spent' && !f.words) { const [a, b] = f.from > '2001' ? [f.from, f.to] : askTime(ASK_TIMES[4]); out.push([f.cats.length ? 'Top shops here' : 'Top 5 shops', { ...base, what: 'top', by: 'shop', from: a, to: b }]); }
    if (f.what === 'spent' && f.words) out.push([`When did I last pay for ${askThing(f)}?`, { ...base, what: 'last', from: isoDate(new Date(Date.now() - 365 * 864e5)), to: today() }]);
    if (f.what === 'top') out.push([f.by === 'shop' ? 'By category' : 'By shop', { ...base, by: f.by === 'shop' ? 'category' : 'shop' }]);
    if (f.what === 'project') { const ps = (f.pjs || []).map(pjGet).filter(Boolean), c = (ps.length ? ps : pjAll().filter(p => !p.done)).flatMap(p => pjCats(p.id, 'expense')).map(x => x.id); if (c.length) { const [a, b] = askTime(ASK_TIMES[7]); out.push(['Where did its money go?', { ...base, what: 'top', by: 'category', cats: c, from: a, to: b }]); } if (ps.length && pjAll().length > 1) out.push(['All my projects', { ...base, pjs: [] }]); return out; }
    if (f.what === 'owe') { out.push(['Write a reminder', { ...base, what: 'remind' }]); }
    if (f.what === 'remind') out.push(['Who else owes me?', { ...base, what: 'owe', people: [] }]);
    if (f.what === 'forecast' || f.what === 'afford') { const [a, b] = askTime(ASK_TIMES[2]); out.push(['Where did my money go?', { ...base, what: 'top', by: 'category', from: a, to: b }]); }
    if (!['forecast', 'afford'].includes(f.what) && out.length < 3) out.push(['Will I save this month?', { ...base, what: 'forecast', cats: [], words: '' }]);
    return out.slice(0, 3);
  }
  // pinned questions: small live cards under "Your cards" on Home
  const pins = () => { try { return JSON.parse(localStorage.getItem('askPins') || '[]'); } catch (e) { return []; } };
  const pinsSave = (l) => localStorage.setItem('askPins', JSON.stringify(l));
  const PINNABLE = ['spent', 'earned', 'count', 'owe', 'average', 'forecast', 'top', 'compare', 'project'];
  function pinNow(p) {   // the question again, with today's dates
    const f = { ...p.f }; if (p.tm != null && ASK_TIMES[p.tm]) { const [a, b] = askTime(ASK_TIMES[p.tm]); f.from = a; f.to = b; }
    if (p.vs != null && f.what === 'compare') { const n = daysFrom(f.from, f.to) + 1; f.vsTo = isoDate(new Date(parseDate(f.from).getTime() - 864e5)); f.vsFrom = p.vs === 'month' ? mStart(...monthOf(...curMonth(), 1)) : isoDate(new Date(parseDate(f.from).getTime() - n * 864e5)); if (p.vs === 'month') f.vsTo = mEnd(...monthOf(...curMonth(), 1)); }
    return f;
  }
  // the big number and the line under it, for an answer and for a pinned card
  function askHead(f, r) {
    const nm = (id) => esc(accLabel(Store.account(id) || { name: '?' }));
    if (r.owe) { const tot = r.owe.reduce((s, [, v]) => s + Math.max(0, v), 0), me = r.owe.reduce((s, [, v]) => s + Math.min(0, v), 0);
      return { big: money(tot, false), cls: 'inc', sub: r.owe.filter(([, v]) => v > 0.004).slice(0, 3).map(([id, v]) => `${nm(id)} ${money(v, false)}`).join(' · ') + (me < -0.004 ? `${tot ? ' · ' : ''}you owe ${money(-me, false)}` : '') || 'Nobody owes anything ✓', lbl: 'owed to you' }; }
    if (r.pj) { const l = r.pj, v = cents(l.reduce((s, x) => s + x.s.p, 0)), one = l.length === 1 && l[0]; if (!l.length) return { big: '–', cls: '', lbl: 'No projects yet', sub: '' };
      return { big: pjSign(v), cls: v > 0 ? 'inc' : v < 0 ? 'exp' : '', lbl: (v > 0 ? 'profit' : v < 0 ? 'loss' : 'no profit or loss yet') + (one ? '' : ' in all'), sub: one ? pjLine(one.p, one.s) : l.slice(0, 3).map(x => `${esc(pjName(x.p))} ${x.s.ask ? '?' : pjSign(x.s.p)}`).join(' · ') }; }
    if (r.plan) {
      if (f.what === 'forecast') return { big: money(Math.abs(r.end), false), cls: r.end >= 0 ? 'inc' : 'exp', lbl: r.s.inc ? (r.end >= 0 ? 'saved by month end' : 'over by month end') : 'add your income to see this', sub: `If you keep spending ${money(r.pace, false)} a day · ${r.left} day${r.left === 1 ? '' : 's'} left` };
      const ok = r.after >= 0;
      return { big: r.s.inc ? (ok ? 'Yes' : 'Not really') : '?', cls: r.s.inc ? (ok ? 'inc' : 'exp') : '', lbl: `${money(f.amount || 0, false)}`, sub: !r.s.inc ? 'Add this month\'s income first, then the app can tell' : ok ? `You'd still have ${money(r.after, false)} for ${r.left} day${r.left === 1 ? '' : 's'} (${money(r.after / r.left, false)} a day)` : `You'd be ${money(-r.after, false)} over your plan this month` };
    }
    if (f.what === 'compare') { const d = r.total - r.vsTotal;
      return { big: money(r.total, false), cls: f.what === 'earned' ? 'inc' : 'exp', lbl: askWhen(f), sub: `${askWhenOf(f.vsFrom, f.vsTo)}: ${money(r.vsTotal, false)} · <b class="${d > 0 ? 'exp' : 'inc'}">${money(Math.abs(d), false)} ${d > 0 ? 'more' : 'less'}</b> now` }; }
    if (f.what === 'last') { const t = r.list[0]; if (!t) return { big: '–', cls: '', lbl: 'not found', sub: 'No entries match in this time' };
      const n = daysFrom(t.date, today()); return { big: money(t.amount, false), cls: 'exp', lbl: dayLabel(t.date), sub: `${n === 0 ? 'Today' : n === 1 ? 'Yesterday' : n + ' days ago'}${r.list.length > 1 ? ` · ${r.list.length} times in this time` : ''}` }; }
    if (f.what === 'top') return { big: r.top && r.top[0] ? money(r.top[0].v, false) : '–', cls: 'exp', lbl: r.top && r.top[0] ? (f.by === 'category' ? esc(catLabel(r.top[0].k)) : esc(r.top[0].k)) + ' is first' : 'nothing yet', sub: askWhen(f) };
    if (f.what === 'average') return { big: money(r.avg, false), cls: 'exp', lbl: `a ${f.per} on average`, sub: `${money(r.total, false)} in ${askWhen(f).toLowerCase()}` };
    const head = f.what === 'count' ? `${r.list.length} time${r.list.length === 1 ? '' : 's'}` : money(r.total, false);
    const cmp = r.prev == null || f.what === 'count' ? '' : Math.abs(r.total - r.prev) < 0.5 ? 'same as the ' + r.days + ' days before' : `<b class="${(r.total > r.prev) === (f.what === 'earned') ? 'inc' : 'exp'}">${money(Math.abs(r.total - r.prev), false)} ${r.total > r.prev ? 'more' : 'less'}</b> than the ${r.days} days before`;
    return { big: head, cls: f.what === 'earned' ? 'inc' : 'exp', lbl: f.what === 'earned' ? 'came in' : f.what === 'count' ? money(r.total, false) + ' in all' : f.what === 'biggest' ? 'spent · biggest first' : 'spent', sub: [`${r.list.length} entr${r.list.length === 1 ? 'y' : 'ies'}`, cmp].filter(Boolean).join(' · ') };
  }
  const askWords = (f) => String(f.words || '').split('|').filter(Boolean);
  const askThing = (f) => { const t = askWords(f).length > 1 ? f.meant || askWords(f)[0] : f.words; return t ? t[0].toUpperCase() + t.slice(1) : t; };
  const askTitle = (f) => f.title || [askThing(f) || (f.cats.length ? f.cats.map(id => splitEmoji(catLabel(id)).label || catLabel(id)).join(', ') : ''), { project: f.pjs && f.pjs.length === 1 && pjGet(f.pjs[0]) ? pjName(pjGet(f.pjs[0])) : 'My projects', owe: 'Who owes me', remind: 'Reminder', forecast: 'Saving this month', afford: 'Can I afford it?', top: f.by === 'category' ? 'Top categories' : 'Top shops', last: 'Last time', average: 'Average', compare: 'Compare', earned: 'Income', count: 'How many times', biggest: 'Biggest' }[f.what] || (f.words || f.cats.length ? '' : 'Spending'), ['owe', 'remind', 'forecast', 'afford', 'project'].includes(f.what) ? '' : askWhen(f)].filter(Boolean).join(' · ');
  function openAsk(start, preset) {
    if (!gemOn() && !preset) { toast('Ask uses Gemini. Turn it on first (free)'); return openGemini(); }
    let talks = [], rec = null, busy = false;
    sheet(`<div class="sheet-body ask"><div class="vo-head"><h3>${IC('sparkles', 20)} Ask</h3><span class="ask-hb"><button class="ask-new" id="ak-new">${IC('plus', 15)} New</button><button class="add-x" id="ak-x" aria-label="Close">${IC('x', 20)}</button></span></div>
      <div id="ak-box"></div></div>
      <div class="ed-foot ask-foot"><div class="ask-in"><input class="input" id="ak-in" placeholder="Example: last 7 days gift walata kiyada giye?" autocomplete="off" enterkeyhint="send"><button class="ask-mic" id="ak-mic" aria-label="Ask by voice">${IC('mic', 20)}</button><button class="ask-send" id="ak-send" aria-label="Ask">${IC('send', 18)}</button></div></div>`, { full: true, onMount: (el, close) => {
      const q = (s) => el.querySelector(s), box = q('#ak-box'), inp = q('#ak-in'), mic = q('#ak-mic');
      const nm = (id) => esc(accLabel(Store.account(id) || { name: '?' }));
      const ans = (k, x) => {
        const f = x.f, r = x.r, pinned = pins().some(p => p.q === x.q);
        const und = !f.words && !(x.out || []).length || ['afford', 'forecast', 'owe', 'remind'].includes(f.what) ? '' : `<div class="ask-und"><small>${IC('sparkles', 13)} ${f.meant ? `Gemini understood <b>“${esc(f.meant)}”</b> as these notes.` : 'Counting these notes.'} Tap one to leave it out or put it back.</small><div class="chip-row wrap">${askWords(f).map(w => `<button class="chip sel" data-word="${k}" data-w="${esc(w)}">${IC('check', 14)}${esc(w)}</button>`).join('')}${(x.out || []).map(w => `<button class="chip" data-word="${k}" data-w="${esc(w)}" data-back="1">${IC('plus', 14)}${esc(w)}</button>`).join('')}</div></div>`;
        const chips = ['afford', 'forecast'].includes(f.what) ? '' : und + `<div class="ask-fl">${['owe', 'remind'].includes(f.what) ? '' : `<button data-when="${k}">${IC('calendar', 14)}${esc(askWhen(f))}</button>`}${['owe', 'remind'].includes(f.what) ? `<span>${IC('user', 14)}${f.people.length ? f.people.map(nm).join(', ') : 'Everyone'}</span>` : `<button data-cats="${k}">${f.cats.length ? f.cats.map(id => esc(catLabel(id))).join(', ') : IC('layout-grid', 14) + 'All categories'}</button>`}${f.accs.map(id => `<span>${nm(id)}</span>`).join('')}${f.what === 'earned' ? `<span>${IC('plus', 14)}Income</span>` : ''}</div>`;
        const acts = (extra) => `<div class="ask-acts">${extra || ''}${PINNABLE.includes(f.what) ? `<button class="chip ${pinned ? 'sel' : ''}" data-pin="${k}">${IC(pinned ? 'pin-off' : 'pin', 15)}${pinned ? 'Pinned' : 'Pin to Home'}</button>` : ''}</div>`;
        const next = `<div class="ask-next">${askNext(f).map((n, j) => `<button data-fu="${k}" data-j="${j}">${IC('corner-down-right', 14)}${esc(n[0])}</button>`).join('')}</div>`;
        if (f.what === 'remind') {
          const owing = r.owe.filter(([, v]) => v > 0.004);
          if (!owing.length) return chips + `<div class="ask-ans"><b class="inc">${IC('circle-check', 22)} Nobody owes you</b><small>${f.people.length ? f.people.map(nm).join(', ') + ' owes you nothing right now' : 'All settled'}</small></div>` + next;
          const i = Math.min(x.who || 0, owing.length - 1), [pid, v] = owing[i], since = oweSince(pid), lang = x.lang || f.lang || 'en', msg = remindText(cleanName(Store.account(pid)), v, since, lang, !!x.soft);
          return chips + `<div class="ask-ans"><small>${nm(pid)} owes you</small><b class="inc">${money(v, false)}</b><small>${since ? `Since ${dayLabel(since).replace(/^\w+ · /, '')} · ${daysFrom(since, today())} days` : ''}</small>
            ${owing.length > 1 ? `<div class="chip-row wrap ask-who">${owing.map(([id], j) => `<button class="chip ${j === i ? 'sel' : ''}" data-who="${k}" data-j="${j}">${nm(id)}</button>`).join('')}</div>` : ''}
            <div class="ask-msg">${esc(msg)}</div>
            <div class="seg small ask-lang">${[['en', 'English'], ['si', 'සිංහල'], ['singlish', 'Singlish']].map(([c, l]) => `<button data-lang="${k}" data-l="${c}" class="${lang === c ? 'on' : ''}">${l}</button>`).join('')}</div>
            <div class="ask-acts"><a class="chip wa" href="https://wa.me/?text=${encodeURIComponent(msg)}" target="_blank" rel="noopener">${IC('message-circle', 15)}WhatsApp</a><button class="chip" data-copy="${k}">${IC('copy', 15)}Copy</button><button class="chip" data-soft="${k}">${IC('refresh-cw', 15)}${x.soft ? 'Friendlier' : 'Softer'}</button></div>
            <p class="ask-priv">${IC('shield-check', 13)} Written on your phone. The amount is never sent anywhere.</p></div>` + next;
        }
        if (r.owe) return chips + `<div class="ask-ans">${r.owe.length ? r.owe.map(([id, v]) => `<div class="ask-owe"><b class="${v >= 0 ? 'inc' : 'exp'}">${money(Math.abs(v))}</b><small>${Math.abs(v) < 0.005 ? `${nm(id)} · all settled ✓` : v > 0 ? `${nm(id)} owes you` : `You owe ${nm(id)}`}</small></div>`).join('') : '<small>Nobody owes anything ✓</small>'}${acts()}</div>` + next;
        const h = askHead(f, r);
        if (r.pj) return `<div class="ask-ans"><small>${esc(askTitle(f))}</small><b class="${h.cls}">${h.big}</b><small>${h.lbl}</small>${r.pj.map(x => pjRow(x.p)).join('')}${acts()}</div>` + next;
        if (r.plan) return `<div class="ask-ans"><small>${esc(askTitle(f))}</small><b class="${h.cls}">${h.big}</b><small>${h.lbl}</small><small>${h.sub}</small>
          ${r.s.inc ? `<div class="ask-plan"><div><span>Income this month</span><b>${money(r.s.inc, false)}</b></div><div><span>Spent so far</span><b class="exp">${money(r.s.exp, false)}</b></div>${r.s.toPay + r.s.reserve > 0 ? `<div><span>Bills and needs still to pay</span><b>${money(r.s.toPay + r.s.reserve, false)}</b></div>` : ''}<div><span>Left to spend</span><b class="${r.s.left >= 0 ? 'inc' : 'exp'}">${money(r.s.left, false)}</b></div></div>` : ''}${acts()}</div>` + next;
        if (f.what === 'top') return chips + `<div class="ask-ans"><small>${esc(askTitle(f))}</small>${(r.top || []).length ? `<div class="ask-top">${r.top.map((e, j) => `<div><span><i>${j + 1}</i>${f.by === 'category' ? esc(catLabel(e.k)) : esc(e.k)}<small>${e.n} time${e.n === 1 ? '' : 's'}</small></span><b>${money(e.v, false)}</b><em style="width:${Math.round(e.v / r.top[0].v * 100)}%"></em></div>`).join('')}</div>` : '<small>No entries match.</small>'}${acts()}</div>` + next;
        const shown = (f.what === 'compare' ? [] : r.list).slice(0, x.all ? 200 : f.what === 'last' ? 3 : 6);
        const cmpBars = f.what === 'compare' ? `<div class="ask-vs"><div><span>${esc(askWhen(f))}</span><i style="width:${Math.round(r.total / Math.max(r.total, r.vsTotal, 1) * 100)}%"></i><b>${money(r.total, false)}</b></div><div><span>${esc(askWhenOf(f.vsFrom, f.vsTo))}</span><i class="old" style="width:${Math.round(r.vsTotal / Math.max(r.total, r.vsTotal, 1) * 100)}%"></i><b>${money(r.vsTotal, false)}</b></div></div>` : '';
        return chips + `<div class="ask-ans"><small>${esc(askTitle(f))}</small><b class="${h.cls}">${h.big}</b><small>${h.lbl}${h.sub ? ' · ' + h.sub : ''}</small>${cmpBars}${['spent', 'earned', 'count', 'biggest', 'average'].includes(f.what) ? askBars(r.list, f.from, f.to, f.what === 'earned') : ''}
          ${acts(r.list.length && f.what !== 'compare' ? `<button class="chip" data-show="${k}">${IC('list', 15)}${x.open ? 'Hide' : 'Show'} ${r.list.length} entr${r.list.length === 1 ? 'y' : 'ies'}</button>` : '')}</div>`
          + (x.open || f.what === 'last' || f.what === 'biggest' ? (shown.length ? `<section class="day ask-list">${shown.map(t => txRow(t)).join('')}</section>${r.list.length > shown.length ? `<button class="link-btn ask-all" data-all="${k}">Show all ${r.list.length}</button>` : ''}` : '<p class="muted small center">No entries match.</p>') : '') + next;
      };
      const paint = () => {
        q('#ak-new').style.visibility = talks.length ? '' : 'hidden';
        if (!talks.length) {
          const rc = askRecent();
          box.innerHTML = `<p class="muted small">Ask anything about your own entries, in සිංහල, Singlish or English.</p>
            <div class="ask-orb"><button id="ak-big" class="${rec ? 'rec' : ''}" aria-label="Tap and ask">${rec ? IC('square', 30) : IC('mic', 34)}</button><b>${rec ? 'Listening… tap to stop' : busy ? 'Thinking…' : 'Tap and ask'}</b></div>
            ${rc.length ? `<label class="lbl">Recent</label><div class="chip-row wrap">${rc.map(x => `<button class="chip" data-q="${esc(x)}">${IC('history', 15)}${esc(x)}</button>`).join('')}</div>` : ''}
            <label class="lbl">Try</label>${['මේ මාසේ කෑමට කීයද ගියේ?', 'PickMe walata kiyada giye?', 'Who owes me money?', 'Can I afford 5000 this month?', 'Top 5 shops last 3 months'].map(x => `<button class="ask-sug" data-q="${esc(x)}">${IC('message-circle', 15)}${esc(x)}</button>`).join('')}
            <p class="ask-priv">${IC('lock', 13)} Gemini sees only your question, with your category, account and project names and the words in your notes. Your entries, amounts and balances are counted on this phone and never sent.</p>`;
        } else box.innerHTML = talks.map((x, k) => `<div class="ask-q">${esc(x.q)}</div>${x.wait ? `<div class="ask-ans wait"><small>${IC('sparkles', 14)} Thinking…</small></div>` : x.err ? `<div class="vo-ask vo-busy"><p><b>${esc(x.err)}</b></p>${x.busy ? `<div class="vo-qb"><button class="on" data-retry="${k}">${IC('refresh-cw', 15)} Try again</button></div>` : ''}</div>`
          : x.f.question && x.f.options.length && !x.r ? `<div class="vo-ask"><p><b>${esc(x.f.question)}</b></p><div class="vo-qb">${x.f.options.map((o, j) => `<button data-opt="${k}" data-j="${j}">${esc(o)}</button>`).join('')}</div></div>` : ans(k, x)}`).join('')
          + (rec || busy ? `<div class="ask-q wait">${rec ? 'Listening… tap ■ to stop' : 'Thinking…'}</div>` : '');
        mic.innerHTML = rec ? IC('square', 18) : IC('mic', 20); mic.classList.toggle('rec', !!rec);
        const big = q('#ak-big'); if (big) big.onclick = talk;
        const T = (b, k) => talks[+b.dataset[k]];
        $$('[data-q]', box).forEach(b => b.onclick = () => ask(b.dataset.q));
        $$('[data-retry]', box).forEach(b => b.onclick = () => { const x = T(b, 'retry'); talks.splice(+b.dataset.retry, 1); ask(x.text, x.audio); });
        $$('[data-opt]', box).forEach(b => b.onclick = () => { const x = T(b, 'opt'); ask(`${x.q} (${x.f.options[+b.dataset.j]})`, null, true); });
        $$('[data-all]', box).forEach(b => b.onclick = () => { T(b, 'all').all = true; paint(); });
        $$('[data-show]', box).forEach(b => b.onclick = () => { const x = T(b, 'show'); x.open = !x.open; paint(); });
        $$('[data-word]', box).forEach(b => b.onclick = () => { const x = T(b, 'word'), w = b.dataset.w, l = askWords(x.f); x.out = x.out || [];
          if (b.dataset.back) { x.out = x.out.filter(o => o !== w); l.push(w); } else { if (l.length === 1) return toast('Keep at least one note'); x.out.push(w); l.splice(l.indexOf(w), 1); }
          x.f.words = l.join('|'); x.r = askRun(x.f); paint(); });
        $$('[data-when]', box).forEach(b => b.onclick = () => { const x = T(b, 'when');
          pickList('Which time?', `<div class="chip-row wrap">${ASK_TIMES.map((tm, j) => `<button class="chip" data-pick="${j}">${tm[0]}</button>`).join('')}</div>`, (j) => { const [a2, b2] = askTime(ASK_TIMES[+j]); x.f.from = a2; x.f.to = b2; x.f.title = ''; x.r = askRun(x.f); paint(); }); });
        $$('[data-cats]', box).forEach(b => b.onclick = () => { const x = T(b, 'cats');
          pickCategory(x.f.what === 'earned' ? 'income' : 'expense', (id) => { x.f.cats = id === 'turn' ? [] : [id]; x.f.title = ''; x.r = askRun(x.f); paint(); }, 'All categories'); });
        $$('[data-fu]', box).forEach(b => b.onclick = () => { const x = T(b, 'fu'), n = askNext(x.f)[+b.dataset.j]; if (!n) return; const f = { ...n[1] }; talks.push({ q: n[0], f, r: askRun(f) }); paint(); });
        $$('[data-pin]', box).forEach(b => b.onclick = () => { const x = T(b, 'pin'), l = pins(), at = l.findIndex(p => p.q === x.q);
          if (at >= 0) { l.splice(at, 1); pinsSave(l); toast('Removed from Home'); }
          else { const f = { ...x.f, question: '', options: [] }, tm = askTimeOf(f), vs = f.what === 'compare' ? (f.vsFrom === mStart(...monthOf(...curMonth(), 1)) ? 'month' : 'before') : null;
            l.push({ id: Store.uid(), q: x.q, title: askTitle({ ...f, title: '' }).replace(/ · [^·]*$/, '') || x.q, f, tm, vs }); pinsSave(l); toast('Pinned to Home, under Your cards'); }
          render(); paint(); });
        $$('[data-lang]', box).forEach(b => b.onclick = () => { T(b, 'lang').lang = b.dataset.l; paint(); });
        $$('[data-soft]', box).forEach(b => b.onclick = () => { const x = T(b, 'soft'); x.soft = !x.soft; paint(); });
        $$('[data-who]', box).forEach(b => b.onclick = () => { T(b, 'who').who = +b.dataset.j; paint(); });
        $$('[data-copy]', box).forEach(b => b.onclick = async () => { const m = b.closest('.ask-ans').querySelector('.ask-msg').textContent; try { await navigator.clipboard.writeText(m); toast('Copied. Paste it in WhatsApp or SMS'); } catch (e) { toast('Could not copy. Long-press the message instead'); } });
        bindTxRows(box);
        const sb = el.closest('.sheet'); if (talks.length && sb) { const last = box.querySelectorAll('.ask-q'); const lq = last[last.length - 1]; if (lq) sb.scrollTop = Math.max(0, lq.offsetTop - 60); }
      };
      async function ask(text, audio, again) {
        text = String(text || '').trim(); if (!text && !audio) return toast('Type or say a question first');
        if (busy) return; if (!navigator.onLine) return toast('No internet. Ask needs Gemini');
        busy = true; inp.value = '';
        const x = { q: text || '…', wait: true, text, audio }; talks.push(x); paint();
        try {
          const f = await askRead(text, audio); x.q = f.heard || text; x.f = f; x.wait = false;
          if (!again) askKeep(x.q);
          if (!(f.question && f.options.length)) x.r = askRun(f);
        } catch (e) { x.wait = false; x.err = e.message; x.busy = !!e.busy; }
        busy = false; paint();
      }
      async function talk() {
        if (busy) return;
        if (rec) { const r = rec; rec = null; const a = await r.stop(true); if (!a || a.secs < 0.8) { paint(); return toast('Too short. Tap, ask, then tap ■'); } return ask('', a); }
        if (!canRecord()) return toast('This phone can\'t record here. Type your question');
        try { rec = await recStart(); } catch (e) { return toast(/denied|NotAllowed|Permission/i.test(e.name + e.message) ? 'Allow the microphone: phone Settings → Apps → MoneyTalk → Permissions' : 'Could not use the microphone'); }
        paint(); setTimeout(() => { if (rec) talk(); }, 30000);
      }
      mic.onclick = talk;
      q('#ak-send').onclick = () => ask(inp.value);
      inp.onkeydown = (e) => { if (e.key === 'Enter') ask(inp.value); };
      q('#ak-new').onclick = () => { talks = []; paint(); inp.focus(); };
      q('#ak-x').onclick = close;
      el.closest('.sheet-wrap')._onClose = () => { if (rec) { rec.stop(false); rec = null; } };
      if (preset) { const f = pinNow(preset); talks.push({ q: preset.q, f, r: askRun(f) }); }
      paint();
      if (start) ask(start);
    } });
  }
  function openEditor(tx, presetDate, presetAccount, draft, type, pj) {   // pj = the project this money is for
    if (tx) tx = splitMain(tx) || tx;   // a friend's part opens the payment it belongs to
    const editing = !!tx;
    const d = D();
    const st = tx ? { ...tx } : { type: type || 'expense', amount: 0, date: presetDate || today(), note: '' };
    if (st.type === 'adjust') return editAdjust(tx);
    if (draft) for (const k of ['type', 'amount', 'date', 'accountId', 'toAccountId', 'note', 'categoryId']) if (draft[k] != null && draft[k] !== '') st[k] = draft[k];
    st.note = st.note || '';
    let sp = splitState(tx) || (draft && draft.sp ? JSON.parse(JSON.stringify(draft.sp)) : null); if (sp) { st.amount = sp.total; if (sp.by) st.accountId = ''; }   // the screen shows the whole payment
    let expr = editing || draft ? (+st.amount ? String(+(+st.amount).toFixed(2)) : '') : '';
    let tags = [...(tx && tx.tags || draft && draft.tags || [])];
    let topId = null, subId = null, subRow = false, catTouched = !!st.categoryId, repeat = false;
    if (st.categoryId) { const top = Store.topCategory(st.categoryId); topId = top && top.id; subId = st.categoryId !== topId ? st.categoryId : null; subRow = !subId; }
    pj = pjOfCat(st.categoryId) || (pj && pjGet(pj) ? pj : null);
    const lastAcc = (t) => localStorage.getItem('lastAcc_' + t);
    const firstAcc = (skip) => { const ord = (a) => ((d.groups.find(g => g.id === a.groupId) || {}).order || 0) * 1000 + (a.order || 0); return (d.accounts.filter(a => !a.hidden && a.id !== skip).sort((a, b) => ord(a) - ord(b))[0] || {}).id; };
    const usualFor = (t) => t === 'transfer' ? (Store.account(lastAcc(t)) ? lastAcc(t) : '') : usualAcc(t) || '';
    if (!st.accountId && !(draft && draft.accAsk)) st.accountId = presetAccount || usualFor(st.type) || firstAcc();
    let nwTouched = !!(tx && tx.nw), nwChoice = tx && tx.nw || null;
    if (draft && draft.nw) { nwTouched = true; nwChoice = draft.nw; }
    const oldFee = st.type === 'transfer' && editing ? Store.feeTx(tx) : null;
    let feeAmt = oldFee ? oldFee.amount : (draft && draft.fee) || 0;
    let feeTouched = !!(oldFee || (draft && (draft.fee || draft.feeKnown)) || editing), feeGuess = null;

    sheet(`<div class="add">
      <div class="add-top"><button class="add-x" id="ed-close" aria-label="Close">✕</button>
        <div class="add-seg">${['expense', 'income', 'transfer'].map(t => `<button data-type="${t}">${t[0].toUpperCase() + t.slice(1)}</button>`).join('')}</div>
        ${editing || draft ? '' : `<button class="ai-orb" id="ed-voice" aria-label="Say it: add by voice"><b>${IC('mic', 22)}</b><s>${IC('sparkles', 12)}</s></button>`}</div>
      <button class="add-amt" id="ed-amtbox" aria-label="Amount"><small>${esc(d.settings.currency)}</small><b id="ed-amt">0</b><em id="ed-eq"></em></button>
      <div class="add-mid">
        ${draft && draft.banner ? `<div class="sms-banner">${esc(draft.banner)}</div>` : draft ? `<div class="sms-banner">📩 Filled from your bank SMS${draft.dupe ? ' · <b>looks already added!</b>' : ''} — check it${draft.type === 'transfer' || draft.categoryId ? '' : ', pick a category'}, tap Save</div>` : ''}
        <div id="ed-top"><div id="ed-pj"></div></div><div id="ed-hist"></div><div id="ed-cats"></div><div id="ed-accs"></div><div id="ed-date"></div><div id="ed-nw"></div><div id="ed-fee"></div><div id="ed-extra"></div>${draft && draft.onRemove ? `<div class="add-two"><button class="add-b del" id="ed-rm">${IC('trash-2', 16)} Remove</button></div>` : ''}
        ${editing ? `<div class="add-two">${tx.type === 'expense' && !tx.feeOf ? `<button class="add-b" id="ed-sub">${IC('repeat', 16)} ${subOf(tx) ? 'Subscription' : 'It repeats'}</button>` : ''}${tx.type === 'expense' && !tx.feeOf && shopFor(tx) ? `<button class="add-b" id="ed-shop">🛍️ All ${esc(shopFor(tx).name.slice(0, 14))}</button>` : ''}
          <button class="add-b" id="ed-dup">${IC('copy-plus', 16)} Duplicate</button><button class="add-b del" id="ed-del">${IC('trash-2', 16)} Delete</button></div>` : ''}
      </div>
      <div class="add-pad">${['1', '2', '3', '⌫', '4', '5', '6', '+', '7', '8', '9', '−', '.', '0', '00', '='].map((k, i) => `<button data-k="${k}" class="${i % 4 === 3 ? 'op' : ''}">${k}</button>`).join('')}</div>
      <div class="add-foot">${editing || draft ? '' : '<button class="add-again" id="ed-again">Save &amp;<br>add another</button>'}<button class="save-big" id="ed-save">${draft && draft.hold ? '✓ Done' : '✓ Save'}</button></div>
    </div>`, { full: true, onMount: (el, close) => {
      const q = (s) => el.querySelector(s), box = q('.add'), isNew = !editing && (!draft || !!draft.fx);
      const evalExpr = () => Math.round((expr.replace(/−/g, '-').match(/[+-]?[0-9.]+/g) || []).reduce((s, p) => s + (parseFloat(p) || 0), 0) * 100) / 100;
      function paintAmount() {
        const s = expr.replace(/\d+(\.\d*)?/g, (n) => { const [a, b] = n.split('.'); return a.replace(/(\d)(?=(\d{3})+$)/g, '$1,') + (b == null ? '' : '.' + b); });
        q('#ed-amt').textContent = s || '0'; q('#ed-amt').className = s.length > 15 ? 'xs' : s.length > 9 ? 's' : '';
        q('#ed-eq').textContent = /\d[+−]\d/.test(expr) ? '= ' + money(evalExpr(), false) : '';
        if (sp) paintSplit();
      }
      const spTotal = () => Math.max(0, evalExpr()), spOn = () => sp && st.type === 'expense';
      let padOpen = true;
      const setPad = (open) => { padOpen = open; box.classList.toggle('nopad', !open); };
      const row = (id, badge, small, text, cls = '') => `<button class="big-row ${cls}" id="${id}">${badge}<span><small>${small}</small>${text}</span><u>›</u></button>`;
      const usual = {}, cur = () => subId || topId;

      function setCat(id, fromRow) {
        const top = Store.topCategory(id); topId = top.id; subId = id !== top.id ? id : null; subRow = fromRow || !subId; catTouched = true; if (pjOfCat(id) !== pj) { pj = pjOfCat(id); paintPj(); } paintCats();
      }
      // which project this money is for: only when Projects are on, or the entry has one already
      function paintPj() {
        const box = q('#ed-pj'), p = pjGet(pj), on = st.type !== 'transfer' && (!!p || !!pjActive().length), top = q('#ed-top');
        top.classList.toggle('duo', on); if (on) top.append(q('#ed-date')); else q('#ed-accs').after(q('#ed-date'));   // side by side with the date, so it takes no extra space
        if (top.dataset.on !== String(on)) { top.dataset.on = on; paintDate(); }
        if (!on) { box.innerHTML = ''; return; }
        box.innerHTML = row('ed-proj', p ? `<i class="badge emoji">${esc(pjEmoji(p))}</i>` : `<i class="badge li-b">${IC('chart-column', 18)}</i>`, 'Project', esc(p ? pjName(p) : 'None'));
        q('#ed-proj').onclick = () => pickProject(pj, (id) => { if (id === pj) return; pj = id; topId = subId = null; subRow = false; catTouched = !!id; paintPj(); paintCats(); });
      }
      function paintCats() {
        if (st.type === 'transfer') { q('#ed-hist').innerHTML = q('#ed-cats').innerHTML = q('#ed-nw').innerHTML = ''; return; }
        const uk = st.type + (pj || ''), l = usual[uk] = usual[uk] || usualCats(st.type, 4, pj), sel = subRow ? topId : cur(), shown = !sel || l.includes(sel) ? l : [sel, ...l.slice(0, 3)];
        const subs = topId && subRow ? d.categories.filter(c => c.parentId === topId && (!c.deleted || c.id === subId)).sort((a, b) => a.order - b.order) : [];
        q('#ed-cats').innerHTML = `<div class="add-cats">${shown.map(id => { const c = Store.category(id), top = Store.topCategory(id), ic = Icons.forName(top.name, top.type), e = splitEmoji(c.name).emoji || splitEmoji(top.name).emoji;
          return `<button data-cat="${esc(id)}" class="${id === sel ? 'on' : ''}"><i>${Icons.svg(ic, 27, e)}</i><span>${esc(splitEmoji(c.name).label.replace(/\s*-\s*(needs|wants)$/i, ''))}</span></button>`; }).join('')}<button data-cat=""><i class="li-i">${IC(pj ? 'plus' : 'search', 24)}</i><span>All</span></button></div>
          ${subs.length ? `<div class="add-subs">${subs.map(s => `<button class="chip ${s.id === subId ? 'sel' : ''}" data-sub="${esc(s.id)}">${esc(splitEmoji(s.name).label)}</button>`).join('')}</div>` : ''}`;
        $$('[data-cat]', el).forEach(b => b.onclick = () => b.dataset.cat ? setCat(b.dataset.cat) : pickCategory(st.type, async (id) => {
          if (id !== 'turn') return setCat(id);
          const n = await UI.prompt('New category', '', 'e.g. 🍕 Food'); if (!n) return;
          await Store.upsertCategory({ name: n, type: st.type, parentId: null, ...(pj ? { pj } : {}) }); setCat(d.categories[d.categories.length - 1].id);
        }, '＋ New category', st.note, { pj }));
        $$('[data-sub]', el).forEach(b => b.onclick = () => setCat(b.dataset.sub === subId ? topId : b.dataset.sub, true));
        paintHist(); paintNw();
      }
      // from a bank SMS: what this shop had before, or the two places your template is not sure about
      const before = draft && st.type !== 'transfer' && st.note ? shopHistory(st.note, st.type).slice(0, 2) : [], histType = st.type;
      const hist = before.length > 1 ? before : draft && st.type === 'expense' && st.note ? askCats(shopOf(st.note), st.date, draft.tm).map(id => [id, 0]) : [];
      function paintHist() {
        const h = q('#ed-hist'); if (hist.length < 2 || st.type !== histType) { h.innerHTML = ''; return; }
        h.innerHTML = `<p class="add-h">${esc(shopOf(st.note) || 'This shop')} · ${before.length > 1 ? 'you used before' : 'which one?'}</p><div class="add-two">${hist.map(([id, n]) => `<button class="add-b ${cur() === id ? 'on' : ''}" data-hist="${esc(id)}">${esc(catLabel(id))}${n ? ` (${n})` : ''}</button>`).join('')}</div>`;
        $$('[data-hist]', h).forEach(b => b.onclick = () => setCat(b.dataset.hist));
      }
      function paintNw() {
        if (st.type !== 'expense' || pj) { q('#ed-nw').innerHTML = ''; return; }
        const v = nwTouched ? nwChoice : cur() ? catNw(cur()) : null;
        q('#ed-nw').innerHTML = `<div class="add-two nw"><button class="add-b need ${v === 'need' ? 'on' : ''}" data-nw="need">${IC('circle-check', 17)} Need</button><button class="add-b want ${v === 'want' ? 'on' : ''}" data-nw="want">${IC('heart', 17)} Want</button></div>`;
        $$('[data-nw]', el).forEach(b => b.onclick = () => { nwTouched = true; nwChoice = v === b.dataset.nw ? null : b.dataset.nw; paintNw(); });
      }
      function paintAccs() {
        const name = (id) => { const a = Store.account(id); return a ? [accBadge(a), esc(accLabel(a))] : ['<i class="badge emoji">👛</i>', 'Pick the account']; };
        const btn = (id, small, acc) => row(id, name(acc)[0], small, name(acc)[1], Store.account(acc) ? '' : 'ask');
        const pick = (key, title, o) => () => chooseAccount(title, { cur: st[key], type: st.type, ...o }, (id) => { st[key] = id; paintAccs(); });
        if (st.type === 'transfer') {
          if ((!st.toAccountId && !(draft && (draft.toNo || draft.toAsk))) || (st.toAccountId && st.toAccountId === st.accountId)) st.toAccountId = firstAcc(st.accountId);
          q('#ed-accs').innerHTML = `<div class="add-ft">${btn('ed-acc', 'From', st.accountId)}<button class="add-swap" id="ed-swap" aria-label="Swap From and To">⇅</button>${btn('ed-to', 'To', st.toAccountId)}</div>`;
          q('#ed-to').onclick = pick('toAccountId', 'Where did it go?', { to: true, skip: st.accountId });
          q('#ed-swap').onclick = () => { [st.accountId, st.toAccountId] = [st.toAccountId, st.accountId]; paintAccs(); };
        } else if (spOn() && sp.by) { q('#ed-accs').innerHTML = btn('ed-acc', 'Paid by', sp.by); q('#ed-acc').onclick = goSplit; paintFee(); return; }
        else q('#ed-accs').innerHTML = btn('ed-acc', st.type === 'income' ? 'Into account' : 'Paid from', st.accountId);
        q('#ed-acc').onclick = pick('accountId', st.type === 'transfer' ? 'From which account?' : st.type === 'income' ? 'Into which account?' : 'Paid from', { ids: draft && draft.accAsk && draft.accAsk.ids });
        paintFee();
      }
      function paintDate() {
        q('#ed-date').innerHTML = row('ed-day', `<i class="badge li-b">${IC('calendar', 20)}</i>`, 'Date', esc(q('#ed-top').classList.contains('duo') ? dayLabel(st.date).replace(/ · .*/, '') : dayLabel(st.date)));
        q('#ed-day').onclick = () => chooseDay(st.date, (v) => { st.date = v; paintDate(); });
      }
      // the fee you paid last time you moved money between these same two accounts
      function lastFee(fromId, toId) {
        const isFeeCat = (id) => { const c = id && Store.category(id), t = id && Store.topCategory(id); return /fee/i.test(((c || {}).name || '') + ' ' + ((t || {}).name || '')); };
        const past = d.txs.filter(t => t.type === 'transfer' && t.accountId === fromId && t.toAccountId === toId && (!editing || t.id !== tx.id)).sort(sortTx);
        for (const t of past) { const f = Store.feeTx(t); if (f) return { amount: f.amount, date: t.date }; }        // saved with the transfer
        for (const t of past.slice(0, 15)) {                                                                       // or a bank fee that same day
          const f = d.txs.find(x => x.type === 'expense' && x.date === t.date && x.accountId === fromId && isFeeCat(x.categoryId) && x.amount < Math.max(500, t.amount * 0.05));
          if (f) return { amount: f.amount, date: t.date };
        }
        return null;
      }
      function paintFee() {
        if (st.type !== 'transfer') { q('#ed-fee').innerHTML = ''; return; }
        if (!feeTouched) { feeGuess = lastFee(st.accountId, st.toAccountId); feeAmt = feeGuess ? feeGuess.amount : 0; }
        q('#ed-fee').innerHTML = `<label class="big-row"><i class="badge emoji">💸</i><span>Transfer fee<small>${!feeTouched && feeGuess ? `same as ${esc(dayLabel(feeGuess.date))}` : 'if the bank took one'}</small></span><input id="ed-feein" type="text" inputmode="decimal" placeholder="0" value="${feeAmt ? +feeAmt.toFixed(2) : ''}" autocomplete="off"></label>`;
        const f = q('#ed-feein'); f.oninput = () => { feeTouched = true; const v = parseFloat(f.value.replace(/,/g, '')); feeAmt = v > 0 ? Math.round(v * 100) / 100 : 0; };
        f.onfocus = () => { if (padOpen) { setPad(false); f.onblur = () => setPad(true); } f.select(); };
      }
      // shared with friends: only when you tap it
      const splitText = () => { if (!spOn()) return IC('users', 16) + ' Split'; const c = splitCalc(sp, spTotal()), n = sp.who.length; return `${IC('users', 16)} ${n > 1 ? n + ' friends' : esc(accLabel(Store.account(sp.who[0])))} <small>${sp.how === 'half' ? money(c.me, false) + ' each' : 'you ' + money(c.me, false)}</small>`; };
      function paintSplit() { const b = q('#ed-split'); if (b) { b.innerHTML = splitText(); b.classList.toggle('on', !!spOn()); } }
      function goSplit() { const v = spTotal(); if (!(v > 0)) { setPad(true); toast('Enter the amount first'); return; } openSplit(v, spOn() ? sp : null, (s) => { sp = s; paintAccs(); paintSplit(); }); }
      // shop, note, tags: only when you want them
      function paintExtra() {
        const s = st.type !== 'transfer' && (st.note || st.shop) && shopFor({ type: st.type, note: st.note, shop: st.shop }), sub = [st.shop, st.fx, tags.map(g => '#' + g).join(' '), repeat && 'repeats'].filter(Boolean).join(' · ');
        const has = st.note || sub, share = st.type === 'expense' && !(tx && tx.feeOf);   // Split takes the place of ＋ More when the note is there (the note opens the same page)
        q('#ed-extra').innerHTML = `<div class="add-two">${share ? '<button class="add-b more" id="ed-split"></button>' : ''}${has ? `<button class="add-b" data-more ${share ? 'id="ed-more"' : ''}><span class="add-n">${s ? shopChip(s.k) || '🛍️ ' : '📝 '}${esc(st.note || '')} <small>${esc(sub)}</small></span></button>` : ''}${has && share ? '' : `<button class="add-b more" id="ed-more" data-more>＋ More${has ? '' : ` <small>${st.type === 'transfer' ? 'note' : 'shop, note, tags'}</small>`}</button>`}</div>`;
        if (share) { paintSplit(); q('#ed-split').onclick = goSplit; }
        $$('[data-more]', el).forEach(b => b.onclick = openMore);
      }
      function openMore() {
        const cid = cur(), n = new Map(); for (const t of d.txs) if (t.type === st.type && t.note && !t.feeOf && (st.type === 'transfer' ? t.accountId === st.accountId && t.toAccountId === st.toAccountId : !cid || t.categoryId === cid)) n.set(t.note, (n.get(t.note) || 0) + 1);
        const usualNotes = [...n].sort((a, b) => b[1] - a[1]).slice(0, 8).map(x => x[0]), money2 = st.type !== 'transfer', all = [...new Set([...tags, ...allTags().slice(0, 8)])], was = st.note;
        sheet(`<div class="sheet-body more-sheet"><h3>More details</h3>
          <label class="lbl">${money2 ? 'Shop or note' : 'Note'}</label><input class="input" id="mo-note" placeholder="${money2 ? 'e.g. Keells' : 'What was it for?'}" value="${esc(st.note)}" autocomplete="off">
          <div class="chip-row wrap">${usualNotes.map(x => `<button class="chip" data-note="${esc(x)}">${esc(x)}</button>`).join('')}${st.type === 'expense' ? `<button class="chip ghost" id="mo-shop">${IC('store', 15)} Shops</button>` : ''}</div>
          ${money2 ? '<label class="lbl">Tags <span class="lbl-hint">only if you want them</span></label><div class="chip-row wrap" id="mo-tags"></div>' : ''}
          ${st.type === 'expense' && !editing ? `<button class="big-row" id="mo-rep" role="checkbox"><i class="badge li-b">${IC('repeat', 20)}</i><span>It repeats<small>a subscription or a monthly bill</small></span><u></u></button>` : ''}
          ${!editing && !draft ? `<button class="big-row" id="ed-sms"><i class="badge li-b">${IC('message-square', 20)}</i><span>Fill from a bank SMS<small>${Native.on ? 'the amount and shop come from the message' : 'copy the message first'}</small></span><u>›</u></button>` : ''}
          <button class="btn primary block" id="mo-ok">Done</button></div>`, { onMount: (m, shut) => {
            const note = m.querySelector('#mo-note'), setNote = (v) => { st.note = note.value = v; };
            note.oninput = () => { st.note = note.value; }; note.onkeydown = (e) => { if (e.key === 'Enter') shut(); };
            $$('[data-note]', m).forEach(b => b.onclick = () => setNote(b.dataset.note));
            const sh = m.querySelector('#mo-shop'); if (sh) sh.onclick = () => pickShop(shopOf(st.note), setNote);
            const rep = m.querySelector('#mo-rep'); if (rep) rep.onclick = () => { repeat = !repeat; rep.classList.toggle('on', repeat); rep.lastChild.textContent = repeat ? '✓' : ''; }; if (rep && repeat) { repeat = false; rep.onclick(); }
            const sms = m.querySelector('#ed-sms'); if (sms) sms.onclick = () => { shut(); close(); setTimeout(() => fromSms(), 260); };
            const tagBox = m.querySelector('#mo-tags'), paintTags = () => { if (!tagBox) return;
              tagBox.innerHTML = all.map(g => `<button class="chip ${tags.includes(g) ? 'sel' : ''}" data-tg="${esc(g)}">#${esc(g)}</button>`).join('') + '<button class="chip ghost" data-tg="">＋ tag</button>';
              $$('[data-tg]', tagBox).forEach(b => b.onclick = async () => { let g = b.dataset.tg;
                if (!g) { g = normTag(await UI.prompt('New tag', '', 'e.g. trip')); if (!g) return; if (!all.includes(g)) all.push(g); if (tags.includes(g)) return; }
                tags = tags.includes(g) ? tags.filter(x => x !== g) : [...tags, g]; paintTags(); }); };
            paintTags(); m.querySelector('#mo-ok').onclick = shut;
            m.closest('.sheet-wrap')._onClose = () => {
              st.note = st.note.trim();
              if (st.type === 'expense' && st.note !== was && !catTouched) { const c = guessCategory(shopOf(st.note), st.date); if (c) { setCat(c); catTouched = false; } }   // a shop you know: its category
              paintExtra();
            };
          } });
      }
      function paintAll() {
        $$('[data-type]', el).forEach(b => b.classList.toggle('on', b.dataset.type === st.type)); box.dataset.type = st.type;
        paintAmount(); paintPj(); paintCats(); paintAccs(); paintDate(); paintExtra();
      }

      async function save(mode) {
        const dup = mode === 'dup', amount = evalExpr();
        if (!(amount > 0)) { setPad(true); toast('Enter an amount'); return; }
        if (st.type !== 'transfer' && !topId) { toast('Choose a category'); const c = q('.add-cats'); c.classList.remove('shake'); void c.offsetWidth; c.classList.add('shake'); c.scrollIntoView({ block: 'nearest' }); return; }
        const cut = spOn() ? splitCalc(sp, amount) : null, by = cut && sp.by;
        if (cut && splitBad(sp, amount)) { toast(splitBad(sp, amount)); goSplit(); return; }
        if (!by && !Store.account(st.accountId)) { toast('Choose an account'); return; }
        if (st.type === 'transfer' && (!st.toAccountId || st.toAccountId === st.accountId)) { toast(st.toAccountId ? 'Choose two different accounts' : 'Pick where the money went (To)'); return; }
        if (draft && draft.hold) {   // a voice card: the changes go back to the card, nothing is saved yet
          const v = st.type === 'expense' && !pj ? (nwTouched ? nwChoice : catNw(cur())) : null;
          draft.hold({ type: st.type, amount, date: st.date, note: st.note.trim(), categoryId: st.type === 'transfer' ? null : cur(), accountId: by || st.accountId, toAccountId: st.type === 'transfer' ? st.toAccountId : null, nw: v, tags: st.type !== 'transfer' ? tags : [], sp: cut ? JSON.parse(JSON.stringify(sp)) : null });
          close(); return;
        }
        const smsAt = draft && draft.tm ? new Date(st.date + 'T' + draft.tm).getTime() : 0;
        const out = {
          id: dup ? undefined : st.id, type: st.type, amount: cut ? cut.me : amount, date: st.date, note: st.note.trim(),
          accountId: by || st.accountId, time: editing && !dup ? st.time : smsAt || Date.now(),
        };
        if (st.type === 'transfer') out.toAccountId = st.toAccountId; else out.categoryId = cur();
        if (st.type === 'expense' && !pj) { const v = nwTouched ? nwChoice : catNw(cur()); if (v) out.nw = v; }
        if (st.type !== 'transfer' && (tags.length || tx && tx.tags)) out.tags = tags;
        if (editing && !dup) for (const k of ['shop', 'fx', 'ref']) if (st[k]) out[k] = st[k];   // from a bank SMS
        if (draft && draft.ref && !editing && out.type === 'expense') out.ref = draft.ref;
        if (dup) out.date = today();
        if (tx && !dup && isLost(tx) && out.type === 'expense' && out.accountId === tx.accountId) out.lost = true;   // still money this person won't pay back

        const savedBefore = savedIn(myTxs().filter(t => inPeriod(t, S.y, S.m)));
        if (cut) out.split = { how: sp.how, ...(by ? { by, who: sp.who, val: cut.val } : {}), ...(sp.how === 'percent' ? { pct: sp.pct } : {}) };
        const oldParts = editing && !dup ? splitParts(tx) : [], oldTx = editing ? JSON.parse(JSON.stringify([tx, ...splitParts(tx)])) : null;
        if (cut || oldParts.length) {   // my part and my friends' parts: saved together, or not at all
          const parts = cut && !by ? sp.who.filter(id => cut.val[id] > 0).map(id => ({ ...(oldParts.find(p => p.toAccountId === id) || {}), type: 'transfer', amount: cut.val[id], date: out.date, time: out.time, accountId: out.accountId, toAccountId: id, note: out.note })) : [];
          await Store.saveSplit(out, parts);
        } else await Store.upsertTx(out);
        // transfer fee = its own expense from the "From" account, linked to the transfer
        const prevFee = dup ? null : oldFee;
        if (st.type === 'transfer' && feeAmt > 0) {
          const cat = await feeCategory();
          await Store.upsertTx({ ...(prevFee || {}), id: prevFee ? prevFee.id : undefined, type: 'expense', amount: feeAmt, date: out.date,
            accountId: out.accountId, categoryId: prevFee && Store.category(prevFee.categoryId) ? prevFee.categoryId : cat.id,
            note: 'Transfer fee' + (out.note ? ' · ' + out.note : ''), time: out.time + 1, feeOf: out.id, nw: (prevFee && prevFee.nw) || 'need' });
        } else if (prevFee) await Store.deleteTx(prevFee.id);
        if (!by) localStorage.setItem('lastAcc_' + st.type, st.accountId);
        [S.y, S.m] = monthOfDate(out.date);
        close(); toast(dup ? 'Duplicated for today' : editing ? 'Updated' : mode === 'again' ? 'Saved ✓ Add the next one' : 'Saved'); render();
        if (mode === 'again') setTimeout(() => openEditor(null, out.date, null, null, out.type, pj), 240);
        else if (!dup && shPeople(D().txs.find(t => t.id === out.id) || out).length && (!editing || shShared(out, oldTx))) setTimeout(() => offerShare(D().txs.find(t => t.id === out.id) || out, editing), 450);
        else if (repeat && out.type === 'expense') setTimeout(() => editSub(null, D().txs.find(t => t.id === out.id) || out), 260);
        // remember "this account number = that account" for the next bank SMS
        if (draft && draft.toNo && out.type === 'transfer' && out.toAccountId && !editing) {
          D().settings.smsMap = Object.assign({}, D().settings.smsMap, { [draft.toNo]: out.toAccountId }); await Store.save();
        }
        if (draft && draft.accAsk && !editing && !by) { ownLearn(draft, out.accountId); await Store.save(); }
        // first SMS from this card: remember which account it belongs to
        if (draft && draft.cardNo && !by && (out.type === 'expense' || (out.type === 'transfer' && draft.toNo === 'ATM')) && !editing && !cardsOf(Store.account(out.accountId)).includes(draft.cardNo)) {
          D().accounts.forEach(a => { if (cardsOf(a).includes(draft.cardNo)) a.cardNo = cardsOf(a).filter(c => c !== draft.cardNo).join(', '); });
          const ca = Store.account(out.accountId); ca.cardNo = [...cardsOf(ca), draft.cardNo].join(', '); await Store.save();
          toast(`Saved · card ••${draft.cardNo} = ${ca.name} from now on`);
        }
        await subLearn(out);
        if (draft && draft.onSaved && !editing) draft.onSaved(out);
        if (!editing) afterSaveFx(out, savedBefore);
        // salary just came in: offer to move the savings share right away
        const topC = st.type === 'income' && topId ? Store.category(topId) : null;
        if (!editing && !mode && topC && /salary/i.test(topC.name) && !isSavings(Store.account(out.accountId))) {
          const savs = D().accounts.filter(x => !x.hidden && isSavings(x));
          if (savs.length) {
            const usedIn = (x) => D().txs.filter(t => t.type === 'transfer' && t.toAccountId === x.id).length;
            const sav = savs.sort((p, q2) => usedIn(q2) - usedIn(p))[0], T = saveTarget();
            const amt = Math.max(100, Math.round(amount * T / 100 / 100) * 100);
            setTimeout(async () => {
              if (await UI.confirm('Pay yourself first 🐷', `Move ${money(amt, false)} (${T}% of this salary) to ${sav.name} now?`, 'Move it'))
                setTimeout(() => openEditor(null, null, null, { type: 'transfer', amount: amt, accountId: out.accountId, toAccountId: sav.id,
                  note: 'Savings', banner: '🐷 Pay yourself first — change the amount if you like, then tap Save' }), 260);
            }, 450);
          }
        }
        if (Drive.silent() && Drive.due(D())) setTimeout(() => driveBackup(true), 600);
      }

      $$('[data-type]', el).forEach(b => b.onclick = () => {
        if (st.type === b.dataset.type) return;
        st.type = b.dataset.type; topId = null; subId = null; subRow = false; catTouched = false;
        if (!editing && usualFor(st.type)) st.accountId = usualFor(st.type);
        paintAll();
      });
      $$('[data-k]', el).forEach(b => b.onclick = () => {
        const k = b.dataset.k, last = expr.split(/[+−]/).pop();
        if (navigator.vibrate) navigator.vibrate(8);
        if (k === '⌫') expr = expr.slice(0, -1);
        else if (k === '=') { const v = evalExpr(); expr = v > 0 ? String(v) : ''; }
        else if (k === '+' || k === '−') { if (/\d$/.test(expr)) expr += k; }
        else if (k === '.') { if (!last.includes('.')) expr += last ? '.' : '0.'; }
        else if (/\.\d\d$/.test(last) || expr.replace(/\D/g, '').length > 12 || (k === '00' && !last)) return;
        else expr = last === '0' ? expr.slice(0, -1) + (k === '00' ? '0' : k) : expr + (k === '00' && /\.\d$/.test(last) ? '0' : k);
        paintAmount();
      });
      let saving = false; const once = (mode) => async () => { if (saving) return; saving = true; try { await save(mode); } finally { saving = false; } };   // a double tap saves once
      q('#ed-save').onclick = once(); if (q('#ed-again')) q('#ed-again').onclick = once('again');
      q('#ed-close').onclick = close;
      if (q('#ed-rm')) q('#ed-rm').onclick = () => { close(); draft.onRemove(); };
      if (q('#ed-voice')) q('#ed-voice').onclick = () => { close(); setTimeout(() => openVoice(st.type === 'income' ? 'income' : 'expense'), 60); };
      // phone Back button: a number pad you opened by hand closes first
      el.closest('.sheet-wrap')._back = () => { if (padOpen && !isNew) { setPad(false); return true; } return false; };
      q('#ed-amtbox').onclick = () => setPad(isNew || !padOpen);
      setPad(isNew);   // dollars: straight to the number pad
      if (editing) {
        q('#ed-del').onclick = async () => {
          if (!await UI.confirm('Delete this transaction?', splitParts(tx).length ? `${splitNames(tx)}: the split is deleted too. This cannot be undone.` : 'This cannot be undone.', 'Delete', true)) return;
          await Store.deleteTx(st.id); close(); toast('Deleted'); render();
        };
        q('#ed-dup').onclick = once('dup');
        const sb = q('#ed-sub'); if (sb) sb.onclick = () => { close(); setTimeout(() => subOf(tx) ? editSub(subOf(tx)) : editSub(null, tx), 230); };
        const sh = q('#ed-shop'); if (sh) sh.onclick = () => { close(); setTimeout(() => showShop(shopFor(tx).k), 230); };
      }
      // everything fits without scrolling: when it does not, the rows get smaller, then the keys
      const mid = q('.add-mid'), fit = () => { if (/INPUT|TEXTAREA/.test((document.activeElement || {}).tagName)) return; if (box.dataset.fh !== String(innerHeight)) { box.dataset.fh = innerHeight; box.classList.remove('t1', 't2', 't3'); } for (const c of ['t1', 't2', 't3']) { if (mid.scrollHeight - mid.clientHeight < 2) return; box.classList.add(c); } };
      paintAll(); fit();
      new MutationObserver(fit).observe(mid, { childList: true, subtree: true }); if (window.ResizeObserver) new ResizeObserver(fit).observe(mid);
    } });
  }

  // money that is gone and nobody knows where: its own category, made the first time it is needed
  async function lostCategory() {
    const find = () => D().categories.find(c => c.type === 'expense' && !c.deleted && !c.pj && /forgotten spending/i.test(c.name));
    if (!find()) await Store.upsertCategory({ name: '🤷 Forgotten spending', type: 'expense', parentId: null });
    return find().id;
  }
  // Correct a balance, and say what the difference was: real spending / income (with a category), forgotten spending, or only a correction.
  // opts.diff: the difference is already known (bank SMS). opts.tx: an old adjustment to change.
  function openAdjust(id, opts = {}) {
    const a = Store.account(id), bal = Store.balances()[id] || 0, old = opts.tx, fixed = old ? old.amount : opts.diff, person = isPerson(a);
    let diff = fixed || 0, how = person || old ? 'fix' : 'count', cat = null, side = '', day = old ? old.date : opts.date || today();
    sheet(`<div class="sheet-body adj"><h3>${IC('scale', 18)} ${old ? 'Balance adjustment' : 'Adjust balance'}</h3>
      <p class="muted small">${esc(a ? splitEmoji(a.name).label : '')}${old ? ' · ' + esc(dayLabel(old.date)) : ` · the app says ${money(bal)}`}</p>
      ${fixed == null ? `<label class="lbl">Real balance now</label><input class="input adj-in" inputmode="decimal" value="${bal.toFixed(2)}">` : ''}
      <div class="adj-more"></div></div>`, { onMount: (el, close) => {
      const box = el.querySelector('.adj-more'), inp = el.querySelector('.adj-in');
      const paint = () => {
        const type = diff < 0 ? 'expense' : 'income', out = type === 'expense', amt = money(Math.abs(diff), false);
        if (side !== type) { side = type; cat = null; if (how === 'lost') how = 'count'; }
        if (Math.abs(diff) < 0.005) { box.innerHTML = '<p class="muted small">Type the real balance. The app works out the difference.</p>'; return; }
        const usual = usualCats(type, 5), shown = !cat || usual.includes(cat) ? usual : [cat, ...usual.slice(0, 4)];
        const opt = (k, ic, t, d) => `<button class="adj-opt ${how === k ? 'on' : ''}" data-how="${k}" aria-pressed="${how === k}"><i>${IC(ic, 18)}</i><span><b>${t}</b><small>${d}</small></span><em></em></button>`;
        box.innerHTML = `<div class="adj-diff"><span>${out ? 'Missing money' : 'Extra money'}</span><b class="${out ? 'exp' : 'inc'}">${out ? '−' : '+'}${amt}</b></div>
          ${person ? '' : `<label class="lbl">What was it?</label>${opt('count', out ? 'receipt' : 'banknote', out ? 'I spent it' : 'I received it', out ? 'Counts as an expense' : 'Counts as income')}
          ${how === 'count' ? `<div class="chip-row wrap adj-cats">${shown.map(c => `<button class="chip ${cat === c ? 'sel' : ''}" data-cat="${esc(c)}">${esc(catLabel(c))}</button>`).join('')}<button class="chip ghost" data-cat="">More ›</button></div>` : ''}
          ${out ? opt('lost', 'search', "I don't know", 'Counts as "Forgotten spending"') : ''}
          ${opt('fix', 'scale', 'Only fix the balance', 'Not in spending, income or budgets')}
          ${how === 'fix' ? '' : `<button class="big-row adj-day"><i class="badge li-b">${IC('calendar', 20)}</i><span><small>Date</small>${esc(dayLabel(day))}</span><u>›</u></button>`}`}
          <div class="adj-foot"><button class="btn primary block adj-save" ${how === 'count' && !cat ? 'disabled' : ''}>${how === 'fix' ? (old ? 'Keep as it is' : 'Fix balance') : how === 'lost' ? 'Save as forgotten spending' : !cat ? 'Pick a category' : `Save as ${type}`}</button>
          ${old ? '<button class="link-btn danger-t adj-del">Delete adjustment</button>' : ''}</div>`;
        $$('[data-how]', box).forEach(b => b.onclick = () => { how = b.dataset.how; paint(); });
        $$('[data-cat]', box).forEach(b => b.onclick = () => { if (b.dataset.cat) { cat = b.dataset.cat; paint(); } else pickCategory(type, (c) => { cat = c; paint(); }); });
        const db = box.querySelector('.adj-day'); if (db) db.onclick = () => chooseDay(day, (v) => { day = v; paint(); });
        const del = box.querySelector('.adj-del');
        if (del) del.onclick = async () => { await Store.deleteTx(old.id); close(); toast('Deleted'); render(); };
        box.querySelector('.adj-save').onclick = async (e) => {
          e.currentTarget.disabled = true;
          if (how === 'fix' && old) return close();
          const t = old ? { ...old } : { accountId: id, date: opts.date || today(), time: Date.now(), note: opts.note || 'Balance adjustment' };
          if (how === 'fix') Object.assign(t, { type: 'adjust', amount: +diff.toFixed(2) });
          else {
            const c = how === 'lost' ? await lostCategory() : cat;
            Object.assign(t, { type, amount: +Math.abs(diff).toFixed(2), categoryId: c, date: day });
            const v = out && catNw(c); if (v) t.nw = v;
          }
          await Store.upsertTx(t); close(); render();
          toast(how === 'fix' ? 'Balance updated' : how === 'lost' ? 'Saved as forgotten spending' : `Saved as ${type}`);
        };
      };
      if (inp) {
        inp.onfocus = () => inp.select();
        inp.oninput = () => { const v = inp.value.replace(/,/g, '').trim(); diff = v === '' || isNaN(+v) ? 0 : Math.round((+v - bal) * 100) / 100; paint(); };
      }
      paint();
    } });
  }
  const editAdjust = (tx) => openAdjust(tx.accountId, { tx });

  // ---------- sync with Money Manager ----------
  let importMode = 'merge';
  $('#file-import').onchange = async (e) => {
    const f = e.target.files[0]; e.target.value = '';
    const mode = importMode; importMode = 'merge';
    if (!f) return;
    try {
      toast('Reading backup…');
      const { data: inc, bytes } = await Importer.read(f);
      const cur = D();
      if (mode === 'replace' || cur.txs.length === 0 || !cur.settings.lastSync) {
        const ok = cur.txs.length === 0 || await UI.confirm('Replace all data?',
          `“${f.name}” has ${inc.txs.length} transactions. This replaces the ${cur.txs.length} transactions now in this app.`, 'Replace', true);
        if (!ok) return;
        for (const k of ['monthDay', 'monthFix', 'monthNo']) if (cur.settings[k]) inc.settings[k] = cur.settings[k];
        await Store.replace(inc);
        await Store.setBlob('mmTemplate', bytes);
        const latest = inc.txs.reduce((m, t) => t.date > m ? t.date : m, '');
        if (latest) [S.y, S.m] = monthOfDate(latest);
        goPage('home');
        toast(`Imported ${inc.txs.length} transactions ✓`);
        return;
      }
      if ((inc.settings.mmMaxUtime || 0) < (cur.settings.mmMaxUtime || 0) && !await UI.confirm('This backup looks older',
        'It is older than the last Money Manager backup you synced. Entries added in Money Manager since then could be removed here. Continue?', 'Merge anyway', true)) return;
      const st = Importer.merge(cur, inc);
      await Store.save();
      await Store.setBlob('mmTemplate', bytes);
      render();
      const pending = Store.pendingChanges();
      sheet(`<div class="sheet-body"><h3>✅ Synced from Money Manager</h3>
        <div class="sync-res"><span><b class="inc">${st.added}</b>new</span><span><b>${st.updated}</b>updated</span><span><b class="exp">${st.removed}</b>removed</span></div>
        ${st.keptLocal ? `<p class="muted small">${st.keptLocal} entr${st.keptLocal > 1 ? 'ies were' : 'y was'} deleted in Money Manager but changed here, so kept.</p>` : ''}
        ${pending ? `<p class="muted">You have <b>${pending}</b> change${pending > 1 ? 's' : ''} here that Money Manager doesn't have yet.</p>
          <div class="row-btns"><button class="btn ghost" data-a="no">Later</button><button class="btn primary" data-a="send">📤 Create file for Money Manager</button></div>`
          : `<p class="muted">Both apps now have the same entries.</p><div class="row-btns"><button class="btn primary" data-a="no">Done</button></div>`}
      </div>`, { onMount: (el, close) => {
        el.querySelector('[data-a=no]').onclick = close;
        const s = el.querySelector('[data-a=send]'); if (s) s.onclick = () => { close(); exportMmbak(); };
      } });
    } catch (err) { console.error(err); toast('Import failed: ' + err.message); }
  };

  async function exportMmbak() {
    try {
      const tpl = await Store.getBlob('mmTemplate');
      if (!tpl) { toast('Do step 1 first: pick a Money Manager backup'); return; }
      toast('Building file…');
      const { bytes } = await Importer.toMmbak(D(), tpl);
      D().settings.lastExport = Date.now();
      await Store.save();
      await Store.setBlob('mmTemplate', bytes);
      const n = new Date(), p = UI.pad;
      const name = `MMGF(${p(n.getDate())}-${p(n.getMonth() + 1)}-${n.getFullYear()}-${p(n.getHours())}${p(n.getMinutes())}${p(n.getSeconds())}).mmbak`;
      const file = new File([bytes], name, { type: 'application/octet-stream' });
      // on phones, offer the share sheet (save to Drive / Files); otherwise download
      if (Native.on) await saveBlob(file, name);
      else if (navigator.canShare && navigator.canShare({ files: [file] }) && /Android|iPhone/i.test(navigator.userAgent)) {
        try { await navigator.share({ files: [file], title: name }); } catch (_) { download(file, name); }
      } else download(file, name);
      render();
      sheet(`<div class="sheet-body"><h3>📤 File ready: ${esc(name)}</h3>
        <p class="muted">Now open <b>Money Manager → More → Backup → Restore</b> and pick this file (it is in your <b>Downloads</b> folder, or wherever you saved it).</p>
        <p class="muted small">Restoring replaces Money Manager's data with this file, which already contains everything from both apps.</p>
        <div class="row-btns"><button class="btn primary" data-a="no">OK</button></div></div>`, { onMount: (el, close) => { el.querySelector('[data-a=no]').onclick = close; } });
    } catch (err) { console.error(err); toast('Could not create file: ' + err.message); }
  }
  async function saveBlob(blob, name) {
    if (!Native.on) return download(blob, name);
    try { await Native.saveFile(blob, name); } catch (e) { toast('Could not save: ' + e.message); }
  }
  function download(blob, name) {
    const a = document.createElement('a');
    a.href = URL.createObjectURL(blob); a.download = name;
    document.body.appendChild(a); a.click(); a.remove();
    setTimeout(() => URL.revokeObjectURL(a.href), 4000);
  }
  $('#file-restore').onchange = async (e) => {
    const f = e.target.files[0]; e.target.value = '';
    if (!f) return;
    try {
      let data = null; const text = await f.text(); try { data = JSON.parse(text); } catch (_) { /* not a .json: said below */ }
      if (!data || !Array.isArray(data.txs) || !Array.isArray(data.accounts)) throw new Error(text.startsWith('SQLite format 3') ? 'this is a Money Manager backup. Use “Pick Money Manager backup” for it.' : 'this is not a MoneyTalk backup (.json).');
      if (!await UI.confirm('Restore this backup?', `It has ${data.txs.length} transactions. Current data will be replaced.`, 'Restore')) return;
      await Store.replace(data); render(); toast('Backup restored ✓');
    } catch (err) { toast('Restore failed: ' + err.message); }
  };

  // ---------- shell ----------
  const views = { trans: [viewTrans, bindTrans], stats: [viewStats, bindStats], accounts: [viewAccounts, bindAccounts], more: [viewMore, bindMore] };
  function render() {
    const view = $('#view');
    document.body.classList.toggle('setup', inSetup());
    monthSettle();
    const [v, b] = views[S.tab];
    view.innerHTML = v();
    b(view);
    setTimeout(() => Motion.after(view, S.tab + S.page), 0);
    $$('.tabbar button').forEach(x => x.classList.toggle('active', x.dataset.tab === S.tab));
    $('#fab').style.display = '';   // it sits in the middle of the tab bar, so it never covers an entry
  }
  $$('.tabbar button').forEach(b => b.onclick = () => { if (b.dataset.tab === 'trans') return goPage('home'); S.tab = b.dataset.tab; S.searching = false; window.scrollTo(0, 0); render(); });
  $('#fab').onclick = () => { const p = S.tab === 'trans' && S.page === 'pj' && pjGet(S.pj); openEditor(null, null, null, null, null, p && !p.done ? p.id : null); };
  remRefresh(); Native.onDaily(remTap);
  document.addEventListener('visibilitychange', () => { if (document.visibilityState === 'visible') { remRefresh(); if (S.tab === 'trans' && !document.querySelector('.sheet-wrap.open')) render(); } });
  // SMS handed to the app: from Share (?sms=...) or from an automation app (#sms=... — the part after # never leaves the phone)
  function sharedSms() {
    let txt = '';
    const p = new URLSearchParams(location.search);
    txt = [p.get('sms'), p.get('smstitle')].filter(Boolean).join(' ');
    const h = location.hash.match(/^#sms=([\s\S]*)$/);
    if (h) { const raw = h[1].replace(/%(?![0-9A-Fa-f]{2})/g, '%25'); try { txt = decodeURIComponent(raw); } catch (e) { txt = h[1]; } }
    if (!txt.trim()) return;
    history.replaceState(null, '', location.pathname);
    document.querySelectorAll('#sheet-root .sheet-wrap').forEach(w => w.remove());
    setTimeout(() => fromSms(txt), 600);
  }
  sharedSms();
  // a friend's link: the website gets it as #add=..., the Android app as the link itself
  const gotShare = (raw) => Store.ready.then(() => { document.querySelectorAll('#sheet-root .sheet-wrap').forEach(w => w.remove()); setTimeout(() => openShared(raw), 500); });
  function sharedLink() { const h = location.hash.match(/^#add=(.*)$/); if (!h) return; history.replaceState(null, '', location.pathname); gotShare(h[1]); }
  sharedLink(); window.addEventListener('hashchange', sharedLink);
  Native.onLink(gotShare);
  window.addEventListener('hashchange', sharedSms);
  // Android app: Messages → Share → MoneyTalk, and new bank SMS
  Native.onShared(t => { document.querySelectorAll('#sheet-root .sheet-wrap').forEach(w => w.remove()); setTimeout(() => fromSms(t), 400); });
  Native.onResume(() => checkSms());
  Native.onSmsTap(() => checkSms().then(() => { if (smsCan.length && !smsFresh().length && !document.querySelector('.sheet-wrap.open')) { S.tab = 'trans'; return goPage('todo'); } if (!smsSt().on && !document.querySelector('.sheet-wrap.open')) return startScan(); if (smsNew.length && !document.querySelector('.sheet-wrap.open')) openSmsInbox(); }));

  // phone Back button with nothing open: close search, then go to Home, then "press again to exit"
  UI.onRootBack(() => {
    if (inSetup() && setup && setup.step === 1) { setup.step--; render(); return true; }
    if (S.searching) { S.searching = false; S.search = ''; render(); return true; }
    if (S.tab === 'trans' && /^pjs?$/.test(S.page)) { pjBack(); return true; }
    if (S.tab === 'trans' && /^goals?$/.test(S.page)) { glBack(); return true; }
    if (S.tab !== 'trans' || S.page !== 'home') { goPage('home'); return true; }
    toast('Press back again to exit'); return 'exit-next';
  });

  Native.onBack((exit) => LK.locked ? exit() : UI.nativeBack(exit));
  lkStart();

  if (Native.on) Store.mirror = { read: Native.liveRead, write: Native.liveWrite };
  Store.load().then(() => {
    // open on the month with the latest data if current month is empty
    const d = D(); [S.y, S.m] = curMonth();
    if (d.txs.length && !d.txs.some(t => inPeriod(t, S.y, S.m))) {
      const latest = d.txs.reduce((m, t) => t.date > m ? t.date : m, '');
      [S.y, S.m] = monthOfDate(latest);
    }
    render();
    // the phone closed the app while the voice screen was open: open it again with the cards
    if (localStorage.getItem('voiceOpen') === '1' && (vPending() || localStorage.getItem('voiceDraft'))) setTimeout(() => openVoice(), 300);
    const fix = Store.repaired;   // the saved file was damaged and has been repaired
    if (fix) setTimeout(() => sheet(`<div class="sheet-body"><h3>Your entries are back ✓</h3><p>The saved file on this phone was damaged. MoneyTalk repaired it by itself and brought back your <b>${fix.n.toLocaleString('en-US')}</b> entries.</p>
      ${fix.at ? `<p class="muted">They come from the safety copy of ${esc(fmtWhen(fix.at))}. Please check if something you added after that is missing.</p>` : ''}
      <div class="row-btns"><button class="btn primary" data-a="ok">OK</button></div></div>`, { onMount: (el, close) => { el.querySelector('[data-a=ok]').onclick = close; } }), 700);
    armAutoBackup();
    checkSms();
    setTimeout(webUpdated, 1500);
    Store.onSave = () => { remSoon(); baSoon(); }; baCheck(!localStorage.getItem('budSeen'));
    if (Native.on) {
      setTimeout(remAsk, 2500);
      Store.onSave = () => { remSoon(); baSoon(); if (D().txs.length) localStorage.removeItem('erased'); clearTimeout(copyT); copyT = setTimeout(() => { safetyCopyNow(); subNotify(); }, 5000); };
      Native.onPause(() => { if (remT) { clearTimeout(remT); remT = null; remRefresh(); } if (copyT) safetyCopyNow(); });
      offerCopy(); safetyCopyNow(); subNotify(); Native.onBill(billTap); Native.onBud(() => { document.querySelectorAll('#sheet-root .sheet-wrap').forEach(w => w.remove()); setTimeout(openBudgetView, 300); });
    }
    if (Native.on) Native.ready.then(() => { setTimeout(() => nativeUpdate(false), 4000); Native.onResume(() => nativeUpdate(false)); });
  }).catch(err => {   // could not read the saved data: say so, and never save over it
    console.error(err); toast('Could not open your data. Close the app and open it again.');
  });

  // updates: check for a new version on start and whenever the app comes back to the screen, then reload into it
  if ('serviceWorker' in navigator && location.protocol !== 'file:' && !Native.on) {
    const hadSw = !!navigator.serviceWorker.controller;
    navigator.serviceWorker.register('sw.js', { updateViaCache: 'none' }).then(reg => {
      const check = () => reg.update().catch(() => {});
      document.addEventListener('visibilitychange', () => { if (document.visibilityState === 'visible') check(); });
      setInterval(check, 30 * 60e3);
    }).catch(() => {});
    let reloaded = false;
    navigator.serviceWorker.addEventListener('controllerchange', () => {
      if (!hadSw || reloaded) return;
      reloaded = true;
      if (document.querySelector('.sheet-wrap')) { toast('App updated ✓ — reopen to see changes'); return; }   // don't lose a half-typed entry
      location.reload();
    });
  }
})();
