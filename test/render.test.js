/* Exercises the real frontend logic — windowing, collapsing and day labels — by
   loading MMM-seek.js against stand-in globals and calling its methods directly.
   MagicMirror supplies moment and Module at runtime; here they are faked so the
   same code under test runs in plain Node. */
/* West of UTC, so day boundaries actually differ from UTC ones. */
process.env.TZ = "America/New_York";
const assert = require("node:assert");
const path = require("node:path");
const fs = require("node:fs");
const vm = require("node:vm");

const moment = require("moment");
const { parseIcal } = require("../ical");

/* Arrays built inside the vm context carry that context's Array prototype, so
   deepStrictEqual rejects them on identity even when the values match. Compare
   titles as a plain string instead. */
const titles = (rows) => rows.map((r) => r.title).join(" | ");

let defined = null;
const sandbox = {
	moment,
	config: { language: "en" },
	Log: { info() {} },
	Module: { register: (name, def) => { defined = def; } },
	setTimeout, setInterval, clearTimeout, clearInterval, console
};
vm.createContext(sandbox);
vm.runInContext(fs.readFileSync(path.join(__dirname, "..", "MMM-seek.js"), "utf8"), sandbox);

let failures = 0;
const check = (name, fn) => {
	try { fn(); console.log("  ok   " + name); }
	catch (err) { failures++; console.log("  FAIL " + name + "\n       " + err.message); }
};

/** A module instance with defaults applied and the given events loaded. */
function mod(events, overrides = {}) {
	const m = Object.create(defined);
	m.config = {
		...defined.defaults,
		...overrides,
		styling: { ...defined.defaults.styling, ...(overrides.styling || {}) }
	};
	m.events = events;
	return m;
}

const at = (offsetDays, hour = 12) =>
	moment().startOf("day").add(offsetDays, "days").hour(hour).toISOString();

const ev = (title, season, episode, start, hasTime = true) => ({ title, season, episode, start, hasTime });

check("window keeps today and excludes the past", () => {
	const m = mod([
		ev("Yesterday Show", 1, 1, at(-1)),
		ev("Today Show", 1, 1, at(0)),
		ev("Tomorrow Show", 1, 1, at(1))
	], { days: 1 });
	assert.strictEqual(titles(m.visibleEvents()), "Today Show" + " | " + "Tomorrow Show");
});

check("days: 0 shows today only", () => {
	const m = mod([ev("Today", 1, 1, at(0)), ev("Tomorrow", 1, 1, at(1))], { days: 0 });
	assert.strictEqual(titles(m.visibleEvents()), "Today");
});

check("collapses several episodes of one show on one day", () => {
	const m = mod([
		ev("ONE PIECE", 1, 80, at(0, 9)),
		ev("ONE PIECE", 1, 81, at(0, 10)),
		ev("Silo", 3, 9, at(0, 20))
	], { days: 1 });
	const rows = m.visibleEvents();
	assert.strictEqual(rows.length, 2);
	const piece = rows.find(r => r.title === "ONE PIECE");
	assert.strictEqual(piece.count, 2);
	assert.strictEqual(piece.episode, 80, "keeps the earliest episode of the run");
	assert.strictEqual(rows.find(r => r.title === "Silo").count, 1);
});

check("does not collapse the same show on different days", () => {
	const m = mod([ev("Silo", 3, 9, at(0)), ev("Silo", 3, 10, at(1))], { days: 2 });
	assert.strictEqual(m.visibleEvents().length, 2);
});

check("collapseSameDay: false keeps every row", () => {
	const m = mod([ev("ONE PIECE", 1, 80, at(0, 9)), ev("ONE PIECE", 1, 81, at(0, 10))],
		{ days: 1, styling: { collapseSameDay: false } });
	assert.strictEqual(m.visibleEvents().length, 2);
});

check("maxItems caps the list", () => {
	const m = mod([ev("A",1,1,at(0,1)), ev("B",1,1,at(0,2)), ev("C",1,1,at(0,3))], { days: 1, maxItems: 2 });
	assert.strictEqual(titles(m.visibleEvents()), "A" + " | " + "B");
});

check("maxItems: 0 means no cap", () => {
	const m = mod([ev("A",1,1,at(0,1)), ev("B",1,1,at(0,2))], { days: 1, maxItems: 0 });
	assert.strictEqual(m.visibleEvents().length, 2);
});

