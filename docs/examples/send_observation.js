// Send one ranges observation to a running Spacer server. Node 18+. Usage: node send_observation.js [base_url] [api_key]
const base = process.argv[2] || "http://localhost:3000", key = process.argv[3];
const body = { v: 1, source_id: "node-demo", source_type: "laser-measurer", trust: 1, kind: "ranges", sigma_mm: 5,
	pose: { x: 1, y: 1, theta: 0 }, angles_deg: [0, 90], distances_mm: [2000, 1000] };
fetch(base + "/api/observations", { method: "POST", headers: { "content-type": "application/json", ...(key ? { "x-api-key": key } : {}) }, body: JSON.stringify(body) })
	.then(r => r.json()).then(j => console.log(JSON.stringify(j)));
