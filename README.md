# AEGEE-Europe's Online Membership System

## `MyAEGEE`

## Description

The repository for the ["Online Membership System" (OMS)](https://github.com/AEGEE/MyAEGEE), an open-source intranet project of the student/youth association [AEGEE-Europe](http://aegee.org/).

It makes use of docker, and docker-compose.

[Read more about the project](https://myaegee.atlassian.net/wiki/spaces/GENERAL/overview)

A short perspective: the educational value of this project. Head to [roadmap.sh](https://roadmap.sh) and see all you could learn thanks to this project (almost everything, short of blockchain):

1. [software architecture](https://roadmap.sh/software-architect)
1. [devops](https://roadmap.sh/devops)
1. [backend](https://roadmap.sh/backend)
1. [cybersecurity](https://roadmap.sh/cyber-security)
1. [frontend](https://roadmap.sh/frontend)
1. [QA](https://roadmap.sh/qa)
1. ... and more ;)

## Installation

Get the code first, then choose one of the three ways below:

```bash
git clone https://github.com/AEGEE/MyAEGEE.git
cd MyAEGEE
```

### Docker-only stack with Caddy

The root `compose.yaml` starts published application images behind Caddy. Copy `.env.example` to `.env`, then run `docker compose up -d` and open <http://my.localhost>. The application images come from the registry; use the development workflow below for local source changes. See [Caddy notes](docs/caddy-rollout.md), also when you update an older checkout. Compose interpolates dollar signs in `.env` values: escape literal dollar signs as `$$` for this direct Compose workflow.

Portainer, pgAdmin and the API docs are not started by default, because MyAEGEE runs without them and Portainer can control everything in Docker. Caddy only listens on your own computer (`127.0.0.1`), so others on your network can't open them. To add them:

```bash
docker compose -f compose.yaml -f infra/compose/stacks/compose.dev-tools.yml up -d
```

### Windows: Docker Desktop and PowerShell

Install Git and Docker Desktop with a running Linux-container engine. Open PowerShell
in the repository root; no Bash or Make is needed. The first
command creates `.env` from `.env.example` and missing local development secrets,
then builds and starts the stack. It does not replace existing settings or secrets.
The launcher treats `.env` values literally, including dollar signs; variables
already set in PowerShell take precedence.

```powershell
powershell -NoProfile -ExecutionPolicy Bypass -File .\scripts\windows-dev.ps1
```

Open <http://localhost:8083>. The first build and frontend dependency install can
take several minutes. Set `FRONTEND_PORT` in `.env`, or pass `-Port 8084` to the
script if 8083 is occupied. `ENABLED_SERVICES` in `.env` selects the stacks; the
frontend dev server replaces Caddy for this workflow. Different
`-ProjectName` values use isolated Docker networks and volumes; choose a different
`-Port` for each running project.

```powershell
# Check or follow the stack
powershell -NoProfile -ExecutionPolicy Bypass -File .\scripts\windows-dev.ps1 -Action status
powershell -NoProfile -ExecutionPolicy Bypass -File .\scripts\windows-dev.ps1 -Action logs
# Rebuild images, or rebuild and start one service
powershell -NoProfile -ExecutionPolicy Bypass -File .\scripts\windows-dev.ps1 -Action build
powershell -NoProfile -ExecutionPolicy Bypass -File .\scripts\windows-dev.ps1 -Action up -ServiceArgs core
# Restart the frontend after changing its dependency manifests or lockfile
powershell -NoProfile -ExecutionPolicy Bypass -File .\scripts\windows-dev.ps1 -Action restart -ServiceArgs frontend
# Stop or remove containers without deleting database and media volumes
powershell -NoProfile -ExecutionPolicy Bypass -File .\scripts\windows-dev.ps1 -Action stop
powershell -NoProfile -ExecutionPolicy Bypass -File .\scripts\windows-dev.ps1 -Action down
```

For a production-style image build from the repository root, use for example:

```powershell
docker build -f infra/docker/node-service/Dockerfile --build-arg APP=core -t myaegee/core:local .
docker build -f apps/frontend/docker/Dockerfile -t myaegee/frontend:local .
docker run --rm -p 127.0.0.1:8088:80 myaegee/frontend:local
```

The standalone frontend image serves static files; the development stack above
provides the API routes and databases.

Docker Desktop supplies the Linux environment used by the containers. To avoid
WSL entirely, select Docker VMM or Hyper-V where supported; WSL 2 is Docker
Desktop's default backend. Backend availability and virtualization requirements
depend on the Windows edition and hardware: see [Docker Desktop for Windows](https://docs.docker.com/desktop/setup/install/windows-install/).
Node 26.13 or newer and pnpm 12.28.0 are only required for running workspace commands on the host:

```powershell
npm install -g pnpm@12.28.0
pnpm install --frozen-lockfile
pnpm run lint:ox
pnpm run format:check
pnpm lint
pnpm run openapi:check
pnpm --filter frontend run build
# With a dedicated local test PostgreSQL server: pnpm run test:backend
```

For an optional native Node development loop, start a separate local PostgreSQL
container and point a service at it. For example, on a fresh disposable server:

```powershell
docker run -d --rm --name myaegee-host-pg -e POSTGRES_PASSWORD=5ecr3t -p 127.0.0.1:55432:5432 postgres:18.7
$env:DB_HOST = '127.0.0.1'
$env:DB_PORT = '55432'
$env:PG_PASSWORD = '5ecr3t'
$env:NODE_ENV = 'development'
pnpm --filter core run db:create
pnpm --filter core run db:migrate
pnpm --filter core run db:seed
pnpm --filter core run nodemon-start
```

The `--rm` database container is disposable; stopping it discards its data. Run
the other services in separate terminals with their own databases and ports, or
use the Docker stack for the complete service wiring.

Backend tests require a reachable PostgreSQL instance; see
[testing instructions](docs/testing/running.md). Service commands such as
`pnpm --filter core run test:ci` recreate that service's **test database**.
Use a dedicated local test server, never a production database. After updating an
older Windows checkout, refresh unmodified source files to apply `.gitattributes`
line endings; do not overwrite local edits.

### Linux and macOS: Docker development stack

With Docker Compose 2.24.4 or newer, run `./start.sh --no-traefik` from the
repository root. The frontend is at <http://localhost:8083>; the first start
installs its dependencies. Use `./helper.sh --monitor frontend` for logs and
`make start`, `make stop`, or `make rebuild_core` for the development stack.
File polling is enabled by default for Docker Desktop; set `FRONTEND_POLLING=false` in `.env` to use native file events.

`./start.sh` starts the stack behind Caddy instead, at <http://my.localhost>. The first
time it asks for your password, to add the local names to `/etc/hosts`. On macOS with Docker Desktop 4.88 or older, turn on
"Allow privileged port mapping" in the settings, because Caddy uses port 80.

- `--no-traefik`: starts the frontend dev server with hot reload instead of Caddy, see above.
- `--fast`: uses the published images instead of building them. This is production mode, which doesn't create the [example users](#default-credentials). The next `./start.sh` without `--fast` goes back to development mode. You can't combine it with `--no-traefik`.
- `--reset`: asks for confirmation, then deletes the containers and volumes (databases, uploads) of the Docker stack before starting. Your code, `.env` and `secrets/` stay.

### Configuration file

Everything related to the behaviour of the app is defined in the top-most `.env` file. Most important parameters are:

`ENABLED_SERVICES`: telling which parts of the system are enabled

`MYAEGEE_ENV`: telling in which mode the system is run. `./start.sh` sets it to `development`, or to `production` with `--fast`

`SUBDOMAIN_*`: telling how to access a specific service

## Usage

### Accessing it

After the stack is up, open the app in the browser. There is no HTTPS for local development.

| Service           | URL                                | Description               |
| ----------------- | ---------------------------------- | ------------------------- |
| The app (MyAEGEE) | <http://my.localhost>              | What you're here for      |
| Caddy metrics     | <http://traefik.localhost/metrics> | Caddy metrics, basic auth |
| Portainer         | <http://portainer.localhost>       | Visual docker manager     |
| pgAdmin           | <http://pgadmin.localhost>         | Database admin            |
| API docs          | <http://apidocs.localhost>         | OpenAPI files             |

See [default credentials](#default-credentials) of MyAEGEE's fresh install.

#### Local subdomains

Caddy routes these names when the matching stack is running:

| Subdomain | What                                    | Container |
| --------- | --------------------------------------- | --------- |
| my        | MyAEGEE                                 | frontend  |
| portainer | Container management (development only) | portainer |
| pgadmin   | Database admin (development only)       | pgadmin   |
| apidocs   | OpenAPI UI (development only)           | swagger   |
| traefik   | Caddy metrics                           | caddy     |

You can customise these subdomains by editing the `.env` file.

### Makefile helpers

`Makefile` wraps `helper.sh` on the host:

| Command           | What                                                          |
| ----------------- | ------------------------------------------------------------- |
| make bootstrap    | (`init`, `build`, `start`) in this order                      |
| make init         | The first time: create `.env` and the missing secrets         |
| make build        | Build the containers registered in the `.env` file            |
| make start        | Run the containers registered in the `.env` file              |
| make monitor      | Follow logs                                                   |
| make live_refresh | Rebuild and restart                                           |
| make stop/restart | Stop or restart all containers                                |
| make hard_restart | Delete the containers **and the databases**, then start again |

In development (`MYAEGEE_ENV=development`) the containers don't restart by themselves: they don't come back after a reboot, so run `make start` when you want to work on MyAEGEE. A container that fails stays down; check why with `./helper.sh --monitor <service>`, then `make start` again.

#### Reading the logs

```sh
./helper.sh --monitor container1 container2...containerN
```

To execute a command on a container:

```sh
./helper.sh --execute containername command
```

### Contribute

[You can read more about contributing on our confluence.](https://myaegee.atlassian.net/wiki/spaces/GENERAL/overview)

### Issue tracker

[We use JIRA as our preferred issue tracker.](https://myaegee.atlassian.net/projects/MEMB/issues)

### Licence

Apache License 2.0, see LICENSE.txt for more information.

## Moving parts

### .env

The file contains variables such as the base url and where each app is reachable.

List of defined variables:

- base url
- subdomain urls
- activated services
- runtime environment
- some default passwords
- SMTP user/pass/server for mailer
- Superadmin credentials
- folder locations

To drop a service, remove it from `ENABLED_SERVICES` and stop its containers. To add one, append its name to `ENABLED_SERVICES` and run `make start`.

### Compose files

App stacks live under `apps/<service>/docker/`. Shared local infra lives under `infra/`: Caddy in `infra/gateways/`, compose-only stacks in `infra/compose/stacks/`, and the shared nginx image in `infra/docker/nginx-static/`.

## Troubleshooting

- Check what is running with `docker ps` or Portainer.
- If a URL does not resolve, check that it matches `BASE_URL` and the `SUBDOMAIN_*` values in `.env`. `*.localhost` usually needs no hosts-file edit.
- You can add `dev-tools` to `ENABLED_SERVICES` and use Portainer or pgAdmin.
- If you remove services from `ENABLED_SERVICES`, they are not stopped. Compose may warn about orphan containers.
- `make start` calls `helper.sh`, which loads `infra/compose/base.yml` and the compose file for each enabled service.
- In development, app stacks also load `docker-compose.dev.yml`. Compose-only stacks under `infra/compose/stacks/` have a single file.

### Default credentials

From the [core readme](./apps/core/README.md): there are test users. All users have `5ecr3t5ecr3t` as password.

- `admin@example.com` - admin
- `board@example.com` - board member of antenna
- `member@example.com` - regular member of antenna
- `not-confirmed@example.com` - member who is not confirmed
- `password-reset@example.com` - member who requested a password reset
- `suspended@example.com` - a suspended member

You can use `5ecr3t` for a password reset token (for a member with email `password-reset@example.com`) and `5ecr3t` for a mail confirmation (for a member with email `not-confirmed@example.com`).

**NOTICE** `./start.sh --fast` runs in production mode, which doesn't create these users.

### How to reset the database and recreate

A couple of options

1. Enable `dev-tools` for pgAdmin. From there you can delete the db

   - Configure pgAdmin on first login: specify the host, username, password.
     - Username and password of the database is NOT the same username and password of pgAdmin. Find everything in `.env` or `current-config.yml`.
     - Use the Compose service name as hostname (for example `postgres-core`).

2. Use Portainer to delete the service and db, then `make start` to fix everything.

   - The service must be deleted or restarted because it runs the migrations and therefore fills the DB with the important data. If you delete only the db, the service will expect the db to be filled with data, causing errors
