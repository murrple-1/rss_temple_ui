# AGENTS.md — rss-temple-web-app

The RSS Temple reader SPA. Angular 21, TypeScript, Clarity UI, zod. Read `../AGENTS.md` first for the repo
overview, conventions and the sibling repos. From this directory, the sibling repos are at `../../<repo>`.

## Commands

Run these in this directory.

```sh
yarn install
cp src/environments/environment.dev.ts src/environments/environment.ts   # git-ignored; CI does the same
yarn generate-licenses-file        # writes src/app/os-licenses.json (git-ignored); needed before test and build
yarn start                         # ng serve on :4200
yarn test --no-watch               # vitest through @angular/build:unit-test
yarn build
yarn lint                          # eslint via ng lint; CI runs it
yarn lint:templates                # djLint on the HTML templates; needs djlint on PATH (see below)
npx prettier --check .
```

djLint is a Python tool, not a node package. Install the pinned version from `requirements-dev.txt`, for
example in a virtualenv: `pip install -r requirements-dev.txt`. The pre-commit hook also runs it on staged
templates, but only if `djlint` is on the `PATH` when you commit. Without it, the hook prints a warning and the
commit goes ahead.

## How the app is put together

- **Runtime config.** The API host and other site settings are not in the Angular environment files.
  `src/app/services/config.service.ts` fetches `/assets/config.json` at startup and validates it with zod.
  The dev copy is `src/assets/config.json` (`apiHost: http://localhost:8000`). In production, Ansible writes
  this file. A key that the zod schema requires but the deployed file lacks breaks startup.
- **API client.** Hand-written services in `src/app/services/data/*.service.ts` call
  `` `${apiHost}/api/...` `` with `HttpClient` and parse responses with zod schemas (`*.interface.ts`).
  They are not generated from the backend's OpenAPI schema, so a backend shape change fails only at runtime.
- **Auth.** Session cookies (`withCredentials: true`) plus the `csrftoken` cookie sent as `X-CSRFToken`.
  Route guards are in `src/app/guards/`. Google and Facebook login are in `gauth.service.ts` and
  `fbauth.service.ts`.
- **Routes** are in `src/app/app.routing.ts`. `/main/**` is lazy-loaded behind `AuthGuard`. `/verify`,
  `/resetpassword`, `/register` and `/main/profile` are linked from backend emails and redirects, so do not
  rename them without changing the backend and Ansible as well.
- **Docker image.** `ng build -c production`, then Caddy serves `/srv` on port 4200 with an SPA fallback to
  `index.html`.

## Style

- Prettier: single quotes, trailing commas, `arrowParens: avoid`. The pre-commit hook applies it.
- HTML templates are linted (not formatted) by djLint with its Angular profile. Config is in `.djlintrc`.
  Prettier still owns template formatting, so do not run `djlint --reformat`. H019 (`href="javascript:;"`, used
  by Clarity nav links) and H030 (meta description) are ignored on purpose.
- Imports are sorted in groups: `@app/*`, then `@environments/*`, then relative. Use the `@app/` and
  `@environments/` path aliases instead of long relative paths.

## Writing tests

- Each `*.spec.ts` sits next to the file it tests.
- Global test setup is in `src/setup-test.ts`. Mocks for shared services (config, cookies, activated route,
  social auth) are in `src/app/test/`. Fixture files are in `src/test_files/`.
- Use the mocks rather than real HTTP. Tests must not call a backend.

## Checking a change in a real browser

Unit tests use mocks. To see a UI change working against a real backend, log in to the dev server with
Playwright and the dev-only agent account.

1. **Backend.** The backend dev stack must be up (`curl -s http://localhost:8000/api/` answers). If it is not,
   ask the user to start it. See `../../rss_temple/AGENTS.md`.
2. **Credentials.** They are in `.env.agent` (git-ignored): `AGENT_EMAIL`, `AGENT_PASSWORD`, `APP_URL`. If the
   file is missing, or login fails with "Unable to log in", run `tools/dev-agent-user.sh`. The script creates the
   user or resets its password, marks its email verified (verification is mandatory) and sets
   `attributes.onboarded` so the welcome modal does not open. It is safe to run again. Set `BACKEND_DIR` if the
   backend is not at `../../rss_temple`.
3. **Dev server.** Run `yarn start` in the background and wait until `http://localhost:4200/` answers.
4. **Playwright.** Do not add it to `package.json`. Install it in a scratch directory outside the repo:
   `yarn add playwright && yarn playwright install chromium`. Put your scripts there and pass them the path to
   `.env.agent`.

A minimal login script (`node login.mjs /path/to/rss-temple-web-app/.env.agent`):

```js
import { readFileSync } from 'node:fs';
import { chromium } from 'playwright';

const env = Object.fromEntries(
  readFileSync(process.argv[2], 'utf8')
    .split('\n')
    .filter(l => l && !l.startsWith('#'))
    .map(l => [l.slice(0, l.indexOf('=')), l.slice(l.indexOf('=') + 1)]),
);

const browser = await chromium.launch();
const context = await browser.newContext();
// Hide the cookie-consent snackbar, which covers the bottom-left of the page.
await context.addCookies([{ name: 'cookieconsent', value: 'true', url: env.APP_URL }]);
const page = await context.newPage();
page.on('console', m => m.type() === 'error' && console.log('console:', m.text()));
await page.goto(`${env.APP_URL}/login`);
await page.fill('input[name=email]', env.AGENT_EMAIL);
await page.fill('input[name=password]', env.AGENT_PASSWORD);
await page.click('button[type=submit]');
await page.waitForURL('**/main/**');
// ... exercise the change here ...
await page.screenshot({ path: 'after.png' });
await browser.close();
```

Read the screenshots to check the result. To log in once and reuse the session, call
`context.storageState({ path })` after login, then create later contexts with `newContext({ storageState })`.

The agent account is an ordinary user in the shared dev database. Feeds you subscribe to and entries you mark
read stay there, so undo changes that would confuse later checks. Never put the password into commits, PR
descriptions or screenshots you share.

## Definition of done

1. `yarn test --no-watch` passes.
2. `yarn lint`, `yarn lint:templates` and `npx prettier --check .` pass.
3. `yarn build` succeeds if you changed config, routing, dependencies or build settings.
4. If you added a `config.json` key: the dev `src/assets/config.json` has it, and the Ansible template has it
   too (see `../AGENTS.md`).

## Do not

- Commit `src/environments/environment.ts` or `src/app/os-licenses.json`. Both are generated and git-ignored.
- Commit `.env.agent`, or add Playwright or Puppeteer to `package.json`.
- Use `bypassSecurityTrust*` or `[innerHtml]` on new content without a review. See below.

## Security notes

- Feed-entry HTML is shown with `[innerHtml]="… | safeHtml"`, and the `safeHtml` pipe
  (`src/app/pipes/safe-html.pipe.ts`) **bypasses Angular's sanitizer**. This is safe only because the backend
  sanitizes feed content with bleach (`../../rss_temple/api/content_sanitize.py`). Do not use the pipe on any
  value that has not been through that sanitizer.
- Keep `withCredentials` and the CSRF header on all state-changing requests.
