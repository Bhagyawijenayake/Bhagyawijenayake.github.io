// Google Drive backup. Uses the "drive.file" permission: the app can only see files it created itself.
// Backups go to a "Pocket Ledger Backups" folder in the user's own Drive.
const Drive = (() => {
  // Public OAuth Client ID (not a secret). Created in Google Cloud Console for https://bhagyawijenayake.github.io
  const CLIENT_ID = '881665454106-f1v5eh8av8dp1vbdcud5p3s8rle276jq.apps.googleusercontent.com';
  const SCOPE = 'https://www.googleapis.com/auth/drive.file';
  const FOLDER = 'Pocket Ledger Backups';
  const KEEP = 15;                      // keep the newest 15 backups, older ones go to Drive's trash
  const API = 'https://www.googleapis.com/drive/v3';
  const UPLOAD = 'https://www.googleapis.com/upload/drive/v3';
  const LS = 'pl_drive';

  const st = () => { try { return JSON.parse(localStorage.getItem(LS)) || {}; } catch (_) { return {}; } };
  const put = (o) => localStorage.setItem(LS, JSON.stringify({ ...st(), ...o }));

  const configured = () => !!CLIENT_ID;
  const connected = () => !!st().connected;
  const tokenValid = () => { const s = st(); return s.token && s.exp > Date.now() + 60e3; };

  let gisPromise = null, tokenClient = null;
  function loadGis() {
    if (gisPromise) return gisPromise;
    gisPromise = new Promise((res, rej) => {
      const s = document.createElement('script');
      s.src = 'https://accounts.google.com/gsi/client'; s.async = true;
      s.onload = res; s.onerror = () => { gisPromise = null; rej(new Error('Could not reach Google. Check your internet.')); };
      document.head.appendChild(s);
    });
    return gisPromise;
  }

  // Ask Google for an access token. Must be started from a tap (browsers block pop-ups otherwise).
  // In the Android app Google's own Android sign-in is used, and it can refresh without a tap (quiet = never open a screen).
  async function getToken(interactive, quiet) {
    if (tokenValid()) return st().token;
    if (Native.on) {
      const token = await Native.driveToken(!quiet);
      put({ token, exp: Date.now() + 40 * 60e3, connected: true });   // Android hands out a token that may be part-used
      return token;
    }
    if (!configured()) throw new Error('Google Drive is not set up yet.');
    if (quiet) throw new Error('Google needs a tap');   // on the website only a tap on a backup button may open Google's window
    await loadGis();
    return new Promise((res, rej) => {
      tokenClient = google.accounts.oauth2.initTokenClient({
        client_id: CLIENT_ID, scope: SCOPE,
        callback: (r) => {
          if (r.error) return rej(new Error(r.error_description || r.error));
          put({ token: r.access_token, exp: Date.now() + (r.expires_in || 3600) * 1000, connected: true });
          res(r.access_token);
        },
        error_callback: (e) => rej(new Error(e && e.type === 'popup_closed' ? 'Sign-in was closed.' : 'Google sign-in failed.')),
      });
      tokenClient.requestAccessToken({ prompt: interactive || !connected() ? 'consent' : '', ...(st().mail ? { login_hint: st().mail } : {}) });
    });
  }

  let quietRun = false;
  async function api(url, opts = {}, retry = true) {
    const token = await getToken(false, opts.quiet || quietRun);
    const r = await fetch(url, { ...opts, headers: { ...(opts.headers || {}), Authorization: 'Bearer ' + token } });
    if (r.status === 401 && retry) { if (Native.on) await Native.driveClear(token); put({ token: null, exp: 0 }); return api(url, opts, false); }
    if (!r.ok) throw new Error('Google Drive error ' + r.status);
    return r;
  }

  async function folderId() {
    const s = st();
    if (s.folderId) {
      const r = await api(`${API}/files/${s.folderId}?fields=id,trashed`).catch(() => null);
      if (r) { const f = await r.json(); if (!f.trashed) return f.id; }
    }
    const q = encodeURIComponent(`name='${FOLDER}' and mimeType='application/vnd.google-apps.folder' and trashed=false`);
    const list = await (await api(`${API}/files?q=${q}&fields=files(id)&spaces=drive`)).json();
    let id = list.files && list.files[0] && list.files[0].id;
    if (!id) {
      const r = await api(`${API}/files?fields=id`, { method: 'POST', headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ name: FOLDER, mimeType: 'application/vnd.google-apps.folder' }) });
      id = (await r.json()).id;
    }
    put({ folderId: id });
    return id;
  }

  async function list() {
    const fid = await folderId();
    const q = encodeURIComponent(`'${fid}' in parents and trashed=false`);
    const r = await api(`${API}/files?q=${q}&orderBy=createdTime desc&pageSize=100&fields=files(id,name,createdTime,size)`);
    return (await r.json()).files || [];
  }

  async function backup(data, quiet) {
    quietRun = !!quiet;
    try { return await doBackup(data); } finally { quietRun = false; }
  }
  async function doBackup(data) {
    const fid = await folderId();
    const n = new Date(), p = (x) => String(x).padStart(2, '0');
    const name = `pocket-ledger-${n.getFullYear()}-${p(n.getMonth() + 1)}-${p(n.getDate())}_${p(n.getHours())}${p(n.getMinutes())}.json`;
    const boundary = 'pl' + Math.random().toString(36).slice(2);
    const body = `--${boundary}\r\nContent-Type: application/json; charset=UTF-8\r\n\r\n${JSON.stringify({ name, parents: [fid] })}\r\n` +
      `--${boundary}\r\nContent-Type: application/json\r\n\r\n${JSON.stringify(data)}\r\n--${boundary}--`;
    await api(`${UPLOAD}/files?uploadType=multipart&fields=id`, { method: 'POST', headers: { 'Content-Type': 'multipart/related; boundary=' + boundary }, body });
    put({ lastBackup: Date.now(), lastBackupTx: data.txs.length, err: '' });
    // website: remember which Google account it was (only on this phone), so Google does not ask for it every time
    if (!Native.on && !st().mail) try { const u = (await (await api(`${API}/about?fields=user(emailAddress)`)).json()).user; if (u && u.emailAddress) put({ mail: u.emailAddress }); } catch (_) {}
    // move old backups to Drive's trash (recoverable for 30 days)
    const files = await list();
    for (const f of files.slice(KEEP))
      await api(`${API}/files/${f.id}`, { method: 'PATCH', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ trashed: true }) }).catch(() => {});
    return name;
  }

  async function download(id) { return (await api(`${API}/files/${id}?alt=media`)).json(); }

  function disconnect() {
    const t = st().token;
    if (Native.on) Native.driveClear(t, true);
    else if (t && window.google && google.accounts) try { google.accounts.oauth2.revoke(t, () => {}); } catch (_) {}
    localStorage.removeItem(LS);
  }

  // automatic backup settings
  const autoOn = () => st().auto !== false;
  const setAuto = (v) => put({ auto: !!v });
  const freq = () => st().freq || 'daily';
  const setFreq = (v) => put({ freq: v });
  const wifiOnly = () => !!st().wifiOnly;
  const setWifiOnly = (v) => put({ wifiOnly: !!v });
  const onCellular = () => !!(navigator.connection && navigator.connection.type === 'cellular');
  const folderUrl = () => st().folderId ? 'https://drive.google.com/drive/folders/' + st().folderId : 'https://drive.google.com';

  // due = auto on, enough time passed (daily / weekly), something changed, and network allowed
  const changed = (data) => { const s = st(); return data.txs.some(t => (t.utime || 0) > (s.lastBackup || 0)) || data.txs.length !== s.lastBackupTx; };
  const silent = () => Native.on || !!tokenValid();   // can back up now without opening a Google window
  function due(data) {
    const s = st();
    if (!configured() || !connected() || !autoOn() || !navigator.onLine || !data.txs.length) return false;
    if (wifiOnly() && onCellular()) { if (s.err !== 'wifi') put({ err: 'wifi' }); return false; }
    const gap = freq() === 'weekly' ? 6.5 * 24 * 3600e3 : 20 * 3600e3;
    return changed(data) && Date.now() - (s.lastBackup || 0) > gap;
  }

  return { configured, connected, getToken, list, backup, download, disconnect, due, changed, silent, mark: put, autoOn, setAuto, freq, setFreq,
           wifiOnly, setWifiOnly, folderUrl, KEEP, info: st, preload: loadGis };
})();
