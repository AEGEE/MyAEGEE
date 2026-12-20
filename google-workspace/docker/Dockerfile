# Multi-platform support (linux/amd64, linux/arm64)
FROM --platform=linux/amd64 node:22-alpine

RUN mkdir -p /usr/app/src \
 && chown -R node:node /usr/app

WORKDIR /usr/app/src

# Inject version from CI if provided (defaults to whatever is in package.json)
ARG PACKAGE_VERSION

COPY --chown=node:node package.json package-lock.json ./

USER node

RUN if [ -n "$PACKAGE_VERSION" ]; then npm version "$PACKAGE_VERSION" --no-git-tag-version --allow-same-version; fi \
 && npm ci --omit=dev

COPY --chown=node:node . .

ENTRYPOINT ["npm"]
CMD ["start"]

EXPOSE 8084
