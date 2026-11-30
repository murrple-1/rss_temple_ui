#!/usr/bin/env bash
# Create (or reset) a verified login on the local dev backend, for agents and browser tests.
#
# Reads AGENT_EMAIL and AGENT_PASSWORD from .env.agent if it exists; otherwise generates them and writes
# .env.agent (git-ignored). Then makes sure the backend has that user, with that password and a verified
# primary email address, and marks it onboarded so the welcome modal does not open. Safe to run again at any
# time.
#
# Needs the backend dev stack running (see ../../rss_temple/AGENTS.md). Set BACKEND_DIR if the backend is not
# checked out at ../../rss_temple.
set -euo pipefail

cd "$(dirname "$0")/.."

env_file=.env.agent
backend_dir="${BACKEND_DIR:-../../rss_temple}"

if [[ -f "$env_file" ]]; then
  # shellcheck disable=SC1090
  source "$env_file"
fi

AGENT_EMAIL="${AGENT_EMAIL:-agent@localhost.test}"
if [[ -z "${AGENT_PASSWORD:-}" ]]; then
  AGENT_PASSWORD="$(head -c 18 /dev/urandom | base64 | tr -d '/+=')"
fi
APP_URL="${APP_URL:-http://localhost:4200}"

cat > "$env_file" <<EOF
# Dev-only login for the local backend. Written by tools/dev-agent-user.sh. Git-ignored.
AGENT_EMAIL=$AGENT_EMAIL
AGENT_PASSWORD=$AGENT_PASSWORD
APP_URL=$APP_URL
EOF

(
  cd "$backend_dir"
  docker compose -f docker-compose.yml -f docker-compose.override.dev.yml exec -T \
    -e AGENT_EMAIL="$AGENT_EMAIL" -e AGENT_PASSWORD="$AGENT_PASSWORD" \
    rss_temple python manage.py shell -c '
import os
from allauth.account.models import EmailAddress
from api.models import User

email = os.environ["AGENT_EMAIL"]
user = User.objects.filter(email__iexact=email).first()
if user is None:
    user = User.objects.create_user(email, os.environ["AGENT_PASSWORD"])
    print(f"Created user {email}")
else:
    user.set_password(os.environ["AGENT_PASSWORD"])
    user.is_active = True
    print(f"Reset password for user {email}")
# Skip the first-login onboarding modal (main.component.ts), which covers the page.
user.attributes = {**(user.attributes or {}), "onboarded": True}
user.save()
EmailAddress.objects.update_or_create(
    user=user, email=user.email, defaults={"verified": True, "primary": True}
)
'
)

echo "Credentials are in $(pwd)/$env_file"
