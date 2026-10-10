/* Feed checks: reading Seek's Upcoming feed. Run with `npm test`. */
const assert = require("node:assert");
const { loadFeed } = require("../feed");

let failures = 0;
const check = async (name, fn) => {
	try {
		await fn();
		console.log("  ok   " + name);
	} catch (err) {
		failures++;
		console.log("  FAIL " + name + "\n       " + err.message);
	}
};

const answer = (status, body) => async () => ({
	ok: status >= 200 && status < 300,
	status,
	json: async () => (typeof body === "string" ? JSON.parse(body) : body)
});
const feed = {
	events: [
		{ title: "Lanterns", season: 1, episode: 8, start: "2026-10-04T12:00:00.000Z", hasTime: false, mediaType: "tv", mediaId: "1" },
		{ title: "Saturday Night Live", season: 52, episode: 3, start: "2026-10-11T03:29:00.000Z", hasTime: true, mediaType: "tv" },
		{ title: "Project Hail Mary", season: null, episode: null, start: "2027-03-20T12:00:00.000Z", hasTime: false, mediaType: "movie" }
	]
};

(async () => {
	await check("reads the feed URL as given and keeps only what the module draws", async () => {
		const urls = [];
		const events = await loadFeed({ feedUrl: " https://seek.example/feed/tok/upcoming.json " }, async (url, opts) => {
			urls.push(url);
			return answer(200, feed)(url, opts);
		});
		assert.strictEqual(urls[0], "https://seek.example/feed/tok/upcoming.json");
		assert.strictEqual(events.length, 3);
		assert.deepStrictEqual(events[0], { title: "Lanterns", season: 1, episode: 8, start: "2026-10-04T12:00:00.000Z", hasTime: false });
		assert.strictEqual(events[1].hasTime, true);
	});

	await check("mediaTypes picks shows or films (old names count as shows)", async () => {
		const films = await loadFeed({ feedUrl: "u", mediaTypes: ["movie"] }, answer(200, feed));
		assert.strictEqual(films.map((e) => e.title).join(), "Project Hail Mary");
		const shows = await loadFeed({ feedUrl: "u", mediaTypes: ["tv", "season", "anime"] }, answer(200, feed));
		assert.strictEqual(shows.length, 2);
	});

	await check("a wrong URL says so", async () => {
		await assert.rejects(loadFeed({ feedUrl: "u" }, answer(404, {})), /feedUrl is wrong/);
		await assert.rejects(loadFeed({ feedUrl: "u" }, answer(200, "<html>")), /didn't answer JSON/);
	});

	await check("an old Floppy config is told what to change; an empty one what to set", async () => {
		await assert.rejects(loadFeed({ serverUrl: "http://floppy", calendarToken: "t" }), /Replace serverUrl and calendarToken with feedUrl/);
		await assert.rejects(loadFeed({}), /Set feedUrl/);
	});

	console.log(failures ? `\n${failures} failing` : "\nall passing");
	process.exit(failures ? 1 : 0);
})();
