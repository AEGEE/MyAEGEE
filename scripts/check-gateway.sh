#!/bin/bash
# Checks the routes of the local gateway (Caddyfile) without starting MyAEGEE:
# every backend is a dummy that answers "<service> <path>". Needs Docker.
#   scripts/check-gateway.sh
set -euo pipefail

root="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
caddyfile="${root}/infra/gateways/docker/caddy/Caddyfile"
image="${CADDY_IMAGE:-caddy:2-alpine}"
name="myaegee-check-gateway-$$"

cleanup() { docker rm -f "${name}" >/dev/null 2>&1 || true; }
trap cleanup EXIT

apis=(core events statutory network summeruniversity discounts)
statics=(core-static events-static statutory-static summeruniversity-static)

# Every dummy listens on its own loopback address: the gateway passes on the host
# name of the visitor, so the dummies can't be told apart by name.
# Alpine doesn't resolve *.localhost by itself.
backends=$'{\n\tadmin off\n\tauto_https off\n}\n'
hosts=(--add-host my.localhost:127.0.0.1)
number=1
# add_backend NAME PORT
add_backend() {
    number=$((number + 1))
    hosts+=(--add-host "${1}:127.0.0.${number}")
    backends+="http://127.0.0.${number}:${2}, http://my.localhost:${2} {"
    backends+=$'\n\tbind 127.0.0.'"${number}"$'\n\trespond "'"${1}"$' {uri}"\n}\n'
}
for service in "${apis[@]}"; do add_backend "${service}" 8084; done
for service in "${statics[@]}" frontend; do add_backend "${service}" 80; done
add_backend mailer 4000

# bcrypt hash of "test"
# shellcheck disable=SC2016
credentials='$2a$04$bgN1ID30TgZpRK2L5V3qDuXKVt7RX3sZATyQlO6JPZQAAnfJuY1lS'

# One container runs the gateway on port 8000 and the dummy backends. It has no
# network, so it needs no free port on the host. The Caddyfile isn't mounted:
# in CI, Docker runs on another machine, which doesn't have the checkout.
docker run -d --name "${name}" --network none "${hosts[@]}" \
    -e "BACKENDS=${backends}" -e "METRICS_CREDENTIALS=${credentials}" -e "PW_TRAEFIK=${credentials}" \
    -e CADDY_SITE_SCHEME=http:// -e BASE_URL=localhost:8000 -e SHORTENER_DOMAIN=myaeg.localhost:8000 \
    -e SUBDOMAIN_FRONTEND=my. -e SUBDOMAIN_PORTAL=portal. -e SUBDOMAIN_PORTAINER=portainer. \
    -e SUBDOMAIN_PGADMIN=pgadmin. -e SUBDOMAIN_APIDOCS=apidocs. -e SUBDOMAIN_GRAFANA=grafana. \
    -e SUBDOMAIN_PROMETHEUS=prom. -e SUBDOMAIN_STATPING=ping. -e SUBDOMAIN_BITWARDEN=pass. \
    -e SUBDOMAIN_SURVEY=survey. -e SUBDOMAIN_RABBITMQ=rabbit. -e SUBDOMAIN_MAILPIT=mailpit. \
    -e SUBDOMAIN_METRICS=traefik. -e SUBDOMAIN_SHORTENER=a. \
    -e "GATEWAY=$(cat "${caddyfile}")" "${image}" \
    sh -c 'printf "%s" "${GATEWAY}" > /etc/caddy/Caddyfile && printf "%s" "${BACKENDS}" > /tmp/backends && caddy start --config /tmp/backends --adapter caddyfile && exec caddy run --config /etc/caddy/Caddyfile' >/dev/null

fetch() { docker exec "${name}" wget -q -T 5 -O - "$@" 2>&1; }

ready=false
for _ in $(seq 30); do
    if [[ "$(fetch http://my.localhost:8000/)" == "frontend /" ]]; then ready=true; break; fi
    sleep 0.5
done
if ! "${ready}"; then
    docker logs "${name}" 2>&1 | tail -20
    echo "The gateway did not start"
    exit 1
fi

failed=0
# expect PATH ANSWER [WGET OPTION...]
expect() {
    local path="${1}" wanted="${2}" got
    shift 2
    got="$(fetch "$@" "http://my.localhost:8000${path}" || true)"
    [[ "${got}" == *" 401 "* ]] && got=401
    if [[ "${got}" != "${wanted}" ]]; then
        echo "FAIL ${path}: expected '${wanted}', got '${got}'"
        failed=1
    fi
}

for service in "${apis[@]}"; do
    expect "/api/${service}" "${service} /"
    expect "/api/${service}?limit=1" "${service} /?limit=1"
    expect "/api/${service}/" "${service} /"
    expect "/api/${service}/some/path?q=1" "${service} /some/path?q=1"
    expect "/api/${service}x" "frontend /api/${service}x"
    expect "/api/${service}/metrics" "401"
    expect "/api/${service}/METRICS" "401"
    expect "/api/${service}/metrics" "${service} /metrics" --header "Authorization: Basic YWRtaW46dGVzdA=="
done
for service in core events statutory summeruniversity; do
    expect "/media/${service}/file.png" "${service}-static /file.png"
done
expect /api/mailer/healthcheck "mailer /healthcheck"
# Anybody could send mail through the mailer if these reached it.
expect /api/mailer "frontend /api/mailer"
expect /api/mailer/ "frontend /api/mailer/"
expect /api/mailer/healthcheck "frontend /api/mailer/healthcheck" --post-data=x
expect /events "frontend /events"

if (( failed )); then exit 1; fi
echo "Gateway routes are fine"
