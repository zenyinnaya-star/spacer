// Shared design rooms: people with the same room code see each other's Designer layouts. The server only relays and remembers the
// last layout (in memory, gone when the server stops or the room has been empty for an hour). It never looks inside the layout.
const MAX_ROOMS = 200, MAX_CLIENTS = 8, MAX_BYTES = 300 * 1024, IDLE_MS = 3600 * 1000;
function make() {
	const rooms = new Map();
	function room(code) { let r = rooms.get(code); if (!r) { if (rooms.size >= MAX_ROOMS) return null; r = { clients: new Set(), state: null, version: 0, touched: Date.now() }; rooms.set(code, r); } return r; }
	function join(ws, code) {
		if (!/^[a-z0-9]{4,12}$/.test(code)) { ws.close(1008, "bad room code"); return false; }
		const r = room(code); if (!r) { ws.close(1013, "too many rooms"); return false; }
		if (r.clients.size >= MAX_CLIENTS) { ws.close(1013, "room is full"); return false; }
		r.clients.add(ws); r.touched = Date.now(); ws._hits = []; 
		ws.send(JSON.stringify({ type: "hello", people: r.clients.size, state: r.state, version: r.version }));
		r.clients.forEach(c => { if (c !== ws && c.readyState === 1) c.send(JSON.stringify({ type: "people", people: r.clients.size })); });
		ws.on("message", raw => {
			const now = Date.now(); ws._hits = ws._hits.filter(t => now - t < 1000); if (ws._hits.push(now) > 20) return;   // 20 messages a second at most
			if (raw.length > MAX_BYTES) return ws.send(JSON.stringify({ type: "error", error: "That layout is too big to share." }));
			let m; try { m = JSON.parse(raw); } catch { return; }
			if (!m || m.type !== "state" || typeof m.data !== "string") return;
			r.state = m.data; r.version++; r.touched = now;
			r.clients.forEach(c => { if (c !== ws && c.readyState === 1) c.send(JSON.stringify({ type: "state", data: m.data, version: r.version })); });
		});
		ws.on("close", () => { r.clients.delete(ws); r.touched = Date.now(); r.clients.forEach(c => c.readyState === 1 && c.send(JSON.stringify({ type: "people", people: r.clients.size }))); });
		return true;
	}
	const timer = setInterval(() => { const now = Date.now(); rooms.forEach((r, k) => { if (!r.clients.size && now - r.touched > IDLE_MS) rooms.delete(k); }); }, 600000); timer.unref();
	return { join, count: () => rooms.size, close: () => clearInterval(timer) };
}
module.exports = { make };
