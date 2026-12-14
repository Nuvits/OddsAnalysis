'use strict';
// Daily reel picker: upcoming bwin fixtures → same analysis as the page → the strongest matches.
// A match qualifies when at least MIN_MATCHES past matches had similar odds (±TOL on all three) and at least one
// outcome happened in more than HOT of them. The best ones (highest such share) are picked.
//
// For every pick it writes the reel props for each language (same shape as the page's "Create Reels video" button)
// and the post texts (Instagram caption, YouTube title and description).
//
// CLI: node autopost/pick.js [--data data] [--out out/daily] [--date YYYY-MM-DD] [--days 1] [--max 2] [--lead 3]
//   --date  first fixture day to consider (default: today, UTC); --days  how many days from it (default 1)
//   --lead  only matches kicking off at least this many hours from now (default 3)
// Writes <out>/picks.json and prints a summary. Exit code 0 also when nothing qualifies (picks.json is then []).
//
// The matching and the statistics mirror public/app.js (findMatches in range mode, computeStats, implied, outcomes);
// change both together.

const fs = require('fs');
const path = require('path');

const TOL = 0.05;        // range ± on each of the three odds (the page's default)
const MIN_MATCHES = 30;  // same limit as the page and reelrender.js
const HOT = 0.75;        // "above 75 %"
const C = { lg: 0, date: 1, home: 2, away: 3, o1: 4, o0: 5, o2: 6, fh: 7, fa: 8, hh: 9, ha: 10 };

const LEAGUES = {
  tr: {
    E0: 'İngiltere Premier Lig', E1: 'İngiltere Championship', E2: 'İngiltere League One', E3: 'İngiltere League Two',
    EC: 'İngiltere National League', SC0: 'İskoçya Premiership', SC1: 'İskoçya Championship', SC2: 'İskoçya League One',
    SC3: 'İskoçya League Two', D1: 'Almanya Bundesliga', D2: 'Almanya 2. Bundesliga', I1: 'İtalya Serie A', I2: 'İtalya Serie B',
    SP1: 'İspanya La Liga', SP2: 'İspanya Segunda', F1: 'Fransa Ligue 1', F2: 'Fransa Ligue 2', N1: 'Hollanda Eredivisie',
    B1: 'Belçika Pro Lig', P1: 'Portekiz Liga', T1: 'Türkiye Süper Lig', G1: 'Yunanistan Süper Lig',
  },
  en: {
    E0: 'England Premier League', E1: 'England Championship', E2: 'England League One', E3: 'England League Two',
    EC: 'England National League', SC0: 'Scotland Premiership', SC1: 'Scotland Championship', SC2: 'Scotland League One',
    SC3: 'Scotland League Two', D1: 'Germany Bundesliga', D2: 'Germany 2. Bundesliga', I1: 'Italy Serie A', I2: 'Italy Serie B',
    SP1: 'Spain La Liga', SP2: 'Spain Segunda', F1: 'France Ligue 1', F2: 'France Ligue 2', N1: 'Netherlands Eredivisie',
    B1: 'Belgium Pro League', P1: 'Portugal Liga', T1: 'Turkey Süper Lig', G1: 'Greece Super League',
  },
};

// Labels as on the page (public/app.js I18N), only what the reel and the captions need
const L = {
  tr: {
    draw: '0', cardFT: 'Maç Sonucu', cardHT: 'İlk Yarı Sonucu', cardBTTS: 'Karşılıklı Gol', yes: 'Var', no: 'Yok',
    cardOU25: '2,5 Gol Alt / Üst', cardHTOU15: 'İY 1,5 Gol Alt / Üst', cardOU15: '1,5 Gol Alt / Üst', cardOU35: '3,5 Gol Alt / Üst',
    under: 'Alt', over: 'Üst', cardGoals: 'Toplam Gol', cardHTFT: 'İY / MS', filter: 'tüm tarihler · tüm ligler',
  },
  en: {
    draw: 'X', cardFT: 'Full-time result', cardHT: 'Half-time result', cardBTTS: 'Both teams to score', yes: 'Yes', no: 'No',
    cardOU25: 'Over / Under 2.5 goals', cardHTOU15: '1st half Over / Under 1.5', cardOU15: 'Over / Under 1.5 goals', cardOU35: 'Over / Under 3.5 goals',
    under: 'Under', over: 'Over', cardGoals: 'Total goals', cardHTFT: 'HT / FT', filter: 'all dates · all leagues',
  },
};

