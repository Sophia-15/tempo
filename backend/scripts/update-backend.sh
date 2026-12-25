#!/usr/bin/env bash
set -euo pipefail

# Tempo Chess — One-command backend updater (Termux & Linux)
#
# What it does:
#   1. git pull --ff-only
#   2. Detects what changed (backend code, migrations, seeddata/catalog)
#   3. Takes a hot SQLite backup if migrations or seeddata changed
#   4. Rebuilds tempo-api, tempo-seed, tempo-backup (while old server is still up)
#   5. Gracefully stops running tempo-api
#   6. Syncs binaries/seeddata (if running from ~/tempo-chess) & runs tempo-seed if needed
#   7. Starts tempo-api in background (migrations run automatically on startup)
#   8. Verifies /healthz responds 200 OK
#
# Usage:
#   ./backend/scripts/update-backend.sh            # auto-detects what changed
#   ./backend/scripts/update-backend.sh --force    # always rebuild & restart
#   ./backend/scripts/update-backend.sh --seed     # force rebuild, re-seed & restart
#
# Optional env overrides:
#   TEMPO_HOME=/path/to/app   (default: ~/tempo-chess if it has .env, else <repo>/backend)
#   TEMPO_BRANCH=main         (default: current git branch)

FORCE=0
FORCE_SEED=0
for arg in "$@"; do
  case "$arg" in
    --force|-f) FORCE=1 ;;
    --seed|-s)  FORCE=1; FORCE_SEED=1 ;;
    --help|-h)
      sed -n '3,22p' "$0" | sed 's/^# \{0,1\}//'
      exit 0
      ;;
    *)
      echo "Unknown option: $arg (use --force, --seed, or --help)" >&2
      exit 1
      ;;
  esac
done

SCRIPT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
REPO_DIR="$(cd "$SCRIPT_DIR/../.." && pwd)"
BACKEND_DIR="$REPO_DIR/backend"

# Auto-detect runtime directory (~/tempo-chess vs <repo>/backend)
if [ -n "${TEMPO_HOME:-}" ]; then
  APP_DIR="$TEMPO_HOME"
elif [ -f "$HOME/tempo-chess/.env" ] || [ -x "$HOME/tempo-chess/tempo-api" ]; then
  APP_DIR="$HOME/tempo-chess"
else
  APP_DIR="$BACKEND_DIR"
fi

SEPARATE_APP_DIR=0
if [ "$(cd "$APP_DIR" 2>/dev/null && pwd || echo "$APP_DIR")" != "$BACKEND_DIR" ]; then
  SEPARATE_APP_DIR=1
fi

if [ "$SEPARATE_APP_DIR" -eq 1 ]; then
  API_BIN="$APP_DIR/tempo-api"
  SEED_BIN="$APP_DIR/tempo-seed"
  BACKUP_BIN="$APP_DIR/tempo-backup"
  SEED_DIR="$APP_DIR/seeddata"
else
  API_BIN="$BACKEND_DIR/bin/tempo-api"
  SEED_BIN="$BACKEND_DIR/bin/tempo-seed"
  BACKUP_BIN="$BACKEND_DIR/bin/tempo-backup"
  SEED_DIR="$BACKEND_DIR/seeddata"
fi

# Read TEMPO_DB_PATH and TEMPO_ADDR from .env if present
ENV_FILE="$APP_DIR/.env"
read_env() {
  local key="$1"
  [ -f "$ENV_FILE" ] || return 0
  grep -E "^[[:space:]]*${key}=" "$ENV_FILE" | tail -n 1 | cut -d= -f2- | tr -d '\r' | sed 's/^["'\'']//; s/["'\'']$//'
}

DB_PATH="$(read_env TEMPO_DB_PATH)"
if [ -z "$DB_PATH" ]; then
  DB_PATH="$APP_DIR/data/tempo.db"
