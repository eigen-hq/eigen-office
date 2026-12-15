#!/usr/bin/env bash
# Smoke test of the built container image, run by CI before anything is published
# (.github/workflows/ci.yml) and usable by hand:
#
#   docker build -t slider:local . && scripts/smoke-image.sh slider:local
#
# Starts the image the way docs/self-hosting.md does (production, nothing but OFFICE_URL) and
# checks what only shows up at runtime: the API answers /api/health, the built web app is served,
# tini is PID 1, @napi-rs/canvas loads, the sample deck goes through the server Chrome (slides and
# a document drawn, on Bun, as user `bun`; scripts/smoke-render.ts), and `docker stop` shuts down
# cleanly (exit code 0).
#
# SMOKE_PLATFORM=linux/arm64 runs an image of another platform (CI: under QEMU); SMOKE_WAIT
# raises the 90 s start budget for that.
set -euo pipefail

image=${1:?usage: scripts/smoke-image.sh <image> [host port]}
port=${2:-18787}
wait_seconds=${SMOKE_WAIT:-90}
platform=${SMOKE_PLATFORM:+--platform=${SMOKE_PLATFORM}}
root=$(cd "$(dirname "$0")/.." && pwd)
name="slider-smoke-$$"
base="http://127.0.0.1:${port}"

fail() {
  echo "smoke test failed: $*" >&2
  docker logs "$name" >&2 || true
  exit 1
}
trap 'docker rm -f "$name" >/dev/null 2>&1 || true' EXIT

# Whether the container log has a line matching $1. grep reads the whole log (no -q): with
# pipefail, an early exit would fail the pipeline once `docker logs` gets SIGPIPE.
log_has() {
  docker logs "$name" 2>&1 | grep -- "$1" >/dev/null
}

# shellcheck disable=SC2086 # empty without SMOKE_PLATFORM
docker run -d $platform --name "$name" -p "127.0.0.1:${port}:8787" \
  -e NODE_ENV=production -e OFFICE_URL="http://localhost:${port}" \
  "$image" >/dev/null

echo "Waiting for ${base}/api/health …"
healthy=false
for _ in $(seq 1 "$wait_seconds"); do
  if [ "$(docker inspect -f '{{.State.Running}}' "$name")" != true ]; then
    fail "the container exited during start"
  fi
  if curl -fsS "${base}/api/health" 2>/dev/null | grep -q '"ok":true'; then
    healthy=true
    break
  fi
  sleep 1
done
[ "$healthy" = true ] || fail "/api/health did not answer {\"ok\":true} within ${wait_seconds} s"
echo "ok   /api/health"

curl -fsS "${base}/" | grep -q '<div id="root">' || fail "/ does not serve the web app's index.html"
curl -fsS "${base}/login" | grep -q '<div id="root">' || fail "SPA fallback for /login"
echo "ok   web app (index.html, SPA fallback)"

[ "$(docker exec "$name" cat /proc/1/comm)" = tini ] || fail "PID 1 is not tini"
echo "ok   tini is PID 1"

docker exec -w /app/apps/api "$name" bun -e \
  "import('@napi-rs/canvas').then((c) => { c.createCanvas(1, 1); }, (e) => { console.error(e); process.exit(1); })" ||
  fail "@napi-rs/canvas does not load"
echo "ok   @napi-rs/canvas"

# The sample deck is not part of the image (.dockerignore), so it is copied in with the script.
docker cp "${root}/e2e/fixtures/slider-demo.odp" "${name}:/tmp/smoke-deck.odp"

# The server Chrome (what draws slides and documents): the deck drawn by the render bundle, a text
# document printed as Writer prints it (scripts/smoke-render.ts).
docker cp "${root}/scripts/smoke-render.ts" "${name}:/tmp/smoke-render.ts"
rendered=$(docker exec -w /app/apps/api "$name" bun /tmp/smoke-render.ts /tmp/smoke-deck.odp) ||
  fail "the server Chrome did not draw the sample deck and a document"
echo "ok   server Chrome: ${rendered##*$'\n'}"

docker stop -t 20 "$name" >/dev/null
code=$(docker inspect -f '{{.State.ExitCode}}' "$name")
[ "$code" = 0 ] || fail "docker stop ended with exit code ${code}, not 0"
echo "ok   clean shutdown"

echo "Smoke test of ${image} passed."
