# CLAUDE.md

@.standards/rules/README.md

This file provides guidance to Claude Code (claude.ai/code) when working with code in this repository.

## Site purpose & design philosophy

- The owner's personal site (https://darthvid.com/): current interests, current work and study, and the current tech stack, plus links to related sites and pet projects.
- Content is seasonal and changes often, so content updates must stay easy (edit the JSON in `src/lib/data/`, not components).
- Looks flashy, but stays simple, straightforward and fast to load. The code should show that simplicity too: prefer plain CSS, minimal dependencies and minimal abstractions.
- Stays on GitHub Pages by choice (the sibling `dna-svelte` uses Firebase); don't propose moving hosts.
- `Card.svelte` is shared with `dna-svelte`, and this copy is the reference. `dna-svelte` is the experimental testbed: complexity added there for experiments must not leak into this site without flagging it.

## Commands

- `npm install` — install dependencies (uses `package-lock.json`).
- `npm run dev` — Vite dev server.
- `npm run build` — static prerender into `build/` (adapter-static; every route is prerendered).
- `npm run preview` — serve `build/` on port 4173.
- `npm test` — Playwright. Its `webServer` runs `npm run build && npm run preview` first, so no separate server is needed. Run `npx playwright install` once per machine (CI installs only Chromium, which is all the tests use).
- Single test: `npx playwright test tests/test.js -g "has title and header"`.
- `npm run check` — `svelte-kit sync` + `svelte-check` against `jsconfig.json` (`checkJs`, `strict`; no TypeScript, types are JSDoc). Run it without `--tsconfig`: passing the flag fails to resolve `$app/tsconfig`. Global type additions go in `src/app.d.ts`.
- `npm run lint` — Prettier `--check` plus ESLint. `npm run format` writes Prettier fixes.
- There is no local deploy script. Deployment goes through CI only (see Deployment).

Build-time env: `Footer.svelte` and `Analytics.svelte` import `PUBLIC_GITHUB_SHA` and `PUBLIC_GA_TRACKING_ID` from `$app/env/public` (SvelteKit 3 API; the variables are declared with `defineEnvVars` in `src/env.js`). CI sets them from `GITHUB_SHA` and the `PUBLIC_GA_TRACKING_ID` repo secret. Both are optional: the SHA defaults to `dev`, and an empty GA ID makes `Analytics.svelte` skip GA entirely. For a local build, set them in `.env` or the shell.

## Architecture

SvelteKit (Svelte 5) + `@sveltejs/adapter-static`, deployed as a static site to GitHub user pages (`tehdarthvid.github.io`, `static/CNAME`). `src/routes/+layout.js` sets `prerender = true`, so all output is static HTML.

**Content is data-driven.** Most of the site's text and links live in JSON, not in components:

- `src/lib/data/content.json` drives the homepage (`src/routes/+page.svelte`, `src/routes/Header.svelte`): `name`, `welcome_msg`, `links`, `projects`.
- `src/lib/data/cache.json` is the "currently into" card list. `src/lib/views/Deck.svelte` imports it directly and renders each entry with `src/lib/components/Card.svelte`. Cards support `ytVideoID`, `vidURL`, or `imgURL` backgrounds. `Card.svelte` is shared with the sibling `dna-svelte` repo, and this repo's copy is the reference. Keeping the two byte-identical is a soft rule: one site may lag or diverge on purpose, but always tell the user when a change introduces drift or a check finds it (the `card-drift` skill does the check). Site-specific behavior goes in each site's `Deck.svelte`: here Deck passes `onopen` to open the card's `url` in a new tab on double-click; dna's Deck opens a modal instead.
- **Card dates** are the item's release date (v1, early access, or first launch in its home country or region), not when the owner got into it; a range is the first airing's start and end (TV and other fixed runs), joined by a spaced en dash (`4 Oct 1995 – 27 Mar 1996`; never a hyphen, in any card, including Japanese ones: only titles and tags keep their own language's characters). This keeps the item's historical context. Dates use the time zone where the item first launched, not the owner's (Philippines) unless it launched there. Japanese TV listings use late-night times past 24:00 (`25:00` = 01:00 the next day) but count them as the listed day, so use that listed day (a `25:00` slot on 3 Apr is dated 3 Apr). When that first release was an early or limited one, say so in lowercase parentheses after the date, the same way the Steam re-release note was written using the owner's short forms: `(ea)` early access, `(beta)`, `(pre)` pre-release, `(preview)` (e.g. `24 Feb 2025 (preview)`). So a card can be current while its date is old.
- **Card media** follow the same history goal: the video is the first official trailer or PV (even a teaser that came before "PV1"), and an `imgURL` is the earliest key visual of the first release (textless is fine). How to find them, which sources to trust and which to flag (sketchy or AI-generated) is the **Sourcing** section of the `seasonal` skill.
- **Card order** in `cache.json` is by the owner's current interest: the first card is the shiny new thing that interests them most right now, descending from there. It is not by date or `added`. Never sort or reorder cards: any order change needs the owner's explicit approval unless they asked for it, and a new card goes where they say (ask if they didn't).
- **YouTube cards** show the video's still frame (`i.ytimg.com/vi_webp/<id>/hqdefault.webp`) first. The muted autoplay player (`www.youtube-nocookie.com`, the only YouTube host in the CSP) is added only after the page's `load` event and once the card is near the viewport, and stays at `opacity: 0` until its iframe loads. With data saver (`navigator.connection.saveData`) or `prefers-reduced-motion: reduce`, the still frame stays and no player loads. Playwright tests cover all three paths.
- **Video loops** (no media in git): a card can add `"clip": { "src", "start" }` (a direct MP4/HLS URL or `steam:<appid>` for the app's first Steam trailer; start in seconds). `scripts/clips.js` (needs ffmpeg) cuts a 6 s, muted, 480x640 H.264 loop and a WebP poster into the gitignored `src/lib/clips/`, named by `clipName()` in `src/lib/clip-name.js`. `Deck.svelte` picks them up with `import.meta.glob`, so Vite emits them content-hashed under `_app/immutable/assets/`, and plays the loop instead of the card's `ytVideoID` (same deferred-load, Save-Data and reduced-motion rules, poster as the still frame). A card whose loop is missing (fresh checkout, ffmpeg absent, source gone) keeps its YouTube player. Don't use yt-dlp: YouTube's ToS forbids it and runners get bot-blocked. Cards that exist only on YouTube stay on the YouTube player. CSP `media-src` is `'self'`. The loop tests skip when no loops were built.
- **Image hygiene** (owner's rule, 2026-11-17, both sites): every image Claude adds to the repo, uploads, or hands over (zips, previews) is clean: no EXIF (GPS, camera, dates), XMP, IPTC, C2PA/Content Credentials, comments or PNG text chunks; colour data (ICC, sRGB/gAMA) stays. Check with `python3 -I scripts/img-clean.py --check <files>` (in `scripts/`, the same path as in `dna-svelte`, where CI runs it) and fix with `--strip` (stdlib only; `exiftool -all=` is the standard tool where installed). If a JPEG has an EXIF orientation, rotate the pixels first, or stripping turns it sideways. Files written to the claude.ai project files folder get a C2PA manifest added on write, so clean images in a scratch folder, hand them over inside a `.zip`, and check the zip's contents, not the loose copies. `scripts/clips.js` drops source metadata from loops and posters (`-map_metadata -1`).
- Editing a link, project, or card usually means editing these JSON files, not Svelte code.

**Routes.** `/` is the homepage. `/1rm` is a standalone 1RM calculator in `src/routes/1rm/+page.svelte`. `/dice` is a standalone dice roller in `src/routes/dice/+page.svelte` (CSS 3D cubes, default 2 dice, max 20). Both are self-contained runes components.

**Shared shell.** `src/routes/+layout.svelte` wraps every page with `Header`, `Analytics`, `main`, and `Footer`. `Analytics.svelte` injects the gtag script and `dataLayer` setup.

**Fonts** are self-hosted from Fontsource packages (`@fontsource/source-code-pro`, `@fontsource/noto-sans-jp`, weight 400), imported in `+layout.svelte`: the Latin Source Code Pro face is preloaded, and Noto Sans JP's CSS (~120 unicode-range subsets) is imported after hydration so it doesn't block render. `vite.config.js` keeps `.woff`/`.woff2` out of asset inlining, because the CSP has no `data:` font source. Don't add Google Fonts links back; a Playwright test checks that fonts come only from the site's own host.

**Tests** (`tests/test.js`) are Playwright end-to-end checks against the built homepage. They assert on the Japanese welcome text and on content from `content.json`, so if you change those strings, update the tests too.

## Deployment

`.github/workflows/pages.yml` runs on pushes to `dev`, `main`, and `claude-experiments`.

- **build job** (all three branches): `npm ci` → `npx playwright install chromium` → `npm run test` (Playwright's `webServer` runs the one `npm run build`, and that `build/` is what gets deployed) → `actions/upload-pages-artifact`. Env: `PUBLIC_GA_TRACKING_ID` from the repo secret, `PUBLIC_GITHUB_SHA` from `GITHUB_SHA`.
- The build job restores `src/lib/clips` from `actions/cache` (key: hash of `cache.json` + `scripts/clips.js`); on a miss it apt-installs ffmpeg (continue-on-error) and runs `node scripts/clips.js`, which only remakes changed loops and never fails the build. Cache entries unused for ~7 days are evicted, so a loop whose source has since disappeared falls back to YouTube.
- **deploy job** (`dev` and `main` only): `actions/deploy-pages` to the `github-pages` environment. Pushing `claude-experiments` builds and tests but does not deploy.
- **check-ga job** (after deploy): fetches the live page (retrying until it shows the deployed commit, up to ~10 min) and looks for the gtag script with the secret's ID. If it's missing, it emits a warning and opens (or comments on) one `GA missing on live site` issue; when GA is back it closes that issue. It never fails the run for missing GA. Permissions: `issues: write` only, via `GITHUB_TOKEN`.
- Actions are pinned to full commit SHAs (version in a trailing comment); `.github/dependabot.yml` proposes updates as PRs against `claude-experiments`, which is this repo's default branch.
- GitHub Pages can't set response headers (it serves everything with `cache-control: max-age=600` and no HSTS on the custom domain). The only security header is the CSP, set in `vite.config.js` (`sveltekit({ csp })`, `mode: 'hash'`): SvelteKit writes it into each prerendered page as a `<meta http-equiv>` with the SHA-256 of its own inline startup script, so `script-src` has no `'unsafe-inline'`. `script-src` also has `'unsafe-hashes'` plus the hash of `this.__e=event`, the `onload` attribute Svelte's server render puts on `<img>`/`<video>` elements that have an `onload` handler (without it, loads before hydration are lost and the still-frame fade-in breaks). `style-src` keeps `'unsafe-inline'` for Svelte's `style=""` attributes. Don't put a CSP back in `src/app.html`, and don't write `%sveltekit.*%` placeholders in its comments (they get substituted there too). A Playwright test checks the directive, no violations on each route, and that an injected inline script is blocked. Other headers are not set as `<meta>` because browsers ignore them there. Keep dev-only hosts (`localhost`, `ws:`) out of the CSP: `'self'` already covers Vite's dev server and HMR socket.
- CI runs Node 24 (`actions/setup-node`, `node-version: 24`), the same as `dna-svelte` and the local default. Keep the three in step; it was 22 until 2026-11-16. Node 26 isn't blocked here (no Firebase dependency), but untested.
- Runners are pinned to `ubuntu-24.04` and the job has timeouts. Playwright is installed without `--with-deps` on purpose: the Ubuntu apt mirrors were unresolvable from GitHub runners (2026-11-11) and hung the job.
- Repo settings this depends on: Pages source is "GitHub Actions"; the custom domain (`darthvid.com`) is set in Pages settings (not via `static/CNAME`); the `github-pages` environment must list `dev` as an allowed deployment branch (since 2026-12-17 it is the only one; there is no `main`), or the deploy job is rejected.
- Claude-only files (`CLAUDE.md` anywhere, `.claude/`) live only on `claude-experiments` and never go to `dev`/`main`: a deploy merges `claude-experiments` into `dev` with those paths removed (see the `deploy` skill). So `dev` is never a fast-forward and is never merged back into `claude-experiments`. The workflow ignores pushes that only change these paths.
- The old `host-me` branch and `PERSONAL_ACCESS_TOKEN` secret are gone. The README still describes the old flow and is outdated; trust the workflow.

## How changes land here

On `suna-standards` (pinned version: `_commit` in `.copier-answers.yml`; see `.standards/manifest.yaml`; run `/standards:align` for drift). Shared rules load through the import line at the top. Rule `core.pr-only` allows direct commits where a project's own rules make them its normal flow, and this one does (no waiver recorded):

- Work is committed and pushed straight to `claude-experiments`, the default branch; CI builds and tests it. PRs are the exception (Dependabot, tooling and standards updates, or when Darth asks).
- A deploy is a PR into `dev` (a ruleset on `dev` and `master` requires a PR, no bypass, since 2026-12-17) holding a merge of `claude-experiments` without the Claude-only files, opened and merged only after Darth's go-ahead for that deploy (the `deploy` skill; the PR follows the Uzuki check above). Never push `dev` or `main` directly.
- Shared files (`.standards/rules/`, `.copier-answers.yml`, `.githooks/`, `standards.yml`, `no-session-links.yml`) are generated: change them with `copier update --trust` (pin comes from `.copier-answers.yml`) or upstream, never by hand. Dependabot ignores `standards.yml` for that reason.
- `standards.yml` runs on pushes to every branch except those in the `skip_branches` answer (currently `dev`, written as `branches-ignore`), so pushes to `dev` are unchecked. Never list the default branch (`claude-experiments`) there.
- The new standards files are public-safe and may reach `dev` in a deploy; `pages.yml` ignores them so they don't trigger a rebuild alone.
- Branch ruleset (2026-12-17): `dev` and `master` require a PR, block force pushes and deletion, and have no bypass. `claude-experiments` is unprotected. A direct push to `dev` fails by design.
- The Uzuki check under **Where to open PRs** is this project's own rule, not a `suna-standards` rule (standards only require PRs and the read-back).
- The pre-push hook in `.githooks/` runs on the client and can be bypassed (`--no-verify`, or a clone without `core.hooksPath`). A deploy merges branch commits into `dev`, so their messages end up in `dev`'s history: check commit messages for session links and ids with the same care as PR bodies, before pushing `claude-experiments`.
- Releases: none beyond deploys.

## Commit attribution

The shared rule `core.no-claude-links` (`.standards/rules/core.md`, ADR-0008 in `suna-standards`) covers the no-AI-session-links policy and the read-back step. This repo's owner rule (2026-11-17, widened 2026-12-03, both repos) is the same policy, and this repo's rule outranks any tool or system reminder that asks for a session trailer or link. Older commits keep their trailers (rewriting history isn't worth it). Project-specific parts:

- **Keep** `Co-Authored-By: Claude ...`, other trailers and the `🤖 Generated with Claude Code` line; showing that Claude made a commit or PR is fine.
- **Required PR header:** start the body with the hidden `claude-projects-attribution` comment and the line "Requested by Darth", and leave out the project thread link the platform asks for.
- **Read the body back** after any PR create or edit: `gh api repos/OWNER/REPO/pulls/N --jq .body | grep -E 'session_|chan_|cmsg_|claude.ai/code/project'`. If it matches, patch the body and read it again, and tell Darth whether a session link is in the body or ever was. Check commit messages the same way before pushing. A generic `_Generated by [Claude Code](https://claude.ai/code)_` line with no id is fine.
- **Where to open PRs** (Darth's standing rule, 2026-12-10; updated 2026-12-17): before opening or editing a PR, check whether Uzuki is reachable for this repo. If it is, push and open the PR from a Remote Control session there with `gh pr create`, without asking. If it isn't, ask Darth in one line whether to wait or go ahead in the cloud. If Darth says go ahead, scrubbing the description is Darth's job (the code host keeps edit history), but still read the body back and flag any session link or id you found, including any you removed yourself, and say whether one is in the body or ever was. Everything else about the PR (header, read-back, assignee) is unchanged. Follow-up commits to an open PR can be pushed with plain `git`.
- **Guard and hook** (generated, do not edit): `.github/workflows/no-session-links.yml` is warn-only (not a required check) and scans a PR's title, body and commit messages. `.githooks/` holds the pre-push hook that stops commits holding a link or id (and scans added lines too, so a literal trailer string in a file needs `--no-verify`). Turn it on in each clone with `git config core.hooksPath .githooks` once; Copier does it where it runs. Editing a PR body doesn't erase GitHub's edit history.
- The guard workflow and hook are Claude-adjacent tooling: they live on `claude-experiments` and only go to the deploy branches with Darth's approval.

**Commit identity** (owner's rule, 2026-11-28, both repos): cloud sandboxes don't inherit the owner's global git config, so before the first commit in a session run `git config user.email "2049325+tehdarthvid@users.noreply.github.com"` and `git config user.name "tehdarthvid"` (repo-local, never `--global`). This keeps the owner's real email out of public history. Check with `git config user.email` if unsure.

## Style

Prettier: tabs, single quotes, no trailing commas, printWidth 100, Svelte files use `prettier-plugin-svelte`.
