// Starts the server over HTTPS with a self-signed certificate so a Quest 2
// (or phone) on the same Wi-Fi can open the Lab and use WebXR.
// Usage: npm run start:https
const { execFileSync, spawn } = require("child_process");
const fs = require("fs");
const os = require("os");
const path = require("path");

const dir = path.join(__dirname, "..", "certs");
const cert = path.join(dir, "spacer.crt");
const key = path.join(dir, "spacer.key");
const ips = Object.values(os.networkInterfaces()).flat().filter(i => i && i.family === "IPv4" && !i.internal).map(i => i.address);

if (!fs.existsSync(cert) || !fs.existsSync(key)) {
	fs.mkdirSync(dir, { recursive: true });
	const san = ["DNS:localhost", "IP:127.0.0.1", ...ips.map(ip => "IP:" + ip)].join(",");
	try {
		execFileSync("openssl", ["req", "-x509", "-newkey", "rsa:2048", "-nodes", "-days", "30", "-keyout", key, "-out", cert, "-subj", "/CN=spacer", "-addext", "subjectAltName=" + san], { stdio: "ignore" });
	} catch (e) {
		console.error("Could not run openssl. Install it, or use the USB option in docs/VR_QUEST2.md.");
		process.exit(1);
	}
}
const port = process.env.PORT || 3443;
console.log("Open on the Quest browser (same Wi-Fi), accept the certificate warning once:");
ips.forEach(ip => console.log("  https://" + ip + ":" + port + "/lab.html"));
spawn(process.execPath, [path.join(__dirname, "..", "server", "server.js")], { stdio: "inherit", env: { ...process.env, PORT: port, TLS_CERT: cert, TLS_KEY: key } });
