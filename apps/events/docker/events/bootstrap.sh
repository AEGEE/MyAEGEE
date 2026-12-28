#!/bin/bash

echo "Creating database..."
npm run db:create
echo "Migrating database..."
npm run db:migrate
# The example users have a public password: only create them in a local setup.
if [ "$NODE_ENV" = "development" ]; then
  echo "Seeding database..."
  npm run db:seed
fi
