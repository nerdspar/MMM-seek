/* eslint-disable no-console */

/**
 * Fetches Seek's Upcoming feed and hands the frontend plain events.
 *
 * The feed URL is the credential (anyone holding it can read your schedule), so
 * it stays on this side: built from config here, never sent to the browser and
 * never logged.
 */

const NodeHelper = require("node_helper");
const { loadFeed } = require("./feed");

module.exports = NodeHelper.create({
	start() {
		this.debug = false;
		console.log("Starting node helper for: MMM-seek");
	},

	socketNotificationReceived(notification, payload) {
		if (notification !== "SEEK_PULL") return;
		this.debug = payload.debug === true;
		loadFeed(payload)
			.then((events) => {
				if (this.debug) console.log(`[MMM-seek] ${events.length} events`);
				this.sendSocketNotification("SEEK_EVENTS", { events });
			})
			.catch((err) => {
				const message = err && err.message ? err.message : String(err);
				console.error("[MMM-seek] Fetch failed:", message);
				this.sendSocketNotification("SEEK_ERROR", { message });
			});
	}
});
