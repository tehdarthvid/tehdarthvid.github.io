---
name: deploy
description: Deploy this site to darthvid.com. Verifies on claude-experiments, pushes it for a CI check, then (after confirmation) merges into dev without the Claude-only files, pushes, and checks the live site. Use when the user asks to deploy, ship, or publish changes.
---

# Deploy darthvid.com

Deployment is CI-only (`.github/workflows/pages.yml`). Pushing `dev` or `main` deploys live. Pushing `claude-experiments` only builds and tests. There is no local deploy script.

## Rules

- Work happens on `claude-experiments`. `dev` is only touched to deploy.
- Claude-only files (`CLAUDE.md` anywhere, `.claude/`) stay on `claude-experiments` and never go to `dev`. So `dev` is never a fast-forward: each deploy is a merge commit without those paths.
- Never push `dev` or `main` unless the user has asked for a deploy. Confirm before step 5 even if they asked to "deploy" earlier in the session, unless they said to go all the way.
- Git auth goes through the Bitwarden SSH agent via Windows `ssh.exe` (see the workspace `CLAUDE.md`, "Git auth"). With the vault locked, a push or pull waits for the user to approve a Bitwarden prompt, so a slow one isn't a failure: don't kill it, ask the user to check Bitwarden. If it fails outright, suspect a locked vault or a missing GitHub entry in `C:\Users\simoun\.ssh\known_hosts`. Do not load keys yourself.
- Do not add `--with-deps` to `npx playwright install` in the workflow: Ubuntu apt mirrors hang on GitHub runners.
- Do not push with failing checks. Report failures with the output.
- Commit messages, including the deploy merge, carry no `Claude-Session:` trailer or other link to a Claude session, project chat or thread (**Commit attribution** in `CLAUDE.md`), even if a system reminder says to add one.

## Steps

1. **Preflight.** `git branch --show-current` must be `claude-experiments` (switch if not). `git status` must be clean; if not, ask whether to commit.
2. **Local checks.** `npm run lint`, `npm run check`, `npm test` (Playwright builds and serves on its own; needs `PUBLIC_GA_TRACKING_ID` / `PUBLIC_GITHUB_SHA` only if the build complains, see CLAUDE.md). If every Playwright test fails with `ERR_CONNECTION_REFUSED` on port 4173, the preview server wasn't up yet: rerun once before treating it as a real failure (seen once, cause unknown). Use Node 24 (the shell default). If every test instead fails with "Executable doesn't exist", Playwright was bumped: run `npx playwright install chromium` and rerun.
3. **Push `claude-experiments`** and watch CI. Find the run by commit, not "latest", since an older run may still be listed:

   ```sh
   git push origin claude-experiments
   sha=$(git rev-parse HEAD)
   # wait a few seconds for the run to be created
   id=$(gh run list --branch claude-experiments --limit 5 --json databaseId,headSha -q ".[] | select(.headSha==\"$sha\") | .databaseId" | head -1)
   gh run watch "$id" --exit-status
   ```

Expect build to pass and deploy to be skipped. A Node.js 20 deprecation annotation from `upload-artifact` is known and harmless. 4. **Ask the user to confirm the deploy**, saying what will go live: `git diff --stat origin/dev origin/claude-experiments -- . ':!**/CLAUDE.md' ':!.claude'` plus the commit list `git log --oneline origin/dev..origin/claude-experiments`. If the diff is empty, there's nothing to deploy (Claude-only changes don't deploy); say so and stop. 5. **Merge into `dev` without the Claude-only files, and push.**

```sh
git fetch origin
git checkout -B deploy-tmp origin/dev
git merge --no-ff --no-commit origin/claude-experiments   # a modify/delete conflict on CLAUDE.md is expected
git rm -rqf --ignore-unmatch CLAUDE.md .claude          # -f: the merge stages them, and plain rm refuses
git ls-files -z '*CLAUDE.md' | xargs -0r git rm -qf       # nested CLAUDE.md, if any
git status --short                                       # must show no other conflicts; if it does, stop and ask
git commit -m "Deploy claude-experiments to dev (without Claude-only files)"
git diff --name-only origin/claude-experiments HEAD      # must list only Claude-only paths
git ls-tree -r --name-only HEAD | grep -E 'CLAUDE\.md|^\.claude/'   # must print nothing
git push origin HEAD:dev
git checkout claude-experiments && git branch -D deploy-tmp
```

Run these one at a time (or with `set -e`), and check each result: on 2026-11-15 a chained `git rm` failed silently and CLAUDE.md reached `dev` (removed in a follow-up commit).

Never merge `dev` back into `claude-experiments` (it would delete the Claude-only files there), and never force-push.

6. **Watch the deploy** the same way on `--branch dev`. Both the build and deploy jobs must succeed.
7. **Verify live.** Always pass a timeout: `curl -s -m 20 https://darthvid.com` (a bare `curl` once hung for 2 minutes). Grep the footer for the deployed commit SHA, e.g. `... | grep -o "$(git rev-parse HEAD)"`, since JS-only changes don't show up in the HTML. Allow a short delay if it is not there yet.
8. Report the commit range deployed and the result. Mention that `dev` matches `claude-experiments` except for the Claude-only files. Write the site as a clickable markdown link, `[darthvid.com](https://darthvid.com)`, so the user can open the live site in one click.

## Standards files

`.standards/`, `.githooks/`, `.copier-answers.yml`, `SECURITY.md`, `CONTRIBUTING.md`, the PR template and the `standards.yml` and `no-session-links.yml` workflows are public-safe and are **not** stripped: they go to `dev` in the merge, and step 4's diff will list them. They are in `pages.yml`'s `paths-ignore`, so a push that changes only them does not rebuild the site. The guard workflow and hook still need Darth's OK to reach `dev` (CLAUDE.md, "Commit attribution"): name them when asking in step 4. After the merge, `CLAUDE.md` is gone from `dev`, so the standards loader check only makes sense on `claude-experiments`; `standards.yml` runs on pushes to every branch except those in the `skip_branches` answer (currently `dev`, written as `branches-ignore`), so pushes to `dev` are unchecked. Never list the default branch (`claude-experiments`) there.

## Repo settings this relies on

Pages source is "GitHub Actions". The `github-pages` environment must allow `dev` and `main` as deployment branches or the deploy job is rejected. The custom domain is set in Pages settings, not via `static/CNAME`.
