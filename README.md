# Odds Memory

**Live site:** [nuvits.github.io/OddsAnalysis](https://nuvits.github.io/OddsAnalysis/) · **Instagram:** [@oddsmemory](https://www.instagram.com/oddsmemory/) (English) · [@oranhafizasi](https://www.instagram.com/oranhafizasi/) (Turkish)

Enter the **bwin** full-time odds (1 / X / 2) of an upcoming football match. The page finds past matches where bwin
offered similar odds and shows how they ended: full-time and half-time result, HT/FT, both teams to score,
over/under 1.5 / 2.5 / 3.5, first-half over/under 1.5 and total goals.

The interface is in **English** by default, with Turkish available via the TR/EN switch in the top bar.

## Data

Source: [football-data.co.uk](https://www.football-data.co.uk/) – free CSV files with results and bookmaker odds.

- 22 European leagues: England (5 tiers), Scotland (4), Germany, Italy, Spain and France (top two each),
  Netherlands, Belgium, Portugal, Turkey and Greece.
- About **167,000 matches** from the 2004/05 season (when bwin odds start) to today.
- Each match has bwin's 1X2 odds (collected before closing), the half-time score and the full-time score.
- Upcoming fixtures with bwin odds come from `fixtures.csv`. football-data publishes it on Tuesdays by 13:00
  (midweek games) and on Fridays by 17:00 (weekend games), UK time.

Only bwin's 1X2 odds are used for matching. All other markets are derived from the scores of the matching matches.

## How the matching works

- **Range ± tolerance** (default 0.05) or **exact** odds.
- Filters: date range (last month … last 5 years, or all) and league.
- The full-time result card shows the probability implied by the entered odds (bwin margin removed) next to the
  historical frequency, together with the difference.
- Outcomes that happened in **more than 75 %** of the matching matches are framed in red (`HOT` in
  [`public/app.js`](public/app.js)), but only when at least 30 matches match (`MIN_MATCHES`): fewer is not a fair
  comparison, so the page shows a small-sample warning instead.

## Running it

### Online (GitHub Pages)

The workflow in [`.github/workflows/pages.yml`](.github/workflows/pages.yml) downloads the data, builds a single
self-contained page and publishes it on GitHub Pages:

- **Schedule:** daily at 05:00 UTC, Tuesday 13:30 UTC (midweek odds) and Friday 17:30 UTC (weekend odds).
  GitHub may start scheduled runs a few minutes to an hour late.
- **Manual run:** *Actions → Update data and publish → Run workflow*.
- **No data in the repository:** the data is kept in the Actions cache between runs. If the cache is gone, the next
  run downloads everything again, which takes a few seconds.
- **Keep-alive:** GitHub disables scheduled workflows in public repositories after 60 days without commits, so the
  workflow pushes an empty commit every 45 days.

One-time setup: *Settings → Pages → Build and deployment → Source: **GitHub Actions***.

### Locally (Windows)

Requires [Node.js](https://nodejs.org) 18 or newer; there are no npm dependencies.

- `start.bat` starts a local server on http://localhost:3737, updates the data and opens the page.
  The local page also has update, import and export functions.
- `update.bat` runs a one-off update without the page, e.g. from Windows Task Scheduler.
- After every update, `odds-analysis.html` is written next to the scripts. It is the same single-file page with
  all data embedded (about 3 MB) and works offline. On a phone, download it and open it in a browser; the Google
  Drive app does not run it.

On other systems, run `node server.js --open` or `node server.js --update` instead.

| Option / variable | Meaning |
|---|---|
| `--open` | open the browser once the server is ready |
| `--no-update` | do not update automatically on start |
| `--update` | update once and exit |
| `ODDS_DATA_DIR` | data folder (default `./data`) |
| `ODDS_STANDALONE` | path of the single-file page (default `./odds-analysis.html`) |
| `ODDS_EMBED_MODE` | `file` (downloaded file) or `web` (self-updating site) |
| `ODDS_REEL_REPO` | `owner/repo` for the online "Create reel" button (set by the Pages workflow) |
| `ODDS_REELS_ENGINE` | where Remotion is installed (default `~/.odds-analysis/reels-engine`) |
| `ODDS_MUSIC_DIR` | background music folder for the videos (default `./music`) |

## Instagram Reels videos

A **Create Reels video** button next to the results turns the current analysis into two 30-second, 1080×1920 MP4s
with background music: one in **English** for [@oddsmemory](https://www.instagram.com/oddsmemory/) and one in
**Turkish** for [@oranhafizasi](https://www.instagram.com/oranhafizasi/). Each language has its own account name and
logo; the numbers are the same. The video has six scenes: hook, odds and number of matches, full-time result, goals,
top HT/FT outcomes, and a closing scene (call to comment, follow reminder, disclaimer). When some outcomes are above
75 % (the red-framed ones on the page), a five-second scene listing up to four of them, framed in red, comes before
the closing scene, and the video is 35 seconds long. Videos need at least 30 matching matches: below that, the page
does not create them and [`reelrender.js`](reelrender.js) rejects the request.

- **Local page:** the videos are rendered on your computer and saved in `reels/out/` as
  `<date>_<home>-<away>_<en|tr>.mp4`.
- **Online page (GitHub Pages), e.g. from a phone:** the button opens a pre-filled GitHub issue titled
  `Reel: Home – Away`. Submit it, and the [`Make reel`](.github/workflows/reel.yml) workflow renders both videos on
  GitHub, attaches them to a release and replies on the issue with the download links (4–6 minutes). Only issues
  opened by the repository owner are processed; the request data is validated before rendering
  ([`reelrender.js`](reelrender.js)). You must be signed in to GitHub in the phone's browser.

### Background music

Put one or more tracks (MP3, M4A, AAC, WAV or OGG) into the `music/` folder. Each video gets one track, chosen by the
match, so both language versions of a match share it. The track starts at its beginning, fades in over half a second
and fades out over the last 1.5 seconds (volume: `MUSIC_VOLUME` in `reels/src/Reel.jsx`). Without tracks the videos
are silent.

`music/` is not part of the repository: the licences of free music libraries (e.g. Pixabay) allow using the tracks
in videos but not redistributing the files themselves, which a public repository would do. For videos made on GitHub,
keep the tracks in a **private** repository instead:

1. Create a private repository named `odds-memory-music` under the same account, with the tracks at its top level.
2. Create an SSH key pair without a passphrase (`ssh-keygen -t ed25519 -N "" -f music_deploy`).
3. In `odds-memory-music`: *Settings → Deploy keys → Add deploy key*, paste `music_deploy.pub`, leave
   *Allow write access* off.
4. In this repository: *Settings → Secrets and variables → Actions → New repository secret*, name
   `MUSIC_DEPLOY_KEY`, value: the content of the private key file `music_deploy`. Then delete the local key files.

The key can only read that one repository and does not expire.

Without them the workflow still works and the videos are silent.

- The template is a [Remotion](https://www.remotion.dev) project in [`reels/`](reels/) (`src/Reel.jsx`).
- Branding per language: name and Instagram handle in [`reels/brand.json`](reels/brand.json); the logos are
  [`reels/src/logo-en.jpg`](reels/src/logo-en.jpg) and [`reels/src/logo-tr.jpg`](reels/src/logo-tr.jpg)
  (shown top-left in every scene and in the closing scene).
- Remotion is installed automatically the first time a video is made. It goes into
  `%USERPROFILE%\.odds-analysis\reels-engine`, outside the project, because `node_modules` does not work on
  synced drives such as Google Drive. Override the location with `ODDS_REELS_ENGINE`.
- Finished videos are saved in `reels/out/`.
- To preview or tweak the template, run `npx remotion studio src/index.jsx` in the engine folder after copying
  `reels/src` there.
- Command line: `node reelrender.js props.json reels/out`, where `props.json` holds one reel or a list of reels
  (one per language).
- Remotion is free for individuals and small companies; larger companies need a
  [company license](https://www.remotion.dev/license).

## Daily reels and posting

Semi-automatic: GitHub makes the videos every morning, you approve them with one comment.

1. **[`Daily reels`](.github/workflows/daily-reels.yml)** runs at 08:00 UTC (or by hand: *Actions → Daily reels → Run
   workflow*, with an optional day, number of matches and lead time). It refreshes the data and
   [`autopost/pick.js`](autopost/pick.js) checks the day's fixtures with the page's own analysis (±0.05 on all three
   bwin odds, all dates and leagues). A match qualifies with at least 30 similar matches and an outcome above 75 %;
   the strongest ones (default 2, repository variable `REELS_PER_DAY`) that kick off at least 3 hours later are picked.
   Their English and Turkish reels are rendered, each with a cover picture of the odds screen (teams, bwin odds,
   number of similar matches; frame `COVER_FRAME` in [`reelrender.js`](reelrender.js)), and an issue
   **"Daily reels: <day>"** (label `daily-reels`) is opened with the videos, the Instagram captions and the YouTube
   titles. The issue mentions the repository owner, so GitHub notifies them (email / mobile app) every morning. On a
   day without a qualifying match an issue **"Daily reels: <day> – no match"** (no label, nothing to publish) lists the
   day's fixtures with their similar-match count and strongest outcome, so a reel can be made by hand on the site. The cover becomes the YouTube thumbnail (custom thumbnails need a phone-verified channel) and the Instagram
   Reels cover is set to the same moment of the video.
2. Watch them and comment **`/publish`** on that issue (or `/publish 1` for only the first match;
   `/publish check` only tests the keys and posts nothing).
   **[`Publish reels`](.github/workflows/publish-reels.yml)** ([`autopost/publish.js`](autopost/publish.js)) posts the
   English reel to Instagram @oddsmemory and YouTube *Odds Memory*, the Turkish one to @oranhafizasi and *Oran Hafızası*
   (accounts in [`autopost/accounts.json`](autopost/accounts.json)), and replies with the links. Only the owner's
   comments count, and a post that already succeeded is never repeated.

Repository secrets (*Settings → Secrets and variables → Actions*); a platform without them is skipped:

| Secret | Where it comes from |
|---|---|
| `META_TOKEN` | Meta Business Suite → business portfolio *Odds Memory* → System users → *odds-memory-publisher* → Generate token (app *Odds Memory Publisher*, never expires, permissions `instagram_basic`, `instagram_content_publish`) |
| `GOOGLE_CLIENT_ID`, `GOOGLE_CLIENT_SECRET` | Google Cloud project *odds-memory-publisher* → Google Auth Platform → Clients → *Desktop app* client |
| `YT_REFRESH_EN`, `YT_REFRESH_TR` | On your computer: `node autopost/youtube-auth.js <downloaded client file> en` (then `tr`); choose the matching channel. The token is saved to `~/.odds-analysis/secrets/` |

Until Google approves the project in the YouTube API audit, videos uploaded through the API are set to private;
make them public in YouTube Studio.

## Files

| File | Purpose |
|---|---|
| `server.js` | Local server, update job, storage, import/export and the single-file page builder |
| `footballdata.js` | Downloads and parses the football-data.co.uk season and fixture files |
| `public/` | The page (`index.html`, `app.js`, `style.css`), including both languages |
| `site/` | Privacy policy and terms of service, published next to the page on GitHub Pages and linked from its footer |
| `reels/` | Remotion template for Instagram Reels videos and its branding settings |
| `reelrender.js` | Validates reel data and renders the video (used by the local server and the workflow) |
| `.github/workflows/pages.yml` | Scheduled update and GitHub Pages deployment |
| `.github/workflows/reel.yml` | Renders the reels when the owner opens a `Reel:` issue |
| `autopost/` | Daily match picker, reel rendering, approval issue, Instagram/YouTube publisher and the YouTube sign-in helper |
| `.github/workflows/daily-reels.yml`, `publish-reels.yml` | Daily reels with an approval issue, and posting on `/publish` |
| `music/` | Background music for the videos (local only, not in the repository) |

## Disclaimer

This is a statistics tool, not betting advice. Past results with similar odds do not predict future matches, and
bookmaker odds already price in most of what such statistics can show.
