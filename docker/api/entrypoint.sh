#!/bin/sh
set -eu

wait_for_postgres() {
  python - <<'PY'
import os, time, sys
url = os.environ.get("DATABASE_URL", "")
if not url:
    sys.exit("DATABASE_URL is not set")
import psycopg2
deadline = time.time() + 60
last = None
while time.time() < deadline:
    try:
        conn = psycopg2.connect(url)
        conn.close()
        sys.exit(0)
    except Exception as exc:
        last = exc
        time.sleep(1)
print(f"Postgres not ready: {last}", file=sys.stderr)
sys.exit(1)
PY
}

if [ "${RUN_MIGRATIONS:-0}" = "1" ]; then
  echo "Waiting for Postgres…"
  wait_for_postgres
  echo "Running alembic upgrade head…"
  alembic upgrade head
fi

exec "$@"
