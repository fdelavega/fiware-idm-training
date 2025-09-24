#!/bin/bash
REALM="test"
CLIENT_ID="direct-client"
USERNAME="alice"
PASSWORD="alice123"

curl -s -X POST \
  -d "grant_type=password" \
  -d "client_id=${CLIENT_ID}" \
  -d "username=${USERNAME}" \
  -d "password=${PASSWORD}" \
  http://localhost:8080/realms/${REALM}/protocol/openid-connect/token | jq .