elif [[ "$DB_PATH" != /* ]]; then
  DB_PATH="$APP_DIR/$DB_PATH"
fi

ADDR="$(read_env TEMPO_ADDR)"
ADDR="${ADDR:-127.0.0.1:8080}"
HEALTH_URL="http://${ADDR}/healthz"
PID_FILE="$APP_DIR/tempo-api.pid"
LOG_FILE="$APP_DIR/tempo-api.log"

# Locate Go binary (Termux puts `go` in PATH; Linux often uses /usr/local/go/bin/go)
if command -v go >/dev/null 2>&1; then
  GO_BIN="$(command -v go)"
elif [ -x /usr/local/go/bin/go ]; then
  GO_BIN="/usr/local/go/bin/go"
else
  echo "ERROR: 'go' not found in PATH or /usr/local/go/bin/go." >&2
  exit 1
fi

echo "==> Repo:    $REPO_DIR"
echo "==> App dir: $APP_DIR"
echo "==> DB:      $DB_PATH"

# 1. Pull latest changes
cd "$REPO_DIR"
BRANCH="${TEMPO_BRANCH:-$(git rev-parse --abbrev-ref HEAD)}"
BEFORE_SHA="$(git rev-parse HEAD)"

echo "==> Pulling origin/$BRANCH..."
git pull --ff-only origin "$BRANCH"
AFTER_SHA="$(git rev-parse HEAD)"

CHANGED_FILES=""
if [ "$BEFORE_SHA" != "$AFTER_SHA" ]; then
  CHANGED_FILES="$(git diff --name-only "$BEFORE_SHA" "$AFTER_SHA")"
  echo "==> Updated ${BEFORE_SHA:0:7} -> ${AFTER_SHA:0:7}"
else
  echo "==> Already up to date (${AFTER_SHA:0:7})."
fi

NEED_BUILD=0
NEED_SEED=0
NEED_MIGRATE=0

if [ "$FORCE" -eq 1 ] || [ ! -x "$API_BIN" ]; then
  NEED_BUILD=1
fi
if [ "$FORCE_SEED" -eq 1 ]; then
  NEED_SEED=1
fi

if [ -n "$CHANGED_FILES" ]; then
  if printf '%s\n' "$CHANGED_FILES" | grep -q '^backend/'; then
    NEED_BUILD=1
  fi
  if printf '%s\n' "$CHANGED_FILES" | grep -Eq '^backend/(seeddata/|internal/catalog/)'; then
    NEED_SEED=1
  fi
  if printf '%s\n' "$CHANGED_FILES" | grep -q '^backend/migrations/'; then
    NEED_MIGRATE=1
  fi
fi

# Check if tempo-api is currently running
is_running() {
  if [ -f "$PID_FILE" ] && kill -0 "$(cat "$PID_FILE")" 2>/dev/null; then
    return 0
  fi
  pgrep -f '(^|/)tempo-api([[:space:]]|$)' >/dev/null 2>&1
}

if [ "$NEED_BUILD" -eq 0 ] && [ "$NEED_SEED" -eq 0 ] && [ "$NEED_MIGRATE" -eq 0 ]; then
  if is_running; then
    echo "==> No backend changes detected and tempo-api is already running. Nothing to do!"
    echo "    (Run with --force to rebuild/restart anyway, or --seed to re-seed.)"
    exit 0
  else
    echo "==> No backend changes, but tempo-api is not running. Starting it..."
  fi
fi

# 2. Hot backup before any DB schema migration or re-seed
if { [ "$NEED_SEED" -eq 1 ] || [ "$NEED_MIGRATE" -eq 1 ]; } && [ -f "$DB_PATH" ] && [ -x "$BACKUP_BIN" ]; then
  echo "==> Taking hot SQLite backup before database update..."
  "$BACKUP_BIN" -db "$DB_PATH"
fi

# 3. Build new binaries while the old server is still running
if [ "$NEED_BUILD" -eq 1 ]; then
  echo "==> Building Go binaries with $GO_BIN..."
  make -C "$BACKEND_DIR" GO="$GO_BIN" build
fi

# 4. Stop running tempo-api gracefully
stop_api() {
  local pids=()
  if [ -f "$PID_FILE" ]; then
    local p
    p="$(cat "$PID_FILE" 2>/dev/null || true)"
    if [ -n "$p" ] && kill -0 "$p" 2>/dev/null; then
      pids+=("$p")
    fi
  fi
  while IFS= read -r p; do
    [ -n "$p" ] && pids+=("$p")
  done < <(pgrep -f '(^|/)tempo-api([[:space:]]|$)' 2>/dev/null || true)

  if [ "${#pids[@]}" -eq 0 ]; then
    rm -f "$PID_FILE"
    return 0
  fi

  echo "==> Stopping tempo-api (PID: ${pids[*]})..."
  kill -TERM "${pids[@]}" 2>/dev/null || true

  for _ in $(seq 1 20); do
    if ! is_running; then
      rm -f "$PID_FILE"
      return 0
    fi
    sleep 0.5
  done

  echo "==> Graceful stop timed out; sending SIGKILL..."
  kill -KILL "${pids[@]}" 2>/dev/null || true
  rm -f "$PID_FILE"
  sleep 0.5
}

stop_api

# 5. Copy binaries (and seeddata if needed) when running out of a separate APP_DIR
if [ "$SEPARATE_APP_DIR" -eq 1 ]; then
  mkdir -p "$APP_DIR" "$(dirname "$DB_PATH")"
  if [ "$NEED_BUILD" -eq 1 ]; then
    echo "==> Installing updated binaries into $APP_DIR..."
    cp "$BACKEND_DIR/bin/tempo-api" "$API_BIN"
    cp "$BACKEND_DIR/bin/tempo-seed" "$SEED_BIN"
    cp "$BACKEND_DIR/bin/tempo-backup" "$BACKUP_BIN"
    chmod +x "$API_BIN" "$SEED_BIN" "$BACKUP_BIN"
  fi
  if [ "$NEED_SEED" -eq 1 ] && [ -d "$BACKEND_DIR/seeddata" ]; then
    echo "==> Syncing seeddata into $SEED_DIR..."
    mkdir -p "$SEED_DIR"
    cp -r "$BACKEND_DIR/seeddata/." "$SEED_DIR/"
  fi
fi

# 6. Run tempo-seed if seeddata or catalog changed
if [ "$NEED_SEED" -eq 1 ]; then
  echo "==> Running tempo-seed against $DB_PATH..."
  "$SEED_BIN" -db "$DB_PATH" -public "$SEED_DIR"
fi

# 7. Start tempo-api (SQLite migrations in backend/migrations/ run automatically on startup)
if [ "$NEED_MIGRATE" -eq 1 ]; then
  echo "==> New SQLite migration(s) detected — tempo-api will apply them automatically on startup."
fi

echo "==> Starting tempo-api..."
(
  cd "$APP_DIR"
  nohup "$API_BIN" </dev/null >>"$LOG_FILE" 2>&1 &
  echo $! >"$PID_FILE"
)

# 8. Health check
echo "==> Waiting for $HEALTH_URL..."
for _ in $(seq 1 20); do
  if command -v curl >/dev/null 2>&1; then
    if curl -fsS "$HEALTH_URL" >/dev/null 2>&1; then
      echo "==> tempo-api is UP (PID $(cat "$PID_FILE"))! Logs: $LOG_FILE"
      exit 0
    fi
  elif kill -0 "$(cat "$PID_FILE")" 2>/dev/null; then
    sleep 1
    echo "==> tempo-api started (PID $(cat "$PID_FILE")). Logs: $LOG_FILE"
    exit 0
  fi

  if ! kill -0 "$(cat "$PID_FILE")" 2>/dev/null; then
    echo "ERROR: tempo-api exited unexpectedly! Last 30 lines of $LOG_FILE:" >&2
    tail -n 30 "$LOG_FILE" >&2 || true
    exit 1
  fi
  sleep 0.5
done

echo "WARNING: tempo-api is running (PID $(cat "$PID_FILE")) but $HEALTH_URL did not respond in time." >&2
echo "Check logs: tail -n 30 $LOG_FILE" >&2
exit 1
