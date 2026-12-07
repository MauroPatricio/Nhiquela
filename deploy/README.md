# Kit de Deploy em Produção — Nhiquela

Esta pasta contém os ficheiros prontos para colocar em produção o **Backend**, o **Site/Marketplace Web (`nhiquelaweb`)** e as **3 PWAs (`nhiquela`, `nhiquelaseller`, `nhiqueladriver`)** num servidor Linux (Ubuntu/Debian) com **Nginx**, **PM2** e **Certbot (SSL/HTTPS)**.

---

## Estrutura
- `nginx/nhiquela-api.conf` — Reverse proxy para a API Node.js (`api.nhiquelaservicos.com` → `127.0.0.1:5000`, com suporte a WebSockets/Socket.IO e uploads até `50M`).
- `nginx/nhiquela-web.conf` — Servidor estático SPA para o portal e marketplace (`nhiquelaservicos.com` e `www.nhiquelaservicos.com` → `nhiquelaweb/dist`).
- `nginx/nhiquela-pwas.conf` — Servidor estático para as 3 PWAs:
  - `cliente.nhiquelaservicos.com` → `nhiquela/dist` (Cliente)
  - `fornecedor.nhiquelaservicos.com` → `nhiquelaseller/dist` (Fornecedor)
  - `motorista.nhiquelaservicos.com` → `nhiqueladriver/dist` (Motorista)
- `deploy.sh` — Script automatizado de atualização, build, validação dos artefactos PWA (`manifest.json`, `sw.js`, `leaflet.css`) e reload do Nginx.

---

## Configuração Inicial no Servidor Linux

Assumindo o projeto clonado em `/var/www/Nhiquela`:

### 1. Configurar variáveis de produção do Backend
Garanta que existe `/var/www/Nhiquela/backend/.env.production` com `MONGODB_URI`, `JWT_SECRET`, `PORT=5000`, `REDIS_URL` (opcional) e credenciais **M-Pesa / e-Mola**.

### 2. Instalar configurações do Nginx
```bash
sudo cp /var/www/Nhiquela/deploy/nginx/nhiquela-api.conf /etc/nginx/sites-available/
sudo cp /var/www/Nhiquela/deploy/nginx/nhiquela-web.conf /etc/nginx/sites-available/
sudo cp /var/www/Nhiquela/deploy/nginx/nhiquela-pwas.conf /etc/nginx/sites-available/

sudo ln -sf /etc/nginx/sites-available/nhiquela-api.conf /etc/nginx/sites-enabled/
sudo ln -sf /etc/nginx/sites-available/nhiquela-web.conf /etc/nginx/sites-enabled/
sudo ln -sf /etc/nginx/sites-available/nhiquela-pwas.conf /etc/nginx/sites-enabled/

sudo nginx -t && sudo systemctl reload nginx
```

### 3. Ativar HTTPS (Obrigatório para PWA e GPS)
```bash
sudo certbot --nginx \
  -d nhiquelaservicos.com -d www.nhiquelaservicos.com \
  -d api.nhiquelaservicos.com \
  -d cliente.nhiquelaservicos.com \
  -d fornecedor.nhiquelaservicos.com \
  -d motorista.nhiquelaservicos.com
```

### 4. Dar permissão de execução ao script de deploy
```bash
chmod +x /var/www/Nhiquela/deploy/deploy.sh
```

---

## Como Executar Deploys Futuros

```bash
# Deploy completo (git pull + backend + web + 3 PWAs + reload Nginx)
/var/www/Nhiquela/deploy/deploy.sh

# Apenas Backend
/var/www/Nhiquela/deploy/deploy.sh --backend

# Apenas Web (Landing Page / Marketplace / Admin)
/var/www/Nhiquela/deploy/deploy.sh --web

# Apenas as 3 PWAs
/var/www/Nhiquela/deploy/deploy.sh --pwas

# Sem git pull (ex.: testar build local no servidor)
/var/www/Nhiquela/deploy/deploy.sh --skip-git
```
