/* Pocket Ledger — read bank SMS text and turn it into a draft transaction.
   Nothing is sent anywhere: the text is only read on this phone. */
const Sms = (() => {
  const num = (s) => parseFloat(String(s).replace(/,/g, ''));
  const pad = (n) => String(n).padStart(2, '0');

  // bank names as they appear in SMS → words we look for in the user's account names
  const BANKS = [
    [/people'?s\s*(bank|pay)|\bpeoples\b|\bpb\b|lpay/i, ['people']],
    [/commercial\s*bank|\bcom\s*bank\b|\bcombank\b/i, ['com', 'commercial']],
    [/\bboc\b|bank of ceylon/i, ['boc', 'ceylon']],
    [/sampath/i, ['sampath']],
    [/\bhnb\b|hatton/i, ['hnb', 'hatton']],
    [/seylan/i, ['seylan']],
    [/\bndb\b|national development/i, ['ndb']],
    [/nations\s*trust|\bntb\b/i, ['ntb', 'nations']],
    [/\bdfcc\b/i, ['dfcc']],
    [/pan\s*asia/i, ['pan asia', 'panasia']],
    [/union\s*bank/i, ['union']],
    [/\bnsb\b|national savings/i, ['nsb']],
    [/amana\s*bank/i, ['amana']],
    [/\bhsbc\b/i, ['hsbc']],
    [/cargills\s*bank/i, ['cargills bank']],
    [/standard\s*chartered/i, ['standard chartered']],
    [/\bsdb\b|sanasa/i, ['sdb', 'sanasa']],
  ];

  function findDate(t) {
    let m = t.match(/(20\d{2})-(\d{1,2})-(\d{1,2})/);              // 2026-12-09
    if (m) return `${m[1]}-${pad(m[2])}-${pad(m[3])}`;
    m = t.match(/(\d{1,2})\/(\d{1,2})\/(20\d{2})/);                // 09/12/2026 (day first in Sri Lanka)
    if (m) return `${m[3]}-${pad(m[2])}-${pad(m[1])}`;
    m = t.match(/(\d{1,2})[-\s]([A-Za-z]{3})[-\s](20\d{2}|\d{2})\b/); // 09-Dec-2026 / 09 Dec 26
    if (m) {
      const mi = 'janfebmaraprmayjunjulaugsepoctnovdec'.indexOf(m[2].toLowerCase()) / 3;
      if (mi >= 0) return `${m[3].length === 2 ? '20' + m[3] : m[3]}-${pad(mi + 1)}-${pad(m[1])}`;
    }
    m = t.match(/\b(\d{1,2})\/(\d{1,2})\/(\d{2})\b/);             // 09/12/26 (Commercial Bank)
    if (m) return `20${m[3]}-${pad(m[2])}-${pad(m[1])}`;
    return null;
  }
  // time of day, 24 hours: "@13:28", "13:28:48" or "04:06 PM"
  function findTime(t) {
    const m = t.match(/\b(\d{1,2}):(\d{2})(?::\d{2})?\s*([ap]m)?\b/i); if (!m) return '';
    let h = +m[1]; if (m[3]) h = h % 12 + (/p/i.test(m[3]) ? 12 : 0);
    return h < 24 ? pad(h) + ':' + m[2] : '';
  }

  // shop names the way people say them ("ANTHROPIC* CLAUDE SUB SAN FRANCISCO US" → Claude)
  const NICE = [[/anthropic|claude/i, 'Claude'], [/openai|chatgpt/i, 'ChatGPT'], [/\bsuno\b/i, 'Suno'], [/midjourney/i, 'Midjourney'], [/elevenlabs/i, 'ElevenLabs'],
    [/higgsfield/i, 'Higgsfield'], [/netflix/i, 'Netflix'], [/spotify/i, 'Spotify'], [/youtube/i, 'YouTube'], [/canva/i, 'Canva'], [/apple\.com|itunes|icloud/i, 'Apple'], [/google/i, 'Google'], [/pick\s*me\s*food/i, 'PickMe Food'], [/pick\s*me/i, 'PickMe'], [/uber\s*eats/i, 'Uber Eats'], [/\buber\b/i, 'Uber'], [/facebk|facebook/i, 'Facebook ads']];
  function shopName(s) {
    const n = NICE.find(([re]) => re.test(s)); if (n) return n[1];
    return s.replace(/\s+[A-Z]{2}$/, '').replace(/\s+(?:colombo(?:\s*\d+)?|kandy|galle|negombo|san francisco|london|singapore|dublin|amsterdam|new york)$/i, '').replace(/\s*\*\s*/g, ' ').trim() || s.trim();
  }
  // the bank said no: nothing was paid
  const declined = (text) => /\bdeclined\b|insufficient (?:funds|balance)|\bunsuccessful\b/i.test(text || '') && !/\b(?:debited|credited)\b/i.test(text || '');
  // a payment that was taken back ("Your transaction at Some Shop on your card ending with 1234 has been cancelled"): no amount in it, only the shop and the card
  const CANCEL = /\btransaction\s+at\s+(.+?)\s+on\s+your\s+(?:debit\s+|credit\s+)?card\b.{0,40}?\bhas\s+been\s+(?:cancell?ed|reversed)\b/i;
  const cancelled = (text) => { const t = String(text || '').replace(/\s+/g, ' '), m = t.match(CANCEL); return m ? { shop: shopName(m[1]), card: cardNumber(t) } : null; };
  // the end of the debit/credit card number, e.g. "debit card ending #1234"
  const cardNumber = (text) => (String(text || '').match(/\bcard\s+(?:no\.?\s*|number\s*)?(?:ending\s*(?:with|in)?\s*)?[#:]?\s*[0-9xX*\-]*?(\d{4})\b/i) || [])[1] || '';

  const AMT = '(?:rs\\.?|lkr|රු\\.?)\\s*([\\d,]+(?:\\.\\d{1,2})?)';

  // short form (BOC): "POS/ATM Transaction Rs 600.00 From A/C No XXXXXXX123. Balance available Rs …". From = money out, To = money in
  const MOVE = new RegExp('^\\W*([A-Za-z][A-Za-z/ .&-]{1,40}?)\\s*' + AMT + '\\s+(from|to)\\s+(?:your\\s+)?a\\/c\\s*(?:no\\.?)?\\s*[0-9xX*-]*\\d\\s*(?:[.,]|$)', 'i');
  // Commercial Bank: "We wish to confirm a CRM Deposit at 10:00 for Rs. 500.00 through … to your account 8*****1234"
  const DEPOSIT = new RegExp('confirm\\s+an?\\s+([A-Za-z ]{0,20}?)\\s*deposit\\b.{0,30}?\\bfor\\s+' + AMT, 'i');
  // "Withdrawal at Some Bank TOWN LK for LKR 500.00 on … from card ending #1234"
  const CASHOUT = new RegExp('\\bwithdrawal\\s+at\\s+(.+?)\\s+for\\s+' + AMT, 'i');
  // paid in the bank's own app (People's Pay): "Mobile Payment Successful, LKR 100.00 to Some Shop Ref No 0000 on …", "Payment of Rs 100 to Some Shop was successful"
  const PAYEE = "\\s+(?:to|for|at)\\s+([A-Za-z0-9][A-Za-z0-9 &'./()-]*?)", OKAY = '(?:(?:is|was|has been)\\s+)?(?:successful(?:ly)?|completed)';
  const PAID = [new RegExp('\\b(?:payment|reload|recharge|top-?up)\\s+' + OKAY + '\\b[^A-Za-z0-9]{0,4}(?:of\\s+|for\\s+)?' + AMT + PAYEE + '(?=\\s+(?:ref|on|from|via|a\\/c|acc?)\\b|[.,](?:\\s|$)|$)', 'i'),
    new RegExp('\\b(?:payment|reload|recharge|top-?up)\\s+(?:of|for)\\s+' + AMT + PAYEE + '(?:\\s+(?:ref|on|from|via)\\b.*?)?\\s+' + OKAY + '\\b', 'i')];
  const paidIn = (t) => { t = String(t || '').replace(/\s+/g, ' ').trim(); return PAID[0].exec(t) || PAID[1].exec(t); };
  const isPaid = (t) => !declined(t) && !!paidIn(t);
  const isMove = (t) => { t = String(t || '').replace(/\s+/g, ' ').trim(); return MOVE.test(t) || DEPOSIT.test(t) || CASHOUT.test(t); };
  // the bank's own balance in the SMS, however it is written (Av_Bal, Avl Bal, Balance available…). Not a card limit or a debt.
  function balanceIn(t) {
    if (/credit card|\blimit\b|outstanding|\bmin(?:imum|\.)?\s+bal/i.test(t)) return null;
    const m = t.match(/\bav[a-z]*[\s._]*bal[a-z]*[^\d]{0,14}([\d,]+\.\d{2})/i) || t.match(/\bbal[a-z]*[^\d]{0,24}?([\d,]+\.\d{2})/i) || t.match(/\b(?:av[a-z]*[\s._]*)?bal[a-z]*[^\d]{0,20}(?:rs\.?|lkr)\s*([\d,]+)\b/i);
    return m ? num(m[1]) : null;
  }

  function parse(text, sender) {
    const r = read(text);
    if (r && sender && BANKS.some(([re]) => re.test(sender))) r.sourceBank = sender;
    return r;
  }
  function atmFee(r) {
    const left = +(r.amount % 100).toFixed(2);
    if (left > 0 && left <= 50 && r.amount > 100) { r.fee = left; r.amount = +(r.amount - left).toFixed(2); }
  }
  function read(text) {
    const t = String(text || '').replace(/\s+/g, ' ').trim();
    if (!t) return null;
    // log-in alerts and OTP codes are not money
    if (/\bOTP\b|one[- ]time (?:password|pin)|logged in to|log-?in alert|\b(?:use|enter)\s+(?:the\s+|this\s+)?code\b/i.test(t) && !/debited|credited|transfer successful|has been authori[sz]ed/i.test(t)) return null;
    if (declined(t)) return null;
    const r = { date: findDate(t), time: findTime(t), sourceBank: null, toBank: null, note: '' };

    // card purchase (Commercial Bank): "Purchase at SHOP CITY US for USD 20.00 on … has been authorised on your debit card ending #1234"
    const card = t.match(/purchase\s+at\s+(.+?)\s+for\s+([A-Z]{3}|rs\.?)\s*([\d,]+(?:\.\d{1,2})?)/i);
    if (card && /authori[sz]ed|approved|successful/i.test(t)) {
      const cur = /^(?:rs\.?|lkr)$/i.test(card[2]) ? 'LKR' : card[2].toUpperCase(), n = num(card[3]);
      if (!(n > 0)) return null;
      r.type = 'expense'; r.card = cardNumber(t); r.note = shopName(card[1]); r.amount = n;
      const cb = balanceIn(t); if (cb != null) r.balanceAfter = cb;
      if (/dear cardholder/i.test(t)) r.sourceBank = 'Commercial Bank';
      // paid in dollars etc.: the rupees are only known from the bank app, so the amount stays empty
      if (cur !== 'LKR') { r.fx = cur + ' ' + n.toFixed(2); r.amount = 0; }
      return r;
    }

    const paid = paidIn(t);
    if (paid && num(paid[1]) > 0) {
      r.type = 'expense'; r.paid = true; r.amount = num(paid[1]); r.note = shopName(paid[2].trim());
      const ph = t.match(/\bref\s*(?:no|number)?\.?\s*:?\s*(?:\+?94|0)(7\d{8})\b/i); if (ph) r.ref = '0' + ph[1];   // the phone number that got the reload
      if (/call 1961|people'?s pay/i.test(t)) r.sourceBank = "People's Bank";
      const b = balanceIn(t); if (b != null) r.balanceAfter = b;
      return r;
    }

    const dep = t.match(DEPOSIT), co = t.match(CASHOUT);
    if (dep && num(dep[2]) > 0) {
      r.type = 'income'; r.amount = num(dep[2]); r.sourceBank = 'Commercial Bank'; r.note = (dep[1].trim() + ' deposit').trim();
      if (/\b(crm|cdm|cash)\b/i.test(dep[1])) { r.cashIn = true; r.note = 'Cash deposit'; }
      const b = balanceIn(t); if (b != null) r.balanceAfter = b;
      return r;
    }
    if (co && num(co[2]) > 0) {   // the bank named here owns the cash machine, not your account
      r.type = 'transfer'; r.atm = true; r.card = cardNumber(t); r.amount = num(co[2]); r.note = 'ATM'; r.atmAt = co[1]; r.sourceBank = 'Commercial Bank'; atmFee(r);
      const b = balanceIn(t); if (b != null) r.balanceAfter = b;
      return r;
    }

    // which bank sent it / which bank is mentioned as the destination
    const toM = t.match(new RegExp(AMT + '\\s+to\\s+([A-Za-z\'\\s-]+?)(?:\\s+(?:plc|account|a\\/c|ac)\\b|\\s+on\\b|\\.|,)', 'i'));
    if (toM) r.toBank = toM[2].trim();
    for (const [re] of BANKS) {
      const hits = t.match(new RegExp(re.source, 'gi'));
      if (hits && (!r.toBank || !re.test(r.toBank))) { r.sourceBank = r.sourceBank || hits[0]; }
    }
    if (/lpay|people'?s pay|your a\/c \d{3}-\d{4}\*+\d{2}|\bav_bal\b|call 1961/i.test(t)) r.sourceBank = "People's Bank";
    if (r.toBank) r.toBank = r.toBank.replace(/[\s-]+$/, '');

    const mv = t.match(MOVE);
    if (mv) {
      const kind = mv[1].trim();
      r.amount = num(mv[2]); if (!(r.amount > 0)) return null;
      if (/to/i.test(mv[3])) { r.type = 'income'; if (/deposit|cheque|salary|interest/i.test(kind)) r.note = kind; }
      else if (/transfer|\btfr\b|ceft|slips/i.test(kind)) { r.type = 'transfer'; r.debitOnly = true; }
      else if (/withdraw|^atm\b/i.test(kind)) { r.type = 'transfer'; r.atm = true; r.note = 'ATM'; atmFee(r); }
      else { r.type = 'expense'; if (/\batm\b/i.test(kind)) r.maybeCash = true; else if (!/^(pos|card|debit)?\s*(transaction|debit|purchase|payment)?$/i.test(kind)) r.note = kind; }
      const b = balanceIn(t); if (b != null) r.balanceAfter = b;
      return r;
    }

    const debit = t.match(new RegExp('debited\\s+(?:by|with|for)?\\s*' + AMT, 'i')) || t.match(new RegExp(AMT + '\\s+(?:has been\\s+|was\\s+)?debited', 'i'));
    const credit = t.match(new RegExp('credited\\s+(?:by|with|for)?\\s*' + AMT, 'i')) || t.match(new RegExp(AMT + '\\s+(?:has been\\s+|was\\s+)?credited', 'i'));
    const transfer = t.match(new RegExp('(?:fund\\s*transfer|transferred|transfer)(?:\\s+successful\\.?)?[^.]*?' + AMT + '\\s+to\\b', 'i')) || (toM && /transfer/i.test(t) ? toM : null);
    const spent = t.match(new RegExp('(?:purchase|spent|payment|paid|pos|txn|transaction)[^.]{0,40}?' + AMT, 'i')) || t.match(new RegExp(AMT + '[^.]{0,30}?(?:purchase|spent|at\\s)', 'i'));

    if (transfer) {
      r.type = 'transfer';
      r.amount = num(transfer[1]);
      const deb = debit ? num(debit[1]) : 0;
      if (deb > r.amount && deb - r.amount < r.amount * 0.2 + 500) r.fee = +(deb - r.amount).toFixed(2);  // 7025 debited for 7000 → 25 fee
    } else if (credit && !debit) {
      r.type = 'income'; r.amount = num(credit[1]);
    } else if (debit) {
      r.type = 'expense'; r.amount = num(debit[1]);
      const where = t.match(/\bat\s+([A-Z][A-Za-z0-9 &'.-]{2,40}?)(?:\s+on\b|\.|,|\)|\s+avl|\s+av_bal|$)/i);
      if (where) r.note = where[1].trim();
      if (/\b(?:tfr|transfer|ceft|slips)\b/i.test(t)) { r.type = 'transfer'; r.debitOnly = true; r.note = ''; }
      // cash machine: bank → cash. The SMS amount includes the charge (25005 = 25000 cash + 5; another bank's ATM = + 30).
      // ATMs only give 100s, so what is left over is the charge.
      else if (/\(\s*ATM\b|ATM\s+(?:cash\s+)?withdraw|cash\s+withdraw/i.test(t)) {
        r.type = 'transfer'; r.atm = true; atmFee(r);
        r.note = r.note ? 'ATM · ' + r.note : 'ATM';
      }
    } else if (spent) {
      r.type = 'expense'; r.amount = num(spent[1]);
    } else return null;
    if (!r.note) {
      const at = t.match(/\bat\s+([A-Z0-9][A-Za-z0-9 &'.-]{2,30}?)(?:\s+on\b|\.|,|\s+avl|\s+av_bal|$)/i);
      const paren = t.match(/\(([A-Za-z][A-Za-z ]{2,25}?)\s*@/);
      if (at) r.note = at[1].trim(); else if (paren && !/tfr|transfer|^pos$|lpay/i.test(paren[1].trim())) r.note = paren[1].trim();
    }
    if (!(r.amount > 0)) return null;
    const bal = balanceIn(t); if (bal != null) r.balanceAfter = bal;
    return r;
  }

  // match a bank name from the SMS to one of the user's accounts
  function accountFor(bankText, accounts) {
    if (!bankText) return null;
    const live = accounts.filter(a => !a.hidden && !a.person);
    for (const [re, words] of BANKS) {
      if (!re.test(bankText)) continue;
      const hit = live.find(a => words.some(w => a.name.toLowerCase().replace(/\s+/g, ' ').startsWith(w)))
        || live.find(a => words.some(w => a.name.toLowerCase().includes(w)));
      if (hit) return hit;
    }
    const first = bankText.toLowerCase().split(/\s+/)[0];
    return first.length > 2 ? live.find(a => a.name.toLowerCase().includes(first)) || null : null;
  }

  // account numbers in the SMS, e.g. "A/C 000-1234****00" (masked) or "Account 1234567890"
  function numbers(t) {
    t = String(t || '').replace(/\s+/g, ' ');
    const out = [], own = isMove(t);   // short form: the only number is yours, also after "To"
    const re = /(a\/c|acc(?:ount)?|ac|card)\s*(?:no\.?|number|ending(?:\s+with)?)?\s*[:#]?\s*([0-9xX*][0-9xX*\- ]{2,24}[0-9])/gi;
    let m;
    while ((m = re.exec(t))) {
      const before = t.slice(Math.max(0, m.index - 60), m.index);
      const role = !own && /\bto\b[^.]*$/i.test(before) ? 'to' : 'from';
      out.push({ kind: m[1], mask: m[2].replace(/[\s-]/g, '').replace(/[xX]/g, '*'), role });
    }
    return out;
  }
  // does a number saved on an account fit a (maybe masked) number from the SMS?
  function numberFits(saved, mask) {
    const d = String(saved || '').replace(/\D/g, '');
    if (d.length < 2 || !mask) return false;
    const full = new RegExp('^' + mask.replace(/\*+/g, (s) => '\\d{' + s.length + '}') + '$');
    if (full.test(d)) return true;
    const tail = (mask.match(/(\d+)$/) || [])[1] || '';   // the visible end digits
    return tail.length >= 2 && (d.endsWith(tail) || tail.endsWith(d));
  }
  function accountByNumber(text, role, accounts) {
    for (const n of numbers(text).filter((x) => x.role === role)) {
      const hit = accounts.filter((a) => !a.hidden && a.acctNo && numberFits(a.acctNo, n.mask));
      if (hit.length === 1) return hit[0];
    }
    return null;
  }

  function toNumber(text) {
    const n = numbers(text).find((x) => x.role === 'to' && !x.mask.includes('*'));
    return n ? n.mask.replace(/\D/g, '') : '';
  }

  // the bank's full name, for a new account
  const BANK_NAMES = ["People's Bank", 'Commercial Bank', 'BOC', 'Sampath Bank', 'HNB', 'Seylan Bank', 'NDB', 'Nations Trust Bank', 'DFCC', 'Pan Asia Bank', 'Union Bank', 'NSB', 'Amana Bank', 'HSBC', 'Cargills Bank', 'Standard Chartered', 'SDB Bank'];
  const bankName = (s) => { const i = s ? BANKS.findIndex(([re]) => re.test(s)) : -1; return i < 0 ? '' : BANK_NAMES[i]; };
  // the visible end of your own account number in the SMS
  const ownTail = (text) => { const n = numbers(text).find(x => x.role === 'from' && !/card/i.test(x.kind)); return n ? (n.mask.match(/(\d+)$/) || [])[1] || '' : ''; };

  // a simple badge for each bank: short name, card colour, text colour (no logos)
  const BADGE = [['PB', '#f2b71b', '#7a1420'], ['CB', '#1f6fb8', '#fff'], ['BOC', '#f5c01f', '#2b2b2b'], ['SB', '#ee7623', '#fff'], ['HNB', '#1d3f7c', '#ffd24a'], ['SEY', '#d3232f', '#fff'],
    ['NDB', '#a3202c', '#fff'], ['NTB', '#1b4f8f', '#fff'], ['DFCC', '#c21f2d', '#fff'], ['PAB', '#2a5ca8', '#fff'], ['UB', '#1c84c6', '#fff'], ['NSB', '#c8542a', '#fff'],
    ['AB', '#0f7a5a', '#fff'], ['HSBC', '#c8102e', '#fff'], ['CGB', '#b5202c', '#fff'], ['SC', '#1c6fb5', '#fff'], ['SDB', '#1f7a3d', '#fff']];
  const bankAt = new Map();   // name → which bank, kept because lists ask for it hundreds of times
  const bankIdx = (s) => { if (!s) return -1; if (!bankAt.has(s)) bankAt.set(s, BANKS.findIndex(([re]) => re.test(s))); return bankAt.get(s); };
  const bankBadge = (s) => { const i = bankIdx(s); return i < 0 ? null : { text: BADGE[i][0], bg: BADGE[i][1], fg: BADGE[i][2] }; };
  // every account of the bank in the SMS (one person can have several at the same bank)
  function accountsFor(bankText, accounts) {
    const i = bankIdx(bankText); if (i < 0) { const a = accountFor(bankText, accounts); return a ? [a] : []; }
    const word = (n) => BANKS[i][1].some(w => n.startsWith(w) && !/^[a-z]/.test(n.slice(w.length).replace(/^'?s\b/, '')));
    const l = accounts.filter(a => !a.hidden && !a.person && (bankIdx(a.name) === i || (bankIdx(a.name) < 0 && word(a.name.toLowerCase().replace(/\s+/g, ' ')))));
    if (l.length) return l;
    const a = accountFor(bankText, accounts); return a ? [a] : [];
  }
  return { isMove, isPaid, accountsFor, BANK_NAMES, bankBadge, bankName, ownTail, parse, declined, cancelled, cardNumber, shopName, accountFor, accountByNumber, numbers, numberFits, toNumber };
})();
