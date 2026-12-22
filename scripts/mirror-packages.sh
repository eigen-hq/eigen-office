#!/bin/sh
# Mirrors the standalone packages into their own public repositories: packages/mail-labels →
# eigen-hq/mail-labels, packages/mail-parts → eigen-hq/mail-parts. `git subtree split` gives the
# package's own history (the same commits every time), so each push is a fast-forward – never
# forced; a commit made in a mirror itself stops the mirroring there (changes go into this
# repository). Pushes with the pusher's own Git access (the org allows no deploy keys).
#
# From .githooks/pre-push: stdin carries the refs being pushed; it mirrors only when main goes to
# eigen-hq/eigen-office and a package changed in what is pushed. By hand (`sh
# scripts/mirror-packages.sh`): mirrors every package from the local main. Never blocks a push – a
# failed mirror says so, the next push catches up.
set -u
cd "$(git rev-parse --show-toplevel)"
packages='mail-labels mail-parts'

mirror() { # <package> <commit>
  split=$(git subtree split --prefix="packages/$1" "$2" 2>/dev/null) || {
    echo "Mirror: splitting packages/$1 failed" >&2
    return
  }
  # From the hook the secret scan already ran over every commit: no second one per mirror.
  if git push --quiet $verify "git@github.com:eigen-hq/$1.git" "$split:refs/heads/main"; then
    echo "Mirror: eigen-hq/$1 at ${split%"${split#???????}"}"
  else
    echo "Mirror: pushing eigen-hq/$1 failed – it catches up on the next push" >&2
  fi
}

verify=
if [ -t 0 ] || [ "${1:-}" = all ]; then
  for p in $packages; do mirror "$p" main; done
  exit 0
fi

case "${2:-}" in
*eigen-hq/eigen-office*) ;;
*) exit 0 ;;
esac
verify=--no-verify
zero=0000000000000000000000000000000000000000
while read -r _ local_sha remote_ref remote_sha; do
  [ "$remote_ref" = refs/heads/main ] && [ "$local_sha" != "$zero" ] || continue
  for p in $packages; do
    if [ "$remote_sha" = "$zero" ] || ! git cat-file -e "$remote_sha" 2>/dev/null ||
      ! git diff --quiet "$remote_sha" "$local_sha" -- "packages/$p"; then
      mirror "$p" "$local_sha"
    fi
  done
done
exit 0
