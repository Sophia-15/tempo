#!/data/data/com.termux/files/usr/bin/bash
set -euo pipefail

# Tempo Chess — Secure Termux Setup Script (Android ARM64)
# Usage: bash scripts/termux-setup.sh

APP_DIR="${TEMPO_HOME:-$HOME/tempo-chess}"
DATA_DIR="$APP_DIR/data"
ENV_FILE="$APP_DIR/.env"

echo "==> Setting up Tempo Chess in $APP_DIR"
mkdir -p "$APP_DIR" "$DATA_DIR" "$DATA_DIR/backups"
chmod 700 "$APP_DIR" "$DATA_DIR" "$DATA_DIR/backups"

if [ ! -f "$ENV_FILE" ]; then
  if command -v openssl >/dev/null 2>&1; then
    PEPPER=$(openssl rand -hex 32)
    ENCKEY=$(openssl rand -hex 32)
  else
    PEPPER=$(head -c 32 /dev/urandom | od -An -tx1 | tr -d ' \n')
    ENCKEY=$(head -c 32 /dev/urandom | od -An -tx1 | tr -d ' \n')
  fi

  umask 077
  cat > "$ENV_FILE" <<EOF
# Tempo Chess — Termux Production Config (0600 permissions)
TEMPO_ENV=production
TEMPO_ADDR=127.0.0.1:8080
TEMPO_DB_PATH=$DATA_DIR/tempo.db
TEMPO_STATIC_DIR=$APP_DIR/dist

# Replace with your Tailscale HTTPS URL or localhost URL:
TEMPO_PUBLIC_ORIGIN=http://127.0.0.1:8080
TEMPO_ALLOWED_ORIGINS=http://127.0.0.1:8080
TEMPO_COOKIE_SECURE=false

# Generated 256-bit secrets (NEVER share or commit):
TEMPO_SESSION_PEPPER=$PEPPER
TEMPO_ENCRYPTION_KEY=$ENCKEY

# Google OAuth 2.0 (fill from Google Cloud Console):
TEMPO_GOOGLE_CLIENT_ID=
TEMPO_GOOGLE_CLIENT_SECRET=
TEMPO_GOOGLE_REDIRECT_URL=http://127.0.0.1:8080/api/v1/auth/oauth/google/callback

# Recommended personal lock: restrict Google login to your own email(s):
TEMPO_ALLOWED_EMAILS=

# Optional AI puzzle coach (Gemini AI Studio free tier by default):
# Get a free key at https://aistudio.google.com/apikey
TEMPO_AI_PROVIDER=gemini
TEMPO_AI_MODEL=gemini-flash-latest
TEMPO_AI_API_KEY=
EOF
  chmod 600 "$ENV_FILE"
  echo "==> Created private $ENV_FILE (0600) with fresh 256-bit secrets."
else
  chmod 600 "$ENV_FILE"
  echo "==> Keeping existing $ENV_FILE (enforced 0600)."
fi

if [ -x "$APP_DIR/tempo-seed" ] && [ -d "$APP_DIR/seeddata" ]; then
  echo "==> Seeding SQLite WAL catalog..."
  "$APP_DIR/tempo-seed" -db "$DATA_DIR/tempo.db" -public "$APP_DIR/seeddata"
fi

echo ""
echo "Setup complete! Next steps:"
echo "  1. Edit $ENV_FILE to add your Google OAuth credentials and TEMPO_ALLOWED_EMAILS."
echo "  2. If exposing remotely, use Tailscale Serve (HTTPS) and set TEMPO_COOKIE_SECURE=true."
echo "  3. Start Tempo (1 single binary serves both SPA and API):"
echo "       cd $APP_DIR && ./tempo-api"
echo "  4. Hot backup anytime without stopping the server:"
echo "       $APP_DIR/tempo-backup -db $DATA_DIR/tempo.db"
