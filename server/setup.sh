#!/usr/bin/env bash
# Instala o actualiza SantaShield en Ubuntu 24.04 (Lightsail). Idempotente.
# Uso (como root): HOST=... COGNITO_POOL=... COGNITO_CLIENT=... bash setup.sh /tmp/santashield.tgz
set -euo pipefail
: "${HOST:?}" "${COGNITO_POOL:?}" "${COGNITO_CLIENT:?}"
BUNDLE="$1"
APP=/opt/santashield
ENV=/etc/santashield.env
export DEBIAN_FRONTEND=noninteractive

if ! swapon --show | grep -q swapfile; then  # 1 GB de RAM: swap como colchón.
  fallocate -l 1G /swapfile && chmod 600 /swapfile && mkswap /swapfile && swapon /swapfile
  echo '/swapfile none swap sw 0 0' >> /etc/fstab
fi

if ! command -v caddy >/dev/null || ! command -v psql >/dev/null; then
  apt-get update -q
  apt-get install -yq postgresql caddy python3-venv unattended-upgrades
fi

id santashield >/dev/null 2>&1 || useradd --system --home "$APP" --shell /usr/sbin/nologin santashield
mkdir -p "$APP"
tar -xzf "$BUNDLE" -C "$APP"
chown -R root:root "$APP"
[ -d "$APP/.venv" ] || python3 -m venv "$APP/.venv"
"$APP/.venv/bin/pip" install -q --upgrade pip
"$APP/.venv/bin/pip" install -q -r "$APP/server/requirements.txt"

# Base de datos: solo escucha en localhost (configuración por defecto de Ubuntu).
sudo -u postgres psql -tAc "SELECT 1 FROM pg_database WHERE datname='santashield'" | grep -q 1 \
  || sudo -u postgres createdb santashield
sudo -u postgres "$APP/.venv/bin/python" "$APP/server/seed.py" "dbname=santashield host=/var/run/postgresql"

# Contraseñas por rol, generadas una sola vez y solo legibles por el servicio.
if [ ! -f "$ENV" ]; then
  umask 077
  {
    for role in gestion recuperacion ensayo monitor; do
      echo "DB_PASS_${role^^}=$(openssl rand -hex 24)"
    done
    echo "MONITOR_TOKEN=${MONITOR_TOKEN:-$(openssl rand -hex 32)}"
  } > "$ENV"
fi
# shellcheck disable=SC1090
set -a; . "$ENV"; set +a
for role in gestion recuperacion ensayo monitor; do
  var="DB_PASS_${role^^}"
  sudo -u postgres psql -q -d santashield -c "ALTER ROLE santa_${role} PASSWORD '${!var}'"
done
sed -i '/^COGNITO_\|^DB_HOST\|^DB_NAME\|^PRACTICE_RESET\|^WEB_DIR/d' "$ENV"
cat >> "$ENV" <<EOF
COGNITO_REGION=us-east-1
COGNITO_POOL=$COGNITO_POOL
COGNITO_CLIENT=$COGNITO_CLIENT
DB_HOST=127.0.0.1
DB_NAME=santashield
PRACTICE_RESET=true
WEB_DIR=$APP/web
EOF
chown root:santashield "$ENV" && chmod 640 "$ENV"

cat > /etc/systemd/system/santashield.service <<EOF
[Unit]
Description=SantaShield API y web
After=network.target postgresql.service
Requires=postgresql.service

[Service]
User=santashield
EnvironmentFile=$ENV
WorkingDirectory=$APP
ExecStart=$APP/.venv/bin/uvicorn server.app:app --host 127.0.0.1 --port 8000 --proxy-headers --no-server-header
Restart=always
RestartSec=2
NoNewPrivileges=true
ProtectSystem=strict
ProtectHome=true
PrivateTmp=true

[Install]
WantedBy=multi-user.target
EOF

cat > /etc/caddy/Caddyfile <<EOF
$HOST {
  encode zstd gzip
  header {
    Strict-Transport-Security "max-age=31536000"
    X-Content-Type-Options nosniff
    X-Frame-Options DENY
    Referrer-Policy no-referrer
    -Server
  }
  reverse_proxy 127.0.0.1:8000
}
EOF

# Copia lógica diaria de la base (además de las instantáneas de Lightsail).
cat > /etc/cron.daily/santashield-backup <<'EOF'
#!/bin/sh
mkdir -p /var/backups/santashield
sudo -u postgres pg_dump -Fc santashield > /var/backups/santashield/$(date +%F).dump
find /var/backups/santashield -name '*.dump' -mtime +7 -delete
EOF
chmod 755 /etc/cron.daily/santashield-backup

systemctl daemon-reload
systemctl enable --now santashield
systemctl restart santashield
systemctl reload caddy || systemctl restart caddy
sleep 2
curl -fsS http://127.0.0.1:8000/api/health
echo
