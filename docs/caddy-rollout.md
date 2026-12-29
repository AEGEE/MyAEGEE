# Caddy: local gateway and production

`infra/gateways/docker/caddy/Caddyfile` is the gateway of the **local** stacks only. The production Caddyfile, and the steps to deploy it, are in the private infrastructure repository (ADR-0003, decided on 2026-12-28). Don't copy the local file to a server: it has routes for development tools, and it doesn't ask for certificates.

## Adding or changing a route

1. Change the local `Caddyfile`. A new Node service only needs `import api <name>`.
2. Add the route to `scripts/check-gateway.sh` and run it. It needs Docker, but no running stack.
3. Change `apps/frontend/docker/devserver/proxy.js` in the same way, for the stacks without a gateway.
4. Open a pull request with the same route in the infrastructure repository. Without it, the route works locally and not on <https://my.aegee.eu>.

Both `/api/<service>` and `/api/<service>/...` have to reach the service, because the frontend uses both. The mailer must stay unreachable except for `GET /api/mailer/healthcheck`: it sends mail for anybody who can reach it.

## Updating an older checkout

The Docker network is now called `myaegee`, and Compose creates it. Before, `helper.sh` used a network `OMS` that was made by hand; Compose 2.x refuses to take that one over. The next `up` moves the containers to the new network and keeps the databases. Afterwards you can remove the old one with `docker network rm OMS`.

Caddy now only listens on `127.0.0.1`. Other devices, such as your phone, can't open the local stack any more.

The portal, the password manager and the survey tool are gone. If you have used them:

- Delete `infra/gateways/docker/portal/`, which git may leave behind. If you ran the password manager, also move or delete `pass-manager/docker/bw-data/`: git no longer ignores it, so don't commit it.
- Remove `pass-manager` and `survey` from `ENABLED_SERVICES` in `.env`.
- Remove the old containers with `./helper.sh --docker -- up -d --remove-orphans`, or `docker compose up -d --remove-orphans` if you don't use `helper.sh`.
