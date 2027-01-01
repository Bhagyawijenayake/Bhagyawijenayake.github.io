// One-time "Tidy up categories" for data that comes from Money Manager:
// "Food - Needs" becomes Food (marked as a Need), and Lending / Lend repayment become transfers to person accounts.
// run(data) changes the data object it is given and returns a log, so the preview runs on a copy.
const Tidy = (() => {
  const lc = (s) => (s || '').toLowerCase();

  const NW = /\s*-\s*(needs?|wants?)\s*$/i;
  // is there anything to tidy on this phone?
  function needed(d) {
    return d.categories.some(c => !c.deleted && !c.pj && !c.parentId &&
      (NW.test(c.name) || /lending|lend repayment/i.test(c.name)));
  }

  function run(d) {
    const log = { renamed: [], created: [], moved: [], removed: [], lending: [], accounts: [], corrections: [] };
    const now = Date.now();
    const live = (c) => c && !c.deleted;
    const top = (type, re) => d.categories.find(c => live(c) && !c.pj && c.type === type && !c.parentId && re.test(lc(c.name)));
    const subsOf = (p) => d.categories.filter(c => c.parentId === p.id);
    const touch = (c) => { c.utime = now; };
    const rename = (c, name, nw) => {
      if (!c) return c;
      if (c.name !== name) { log.renamed.push([c.name, name]); c.name = name; touch(c); }
      if (nw !== undefined) c.nw = nw;
      return c;
    };
    const remove = (c) => { if (!c) return; [c, ...subsOf(c)].forEach(x => { if (!x.deleted) { x.deleted = true; touch(x); } }); log.removed.push(c.name); };
    // ---------- "Food - Needs" → Food, marked as a Need ----------
    for (const c of d.categories.filter(c => live(c) && !c.pj && !c.parentId && NW.test(c.name)))
      rename(c, c.name.replace(NW, '').trim(), c.nw || (/need/i.test(c.name.match(NW)[1]) ? 'need' : 'want'));
    const E = (re) => top('expense', re), I = (re) => top('income', re);

    // ---------- lending -> transfers to person accounts ----------
    const lend = E(/lending/), repay = I(/lend repayment|repayment/);
    if (lend || repay) {
      let people = d.groups.find(g => /people/i.test(g.name));
      const accFor = (name) => {
        const key = lc(name).trim();
        // same name, else an existing "<name> Lending" style account, else any account containing the name
        const words = (x) => lc(x.name).split(/[^a-z0-9]+/);
        let a = d.accounts.find(x => lc(x.name).trim() === key)
          || d.accounts.find(x => words(x).includes(key) && /lend|loan/i.test(x.name))
          || d.accounts.find(x => words(x).includes(key));
        if (!a) {
          if (!people) { people = { id: Store.uid(), name: 'People', order: Math.max(0, ...d.groups.map(g => g.order || 0)) + 1 }; d.groups.push(people); }
          a = { id: Store.uid(), name: name.trim().replace(/^\w/, ch => ch.toUpperCase()), groupId: people.id, hidden: false,
                order: Math.max(0, ...d.accounts.map(x => x.order || 0)) + 1, utime: now };
          d.accounts.push(a); log.accounts.push(a.name + ' (new)');
        } else if (!seenAcc.has(a.id)) log.accounts.push(a.name);
        seenAcc.add(a.id);
        a.person = true;
        return a;
      };
      const seenAcc = new Set();
      const shift = new Map();   // account id -> { delta, last date } from the converted entries
      const convert = (cat, out) => {
        if (!cat) return;
        const ids = new Map([cat, ...subsOf(cat)].map(c => [c.id, c]));
        const per = {};
        d.txs.forEach(t => {
          const c = ids.get(t.categoryId); if (!c) return;
          const person = c.id === cat.id ? 'Other person' : c.name;
          const acc = accFor(person);
          if (t.mmUid) { (d.mmDeleted = d.mmDeleted || []).push(t.mmUid); d.settings.lastDelete = now; }
          const mine = t.accountId;
          delete t.mmUid; delete t.categoryId; delete t.nw;
          t.type = 'transfer'; t.utime = now;
          if (out) { t.accountId = mine; t.toAccountId = acc.id; } else { t.accountId = acc.id; t.toAccountId = mine; }
          const s = shift.get(acc.id) || { delta: 0, last: '' };
          s.delta += out ? t.amount : -t.amount; if (t.date > s.last) s.last = t.date; shift.set(acc.id, s);
          per[acc.name] = (per[acc.name] || 0) + 1;
        });
        Object.entries(per).forEach(([n, k]) => log.lending.push([out ? `Lent to ${n}` : `Paid back by ${n}`, k]));
        remove(cat);
      };
      convert(lend, true);
      convert(repay, false);
      // these old entries were made before the person accounts existed, and today's balances are already right:
      // one correction per person keeps every current balance exactly the same
      for (const [accId, s] of shift) {
        const amt = Math.round(-s.delta * 100) / 100;
        if (Math.abs(amt) < 0.005) continue;
        d.txs.push({ id: Store.uid(), type: 'adjust', amount: amt, accountId: accId, date: s.last, time: Date.parse(s.last) + 86399e3,
                     note: 'Old loans settled before this account (tidy-up)', utime: now, created: now });
        log.corrections.push([(d.accounts.find(a => a.id === accId) || {}).name, amt]);
      }
    }
    return log;
  }

  return { needed, run };
})();
