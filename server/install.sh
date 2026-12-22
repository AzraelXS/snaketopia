#!/usr/bin/env bash
# Installs or updates Snaketopia as a service that starts on boot. Run: sudo ./install.sh   (other port: sudo PORT=9000 ./install.sh)
set -euo pipefail
[ "$EUID" -eq 0 ] || { echo "Run it with sudo: sudo ./install.sh"; exit 1; }
PORT="${PORT:-8090}"; HERE="$(cd "$(dirname "$0")" && pwd)"
NODE="$(command -v node || true)"
if [ -z "$NODE" ]; then
  if command -v apt-get >/dev/null; then
    echo "Node.js isn't installed yet, installing it..."
    apt-get update -q || echo "(apt-get update reported errors, usually a broken extra repository. Trying the install anyway.)"
    apt-get install -y -q nodejs || { echo "Couldn't install Node.js. Try: sudo apt install nodejs, then run this again."; exit 1; }
    NODE="$(command -v node)"
  else echo "Install Node.js 18 or newer first, then run this again."; exit 1; fi
fi
[ "$("$NODE" -p 'process.versions.node.split(".")[0]')" -ge 18 ] || { echo "Node $("$NODE" -v) is too old, 18 or newer is needed."; exit 1; }
case "$NODE" in /home/*|/root/*) echo "Node is inside a home folder ($NODE), where the service can't reach it. Install it system-wide (for example: sudo apt install nodejs)."; exit 1;; esac
[ -d "$HERE/node_modules/ws" ] || { echo "The server's two libraries are missing. Run this first, without sudo: (cd '$HERE' && npm install)"; exit 1; }
# same layout as the project: the game files, with server/ beside them
mkdir -p /opt/snaketopia/server /opt/snaketopia/docs
cp "$HERE"/../{index.html,welcome.html,sim.js,net.js,game.js} /opt/snaketopia/
cp "$HERE"/../docs/screenshot.png /opt/snaketopia/docs/
cp -r "$HERE"/{server.js,package.json,node_modules} /opt/snaketopia/server/
chmod -R a+rX /opt/snaketopia
cat > /etc/systemd/system/snaketopia.service <<UNIT
[Unit]
Description=Snaketopia family snake server
After=network-online.target
Wants=network-online.target

[Service]
ExecStart=$NODE /opt/snaketopia/server/server.js
Environment=PORT=$PORT
DynamicUser=yes
Restart=always
RestartSec=2

[Install]
WantedBy=multi-user.target
UNIT
systemctl daemon-reload && systemctl enable snaketopia && systemctl restart snaketopia && sleep 1
systemctl --no-pager --lines=3 status snaketopia
if command -v ufw >/dev/null && ufw status | grep -q "Status: active"; then echo; echo "The firewall is on. To let phones in: sudo ufw allow $PORT/tcp"; fi
