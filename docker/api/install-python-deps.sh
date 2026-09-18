#!/bin/sh
# Install the frozen API deps inside Linux containers.
#
# api_clipsai/requirements.txt is a host freeze (macOS / Windows).
# torchcodec==0.7.0 matches torch 2.8 but has no linux/arm64 wheel
# (Apple Silicon Docker). Newer torchcodec wheels need a newer torch and
# would break torchvision. The freeze is installed with --no-deps so
# pyannote-audio cannot pull torchcodec; missing runtime deps (proglog,
# botocore, …) are installed afterwards. Transcription is AssemblyAI;
# pyannote/torchcodec are unused at runtime.
set -eu

REQ=/app/requirements.txt
FILTERED=/tmp/requirements.docker.txt

grep -v '^torchcodec==' "$REQ" > "$FILTERED"
# Constraint files need a version and cannot include extras like [cryptography].
grep -E '[=<>~]' "$FILTERED" | grep -v '^#' | sed 's/\[[^]]*\]//g' > /tmp/constraints.txt

pip install --upgrade pip
pip install --no-deps -r "$FILTERED"
# Host freeze omitted transitive runtime deps. Do not reinstall moviepy
# itself (it wants pillow<11, freeze has 12.2.0).
pip install --constraint /tmp/constraints.txt \
    proglog \
    decorator \
    imageio \
    botocore \
    jmespath \
    s3transfer \
    click-didyoumean \
    click-repl \
    click-plugins \
    prompt-toolkit \
    tzlocal \
    tzdata \
    greenlet \
    ecdsa \
    rsa
# ultralytics is not in the freeze; --constraint keeps torch/numpy pins.
pip install ultralytics opencv-python-headless --constraint /tmp/constraints.txt

if pip install --no-deps torchcodec==0.7.0 >/tmp/torchcodec.log 2>&1; then
  echo "installed torchcodec==0.7.0"
else
  echo "WARN: torchcodec==0.7.0 has no wheel for this platform; skipped"
fi
