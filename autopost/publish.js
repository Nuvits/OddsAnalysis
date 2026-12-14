'use strict';
// Posts approved reels: the English video to @oddsmemory and the Odds Memory channel, the Turkish one to @oranhafizasi
// and the Oran Hafızası channel (see accounts.json).
// CLI: node autopost/publish.js <dir> [pick ids…]   or   node autopost/publish.js <dir> --check
//   <dir> holds picks.json and the videos (downloaded from the daily release). No ids = all picks.
//   --check only confirms that the keys reach the right accounts (comment "/publish check").
// Env:
//   META_TOKEN                     system-user token of the "Odds Memory" business portfolio (instagram_content_publish)
//   GOOGLE_CLIENT_ID / _SECRET     OAuth client of the Google Cloud project "odds-memory-publisher"
//   YT_REFRESH_EN / YT_REFRESH_TR  refresh tokens of the two channels (autopost/youtube-auth.js)
//   DONE                           optional: keys already posted (e.g. "1:instagram:en"), skipped to avoid duplicates
// A platform whose secrets are missing is skipped and reported. Writes <dir>/results.json and a Markdown report to stdout.

const fs = require('fs');
const path = require('path');

const { COVER_MS } = require('../reelrender.js'); // cover moment: the odds scene (same frame as the .jpg covers)

const GRAPH = 'https://graph.facebook.com/v25.0';
const accounts = JSON.parse(fs.readFileSync(path.join(__dirname, 'accounts.json'), 'utf8'));
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

async function json(res, what) {
  const text = await res.text();
  let body; try { body = JSON.parse(text); } catch { body = { raw: text.slice(0, 300) }; }
  if (!res.ok) throw new Error(`${what}: HTTP ${res.status} ${JSON.stringify(body.error || body).slice(0, 400)}`);
  return body;
}

// ---------- Instagram (Instagram API with Facebook Login, resumable upload: no public video URL needed) ----------
// Meta's upload server sometimes answers "ProcessingFailedError" for a valid video; a fresh container usually works.
async function instagram(igUser, token, file, caption, attempts = 3) {
  for (let i = 1; ; i++) {
    try { return await instagramOnce(igUser, token, file, caption); } catch (e) {
      if (i >= attempts || / publish: /.test(' ' + e.message)) throw e; // never retry after the publish call itself
      console.error(`Instagram attempt ${i} failed (${e.message.slice(0, 120)}), retrying…`);
      await sleep(20000);
    }
  }
}

async function instagramOnce(igUser, token, file, caption) {
  const size = fs.statSync(file).size;
  const form = (o) => new URLSearchParams({ ...o, access_token: token });
  const c = await json(await fetch(`${GRAPH}/${igUser}/media`, { method: 'POST', body: form({ media_type: 'REELS', upload_type: 'resumable', caption, share_to_feed: 'true', thumb_offset: String(COVER_MS) }) }), 'create container');
  await json(await fetch(c.uri || `https://rupload.facebook.com/ig-api-upload/v25.0/${c.id}`, {
    method: 'POST', headers: { Authorization: `OAuth ${token}`, offset: '0', file_size: String(size) }, body: fs.readFileSync(file),
  }), 'upload video');
  for (let i = 0; i < 60; i++) { // up to 10 minutes of processing
    const s = await json(await fetch(`${GRAPH}/${c.id}?fields=status_code,status&access_token=${encodeURIComponent(token)}`), 'container status');
    if (s.status_code === 'FINISHED') break;
    if (s.status_code === 'ERROR' || s.status_code === 'EXPIRED') throw new Error(`processing failed: ${s.status || s.status_code}`);
    if (i === 59) throw new Error('processing took longer than 10 minutes');
    await sleep(10000);
  }
  const m = await json(await fetch(`${GRAPH}/${igUser}/media_publish`, { method: 'POST', body: form({ creation_id: c.id }) }), 'publish');
  let link = '';
  try { link = (await json(await fetch(`${GRAPH}/${m.id}?fields=permalink&access_token=${encodeURIComponent(token)}`), 'permalink')).permalink || ''; } catch { /* the post is up anyway */ }
  return { id: m.id, link };
}

