# Events module

**stable**: [![Build Status](https://travis-ci.org/AEGEE/events.svg)](https://travis-ci.org/AEGEE/events/)
![Codecov branch for dev](https://img.shields.io/codecov/c/github/AEGEE/events.svg)

**dev**: [![Build Status](https://travis-ci.org/AEGEE/events.svg?branch=dev)](https://travis-ci.org/AEGEE/events/dev)
![Codecov branch for dev](https://img.shields.io/codecov/c/github/AEGEE/events/dev.svg)

## General

The event module shall implement everything related to basic events and their applications. Statutory events and SUs will be implemented in another microservices. The API is described in [openapi.yaml](openapi.yaml) (see [docs/testing/backend-openapi.md](../../docs/testing/backend-openapi.md)).

Also, any help is appreciated! Just contact Nico (AEGEE-Dresden, blacksph3re) and/or check the instructions in the [wiki](https://myaegee.atlassian.net/wiki/).

## Installation and running

There are 3 ways to run this microservice:

1. Using the [OMS Docker image](https://github.com/AEGEE/docker) - recommended
2. Using the Docker container
3. Running it inside the host system

### Using the OMS Docker image

This method will install the core, the events module and the databases for each service.
You can read the installation instructions on the [OMS Docker readme](https://github.com/AEGEE/docker).

### Using the Docker container

Build the events image from the repository root:

```shell
cd /path/to/MyAEGEE
docker build -f infra/docker/node-service/Dockerfile --build-arg APP=events -t events .
```

### Running it inside the host system

Use the Docker stack in the repository [README](../../README.md#installation) for normal development. A host process needs its own Postgres database and a reachable core service.

* Install Node.js and pnpm, then run `pnpm install` from the repository root.
* Start Postgres on localhost and set `DB_HOST`, `DB_PORT`, `DB_USERNAME` and `PG_PASSWORD`. Development defaults the database host to `postgres-events`, which only resolves inside Compose.
* From `apps/events`, create and migrate the database with `pnpm run db:create` and `pnpm run db:migrate`.
* Edit `config/index.js` so `core.url` and `core.port` point at the running core service. Development has no environment variable for the core URL. The default is `http://core:8084`.
* Change `port` in `config/index.js` before starting. Core and events both listen on 8084 in development, and neither reads a `PORT` variable.
* Start the process with `node lib/run.js`, or with the reload script `pnpm run nodemon-start`.

### Configuring

Events reads `config/index.js`. Database host, port, user and password come from `DB_HOST`, `DB_PORT`, `DB_USERNAME` and `PG_PASSWORD`. Core login comes from `CORE_LOGIN` and `CORE_PASSWORD`. The core URL and mailer URL stay in `config/index.js` during development. The process entry is `lib/run.js`.

## LICENSE

Copyright 2015-2018 Fabrizio Bellicano (AEGEE-Europe) and contributors

Licensed under the Apache License, Version 2.0 (the "License");
you may not use this file except in compliance with the License.
You may obtain a copy of the License at

<http://www.apache.org/licenses/LICENSE-2.0>

Unless required by applicable law or agreed to in writing, software
distributed under the License is distributed on an "AS IS" BASIS,
WITHOUT WARRANTIES OR CONDITIONS OF ANY KIND, either express or implied.
See the License for the specific language governing permissions and
limitations under the License.
