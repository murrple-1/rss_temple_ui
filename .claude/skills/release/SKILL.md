---
name: release
description: Use when the user asks to cut, tag, publish, ship or prepare a new release or version of the RSS Temple frontend (the rss_temple_web_app and rss_temple_home Docker images), or asks whether a frontend release reached Docker Hub.
---

# Releasing the frontend

A release is a git tag on `master`. When you push it, CircleCI's `build_web_app_tag` and `build_home_tag` push
`murraychristopherson/rss_temple_web_app:<tag>` and `murraychristopherson/rss_temple_home:<tag>` to Docker Hub.
Both apps share one tag. The tag is created by `gh release create`, whose body is the version's `CHANGELOG.md`
section. Tags are bare versions (`0.9.2`, not `v0.9.2`). The `package.json` versions are placeholders: don't
bump them.

**The tag jobs don't wait for tests or lint.** A tag on a commit whose CI failed still publishes. So before the
tag, the commit's CI status must be `success`, with no exceptions.

This skill is the one exception to AGENTS.md's "do not create git tags" rule. It allows one tag, after the user
says yes at gate 2. It stops when both images are on Docker Hub. It does not deploy to a server.

## 1. Preflight (read-only)

```sh
git fetch origin --tags
git status --short --untracked-files=no            # must be empty
last=$(git describe --tags --abbrev=0 origin/master)
git log --oneline "$last"..origin/master
gh api repos/murrple-1/rss_temple_ui/commits/$(git rev-parse origin/master)/status \
  --jq '.state, (.statuses[] | "\(.context) \(.state)")'   # success; test_web_app, lint, djlint_web_app
gh pr list --state open
```

If the tree has uncommitted changes, ask the user whether to stash them or to work in a worktree. Stop and
report if CI is not `success`, or there are no commits since `$last`. List the open
PRs, Dependabot's too, and ask if any must go in first. Wait for the answer. Work from `origin/master`, not
the local checkout, which may be on an old branch.

## 2. Pick the version

Versions are `0.MINOR.PATCH` until 1.0.

- **Minor**: new features, or anything an operator must act on: a new `config.json` key or home env var, a
  container user, port or volume change, a cookie, CSP or header change. It also applies when the release needs
  a backend release that matches.
- **Patch**: only fixes and dependency bumps, and nothing for operators to do.

Tell the user the version and give one line on why. If the choice is not clear, ask.

## 3. Release PR

Run `git switch -c chore/changelog-<version> --no-track origin/master`.

**If `CHANGELOG.md` does not exist yet**, create it with this header, then write the section from the PRs merged
since `$last` (`gh pr list --state merged --search "merged:>=<date of $last>" -L 200`). Also read
`git log --oneline $last..origin/master`: some changes went to `master` without a PR.

```markdown
# Changelog

All notable changes to the RSS Temple web app and landing site. The format is based on
[Keep a Changelog](https://keepachangelog.com/en/1.1.0/). Versions are the git tags, which are also the
`murraychristopherson/rss_temple_web_app` and `murraychristopherson/rss_temple_home` Docker image tags.

## [Unreleased]
```

**If it exists**, check that `[Unreleased]` covers the user-visible PRs since `$last`, and add any that are
missing.

The section format:

- Subsections in this order: `### Upgrading from <last>`, `### Added`, `### Changed`, `### Fixed`, `### Removed`.
  Leave out the empty ones.
- Start each entry with `Web app:` or `Home:`. Write what a user or operator notices, not the commit subject.
- Put Dependabot bumps together in one entry. Leave out CI, docs, test and agent-tooling changes. Security
  fixes go under `### Fixed`, starting with `Security:`.
- Write upgrade notes for operator steps: new `config.json` keys, home env vars, container user or volume
  changes. Use the names in this repo's code (`rss-temple-home/.eleventy.js`, the `configService` keys). Check
  them against the "Upgrading" notes in `../ansible-collection-rss-temple/CHANGELOG.md`, and tell the user
  about any mismatch. Link to that file (`https://github.com/murrple-1/ansible-collection-rss-temple/blob/main/CHANGELOG.md`),
  and if the notes are still under its `[Unreleased]`, say they come with the next collection release.

