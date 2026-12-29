# Host helpers around helper.sh.

# TODO: are all commands idempotent??? (do i want them to be?)

include .env
export $(shell sed 's/=.*//' .env 2>/dev/null)

# Make runs this when .env is missing, and then starts again with the new file.
# It must never overwrite your settings, also not with `make -B`.
.env:
	@[ -e .env ] || { echo '[MyAEGEE] Creating .env from .env.example' >&2; cp .env.example .env; }

.PHONY: default init build start bootstrap refresh live_refresh list debug config monitor stop down restart hard_restart \
        nuke_dev clean_docker_dangling_images clean_docker_images clean prune rebuild_frontend rebuild_core \
        rebuild_events rebuild_summeruniversity rebuild_statutory rebuild_discounts rebuild_mailer rebuild_network \
	    backup backup_core backup_events backup_discounts backup_network backup_summeruniversity

default:
	@echo 'Most common options are bootstrap, start, monitor, live_refresh, restart, nuke_dev, clean (cleans untagged/unnamed images)'

init: #make secrets, change pw, change .env file
	./helper.sh -v --init

build: #docker-compose build
	./helper.sh -v --build

start: #docker-compose up -d
	./helper.sh --start

bootstrap: init build start

refresh:  build

live_refresh:  # docker-compose up -d --build (CD TARGET)
	./helper.sh --refresh

list: #docker-compose ps
	./helper.sh -v --list

debug:
	./helper.sh -v --debug

config: debug

monitor: #by default it logs everything, to log some containers only, add the name
	./helper.sh --monitor

stop: # docker compose stop, for one container: ./helper.sh --stop <name>
	./helper.sh --docker -- stop

down: # docker compose down, keeps the volumes (databases, uploads)
	./helper.sh --docker -- down

restart:
	./helper.sh --docker -- restart

hard_restart: nuke_dev start

nuke_dev:   #docker-compose down -v #TODO if needed: make this nuke take into account the .env like in deploy
	./helper.sh --nuke

# Cleanup
clean_docker_dangling_images:
	docker rmi $(shell docker images -qf "dangling=true")

clean_docker_images:
	docker rmi $(shell docker images -q)

clean: clean_docker_images clean_docker_dangling_images

prune: clean
	docker system prune

###How to remove all containers:
#  docker rm $(docker ps -aq)
###How to kill/stop and remove all containers:
#  docker rm $(docker {kill|stop} $(docker ps -aq))

# Development
rebuild_frontend:
	#TODO: npx vue-cli-service build && chmod 775 -R dist && docker restart myaegee_frontend_1
	#FIXME: below
	./helper.sh --docker -- up -d --build --force-recreate frontend

rebuild_core:
	./helper.sh --docker -- up -d --build --force-recreate core

rebuild_events:
	./helper.sh --docker -- up -d --build --force-recreate events

rebuild_statutory:
	./helper.sh --docker -- up -d --build --force-recreate statutory

rebuild_discounts:
	./helper.sh --docker -- up -d --build --force-recreate discounts

rebuild_mailer:
	./helper.sh --docker -- up -d --build --force-recreate mailer

rebuild_network:
	./helper.sh --docker -- up -d --build --force-recreate network

rebuild_summeruniversity:
	./helper.sh --docker -- up -d --build --force-recreate summeruniversity

# Backups
backup:
	./infra/scripts/dump.sh postgres-core postgres-events postgres-statutory postgres-discounts postgres-network postgres-summeruniversity

backup_core:
	./infra/scripts/dump.sh postgres-core

backup_events:
	./infra/scripts/dump.sh postgres-events

backup_statutory:
	./infra/scripts/dump.sh postgres-statutory

backup_discounts:
	./infra/scripts/dump.sh postgres-discounts

backup_network:
	./infra/scripts/dump.sh postgres-network

backup_summeruniversity:
	./infra/scripts/dump.sh postgres-summeruniversity
