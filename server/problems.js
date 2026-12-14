"use strict";
/* "Tell us your problem" submissions. Plain validation, one JSON line per answer in data/problems.jsonl.
 * Nothing is sent anywhere. Contact details are kept only when the person ticks the consent box. */
const fs = require("fs"), path = require("path");

const GROUPS = {
	business: { label: "Small business or warehouse", questions: [
		"What is hard today about your floor plan, layout or moving things around?",
		"What do you do about it now (tools, people, workarounds)?",
		"What would fixing it be worth to you, and what do you pay for similar things today?"] },
	school: { label: "School, teacher or student", questions: [
		"What do students find hard to picture or practise in class?",
		"What do you use today, and what does your school pay for it?",
		"What would you pay per seat, per class or per school for something that fixed it?"] },
	robotics: { label: "Robotics team or company", questions: [
		"Where does your team lose the most time (hardware, mapping, testing, coordination)?",
		"How do you test today, and what breaks when you move to real hardware?",
		"What would you pay for a tool that fixed it, and who decides to buy?"] },
	person: { label: "Just me (home, renting, curious)", questions: [
		"What is a space problem you have had (furniture fit, moving, renovating, measuring)?",
		"How did you handle it, and what went wrong or cost you?",
		"Would you pay to avoid it, and roughly how much?"] },
	other: { label: "Something else", questions: [
		"What is the problem?", "What do you do about it today?", "What would solving it be worth?"] }
};
const LIMITS = { answer: 1200, role: 80, contact: 120 };

function clean(v, n) { return typeof v === "string" ? v.replace(/[\u0000-\u0008\u000b\u000c\u000e-\u001f]/g, "").trim().slice(0, n) : ""; }

function validate(b) {
	if (!b || typeof b !== "object") return { error: "Send a JSON object." };
	if (b.website) return { error: "Not accepted." }; // honeypot field: people leave it empty
	const g = clean(b.group, 20);
	if (!GROUPS[g]) return { error: "Pick one of: " + Object.keys(GROUPS).join(", ") + "." };
	const a = Array.isArray(b.answers) ? b.answers : [];
	const answers = GROUPS[g].questions.map((_, i) => clean(a[i], LIMITS.answer));
	if (!answers[0]) return { error: "Please answer the first question." };
	const consent = b.consent === true;
	const out = { group: g, role: clean(b.role, LIMITS.role), answers, consent };
	if (consent) out.contact = clean(b.contact, LIMITS.contact); // contact is dropped unless they agreed
	return { ok: out };
}

function save(file, rec) {
	fs.mkdirSync(path.dirname(file), { recursive: true });
	fs.appendFileSync(file, JSON.stringify({ at: new Date().toISOString(), ...rec }) + "\n");
}
function list(file) {
	if (!fs.existsSync(file)) return [];
	return fs.readFileSync(file, "utf8").split("\n").filter(Boolean).map(l => { try { return JSON.parse(l); } catch (e) { return null; } }).filter(Boolean);
}
module.exports = { GROUPS, validate, save, list };