check("day labels read Today / Tomorrow / weekday / date", () => {
	const m = mod([], {});
	assert.strictEqual(m.dayLabel(moment().startOf("day")), "Today");
	assert.strictEqual(m.dayLabel(moment().startOf("day").add(1, "day")), "Tomorrow");
	const in3 = moment().startOf("day").add(3, "days");
	assert.strictEqual(m.dayLabel(in3), in3.format("dddd"));
	const in20 = moment().startOf("day").add(20, "days");
	assert.strictEqual(m.dayLabel(in20), in20.format("MMMM D"));
});

check("floppyUrl still works as an alias for serverUrl", () => {
	const sent = [];
	const m = mod([], { floppyUrl: "http://old.example", calendarToken: "t" });
	m.sendSocketNotification = (n, p) => sent.push([n, p]);
	m.pull();
	assert.strictEqual(sent[0][1].serverUrl, "http://old.example");

	const m2 = mod([], { serverUrl: "http://new.example", floppyUrl: "http://old.example", calendarToken: "t" });
	m2.sendSocketNotification = (n, p) => sent.push([n, p]);
	m2.pull();
	assert.strictEqual(sent[1][1].serverUrl, "http://new.example", "serverUrl wins when both are set");
});

check("default time format is 12-hour, not 24", () => {
	const m = mod([], {});
	assert.strictEqual(m.config.styling.timeFormat, "h:mm A");
	assert.strictEqual(moment("2026-09-01T21:00:00").format(m.config.styling.timeFormat), "9:00 PM");
});

check("results stay in chronological order", () => {
	const m = mod([ev("Late",1,1,at(1,20)), ev("Early",1,1,at(0,8)), ev("Middle",1,1,at(0,22))], { days: 2 });
	assert.strictEqual(titles(m.visibleEvents()), "Early" + " | " + "Middle" + " | " + "Late");
});

/* getDom needs a DOM; this is the smallest one that satisfies the table calls,
   so the real render path decides what the time column says. */
function renderTimes(events, styling) {
	const el = (tag) => ({
		tagName: tag, className: "", _text: "", children: [], rows: [],
		set textContent(v) { this._text = v; }, get textContent() { return this._text; },
		set innerHTML(v) { this._text = v; }, get innerHTML() { return this._text; },
		appendChild(c) { this.children.push(c); return c; },
		insertRow() { const r = el("tr"); r.cells = []; r.insertCell = () => { const c = el("td"); r.cells.push(c); return c; }; this.rows.push(r); return r; }
	});
	sandbox.document = { createElement: el };
	const m = mod(events, { days: 2, styling });
	m.loaded = true; m.error = null;
	return m.getDom().children[0].rows.map((r) => r.cells[2].textContent);
}

check("empty timeFormat hides air times", () => {
	const events = [ev("Timed", 1, 1, at(0, 21), true)];
	assert.strictEqual(renderTimes(events, { timeFormat: "" })[0], "Today");
	assert.strictEqual(renderTimes(events, { timeFormat: "h:mm A" })[0], "Today 9:00 PM");
});

check("padded dates never show a time, whatever the format", () => {
	const events = [ev("Padded", 1, 1, at(0, 21), false)];
	assert.strictEqual(renderTimes(events, { timeFormat: "h:mm A" })[0], "Today");
});

check("an all-day episode is labelled by its own date, not the day before", () => {
	const allDay = "BEGIN:VEVENT\r\nSUMMARY:Lanterns S1 E8\r\nDTSTART;VALUE=DATE:20261004\r\nUID:5\r\nEND:VEVENT\r\n";
	const events = parseIcal("BEGIN:VCALENDAR\r\n" + allDay + "END:VCALENDAR\r\n");
	const realNow = moment.now;
	try {
		moment.now = () => new Date("2026-10-03T10:00:00-04:00").getTime(); // Sat 10 AM New York
		assert.strictEqual(renderTimes(events, { timeFormat: "h:mm A" })[0], "Tomorrow");
		moment.now = () => new Date("2026-10-04T10:00:00-04:00").getTime(); // Sun 10 AM New York
		assert.strictEqual(renderTimes(events, { timeFormat: "h:mm A" })[0], "Today");
	} finally {
		moment.now = realNow;
	}
});

console.log(failures ? `\n${failures} failing` : "\nall passing");
process.exit(failures ? 1 : 0);
