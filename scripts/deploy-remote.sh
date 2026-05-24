#!/usr/bin/env bash
set -euo pipefail

APP_DIR="/opt/yanjing-cs-baoyan"
ZIP_PATH="/tmp/yanjing-deploy.zip"
NGINX_DEFAULT="/etc/nginx/sites-available/default"
NGINX_BACKUP="/etc/nginx/sites-available/default.bak.yanjing"

if ! command -v unzip >/dev/null 2>&1; then
  sudo apt-get update
  sudo apt-get install -y unzip
fi

if ! command -v nginx >/dev/null 2>&1; then
  sudo apt-get update
  sudo apt-get install -y nginx
  sudo systemctl enable --now nginx
fi

sudo mkdir -p "$APP_DIR"
sudo find "$APP_DIR" -mindepth 1 -maxdepth 1 -exec rm -rf {} +
sudo unzip -o "$ZIP_PATH" -d "$APP_DIR" >/dev/null || {
  status=$?
  if [ "$status" -ne 1 ]; then
    exit "$status"
  fi
}
sudo chown -R ubuntu:ubuntu "$APP_DIR"

{
  printf 'Project: yanjing-cs-baoyan\n'
  printf 'Deployed at: %s\n' "$(date -Is)"
  printf 'Host: %s\n' "$(hostname)"
  printf 'App path: %s\n' "$APP_DIR"
  printf 'Serving mode: system nginx default IP site\n'
  printf 'Nginx config: %s\n' "$NGINX_DEFAULT"
  printf 'Public URL: http://152.136.100.178\n'
} | sudo tee "$APP_DIR/DEPLOYED_INFO.txt" >/dev/null

if [ -f "$NGINX_DEFAULT" ] && [ ! -f "$NGINX_BACKUP" ]; then
  sudo cp "$NGINX_DEFAULT" "$NGINX_BACKUP"
fi

sudo cp "$APP_DIR/scripts/nginx-yanjing-default.conf" "$NGINX_DEFAULT"
sudo nginx -t
sudo systemctl reload nginx
curl -I --max-time 10 http://127.0.0.1
