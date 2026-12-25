#!/usr/bin/env bash
# Provision a Spacer car Pi: home Wi-Fi, desktop, VNC autostart (-fg unit), Python stack, GPIO/SPI/UART, vcio, watchdog v2. Run on the Pi as ubuntu AFTER the g_serial unlock and home Wi-Fi are up. Idempotent. NEVER rely on cloud-init packages: — the image-build apt failure (exit 100, 2025-08-05) poisons the once-per-instance semaphore forever; everything installs manually here.
set -euo pipefail
HOME_SSID="${HOME_SSID:-SPSETUP-F985}"
HOME_PSK="${HOME_PSK:-creak5291common}"
VNC_PW="${VNC_PW:-1234}"
RES="${VNC_RES:-1280x800}"

echo "[1/9] clock gate: apt before timesync breaks TLS on RTC-less Pis"
for i in $(seq 1 60); do timedatectl show -p NTPSynchronized --value | grep -q yes && break; sleep 2; done
timedatectl show -p NTPSynchronized --value | grep -q yes || { echo "FATAL: clock not synced, refusing apt"; exit 1; }

echo "[2/9] apt: desktop, vnc, python, gpio, naming, wifi tools"
sudo apt-get update -q
sudo DEBIAN_FRONTEND=noninteractive apt-get install -yq --no-install-recommends xfce4 xfce4-terminal xterm tigervnc-standalone-server tigervnc-common tigervnc-tools dbus-x11 python3-pip python3-venv python3-numpy python3-scipy python3-serial python3-libgpiod i2c-tools git avahi-daemon libnss-mdns iw rfkill iputils-arping

echo "[3/9] home netplan: SPSETUP only, mac dhcp-id (cloned cards share machine-id -> DUID collision), cloud-init network disabled"
echo 'network: {config: disabled}' | sudo tee /etc/cloud/cloud.cfg.d/99-disable-network-config.cfg >/dev/null
sudo tee /etc/netplan/90-spsetup.yaml >/dev/null <<EOF
network:
  version: 2
  renderer: networkd
  wifis:
    wlan0:
      dhcp4: true
      optional: true
      dhcp-identifier: mac
      regulatory-domain: CA
      access-points:
        "$HOME_SSID":
          auth:
            key-management: psk
            password: "$HOME_PSK"
EOF
sudo chmod 600 /etc/netplan/90-spsetup.yaml
sudo rm -f /etc/netplan/70-wifi.yaml
sudo netplan generate && sudo netplan apply

echo "[4/9] vnc password and xstartup"
mkdir -p ~/.vnc
printf '%s\n' "$VNC_PW" | vncpasswd -f > ~/.vnc/passwd
chmod 600 ~/.vnc/passwd
printf '#!/bin/sh\nexport XDG_SESSION_TYPE=x11\nexec dbus-launch --exit-with-session startxfce4\n' > ~/.vnc/xstartup
chmod +x ~/.vnc/xstartup

echo "[5/9] systemd unit vncserver@1: Type=exec + -fg (real MainPID, clean stop; noble wrapper supports -fg, verified live on car1)"
sudo tee /etc/systemd/system/vncserver@.service >/dev/null <<EOF
[Unit]
Description=TigerVNC server on display %i
After=network.target

[Service]
Type=exec
User=ubuntu
Group=ubuntu
ExecStartPre=-/usr/bin/vncserver -kill :%i
ExecStart=/usr/bin/vncserver :%i -geometry ${RES} -localhost no -fg
ExecStop=/usr/bin/vncserver -kill :%i
Restart=on-failure
RestartSec=3

[Install]
WantedBy=multi-user.target
EOF
sudo systemctl daemon-reload
sudo systemctl enable vncserver@1.service
sudo systemctl restart vncserver@1.service || true

echo "[6/9] groups for gpio, spi, i2c, serial (gpiochip0 is root:dialout 0660 stock, dialout covers it)"
sudo groupadd -f gpio && sudo groupadd -f spi && sudo groupadd -f i2c
sudo usermod -aG dialout,gpio,spi,i2c ubuntu

