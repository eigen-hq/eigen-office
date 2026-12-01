#!/usr/bin/env bash
# Installs the server Chrome (Chrome for Testing headless shell) for development, at the version the
# Docker image pins (`ARG RENDER_CHROME_VERSION` in the Dockerfile – the one place it is written):
#
#   scripts/render-chrome.sh            # → ~/.cache/eigen-office/chrome-headless-shell/<version>
#
# and points `current` at it, where the API looks when RENDER_CHROME_PATH is unset
# (apps/api/src/render/chrome.ts). Raise the Dockerfile's version with each stable release and run
# this again. The version decides how text breaks (docs/phase0-report.md), not the build.
set -euo pipefail

root=$(cd "$(dirname "$0")/.." && pwd)
version=$(sed -n 's/^ARG RENDER_CHROME_VERSION=//p' "$root/Dockerfile")
[ -n "$version" ] || { echo "no ARG RENDER_CHROME_VERSION in the Dockerfile" >&2; exit 1; }

case "$(uname -s)-$(uname -m)" in
  Darwin-arm64) platform=mac-arm64 ;;
  Darwin-x86_64) platform=mac-x64 ;;
  Linux-x86_64) platform=linux64 ;;
  Linux-aarch64 | Linux-arm64) platform=linux-arm64 ;;
  *) echo "no Chrome for Testing build for $(uname -s) $(uname -m)" >&2; exit 1 ;;
esac

base=${XDG_CACHE_HOME:-$HOME/.cache}/eigen-office/chrome-headless-shell
target="$base/$version"
binary="$target/chrome-headless-shell-$platform/chrome-headless-shell"
if [ ! -x "$binary" ]; then
  tmp=$(mktemp -d)
  trap 'rm -rf "$tmp"' EXIT
  url="https://storage.googleapis.com/chrome-for-testing-public/$version/$platform/chrome-headless-shell-$platform.zip"
  echo "Downloading $url"
  curl -fsSL "$url" -o "$tmp/shell.zip"
  mkdir -p "$tmp/out"
  unzip -q "$tmp/shell.zip" -d "$tmp/out"
  mkdir -p "$base"
  rm -rf "$target"
  mv "$tmp/out" "$target"
  # A downloaded app is quarantined on macOS; the shell would not start.
  if [ "$(uname -s)" = Darwin ]; then xattr -dr com.apple.quarantine "$target" 2>/dev/null || true; fi
fi
ln -sfn "$version/chrome-headless-shell-$platform" "$base/current"
"$binary" --version
echo "Server Chrome: $base/current/chrome-headless-shell"
