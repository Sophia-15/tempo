# Tempo Chess Backend (Go + SQLite WAL + Termux)

Backend modular em **Go** com **SQLite embutido em modo WAL** (`modernc.org/sqlite`, zero CGo), **Google OAuth 2.0 / OIDC + PKCE**, modo visitante (Guest) com migração idempotente do IndexedDB e camadas completas de segurança defensiva — projetado para rodar localmente com consumo mínimo de RAM em um celular Android via **Termux (ARM64)**.

## Desenvolvimento Local (Linux/macOS)

```bash
# 1. Copie e proteja o .env (opcional em dev; chaves efêmeras são geradas se vazio)
cp backend/.env.example backend/.env
chmod 600 backend/.env

# 2. Popule o catálogo no SQLite WAL (~4.8 MB, leva < 1s)
make -C backend seed

# 3. Suba a API Go (127.0.0.1:8080)
make -C backend run

# 4. Em outro terminal, suba o frontend Vite (proxy automático de /api/v1 -> 127.0.0.1:8080)
npm --prefix frontend run dev
```

## Configurando Google OAuth 2.0

1. Acesse o [Google Cloud Console](https://console.cloud.google.com/apis/credentials) e crie um **OAuth 2.0 Client ID** (tipo *Web application*).
2. Adicione a **Authorized redirect URI**:
   - Dev local: `http://localhost:5173/api/v1/auth/oauth/google/callback`
   - Termux local: `http://127.0.0.1:8080/api/v1/auth/oauth/google/callback`
   - Termux com Tailscale/Cloudflare HTTPS: `https://<seu-dominio>/api/v1/auth/oauth/google/callback`
3. Preencha no `backend/.env`:
   ```env
   TEMPO_GOOGLE_CLIENT_ID=...
   TEMPO_GOOGLE_CLIENT_SECRET=...
   TEMPO_GOOGLE_REDIRECT_URL=http://localhost:5173/api/v1/auth/oauth/google/callback
   TEMPO_ALLOWED_EMAILS=seu-email@gmail.com
   ```
   > **Recomendação de segurança**: mantenha `TEMPO_ALLOWED_EMAILS` preenchido com seu(s) e-mail(s) Google. Mesmo se você expuser o servidor por túnel HTTPS, nenhuma outra conta Google conseguirá autenticar (qualquer tentativa bloqueada fica registrada em `security_events`).

## Deploy no Celular (Termux ARM64)

Compile o frontend e os binários estáticos ARM64 (`CGO_ENABLED=0`) na sua máquina:

```bash
npm --prefix frontend run build
make -C backend build-termux
```

Copie para o celular (`~/tempo-chess/` no Termux):
- `backend/bin/tempo-api-arm64` → `~/tempo-chess/tempo-api`
- `backend/bin/tempo-seed-arm64` → `~/tempo-chess/tempo-seed`
- `backend/bin/tempo-backup-arm64` → `~/tempo-chess/tempo-backup`
- `frontend/dist/` → `~/tempo-chess/dist/`
- `backend/seeddata/` → `~/tempo-chess/seeddata/` (ou copie diretamente o `backend/data/tempo.db` já populado!)
- `backend/scripts/termux-setup.sh`

No Termux:

```bash
chmod +x ~/tempo-chess/tempo-api ~/tempo-chess/tempo-seed ~/tempo-chess/tempo-backup
bash ~/tempo-chess/termux-setup.sh
cd ~/tempo-chess && ./tempo-api
```

O binário único `tempo-api` serve tanto o frontend (`TEMPO_STATIC_DIR`) quanto a API (`/api/v1/*`) na **mesma origem**, preservando `COOP`/`COEP` para o Stockfish WASM e cookies `HttpOnly` + `SameSite=Lax`.

### Acesso Remoto Seguro (HTTPS)
- **Tailscale (recomendado)**: `tailscale serve https / http://127.0.0.1:8080` — cria HTTPS privado automático sem abrir nenhuma porta no roteador.
- Ative `TEMPO_COOKIE_SECURE=true`, atualize `TEMPO_PUBLIC_ORIGIN`, `TEMPO_ALLOWED_ORIGINS` e `TEMPO_GOOGLE_REDIRECT_URL` para sua URL `https://...` (isso ativa automaticamente HSTS e cookies com prefixo `__Host-`).

### Backup Quente (sem parar o servidor)

```bash
./tempo-backup -db ./data/tempo.db
```

Gera uma cópia consistente via `VACUUM INTO` com permissão `0600` em `./data/backups/`.

## Controles de Segurança Implementados
- **SQLite WAL endurecido**: diretório `0700`, arquivo `0600`, `synchronous=FULL`, `foreign_keys=ON`, pools separados (`Writer MaxOpenConns=1` com `BEGIN IMMEDIATE` + `Reader mode=ro`).
- **OAuth 2.0 + OIDC**: Authorization Code + PKCE (`S256`) + `state` single-use + `nonce` + validação JWKS + `email_verified` + allowlist `TEMPO_ALLOWED_EMAILS`.
- **Sessões & CSRF**: tokens opacos 256-bit armazenados como `HMAC-SHA256(token, SESSION_PEPPER)`, cookies `HttpOnly` (`__Host-` em HTTPS), rotação no login, expiração absoluta (30d) + inatividade (7d), CSRF em 2 camadas (`Origin`/`Sec-Fetch-Site` + `X-CSRF-Token` vinculado à sessão).
- **Hardening HTTP & Anti-DoS**: bind padrão `127.0.0.1`, CSP estrita com `'wasm-unsafe-eval'`, `COOP`/`COEP`, `nosniff`, `DENY`, HSTS, `Cache-Control: no-store`, rate limiting com teto de memória, `MaxBytesReader`, `DisallowUnknownFields`, anti-SSRF no Chess.com e audit log em `security_events`.
