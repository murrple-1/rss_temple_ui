#!/bin/sh
# Lint the given HTML templates with djLint. The pre-commit hook (lint-staged)
# runs this on the staged templates: see `.lintstagedrc` in the repo root.
#
# djLint is a Python tool, so it may not be installed. Then this only warns,
# and the commit goes ahead: CI lints the templates as well.

app_dir="$(cd "$(dirname "$0")/.." && pwd)"

if ! command -v djlint >/dev/null 2>&1; then
  echo "djlint not found: the templates were not linted." >&2
  echo "Install it with: pip install -r rss-temple-web-app/requirements-dev.txt" >&2
  exit 0
fi

exec djlint --configuration "$app_dir/.djlintrc" --lint "$@"
