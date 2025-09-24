#!/bin/bash

VERIFIER=$(LC_ALL=C tr -dc '[:alnum:]-._~' </dev/urandom | head -c 64)
CHALLENGE=$(printf '%s' "$VERIFIER" | openssl dgst -binary -sha256 | openssl base64 -A | tr '+/' '-_' | tr -d '=')
printf 'code_verifier=%s\ncode_challenge=%s\n' "$VERIFIER" "$CHALLENGE"
