# AGENTS.md

Notes for coding agents working on this blog, mostly on how to write a post about a new **Mug Shot** feature with screenshots, a demo GIF, and a local preview. The GaggiMate post (`_posts/2026-12-01-gaggimate-shots.md`) was made this way; follow the same steps next time.

The site is Jekyll (Indigo theme) on GitHub Pages at https://d-halverson.github.io. Posts live in `_posts/`, images in `assets/images/<topic>/` (Mug Shot uses `assets/images/coffeetracker/`). Helper scripts live in `_tools/`. Jekyll ignores folders that start with `_`, so they're never published. `AGENTS.md` is in `_config.yml`'s `exclude` list for the same reason.

## Ground rules

- **Work in a git worktree on its own branch**, then open a PR to `master`. Earlier posts went in that way.
- **Don't install anything.** No Jekyll, Ruby, gems, or Homebrew packages. The system Ruby (2.6) is too old for the `github-pages` gem, and the Gemfile's `http://rubygems.org` source times out anyway. Preview with `_tools/preview/serve_preview.py` instead (see below).
- **Never type the user's password.** If a browser isn't signed in, ask the user to sign in.
- **The live Mug Shot site is read-only for you.** Look, screenshot, and make GET requests. Never submit a check-in, run "Analyze this shot", or anything else that writes to their account.

## Writing the post

Style, based on the author's own edits to earlier posts:
- **Short.** A couple of sections, each with an image and a few paragraphs.
- **Light-hearted, not a technical write-up.** It's a fun blog about side projects. Say what the feature does and why it's neat; leave out implementation details like protocols, CORS, browser support, or how data is fetched.
- **Open neutral and product-first, not personal.** Start with what Mug Shot now does ("Mug Shot now supports pulling shot data from espresso machines with a PID controller, starting with GaggiMate"), not "My machine…".
- **No "What's next" section.**
- **No model-version or pricing-tier trivia.** Say "Gemini Flash-Lite", not which point release or endpoint.
- **Label anything simulated.** Put a one-line italic caption under a mockup or fake-data GIF.
- Cost numbers and limits come from the backend's docs, not guesses.

Front matter (copy from the last post and adjust):

```yaml
---
title: "..."
layout: post
date: 2026-12-01 16:00
image: /assets/images/coffeetracker/<thumbnail>.png
headerImage: false
tag:
- Coffee
- AI
- Mug Shot
category: blog
author: drewhalverson
description: One sentence.
---
```

Images use absolute URLs, like the earlier posts. Use `width="500"`, or `400` for a tall portrait GIF:

```html
<img class="image" src="https://d-halverson.github.io/assets/images/coffeetracker/<file>" alt="..." width="500">
```

Link to another post as `/<slug>/`. The permalink is `/:title/`, which is the filename without its date, e.g. `/scan-the-bag/`.

### Where the facts come from

- **Frontend:** `~/Documents/Code/coffeetracker-frontend-rewrite`. Pull first: check `git status` is clean on `master`, then run `git pull --ff-only`. Its `CLAUDE.md` has a section per feature (e.g. "Espresso Shots from a GaggiMate"), and `git log --oneline | grep -i <feature>` finds the feature's commits.
- **Backend:** `~/Documents/Code/coffeetracker-backend`. The local checkout is often on another branch with uncommitted work, so don't switch branches or pull. Read the default branch instead: `git fetch origin`, then `git show origin/main:CLAUDE.md` and `git show origin/main:internal/pkg/<pkg>/<file>.go`. Model prompts, schemas, costs and rate limits are there; the GaggiMate analysis lives in `internal/pkg/shots/analysis.go`.

## Screenshots of real data from mugshotcoffee.club

