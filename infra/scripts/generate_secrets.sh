#!/bin/bash

ROOT="$( cd "$( dirname "${BASH_SOURCE[0]}" )/../.." && pwd )"
SECRETS="${ROOT}/secrets"

## Create secrets
echo -e "[MyAEGEE] Creating *very* random secrets if not existing"

## Create a new random jwt key
if ! [[ -f "${SECRETS}/jwt_key" ]]; then
  mkdir -p "${SECRETS}"
  echo -e "[MyAEGEE] Creating jwt_key"
  echo "5ecr3t" > "${SECRETS}/jwt_key"
fi

## Will not result in a valid sendgrid key but at least allows starting of the docker-compose stack
if ! [[ -f "${SECRETS}/sendgrid_key" ]]; then
  mkdir -p "${SECRETS}"
  echo -e "[MyAEGEE] Creating sendgrid_key"
  echo "5ecr3t" > "${SECRETS}/sendgrid_key"
fi

if ! [[ -f "${SECRETS}/mail_user" ]]; then
  mkdir -p "${SECRETS}"
  echo -e "[MyAEGEE] Creating mail_user"
  echo "aegee" > "${SECRETS}/mail_user"
fi

if ! [[ -f "${SECRETS}/mail_password" ]]; then
  mkdir -p "${SECRETS}"
  echo -e "[MyAEGEE] Creating mail_password"
  echo "5ecr3t" > "${SECRETS}/mail_password"
fi

if ! [[ -f "${SECRETS}/db_password" ]]; then
  mkdir -p "${SECRETS}"
  echo -e "[MyAEGEE] Creating db_password"
  echo "5ecr3t" > "${SECRETS}/core-db_password"
fi
