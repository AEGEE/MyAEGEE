#!/bin/bash

echo "Creating database..."
npm run db:create
echo "Migrating database..."
# Don't start on a database that isn't up to date: in production the container restarts and tries again.
npm run db:migrate || exit 1
# The example users have a public password: only create them in a local setup.
if [ "$NODE_ENV" = "development" ]; then
  echo "Seeding database..."
  npm run db:seed
fi