const odd = (v, lang) => (lang === 'tr' ? v.toFixed(2).replace('.', ',') : v.toFixed(2));
const pct = (p, lang) => (lang === 'tr' ? '%' + Math.round(p * 100) : Math.round(p * 100) + '%');
const fmtDate = (iso, lang) => (lang === 'tr' ? `${iso.slice(8, 10)}.${iso.slice(5, 7)}.${iso.slice(0, 4)}` : `${iso.slice(8, 10)}/${iso.slice(5, 7)}/${iso.slice(0, 4)}`);
const res = (h, a) => (h > a ? '1' : h < a ? '2' : '0');

function findMatches(matches, target) {
  const tol = TOL + 1e-9;
  return matches.filter((m) => Math.abs(m[C.o1] - target[0]) <= tol && Math.abs(m[C.o0] - target[1]) <= tol && Math.abs(m[C.o2] - target[2]) <= tol);
}

function computeStats(set) {
  const st = {
    n: set.length, ms: { 1: 0, 0: 0, 2: 0 }, iy: { 1: 0, 0: 0, 2: 0 }, iyN: 0, htft: {},
    kg: { yes: 0, no: 0 }, iy15: { under: 0, over: 0 },
    o15: { under: 0, over: 0 }, o25: { under: 0, over: 0 }, o35: { under: 0, over: 0 },
    tg: { '0-1': 0, '2-3': 0, '4-6': 0, '7+': 0 }, goals: 0,
  };
  for (const m of set) {
    const h = m[C.fh], a = m[C.fa], total = h + a;
    st.ms[res(h, a)]++;
    st.kg[h > 0 && a > 0 ? 'yes' : 'no']++;
    st.o15[total > 1.5 ? 'over' : 'under']++;
    st.o25[total > 2.5 ? 'over' : 'under']++;
    st.o35[total > 3.5 ? 'over' : 'under']++;
    st.tg[total <= 1 ? '0-1' : total <= 3 ? '2-3' : total <= 6 ? '4-6' : '7+']++;
    st.goals += total;
    if (m[C.hh] != null) {
      const x = m[C.hh], y = m[C.ha], r = res(x, y);
      st.iyN++; st.iy[r]++;
      st.iy15[x + y > 1.5 ? 'over' : 'under']++;
      const key = r + '/' + res(h, a);
      st.htft[key] = (st.htft[key] || 0) + 1;
    }
  }
  return st;
}

function implied(target) {
  const inv = target.map((x) => 1 / x); const s = inv.reduce((a, b) => a + b, 0);
  return inv.map((x) => x / s);
}

// Outcomes above minP (default 75 %) with labels in one language (like outcomes() in public/app.js).
// minP 0 lists every outcome, strongest first (used for the day overview).
function hotOutcomes(st, lang, minP = HOT) {
  const isHot = (p, n) => n >= MIN_MATCHES && p > minP;
  const t = L[lang], X = t.draw, list = [];
  const dl = (k) => k.split('/').map((x) => (x === '0' ? X : x)).join('/');
  const add = (title, n, rows) => { for (const [pick, cnt] of rows) if (isHot(cnt / n, n)) list.push({ title, pick: String(pick), p: cnt / n }); };
  add(t.cardFT, st.n, [['1', st.ms[1]], [X, st.ms[0]], ['2', st.ms[2]]]);
  add(t.cardHT, st.iyN, [['1', st.iy[1]], [X, st.iy[0]], ['2', st.iy[2]]]);
  add(t.cardBTTS, st.n, [[t.yes, st.kg.yes], [t.no, st.kg.no]]);
  add(t.cardOU25, st.n, [[t.under, st.o25.under], [t.over, st.o25.over]]);
  add(t.cardHTOU15, st.iyN, [[t.under, st.iy15.under], [t.over, st.iy15.over]]);
  add(t.cardOU15, st.n, [[t.under, st.o15.under], [t.over, st.o15.over]]);
  add(t.cardOU35, st.n, [[t.under, st.o35.under], [t.over, st.o35.over]]);
  add(t.cardGoals, st.n, Object.entries(st.tg));
  add(t.cardHTFT, st.iyN, Object.entries(st.htft).map(([k, c]) => [dl(k), c]));
  return list.sort((a, b) => b.p - a.p);
}

