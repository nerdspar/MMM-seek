/* Parser checks. Run with `npm test`. No framework: this has one job. */
/* West of UTC, or the date-only bug is invisible: midnight UTC is still the
   same day in London. Set before anything touches a Date. */
process.env.TZ = "America/New_York";
const assert = require("node:assert");
const moment = require("moment");
const { parseIcal, parseSummary } = require("../ical");

let failures = 0;
const check = (name, fn) => {
	try {
		fn();
		console.log("  ok   " + name);
	} catch (err) {
		failures++;
		console.log("  FAIL " + name + "\n       " + err.message);
	}
};

const event = (summary, dtstart, uid) =>
	`BEGIN:VEVENT\r\nSUMMARY:${summary}\r\nDTSTART:${dtstart}\r\nUID:${uid}\r\nEND:VEVENT\r\n`;
const feed = (...events) => "BEGIN:VCALENDAR\r\n" + events.join("") + "END:VCALENDAR\r\n";

check("splits show, season and episode", () => {
	const [e] = parseIcal(feed(event("House of the Dragon Season 3 S3 E6", "20260727T010000Z", "8603")));
	assert.strictEqual(e.title, "House of the Dragon");
	assert.strictEqual(e.season, 3);
	assert.strictEqual(e.episode, 6);
	assert.strictEqual(e.hasTime, true);
});

check("undoes RFC 5545 comma escaping", () => {
	// The one event in 163 that failed to match before this was handled.
	const [e] = parseIcal(feed(event("Life\\, Larry and the Pursuit of Unhappiness S1 E2", "20260727T010000Z", "1")));
	assert.strictEqual(e.title, "Life, Larry and the Pursuit of Unhappiness");
});

check("flags 11:59:59 as a padded date, not an air time", () => {
	const [e] = parseIcal(feed(event("Some Show S1 E1", "20260727T115959Z", "2")));
	assert.strictEqual(e.hasTime, false);
});

check("keeps digits that belong to the title", () => {
	assert.deepStrictEqual(parseSummary("24 Season 5 S5 E12"), { title: "24", season: 5, episode: 12 });
	assert.deepStrictEqual(parseSummary("9-1-1 S8 E3"), { title: "9-1-1", season: 8, episode: 3 });
});

check("handles a movie with no season or episode", () => {
	const [e] = parseIcal(feed(event("Wicked: For Good", "20261120T000000Z", "9")));
	assert.strictEqual(e.title, "Wicked: For Good");
	assert.strictEqual(e.season, null);
	assert.strictEqual(e.episode, null);
});

check("unfolds long folded lines", () => {
	const folded = "BEGIN:VEVENT\r\nSUMMARY:A Very Long Show Name Indeed\r\n  Continued S1 E1\r\nDTSTART:20260727T010000Z\r\nUID:3\r\nEND:VEVENT\r\n";
	const [e] = parseIcal("BEGIN:VCALENDAR\r\n" + folded + "END:VCALENDAR\r\n");
	assert.strictEqual(e.title, "A Very Long Show Name Indeed Continued");
});

check("sorts earliest first", () => {
	const events = parseIcal(feed(
		event("Later S1 E2", "20260728T010000Z", "b"),
		event("Sooner S1 E1", "20260727T010000Z", "a")
	));
	assert.deepStrictEqual(events.map((e) => e.title), ["Sooner", "Later"]);
});

check("skips events missing a summary or start", () => {
	const broken = "BEGIN:VEVENT\r\nUID:x\r\nEND:VEVENT\r\n";
	assert.strictEqual(parseIcal("BEGIN:VCALENDAR\r\n" + broken + "END:VCALENDAR\r\n").length, 0);
});

check("tolerates DTSTART property parameters", () => {
	const withParam = "BEGIN:VEVENT\r\nSUMMARY:Dated Show S1 E1\r\nDTSTART;VALUE=DATE:20260727\r\nUID:4\r\nEND:VEVENT\r\n";
	const [e] = parseIcal("BEGIN:VCALENDAR\r\n" + withParam + "END:VCALENDAR\r\n");
	assert.strictEqual(e.hasTime, false);
	assert.ok(e.start.startsWith("2026-07-27"));
});

check("a date-only start stays on its own day west of UTC", () => {
	// Lanterns S1E8 airs Sunday Oct 4; it was showing as "Today" on Saturday.
	const allDay = "BEGIN:VEVENT\r\nSUMMARY:Lanterns S1 E8\r\nDTSTART;VALUE=DATE:20261004\r\nUID:5\r\nEND:VEVENT\r\n";
	const [e] = parseIcal("BEGIN:VCALENDAR\r\n" + allDay + "END:VCALENDAR\r\n");
	assert.strictEqual(moment(e.start).format("YYYY-MM-DD"), "2026-10-04");
	assert.strictEqual(e.hasTime, false);
});

check("a timed start is still the exact instant", () => {
	const [e] = parseIcal(feed(event("Late Show S1 E1", "20261005T010000Z", "6")));
	assert.strictEqual(e.start, "2026-10-05T01:00:00.000Z");
	assert.strictEqual(e.hasTime, true);
});

console.log(failures ? `\n${failures} failing` : "\nall passing");
process.exit(failures ? 1 : 0);
