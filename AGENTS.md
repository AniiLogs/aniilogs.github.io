# Notes for AI agents working on the AniiLogs site

- Layout, local development and deployment: see README.md.
- **`main` is protected: changes land by pull request, and merging deploys the public site.** Claim a GitHub issue
  first, branch as `<github-name>/<topic>` from a fresh `origin/main`, push with `git push -u origin HEAD` (never a
  plain `git push`) and open the PR as a **draft** with `Closes #<issue>`. The `site` check runs on drafts too.
- **Marking a PR ready publishes it.** Auto-merge turns itself on (`auto-merge.yml`), merges seconds after a green
  `site` check, and the change is live about a minute later; nothing can be added after that. So a PR stays a draft
  until its change may go live: for work done for the maintainer, that is after their yes to that change.
- **One landing at a time.** No other PR is ready (`gh pr list`) and the last `api.yml` run is done. Merge
  `origin/main` into the branch, make the generated files again (below), push, wait for green, mark it ready, then
  look at the live page.
- **The site is on https://aniilogs.app**, served with the API by the Cloudflare Pages project `aniilogs-api`
  (`public/` next to the worker; `_routes.json` keeps static files off the worker; headers in `public/_headers`).
  `https://aniilogs.github.io` only forwards there (`pages.yml`, `scripts/build-github-forwarder.mjs`).
- Two developers share this repository. Follow the working agreement in the aLogs repository,
  https://github.com/AniiLogs/aLogs/blob/main/docs/working-together.md: claim an issue first, small short-lived
  branches, never force-push. Here a branch catches up by merging `origin/main`, not by a rebase: the PR is squashed
  anyway, and the generated files conflict once instead of once per commit.
- **First thing in every session:** `gh pr list --author @me`. Fix your own red or conflicted PRs first, on the same
  branch; don't open a new PR. Several sessions can share one account: leave the PRs another session opened (their text
  says which page they are from).
- **A PR that changes `public/` makes the generated files again,** in this order: `node scripts/i18n.mjs --write` (texts
  changed); a new `?v=` for each changed css/js file, on every page and in every test that names it;
  `node scripts/asset-versions.mjs --write`; commit. Then `release-review.json`: `node scripts/print-head-public-digest.mjs`
  prints its three numbers from that commit; copy them in, commit. (`npm run release:validate` names wrong numbers when
  the files on disk have Windows line endings.) In a conflict take `main`'s `release-review.json` and
  `test/asset-versions.json`, then make them again.
- **The site and API deploy on merging** (`api.yml`, for `public/`, `src/`, `migrations/`, `wrangler.jsonc`).
  To deploy by hand from an up-to-date `main`: `npm run db:migrate:remote` first if it adds a migration, then
  `npm run deploy`, then `npm run api:smoke -- --api-origin=https://aniilogs-api.pages.dev`. Say in the PR that it's
  deployed. Either developer may do this.
- **Keep it cheap:**
  - Catch up with `git log --oneline -20` and `git diff --stat`. Open a full diff only for the files you will touch.
  - grep and read only the lines you need. `src/index.js` and the `public/` scripts are long.
  - Run the tests for what you changed (`node --test test/<file>.test.js`). The PR check runs everything.
  - Don't review the other developer's work unless asked.
  - Answer briefly.
- Never commit secrets, `.dev.vars`, game files or players' data. `npm run repo:validate` checks for some of these.
- Production D1 and R2 writes outside a migration, and deploying anything that isn't merged to `main`, need the
  maintainer's yes.
