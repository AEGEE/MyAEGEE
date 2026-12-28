#!/bin/bash
# Host bootstrap for the Docker stack.

notraefik=false
fast=false
reset=false
while [ "$#" -gt 0 ]; do
    case "$1" in
        --no-vagrant) shift ;;
        --no-traefik) notraefik=true; shift ;;
        --fast) fast=true; shift ;;
        --reset) reset=true; shift ;;

        -*) echo "Usage: start.sh [--no-traefik] [--reset] [--fast]"; exit 1;;
        *) echo "Usage: start.sh [--no-traefik] [--reset] [--fast]"; exit 1;;
    esac
done

# The published images have no frontend dev server.
if $fast && $notraefik; then
  echo '[Start script] ##### use --fast or --no-traefik, not both'
  exit 1
fi

check_etc_hosts () {
  # shellcheck disable=SC2143
  if grep -qF "my.${2}" /etc/hosts ; then
    echo '[Start script] ##### host file already good!'
  else
    echo '[Start script] ##### modifying the hosts file'
    # shellcheck disable=SC2016
    sudo bash -c 'echo "$1" "$2" "portainer.$2" "my.$2" "pgadmin.$2" "apidocs.$2" >> /etc/hosts' -- "${1}" "${2}"
  fi
}

DIR="$( cd "$( dirname "${BASH_SOURCE[0]}" )" && pwd )"

if [ ! -f "${DIR}"/.env ]; then #check if it exists, if not take the example
    cp "${DIR}"/.env.example "${DIR}"/.env
fi

# shellcheck source=infra/scripts/load-env.sh
. "${DIR}"/infra/scripts/load-env.sh
load_env "${DIR}"/.env

# edit_env SED_SCRIPT: edit .env in place. Not `sed -i`, which takes its
# argument differently in GNU and BSD (macOS) sed. Writing back with `cat`
# keeps the file's permissions (and a symlinked .env).
edit_env () {
  local tmp
  tmp=$(mktemp "${DIR}/.env.tmp.XXXXXX") || exit 1
  if sed "${1}" "${DIR}"/.env > "${tmp}"; then
    cat "${tmp}" > "${DIR}"/.env
  fi
  rm -f "${tmp}"
}

# set_env_var NAME VALUE: set NAME=VALUE in .env, adding the line if it's missing
set_env_var () {
  if grep -q "^${1}=" "${DIR}"/.env; then
    edit_env "s|^${1}=.*|${1}=${2}|"
  else
    # Don't glue the new line onto a last line without a newline.
    if [ -n "$(tail -c 1 "${DIR}"/.env)" ]; then
      echo >> "${DIR}"/.env
    fi
    echo "${1}=${2}" >> "${DIR}"/.env
  fi
}

# --reset: remove the containers and volumes (databases, uploads) of the Docker
# stack on this machine. The source code, secrets/ and .init stay.
# Ask before anything changes, also .env.
if $reset && [ -t 0 ]; then
  read -r -p '[Start script] ##### --reset deletes the containers and volumes (databases, uploads) of the Docker stack. Continue? [y/N] ' answer
  case "${answer}" in
    [yY]*) ;;
    *) echo '[Start script] ##### not resetting'; exit 1 ;;
  esac
fi

reset_host_stack () {
  if $reset; then
    echo '[Start script] ##### --reset: removing the Docker stack and its volumes'
    "${DIR}"/helper.sh --nuke || { echo '[Start script] ##### --reset failed, not starting'; exit 1; }
  fi
}

if ( $notraefik ); then
  # Everything runs on the host; the frontend dev server replaces Caddy.
  set_env_var MYAEGEE_GATEWAY devserver
  set_env_var MYAEGEE_ENV development
  reset_host_stack
  make bootstrap || exit 1
  echo "[Start script] ##### MyAEGEE is starting on http://localhost:${FRONTEND_PORT:-8083} (the first start installs the frontend's dependencies, follow it with: ./helper.sh --monitor frontend)"
else
  check_etc_hosts "127.0.0.1" "localhost"
  set_env_var BASE_URL localhost
  set_env_var MYAEGEE_GATEWAY caddy
  # Always set it, so that a start without --fast leaves production mode again.
  if $fast; then
    set_env_var MYAEGEE_ENV production
  else
    set_env_var MYAEGEE_ENV development
  fi
  reset_host_stack
  make bootstrap || exit 1
fi
