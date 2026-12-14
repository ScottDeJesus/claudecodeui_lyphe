#!/bin/bash
# Load only GITHUB_TOKEN from .env. A bare `export $(…)` printed the caller's whole
# environment when the line was missing, and xargs cut values at spaces or quotes.
# A GITHUB_TOKEN the caller already exported stands when .env does not provide one.
if [ -f .env ]; then
  env_file_token=$(grep -m1 '^GITHUB_TOKEN=' .env | cut -d= -f2-)
  # A dotenv-quoted value ("…" or '…') reaches release-it without its outer quotes.
  case $env_file_token in
    \"*\") env_file_token=${env_file_token#\"}; env_file_token=${env_file_token%\"} ;;
    \'*\') env_file_token=${env_file_token#\'}; env_file_token=${env_file_token%\'} ;;
  esac
  if [ -n "$env_file_token" ]; then
    GITHUB_TOKEN=$env_file_token
  fi
fi
if [ -z "${GITHUB_TOKEN:-}" ]; then
  echo 'GITHUB_TOKEN missing from .env (and not set in the environment)' >&2
  exit 1
fi
export GITHUB_TOKEN
exec npx release-it "$@"
