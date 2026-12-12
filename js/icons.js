/* Pocket Ledger — one consistent set of line icons (24×24, round strokes).
   Category names keep their emoji in the data (Money Manager needs it);
   the app just shows these icons instead. */
const Icons = (() => {
  const P = {
    home: '<path d="M3 10.5 12 3l9 7.5"/><path d="M5 9.5V20h14V9.5"/><path d="M10 20v-6h4v6"/>',
    cart: '<path d="M3 4h2l2.2 10.4a1 1 0 0 0 1 .8h9.4a1 1 0 0 0 1-.8L20.5 8H6.3"/><circle cx="9" cy="19.5" r="1.4"/><circle cx="17" cy="19.5" r="1.4"/>',
    food: '<path d="M7 3v8"/><path d="M4.5 3v5a2.5 2.5 0 0 0 5 0V3"/><path d="M7 11v10"/><path d="M17.5 21V3c-2.3 1.2-3.6 3.6-3.6 6.5V13h3.6"/>',
    scooter: '<circle cx="6" cy="17.5" r="2.5"/><circle cx="18" cy="17.5" r="2.5"/><path d="M8.5 17.5h7"/><path d="M15.5 17.5 13 8h-2.5"/><path d="M12.5 8H16"/><path d="M3 13.5h5.5l2 4"/>',
    car: '<path d="M5 16.5h14"/><path d="M3.5 16.5V13l2.2-5.2a1.5 1.5 0 0 1 1.4-.9h9.8a1.5 1.5 0 0 1 1.4.9l2.2 5.2v3.5"/><path d="M3.5 13h17"/><circle cx="7.5" cy="16.5" r="1.8"/><circle cx="16.5" cy="16.5" r="1.8"/>',
    bolt: '<path d="M13 2 4.5 13.5H11L10 22l8.5-11.5H12z"/>',
    wifi: '<path d="M2.5 8.5a14 14 0 0 1 19 0"/><path d="M5.5 12a9.5 9.5 0 0 1 13 0"/><path d="M8.7 15.4a5 5 0 0 1 6.6 0"/><circle cx="12" cy="19" r="1" fill="currentColor"/>',
    health: '<path d="M12 20s-7.5-4.6-7.5-10.2A4.2 4.2 0 0 1 12 7.3a4.2 4.2 0 0 1 7.5 2.5C19.5 15.4 12 20 12 20z"/><path d="M8 12.5h2.2l1.1-2.2 1.6 4 1-1.8H16"/>',
    book: '<path d="M4.5 5.5A2.5 2.5 0 0 1 7 3h12.5v15H7a2.5 2.5 0 0 0-2.5 2.5z"/><path d="M4.5 20.5V5.5"/><path d="M19.5 18v3H7"/>',
    paw: '<circle cx="5.5" cy="10.5" r="1.7"/><circle cx="9.5" cy="6" r="1.7"/><circle cx="14.5" cy="6" r="1.7"/><circle cx="18.5" cy="10.5" r="1.7"/><path d="M12 11.5c-3 0-5.5 3.6-5.5 5.7 0 1.6 1.3 2.6 2.8 2.6 1 0 1.8-.6 2.7-.6s1.7.6 2.7.6c1.5 0 2.8-1 2.8-2.6 0-2.1-2.5-5.7-5.5-5.7z"/>',
    receipt: '<path d="M6 3h12v18l-3-2-3 2-3-2-3 2z"/><path d="M9 8h6"/><path d="M9 12h6"/><path d="M9 16h3"/>',
    store: '<path d="M4 9 5.5 4h13L20 9"/><path d="M4 9a2.7 2.7 0 0 0 5.3 0 2.7 2.7 0 0 0 5.4 0A2.7 2.7 0 0 0 20 9"/><path d="M5 11v9h14v-9"/><path d="M10 20v-5h4v5"/>',
    sparkle: '<path d="M11 3.5l1.8 4.7 4.7 1.8-4.7 1.8L11 16.5l-1.8-4.7L4.5 10l4.7-1.8z"/><path d="M18.5 14.5l.8 2 2 .8-2 .8-.8 2-.8-2-2-.8 2-.8z"/>',
    ticket: '<path d="M3 7h18v3a2 2 0 0 0 0 4v3H3v-3a2 2 0 0 0 0-4z"/><path d="M14.5 7.5v1.5"/><path d="M14.5 11.25v1.5"/><path d="M14.5 15v1.5"/>',
    bag: '<path d="M5 8h14l-1.2 12.2a1 1 0 0 1-1 .8H7.2a1 1 0 0 1-1-.8z"/><path d="M9 10V6.5a3 3 0 0 1 6 0V10"/>',
    gift: '<rect x="3" y="8" width="18" height="4" rx="1"/><path d="M5 12v8.5h14V12"/><path d="M12 8v12.5"/><path d="M12 8C10.5 4.5 6.8 4.3 7 6.8 7.2 8 9.5 8 12 8z"/><path d="M12 8c1.5-3.5 5.2-3.7 5-1.2-.2 1.2-2.5 1.2-5 1.2z"/>',
    card: '<rect x="3" y="5" width="18" height="14" rx="2.5"/><path d="M3 10h18"/><path d="M7 15h4"/>',
    gem: '<path d="M6.5 4h11L21 9l-9 11.5L3 9z"/><path d="M3 9h18"/><path d="M12 20.5 8.5 9l1.5-5"/><path d="M12 20.5 15.5 9 14 4"/>',
    dice: '<rect x="4" y="4" width="16" height="16" rx="3.5"/><circle cx="9" cy="9" r="1.1" fill="currentColor"/><circle cx="15" cy="9" r="1.1" fill="currentColor"/><circle cx="12" cy="12" r="1.1" fill="currentColor"/><circle cx="9" cy="15" r="1.1" fill="currentColor"/><circle cx="15" cy="15" r="1.1" fill="currentColor"/>',
    briefcase: '<rect x="3" y="7" width="18" height="13" rx="2.5"/><path d="M8.5 7V5.5a2 2 0 0 1 2-2h3a2 2 0 0 1 2 2V7"/><path d="M3 12.5h18"/><path d="M11 12.5v1.5h2v-1.5"/>',
    laptop: '<rect x="5" y="4.5" width="14" height="10" rx="1.5"/><path d="M2.5 19h19l-2-4.5h-15z"/>',
    bank: '<path d="M3 9.5 12 4l9 5.5"/><path d="M5.5 10v7.5"/><path d="M10 10v7.5"/><path d="M14 10v7.5"/><path d="M18.5 10v7.5"/><path d="M3 20h18"/>',
    percent: '<path d="M18.5 5.5 5.5 18.5"/><circle cx="7.5" cy="7.5" r="2.5"/><circle cx="16.5" cy="16.5" r="2.5"/>',
    cash: '<rect x="2.5" y="6" width="19" height="12" rx="2.5"/><circle cx="12" cy="12" r="2.6"/><path d="M6 9.5v5"/><path d="M18 9.5v5"/>',
    wallet: '<path d="M18 7V5.5A1.5 1.5 0 0 0 16.5 4H6a2.5 2.5 0 0 0 0 5"/><path d="M3.5 6.5V18A2.5 2.5 0 0 0 6 20.5h14V9H6"/><circle cx="16" cy="14.8" r="1.2" fill="currentColor"/>',
    transfer: '<path d="M4 8h15"/><path d="M15.5 4.5 19 8l-3.5 3.5"/><path d="M20 16H5"/><path d="M8.5 12.5 5 16l3.5 3.5"/>',
    scale: '<path d="M12 4v16"/><path d="M8 20h8"/><path d="M5 7.5h14"/><path d="M5 7.5 2.5 13.5a2.8 2.8 0 0 0 5 0z"/><path d="M19 7.5l-2.5 6a2.8 2.8 0 0 0 5 0z"/>',
    tag: '<path d="M3.5 12.5V4.5a1 1 0 0 1 1-1h8l8.5 8.5a1.4 1.4 0 0 1 0 2l-7 7a1.4 1.4 0 0 1-2 0z"/><circle cx="8" cy="8" r="1.4"/>',
    luggage: '<rect x="5" y="7" width="14" height="13" rx="2.5"/><path d="M9 7V4.5h6V7"/><path d="M9.5 11v5"/><path d="M14.5 11v5"/>',
    people: '<circle cx="9" cy="8" r="3.2"/><path d="M3 20a6 6 0 0 1 12 0"/><path d="M15.5 4.9a3.2 3.2 0 0 1 0 6.2"/><path d="M17.5 14.2A6 6 0 0 1 21 20"/>',
    user: '<circle cx="12" cy="8" r="4"/><path d="M4 21a8 8 0 0 1 16 0"/>',
    shirt: '<path d="M8.5 3 3.5 6l2 4.5 2-1V21h9V9.5l2 1 2-4.5-5-3a3.5 3.5 0 0 1-7 0z"/>',
    phone: '<rect x="7" y="2.5" width="10" height="19" rx="2.5"/><path d="M11 18h2"/>',
    fuel: '<path d="M4 21V5a2 2 0 0 1 2-2h6a2 2 0 0 1 2 2v16"/><path d="M3 21h12"/><path d="M4 10h10"/><path d="M14 8h2a2 2 0 0 1 2 2v6a1.5 1.5 0 0 0 3 0V8.5L18 5.5"/>',
    coffee: '<path d="M4 8.5h12.5v5.5a5 5 0 0 1-5 5H9a5 5 0 0 1-5-5z"/><path d="M16.5 10h1.5a2.5 2.5 0 0 1 0 5h-1.5"/><path d="M8 2.5v3"/><path d="M12 2.5v3"/>',
    // app chrome
    ledger: '<path d="M2.5 5h6a3.5 3.5 0 0 1 3.5 3.5V21a3 3 0 0 0-3-3H2.5z"/><path d="M21.5 5h-6A3.5 3.5 0 0 0 12 8.5V21a3 3 0 0 1 3-3h6.5z"/>',
    pie: '<path d="M21 12.5A9 9 0 1 1 11.5 3v9.5z"/><path d="M14.5 3.3a9 9 0 0 1 6.2 6.2h-6.2z"/>',
    grid: '<rect x="3.5" y="3.5" width="7" height="7" rx="2"/><rect x="13.5" y="3.5" width="7" height="7" rx="2"/><rect x="3.5" y="13.5" width="7" height="7" rx="2"/><rect x="13.5" y="13.5" width="7" height="7" rx="2"/>',
    cloud: '<path d="M7 18.5a4.5 4.5 0 0 1-.6-9 6 6 0 0 1 11.4-.9 4.5 4.5 0 0 1-.3 9.9z"/>',
    download: '<path d="M12 3.5v12"/><path d="m7 10.5 5 5 5-5"/><path d="M4.5 20h15"/>',
    upload: '<path d="M12 15.5v-12"/><path d="m7 8.5 5-5 5 5"/><path d="M4.5 20h15"/>',
    restore: '<path d="M3.5 12a8.5 8.5 0 1 0 2.6-6.1L3.5 8.5"/><path d="M3.5 3.5v5h5"/>',
    wand: '<path d="M4 20 15 9"/><path d="M14 3.5l.9 2.1 2.1.9-2.1.9-.9 2.1-.9-2.1L11 6.5l2.1-.9z"/><path d="M19 11l.6 1.4 1.4.6-1.4.6-.6 1.4-.6-1.4-1.4-.6 1.4-.6z"/>',
    palette: '<path d="M12 3a9 9 0 0 0 0 18c1.2 0 1.8-.8 1.8-1.7 0-1.2-1-1.6-1-2.6s.8-1.7 1.8-1.7H17a4 4 0 0 0 4-4C21 6.6 17 3 12 3z"/><circle cx="7.5" cy="11" r="1.1" fill="currentColor"/><circle cx="10" cy="7" r="1.1" fill="currentColor"/><circle cx="15" cy="7" r="1.1" fill="currentColor"/>',
    coin: '<circle cx="12" cy="12" r="9"/><path d="M15 9h-4.3a1.75 1.75 0 0 0 0 3.5h2.6a1.75 1.75 0 0 1 0 3.5H9"/><path d="M12 7v2"/><path d="M12 16v1.5"/>',
    trash: '<path d="M4 7h16"/><path d="M9 7V4.5h6V7"/><path d="M6 7l1 13h10l1-13"/><path d="M10 11v5.5"/><path d="M14 11v5.5"/>',
    sms: '<path d="M4 5h16v11H9l-5 4z"/><path d="M8 9h8"/><path d="M8 12h5"/>',
    sync: '<path d="M4 12a8 8 0 0 1 14-5.3L20 9"/><path d="M20 4v5h-5"/><path d="M20 12a8 8 0 0 1-14 5.3L4 15"/><path d="M4 20v-5h5"/>',
  };
  // soft colour for each icon (the tile is a light tint of it)
  const C = {
    home: '#e07a4f', cart: '#4ca86b', food: '#e9893b', scooter: '#e5604d', car: '#4f8fd6', bolt: '#e3a72f', wifi: '#3fa6b8',
    health: '#e2607a', book: '#5b7fd6', paw: '#b07a4f', receipt: '#8e7a6a', store: '#2f9a8a', sparkle: '#8b6cdb', ticket: '#d6609c',
    bag: '#d0663f', gift: '#d65b8a', card: '#6c78c9', gem: '#4aa3c9', dice: '#9a63c9', briefcase: '#7a5c45', laptop: '#3f8fbf',
    bank: '#5a7a96', percent: '#3f9a6c', cash: '#3f9a6c', wallet: '#c4673d', transfer: '#8e7a6a', scale: '#8e7a6a', tag: '#a08c7c',
    cloud: '#4f8fd6', download: '#2f9a8a', upload: '#2f9a8a', restore: '#c4673d', wand: '#8b6cdb', palette: '#d6609c', coin: '#e3a72f', trash: '#d0563f', sms: '#c4673d', sync: '#c4673d',
    luggage: '#3f8fbf', people: '#c9733f', user: '#c9733f', shirt: '#b866c2', phone: '#3fa6b8', fuel: '#7a6a5a', coffee: '#9a6a45',
  };
  // what each category name means → icon. Words are checked first, the emoji only as a fallback.
  const WORDS = [
    [/deliver|uber ?eats|pickme food|takeaway/, 'scooter'],
    [/grocer|supermarket|food \(home\)|keells|cargills|vegetable/, 'cart'],
    [/eat|restaurant|dining|lunch|dinner|meal|snack|bakery/, 'food'],
    [/coffee|\btea\b|cafe/, 'coffee'],
    [/fuel|petrol|diesel/, 'fuel'],
    [/transport|taxi|bus\b|train|uber|pickme|ride|parking/, 'car'],
    [/trip|hotel|holiday|vacation|travel/, 'luggage'],
    [/bill|utilit|electric|water/, 'bolt'],
    [/internet|phone|mobile|data|communication|reload|wifi/, 'wifi'],
    [/health|medic|doctor|pharma|gym|fitness|hospital/, 'health'],
    [/learn|educat|course|class|school|book|personal dev/, 'book'],
    [/\bpets?\b|\bdog|\bcat\b|vet\b/, 'paw'],
    [/fee|fine|charge|penalt|tax\b/, 'receipt'],
    [/shopping|cloth|fashion|dress/, 'bag'],
    [/shopify|store|business|side hustle|client project/, 'store'],
    [/work tool|\bai\b|subscription|software|tools/, 'sparkle'],
    [/going out|entertain|movie|party|fun|outing|night/, 'ticket'],
    [/gift|charity|donat|alms/, 'gift'],
    [/\bemi\b|install|loan|credit card|lease/, 'card'],
    [/big purchase|electronic|gadget|furniture/, 'gem'],
    [/lotter|betting|gambl/, 'dice'],
    [/salary|wage|payroll|bonus|job/, 'briefcase'],
    [/freelanc|fiverr|upwork|commission|content|video/, 'laptop'],
    [/interest|dividend|investment/, 'percent'],
    [/family|parent|mother|father|friends/, 'people'],
    [/home|house|rent|household/, 'home'],
    [/allowance|other income|cash/, 'cash'],
    [/savings?|bank/, 'bank'],
  ];
  const EMOJI = [
    [/🛵/u, 'scooter'], [/🍛|🥦|🛒/u, 'cart'], [/🍔|🍕|🍽|🍜|🍱/u, 'food'], [/☕/u, 'coffee'], [/🚖|🚕|🚗|🚌|🚆|🛺/u, 'car'],
    [/💡|⚡|🔌|🚰/u, 'bolt'], [/📶|📱|☎/u, 'wifi'], [/🧘|💊|🏥|❤/u, 'health'], [/📘|📚|🎓/u, 'book'], [/🐶|🐱|🐾/u, 'paw'],
    [/💵|🧾/u, 'receipt'], [/🛍|👕|👗/u, 'bag'], [/🤖|✨/u, 'sparkle'], [/🎉|🎬|🎮|🎟/u, 'ticket'], [/🎁/u, 'gift'],
    [/💳/u, 'card'], [/💎|📦/u, 'gem'], [/🎰|🎲/u, 'dice'], [/💼/u, 'briefcase'], [/💻/u, 'laptop'], [/🏦/u, 'bank'],
    [/🏡|🏠/u, 'home'], [/✈|🏨/u, 'luggage'], [/👪|👨|👩/u, 'people'],
  ];
  function forName(name, type) {
    const s = String(name || '').toLowerCase();
    const label = s.replace(/[^\p{L}\p{N}\s()&'-]/gu, ' ');
    for (const [re, k] of WORDS) if (re.test(label)) return k;
    for (const [re, k] of EMOJI) if (re.test(s)) return k;
    return type === 'income' ? 'cash' : 'tag';
  }
  // a default emoji for every icon key (used when a category has no emoji of its own)
  const EMO = {
    home: '🏡', cart: '🛒', food: '🍔', scooter: '🛵', car: '🚖', bolt: '💡', wifi: '📶', health: '🧘', book: '📘', paw: '🐶',
    receipt: '🧾', store: '🏪', sparkle: '🤖', ticket: '🎉', bag: '🛍️', gift: '🎁', card: '💳', gem: '💎', dice: '🎰',
    briefcase: '💼', laptop: '💻', bank: '🏦', percent: '📈', cash: '💵', wallet: '👛', transfer: '🔁', scale: '⚖️', tag: '🏷️',
    luggage: '🧳', people: '👪', user: '🙂', shirt: '👕', phone: '📱', fuel: '⛽', coffee: '☕',
    ledger: '📒', pie: '📊', grid: '⚙️', cloud: '☁️', download: '💾', upload: '📥', restore: '♻️', wand: '🧹', palette: '🎨',
    coin: '💱', trash: '🗑️', sms: '📩', sync: '🔄',
  };
  const emoji = (k) => EMO[k] || '🏷️';
  const lineSvg = (k, size = 22) => `<svg class="i" viewBox="0 0 24 24" width="${size}" height="${size}" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${P[k] || P.tag}</svg>`;
  const color = (k) => C[k] || '#a08c7c';
  // tinted round tile with the icon in it
  const svg = (k, size = 22, e) => `<span class="emo" style="font-size:${Math.round(size * 0.95)}px">${e || emoji(k)}</span>`;
  const tile = (k, cls = '', size = 22, e) => `<span class="ico ${cls}" style="--ic:${color(k)}">${svg(k, size, e)}</span>`;
  const inner = (k) => P[k] || P.tag;
  // ---- colourful pictures: every emoji on screen that we have a picture for is shown as that picture.
  // The data keeps the plain emoji (Money Manager needs it); an emoji without a picture stays as it is.
  const PICS = new Set(self.EMOJI_PICS || []);
  const RE = /\p{Extended_Pictographic}(?:\uFE0F|\u200D\p{Extended_Pictographic}|\p{Emoji_Modifier})*/gu;
  const src = (e) => {
    const code = [...String(e || '')].map(c => c.codePointAt(0).toString(16)).filter(c => c !== 'fe0f' && !/^1f3f[b-f]$/.test(c)).join('-');
    return PICS.has(code) ? `icons/emoji/${code}.webp` : '';
  };
  const img = (e, url) => { const i = new Image(); i.className = 'em'; i.alt = e; i.draggable = false; i.src = url; return i; };
  function swap(node) {
    const text = node.data; RE.lastIndex = 0;
    if (!RE.test(text)) return; RE.lastIndex = 0;
    const out = document.createElement('em-t'); let at = 0, any = false;
    for (const m of text.matchAll(RE)) {
      const url = src(m[0]); if (!url) continue;
      any = true; out.append(text.slice(at, m.index), img(m[0], url)); at = m.index + m[0].length;
    }
    if (!any) return;
    out.append(text.slice(at));
    node.replaceWith(out);
  }
  const SKIP = 'svg, textarea, option, script, style, em-t';
  function paint(root) {
    if (root.nodeType === 3) { if (root.parentElement && !root.parentElement.closest(SKIP)) swap(root); return; }
    if (root.nodeType !== 1 || root.closest(SKIP)) return;
    const w = document.createTreeWalker(root, NodeFilter.SHOW_TEXT), list = [];
    while (w.nextNode()) if (!w.currentNode.parentElement.closest(SKIP)) list.push(w.currentNode);
    list.forEach(swap);
  }
  if (PICS.size && document.body) {
    paint(document.body);
    new MutationObserver(ms => ms.forEach(m => m.type === 'characterData' ? paint(m.target) : m.addedNodes.forEach(n => n.isConnected && paint(n))))
      .observe(document.body, { childList: true, subtree: true, characterData: true });
  }
  return { forName, svg, lineSvg, color, tile, inner, emoji, src };
})();
