# Caddy deployment notes

This change replaces the gateway on production hosts as well as local installations. Plan a maintenance window and verify each host before switching traffic.

- Set `CADDY_SITE_SCHEME=` in each production `.env` to enable automatic HTTPS. The default when the variable is absent is HTTP.
- Stop the stack and remove the old helper-created network with `docker network rm OMS` before starting Compose. The network must be unused; do not remove containers or volumes to force it. Compose will recreate the network with its own labels.
- The default metrics hostname remains `traefik.${BASE_URL}` to preserve the node-exporter and cAdvisor scrape targets. If `SUBDOMAIN_METRICS` is changed, update DNS and Prometheus targets together. The old Traefik `/metrics` endpoint is not provided by Caddy; retire or replace the `traefik-diagnostics` scrape and its dashboards.
- Caddy configures every site in the Caddyfile on every host, including the shortener. Before enabling automatic HTTPS, ensure those names resolve to that host and can receive certificates, or tailor the Caddyfile to the services running there. Otherwise certificate requests will fail and retry. Do not deploy the shared Caddyfile unchanged across hosts with different DNS ownership.
- The legacy healthcheck paths are retained for existing monitoring. Migrate the checks to `/api/<service>/healthcheck` and verify their live configuration; provisioning databases may already have been copied to persistent volumes.
- Caddy does not write Traefik's `/var/log/traefik/` access log. Update log collection and configure Caddy access logging if request logs are required.
- Confirm the shortener host, credentials, application routes, metrics authentication, certificate issuance and monitoring on each host after rollout.
