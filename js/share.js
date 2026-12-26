/* MoneyTalk: a loan, a split or a pay back inside a link. There is no server: everything is in the part after #,
   which browsers never send to the website. It is packed, not secret: whoever has the message can read it. */
const Share = (() => {
  const PAGE = 'https://bhagyawijenayake.github.io/add', F = '\x1f', R = '\x1e', MAX = 12;
  const rid = () => [...crypto.getRandomValues(new Uint8Array(8))].map(b => (b % 36).toString(36)).join('');
  const clean = (s, n) => [...String(s || '').replace(/[\x00-\x1f\x7f\u200e\u200f\u202a-\u202e\u2066-\u2069]/g, ' ').replace(/\s+/g, ' ').trim()].slice(0, n).join('');
  // 3 letters at the end of the link: a link that was cut or changed on the way is noticed
  const check = (s) => { let h = 7; for (let i = 0; i < s.length; i++) h = (h * 31 + s.charCodeAt(i)) >>> 0; return (h % 46656).toString(36).padStart(3, '0'); };
  const c36 = (n) => Math.round(n * 100).toString(36), n36 = (s) => /^-?[0-9a-z]{1,11}$/.test(s || '') ? parseInt(s, 36) / 100 : NaN;

  // x = { id, name, cur, bal, at, list: [{ sh, a, date, k, total, note }] }. a and bal are how the SENDER's account of the friend changed.
  // k: l = lent, b = paid back, s = paid for the other one
  function pack(x) {
    const s = [['1', x.id, clean(x.name, 24), clean(x.cur, 6), c36(x.bal), Math.floor(x.at / 1000).toString(36)].join(F),
      ...x.list.map(e => [e.sh, c36(e.a), e.date.slice(2).replace(/-/g, ''), e.k, e.total ? c36(e.total) : '', clean(e.note, 24)].join(F))].join(R);
    const b = btoa(String.fromCharCode(...new TextEncoder().encode(s))).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
    return b + check(b);
  }
  // null when it is not a whole, good link. Nothing in it is trusted
  function unpack(raw) {
    try {
      const m = /^[\w-]{12,4000}$/.exec(String(raw || '').trim()); if (!m) return null;
      const b = m[0].slice(0, -3); if (check(b) !== m[0].slice(-3)) return null;
      const s = new TextDecoder('utf-8', { fatal: true }).decode(Uint8Array.from(atob(b.replace(/-/g, '+').replace(/_/g, '/')), c => c.charCodeAt(0)));
      const [h, ...rows] = s.split(R).map(r => r.split(F));
      const x = { id: h[1], name: clean(h[2], 24), cur: clean(h[3], 6), bal: n36(h[4]), at: parseInt(h[5], 36) * 1000, list: [] }, big = (n) => !(Math.abs(n) < 1e10);
      if (h[0] !== '1' || !/^[a-z0-9]{8}$/.test(x.id) || !x.name || big(x.bal) || !(x.at > 0) || !rows.length || rows.length > MAX) return null;
      for (const r of rows) {
        const d = /^(\d\d)(\d\d)(\d\d)$/.exec(r[2] || ''), a = n36(r[1]), date = d && `20${d[1]}-${d[2]}-${d[3]}`, day = d && new Date(date + 'T00:00:00Z');
        if (!/^[a-z0-9]{8}$/.test(r[0]) || !a || big(a) || !d || isNaN(day) || day.toISOString().slice(0, 10) !== date || !/^[lbs]$/.test(r[3])) return null;
        if (x.list.some(e => e.sh === r[0])) return null;
        const total = r[4] ? n36(r[4]) : 0; x.list.push({ sh: r[0], a, date, k: r[3], total: total > 0 && !big(total) ? total : 0, note: clean(r[5], 24) });
      }
      return x;
    } catch (e) { return null; }
  }
  return { PAGE, rid, clean, pack, unpack, url: (x) => PAGE + '#' + pack(x) };
})();
