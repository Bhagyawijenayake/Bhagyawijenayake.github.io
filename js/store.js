// Data store: all data kept in one object, persisted to IndexedDB on this device.
const Store = (() => {
  const DB_NAME = 'pocket-ledger', STORE = 'kv', KEY = 'data';

  // what a new user starts with (everything can be renamed or removed in More → Categories)
  const START = [
    ['expense', '🍛 Groceries', 'need'],
    ['expense', '🍔 Eating out', 'want', ['Restaurants', 'Food delivery', 'Snacks & coffee']],
    ['expense', '🚖 Transport', 'need', ['Taxi', 'Fuel', 'Bus & train', 'Repairs & parking']],
    ['expense', '🏡 Home', 'need', ['Rent', 'Home items']],
    ['expense', '💡 Bills', 'need', ['Electricity', 'Water', 'Internet', 'Phone reload']],
    ['expense', '🧘 Health', 'need', ['Medicine', 'Doctor & hospital', 'Gym']],
    ['expense', '🛍 Shopping', 'want', ['Clothes', 'Electronics', 'Personal care']],
    ['expense', '🎉 Fun', 'want', ['Outings', 'Trips & hotels']],
    ['expense', '🤖 Subscriptions', 'want', ['AI tools', 'Streaming']],
    ['expense', '👪 Family', 'need'],
    ['expense', '🎁 Gifts & charity', 'ask'],
    ['expense', '📘 Education', 'need'],
    ['expense', '💳 Loans & EMI', 'need'],
    ['expense', '💵 Fees & fines', 'need', ['Bank fee', 'Fines']],
    ['income', '💼 Salary'], ['income', '🏅 Bonus'], ['income', '💻 Side income'], ['income', '🏦 Interest'], ['income', '🎁 Other income'],
  ];

  const emptyData = () => ({
    version: 1,
    settings: { currency: 'Rs.', importedFrom: null, importedAt: null },
    groups: [
      { id: 'g-cash', name: 'Cash', order: 1 },
      { id: 'g-bank', name: 'Bank Accounts', order: 2 },
      { id: 'g-save', name: 'Savings', order: 3 },
      { id: 'g-other', name: 'Others', order: 4 },
    ],
    accounts: [
      { id: 'a-cash', name: 'Cash', groupId: 'g-cash', order: 1, hidden: false },
    ],
    categories: [
      ...START.map(([type, name, nw, subs], i) => {
        const id = (type === 'income' ? 'ci' : 'ce') + i;
        return [{ id, name, type, parentId: null, order: i, deleted: false, ...(nw ? { nw } : {}) },
          ...(subs || []).map((s, k) => ({ id: id + '-' + k, name: s, type, parentId: id, order: k, deleted: false }))];
      }).flat(),
    ],
    txs: [],
  });

  let data = emptyData();
  let dbp = null;
  let loaded = false, markReady; const ready = new Promise(r => markReady = r);
  let onSave = null;   // called after every save (Android safety copy)
  // Android app: a second copy of the data in plain files, { read(), write(json, rev) }. Every save gets a higher number (data.rev),
  // so when the database comes back empty or behind, the newer one of the two is used
  let mirror = null, rev = 0, repaired = null;

  function openDb() {
    if (!dbp) dbp = new Promise((res, rej) => {
      const r = indexedDB.open(DB_NAME, 1);
      r.onupgradeneeded = () => r.result.createObjectStore(STORE);
      r.onsuccess = () => res(r.result);
      r.onerror = () => { dbp = null; rej(r.error); };
    });
    return dbp;
  }
  // a damaged database file keeps losing what is saved into it: throw the file away and start a new one
  async function freshDb() {
    let tpl; try { tpl = await getBlob('mmTemplate'); } catch (e) { }
    try { (await openDb()).close(); } catch (e) { }
    dbp = null;
    await new Promise((res, rej) => { const r = indexedDB.deleteDatabase(DB_NAME); r.onsuccess = r.onblocked = res; r.onerror = () => rej(r.error); });
    if (tpl) await setBlob('mmTemplate', tpl);
  }
  const good = (d) => !!d && Array.isArray(d.txs) && Array.isArray(d.accounts) && Array.isArray(d.categories);

  async function load() {
    const copy = mirror ? mirror.read().catch(e => { console.warn('second copy', e); return null; }) : null;
    let v, err = null;
    try {
      const db = await openDb();
      v = await new Promise((res, rej) => {
        const t = db.transaction(STORE).objectStore(STORE).get(KEY);
        t.onsuccess = () => res(t.result); t.onerror = () => rej(t.error);
      });
    } catch (e) { err = e; }
    // files that don't answer must not keep the app closed, unless they are all we have
    let c = await Promise.race([copy, new Promise(r => setTimeout(r, good(v) ? 3000 : 20000))]); if (!c || !good(c.data)) c = null;
    const was = good(v) ? v.txs.length : 0;
    if (c && !c.old && (!good(v) || (+c.data.rev || 0) > (+v.rev || 0))) {
      data = c.data;   // the files are newer, or the database lost everything
      if (data.txs.length && (!good(v) || data.txs.length !== was)) repaired = { n: data.txs.length, was };
    } else if (c && c.old && !good(v) && c.data.txs.length) {
      data = c.data; repaired = { n: data.txs.length, was, at: c.at };   // only a daily safety copy is left
    } else if (err) throw err;   // nothing to repair it with: never save over it
    else data = v || emptyData();
    rev = +data.rev || 0;
    loaded = true;
    if (data !== v && (c || err)) {
      try { if (!good(v)) await freshDb(); await save(); } catch (e) { console.warn('repair', e); }   // the files still have it: tried again at the next start
    } else if (mirror && v && (!c || c.old)) mirror.write(JSON.stringify(data), rev).catch(() => {});   // first start with this version
    markReady();
    if (navigator.storage && navigator.storage.persist) navigator.storage.persist().catch(() => {});
    return data;
  }

  async function save() {
    if (!loaded) throw new Error('Your data is still loading. Close the app and open it again.');
    data.rev = rev = Math.max(rev, +data.rev || 0) + 1;
    const file = mirror ? mirror.write(JSON.stringify(data), rev).then(() => true, e => { console.warn('second copy', e); return false; }) : null;
    try {
      const db = await openDb();
      await new Promise((res, rej) => {
        const t = db.transaction(STORE, 'readwrite', { durability: 'strict' });
        t.objectStore(STORE).put(data, KEY);
        t.oncomplete = res; t.onerror = t.onabort = () => rej(t.error);
      });
    } catch (e) { if (!file || !await file) throw e; console.warn('database', e); }   // saved in the files: the next start takes it from there
    if (onSave) onSave();
  }

  // extra binary storage (the last Money Manager backup, used as the base when writing a .mmbak)
  async function setBlob(key, value) {
    const db = await openDb();
    await new Promise((res, rej) => {
      const t = db.transaction(STORE, 'readwrite', { durability: 'strict' }); t.objectStore(STORE).put(value, key);
      t.oncomplete = res; t.onerror = () => rej(t.error);
    });
  }
  async function getBlob(key) {
    const db = await openDb();
    return new Promise((res, rej) => {
      const t = db.transaction(STORE).objectStore(STORE).get(key);
      t.onsuccess = () => res(t.result); t.onerror = () => rej(t.error);
    });
  }

  const uid = () => (crypto.randomUUID ? crypto.randomUUID() : Date.now().toString(36) + Math.random().toString(36).slice(2));

  // ---- lookups ----
  const get = () => data;
  const replace = (d) => { data = d; return save(); };
  const account = (id) => data.accounts.find(a => a.id === id);
  const category = (id) => data.categories.find(c => c.id === id);
  const topCategory = (id) => {
    let c = category(id);
    while (c && c.parentId) { const p = category(c.parentId); if (!p) break; c = p; }
    return c;
  };

  // signed effect of a tx on one account
  function effect(tx, accId) {
    switch (tx.type) {
      case 'income': return tx.accountId === accId ? tx.amount : 0;
      case 'expense': return tx.accountId === accId ? -tx.amount : 0;
      case 'adjust': return tx.accountId === accId ? tx.amount : 0;
      case 'transfer':
        return (tx.accountId === accId ? -tx.amount : 0) + (tx.toAccountId === accId ? tx.amount : 0);
    }
    return 0;
  }
  function balances() {
    const b = {};
    data.accounts.forEach(a => b[a.id] = 0);
    for (const t of data.txs) {
      if (t.type === 'transfer') {
        b[t.accountId] = (b[t.accountId] || 0) - t.amount;
        b[t.toAccountId] = (b[t.toAccountId] || 0) + t.amount;
      } else {
        const s = t.type === 'expense' ? -t.amount : t.amount;
        b[t.accountId] = (b[t.accountId] || 0) + s;
      }
    }
    return b;
  }

  // ---- mutations ----
  // utime = last time this item was changed here (used by sync to decide which side is newer)
  function putTx(tx) {
    tx.utime = Date.now();
    if (!tx.id) { tx.id = uid(); tx.created = Date.now(); data.txs.push(tx); }
    else {
      const i = data.txs.findIndex(t => t.id === tx.id);
      if (i >= 0) {
        const old = data.txs[i];
        for (const k of ['mmUid', 'mmInUid', 'mmPair', 'sh', 'shT', 'mineSh']) if (old[k] && !(k in tx)) tx[k] = old[k];
        if (old.goal && tx.type === 'transfer' && !('goal' in tx)) tx.goal = old.goal;
        data.txs[i] = tx;
      } else data.txs.push(tx);
    }
  }
  async function upsertTx(tx) { putTx(tx); await save(); }
  // many at once: one save
  async function addTxs(list) { const now = Date.now(); for (const t of list) data.txs.push(Object.assign(t, { created: now, utime: now })); await save(); }
  async function removeTxs(ids) { data.txs = data.txs.filter(t => !ids.has(t.id) && !(t.splitOf && ids.has(t.splitOf))); await save(); }
  // the fee expense that belongs to a transfer (made here, or by Money Manager)
  const feeTx = (tr) => tr && data.txs.find(t => t.type === 'expense' && (t.feeOf === tr.id || (t.feeOfMm && t.feeOfMm === tr.mmUid)));
  function dropTx(id) {
    const t = data.txs.find(x => x.id === id);
    const fee = t && t.type === 'transfer' && feeTx(t);
    if (fee && fee.id !== id) dropTx(fee.id);
    if (t && t.split) data.txs.filter(x => x.splitOf === id).forEach(x => dropTx(x.id));   // the friends' parts of a shared payment
    if (t && t.sh) data.settings.shSkip = [...(data.settings.shSkip || []), t.sh].slice(-200);   // deleted here: the friend's next link does not tick it again
    if (t && t.mmUid) {   // remember, so sync removes it in Money Manager too
      (data.mmDeleted = data.mmDeleted || []).push(t.mmUid);
      data.settings.lastDelete = Date.now();
    }
    data.txs = data.txs.filter(t => t.id !== id);
  }
  async function deleteTx(id) { dropTx(id); await save(); }
  // a shared payment: my part (tx) and one transfer for each friend, in one save. Parts that are not in the list any more are removed
  async function saveSplit(tx, parts) {
    putTx(tx); const keep = new Set(parts.map(p => p.id).filter(Boolean));
    data.txs.filter(x => x.splitOf === tx.id && !keep.has(x.id)).forEach(x => dropTx(x.id));
    for (const p of parts) putTx(Object.assign(p, { splitOf: tx.id }));
    await save();
  }

  async function upsertAccount(a) {
    a.utime = Date.now();
    if (!a.id) { a.id = uid(); a.order = Math.max(0, ...data.accounts.map(x => x.order || 0)) + 1; data.accounts.push(a); }
    else Object.assign(account(a.id), a);
    await save();
  }
  async function upsertCategory(c) {
    c.utime = Date.now();
    if (!c.id) { c.id = uid(); c.deleted = false; c.order = Math.max(0, ...data.categories.map(x => x.order || 0)) + 1; data.categories.push(c); }
    else Object.assign(category(c.id), c);
    await save();
  }

  // how many local changes have not been sent to Money Manager yet
  function pendingChanges() {
    const since = data.settings.lastExport || 0;
    const dels = (data.settings.lastDelete || 0) > since ? (data.mmDeleted || []).length : 0;
    return data.txs.filter(t => !t.mmUid || (t.utime || 0) > since).length + dels
      + data.accounts.filter(a => !a.mmUid || (a.utime || 0) > since).length
      + data.categories.filter(c => !c.mmUid || (c.utime || 0) > since).length;
  }

  return { START, ready, set onSave(f) { onSave = f; }, set mirror(m) { mirror = m; }, get repaired() { return repaired; }, load, save, get, replace, uid, account, category, topCategory, effect, balances,
           upsertTx, addTxs, removeTxs, deleteTx, saveSplit, feeTx, upsertAccount, upsertCategory, emptyData, setBlob, getBlob, pendingChanges };
})();
