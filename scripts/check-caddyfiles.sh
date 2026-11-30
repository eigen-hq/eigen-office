#!/usr/bin/env bash
# Checks that Caddy accepts the shipped Caddyfiles, run by CI (.github/workflows/ci.yml) and
# usable by hand:
#
#   scripts/check-caddyfiles.sh
#
# `caddy adapt --validate` parses each file and provisions its modules (directives, CIDR ranges,
# placeholders), as `docker compose up` would – a mistake would otherwise first show up on the
# owner's server as a Caddy crash loop without HTTPS. Covered:
#   deploy/Caddyfile        with its (empty) sites directory, and with the product website's rules
#                           (website.caddy of eigen-website, mounted by docker-compose.website.yml)
#                           when that checkout is found: WEBSITE_DIR, or ../eigen-website next to
#                           this repository
#   deploy/proxy/Caddyfile  with the templates of deploy/proxy/examples
# each without Cloudflare (TRUSTED_PROXIES empty, the default) and with the Cloudflare list of
# deploy/.env.example.
#
# Runs the caddy:2 image of deploy/docker-compose.yml; CADDY=/path/to/caddy uses a local binary
# instead (the files are then copied with the import path pointed at the copied sites).
set -euo pipefail

root=$(cd "$(dirname "$0")/.." && pwd)
website_dir=${WEBSITE_DIR:-${root}/../eigen-website}
website=
[ ! -d "${website_dir}/deploy/website" ] || website=$(cd "${website_dir}/deploy/website" && pwd)
image=caddy:2
cloudflare=$(sed -n 's/^# TRUSTED_PROXIES=//p' "${root}/deploy/.env.example")
[ -n "$cloudflare" ] || {
  echo "no Cloudflare TRUSTED_PROXIES line in deploy/.env.example" >&2
  exit 1
}

# adapt <Caddyfile> <sites dir> <TRUSTED_PROXIES> [website dir]
adapt() {
  local config=$1 sites=$2 trusted=$3 website=${4:-}
  local env=(OFFICE_DOMAIN=slider.example.com WEBSITE_DOMAIN=example.com "TRUSTED_PROXIES=${trusted}")
  if [ -n "${CADDY:-}" ]; then
    local tmp
    tmp=$(mktemp -d)
    mkdir "${tmp}/sites" "${tmp}/website"
    find "$sites" -maxdepth 1 -name '*.caddy' -exec cp {} "${tmp}/sites/" \;
    [ -z "$website" ] || find "$website" -maxdepth 1 -name '*.caddy' -exec cp {} "${tmp}/website/" \;
    sed -e "s|/etc/caddy/sites/|${tmp}/sites/|" -e "s|/etc/caddy/website/|${tmp}/website/|" \
      "$config" >"${tmp}/Caddyfile"
    env "${env[@]}" "$CADDY" adapt --validate --adapter caddyfile --config "${tmp}/Caddyfile" >/dev/null
    rm -rf "$tmp"
  else
    local mounts=(-v "${config}:/etc/caddy/Caddyfile:ro" -v "${sites}:/etc/caddy/sites:ro")
    [ -z "$website" ] || mounts+=(-v "${website}:/etc/caddy/website:ro")
    docker run --rm \
      -e "${env[0]}" -e "${env[1]}" -e "${env[2]}" \
      "${mounts[@]}" \
      "$image" caddy adapt --validate --adapter caddyfile --config /etc/caddy/Caddyfile >/dev/null
  fi
}

for trusted in "" "$cloudflare"; do
  label=${trusted:+Cloudflare}
  label=${label:-no proxy trusted}
  adapt "${root}/deploy/Caddyfile" "${root}/deploy/sites" "$trusted"
  echo "ok   deploy/Caddyfile (${label})"
  if [ -n "$website" ]; then
    adapt "${root}/deploy/Caddyfile" "${root}/deploy/sites" "$trusted" "$website"
    echo "ok   deploy/Caddyfile + eigen-website's website.caddy (${label})"
  fi
  adapt "${root}/deploy/proxy/Caddyfile" "${root}/deploy/proxy/examples" "$trusted"
  echo "ok   deploy/proxy/Caddyfile + examples/*.caddy (${label})"
done

[ -n "$website" ] || echo "skip the website's rules: no eigen-website checkout at ${website_dir}"
