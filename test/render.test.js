/* Exercises the real frontend logic — windowing, collapsing and day labels — by
   loading MMM-seek.js against stand-in globals and calling its methods directly.
   MagicMirror supplies moment and Module at runtime; here they are faked so the
   same code under test runs in plain Node. */
const assert = require("node:assert");
const path = require("node:path");
const fs = require("node:fs");
const vm = require("node:vm");

const moment = require("moment");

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
	assert.strictEqual(m.dayLabel(in20), in20.format("D.M"));
});

check("results stay in chronological order", () => {
	const m = mod([ev("Late",1,1,at(1,20)), ev("Early",1,1,at(0,8)), ev("Middle",1,1,at(0,22))], { days: 2 });
	assert.strictEqual(titles(m.visibleEvents()), "Early" + " | " + "Middle" + " | " + "Late");
});

console.log(failures ? `\n${failures} failing` : "\nall passing");
process.exit(failures ? 1 : 0);
