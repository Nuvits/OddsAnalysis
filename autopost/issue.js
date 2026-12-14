'use strict';
// Writes the approval issue (Markdown) for the rendered picks to stdout.
// CLI: node autopost/issue.js <dir> <release-tag> <owner/repo>
// The hidden marker <!-- daily-reels:TAG --> tells the publish workflow which release holds the videos.
// With no picks it writes a notice instead (no marker, nothing to publish) listing the day's fixtures from day.json,
// so the owner can make a reel by hand.

const fs = require('fs');
const path = require('path');

const [dir, tag, repo] = process.argv.slice(2);
const picks = JSON.parse(fs.readFileSync(path.join(dir, 'picks.json'), 'utf8'));
const url = (f) => `https://github.com/${repo}/releases/download/${tag}/${encodeURIComponent(f)}`;
const LANG = { en: 'English → @oddsmemory / Odds Memory', tr: 'Turkish → @oranhafizasi / Oran Hafızası' };

// Mentioning the repository owner makes GitHub notify them (email / mobile app) whatever their watch setting is.
const owner = repo.split('/')[0];

if (!picks.length) {
  const dayFile = path.join(dir, 'day.json');
  const day = fs.existsSync(dayFile) ? JSON.parse(fs.readFileSync(dayFile, 'utf8')) : { fixtures: [] };
  const pct = (p) => `${(p * 100).toFixed(1)} %`; // one decimal: 74.9 % must not read as 75 %
  const out = [
    `@${owner} – no match qualified for today's reels, so nothing was rendered.`,
    '',
    'A match needs at least 30 similar matches and an outcome above 75 %' +
      (day.leadHours ? `, and must kick off at least ${day.leadHours} hours after the run.` : '.'),
    'To post one yourself, open it on [the site](https://nuvits.github.io/OddsAnalysis/) and use the reel button.',
    '',
  ];
  if (!day.fixtures.length) out.push(day.leadHours ? `No fixtures with bwin odds that kick off ${day.leadHours} or more hours after the run.` : 'No fixtures with bwin odds today.');
  else {
    out.push(`**Today's fixtures** (${day.fixtures.length}):`, '',
      '| Time (UK) | League | Match | bwin 1 / X / 2 | Similar matches | Strongest outcome |', '|---|---|---|---|---|---|');
    for (const x of day.fixtures) {
      const best = x.best ? `${x.best.title}: ${x.best.pick} – ${pct(x.best.p)}` : (x.n < 30 ? 'under 30 matches' : '–');
      out.push(`| ${x.time || ''} | ${x.league} | ${x.home} – ${x.away} | ${x.odds.map((v) => v.toFixed(2)).join(' / ')} | ${x.n} | ${best} |`);
    }
  }
  process.stdout.write(out.join('\n') + '\n');
  process.exit(0);
}

const out = [
  `<!-- daily-reels:${tag} -->`,
  `@${owner} – today's reels are ready for approval.`,
  '',
  `**${picks.length} match${picks.length === 1 ? '' : 'es'} picked** (at least 30 similar matches and an outcome above 75 %).`,
  '',
  'Watch the videos, then comment:',
  '- `/publish` – post everything to Instagram and YouTube',
  '- `/publish 1` (or `/publish 1 2`) – post only those matches',
  '',
  'Nothing is posted until you comment. Matches that have already kicked off should not be posted.',
];
for (const p of picks) {
  out.push('', '---', '', `### ${p.id}. ${p.home} – ${p.away}`, `${p.date} ${p.time} (UK) · odds ${p.odds.map((v) => v.toFixed(2)).join(' / ')} · ${p.n} similar matches`, '');
  for (const lang of ['en', 'tr']) {
    const t = p.texts[lang];
    out.push(`**${LANG[lang]}:** [video](${url(p.files[lang])})`, '',
      '<details><summary>Caption and YouTube title</summary>', '', `YouTube title: ${t.ytTitle}`, '', '```', t.caption, '```', '', '</details>', '');
  }
}
process.stdout.write(out.join('\n') + '\n');
