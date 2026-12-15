/* MoneyTalk — "Say it": turn one spoken or typed sentence (Sinhala, Singlish or English) into entries.
   "අද කෑමට 50ක් ගියා. බස් එකට 40ක් ගියා." → [{ amount: 50, text: 'අද කෑමට …' }, { amount: 40, … }]
   Only reading the words lives here. Picking the category is in app.js (it needs the categories). */
const Voice = (() => {
  // ---- Sinhala letters → Latin, so "අම්මට" can find a category called "Amma" ----
  const CONS = { 'ක': 'k', 'ඛ': 'k', 'ග': 'g', 'ඝ': 'g', 'ඞ': 'ng', 'ච': 'ch', 'ඡ': 'ch', 'ජ': 'j', 'ඣ': 'j', 'ඤ': 'ny', 'ට': 't', 'ඨ': 't', 'ඩ': 'd', 'ඪ': 'd', 'ණ': 'n',
    'ත': 't', 'ථ': 't', 'ද': 'd', 'ධ': 'd', 'න': 'n', 'ප': 'p', 'ඵ': 'p', 'බ': 'b', 'භ': 'b', 'ම': 'm', 'ය': 'y', 'ර': 'r', 'ල': 'l', 'ව': 'v', 'ශ': 'sh', 'ෂ': 'sh',
    'ස': 's', 'හ': 'h', 'ළ': 'l', 'ෆ': 'f', 'ඹ': 'mb', 'ඳ': 'nd', 'ඬ': 'nd', 'ඟ': 'ng', 'ඦ': 'nj' };
  const VOW = { 'අ': 'a', 'ආ': 'a', 'ඇ': 'e', 'ඈ': 'e', 'ඉ': 'i', 'ඊ': 'i', 'උ': 'u', 'ඌ': 'u', 'එ': 'e', 'ඒ': 'e', 'ඔ': 'o', 'ඕ': 'o', 'ඓ': 'ai', 'ඖ': 'au', 'ඍ': 'ru' };
  const SIGN = { 'ා': 'a', 'ැ': 'e', 'ෑ': 'e', 'ි': 'i', 'ී': 'i', 'ු': 'u', 'ූ': 'u', 'ෘ': 'ru', 'ෲ': 'ru', 'ෙ': 'e', 'ේ': 'e', 'ො': 'o', 'ෝ': 'o', 'ෛ': 'ai', 'ෞ': 'au', '්': '' };
  function roman(w) {
    let out = '';
    const s = String(w).replace(/[‌‍]/g, '');
    for (let i = 0; i < s.length; i++) {
      const c = s[i];
      if (CONS[c]) { out += CONS[c]; const n = s[i + 1]; if (n in SIGN) { out += SIGN[n]; i++; } else out += 'a'; }
      else if (VOW[c]) out += VOW[c];
      else if (c === 'ං') out += 'n';
      else if (c === 'ඃ') out += 'h';
      else out += c.toLowerCase();
    }
    return out;
  }
  // the same sound written two ways: "thaththa" / "tatta"
  const flat = (s) => String(s).toLowerCase().replace(/th/g, 't').replace(/dh/g, 'd').replace(/w/g, 'v').replace(/[^a-z0-9]/g, '').replace(/(.)\1+/g, '$1');

  // ---- numbers said as words ----
  const UNIT = { 'එක': 1, 'දෙ': 2, 'තුන්': 3, 'හාර': 4, 'හතර': 4, 'පන්': 5, 'හය': 6, 'හත්': 7, 'අට': 8, 'නව': 9, 'දහ': 10 };
  const WORDNUM = [   // [regex at the start of a word, value, may stand alone]
    [/^(සීය|සියය|සීයක|සියයක)/, 100], [/^(දාහ|දහස)/, 1000],
  ];
  function wordNumber(w) {
    for (const [u, n] of Object.entries(UNIT)) {
      if (w.startsWith(u + 'සීය') || w.startsWith(u + 'සිය')) return n * 100;
      if (w.startsWith(u + 'දාහ') || w.startsWith(u + 'දහස')) return n * 1000;
    }
    for (const [re, n] of WORDNUM) if (re.test(w)) return n;
    if (/^(පනහ|පනහක|පණහ)/.test(w)) return 50;
    if (/^(සියය|hundred)$/i.test(w)) return 100;
    return null;
  }

  // ---- a token is an amount: "50", "50ක්", "රු.500", "1,500/-", "1.5k", "2000යි", "පන්සීයක්" ----
  function amountOf(tok) {
    const t = tok.replace(/^(rs\.?|රු\.?|රුපියල්)/i, '');
    let m = /^(\d+(?:\.\d+)?)(k|දාහ\S*|දහස\S*)?/i.exec(t);
    // Singlish "500k" is the Sinhala "500ක්" (500), but "5k" and "1.5k" are thousands
    if (m && m[0].length) { let n = parseFloat(m[1]); if (m[2] && !(/^k$/i.test(m[2]) && n >= 100 && !m[1].includes('.'))) n *= 1000; return n > 0 ? Math.round(n * 100) / 100 : null; }
    return wordNumber(t);
  }

  // "ඊයේ" yesterday, "පෙරේදා" the day before
  const DAYS = [[/^(ඊයේ|ඊයෙ|ඊයෙත්|iye|yesterday)$/i, 1], [/^(පෙරේදා|පෙරෙදා|peredha|pereda)$/i, 2], [/^(අද|ada|today)$/i, 0]];
  const dayOf = (tok) => { for (const [re, n] of DAYS) if (re.test(tok)) return n; return null; };

  // money came in, not went out
  const INCOME = /^(පඩිය|පඩි|පඩියත්|padi|padiya|pagi|pagiya|salary|සැලරි|ලැබුණා|ලැබුනා|ලැබුණු|bonus|බෝනස්|income|received)/i;
  // words that say nothing about the category
  const STOP = new Set(['අද', 'ඊයේ', 'පෙරේදා', 'ගියා', 'ගියේ', 'දුන්නා', 'දුන්න', 'ගත්තා', 'ගත්ත', 'දැම්මා', 'කළා', 'කලා', 'ගෙව්වා', 'ගැහුවා', 'යැව්වා', 'වලට', 'වියදම්', 'වුණා', 'උනා', 'එකක්', 'එකට',
    'එකේ', 'එකේදී', 'එක', 'එකෙන්', 'ක්', 'කට', 'රුපියල්', 'රු', 'විදියට', 'විදිහට', 'වගේ', 'සහ', 'හා', 'ඒ', 'මම', 'මට', 'යන්න', 'ආවා', 'ගිහින්', 'තමයි', 'නේ', 'ද', 'වල',
    'මේ', 'ඔක්කොම', 'ඔක්කොගෙම', 'කරේ', 'කළේ', 'කරන්න', 'ඇඩ්', 'දාන්න', 'කියන්නේ', 'කිව්වේ', 'සිංහලෙන්', 'වලින්', 'එකෙන්', 'හෙලෝ', 'හලෝ', 'ඉතින්', 'අනේ',
    'hello', 'hi', 'add', 'cash', 'කෑෂ්', 'please', 'and', 'the', 'for', 'to', 'a', 'an', 'on', 'of', 'rs', 'today', 'yesterday', 'spent', 'paid', 'gave', 'bought', 'i', 'my', 'ada', 'giya', 'dunna', 'gaththa']);

  // a spoken past tense ends the piece: ගියා, දුන්නා, ගත්තා, කෑවා, බිව්වා, ගෙව්වා… (not තාත්තා, අම්මා, අක්කා)
  const VERB = /^(?!තාත්ත|අම්ම|අක්ක|අයිය)\S*(ගියා|ගියේ|න්නා|ත්තා|දැම්මා|වා|කළා|කලා|කරා|වුණා|උනා|ලැබුණා|ලැබුනා|බැන්දා)$|^(spent|paid|gave|bought|giya|dunna|gaththa|damma|gewwa)$/i;
  const MOD = /(විදියට|විදිහට|එකේදී|එකෙදි|වෙනුවෙන්|නිසා|දී)$/;
  const tokens = (s) => s.split(/\s+/).map(t => t.replace(/^[“"'(]+|[”"').,!?:;]+$/g, '')).filter(Boolean);

  // the whole message → pieces with one amount each
  function parse(text) {
    const clean = String(text || '').replace(/(\d),(\d{3})/g, '$1$2').replace(/\/-/g, '').replace(/\b(rs|රු)\.\s*/gi, 'රු ').replace(/(rs|රු)\.\s*/gi, 'රු ').replace(/(\d)\s+(ක්|යි|ක)(?=\s|$)/g, '$1$2');
    const sentences = clean.split(/\.(?!\d)|[!?;\n]+|,\s+|\s+(?:ඊට පස්සේ|ඊට පස්සෙ|පස්සේ|then|and then)\s+/i).map(s => s.trim()).filter(Boolean);
    const out = []; let back = 0, leftover = '';
    for (const sen of sentences) {
      const toks = tokens(sen);
      const at = toks.map((t, i) => [i, amountOf(t)]).filter(([, n]) => n);
      // "දාහයි පන්සීයක්" = 1000 + 500
      for (let k = at.length - 1; k > 0; k--) if (at[k][0] === at[k - 1][0] + 1 && /යි$/.test(toks[at[k - 1][0]])) { at[k - 1][1] += at[k][1]; at.splice(k, 1); }
      if (!at.length) { const said = toks.map(dayOf).filter(x => x != null); if (said.length) back = said[said.length - 1]; if (out.length) out[out.length - 1].words.push(...toks.filter(t => dayOf(t) == null)); else leftover += ' ' + sen; continue; }
      // one amount per piece. "250 kema 40 bus": a piece starts at its amount.
      // "කෑමට 50ක් ගියා බස් එකට 40ක් ගියා": a piece ends after its "ගියා" (and a "… විදියට" right after it), or right after its amount
      const first = at[0][0] === 0;
      let from = 0;
      at.forEach(([i, n], k) => {
        let end = toks.length;
        if (k < at.length - 1) {
          const next = at[k + 1][0];
          if (first) end = next;
          else {
            end = i + 1;
            let verb = false;
            for (let j = i + 1; j < next; j++) { if (dayOf(toks[j]) != null) { end = j; break; } if (VERB.test(toks[j])) { end = j + 1; verb = true; break; } }
            if (verb) for (let j = end; j < Math.min(end + 3, next); j++) if (MOD.test(toks[j])) { end = j + 1; break; }
          }
        }
        const words = toks.slice(from, end), said = words.map(dayOf).filter(x => x != null);
        if (said.length) back = said[said.length - 1];
        out.push({ amount: n, back, words }); from = end;
      });
    }
    if (leftover && out.length) out[0].words.unshift(...tokens(leftover));
    return out.map(p => {
      const words = p.words.filter(t => !amountOf(t) && !/^(rs\.?|රු\.?|රුපියල්)$/i.test(t));
      return {
        amount: p.amount, back: p.back, income: words.some(w => INCOME.test(w)),
        text: p.words.join(' '),
        words: words.filter(w => !STOP.has(w.toLowerCase()) && dayOf(w) == null && w.length > 1),
      };
    }).map(p => Object.assign(p, { note: p.words.filter(w => !VERB.test(w) && !/^(cash|කෑෂ්)$/i.test(w)).join(' ').slice(0, 60) }));
  }
  return { parse, roman, flat, amountOf };
})();
if (typeof module !== 'undefined') module.exports = Voice;
