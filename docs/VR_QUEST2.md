# Meta Quest 2 connection (untested on a real headset)

WebXR only works on a secure page. The Lab on plain `http://192.168.x.x` will not offer "Enter VR". Pick one:

## Option A: HTTPS on the same Wi-Fi
1. On the laptop: `npm run start:https` (needs openssl; creates a self-signed cert in `certs/`).
2. It prints addresses like `https://192.168.1.20:3443/lab.html`.
3. In the Quest Browser open that address, accept the certificate warning once.
4. Open the VR panel, press Enter VR.

## Option B: USB, no certificate (most reliable)
1. Turn on Developer Mode for the Quest in the Meta phone app, plug it in by USB, allow debugging.
2. On the laptop: `adb reverse tcp:3000 tcp:3000` (with `npm start` running).
3. In the Quest Browser open `http://localhost:3000/lab.html` (localhost counts as secure).

Controls: left stick moves, right stick turns. Check frame rate; the Lab is a simulation, not real scans.