// ---------- YouTube (Data API v3, resumable upload) ----------
async function youtubeToken(refresh) {
  const t = await json(await fetch('https://oauth2.googleapis.com/token', {
    method: 'POST',
    body: new URLSearchParams({ client_id: process.env.GOOGLE_CLIENT_ID, client_secret: process.env.GOOGLE_CLIENT_SECRET, refresh_token: refresh, grant_type: 'refresh_token' }),
  }), 'Google token');
  return t.access_token;
}

// Custom thumbnail; YouTube only allows it on channels with verified "intermediate features" (phone verification)
async function youtubeThumbnail(token, videoId, cover) {
  if (!cover || !fs.existsSync(cover)) return 'no cover picture';
  const res = await fetch(`https://www.googleapis.com/upload/youtube/v3/thumbnails/set?videoId=${videoId}&uploadType=media`, {
    method: 'POST', headers: { Authorization: `Bearer ${token}`, 'Content-Type': 'image/jpeg' }, body: fs.readFileSync(cover),
  });
  if (res.ok) return 'set';
  const body = await res.text();
  return `not set (HTTP ${res.status}${/verif|forbidden|permission/i.test(body) ? ': verify the channel with a phone number in YouTube Studio → Settings → Channel → Feature eligibility' : ''})`;
}

async function youtube(refresh, file, lang, title, description, cover) {
  const token = await youtubeToken(refresh);
  const size = fs.statSync(file).size;
  const init = await fetch('https://www.googleapis.com/upload/youtube/v3/videos?uploadType=resumable&part=snippet,status', {
    method: 'POST',
    headers: { Authorization: `Bearer ${token}`, 'Content-Type': 'application/json; charset=UTF-8', 'X-Upload-Content-Type': 'video/mp4', 'X-Upload-Content-Length': String(size) },
    body: JSON.stringify({
      snippet: { title, description, categoryId: '17', defaultLanguage: lang, defaultAudioLanguage: lang },
      status: { privacyStatus: 'public', selfDeclaredMadeForKids: false },
    }),
  });
  if (!init.ok) await json(init, 'start upload');
  const v = await json(await fetch(init.headers.get('location'), { method: 'PUT', headers: { 'Content-Type': 'video/mp4' }, body: fs.readFileSync(file) }), 'upload video');
  let thumbnail;
  try { thumbnail = await youtubeThumbnail(token, v.id, cover); } catch (e) { thumbnail = 'not set (' + e.message + ')'; }
  return { id: v.id, link: `https://youtu.be/${v.id}`, privacy: v.status && v.status.privacyStatus, thumbnail };
}

// "/publish check": only confirms that every configured key reaches the right account; posts nothing.
async function check() {
  const lines = ['**Key check** (nothing was posted)', ''];
  const meta = process.env.META_TOKEN;
  const google = process.env.GOOGLE_CLIENT_ID && process.env.GOOGLE_CLIENT_SECRET;
  let ok = true;
  for (const lang of ['en', 'tr']) {
    const a = accounts[lang];
    if (!meta) lines.push(`- Instagram @${a.instagram.username}: not set up yet (META_TOKEN)`);
    else {
      try {
        const u = await json(await fetch(`${GRAPH}/${a.instagram.id}?fields=username&access_token=${encodeURIComponent(meta)}`), 'Instagram account');
        const match = u.username === a.instagram.username;
        ok = ok && match;
        lines.push(`- Instagram @${a.instagram.username}: ${match ? '✅ reachable' : `⚠️ the id belongs to @${u.username}`}`);
      } catch (e) { ok = false; lines.push(`- Instagram @${a.instagram.username}: ❌ ${e.message}`); }
    }
    const refresh = process.env[a.youtube.secret];
    if (!google || !refresh) lines.push(`- YouTube ${a.youtube.handle}: not set up yet (GOOGLE_CLIENT_ID, GOOGLE_CLIENT_SECRET, ${a.youtube.secret})`);
    else {
      try {
        const token = await youtubeToken(refresh);
        const ch = await json(await fetch('https://www.googleapis.com/youtube/v3/channels?part=snippet&mine=true', { headers: { Authorization: `Bearer ${token}` } }), 'YouTube channel');
        const s = ch.items && ch.items[0] && ch.items[0].snippet;
        const match = s && (s.customUrl || '').toLowerCase() === a.youtube.handle.toLowerCase();
        ok = ok && !!match;
        lines.push(`- YouTube ${a.youtube.handle}: ${match ? '✅ reachable' : `⚠️ the key belongs to ${s ? s.title + ' ' + (s.customUrl || '') : 'no channel'}`}`);
      } catch (e) { ok = false; lines.push(`- YouTube ${a.youtube.handle}: ❌ ${e.message}`); }
    }
  }
  process.stdout.write(lines.join('\n') + '\n');
  if (!ok) process.exitCode = 1;
}