echo "[7/9] vcio device node for vcgencmd"
echo 'KERNEL=="vcio", GROUP="video", MODE="0666"' | sudo tee /etc/udev/rules.d/99-vcio.rules >/dev/null
sudo udevadm control --reload-rules && sudo udevadm trigger || true
[ -e /dev/vcio ] || sudo mknod /dev/vcio c 100 0
sudo chmod 666 /dev/vcio

echo "[8/9] enable uart, i2c, spi in /boot/firmware/config.txt"
for line in "enable_uart=1" "dtparam=i2c_arm=on" "dtparam=spi=on"; do
	sudo grep -qxF "$line" /boot/firmware/config.txt || echo "$line" | sudo tee -a /boot/firmware/config.txt >/dev/null
done

echo "[9/9] wifi watchdog v2: home-only, ARP liveness (router ignores ICMP), steer/renew/restart/apply ladder"
sudo tee /usr/local/bin/wifi-watchdog-v2.sh >/dev/null <<'WATCHDOG_EOF'
#!/bin/bash
# wifi-watchdog v2 home-only — Spacer car (Pi 4, Ubuntu 24.04 noble, netplan 1.1.2 + networkd + wpa_supplicant). Healthy = COMPLETED + global IPv4 + ARP reply from 10.0.0.1 (router ignores ICMP). Ladder: DHCP renew -> SELECT_NETWORK (clears auth_failures) -> restart netplan-wpa-wlan0 (wipes backoff+blacklist) -> netplan apply. NO hotspot fallback per user constraint.
set -u
WLAN="wlan0"
HOME_SSID="SPSETUP-F985"
HOME_GW="10.0.0.1"
FAIL_GRACE=2					# consecutive bad cycles before first action
RENEW_EVERY=2					# DHCP renew every Nth bad cycle
RESTART_AFTER=6					# bad cycles before wpa_supplicant restart
APPLY_AFTER=12					# bad cycles before netplan apply (heavy)
COOLDOWN=60					# seconds between disruptive actions
SETTLE=10					# seconds to wait after steer/restart
LOG=/var/log/wifi-watchdog.log
LOG_MAX=262144
STATE=/run/wifi-watchdog
export PATH=/usr/sbin:/usr/bin:/sbin:/bin
mkdir -p "$STATE"
log() { printf '%s %s\n' "$(date '+%F %T')" "$*" >>"$LOG"; logger --id=$$ -t wifi-watchdog -- "$*" 2>/dev/null || true; }
[ "$(stat -c%s "$LOG" 2>/dev/null || echo 0)" -gt "$LOG_MAX" ] && { tail -n 200 "$LOG" >"$LOG.tmp" && mv "$LOG.tmp" "$LOG"; }
[ -d "/sys/class/net/$WLAN" ] || exit 0
[ -f "$STATE/caps" ] || { log "CAPS arping=$(command -v arping || echo MISSING) rfkill=$(command -v rfkill || echo MISSING) python3=$(command -v python3 || echo MISSING)"; touch "$STATE/caps"; }
for rf in /sys/class/rfkill/*; do [ "$(cat "$rf/type" 2>/dev/null)" = "wlan" ] && [ "$(cat "$rf/soft" 2>/dev/null)" = "1" ] && { echo 0 >"$rf/soft"; log "ACTION rfkill unblock via sysfs $rf"; }; done
rfkill unblock wifi 2>/dev/null || true
wpa() { timeout 5 wpa_cli -i "$WLAN" "$@" 2>/dev/null; }
field() { sed -n "s/^$1=//p"; }
ip4() { ip -4 -o addr show dev "$WLAN" scope global 2>/dev/null | awk '{print $4}' | cut -d/ -f1 | head -n1; }
gw_live() { timeout 8 arping -q -c 3 -w 5 -I "$WLAN" "$HOME_GW"; }
count() { local v; v="$(cat "$STATE/$1" 2>/dev/null)"; case "$v" in ''|*[!0-9]*) echo 0 ;; *) echo "$v" ;; esac; }
bump() { local n=$(( $(count "$1") + 1 )); echo "$n" >"$STATE/$1"; echo "$n"; }
now() { date +%s; }
acted() { [ "$(( $(now) - $(count last_action) ))" -ge "$COOLDOWN" ]; }
mark() { now >"$STATE/last_action"; }
STATUS="$(wpa status)"
WSTATE="$(printf '%s\n' "$STATUS" | field wpa_state)"
SSID="$(printf '%s\n' "$STATUS" | field ssid)"
ADDR="$(ip4)"
if [ "$WSTATE" = "COMPLETED" ] && [ "$SSID" = "$HOME_SSID" ] && [ -n "$ADDR" ] && gw_live; then
	[ "$(count bad)" -gt 0 ] && log "RECOVERED ssid=$SSID ip=$ADDR after $(count bad) bad cycles"
	echo 0 >"$STATE/bad"
	exit 0
fi
BAD="$(bump bad)"
log "DOWN cycle=$BAD state=${WSTATE:-NO_WPA} ssid=${SSID:-none} ip=${ADDR:-none}"
TMP=""
if [ "$WSTATE" != "COMPLETED" ]; then
	TMP="$(wpa list_networks | grep -F '[TEMP-DISABLED]' || true)"
	[ -n "$TMP" ] && log "TEMP-DISABLED backoff: $(printf '%s' "$TMP" | tr '\n' ' ')"
fi
if [ "$BAD" -ge "$FAIL_GRACE" ] && [ $(( BAD % RENEW_EVERY )) -eq 0 ]; then
	if networkctl status "$WLAN" 2>/dev/null | grep -q "DHCP4"; then
		networkctl renew "$WLAN" >/dev/null 2>&1 || true
		log "ACTION renew dhcp"
	else
		log "SKIP renew: no DHCP4 client on $WLAN"
	fi
fi
HID="$(wpa list_networks | awk -F'\t' -v s="$HOME_SSID" '$2==s{print $1; exit}')"
if [ -n "$HID" ] && { [ "$SSID" != "$HOME_SSID" ] || printf '%s\n' "$TMP" | grep -q "^$HID	"; } && [ "$BAD" -ge "$FAIL_GRACE" ] && acted; then
	wpa scan >/dev/null
	wpa select_network "$HID" >/dev/null
	log "ACTION steer -> $HOME_SSID (id=$HID)"
	mark
	sleep "$SETTLE"
fi
if [ "$BAD" -ge "$RESTART_AFTER" ] && acted; then
	if systemctl restart "netplan-wpa-$WLAN.service" 2>/dev/null || systemctl restart wpa_supplicant.service 2>/dev/null; then
		log "ACTION restart wpa_supplicant (backoff wiped)"
	else
		log "ACTION restart FAILED: no supplicant unit found"
	fi
	mark
	sleep "$SETTLE"
fi
if [ "$BAD" -ge "$APPLY_AFTER" ] && acted; then
	log "ACTION netplan apply (heavy)"
	timeout 60 netplan apply >>"$LOG" 2>&1 || log "netplan apply nonzero"
	mark
fi
exit 0
WATCHDOG_EOF
sudo chmod 755 /usr/local/bin/wifi-watchdog-v2.sh
sudo tee /etc/systemd/system/wifi-watchdog.service >/dev/null <<'EOF'
[Unit]
Description=Spacer WiFi watchdog v2 (networkd/wpa_supplicant, home-only)
After=systemd-networkd.service

[Service]
Type=oneshot
ExecStart=/usr/local/bin/wifi-watchdog-v2.sh
TimeoutStartSec=150
Nice=10
EOF
sudo tee /etc/systemd/system/wifi-watchdog.timer >/dev/null <<'EOF'
[Unit]
Description=Spacer WiFi watchdog v2 every 30s

[Timer]
OnBootSec=45s
OnUnitActiveSec=30s
AccuracySec=5s

[Install]
WantedBy=timers.target
EOF
sudo systemctl daemon-reload
sudo systemctl enable --now wifi-watchdog.timer

echo "PROVISION_DONE host=$(hostname) ip=$(ip -4 -o addr show wlan0 | awk '{print $4}' | cut -d/ -f1)"
echo "VNC: vnc://$(hostname).local:5901 pw $VNC_PW — SSH: ssh ubuntu@$(hostname).local — serial lifeline: /dev/ttyGS0 over USB-C"
