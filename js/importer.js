// Two-way sync with the Money Manager app through its ".mmbak" backup files (SQLite databases).
//   read()    : .mmbak  -> our data format
//   merge()   : combine a fresh .mmbak with what is already in this app
//   toMmbak() : write this app's data into a .mmbak that Money Manager can restore
const Importer = (() => {
  let sqlPromise = null;
  const sql = () => sqlPromise || (sqlPromise = initSqlJs({ locateFile: f => 'vendor/' + f }));
  const TX_TYPES = [0, 1, 3, 4, 7, 8];

  function rows(db, q, params) {
    const st = db.prepare(q); if (params) st.bind(params);
    const out = []; while (st.step()) out.push(st.getAsObject()); st.free();
    return out;
  }
  const has = (db, table) => rows(db, `select name from sqlite_master where type='table' and name=?`, [table]).length > 0;

  async function open(bytes) {
    const SQL = await sql();
    const head = new TextDecoder().decode(bytes.slice(0, 15));
    if (head !== 'SQLite format 3') throw new Error('This file is not a Money Manager backup (.mmbak).');
    const db = new SQL.Database(bytes);
    if (!has(db, 'INOUTCOME') || !has(db, 'ASSETS')) { db.close(); throw new Error('Backup is missing the transactions table.'); }
    return db;
  }

  // ---------- read ----------
  async function read(file) {
    const bytes = new Uint8Array(await file.arrayBuffer());
    const db = await open(bytes);
    try { return { data: convert(db, file.name), bytes }; } finally { db.close(); }
  }

  function convert(db, fileName) {
    const d = Store.emptyData();
    d.groups = []; d.accounts = []; d.categories = []; d.txs = []; d.mmDeleted = [];

    if (has(db, 'CURRENCY')) {
      const main = rows(db, 'select SYMBOL from CURRENCY where IS_MAIN_CURRENCY=1 limit 1')[0];
      if (main && main.SYMBOL) d.settings.currency = main.SYMBOL;
    }
    const groupRows = has(db, 'ASSETGROUP') ? rows(db, 'select uid, ACC_GROUP_NAME, ORDERSEQ, IS_DEL, USETIME from ASSETGROUP') : [];
    for (const g of groupRows) {
      if (g.IS_DEL == 1) continue;
      d.groups.push({ id: 'g' + g.uid, mmUid: String(g.uid), name: g.ACC_GROUP_NAME || 'Group', order: +g.ORDERSEQ || 0, utime: +g.USETIME || 0 });
    }

    const txRows = rows(db, `select uid, assetUid, toAssetUid, ctgUid, ZCONTENT, ZDATE, WDATE, DO_TYPE, ZMONEY, txUidTrans, txUidFee, IS_DEL, UTIME from INOUTCOME`);
    const used = new Set();
    const inByPair = new Map(txRows.filter(r => r.DO_TYPE == 4 && r.txUidTrans).map(r => [r.txUidTrans, r]));
    const outPairs = new Set(txRows.filter(r => r.DO_TYPE == 3 && r.txUidTrans).map(r => r.txUidTrans));
    const seen = new Set();
    const feeFor = new Map(txRows.filter(r => r.DO_TYPE == 3 && r.txUidFee).map(r => [r.txUidFee, r.uid]));   // fee row uid -> transfer uid
    for (const r of txRows) {
      if (r.IS_DEL == 1) continue;
      const amount = Math.abs(parseFloat(r.ZMONEY) || 0);
      const t = +r.DO_TYPE;
      const date = (r.WDATE || '').slice(0, 10) || new Date(+r.ZDATE).toISOString().slice(0, 10);
      const base = { id: r.uid || Store.uid(), mmUid: r.uid, date, time: +r.ZDATE || Date.parse(date), amount,
                     note: r.ZCONTENT || '', utime: +r.UTIME || +r.ZDATE || 0 };
      let tx = null;
      if (t === 0 || t === 1) {
        tx = { ...base, type: t === 0 ? 'income' : 'expense', accountId: 'a' + r.assetUid,
               categoryId: r.ctgUid && r.ctgUid !== '-4' ? 'c' + r.ctgUid : null };
        if (r.ctgUid === '-4') tx.mmCtg = '-4';
        if (t === 1 && feeFor.has(r.uid)) tx.feeOfMm = feeFor.get(r.uid);
      } else if (t === 3 || t === 4) {
        const key = r.txUidTrans || r.uid;
        if (t === 4 && outPairs.has(key)) continue;          // the "in" half; we keep the "out" half
        if (seen.has(key)) continue;
        seen.add(key);
        if (t === 3) {
          const inRow = inByPair.get(key);
          tx = { ...base, type: 'transfer', accountId: 'a' + r.assetUid, toAccountId: 'a' + r.toAssetUid,
                 mmPair: r.txUidTrans || '', mmInUid: inRow ? inRow.uid : undefined };
        } else {   // lonely "in" half: keep it as a transfer, its own row is the "in" row
          tx = { ...base, type: 'transfer', accountId: 'a' + r.toAssetUid, toAccountId: 'a' + r.assetUid,
                 mmPair: r.txUidTrans || '', mmUid: Store.uid(), mmInUid: r.uid };
        }
      } else if (t === 7 || t === 8) {
        tx = { ...base, type: 'adjust', amount: t === 7 ? amount : -amount, accountId: 'a' + r.assetUid, note: r.ZCONTENT || 'Balance adjustment' };
      } else continue;
      used.add(tx.accountId); if (tx.toAccountId) used.add(tx.toAccountId);
      d.txs.push(tx);
    }

    for (const a of rows(db, 'select uid, NIC_NAME, ORDERSEQ, ZDATA, groupUid, A_UTIME from ASSETS')) {
      const id = 'a' + a.uid;
      const hidden = a.ZDATA == '1';
      if (hidden && !used.has(id)) continue;
      let groupId = 'g' + a.groupUid;
      if (!d.groups.find(g => g.id === groupId)) groupId = d.groups[0] ? d.groups[0].id : 'g-other';
      d.accounts.push({ id, mmUid: String(a.uid), name: (a.NIC_NAME || 'Account').trim(), groupId, order: +a.ORDERSEQ || 0, hidden, utime: +a.A_UTIME || 0 });
    }
    for (const id of used) if (!d.accounts.find(a => a.id === id))
      d.accounts.push({ id, mmUid: id.slice(1), name: 'Unknown account', groupId: d.groups[0] ? d.groups[0].id : 'g-other', order: 999, hidden: false, utime: 0 });
    if (!d.groups.length) d.groups.push({ id: 'g-other', name: 'Accounts', order: 1 });

    for (const c of rows(db, 'select uid, NAME, TYPE, pUid, ORDERSEQ, C_IS_DEL, C_UTIME from ZCATEGORY')) {
      d.categories.push({
        id: 'c' + c.uid, mmUid: String(c.uid), name: (c.NAME || 'Category').trim(),
        type: c.TYPE == 0 ? 'income' : 'expense',
        parentId: c.pUid && c.pUid !== '0' ? 'c' + c.pUid : null,
        order: +c.ORDERSEQ || 0, deleted: c.C_IS_DEL == 1, utime: +c.C_UTIME || 0,
      });
    }
    const ids = new Set(d.categories.map(c => c.id));
    d.categories.forEach(c => { if (c.parentId && !ids.has(c.parentId)) c.parentId = null; });
    d.txs.forEach(t => { if (t.categoryId && !ids.has(t.categoryId)) t.categoryId = null; });

    const now = Date.now();
    d.settings.importedFrom = fileName;
    d.settings.importedAt = now;
    d.settings.lastSync = now;
    d.settings.lastExport = now;     // everything matches the backup right now
    d.settings.mmMaxUtime = Math.max(0, ...txRows.map(r => +r.UTIME || 0));
    return d;
  }

  // ---------- merge (Money Manager -> this app) ----------
  function merge(cur, inc) {
    const st = { added: 0, updated: 0, removed: 0, keptLocal: 0 };
    const lastSync = cur.settings.lastSync || 0;
    cur.mmDeleted = cur.mmDeleted || [];

    // map incoming ids to ours, matched by Money Manager uid
    const mapIds = (curList, incList, onNew, onBoth) => {
      const byMm = new Map(curList.filter(x => x.mmUid).map(x => [x.mmUid, x]));
      const map = new Map();
      for (const x of incList) {
        const mine = byMm.get(x.mmUid);
        if (mine) { map.set(x.id, mine.id); onBoth && onBoth(mine, x); }
        else {
          if (curList.find(y => y.id === x.id)) x.id = Store.uid();
          curList.push(x); map.set(x.id, x.id); onNew && onNew(x);
        }
      }
      return map;
    };
    const newer = (mine, theirs) => (theirs.utime || 0) > (mine.utime || 0);

    const gMap = mapIds(cur.groups, inc.groups, null, (m, t) => { if (newer(m, t)) m.name = t.name; });
    const aMap = mapIds(cur.accounts, inc.accounts, (x) => { x.groupId = gMap.get(x.groupId) || x.groupId; },
      (m, t) => { if (newer(m, t)) { m.name = t.name; m.groupId = gMap.get(t.groupId) || m.groupId; m.utime = t.utime; } });
    const parentFix = [];   // [our category, incoming parent id]
    const cMap = mapIds(cur.categories, inc.categories, (x) => parentFix.push([x, x.parentId]),
      (m, t) => { if (newer(m, t)) { m.name = t.name; m.deleted = t.deleted; m.utime = t.utime; parentFix.push([m, t.parentId]); } });
    for (const [c, p] of parentFix) c.parentId = p ? (cMap.get(p) || p) : null;

    const fix = (t) => {
      t.accountId = aMap.get(t.accountId) || t.accountId;
      if (t.toAccountId) t.toAccountId = aMap.get(t.toAccountId) || t.toAccountId;
      if (t.categoryId) t.categoryId = cMap.get(t.categoryId) || t.categoryId;
      return t;
    };
    const deleted = new Set(cur.mmDeleted);
    const curByMm = new Map(cur.txs.filter(t => t.mmUid).map(t => [t.mmUid, t]));
    const incUids = new Set(inc.txs.map(t => t.mmUid));
    for (const t of inc.txs) {
      if (deleted.has(t.mmUid)) continue;                       // deleted here, will be removed there on next send
      const mine = curByMm.get(t.mmUid);
      if (!mine) { if (cur.txs.find(x => x.id === t.id)) t.id = Store.uid(); cur.txs.push(fix(t)); st.added++; }
      else if (newer(mine, t)) { const id = mine.id, feeOf = mine.feeOf, nw = mine.nw, tags = mine.tags, { shop, fx, ref, split, splitOf, sh, shT, mineSh, lost, goal } = mine; Object.keys(mine).forEach(k => delete mine[k]); Object.assign(mine, fix(t), { id }); if (lost && mine.type === 'expense') mine.lost = true; if (goal && mine.type === 'transfer') mine.goal = goal; if (feeOf) mine.feeOf = feeOf; if (nw) mine.nw = nw; if (tags) mine.tags = tags; if (shop) mine.shop = shop; if (fx) mine.fx = fx; if (ref) mine.ref = ref; if (split) mine.split = split; if (splitOf) mine.splitOf = splitOf; if (sh) mine.sh = sh; if (shT) mine.shT = shT; if (mineSh) mine.mineSh = true; st.updated++; }
    }
    // gone from Money Manager -> remove here, unless it was changed here after the last sync
    cur.txs = cur.txs.filter(t => {
      if (!t.mmUid || incUids.has(t.mmUid)) return true;
      if ((t.utime || 0) > lastSync) { st.keptLocal++; return true; }
      st.removed++; return false;
    });
    cur.mmDeleted = cur.mmDeleted.filter(u => incUids.has(u));   // both sides agree it's gone

    const now = Date.now();
    cur.settings.lastSync = now;
    cur.settings.mmMaxUtime = Math.max(cur.settings.mmMaxUtime || 0, inc.settings.mmMaxUtime || 0);
    cur.settings.importedFrom = inc.settings.importedFrom;
    cur.settings.importedAt = now;
    return st;
  }

  // ---------- write (this app -> Money Manager) ----------
  async function toMmbak(data, templateBytes) {
    const db = await open(new Uint8Array(templateBytes));
    const now = Date.now();
    const cols = (table) => rows(db, `pragma table_info(${table})`).map(c => c.name);
    const one = (q, p) => rows(db, q, p)[0];
    const insertClone = (table, pk, tpl, over) => {
      const c = cols(table).filter(n => n !== pk);
      const vals = c.map(n => (n in over ? over[n] : tpl ? tpl[n] : null));
      db.run(`insert into ${table} (${c.join(',')}) values (${c.map(() => '?').join(',')})`, vals.map(v => v === undefined ? null : v));
    };
    const update = (table, uid, over) => {
      const k = Object.keys(over);
      db.run(`update ${table} set ${k.map(n => n + '=?').join(',')} where uid=?`, [...k.map(n => over[n]), uid]);
    };
    const mainCur = (one('select uid from CURRENCY where IS_MAIN_CURRENCY=1 limit 1') || { uid: '' }).uid;
    const money = (n) => { const a = Math.round(Math.abs(n) * 100) / 100; return Number.isInteger(a) ? a + '.0' : String(a); };
    const ensure = (x) => { if (!x.mmUid) x.mmUid = Store.uid(); return x.mmUid; };

    // groups
    for (const g of data.groups) {
      const u = ensure(g);
      if (one('select uid from ASSETGROUP where uid=?', [u])) update('ASSETGROUP', u, { ACC_GROUP_NAME: g.name, IS_DEL: 0 });
      else insertClone('ASSETGROUP', 'DEVICE_ID', one('select * from ASSETGROUP where IS_DEL=0 limit 1'),
        { uid: u, ACC_GROUP_NAME: g.name, TYPE: 0, IS_DEL: 0, ORDERSEQ: 100 + (g.order || 0), USETIME: now, isSynced: 0 });
    }
    const gUid = (id) => { const g = data.groups.find(x => x.id === id); return g ? g.mmUid : (data.groups[0] || {}).mmUid; };

    // accounts
    const accTpl = one(`select * from ASSETS where ZDATA='0' order by ID desc limit 1`) || one('select * from ASSETS limit 1');
    const maxAccOrder = (one('select max(ORDERSEQ) m from ASSETS') || { m: 0 }).m || 0;
    data.accounts.forEach((a, i) => {
      const u = ensure(a);
      const row = one('select A_UTIME from ASSETS where uid=?', [u]);
      if (row) { if ((a.utime || 0) > (row.A_UTIME || 0)) update('ASSETS', u, { NIC_NAME: a.name, groupUid: gUid(a.groupId), A_UTIME: a.utime }); }
      else insertClone('ASSETS', 'ID', accTpl, { uid: u, NIC_NAME: a.name, groupUid: gUid(a.groupId), ORDERSEQ: maxAccOrder + i + 1,
        ZDATA: '0', A_UTIME: now, currencyUid: mainCur, cardAssetUid: '', isSynced: 0 });
    });
    const aUid = (id) => (data.accounts.find(x => x.id === id) || {}).mmUid || '';
    const accCur = new Map(rows(db, 'select uid, currencyUid from ASSETS').map(r => [r.uid, r.currencyUid]));

    // categories
    const maxCatOrder = (one('select max(ORDERSEQ) m from ZCATEGORY') || { m: 0 }).m || 0;
    data.categories.forEach(c => ensure(c));
    data.categories.forEach((c, i) => {
      const parent = c.parentId ? data.categories.find(x => x.id === c.parentId) : null;
      const row = one('select C_UTIME from ZCATEGORY where uid=?', [c.mmUid]);
      if (row) {
        if ((c.utime || 0) > (row.C_UTIME || 0))
          update('ZCATEGORY', c.mmUid, { NAME: c.name, C_IS_DEL: c.deleted ? 1 : null, C_UTIME: c.utime, pUid: parent ? parent.mmUid : '' });
      } else {
        const tpl = one(`select * from ZCATEGORY where TYPE=? and (C_IS_DEL is null or C_IS_DEL=0) order by ID desc limit 1`, [c.type === 'income' ? 0 : 1])
          || one('select * from ZCATEGORY limit 1');
        insertClone('ZCATEGORY', 'ID', tpl, { uid: c.mmUid, NAME: c.name, TYPE: c.type === 'income' ? 0 : 1, pUid: parent ? parent.mmUid : '',
          ORDERSEQ: maxCatOrder + i + 1, C_IS_DEL: c.deleted ? 1 : null, C_UTIME: now, isSynced: 0 });
      }
    });
    const cUid = (id) => (data.categories.find(x => x.id === id) || {}).mmUid || '';

    // transactions
    const want = new Set();
    const tplFor = (type) => one('select * from INOUTCOME where DO_TYPE=? order by AID desc limit 1', [String(type)]) || one('select * from INOUTCOME order by AID desc limit 1');
    const writeRow = (uid, type, fields, utime) => {
      want.add(uid);
      const row = one('select UTIME from INOUTCOME where uid=?', [uid]);
      const all = { DO_TYPE: String(type), ...fields, UTIME: utime || now, isSynced: 0 };
      if (row) { if ((utime || 0) > (row.UTIME || 0)) update('INOUTCOME', uid, all); }
      else insertClone('INOUTCOME', 'AID', tplFor(type), { uid, MARK: 0, IS_DEL: 0, ZDATA: '', cardDivideUid: '', CARD_DIVIDE_MONTH_STR: '',
        CARDDIVIDMONTH: '0', txUidFee: null, SMS_RDATE: '', SMS_ORIGIN: null, SMS_PARSE_CONTENT: null, lat: null, lng: null, gstd: null,
        ASSET_NIC: null, CATEGORY_NAME: null, syncTime: null, syncVersion: 0, wtime: null, paid: null, ...all });
    };
    for (const t of data.txs) {
      ensure(t);
      const common = { ZCONTENT: t.note || '', ZDATE: String(t.time || Date.parse(t.date)), WDATE: t.date,
                       ZMONEY: money(t.amount), IN_ZMONEY: money(t.amount), AMOUNT_ACCOUNT: Math.round(Math.abs(t.amount) * 100) / 100 };
      const curOf = (acc) => accCur.get(acc) || mainCur;
      if (t.type === 'income' || t.type === 'expense') {
        const a = aUid(t.accountId);
        writeRow(t.mmUid, t.type === 'income' ? 0 : 1, { ...common, assetUid: a, toAssetUid: '', txUidTrans: '',
          ctgUid: t.categoryId ? cUid(t.categoryId) : (t.mmCtg || ''), currencyUid: curOf(a) }, t.utime);
      } else if (t.type === 'adjust') {
        const a = aUid(t.accountId);
        writeRow(t.mmUid, t.amount >= 0 ? 7 : 8, { ...common, assetUid: a, toAssetUid: '', txUidTrans: '', ctgUid: '-4', currencyUid: curOf(a) }, t.utime);
      } else if (t.type === 'transfer') {
        if (!t.mmInUid) t.mmInUid = Store.uid();
        if (!t.mmPair) t.mmPair = Store.uid();
        const from = aUid(t.accountId), to = aUid(t.toAccountId);
        writeRow(t.mmUid, 3, { ...common, assetUid: from, toAssetUid: to, txUidTrans: t.mmPair, ctgUid: '', currencyUid: curOf(from) }, t.utime);
        writeRow(t.mmInUid, 4, { ...common, assetUid: to, toAssetUid: from, txUidTrans: t.mmPair, ctgUid: '', currencyUid: curOf(to) }, t.utime);
      }
    }
    // delete rows that no longer exist here (only the kinds of rows this app understands)
    let removed = 0;
    for (const r of rows(db, `select uid, DO_TYPE from INOUTCOME`)) {
      if (TX_TYPES.includes(+r.DO_TYPE) && !want.has(r.uid)) { db.run('delete from INOUTCOME where uid=?', [r.uid]); removed++; }
    }
    const check = rows(db, 'pragma integrity_check')[0];
    const out = db.export();
    db.close();
    if (!check || Object.values(check)[0] !== 'ok') throw new Error('Could not build a valid backup file.');
    return { bytes: out, removed };
  }

  return { read, merge, toMmbak };
})();
