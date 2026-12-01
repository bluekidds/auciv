#!/usr/bin/env bash
# Publish web/ (without the dev pages) to the gh-pages branch of bluekidds/auciv.
# Usage: scripts/deploy_pages.sh   (run from anywhere; needs push access to the repo)
set -euo pipefail
ROOT="$(cd "$(dirname "$0")/.." && pwd)"
REMOTE="${REMOTE:-https://github.com/bluekidds/auciv}"
OUT="$(mktemp -d)"
cp -r "$ROOT/web/." "$OUT/"
rm -rf "$OUT/dev"
touch "$OUT/.nojekyll"
REV="$(git -C "$ROOT" rev-parse --short HEAD)"
git -C "$OUT" init -q -b gh-pages
git -C "$OUT" add -A
git -C "$OUT" -c user.name="auciv deploy" -c user.email="noreply@anthropic.com" commit -qm "Deploy auciv $REV"
git -C "$OUT" push -q -f "$REMOTE" gh-pages
rm -rf "$OUT"
echo "deployed $REV to gh-pages"
