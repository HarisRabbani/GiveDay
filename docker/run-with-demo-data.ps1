# Starts the GiveDay stack with demo/dummy data seeded on startup.
#
# Usage: .\docker\run-with-demo-data.ps1

$ErrorActionPreference = "Stop"

Set-Location (Join-Path $PSScriptRoot "..")

$env:CREATE_WITH_DUMMY_DATA = "true"

docker compose up --build @args
