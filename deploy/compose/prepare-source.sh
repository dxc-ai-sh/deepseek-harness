#!/bin/sh
set -eu
umask 077
[ "$#" -eq 1 ] || { echo "Usage: prepare-source.sh ABSENT_OUTPUT_DIRECTORY" >&2; exit 2; }
case "$1" in /*) ;; *) echo "Use an absolute output path" >&2; exit 2;; esac
repo=$(git -C "$(dirname "$0")" rev-parse --show-toplevel)
[ ! -e "$1" ] || { echo "Output already exists" >&2; exit 2; }
mkdir -m 700 "$1"
# Only Git-tracked committed contents, never dirty/untracked files, the Git
# index/config, credentials in the home directory, or external plugin inputs.
git -C "$repo" archive --format=tar HEAD > "$1.snapshot.tar"
tar -xf "$1.snapshot.tar" -C "$1"
rm "$1.snapshot.tar"
git -C "$repo" rev-parse HEAD
