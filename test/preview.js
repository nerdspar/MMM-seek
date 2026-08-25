/* Renders the module's real getDom() against a live or saved feed and prints the
   table as text, so the output can be checked without a mirror in front of you.
   Usage: node test/preview.js [path-to.ics] [days] */
const fs = require("node:fs"), path = require("node:path"), vm = require("node:vm");
const moment = require("moment");
const { parseIcal } = require("../ical");

/* Just enough DOM for the table getDom builds — the point is to run the real
   render path, not a copy of it. */
const el = (tag) => ({
	tagName: tag, className: "", _text: "", children: [], rows: [], cells: [],
	set textContent(v) { this._text = v; }, get textContent() { return this._text; },
	set innerHTML(v) { this._text = v; }, get innerHTML() { return this._text; },
	appendChild(c) { this.children.push(c); return c; },
	insertRow() { const r = el("tr"); r.insertCell = () => { const c = el("td"); r.cells.push(c); return c; }; this.rows.push(r); return r; }
});

let defined = null;
const sandbox = {
	moment, config: { language: "en" }, Log: { info() {} },
	Module: { register: (n, d) => { defined = d; } },
	document: { createElement: el },
	setTimeout, setInterval, console
};
vm.createContext(sandbox);
vm.runInContext(fs.readFileSync(path.join(__dirname, "..", "MMM-seek.js"), "utf8"), sandbox);

const feedPath = process.argv[2] || "/tmp/cal.ics";
const days = Number(process.argv[3] || 7);

const m = Object.create(defined);
m.config = {
	...defined.defaults,
	days,
	maxItems: Number(process.argv[4] || 0),
	styling: { ...defined.defaults.styling, ...(process.argv[5] !== undefined ? { timeFormat: process.argv[5] } : {}) }
};
m.events = parseIcal(fs.readFileSync(feedPath, "utf8"));
m.loaded = true;
m.error = null;

const dom = m.getDom();
const table = dom.children[0];
if (!table || !table.rows.length) { console.log("  " + dom.textContent); process.exit(0); }

console.log(`  ${m.events.length} events in feed, showing the next ${days} day(s):\n`);
for (const row of table.rows) {
	const [title, code, when] = row.cells.map((c) => c.textContent);
	console.log("  " + title.padEnd(34).slice(0, 34) + " " + code.padEnd(8) + " " + when);
}
