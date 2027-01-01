#!/bin/sh
# Makes monkeybar@aroice.in.shell-extension.zip, the file for extensions.gnome.org and for releases.
set -e
cd "$(dirname "$0")/.."
gnome-extensions pack --force \
    --extra-source=helpers \
    --extra-source=icons \
    --extra-source=LICENSE \
    .
