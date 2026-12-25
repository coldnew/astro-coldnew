#!/bin/sh
# Get or renew the Let's Encrypt certificate for the Tailscale-only notes host via DuckDNS DNS-01.
# Needs DUCKDNS_TOKEN in .env (git-ignored). Safe to run daily: lego only renews within 30 days of expiry.
set -eu
cd "$(dirname "$0")/.."
DOMAIN="${NOTES_DOMAIN:-coldnew.duckdns.org}"
DIR="${NOTES_TLS_DIR:-$HOME/Library/Application Support/blog-notes/lego}"
DUCKDNS_TOKEN="$(sed -n 's/^DUCKDNS_TOKEN=//p' .env | tr -d '"'"'"' ')"
[ -n "$DUCKDNS_TOKEN" ] || { echo "DUCKDNS_TOKEN missing in .env" >&2; exit 1; }
export DUCKDNS_TOKEN
mkdir -p "$DIR" && chmod 700 "$DIR"
lego run --path "$DIR" --accept-tos --dns duckdns -d "$DOMAIN" --renew-days 30
echo "cert: $DIR/certificates/$DOMAIN.crt"
echo "key:  $DIR/certificates/$DOMAIN.key"
