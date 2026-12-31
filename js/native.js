/* MoneyTalk — extra powers when running as the Android app (Capacitor).
   On the website every function here quietly does nothing, so the same code runs in both places. */
const Native = (() => {
  const C = window.Capacitor;
  const on = !!(C && C.isNativePlatform && C.isNativePlatform());
  const reg = {};
  const P = (n) => !on ? null : (reg[n] = reg[n] || (C.Plugins && C.Plugins[n]) || (C.registerPlugin && C.registerPlugin(n)) || null);
  let info = { sms: false, smsAllowed: false, version: '' };
  const ready = on && P('PocketNative') ? P('PocketNative').info().then(i => (info = i)).catch(() => info) : Promise.resolve(info);

  // ---- files: save to a temp file, then open the share sheet (Save to Drive / Files / WhatsApp…) ----
  const toBase64 = (blob) => new Promise((res, rej) => {
    const r = new FileReader();
    r.onload = () => res(String(r.result).split(',')[1] || '');
    r.onerror = () => rej(r.error);
    r.readAsDataURL(blob);
  });
  async function saveFile(blob, name) {
    const fs = P('Filesystem'), sh = P('Share');
    const { uri } = await fs.writeFile({ path: name, data: await toBase64(blob), directory: 'CACHE' });
    try { await sh.share({ title: name, dialogTitle: 'Save ' + name, files: [uri] }); }
    catch (e) { if (!/cancel/i.test(e && e.message || '')) throw e; }
  }

  // a picture from the internet as a data: address, so it also shows offline
  async function getPic(url) {
    const r = await P('CapacitorHttp').request({ url, method: 'GET', responseType: 'blob', connectTimeout: 15000, readTimeout: 15000 });
    const b = String(r.data || '').replace(/\s/g, '');
    if (r.status !== 200 || !b.startsWith('iVBOR')) throw new Error('no picture');   // PNG only
    return 'data:image/png;base64,' + b;
  }

  // Google Drive access from Android itself. ask=false never opens a screen.
  async function driveToken(ask) {
    let r;
    try { r = await P('PocketNative').driveToken({ ask: !!ask }); }
    catch (e) {
      const c = String(e && e.code || '');
      throw new Error(c === '16' || c === 'CLOSED' || c === '13' ? 'Sign-in was closed.' : c === '7' ? 'Could not reach Google. Check your internet.'
        : c === '10' ? 'Google has not been told about this app yet (one setup step is left).' : 'Google sign-in failed' + (c ? ' (' + c + ')' : '') + '.');
    }
    if (r.needsUser) throw new Error('Please sign in to Google Drive again.');
    return r.token;
  }
  // some phones never answer this one, so don't wait more than 3 seconds
  const driveClear = (token, revoke) => Promise.race([P('PocketNative').driveClear({ token: token || '', revoke: !!revoke }).catch(() => {}), new Promise(r => setTimeout(r, 3000))]);

  // "Save backup file": straight into Documents/Pocket Ledger. Answers the file name, or null when this phone can't.
  async function saveDoc(text, name) {
    const fs = P('Filesystem'); if (!fs || copyDirs().length < 2) return null;
    for (const n of [name, name.replace(/(\.\w+)$/, '-' + Date.now() + '$1')]) {   // a file from an earlier install can't be overwritten
      try { await fs.writeFile({ path: 'Pocket Ledger/' + n, data: text, directory: 'DOCUMENTS', encoding: 'utf8', recursive: true }); return n; } catch (e) { console.warn('save', e); }
    }
    return null;
  }

  // ---- safety copies: one file per day, the last 7 are kept.
  // DATA = inside the app (survives updates). DOCUMENTS/Pocket Ledger = on the phone (also survives an uninstall; Android 11+).
  const COPY = /^pocket-ledger-auto-(\d{4}-\d\d-\d\d)(-\d+)?\.json$/;
  const copyDirs = () => [['DATA', 'safety'], ...((+(navigator.userAgent.match(/Android (\d+)/) || [])[1] || 0) >= 11 ? [['DOCUMENTS', 'Pocket Ledger']] : [])];
  async function safetyCopy(json, day) {
    const fs = P('Filesystem'); if (!fs) return 0;
    let ok = 0;
    for (const [directory, dir] of copyDirs()) {
      try {
        let old = []; try { old = (await fs.readdir({ path: dir, directory })).files.filter(f => COPY.test(f.name)); } catch (e) { }
        // today's copy is much bigger than what we have now? Then keep it and write next to it.
        const today = old.filter(f => f.name.includes(day)).sort((a, b) => b.mtime - a.mtime)[0];
        let name = `pocket-ledger-auto-${day}.json`;
        if (today) name = today.size > json.length * 2 ? `pocket-ledger-auto-${day}-${Date.now()}.json` : today.name;
        const put = (n) => fs.writeFile({ path: dir + '/' + n, data: json, directory, encoding: 'utf8', recursive: true });
        try { await put(name); } catch (e) { name = `pocket-ledger-auto-${day}-${Date.now()}.json`; await put(name); }   // a file left by an earlier install can't be overwritten
        ok++;
        const days = [...new Set([...old.map(f => f.name), name].map(n => n.match(COPY)[1]))].sort().reverse().slice(7);
        for (const f of old) if (days.includes(f.name.match(COPY)[1])) await fs.deleteFile({ path: dir + '/' + f.name, directory }).catch(() => {});
      } catch (e) { console.warn('safety copy', directory, e); }
    }
    return ok;
  }
  // newest copy inside the app that has entries in it
  async function lastCopy() {
    const fs = P('Filesystem'); if (!fs) return null;
    try {
      const l = (await fs.readdir({ path: 'safety', directory: 'DATA' })).files.filter(f => COPY.test(f.name)).sort((a, b) => b.mtime - a.mtime);
      for (const f of l) {
        try { const d = JSON.parse((await fs.readFile({ path: 'safety/' + f.name, directory: 'DATA', encoding: 'utf8' })).data); if (d.txs.length) return { data: d, at: f.mtime }; } catch (e) { }
      }
    } catch (e) { }
    return null;
  }
  function onPause(cb) { const a = P('App'); if (a) a.addListener('pause', cb); }

  // ---- reminders: real Android notifications that fire even when the app is closed ----
  const RID = 9000;   // reminder notification ids: 9000-9099
  async function notifState(ask) {
    const ln = P('LocalNotifications'); if (!ln) return 'unsupported';
    let p = (await ln.checkPermissions()).display;
    if (ask && p !== 'granted') p = (await ln.requestPermissions()).display;
    return p === 'granted' ? 'granted' : p === 'denied' ? 'denied' : 'default';
  }
  // list: [{ at, date, title, body }]. One after the other, so a slow older call can't bring back a reminder that is no longer needed
  let remQ = Promise.resolve();
  const setReminders = (on, list) => (remQ = remQ.then(() => putReminders(on, list)));
  async function putReminders(on, list) {
    const ln = P('LocalNotifications'); if (!ln) return 'unsupported';
    try {
      const old = ((await ln.getPending()).notifications || []).filter(n => n.id >= RID && n.id < RID + 100).map(n => ({ id: n.id }));
      if (old.length) await ln.cancel({ notifications: old });
      if (!on) return 'off';
      if (await notifState(false) !== 'granted') return 'denied';
      await noteTypes(ln);
      const l = list.filter(x => x.at > Date.now()).slice(0, 100);
      if (l.length) await ln.schedule({ notifications: l.map((x, i) => ({ id: RID + i, title: x.title, body: x.body, largeBody: x.body, actionTypeId: 'daily', extra: { daily: 1, date: x.date, at: x.at },
        schedule: { at: new Date(x.at), allowWhileIdle: true }, isExactNotification: false, smallIcon: 'ic_stat_ledger', iconColor: '#5b3bd1' })) });
      return 'ok';
    } catch (e) { console.warn('reminders', e); return 'unsupported'; }
  }
  // cb(button, extra): a daily reminder or one of its buttons was tapped
  function onDaily(cb) { const ln = P('LocalNotifications'); if (ln) ln.addListener('localNotificationActionPerformed', (e) => { const x = e && e.notification && e.notification.extra; if (x && x.daily) cb(e.actionId, x); }); }
  // the buttons under a bill notification
  const noteTypes = (ln) => ln.registerActionTypes({ types: [{ id: 'daily', actions: [{ id: 'add', title: '＋ Add now' }, { id: 'none', title: 'I spent nothing' }] }, { id: 'bill', actions: [{ id: 'paid', title: '✓ Paid' }, { id: 'later', title: 'Remind me tomorrow' }] }, { id: 'bill-low', actions: [{ id: 'paid', title: '✓ Paid' }, { id: 'move', title: 'Move money' }] }] }).catch(() => {});
  const more = (x) => ({ ...(x.type ? { actionTypeId: x.type } : {}), ...(x.extra ? { extra: x.extra } : {}) });
  // cb(button, extra): a bill notification or one of its buttons was tapped, also when that opened the app
  function onBill(cb) { const ln = P('LocalNotifications'); if (ln) ln.addListener('localNotificationActionPerformed', (e) => { const x = e && e.notification && e.notification.extra; if (x && x.bill) cb(e.actionId, x); }); }
  // bills: notifications at 9 AM on the days they asked for (ids 9200-9299)
  async function setSubs(items) {
    const ln = P('LocalNotifications'); if (!ln) return 'unsupported';
    try {
      const old = ((await ln.getPending()).notifications || []).filter(n => n.id >= 9200 && n.id < 9300).map(n => ({ id: n.id }));
      if (old.length) await ln.cancel({ notifications: old });
      if (!items.length) return 'off';
      if (await notifState(false) !== 'granted') return 'denied';
      await noteTypes(ln);
      await ln.schedule({ notifications: items.map((x, i) => ({ id: 9200 + i, title: x.title, body: x.body, ...more(x), schedule: { at: x.at, allowWhileIdle: true },
        isExactNotification: false, smallIcon: 'ic_stat_ledger', iconColor: '#c0603f' })) });
      return 'ok';
    } catch (e) { console.warn('subscriptions', e); return 'unsupported'; }
  }
  // one notification by its id (null cancels it), e.g. the Sunday check-in (id 9300)
  async function setOne(id, x) {
    const ln = P('LocalNotifications'); if (!ln) return 'unsupported';
    try {
      if (((await ln.getPending()).notifications || []).some(n => n.id === id)) await ln.cancel({ notifications: [{ id }] });
      if (!x || !(x.at > new Date())) return 'off';
      if (await notifState(false) !== 'granted') return 'denied';
      await ln.schedule({ notifications: [{ id, title: x.title, body: x.body, ...more(x), schedule: { at: x.at, allowWhileIdle: true }, isExactNotification: false, smallIcon: 'ic_stat_ledger', iconColor: '#c0603f' }] });
      return 'ok';
    } catch (e) { console.warn('notification', e); return 'unsupported'; }
  }
  async function testNotification() {
    const ln = P('LocalNotifications');
    if (await notifState(true) !== 'granted') return false;
    await ln.schedule({ notifications: [{ id: 8999, title: 'MoneyTalk', body: 'This is how your reminder will look 💰', isExactNotification: false,
      smallIcon: 'ic_stat_ledger', iconColor: '#c0603f' }] });
    return true;
  }

  // ---- text shared to the app (Messages → Share → MoneyTalk) ----
  function onShared(cb) {
    const pn = P('PocketNative'); if (!pn) return;
    pn.takeShared().then(r => { if (r && r.text) cb(r.text); }).catch(() => {});
    pn.addListener('shared', () => pn.takeShared().then(r => { if (r && r.text) cb(r.text); }).catch(() => {}));
  }
  // tapped the "New bank SMS" notification (full version only)
  function onSmsTap(cb) { const pn = P('PocketNative'); if (pn) pn.addListener('smsTap', cb); }
  // the phone's Back button: without a listener Capacitor only goes back in the page and never leaves the app
  function onBack(cb) { const a = P('App'); if (a) a.addListener('backButton', () => cb(() => a.exitApp())); }
  // a friend's link opened the app: https://…/add#… or moneytalk://add?d=…
  function onLink(cb) {
    const a = P('App'); if (!a) return;
    const take = (u) => { const m = /^(?:https:\/\/bhagyawijenayake\.github\.io\/add(?:\.html)?\/?#|moneytalk:\/\/add\/?\?d=)([\w-]+)$/.exec(u || ''); if (m) cb(m[1]); };
    a.addListener('appUrlOpen', (e) => take(e && e.url));
    if (!sessionStorage.getItem('linkSeen')) { sessionStorage.setItem('linkSeen', '1'); a.getLaunchUrl().then(r => take(r && r.url)).catch(() => {}); }   // only when the app starts, not on every reload
  }
  function onResume(cb) { const a = P('App'); if (a) a.addListener('resume', cb); }

  // ---- bank SMS inbox (full version only; the Google Play version has no SMS permission) ----
  async function askSms() {
    const r = await P('PocketNative').askSms();
    info.smsAllowed = !!r.granted;
    return info.smsAllowed;
  }
  // { notif, seen, maker }: may we show notifications, when did the phone last tell us about an SMS
  const smsHealth = () => P('PocketNative').smsHealth();
  const openPhone = (what) => P('PocketNative').openPhone({ what });
  async function readSms(since, limit) {
    if (!info.sms || !info.smsAllowed) return [];
    const r = await P('PocketNative').readSms({ since: Math.floor(since || 0), limit: limit || 300 });
    return r.messages || [];
  }

  // ---- self-update (install-it-yourself version): version info lives on the website ----
  const UPDATE_INFO = 'https://bhagyawijenayake.github.io/android.json';
  async function checkUpdate() {
    if (!info.sms) return null;   // the Google Play version is updated by Play
    const r = await fetch(UPDATE_INFO + '?t=' + Date.now(), { cache: 'no-store' });
    if (!r.ok) throw new Error('no answer from the website');
    const j = (await r.json())[/-test$/.test(info.version || '') ? 'test' : 'release'];
    if (!j) return { newer: false };
    return { newer: +j.versionCode > +info.versionCode, ...j };
  }
  async function installUpdate(url) { return P('PocketNative').installUpdate({ url }); }

  // ---- status bar colour follows the light/dark look ----
  function statusBar(dark, color) {
    const sb = P('StatusBar'); if (!sb) return;
    sb.setStyle({ style: dark ? 'DARK' : 'LIGHT' }).catch(() => {});
    sb.setBackgroundColor({ color }).catch(() => {});
    const pn = P('PocketNative'); if (pn) pn.setBarColor({ color }).catch(() => {});
  }

  return { getPic, onBack, on, ready, get info() { return info; }, saveFile, saveDoc, driveToken, driveClear, safetyCopy, lastCopy, onPause, notifState, setReminders, onDaily, setSubs, setOne, onBill, testNotification,
    shareText: (text) => P('Share').share({ text }), onShared, onLink, onSmsTap, onResume, askSms, smsHealth, openPhone, readSms, statusBar, checkUpdate, installUpdate };
})();