// Reel props for one language – the same fields the page sends (reelPropsNow in public/app.js)
function reelProps(lang, f, target, st) {
  const n = st.n, iy = st.iyN;
  return {
    lang,
    match: { home: f.home, away: f.away, league: LEAGUES[lang][f.lg] || f.lg, date: fmtDate(f.date, lang), dateIso: f.date, time: /^\d{2}:\d{2}$/.test(f.time || '') ? f.time : '' },
    odds: target, n, exact: false, tolText: `±${odd(TOL, lang)}`, filterText: L[lang].filter,
    ft: [st.ms[1] / n, st.ms[0] / n, st.ms[2] / n], implied: implied(target),
    ht: iy ? [st.iy[1] / iy, st.iy[0] / iy, st.iy[2] / iy] : [0, 0, 0], htN: iy,
    btts: st.kg.yes / n, ou15: st.o15.over / n, ou25: st.o25.over / n, ou35: st.o35.over / n,
    avgGoals: st.goals / n,
    htft: Object.entries(st.htft).map(([k, c]) => ({ k, p: c / iy })).sort((a, b) => b.p - a.p).slice(0, 3),
    hot: hotOutcomes(st, lang).slice(0, 4),
  };
}

const tag = (s) => '#' + String(s).normalize('NFKD').replace(/[̀-ͯ]/g, '').replace(/ı/g, 'i').replace(/[^A-Za-z0-9]/g, '');

// Instagram caption, YouTube title and description for one language
function postTexts(lang, p) {
  const m = p.match, X = L[lang].draw;
  const o = p.odds.map((v) => odd(v, lang)).join(' / ');
  const hot = p.hot.map((h) => `• ${h.title}: ${h.pick} – ${pct(h.p, lang)}`).join('\n');
  const ft = `1 ${pct(p.ft[0], lang)} · ${X} ${pct(p.ft[1], lang)} · 2 ${pct(p.ft[2], lang)}`;
  const when = `${m.date}${m.time ? ' ' + m.time + ' (UK)' : ''}`;
  if (lang === 'tr') {
    const caption = [
      `${m.home} – ${m.away}`, `${m.league} · ${when}`, '',
      `bwin oranları ${o}. Bu oranlara yakın ${p.n.toLocaleString('tr-TR')} maç oynandı. Nasıl bittiler?`, '',
      '🔴 %75 üzeri:', hot, '',
      `Maç sonucu: ${ft}`,
      `KG Var ${pct(p.btts, lang)} · 2,5 Üst ${pct(p.ou25, lang)}`, '',
      'Sence skor ne olur? Yorumlara yaz 👇', '',
      'Bahis tavsiyesi değildir. Geçmiş sonuçlar istatistiktir, kesinlik değildir. 18+', '',
      ['#futbol', '#istatistik', '#oran', '#maçanalizi', tag(m.home), tag(m.away)].join(' '),
    ].join('\n');
    return {
      caption,
      ytTitle: `${m.home} – ${m.away}: aynı oranlarla ${p.n} maç, nasıl bittiler? #shorts`.slice(0, 100),
      ytDescription: caption,
    };
  }
  const caption = [
    `${m.home} vs ${m.away}`, `${m.league} · ${when}`, '',
    `bwin odds ${o}. ${p.n.toLocaleString('en-GB')} past matches had similar odds. How did they end?`, '',
    '🔴 Above 75%:', hot, '',
    `Full-time: ${ft}`,
    `BTTS ${pct(p.btts, lang)} · Over 2.5 ${pct(p.ou25, lang)}`, '',
    'What will the score be? Drop your prediction below 👇', '',
    'Not betting advice. Past results are statistics, not certainties. 18+', '',
    ['#football', '#soccer', '#stats', '#odds', tag(m.home), tag(m.away)].join(' '),
  ].join('\n');
  return {
    caption,
    ytTitle: `${m.home} vs ${m.away}: ${p.n} matches with the same odds – how did they end? #shorts`.slice(0, 100),
    ytDescription: caption,
  };
}