async function main(dir, ids) {
  const picks = JSON.parse(fs.readFileSync(path.join(dir, 'picks.json'), 'utf8')).filter((p) => !ids.length || ids.includes(p.id));
  const done = new Set((process.env.DONE || '').split(/\s+/).filter(Boolean));
  const meta = process.env.META_TOKEN;
  const google = process.env.GOOGLE_CLIENT_ID && process.env.GOOGLE_CLIENT_SECRET;
  const results = [];
  for (const p of picks) {
    for (const lang of ['en', 'tr']) {
      const file = path.join(dir, p.files[lang]);
      const t = p.texts[lang], a = accounts[lang];
      const jobs = [
        ['instagram', `@${a.instagram.username}`, meta ? () => instagram(a.instagram.id, meta, file, t.caption) : null],
        ['youtube', a.youtube.handle, google && process.env[a.youtube.secret] ? () => youtube(process.env[a.youtube.secret], file, lang, t.ytTitle, t.ytDescription, p.covers && p.covers[lang] && path.join(dir, p.covers[lang])) : null],
      ];
      for (const [platform, where, run] of jobs) {
        const key = `${p.id}:${platform}:${lang}`;
        const r = { key, pick: p.id, match: `${p.home} – ${p.away}`, platform, lang, where };
        if (done.has(key)) r.status = 'skipped (already posted)';
        else if (!run) r.status = 'skipped (not set up yet)';
        else {
          try { Object.assign(r, await run(), { status: 'posted' }); } catch (e) { r.status = 'failed'; r.error = e.message; }
        }
        console.error(`${key}: ${r.status}${r.error ? ' – ' + r.error : ''}`);
        results.push(r);
      }
    }
  }
  fs.writeFileSync(path.join(dir, 'results.json'), JSON.stringify(results, null, 1));
  const lines = ['**Publishing results**', ''];
  for (const r of results) {
    const extra = r.status === 'posted' ? ` – ${r.link || r.id}${r.platform === 'youtube' && r.privacy && r.privacy !== 'public' ? ` (YouTube set it to **${r.privacy}** until the API audit is approved)` : ''}${r.thumbnail && r.thumbnail !== 'set' ? ` · thumbnail ${r.thumbnail}` : ''}` : r.error ? ` – ${r.error}` : '';
    lines.push(`- ${r.pick}. ${r.match} · ${r.platform} ${r.where}: ${r.status}${extra}`);
  }
  lines.push('', ...results.filter((r) => r.status === 'posted').map((r) => `<!-- published:${r.key} -->`));
  process.stdout.write(lines.join('\n') + '\n');
  if (results.some((r) => r.status === 'failed')) process.exitCode = 1;
}

if (require.main === module) {
  const [dir, ...rest] = process.argv.slice(2);
  const run = rest.includes('--check') ? check() : main(dir || path.join('out', 'daily'), rest.map(Number).filter(Boolean));
  run.catch((e) => { console.error(e.message); process.exit(1); });
}
