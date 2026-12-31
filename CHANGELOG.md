# Changelog

All notable changes to the RSS Temple web app and landing site. The format is based on
[Keep a Changelog](https://keepachangelog.com/en/1.1.0/). Versions are the git tags, which are also the
`murraychristopherson/rss_temple_web_app` and `murraychristopherson/rss_temple_home` Docker image tags.

## [Unreleased]

### Upgrading from 0.10.0

- Web app: update the backend at the same time. Registration needs a backend version with
  `GET /api/registration/challenge`. With an older one, nobody can register.
- Web app: browsers can only solve the new registration challenge over HTTPS (or on `localhost`). If you serve the
  web app over plain HTTP, set `APP_ALTCHA_ENABLED=false` on the backend.

### Added

- Web app: an HTTP 504 response now shows "The server took too long to respond. If you were searching, try a
  narrower search" instead of "Unknown Error". The backend returns 504 when a search runs past its SQL time
  limit (`APP_QUERY_STATEMENT_TIMEOUT_MS`).

### Changed

- Web app: registering no longer asks for the text of an image or audio captcha
  (murrple-1/rss_temple#38). The browser solves a proof-of-work challenge ([ALTCHA](https://altcha.org/)) in the
  background instead.
- Home: a new look in the style of an early-2000s Flash-era site. Every page is one small framed box with 1px
  rules and pixel-font labels. The home page has a raked-sand panel where one stone pulses, alternating orange
  and the web app's blue, and sends out a ring of each colour. The body font is now Verdana, and the site no
  longer loads Zen Kaku Gothic New from Google Fonts.

## [0.10.0] - 2026-12-02

### Upgrading from 0.9.2

Both images now run as non-root users, and the home site has a new env var. The steps for an Ansible deploy are
in the "Upgrading" notes of the
[collection's CHANGELOG](https://github.com/murrple-1/ansible-collection-rss-temple/blob/main/CHANGELOG.md), in
its 3.0.0 section. Collection 3.0.0 is not released yet (murrple-1/ansible-collection-rss-temple#19).

- Web app: the container runs as the non-root `caddy` user. Caddy state volumes (`/data`, `/config`) that were
  created by an older, root image stay owned by `root`, and Caddy cannot write to them. Remove those volumes and
  let Docker create them again. They hold only Caddy state.
- Web app: the login-state cookie is now set with `Secure` (it already used `SameSite=None`). Serve the web app
  over HTTPS. Browsers reject the cookie on a plain-HTTP origin other than `localhost`.
- Home: the container runs as the non-root `node` user (uid 1000). The `/srv` volume that it shares with Caddy
  must be owned by uid 1000. For example, add a one-shot service that runs `chown -R 1000:1000 /srv/` before the
  home container starts.
- Home: add `SITE_URL` to the home `.env`, the public URL of the site (such as `https://rsstemple.com`). The site
  uses it for canonical links, `sitemap.xml`, the `Sitemap:` line in `robots.txt` and JSON-LD. If it is empty,
  these are left out.
- Home: the image's `Caddyfile` now has `encode zstd gzip` and a `handle_errors 404` block that serves `/404.html`.
  If you mount your own `Caddyfile`, add both.

### Added

- Web app: a filter box above the sidebar feed list, to find feeds by name.
- Web app: progress and results when you add feeds and import OPML files.
- Web app: feed pages show the feed's URL.
- Home: SEO improvements: per-page titles and meta descriptions, canonical links, `sitemap.xml`, WebSite JSON-LD,
  a `twitter:card` tag, an SVG favicon, `rel="me"` on social links and a `noindex` 404 page.
- Home: responses are compressed.

### Changed

- Web app: J and K always align the selected entry with the top of the list, also for the last entries.
- Web app: the entry click highlight and focus ring are softer.
- Web app: the Support page has a new layout.
- Web app: templates and styles follow the current Clarity design system.
- Web app: when the backend rejects a password, its messages are shown.
- Home: a new home page design.
- Dependency updates for both apps.

### Fixed

- Web app: the login-state cookie was rejected by browsers, because it was `SameSite=None` without `Secure`.
- Web app: the sidebar feed list and unread counts update after you subscribe to or unsubscribe from a feed on its
  page.
- Web app: a new feed shows its unread count right after you add it.
- Web app: loaded entries are no longer dropped when none of them need a label vote.
- Web app: the OPML dialog recovers from upload and progress errors, and hides the file clear button during an
  upload.
- Web app: closed modals no longer take up space in the layout.
- Web app: modals open one at a time, and a failed modal no longer blocks the next ones.
- Web app: feed entry images, vote buttons, footer buttons and long URLs stay inside the card on phones, and the
  header fits on small screens.
- Web app: a memory leak in entry visibility tracking.
- Home: a font file that returned 404.

[Unreleased]: https://github.com/murrple-1/rss_temple_ui/compare/0.10.0...HEAD
[0.10.0]: https://github.com/murrple-1/rss_temple_ui/compare/0.9.2...0.10.0
