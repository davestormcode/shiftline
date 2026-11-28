#!/bin/sh
set -eu

destination=${1:-}
if [ -z "$destination" ]; then
  echo "Usage: pnpm db:export -- /absolute/path/storm-giff.backup" >&2
  exit 2
fi
if [ -z "${DATABASE_URL:-}" ]; then
  echo "DATABASE_URL is not set." >&2
  exit 2
fi

pg_dump "$DATABASE_URL" --format=custom --no-owner --no-acl --file="$destination"
echo "Database backup written to $destination"