// football-data gives kick-off times in UK time; returns the kick-off as a UTC timestamp (ms)
function kickoffUtc(date, time) {
  const [y, mo, d] = date.split('-').map(Number);
  const [h, mi] = /^\d{2}:\d{2}$/.test(time || '') ? time.split(':').map(Number) : [12, 0];
  const guess = Date.UTC(y, mo - 1, d, h, mi);
  const uk = new Date(new Date(guess).toLocaleString('en-US', { timeZone: 'Europe/London' }));
  const utc = new Date(new Date(guess).toLocaleString('en-US', { timeZone: 'UTC' }));
  return guess - (uk - utc);
}

// leadHours: skip matches that kick off sooner than this (time to render, approve and post)
function pick({ data, date, days = 1, max = 2, leadHours = 0, now = Date.now() }) {
  const db = JSON.parse(fs.readFileSync(data, 'utf8'));
  const start = date || new Date().toISOString().slice(0, 10);
  const end = new Date(Date.parse(start) + days * 86400000).toISOString().slice(0, 10);
  const fixtures = (db.fixtures || []).filter((f) => f.date >= start && f.date < end && f.o1 > 1 && f.o0 > 1 && f.o2 > 1
    && kickoffUtc(f.date, f.time) - now >= leadHours * 3600000);
  const candidates = [], day = [];
  for (const f of fixtures) {
    const target = [f.o1, f.o0, f.o2];
    const st = computeStats(findMatches(db.matches, target));
    const top = hotOutcomes(st, 'en', 0)[0];
    day.push({ league: LEAGUES.en[f.lg] || f.lg, date: f.date, time: f.time, home: f.home, away: f.away, odds: target, n: st.n,
      best: top ? { title: top.title, pick: top.pick, p: top.p } : null });
    if (st.n < MIN_MATCHES) continue;
    const hot = hotOutcomes(st, 'en');
    if (!hot.length) continue;
    candidates.push({ f, target, st, best: hot[0].p, nHot: hot.length });
  }
  candidates.sort((a, b) => b.best - a.best || b.nHot - a.nHot || b.st.n - a.st.n);
  const picks = candidates.slice(0, max).map(({ f, target, st }, i) => {
    const reels = ['en', 'tr'].map((lang) => reelProps(lang, f, target, st));
    return {
      id: i + 1, league: f.lg, date: f.date, time: f.time, home: f.home, away: f.away, odds: target, n: st.n,
      reels, texts: { en: postTexts('en', reels[0]), tr: postTexts('tr', reels[1]) },
    };
  });
  day.sort((a, b) => (a.date + a.time).localeCompare(b.date + b.time));
  return { start, end, fixtures: fixtures.length, qualified: candidates.length, picks, day };
}

module.exports = { pick, kickoffUtc, findMatches, computeStats, hotOutcomes, reelProps, postTexts, MIN_MATCHES, HOT, TOL };

if (require.main === module) {
  const arg = (k, d) => { const i = process.argv.indexOf('--' + k); return i > 0 ? process.argv[i + 1] : d; };
  const out = arg('out', path.join('out', 'daily'));
  const r = pick({ data: path.join(arg('data', 'data'), 'bwin.json'), date: arg('date'), days: Number(arg('days', 1)), max: Number(arg('max', 2)), leadHours: Number(arg('lead', 3)) });
  fs.mkdirSync(out, { recursive: true });
  fs.writeFileSync(path.join(out, 'picks.json'), JSON.stringify(r.picks, null, 1));
  // The day's fixtures with their similar-match count and strongest outcome, for the "no match" notice
  fs.writeFileSync(path.join(out, 'day.json'), JSON.stringify({ start: r.start, leadHours: Number(arg('lead', 3)), fixtures: r.day }, null, 1));
  console.log(`Fixtures ${r.start} … ${r.end}: ${r.fixtures}, qualifying: ${r.qualified}, picked: ${r.picks.length}`);
  for (const p of r.picks) console.log(`  ${p.id}. ${p.home} – ${p.away} (${p.league}, ${p.date} ${p.time}) n=${p.n}: ` + p.reels[0].hot.map((h) => `${h.title} ${h.pick} ${Math.round(h.p * 100)}%`).join(', '));
}
