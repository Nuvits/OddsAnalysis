'use strict';
// One-time YouTube permission for the publish workflow, run on your own computer.
// CLI: node autopost/youtube-auth.js <client-json> <en|tr>
//   <client-json>  the OAuth client file downloaded from Google Cloud ("Desktop app" client of odds-memory-publisher)
// Opens Google's consent page in your browser. Pick the channel (Odds Memory for en, Oran Hafızası for tr) and allow.
// The refresh token is saved to ~/.odds-analysis/secrets/YT_REFRESH_<EN|TR>.txt – it is never printed. Paste that file's
// content into the GitHub secret of the same name, then delete the file.

const fs = require('fs');
const os = require('os');
const path = require('path');
const http = require('http');
const crypto = require('crypto');
const { exec } = require('child_process');

const [clientFile, lang] = process.argv.slice(2);
if (!clientFile || !['en', 'tr'].includes(lang)) { console.error('Usage: node autopost/youtube-auth.js <client-json> <en|tr>'); process.exit(2); }
const c = JSON.parse(fs.readFileSync(clientFile, 'utf8'));
const client = c.installed || c.web;
const SCOPES = 'https://www.googleapis.com/auth/youtube.upload https://www.googleapis.com/auth/youtube.readonly';
const expected = JSON.parse(fs.readFileSync(path.join(__dirname, 'accounts.json'), 'utf8'))[lang].youtube.handle;
const state = crypto.randomBytes(12).toString('hex');

const server = http.createServer(async (req, res) => {
  const u = new URL(req.url, 'http://127.0.0.1');
  if (u.pathname !== '/') { res.writeHead(404).end(); return; }
  const done = (msg) => { res.writeHead(200, { 'Content-Type': 'text/html; charset=utf-8' }).end(`<p style="font:16px sans-serif">${msg}</p>`); server.close(); };
  try {
    if (u.searchParams.get('state') !== state) throw new Error('state mismatch');
    if (u.searchParams.get('error')) throw new Error(u.searchParams.get('error'));
    const redirect = `http://127.0.0.1:${server.address().port}/`;
    const t = await (await fetch('https://oauth2.googleapis.com/token', {
      method: 'POST',
      body: new URLSearchParams({ code: u.searchParams.get('code'), client_id: client.client_id, client_secret: client.client_secret, redirect_uri: redirect, grant_type: 'authorization_code' }),
    })).json();
    if (!t.refresh_token) throw new Error('no refresh token in the answer: ' + (t.error_description || t.error || 'unknown'));
    const ch = await (await fetch('https://www.googleapis.com/youtube/v3/channels?part=snippet&mine=true', { headers: { Authorization: `Bearer ${t.access_token}` } })).json();
    const name = ch.items && ch.items[0] ? `${ch.items[0].snippet.title} (${ch.items[0].snippet.customUrl || ch.items[0].id})` : 'unknown channel';
    const dir = path.join(os.homedir(), '.odds-analysis', 'secrets');
    fs.mkdirSync(dir, { recursive: true });
    const file = path.join(dir, `YT_REFRESH_${lang.toUpperCase()}.txt`);
    fs.writeFileSync(file, t.refresh_token);
    console.log(`Channel: ${name} (expected ${expected})`);
    console.log(`Saved to ${file}`);
    done(`Done: ${name}. You can close this tab.`);
  } catch (e) {
    console.error('Failed: ' + e.message);
    done('Failed: ' + e.message);
    process.exitCode = 1;
  }
});

server.listen(0, '127.0.0.1', () => {
  const redirect = `http://127.0.0.1:${server.address().port}/`;
  const url = 'https://accounts.google.com/o/oauth2/v2/auth?' + new URLSearchParams({
    client_id: client.client_id, redirect_uri: redirect, response_type: 'code', scope: SCOPES,
    access_type: 'offline', prompt: 'consent select_account', state,
  });
  console.log(`Opening Google in your browser for the ${lang === 'en' ? 'Odds Memory' : 'Oran Hafızası'} channel…`);
  exec(process.platform === 'win32' ? `start "" "${url}"` : `open "${url}" || xdg-open "${url}"`);
});
