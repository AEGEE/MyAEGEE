#!/bin/bash

ROOT="$( cd "$( dirname "${BASH_SOURCE[0]}" )/../.." && pwd )"
SECRETS="${ROOT}/secrets"

# create_secret NAME VALUE: write VALUE to secrets/NAME, unless that file exists.
# scripts/windows-dev.ps1 creates the same files.
create_secret () {
  if ! [[ -f "${SECRETS}/${1}" ]]; then
    echo "[MyAEGEE] Creating ${1}"
    echo "${2}" > "${SECRETS}/${1}"
  fi
}

echo "[MyAEGEE] Creating the missing secrets, with public example values: only for local development"
mkdir -p "${SECRETS}"

create_secret jwt_key 5ecr3t
# Not a valid key, but the stack starts with it.
create_secret sendgrid_key 5ecr3t
create_secret mail_user aegee
create_secret mail_password 5ecr3t
create_secret core-db_password 5ecr3t
