#!/usr/bin/env bash
# Wait until no ingest runs on the production VM. Restarting the app container
# kills a running ingest and loses that day's remaining sources.
#
# Exit 0: safe to deploy. Exit 1: still running after MAX_WAIT_SECONDS, or the
# check itself keeps failing (never treated as "no ingest").
#
# Required: VM_USER, VM_HOST, VM_BASE_DIR.
set -uo pipefail

POLL_SECONDS="${POLL_SECONDS:-60}"
MAX_WAIT_SECONDS="${MAX_WAIT_SECONDS:-20400}" # 5 h 40 min: a job ends at 6 h
INGEST_CRON_HOUR="${INGEST_CRON_HOUR:-4}"     # UTC, as in docker-compose.prod.yml
MAX_FAILURES=5

# Advisory lock taken by src/ingest/lock.ts.
SQL="SELECT count(*) FROM pg_locks WHERE locktype = 'advisory' AND classid = 4277 AND objid = 1 AND objsubid = 2 AND granted"

FORCE_HINT="To deploy anyway: cancel this run and any queued one, then start the Deploy workflow by hand with 'force' checked."

running_ingests() {
  ssh -o ConnectTimeout=15 -o ServerAliveInterval=15 "${VM_USER}@${VM_HOST}" \
    "cd ${VM_BASE_DIR} && docker compose --env-file ${VM_BASE_DIR}/.env -p licita \
      -f app/docker-compose.prod.yml -f app/docker-compose.cohost.yml \
      exec -T db psql -U licita -d licita -tA" <<<"$SQL;" | tr -d '[:space:]'
}

# From 15 minutes before the daily start until 2 minutes after it: a restart now
# would arm the scheduler for the next day and skip this one.
about_to_start() {
  local now minutes start diff
  now="${NOW_UTC:-$(date -u +%H:%M)}"
  minutes=$((10#${now%%:*} * 60 + 10#${now##*:}))
  start=$((10#$INGEST_CRON_HOUR * 60))
  diff=$(((minutes - start + 1440) % 1440))
  ((diff >= 1425 || diff < 2))
}

failures=0
SECONDS=0
while true; do
  count="$(running_ingests)" || count=""
  if [[ ! "$count" =~ ^[0-9]+$ ]]; then
    failures=$((failures + 1))
    echo "Could not check for a running ingest (${failures}/${MAX_FAILURES})."
    if ((failures >= MAX_FAILURES)); then
      echo "::error::Could not tell whether an ingest is running. ${FORCE_HINT}"
      exit 1
    fi
    sleep "$POLL_SECONDS"
    continue
  fi
  failures=0

  if ((count > 0)); then
    reason="An ingest is running"
  elif about_to_start; then
    reason="The daily ingest is about to start"
  else
    echo "No ingest is running."
    exit 0
  fi

  if ((SECONDS >= MAX_WAIT_SECONDS)); then
    echo "::error::${reason}; stopped waiting after ${SECONDS}s. ${FORCE_HINT}"
    exit 1
  fi
  echo "$(date -u +%H:%M) UTC: ${reason}. Checking again in ${POLL_SECONDS}s. ${FORCE_HINT}"
  sleep "$POLL_SECONDS"
done
