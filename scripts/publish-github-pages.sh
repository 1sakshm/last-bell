#!/usr/bin/env bash
set -Eeuo pipefail

OWNER=1sakshm
REPO=last-bell
REPOSITORY="$OWNER/$REPO"
REMOTE="https://github.com/$REPOSITORY.git"
PAGES_URL="https://$OWNER.github.io/$REPO/"
ROOT="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
cd "$ROOT"

for command in gh git node npm curl jq; do
  command -v "$command" >/dev/null || { echo "Missing command: $command" >&2; exit 1; }
done

gh auth status
LOGIN="$(gh api user --jq .login)"
if [[ "${LOGIN,,}" != "$OWNER" ]]; then
  echo "Authenticated as $LOGIN; this script must publish as $OWNER." >&2
  exit 1
fi

# Validate before creating or changing anything on GitHub.
npm ci
npm test
npm run build
npm run verify:build

if ! gh repo view "$REPOSITORY" --json visibility --jq .visibility >/tmp/last-bell-visibility 2>/dev/null; then
  gh repo create "$REPOSITORY" --public --description "A playable 3D browser boxing game built with TypeScript, Three.js, and Vite."
fi
if [[ "$(cat /tmp/last-bell-visibility 2>/dev/null || gh repo view "$REPOSITORY" --json visibility --jq .visibility)" != "PUBLIC" ]]; then
  echo "$REPOSITORY exists but is not public; refusing to change its visibility implicitly." >&2
  exit 1
fi
rm -f /tmp/last-bell-visibility

if [[ ! -d .git ]]; then git init -b main; fi
if [[ "$(git branch --show-current)" != "main" ]]; then
  echo "Run from the main branch in this dedicated project checkout." >&2
  exit 1
fi
if git remote get-url origin >/dev/null 2>&1; then
  ORIGIN="$(git remote get-url origin)"
  if [[ "$ORIGIN" != "$REMOTE" && "$ORIGIN" != "git@github.com:$REPOSITORY.git" ]]; then
    echo "Unexpected origin: $ORIGIN (expected $REMOTE)." >&2
    exit 1
  fi
else
  git remote add origin "$REMOTE"
fi

# Use gh only for these invocations; never persist a credential-helper change.
git_gh() { git -c credential.helper= -c credential.helper='!gh auth git-credential' "$@"; }
REMOTE_SHA="$(git_gh ls-remote origin "refs/heads/main" | awk '{print $1}')"
if [[ -n "$REMOTE_SHA" ]]; then
  git rev-parse --verify HEAD >/dev/null 2>&1 || { echo "Remote main is not empty; refusing to overwrite it." >&2; exit 1; }
  git_gh fetch origin main
  git merge-base --is-ancestor origin/main HEAD || { echo "Remote main has diverged; reconcile it without force-pushing." >&2; exit 1; }
fi

git add -A
git ls-files --error-unmatch CREDITS.md public/CREDITS.md public/assets/manifest.json >/dev/null
if ! git diff --cached --quiet; then
  GIT_NAME="$(gh api user --jq '.name // .login')"
  GIT_ID="$(gh api user --jq .id)"
  git -c user.name="$GIT_NAME" -c user.email="$GIT_ID+$LOGIN@users.noreply.github.com" commit -m "Publish Last Bell browser boxing game"
fi

PAGES="$(gh api "repos/$REPOSITORY/pages" 2>/dev/null || true)"
if [[ -z "$PAGES" ]]; then
  gh api --method POST "repos/$REPOSITORY/pages" -f build_type=workflow >/dev/null
elif [[ "$(jq -r .build_type <<<"$PAGES" 2>/dev/null || true)" != "workflow" ]]; then
  gh api --method PUT "repos/$REPOSITORY/pages" -f build_type=workflow >/dev/null
fi

git_gh push -u origin main
SHA="$(git rev-parse HEAD)"
RUN_ID=""
for _ in {1..30}; do
  RUN_ID="$(gh run list --repo "$REPOSITORY" --workflow=deploy-pages.yml --branch main --limit 20 --json databaseId,headSha --jq ".[] | select(.headSha == \"$SHA\") | .databaseId" | head -1)"
  [[ -n "$RUN_ID" ]] && break
  sleep 2
done
if [[ -z "$RUN_ID" ]]; then
  gh workflow run deploy-pages.yml --repo "$REPOSITORY" --ref main
  for _ in {1..30}; do
    RUN_ID="$(gh run list --repo "$REPOSITORY" --workflow=deploy-pages.yml --branch main --limit 20 --json databaseId,headSha --jq ".[] | select(.headSha == \"$SHA\") | .databaseId" | head -1)"
    [[ -n "$RUN_ID" ]] && break
    sleep 2
  done
fi
[[ -n "$RUN_ID" ]] || { echo "No Pages workflow run appeared for $SHA." >&2; exit 1; }
CONCLUSION="$(gh run view "$RUN_ID" --repo "$REPOSITORY" --json conclusion --jq .conclusion)"
if [[ "$CONCLUSION" == "failure" || "$CONCLUSION" == "cancelled" || "$CONCLUSION" == "timed_out" ]]; then
  gh run rerun "$RUN_ID" --repo "$REPOSITORY"
fi
gh run watch "$RUN_ID" --repo "$REPOSITORY" --exit-status

for attempt in {1..60}; do
  curl -fsSL "$PAGES_URL" | grep -q 'id="app"' && break
  [[ "$attempt" == 60 ]] && { echo "Live game did not become available at $PAGES_URL" >&2; exit 1; }
  sleep 10
done
export CHROME_BIN="${CHROME_BIN:-$(command -v google-chrome || command -v chromium || command -v chromium-browser || true)}"
node scripts/verify-live.mjs "$PAGES_URL"
printf '\nRepository: https://github.com/%s\nLive game: %s\n' "$REPOSITORY" "$PAGES_URL"
