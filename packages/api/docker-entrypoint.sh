#!/bin/sh
# Apply pending Prisma migrations, then start the API.
#
# Fails hard if migrations fail. An earlier version fell back to
# `prisma db push` and then started regardless — that could silently reshape
# the schema (db push may drop columns/tables to match schema.prisma) or run
# the API against an unmigrated database. A container that refuses to start
# is loud and safe; read the error above it in the container log.
set -e

echo "Running database migrations..."
cd /app/packages/api
if ! npx prisma migrate deploy; then
  echo "FATAL: prisma migrate deploy failed — not starting the API." >&2
  echo "Fix the migration error above, then redeploy. There is deliberately" >&2
  echo "no 'db push' fallback (see handoff.md, Deployment sharp edge #1)." >&2
  exit 1
fi

echo "Starting API server..."
cd /app
exec node packages/api/dist/index.js
