#!/bin/sh
# CI-only image validation. The apps themselves do not require a host shell.
set -eu

app=${1:?Usage: check-node-image.sh SERVICE}
case "$app" in
    core|discounts|events|network|statutory|summeruniversity)
        dockerfile=infra/docker/node-service/Dockerfile
        target=""
        ;;
    frontend)
        dockerfile=apps/frontend/docker/Dockerfile
        target=""
        ;;
    frontend-devserver)
        dockerfile=apps/frontend/docker/Dockerfile
        target=devserver
        ;;
    *) echo "Unknown service: $app" >&2; exit 1 ;;
esac

builder="myaegee-check-$$"
image="myaegee-check-$app-$$"
archive=$(mktemp)
cleanup() {
    docker buildx rm -f "$builder" >/dev/null 2>&1 || true
    docker image rm "$image:amd64" "$image:arm64" >/dev/null 2>&1 || true
    rm -f "$archive"
}
trap cleanup EXIT
trap 'exit 130' INT
trap 'exit 143' TERM

# A dedicated builder can export a manifest list even when the daemon uses the
# classic image store. --load only supports a single architecture in that store.
docker buildx create --name "$builder" --driver docker-container
docker buildx inspect "$builder" --bootstrap
set -- --provenance=false --sbom=false \
    --build-arg PACKAGE_VERSION=0.0.0-ci -f "$dockerfile"
if [ -n "$target" ]; then set -- "$@" --target "$target"; fi
case "$app" in
    frontend|frontend-devserver) ;;
    *) set -- "$@" --build-arg "APP=$app" ;;
esac
docker buildx build --builder "$builder" "$@" --platform linux/amd64,linux/arm64 \
    --output "type=oci,dest=$archive" .

for arch in amd64 arm64; do
    # Same builder, so this loads the image that was just built instead of building it again.
    docker buildx build --builder "$builder" "$@" --platform "linux/$arch" --load --tag "$image:$arch" .
    case "$app" in
        frontend)
            docker run --rm --platform "linux/$arch" --entrypoint sh "$image:$arch" \
                -c 'test -s /usr/app/src/dist/index.html && nginx -t'
            ;;
        frontend-devserver)
            docker run --rm --platform "linux/$arch" --entrypoint node "$image:$arch" \
                -e 'if (process.arch !== process.argv[1]) process.exit(1)' "$( [ "$arch" = amd64 ] && echo x64 || echo arm64 )"
            ;;
        *)
            docker run --rm --platform "linux/$arch" --entrypoint node "$image:$arch" \
                -e "require('pg'); require('sequelize'); require('fs').accessSync('/usr/scripts/workspace-task.js'); if (require('./package.json').version !== '0.0.0-ci') process.exit(1)"
            if [ "$app" = core ]; then
                docker run --rm --platform "linux/$arch" --entrypoint node "$image:$arch" \
                    -e "require('bcrypt'); require('sharp')"
            fi
            ;;
    esac
done
