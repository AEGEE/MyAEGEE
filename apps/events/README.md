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

You will need to install and setup the core module, Docker and PostgreSQL database, modify `config/index.js`, then run the following command:

```shell
cd /path/to/MyAEGEE
docker build -f infra/docker/node-service/Dockerfile --build-arg APP=events -t events .
```

### Running it inside the host system

You will need to do the following steps:

* [Installing and setting up core module](https://myaegee.atlassian.net/wiki/display/OMSCORE/Installing+the+core)
* Installing and setting up Node.js and pnpm (the Docker container uses the latest versions)
* `cd /path/to/MyAEGEE` (the repository root)
* `pnpm install`
* Set the database and core values in the environment, or edit `config/index.js`
* `cd apps/events`
* Run it with `node lib/run.js`, or with the reload script `pnpm run nodemon-start`


### Configuring

Events reads `config/index.js`. Database host, port, user and password come from `DB_HOST`, `DB_PORT`, `DB_USERNAME` and `PG_PASSWORD`. Core login comes from `CORE_LOGIN` and `CORE_PASSWORD`. The process entry is `lib/run.js`; `lib/server.js` only starts listening when that entry calls it.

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
