#!/usr/bin/env bash
# Fails when an image contains a Demucs checkpoint or Hugging Face Demucs cache.
set -euo pipefail

[[ $# -eq 1 ]] || { echo "usage: $0 <worker-image>" >&2; exit 2; }
image=$1
docker image inspect "$image" >/dev/null

matches=$(docker run --rm --user 0 --entrypoint sh "$image" -c '
  find / -type f \( -name "*.th" -o -name "*.ckpt" \) -print 2>/dev/null
  find / -type d -name "models--adefossez*" -print 2>/dev/null
')
if [[ -n "$matches" ]]; then
  echo "Demucs model weights found in $image:" >&2
  echo "$matches" >&2
  exit 1
fi
echo "No Demucs model weights found in $image."
