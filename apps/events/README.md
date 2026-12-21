# Events module

**stable**: [![Build Status](https://travis-ci.org/AEGEE/events.svg)](https://travis-ci.org/AEGEE/events/)
![Codecov branch for dev](https://img.shields.io/codecov/c/github/AEGEE/events.svg)

**dev**: [![Build Status](https://travis-ci.org/AEGEE/events.svg?branch=dev)](https://travis-ci.org/AEGEE/events/dev)
![Codecov branch for dev](https://img.shields.io/codecov/c/github/AEGEE/events/dev.svg)

## General

The event module shall implement everything related to basic events and their applications. Statutory events and SUs will be implemented in another microservices. The API is described in [openapi.yaml](openapi.yaml) (see [docs/testing/backend-openapi.md](../../docs/testing/backend-openapi.md)).

Also, any help is appreciated! Just contact Nico (AEGEE-Dresden, blacksph3re) and/or check the instructions in the [wiki](https://myaegee.atlassian.net/wiki/).

## Installation and running

Run events with the Docker stack in the repository [README](../../README.md#installation). That stack supplies the events database, core, mailer and media volume.

To build only the events image from the repository root:

```shell
docker build -f infra/docker/node-service/Dockerfile --build-arg APP=events -t events .
```

### Configuring

Events reads `config/index.js`. In development the database host defaults to `postgres-events`, core to `http://core` port `8084`, and the mailer to `http://mailer` port `4000`. Database host, port, user and password can come from `DB_HOST`, `DB_PORT`, `DB_USERNAME` and `PG_PASSWORD`. Core login can come from `CORE_LOGIN` and `CORE_PASSWORD`. The process entry is `lib/run.js`. A native host process is not the supported way to run this service.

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
