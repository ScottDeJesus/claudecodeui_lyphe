#!/usr/bin/env bash
# Renders the USER unit templates in deploy/systemd/user/ for THIS checkout and THIS user into
# ~/.config/systemd/user/ and reloads the user manager. No sudo: these units run as the user who installs them.
#   deploy/systemd/install-user.sh cloudcli-lean.service [more units…]
#   systemctl --user enable --now cloudcli-lean
# The templates carry __REPO__ and __HOME__; nothing in them names a machine.
# (install.sh, beside this file, installs the system units and does need sudo.)
set -euo pipefail
here="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
repo="$(cd "$here/../.." && pwd)"

if [ "$(id -u)" -eq 0 ]; then
  echo "run this as the app's own user, not as root: a user unit belongs to the user who installs it" >&2
  exit 2
fi
if [ "$#" -eq 0 ]; then
  echo "usage: deploy/systemd/install-user.sh <unit file> [more units…]" >&2
  exit 2
fi
for value in "$repo" "$HOME"; do
  case "$value" in
    *[\ \|\&\\]*) echo "cannot render \"$value\": a space, |, & or \\ in it would corrupt the unit" >&2; exit 2 ;;
  esac
done
# Every name is checked BEFORE the first write, so a typo cannot leave half a set installed.
for unit in "$@"; do
  [ -f "$here/user/$unit" ] || { echo "no such user unit template: $here/user/$unit" >&2; exit 2; }
done

target="$HOME/.config/systemd/user"
mkdir -p "$target"
for unit in "$@"; do
  sed -e "s|__REPO__|$repo|g" -e "s|__HOME__|$HOME|g" "$here/user/$unit" > "$target/$unit"
  echo "installed $target/$unit"
done
systemctl --user daemon-reload