package apisix.authz

import future.keywords.if

default allow := false

# Allow only if the JWT contains resource_access["direct-client"].roles includes "reader".
allow if {
  auth := input.request.headers["authorization"]
  startswith(lower(auth), "bearer ")
  parts := split(auth, " ")
  count(parts) >= 2
  token := parts[1]

  jwt := io.jwt.decode(token)
  payload := jwt[1]

  roles := payload.resource_access["direct-client"].roles
  some i
  lower(roles[i]) == "reader"
}
