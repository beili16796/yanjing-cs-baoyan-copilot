#!/usr/bin/env bash
set -euo pipefail

APP_DIR="/opt/yanjing-cs-baoyan"
ZIP_PATH="/tmp/yanjing-deploy.zip"
NGINX_DEFAULT="/etc/nginx/sites-available/default"
NGINX_BACKUP="/etc/nginx/sites-available/default.bak.yanjing"
SERVICE_FILE="/etc/systemd/system/yanjing-cs-baoyan.service"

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
  printf 'Serving mode: systemd node service behind system nginx\n'
  printf 'Nginx config: %s\n' "$NGINX_DEFAULT"
  printf 'Systemd service: %s\n' "$SERVICE_FILE"
  printf 'LLM base URL: %s\n' "https://ai.space.cx/v1"
  printf 'LLM model: %s\n' "gpt-5.4"
  printf 'LLM reasoning effort: %s\n' "medium"
  printf 'API key configured: %s\n' "$(sudo sh -c "test -f /etc/yanjing-cs-baoyan.env && grep -q 'YANJING_API_KEY=' /etc/yanjing-cs-baoyan.env" && echo yes || echo no)"
  printf 'Public URL: http://152.136.100.178\n'
} | sudo tee "$APP_DIR/DEPLOYED_INFO.txt" >/dev/null

if [ -f "$NGINX_DEFAULT" ] && [ ! -f "$NGINX_BACKUP" ]; then
  sudo cp "$NGINX_DEFAULT" "$NGINX_BACKUP"
fi

sudo cp "$APP_DIR/scripts/nginx-yanjing-default.conf" "$NGINX_DEFAULT"
sudo cp "$APP_DIR/scripts/yanjing.service" "$SERVICE_FILE"
sudo systemctl daemon-reload
sudo systemctl enable --now yanjing-cs-baoyan
sudo systemctl restart yanjing-cs-baoyan
sudo nginx -t
sudo systemctl reload nginx

wait_for_url() {
  url="$1"
  for _ in $(seq 1 20); do
    if curl -fsS --max-time 5 "$url" >/dev/null; then
      return 0
    fi
    sleep 1
  done
  curl -fsS --max-time 10 "$url" >/dev/null
}

wait_for_url http://127.0.0.1:4173/api/health
wait_for_url http://127.0.0.1
