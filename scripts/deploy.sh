#!/usr/bin/env bash

set -euo pipefail

ROOT_DIR="$(cd "$(dirname "$0")/.." && pwd)"
DIST_DIR="$ROOT_DIR/dist"
TARGET_DIR="$ROOT_DIR/ref/coldnew.github.io"
EXPECTED_REMOTE="git@github.com:coldnew/coldnew.github.io.git"

cd "$ROOT_DIR"

echo "Building site..."
npm run build
npm run verify:release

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

echo "Syncing exact static output to deploy repo..."
rsync -avr --delete --exclude '.git/' "$DIST_DIR/" "$TARGET_DIR/"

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

if [[ -z "$(git -C "$TARGET_DIR" status --porcelain)" ]]; then
  echo "No deploy changes detected."
  exit 0
fi

echo "Committing deploy changes..."
git -C "$TARGET_DIR" add -A
if git -C "$TARGET_DIR" diff --cached --quiet; then
  echo "No staged changes after sync."
  exit 0
fi

source_commit_full="$(git -C "$ROOT_DIR" rev-parse HEAD)"
source_commit_short="$(git -C "$ROOT_DIR" rev-parse --short HEAD)"
source_subject="$(git -C "$ROOT_DIR" log -1 --pretty=%s)"
deployed_at="$(date -u +"%Y-%m-%dT%H:%M:%SZ")"

# Remove unpublished sections if they exist in the deploy repo.
git -C "$TARGET_DIR" rm -rf --ignore-unmatch "drafts" "frameworks" "fumadocs"

git -C "$TARGET_DIR" commit \
  -m "chore: deploy site (${source_commit_short})" \
  -m "Deployed-At: ${deployed_at}" \
  -m "Source-Commit: ${source_commit_full}" \
  -m "Source-Subject: ${source_subject}"

echo "Pushing to origin master..."
git -C "$TARGET_DIR" push origin master

echo "Deploy complete."