Then:

1. Rename `## [Unreleased]` to `## [<version>] - <YYYY-MM-DD>` (today), and add an empty `## [Unreleased]` above
   it.
2. At the bottom, add or update the links, newest first:
   `[Unreleased]: https://github.com/murrple-1/rss_temple_ui/compare/<version>...HEAD` and
   `[<version>]: https://github.com/murrple-1/rss_temple_ui/compare/<last>...<version>`.

Commit with the subject `Release <version>`. **Gate 1:** show the diff and ask before you run
`git push -u origin chore/changelog-<version>` and `gh pr create`. The user merges the PR.

## 4. Gate 2: the tag

After the merge, run `git fetch origin` and use `sha=$(git rev-parse origin/master)`. Check that
`git show $sha:CHANGELOG.md` has `## [<version>]`. Wait until `ci/circleci: test_web_app`, `lint` and
`djlint_web_app` are `success` on `$sha`, and don't go on while they are `pending`. If a codecov status fails,
tell the user, but it doesn't block the release.

Write the notes to `notes.md` in the session's scratchpad directory. They are the section body without its heading:

```sh
git show "$sha:CHANGELOG.md" \
  | awk -v v="<version>" '$0 ~ "^## \\[" v "\\]" {f=1; next} /^## \[/ {f=0} f' > <scratchpad>/notes.md
```

Then show the user this block and wait for an explicit yes:

```
Release <version> of rss_temple_ui
Commit:   <sha> (<subject>), CI: success (test_web_app, lint, djlint_web_app)
Previous: <last>
Publishes: murraychristopherson/rss_temple_web_app:<version>, murraychristopherson/rss_temple_home:<version> (cannot be taken back)
Notes:    <path to notes.md>, <first lines of the notes>
Command:  gh release create <version> --target <sha> --title <version> --notes-file <path>
```

On yes, run that command exactly. A yes to gate 1 does not cover gate 2.

## 5. Verify the publish

The images exist only if Docker Hub says so. Wait for the tag pipeline with Monitor and an until-loop on the
status below, not with repeated sleeps. Then check both images:

```sh
gh api repos/murrple-1/rss_temple_ui/commits/<version>/status \
  --jq '.statuses[] | "\(.context) \(.state)"'     # build_web_app_tag and build_home_tag: success
for img in rss_temple_web_app rss_temple_home; do
  curl -s https://hub.docker.com/v2/repositories/murraychristopherson/$img/tags/<version> \
    | python3 -c 'import json,sys; d=json.load(sys.stdin); print(d.get("name"), d.get("last_updated"))'
done
```

If a build fails, report it with its `target_url` from the status. Do not delete or move the tag.

## 6. Report and hand off

Report the release URL, both image tags and their Docker Hub `last_updated`. Then:

- If the release relies on a backend change (a new endpoint, field or response shape), find that change in
  `../rss_temple/CHANGELOG.md`. If it is under `[Unreleased]` there, tell the user the backend must be released
  before operators deploy this one. Otherwise give the backend version it needs.
- If there are operator steps, check that `../ansible-collection-rss-temple` (`config.json.j2`, the home
  `.env.j2`, `CHANGELOG.md`) already has them, and say what is missing. Do not edit that repo unless asked.

## Common mistakes

| Mistake | Instead |
| --- | --- |
| Tagging while CI is pending or failed, because "tests ran on the PR" | The tag publishes without tests: CI `success` on the exact `$sha` |
| `git tag` and `git push origin <tag>`, then a release | One `gh release create --target <sha>` |
| Release notes only in the GitHub release | The release notes come from `CHANGELOG.md` |
| Bumping `package.json` versions | Don't. The tag is the version |
| Checking only the web app image | Check both images |
