#!/usr/bin/env bash
# Starts the release that GitHub Actions has just copied to this server, together with deploy/.env
# (.github/workflows/deploy.yml): pulls Slider's image – the release's, built by CI, named by
# OFFICE_IMAGE in deploy/.env; without it Slider is built here –, restarts the Compose stack
# (deploy/.env decides which files, e.g. with the website – which deploys on its own), waits until
# Slider reports healthy and drops old images.
# Migrations run on Slider's start. Installs Docker first on a fresh server.
#
# By hand, as root, with a copy of the repository in /opt/slider and deploy/.env filled in:
#
#   /opt/slider/deploy/deploy.sh
#
# A private image: GHCR_USER set and a token that may read it on stdin (the workflow passes its
# own). It is used for this one pull and kept nowhere on the server.
set -euo pipefail

token=
if [[ -n ${GHCR_USER:-} ]]; then
  IFS= read -r token || true
fi

# One deploy at a time on this server, Slider's or the website's (deploy-website.sh: same lock).
exec 9>/var/lock/slider-deploy.lock
flock 9

cd "$(dirname "$0")"
if [[ ! -f .env ]]; then
  echo "deploy/.env is missing (the workflow writes it from the DEPLOY_ENV secret)" >&2
  exit 1
fi

command -v docker >/dev/null || curl -fsSL https://get.docker.com | sh

# Spam filter (COMPOSE_PROFILES with spam): Slider and Rspamd share a controller password made once
# on this server, outside the copied release – nothing to set. A line in deploy/.env wins.
profiles=$(sed -n 's/^COMPOSE_PROFILES=//p' .env | tail -n 1 | tr -d "\"' \t")
if [[ ",$profiles," == *,spam,* ]]; then
  secret=/var/lib/slider/rspamd-password
  if [[ ! -s $secret ]]; then
    install -d -m 700 /var/lib/slider
    (umask 077 && head -c 24 /dev/urandom | od -An -tx1 | tr -d ' \n' >"$secret")
  fi
  # An empty line (copied from .env.example) counts as none.
  sed -i -E "/^RSPAMD_(URL|PASSWORD)=[\"']{0,2}\$/d" .env
  grep -q '^RSPAMD_URL=' .env || echo 'RSPAMD_URL=http://rspamd:11333' >>.env
  grep -q '^RSPAMD_PASSWORD=' .env || echo "RSPAMD_PASSWORD=$(cat "$secret")" >>.env
fi

echo "→ building and starting"
docker compose pull --quiet postgres caddy
image=$(sed -n -E 's/^(OFFICE|SLIDER)_IMAGE=//p' .env | tail -n 1 | tr -d "\"' \t") # SLIDER_: up to 0.1.3
if [[ -n $image ]]; then
  # The release's image from CI (release.yml): nothing of Slider is built on this server, so no
  # build cache grows here with each release.
  if [[ -n $token ]]; then
    # A login of its own for this pull, gone afterwards: no credential stays in /root/.docker.
    registry_config=$(mktemp -d)
    trap 'rm -rf "$registry_config"' EXIT
    printf '%s\n' "$token" |
      DOCKER_CONFIG=$registry_config docker login "${image%%/*}" -u "$GHCR_USER" --password-stdin >/dev/null
    DOCKER_CONFIG=$registry_config docker pull --quiet "$image" >/dev/null
    rm -rf "$registry_config"
  else
    docker pull --quiet "$image" >/dev/null
  fi
else
  docker compose build slider
fi
# The product website lives in its own repository (eigen-hq/eigen-website) and ships on its own
# (its deploy/deploy-website.sh): a Slider release leaves the running site alone. Its image is
# never built here – without one, deploy the website first.
# Services read first: piping compose into `grep -q` fails at random under pipefail.
services=$(docker compose config --services)
if grep -qx website <<<"$services" &&
  ! docker image inspect slider-website:local >/dev/null 2>&1; then
  echo "the website is enabled but slider-website:local is missing: deploy eigen-website first" >&2
  exit 1
fi
# The same for the personal page at /me (repository Root-Bert/bertro-web, its own deploy.sh).
if grep -qx bertro-web <<<"$services" &&
  ! docker image inspect bertro-web:local >/dev/null 2>&1; then
  echo "the website is enabled but bertro-web:local is missing: deploy bertro-web first" >&2
  exit 1
fi
# Speech to text on this server (COMPOSE_PROFILES=stt in deploy/.env): its image holds the model,
# so it is built once and kept – `up --no-build` below would fail without it.
if grep -qx stt <<<"$services" && ! docker image inspect slider-stt:local >/dev/null 2>&1; then
  docker compose build stt
fi
# Spam filter: its resolver's image is small and built each time (cached), as Rspamd needs it.
if grep -qx rspamd-dns <<<"$services"; then
  docker compose build rspamd-dns
fi
docker compose up -d --no-build --remove-orphans

echo "→ waiting for Slider"
id=$(docker compose ps -q slider)
status=
for _ in $(seq 60); do
  status=$(docker inspect -f '{{.State.Health.Status}}' "$id")
  [[ $status == healthy ]] && break
  sleep 5
done
if [[ $status != healthy ]]; then
  # No logs here: they end up in the Actions log, and before the first admin they carry the
  # setup token.
  echo "Slider is not healthy after 5 minutes ($status): see 'docker compose logs slider' on the server" >&2
  exit 1
fi

# A pulled release keeps its tag, so `image prune` would never drop it: every other tag of its
# image goes (about 2 GB each), and slider:local, built here before the image came from CI.
if [[ -n $image ]]; then
  old=$(docker images --format '{{.Repository}}:{{.Tag}}' "${image%:*}" | grep -vxF -e "$image" -e "${image%:*}:<none>" || true)
  if [[ -n $old ]]; then
    xargs docker rmi >/dev/null <<<"$old" || true
  fi
  docker rmi slider:local >/dev/null 2>&1 || true
fi
docker image prune -f >/dev/null
# What still builds here (speech to text once, the spam filter's resolver, Slider without
# OFFICE_IMAGE) leaves its layers in the build cache, which nothing else drops (46 GB on a 75 GB
# disk once). Cache used in the last day stays, so the next build stays quick.
docker builder prune -f --filter until=24h >/dev/null
echo "✓ live"