1. Use **Claude in Chrome** (the user's own signed-in Chrome). If it isn't connected, use the desktop app's **built-in browser**. That browser has its own sign-ins, so if the site shows "Log in", ask the user to show the pane (Cmd+Shift+B) and sign in there.
2. Find good content with read-only API calls from the page (`javascript_tool`). The API is `https://api.mugshotcoffee.club`, called with the session cookie. For example, to find the user's check-ins that have a GaggiMate shot:
   ```js
   const api = 'https://api.mugshotcoffee.club';
   const me = await fetch(api + '/users/me', { credentials: 'include' }).then(r => r.json());
   const cs = await fetch(api + `/checkins?user_id=${me.id ?? me.user_id}&page=1&limit=60&sort=newest`, { credentials: 'include' }).then(r => r.json());
   cs.filter(c => c.has_shot).map(c => ({ id: c.checkin_id, drink: c.drink_name, coffee: c.coffee_name }))
   ```
3. Open `https://mugshotcoffee.club/checkins/<id>` and expand **Recipe** (the shot graph and analysis sit at its top).
4. Set the viewport to **560×1000** (`resize_window`). Screenshots then come back 800 px wide, about 1.43× the page's pixels. Scroll the element you want to the top and take a screenshot. The tool result gives the saved `.jpg` path. Crop it with PIL (`python3 -I`) into `assets/images/coffeetracker/`, then reset the viewport to `desktop`.

## Demo GIF with fake live data

When the real thing can't run (e.g. the user isn't on the GaggiMate's Wi-Fi), run the **real frontend** locally against a fake API and a fake device. Record it with headless Chrome over the DevTools protocol and encode the GIF with ffmpeg. The real components draw everything, so the UI is exact; only the data is made up. Scripts are in `_tools/mock-gaggimate/`:

| File | What it does |
|---|---|
| `mock-api.mjs` | Fake Mug Shot API on `:8080` (the dev frontend's API in `import.meta.env.DEV`). Signs in an admin user, returns a few coffees and gear, and `[]` for any other GET. Logs every request, so a broken page tells you which route to add. |
| `fake-gaggimate.mjs` | Fake GaggiMate WebSocket at `ws://…:8765/ws`. Sends `evt:status` frames like the firmware does (`ct/tt pr/pt fl/tf pf cw bw`, `p`/`puid`, and during a shot `process {a,s,l,e}`; see the frontend's `src/lib/gaggimate.js`). Answers `req:profiles:load`, and pulls a ~28.5 s "Classic 9 bar" shot on `GET /start`. `SPEED=3` runs the machine clock 3× faster. |
| `cdp.mjs` | Tiny DevTools-protocol client using Node's built-in WebSocket. No npm packages needed. |
| `record.mjs` | Draws a fake cursor with click ripples, then runs: Check in → Espresso → Record this shot → Connect my machine → Connect → `/start` → finished shot. Writes `frames/` and `shots/still-*.png` into the current directory. |

Steps (Node, ffmpeg, Python 3 and Google Chrome are already on this Mac):

```bash
REPO=~/Documents/Code/d-halverson.github.io   # or the worktree you're in
FRONTEND=~/Documents/Code/coffeetracker-frontend-rewrite
SCRATCH=$(mktemp -d)                            # frames and stills go here, not in the repo
```

1. Start the fake API, the fake machine, and the frontend, each in the background:
   ```bash
   node $REPO/_tools/mock-gaggimate/mock-api.mjs
   SPEED=3 node $REPO/_tools/mock-gaggimate/fake-gaggimate.mjs
   cd $FRONTEND && npx vite --port 5173 --strictPort
   ```
2. Start headless Chrome. The host rule makes the app's default address `gaggimate.local` reach the fake machine, so the GIF shows the real default:
   ```bash
   "/Applications/Google Chrome.app/Contents/MacOS/Google Chrome" --headless=new --remote-debugging-port=9333 \
     --user-data-dir=$SCRATCH/chrome-prof --no-first-run --hide-scrollbars --window-size=760,900 \
     '--host-resolver-rules=MAP gaggimate.local 127.0.0.1:8765' about:blank
   ```
3. Record: `cd $SCRATCH && node $REPO/_tools/mock-gaggimate/record.mjs`. It clears the `mugshot:gaggimate` and `mugshot:gaggimate:last-shot` localStorage keys first, so every run starts unconnected.
4. Look at it before using it. Make a contact sheet:
   ```bash
   ffmpeg -y -framerate 12 -i frames/%04d.jpg -vf "select='not(mod(n\,25))',scale=200:-1,tile=9x2" -frames:v 1 sheet.jpg
   ```
5. Encode. 560 px wide at 12 fps comes out around 2 MB for 33 s:
   ```bash
   ffmpeg -y -framerate 12 -i frames/%04d.jpg -vf "scale=560:-1:flags=lanczos,split[a][b];[a]palettegen=max_colors=160:stats_mode=diff[p];[b][p]paletteuse=dither=bayer:bayer_scale=5:diff_mode=rectangle" out.gif
   ```
6. Stop everything when done:
   ```bash
   pkill -f mock-api.mjs; pkill -f fake-gaggimate.mjs; pkill -f "remote-debugging-port=9333"; pkill -f "vite --port 5173"
   ```

Gotchas:
- **Headless Chrome's screencast ignores the device scale factor**, so its frames are blurry 1×. That's why `record.mjs` loops `Page.captureScreenshot` with a `clip` to get 2× frames.
- **Two `captureScreenshot` calls at once hang.** Stills are taken inside the capture loop (`still()`), never alongside it.
- **The frontend's GaggiMate code only runs for admins** (`user.is_admin`), so the mock user is an admin.
- For a different feature, keep `cdp.mjs` and the helpers in `record.mjs`, write a new fake for whatever device or API is missing, and add routes to `mock-api.mjs` until the page renders. Watch its request log for which ones.
- The desktop app's built-in browser can open `http://localhost:5173` for a quick look while setting things up.

## Previewing a post locally (no Jekyll)

```bash
python3 -I _tools/preview/serve_preview.py _posts/<date>-<slug>.md      # optional: [port] [template_url]
```

Then open `http://localhost:4000/<slug>/`. Run it in the background; it keeps serving until stopped. It takes a few seconds to start listening because it downloads the template first, and it prints `Preview: <url>` once it's ready. It downloads with `curl` because this Mac's `python3` has no CA bundle, so `urllib` fails on HTTPS.

How it works: at startup it downloads a published post (`/scan-the-bag/` by default) to use as the page template, so the preview has the site's real Indigo layout and its inlined CSS. On every request it swaps in this post's title, date, reading time and tags, plus the body rendered from the Markdown, so edits show on refresh. It serves the repo's `/assets/`, and rewrites `https://d-halverson.github.io/assets/...` image URLs to local ones so unpublished images load. It also strips the Google Analytics tag so previews don't count as visits.

Limits: the Markdown renderer only handles what these posts use (headings, paragraphs, `-` lists, bold, italics, inline code, links, raw `<img>` lines). Extend `render()` if a post needs tables or code blocks. The "Related Posts" box comes from the template page.
