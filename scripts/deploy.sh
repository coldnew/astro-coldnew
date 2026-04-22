#!/usr/bin/env bash

set -euo pipefail

ROOT_DIR="$(cd "$(dirname "$0")/.." && pwd)"
DIST_DIR="$ROOT_DIR/dist"
TARGET_DIR="$ROOT_DIR/ref/coldnew.github.io"
EXPECTED_REMOTE="git@github.com:coldnew/coldnew.github.io.git"

cd "$ROOT_DIR"

echo "Building site..."
npm run build

if [[ ! -d "$DIST_DIR" ]]; then
  echo "Error: dist directory not found after build: $DIST_DIR" >&2
  exit 1
fi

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

echo "Syncing dist to deploy repo (non-destructive)..."
rsync -avr --exclude '.git/' "$DIST_DIR/" "$TARGET_DIR/"

if git -C "$TARGET_DIR" diff --quiet --cached && git -C "$TARGET_DIR" diff --quiet; then
  echo "No deploy changes detected."
  exit 0
fi

echo "Committing deploy changes..."
git -C "$TARGET_DIR" add -A
if git -C "$TARGET_DIR" diff --cached --quiet; then
  echo "No staged changes after sync."
  exit 0
fi

git -C "$TARGET_DIR" commit -m "chore: deploy site"

echo "Pushing to origin master..."
git -C "$TARGET_DIR" push origin master

echo "Deploy complete."
