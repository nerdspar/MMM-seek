/**
 * Reads Seek's Upcoming feed: Seek → Settings → Your accounts → Upcoming feed,
 * a private read-only URL that answers JSON already in the shape the module
 * draws — { events: [{ title, season, episode, start, hasTime, mediaType }] }.
 * A date with no known time comes as midday UTC with hasTime false, so it stays
 * on its own day in every time zone.
 *
 * Kept apart from node_helper so it can be tested without MagicMirror.
 */

/** Seek answers in milliseconds; this is only a backstop. */
const FETCH_TIMEOUT_MS = 20_000;

/** mediaTypes as configured → the kinds Seek reports. Anything not "movie" is a show. */
function kinds(mediaTypes) {
	const list = Array.isArray(mediaTypes) && mediaTypes.length ? mediaTypes : ["tv", "movie"];
	return new Set(list.map((t) => (t === "movie" ? "movie" : "tv")));
}

async function loadFeed(config, fetchFn = fetch) {
	const url = String(config.feedUrl || "").trim();
	if (!url) {
		throw new Error(
			config.serverUrl || config.calendarToken || config.floppyUrl
				? "MMM-seek now reads Seek. Replace serverUrl and calendarToken with feedUrl (Seek → Settings → Your accounts → Upcoming feed)"
				: "Set feedUrl in config.js (Seek → Settings → Your accounts → Upcoming feed)"
		);
	}

	const res = await fetchFn(url, { signal: AbortSignal.timeout(FETCH_TIMEOUT_MS) });
	if (!res.ok) {
		const hint = res.status === 404 ? " — feedUrl is wrong; copy it again from Seek's Settings" : "";
		throw new Error(`Seek feed returned ${res.status}${hint}`);
	}
	let body;
	try {
		body = await res.json();
	} catch {
		throw new Error("Seek feed didn't answer JSON — is feedUrl the Upcoming feed address?");
	}

	const wanted = kinds(config.mediaTypes);
	return (Array.isArray(body.events) ? body.events : [])
		.filter((e) => e && typeof e.title === "string" && typeof e.start === "string")
		.filter((e) => wanted.has(e.mediaType === "movie" ? "movie" : "tv"))
		.map((e) => ({
			title: e.title,
			season: typeof e.season === "number" ? e.season : null,
			episode: typeof e.episode === "number" ? e.episode : null,
			start: e.start,
			hasTime: e.hasTime === true
		}));
}

module.exports = { loadFeed };
