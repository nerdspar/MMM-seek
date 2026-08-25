/* eslint-disable no-console */

/**
 * Fetches Yamtrack's calendar feed and hands the frontend plain events.
 *
 * Everything credential-shaped stays on this side: the calendar token sits in
 * the feed URL, so that URL is built here and never sent to the browser. The
 * frontend only ever receives parsed events.
 *
 * Deliberately no OAuth. Yamtrack authenticates the feed with a static token in
 * the path, so none of MMM-trakt's device-code flow, token refresh, expiry
 * tracking or QR pairing has an equivalent here — the module either has a
 * working token or it does not.
 */

const NodeHelper = require("node_helper");
const { parseIcal } = require("./ical");

/** Floppy answers the feed in well under a second; this is only a backstop. */
const FETCH_TIMEOUT_MS = 20_000;

module.exports = NodeHelper.create({
	start() {
		this.debug = false;
		console.log("Starting node helper for: MMM-seek");
	},

	socketNotificationReceived(notification, payload) {
		if (notification !== "SEEK_PULL") return;
		this.debug = payload.debug === true;
		this.fetchFeed(payload).catch((err) => {
			const message = err && err.message ? err.message : String(err);
			console.error("[MMM-seek] Fetch failed:", message);
			this.sendSocketNotification("SEEK_ERROR", { message });
		});
	},

	async fetchFeed(config) {
		const base = String(config.serverUrl || "").replace(/\/+$/, "");
		const token = String(config.calendarToken || "");

		if (!base || !token) {
			this.sendSocketNotification("SEEK_ERROR", {
				message: "Set serverUrl and calendarToken in config.js"
			});
			return;
		}

		const params = new URLSearchParams();
		for (const t of config.mediaTypes) params.append("media_types", t);
		const url = `${base}/calendar/download/${token}?${params}`;

		if (this.debug) {
			// Never log the built URL — the token is in the path.
			console.log(`[MMM-seek] Fetching ${base}/calendar/download/… (${config.mediaTypes.join(", ")})`);
		}

		const res = await fetch(url, { signal: AbortSignal.timeout(FETCH_TIMEOUT_MS) });
		if (!res.ok) {
			// Verified against a live instance: an unknown token gives 401, a wrong
			// path gives 404. Naming which one points at the right setting.
			const hint =
				res.status === 401
					? " — calendarToken is wrong or was regenerated in Yamtrack"
					: res.status === 404
						? " — serverUrl looks wrong; the feed lives at /calendar/download/"
						: "";
			throw new Error(`Calendar feed returned ${res.status}${hint}`);
		}

		const events = parseIcal(await res.text());
		if (this.debug) console.log(`[MMM-seek] Parsed ${events.length} events`);

		this.sendSocketNotification("SEEK_EVENTS", { events });
	}
});
