# Snaketopia, family server

    sudo ./install.sh

It prints the address to open. Everyone opens it, types a name and taps **Play together**. The menu has a code to scan for the next person.

- **Just try it, no install:** `node server.js` (needs Node 18 or newer, and `npm install` once)
- **Logs:** `journalctl -u snaketopia -f`
- **Firewall:** `sudo ufw allow 8090/tcp`
- **VPN family:** they open the box's VPN address with `:8090`. The code on their screen shows whichever address they used.
- **Settings** in `/etc/systemd/system/snaketopia.service`: `PORT`, `PUBLIC_URL` (a nicer join address). Then `sudo systemctl daemon-reload && sudo systemctl restart snaketopia`.
- **Update:** run `install.sh` again after changing the game. It copies the files to `/opt/snaketopia` and restarts the service, which ends any game in progress. It also rewrites the settings above, except a port given as `sudo PORT=9000 ./install.sh`.

## How it works

The rules in `../sim.js` run on the server, so everyone sees the same bonks. Browsers send where they want to steer, and 30 times a second get back where every snake is. The first player on an empty island picks how the computer snakes behave.

If a phone locks, someone pauses or the Wi-Fi drops, their snake steers itself for 45 seconds and is still theirs when they return in that time.
