/**
 * Floppy's calendar feed.
 *
 * Not part of the REST API — it lives at /calendar/download/{token}, and the
 * token in that path is itself the credential, which is why the URL is only ever
 * built in node_helper.js and never reaches the browser.
 *
 * The feed is deliberately thin. Every event carries only:
 *
 *     SUMMARY:House of the Dragon Season 3 S3 E6
 *     DTSTART:20260727T010000Z
 *     UID:8603
 *
 * No episode title, no artwork, and UID is a Floppy row id rather than a TMDB
 * id — so there is nothing here to look a show up by. What you see is what the
 * module can display.
 *
 * Ported from Seek's src/lib/server/ical.ts so the mirror and the app read the
 * feed identically. The escaping and placeholder-time rules below were each
 * found by a real mismatch against a 163-event feed; keep them in step.
 */

/**
 * Reverses RFC 5545 TEXT escaping. Commas, semicolons and backslashes arrive
 * escaped, so "Life\, Larry and the Pursuit of Unhappiness" would otherwise
 * render with a literal backslash. Exactly one event in 163 exposed this.
 */
function unescapeText(value) {
	return value.replace(/\\n/gi, "\n").replace(/\\([,;\\])/g, "$1");
}

/** Unfolds RFC 5545 line continuations, which begin with a space or tab. */
function unfold(text) {
	return text
		.replace(/\r\n/g, "\n")
		.replace(/\r/g, "\n")
		.replace(/\n[ \t]/g, "");
}

/**
 * `20260727T010000Z` to an ISO instant. Also accepts a date-only `20260727`
 * (`DTSTART;VALUE=DATE:`), which is anchored at midday UTC so it lands on the
 * same local day wherever the mirror is.
 *
 * Returns `hasTime: false` when the feed has a date but no real air time, which
 * the renderer uses to show a day without inventing a clock time.
 */
function parseIcalDate(raw) {
	const v = String(raw).trim();

	const dt = v.match(/^(\d{4})(\d{2})(\d{2})T(\d{2})(\d{2})(\d{2})(Z?)$/);
	if (dt) {
		const [, y, mo, d, h, mi, s, z] = dt;
		/* 11:59:59 is Floppy's marker for "date known, time not", and it covers
		   roughly 60% of this feed. Printing it as an air time would be a lie in
		   the majority of rows, so it is flagged rather than shown. */
		const hasTime = !(h === "11" && mi === "59" && s === "59");
		const iso = z ? `${y}-${mo}-${d}T${h}:${mi}:${s}Z` : `${y}-${mo}-${d}T${h}:${mi}:${s}`;
		const parsed = new Date(iso);
		if (Number.isNaN(parsed.getTime())) return null;
		return { iso: parsed.toISOString(), hasTime };
	}

	const dateOnly = v.match(/^(\d{4})(\d{2})(\d{2})$/);
	if (dateOnly) {
		const [, y, mo, d] = dateOnly;
		// A date, not an instant: anchor it at midday UTC so it reads as the same
		// calendar day everywhere from UTC−11 to UTC+11. (Midnight UTC is the
		// evening before in the Americas — every all-day episode showed a day early.)
		const parsed = new Date(`${y}-${mo}-${d}T12:00:00Z`);
		if (Number.isNaN(parsed.getTime())) return null;
		return { iso: parsed.toISOString(), hasTime: false };
	}

	return null;
}

/**
 * Splits "Title Season 3 S3 E6" into its parts.
 *
 * The "Season N" segment is redundant with the SxEy that follows it, so it goes.
 * Titles that themselves contain digits survive, because only a trailing
 * `S<n> E<n>` is consumed.
 */
function parseSummary(summary) {
	const m = summary.match(/^(.*?)\s+S(\d+)\s*E(\d+)\s*$/);
	if (!m) return { title: summary.trim(), season: null, episode: null };

	const [, head, s, e] = m;
	return {
		title: head.replace(/\s+Season\s+\d+\s*$/i, "").trim(),
		season: Number(s),
		episode: Number(e)
	};
}

/** Parses a whole feed into events sorted earliest first. */
function parseIcal(text) {
	const body = unfold(text);
	const out = [];

	for (const block of body.split("BEGIN:VEVENT").slice(1)) {
		const chunk = block.split("END:VEVENT")[0];
		const field = (name) => {
			// Property parameters (e.g. DTSTART;VALUE=DATE:) sit before the colon.
			const m = chunk.match(new RegExp(`^${name}(?:;[^:\\n]*)?:(.*)$`, "m"));
			return m ? m[1].trim() : null;
		};

		const summary = field("SUMMARY");
		const dtstart = field("DTSTART");
		if (!summary || !dtstart) continue;

		const when = parseIcalDate(dtstart);
		if (!when) continue;

		const { title, season, episode } = parseSummary(unescapeText(summary));
		out.push({
			title,
			season,
			episode,
			start: when.iso,
			hasTime: when.hasTime,
			uid: field("UID") || ""
		});
	}

	return out.sort((a, b) => a.start.localeCompare(b.start));
}

module.exports = { parseIcal, parseSummary };
