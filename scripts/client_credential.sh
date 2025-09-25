#!/bin/bash

CLIENT_SECRET=g9krYSyK8c2LJcLWoszHBFyrjs667Dh3
BASIC=$(printf '%s' "m2m-client:${CLIENT_SECRET}" | base64)

curl -s -X POST \
  -H "Authorization: Basic $BASIC" \
  -d "grant_type=client_credentials" \
  http://host.docker.internal:8080/realms/test/protocol/openid-connect/token | jq .
