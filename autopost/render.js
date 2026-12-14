'use strict';
// Renders the reels of every pick in <dir>/picks.json into <dir> and adds the file names to picks.json.
// CLI: node autopost/render.js <dir>
// File names: <id>_<date>_<home>-<away>_<lang>.mp4 (the id keeps them unique and in order), plus a .jpg cover each.

const fs = require('fs');
const path = require('path');
const { renderReels, renderCover } = require('../reelrender.js');

async function main(dir) {
  const file = path.join(dir, 'picks.json');
  const picks = JSON.parse(fs.readFileSync(file, 'utf8'));
  for (const p of picks) {
    const tmp = path.join(dir, `tmp-${p.id}`);
    let last = '';
    const files = await renderReels(p.reels, tmp, (s) => {
      const line = `[${p.id} ${s.lang}] ${s.phase}`;
      if (line !== last) { console.log(line); last = line; }
    });
    p.files = {}; p.covers = {};
    for (const f of files) {
      const lang = /_([a-z]{2})\.mp4$/.exec(f)[1];
      const name = `${p.id}_${f}`;
      fs.renameSync(path.join(tmp, f), path.join(dir, name));
      p.files[lang] = name;
      // cover picture (YouTube thumbnail): same name, .jpg
      const cover = name.replace(/\.mp4$/, '.jpg');
      await renderCover(p.reels.find((r) => r.lang === lang), path.join(dir, cover));
      p.covers[lang] = cover;
    }
    fs.rmSync(tmp, { recursive: true, force: true });
    console.log(`Pick ${p.id}: ${Object.values(p.files).join(', ')}`);
  }
  fs.writeFileSync(file, JSON.stringify(picks, null, 1));
}

main(process.argv[2] || path.join('out', 'daily')).catch((e) => { console.error(e.message); process.exit(1); });
