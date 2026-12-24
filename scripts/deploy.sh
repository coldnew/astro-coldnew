#!/usr/bin/env bash

set -euo pipefail

ROOT_DIR="$(cd "$(dirname "$0")/.." && pwd)"
DIST_DIR="$ROOT_DIR/dist"
TARGET_DIR="$ROOT_DIR/ref/coldnew.github.io"
EXPECTED_REMOTE="git@github.com:coldnew/coldnew.github.io.git"

cd "$ROOT_DIR"
export PATH="$ROOT_DIR/node_modules/.bin:$PATH"
# Playwright's Firefox cannot start on this Mac (macOS 27.4 blocks its content
# process). GitHub CI still runs verify:release in Firefox; set TEST_BROWSER to override.
export TEST_BROWSER="${TEST_BROWSER:-chromium}"

# `::step::<command>` lines start a step in the notes server's deploy view.
step() { echo "::step::$*"; }

# Run a package.json script's `&&` parts as separate steps, so the script in
# package.json stays the one definition of what a build or check is.
run_script() {
  local part
  local parts
  parts="$(node -e 'const s = require("./package.json").scripts[process.argv[1]]; if (!s) process.exit(1); for (const p of s.split(" && ")) console.log(p.trim())' "$1")" ||
    { echo "Error: package.json has no $1 script" >&2; exit 1; }
  while IFS= read -r part; do
    [[ -n "$part" ]] || continue
    step "$part"
    bash -c "$part"
  done <<< "$parts"
}

step "preflight"

# Only the real workspace and publications may go to the public site. Test
# and verification servers point these at temporary directories.
for var in WORKSPACE_DIR PUBLICATION_DIR GENERATED_CONTENT_DIR BLOG_OUT_DIR; do
  value="${!var:-}"
  [[ -z "$value" ]] && continue
  case "$var:$(cd "$value" 2>/dev/null && pwd -P)" in
    "WORKSPACE_DIR:$(pwd -P)/workspace" | "PUBLICATION_DIR:$(pwd -P)/workspace/publications/blog" | \
      "GENERATED_CONTENT_DIR:$(pwd -P)/.generated/content" | "BLOG_OUT_DIR:$(pwd -P)/dist") ;;
    *) echo "Error: refusing to deploy with $var=$value (not the real site content)" >&2; exit 1 ;;
  esac
done

for tool in rg rsync npm git node; do
  command -v "$tool" >/dev/null || { echo "Error: $tool not found in PATH" >&2; exit 1; }
done

echo "Building site..."
run_script build
run_script verify:release

if [[ ! -d "$DIST_DIR" ]]; then
  echo "Error: dist directory not found after build: $DIST_DIR" >&2
  exit 1
fi

# Ensure GitHub Pages serves underscore-prefixed paths like /_astro.
touch "$DIST_DIR/.nojekyll"

if [[ ! -d "$TARGET_DIR/.git" ]]; then
  echo "Error: target git worktree not found: $TARGET_DIR" >&2
  exit 1
fi

actual_remote="$(git -C "$TARGET_DIR" remote get-url origin)"
if [[ "$actual_remote" != "$EXPECTED_REMOTE" ]]; then
  echo "Error: unexpected origin remote in $TARGET_DIR" >&2
  echo "Expected: $EXPECTED_REMOTE" >&2
  echo "Actual:   $actual_remote" >&2
  exit 1
fi

step "rsync dist/ -> ref/coldnew.github.io/"
echo "Syncing exact static output to deploy repo..."
if [[ -n "$(git -C "$TARGET_DIR" status --porcelain)" ]]; then
  echo "Error: deploy checkout has local changes; preserve them before deploying." >&2
  exit 1
fi
rsync -avr --delete --exclude '.git/' "$DIST_DIR/" "$TARGET_DIR/"

step "check deployed _astro assets"
echo "Verifying referenced _astro assets exist after sync..."
referenced_assets_file="$(mktemp)"
rg --no-filename --only-matching "/_astro/[^\"' ]+\\.js" "$DIST_DIR" --glob '*.html' \
  | sort -u > "$referenced_assets_file" || true

while IFS= read -r asset; do
  rel_asset="${asset#/}"
  if [[ ! -f "$TARGET_DIR/$rel_asset" ]]; then
    echo "Error: missing deployed asset: $TARGET_DIR/$rel_asset" >&2
    rm -f "$referenced_assets_file"
    exit 1
  fi
done < "$referenced_assets_file"
rm -f "$referenced_assets_file"

step "git commit (deploy repo)"
echo "Committing deploy changes..."
# A case-insensitive checkout can conceal path changes from git status/add.
# Stage exact artifact paths and verify the Git tree before committing.
node scripts/publish/stage-static-output.mjs "$DIST_DIR" "$TARGET_DIR"
if git -C "$TARGET_DIR" diff --cached --quiet; then
  echo "No staged changes after sync."
  exit 0
fi

# The commit that was built (from build-info), not HEAD now: HEAD may move during a long build.
read -r source_commit_full source_dirty source_deploy_id < <(node -e 'const i = require(process.argv[1]); console.log(i.commit || "unknown", i.dirty === false ? "false" : "true", i.deployId || "-")' "$DIST_DIR/build-info.json")
source_commit_short="${source_commit_full:0:7}"
source_subject="$(git -C "$ROOT_DIR" log -1 --pretty=%s "$source_commit_full" 2>/dev/null || echo unknown)"
deployed_at="$(date -u +"%Y-%m-%dT%H:%M:%SZ")"

# The rebuilt index contains only the artifact and explicit compatibility URLs.

git -C "$TARGET_DIR" commit \
  -m "chore: deploy site (${source_commit_short})" \
  -m "Deployed-At: ${deployed_at}" \
  -m "Source-Commit: ${source_commit_full}" \
  -m "Source-Dirty: ${source_dirty}" \
  -m "Deploy-Id: ${source_deploy_id}" \
  -m "Source-Subject: ${source_subject}"

step "git push origin master"
echo "Pushing to origin master..."
git -C "$TARGET_DIR" push origin master

echo "Deploy complete."

# Tell IndexNow engines (Bing and others) which pages this deploy changed,
# once GitHub Pages serves them. A failure never fails the deploy.
if [[ "${INDEXNOW:-1}" != "0" ]]; then
  step "node scripts/publish/indexnow.mjs --submit"
  echo "Notifying IndexNow of changed pages..."
  node scripts/publish/indexnow.mjs --deploy "$TARGET_DIR" --submit ||
    echo "Warning: IndexNow submission failed; resubmit with: node scripts/publish/indexnow.mjs --deploy \"$TARGET_DIR\" --submit" >&2
fi
