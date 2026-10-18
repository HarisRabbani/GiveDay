#!/bin/sh
# Starts the GiveDay stack with demo/dummy data seeded on startup.
#
# Usage: ./docker/run-with-demo-data.sh
set -e

cd "$(dirname "$0")/.."

export CREATE_WITH_DUMMY_DATA=true

docker compose up --build "$@"
