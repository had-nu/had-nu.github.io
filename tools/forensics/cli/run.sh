#!/bin/sh
# Usage: sh run.sh /absolute/path/to/evidence /absolute/path/to/output
set -eu
[ "$#" -eq 2 ] || { echo 'Usage: sh run.sh EVIDENCE_DIR OUTPUT_DIR' >&2; exit 2; }
[ -d "$1" ] && [ -d "$2" ] || { echo 'Both directories must already exist.' >&2; exit 2; }
input=$(cd "$1" && pwd -P)
output=$(cd "$2" && pwd -P)
case "$input,$output" in *,*,*) echo 'Paths must not contain commas.' >&2; exit 2;; esac
[ "$input" != / ] && [ "$output" != / ] || { echo 'Do not mount the host root.' >&2; exit 2; }
case "$input/" in "$output/"*) echo 'Evidence and output must be separate, non-nested directories.' >&2; exit 2;; esac
case "$output/" in "$input/"*) echo 'Evidence and output must be separate, non-nested directories.' >&2; exit 2;; esac
image=forensic-workbench:1.0-alpine
if [ "$(id -u)" -eq 0 ]; then
  echo 'Run this wrapper as an ordinary user, not root.' >&2; exit 2
fi
docker image inspect "$image" >/dev/null 2>&1 || { echo "Build or load $image first. See README." >&2; exit 2; }
exec docker run --rm -it --pull never --network none --read-only \
  --cap-drop ALL --security-opt no-new-privileges \
  --pids-limit 64 --memory 384m --cpus 1 \
  --tmpfs /tmp:rw,noexec,nosuid,nodev,size=64m \
  --user "$(id -u):$(id -g)" \
  --mount "type=bind,source=$input,target=/evidence,readonly" \
  --mount "type=bind,source=$output,target=/work" \
  "$image"
