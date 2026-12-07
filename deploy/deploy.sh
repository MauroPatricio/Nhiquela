#!/usr/bin/env bash
set -euo pipefail

# ==============================================================================
# Nhiquela Ecosystem — Script de Deploy para Producao (Linux / Ubuntu / Debian)
# ==============================================================================
# Variaveis opcionais de ambiente:
#   APP_DIR=/var/www/Nhiquela
#   BRANCH=main
#   PM2_APP=nhiquela-backend
#   VITE_API_URL=https://api.nhiquelaservicos.com
#   API_BASE_URL=https://api.nhiquelaservicos.com/api
#   SKIP_GIT=1     (nao executa git pull)
#   SKIP_NGINX=1   (nao testa/recarrega Nginx)
# ==============================================================================

SCRIPT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
APP_DIR="${APP_DIR:-$(cd "$SCRIPT_DIR/.." && pwd)}"
BRANCH="${BRANCH:-main}"
PM2_APP="${PM2_APP:-nhiquela-backend}"
VITE_API_URL="${VITE_API_URL:-https://api.nhiquelaservicos.com}"
API_BASE_URL="${API_BASE_URL:-${VITE_API_URL}/api}"
SKIP_GIT="${SKIP_GIT:-0}"
SKIP_NGINX="${SKIP_NGINX:-0}"

DO_BACKEND=0
DO_WEB=0
DO_PWAS=0

log() {
  printf '\n[DEPLOY %s] %s\n' "$(date '+%Y-%m-%d %H:%M:%S')" "$*"
}

fail() {
  printf '\n[ERRO] %s\n' "$*" >&2
  exit 1
}

usage() {
  cat <<EOF
Uso: $(basename "$0") [opcoes]

Opcoes:
  --all         Faz deploy de Backend, Web e das 3 PWAs (padrao se omitido)
  --backend     Atualiza e reinicia apenas o Backend (PM2)
  --web         Faz build apenas do nhiquelaweb (Vite)
  --pwas        Faz build apenas das 3 PWAs (nhiquela, nhiquelaseller, nhiqueladriver)
  --skip-git    Salta o passo de git pull
  --skip-nginx  Salta validacao/reload do Nginx
  -h, --help    Mostra esta ajuda
EOF
}

if [ "$#" -eq 0 ]; then
  DO_BACKEND=1
  DO_WEB=1
  DO_PWAS=1
else
  for arg in "$@"; do
    case "$arg" in
      --all)
        DO_BACKEND=1
        DO_WEB=1
        DO_PWAS=1
        ;;
      --backend)
        DO_BACKEND=1
        ;;
      --web)
        DO_WEB=1
        ;;
      --pwas)
        DO_PWAS=1
        ;;
      --skip-git)
        SKIP_GIT=1
        ;;
      --skip-nginx)
        SKIP_NGINX=1
        ;;
      -h|--help)
        usage
        exit 0
        ;;
      *)
        fail "Opcao desconhecida: $arg"
        ;;
    esac
  done
fi

[ -d "$APP_DIR" ] || fail "Diretorio APP_DIR nao encontrado: $APP_DIR"

if [ "$SKIP_GIT" != "1" ] && [ -d "$APP_DIR/.git" ]; then
  log "Atualizando repositorio em $APP_DIR (branch: $BRANCH)..."
  cd "$APP_DIR"
  git fetch origin "$BRANCH"
  git pull --ff-only origin "$BRANCH"
else
  log "Saltando git pull (SKIP_GIT=$SKIP_GIT)."
fi

deploy_backend() {
  local dir="$APP_DIR/backend"
  [ -d "$dir" ] || fail "Pasta backend nao encontrada: $dir"
  log "Deploy Backend ($dir)..."
  cd "$dir"

  if [ ! -f ".env.production" ]; then
    if [ -f ".env" ]; then
      log "Aviso: .env.production nao encontrado — usando fallback para .env."
    else
      log "AVISO: nem .env.production nem .env encontrado em $dir — certifique-se de configurar as variaveis de producao."
    fi
  fi

  npm install --omit=dev --legacy-peer-deps --no-audit --no-fund

  if command -v pm2 >/dev/null 2>&1; then
    if pm2 describe "$PM2_APP" >/dev/null 2>&1; then
      NODE_ENV=production pm2 restart "$PM2_APP" --update-env
    else
      NODE_ENV=production pm2 start index.js --name "$PM2_APP"
    fi
    pm2 save
  else
    fail "PM2 nao encontrado no PATH. Instale com: npm install -g pm2"
  fi
}

deploy_web() {
  local dir="$APP_DIR/nhiquelaweb"
  [ -d "$dir" ] || fail "Pasta nhiquelaweb nao encontrada: $dir"
  log "Build Web ($dir)..."
  cd "$dir"

  npm install --legacy-peer-deps --no-audit --no-fund

  if ! VITE_API_URL="$VITE_API_URL" npm run build; then
    log "Falha inicial no Vite build (possivel bug de opcional Linux no Rollup). A reinstalar dependencias..."
    rm -rf node_modules package-lock.json
    npm install --legacy-peer-deps --no-audit --no-fund
    VITE_API_URL="$VITE_API_URL" npm run build
  fi

  [ -f "$dir/dist/index.html" ] || fail "Build nhiquelaweb concluido sem dist/index.html"
  log "nhiquelaweb compilado com sucesso em $dir/dist"
}

verify_pwa_dist() {
  local pwa_dir="$1"
  local req_file
  for req_file in index.html manifest.json sw.js leaflet.css; do
    if [ ! -f "$pwa_dir/dist/$req_file" ]; then
      fail "Ficheiro obrigatorio PWA em falta: $pwa_dir/dist/$req_file"
    fi
  done
}

deploy_pwas() {
  local app
  for app in nhiquela nhiquelaseller nhiqueladriver; do
    local dir="$APP_DIR/$app"
    [ -d "$dir" ] || fail "Pasta PWA nao encontrada: $dir"
    log "Build PWA [$app] (API: $API_BASE_URL)..."
    cd "$dir"

    npm install --legacy-peer-deps --no-audit --no-fund
    NODE_ENV=production EXPO_PUBLIC_API_URL="$API_BASE_URL" EXPO_PUBLIC_SOCKET_URL="$VITE_API_URL" REACT_APP_SOCKET_URL="$VITE_API_URL" npm run build:web
    verify_pwa_dist "$dir"
    log "PWA [$app] pronto e validado em $dir/dist"
  done
}

reload_nginx() {
  if [ "$SKIP_NGINX" = "1" ]; then
    log "Saltando validacao/reload do Nginx (SKIP_NGINX=1)."
    return 0
  fi

  if command -v nginx >/dev/null 2>&1; then
    log "Validando e recarregando Nginx..."
    if [ "$(id -u)" -eq 0 ]; then
      nginx -t && systemctl reload nginx
    elif command -v sudo >/dev/null 2>&1; then
      sudo nginx -t && sudo systemctl reload nginx
    else
      log "AVISO: Sem permissao root/sudo para executar nginx -t / reload."
    fi
  else
    log "Nginx nao encontrado neste ambiente — passo ignorado."
  fi
}

[ "$DO_BACKEND" -eq 1 ] && deploy_backend
[ "$DO_WEB" -eq 1 ] && deploy_web
[ "$DO_PWAS" -eq 1 ] && deploy_pwas
reload_nginx

log "Deploy concluido com sucesso!"
