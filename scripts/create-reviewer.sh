#!/usr/bin/env bash
set -euo pipefail

REVIEW_USER="reviewer"
APP_DIR="/opt/yanjing-cs-baoyan"

KEY1="ssh-ed25519 AAAAC3NzaC1lZDI1NTE5AAAAIDuSpd2QiAYU0Er1upObsQitqG5JQ3senYa2imOvcDQl lbh@MacBookPro.local"
KEY2="ssh-ed25519 AAAAC3NzaC1lZDI1NTE5AAAAICsR0FbL2EzGpR8FytEKni4UFIznz8XiT+xHnX2puF/M di@Dis-MacBook-Air.local"

if ! id "$REVIEW_USER" >/dev/null 2>&1; then
  sudo useradd -m -s /bin/bash "$REVIEW_USER"
fi

sudo mkdir -p "/home/$REVIEW_USER/.ssh"
sudo touch "/home/$REVIEW_USER/.ssh/authorized_keys"

sudo grep -qxF "$KEY1" "/home/$REVIEW_USER/.ssh/authorized_keys" || \
  echo "$KEY1" | sudo tee -a "/home/$REVIEW_USER/.ssh/authorized_keys" >/dev/null

sudo grep -qxF "$KEY2" "/home/$REVIEW_USER/.ssh/authorized_keys" || \
  echo "$KEY2" | sudo tee -a "/home/$REVIEW_USER/.ssh/authorized_keys" >/dev/null

sudo chown -R "$REVIEW_USER:$REVIEW_USER" "/home/$REVIEW_USER/.ssh"
sudo chmod 700 "/home/$REVIEW_USER/.ssh"
sudo chmod 600 "/home/$REVIEW_USER/.ssh/authorized_keys"

{
  printf 'Reviewer account: %s\n' "$REVIEW_USER"
  printf 'Sudo access: no\n'
  printf 'Docker group: no\n'
  printf 'Project path: %s\n' "$APP_DIR"
  printf 'Useful commands:\n'
  printf '  cat %s/DEPLOYED_INFO.txt\n' "$APP_DIR"
  printf '  ls -la %s\n' "$APP_DIR"
  printf '  curl -I http://127.0.0.1\n'
  printf '  curl http://127.0.0.1/api/health\n'
  printf '  systemctl is-active nginx\n'
  printf '  systemctl is-active yanjing-cs-baoyan\n'
} | sudo tee "$APP_DIR/REVIEWER_README.txt" >/dev/null

sudo chown ubuntu:ubuntu "$APP_DIR/REVIEWER_README.txt" 2>/dev/null || true
sudo cp "$APP_DIR/REVIEWER_README.txt" "/home/$REVIEW_USER/README_REVIEW.txt"
sudo chown "$REVIEW_USER:$REVIEW_USER" "/home/$REVIEW_USER/README_REVIEW.txt"

id "$REVIEW_USER"
sudo wc -l "/home/$REVIEW_USER/.ssh/authorized_keys"
