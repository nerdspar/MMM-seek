/* global Module, Log, moment, config */

/**
 * MMM-seek — upcoming episodes and releases from a self-hosted Yamtrack.
 *
 * Shaped after MMM-trakt, which this replaces. Two differences are worth knowing
 * before comparing them side by side:
 *
 *   • No episode titles. The calendar feed carries only the show, season
 *     and episode number, so there is nothing to print. MMM-trakt had them
 *     because Trakt's API returned them; there is no equivalent here.
 *
 *   • Air times are shown only when real. Roughly 60% of the feed has a date but
 *     no time, which Yamtrack pads to 11:59:59 — printing that as an air time
 *     would be wrong far more often than right, so those rows show the day only.
 */

Module.register("MMM-seek", {
	defaults: {
		/** Yamtrack's base URL as this mirror can reach it. */
		serverUrl: "",
		/** Accepted as an alias for serverUrl. Earlier versions used this name. */
		floppyUrl: "",
		/** Yamtrack → Calendar → the token in the .ics feed URL. */
		calendarToken: "",

		/** Release schedules barely move; hourly is plenty. */
		updateInterval: 60 * 60 * 1000,
		initialLoadDelay: 0,

		/** How far ahead to look, in days. 1 = today and tomorrow. */
		days: 1,
		/** Cap the rows drawn. 0 or omitted means no cap. */
		maxItems: 0,
		/** Floppy tracks more than television; ask for what you want to see. */
		mediaTypes: ["tv", "season", "movie", "anime"],

		debug: false,

		styling: {
			moduleSize: "small",
			/** Used once an event is more than a week out. */
			dateFormat: "MMMM D",
			/** 12-hour by default. Set to "" to hide air times altogether, which is
			 *  what MMM-trakt's empty daysUntilFormat did. */
			timeFormat: "h:mm A",
			/** Collapse several episodes of one show on one day into one row. */
			collapseSameDay: true
		}
	},

	getStyles() {
		return ["MMM-seek.css"];
	},

	getScripts() {
		return ["moment.js"];
	},

	start() {
		Log.info("Starting module: " + this.name);
		moment.locale(config.language);
		this.config.styling = { ...this.defaults.styling, ...this.config.styling };
		this.events = [];
		this.error = null;
		this.loaded = false;
		this.scheduleUpdate(this.config.initialLoadDelay);
	},

	getHeader() {
		return this.data.header;
	},

	/**
	 * Events inside the configured window, newest-first, with same-show-same-day
	 * runs collapsed.
	 *
	 * The window is applied here rather than in the fetch so that the day rolling
	 * over re-filters the events already in hand — the feed is only pulled hourly,
	 * and "Today" has to stop meaning yesterday without waiting for that.
	 */
	visibleEvents() {
		const start = moment().startOf("day");
		const end = moment().startOf("day").add(this.config.days, "days").endOf("day");

		const inWindow = this.events.filter((e) => {
			const at = moment(e.start);
			return at.isSameOrAfter(start) && at.isSameOrBefore(end);
		});

		if (!this.config.styling.collapseSameDay) return this.capped(inWindow);

		/* One show can drop several episodes at once, which would otherwise fill
		   the mirror with near-identical rows. Keep the earliest and mark it. */
		const groups = new Map();
		for (const e of inWindow) {
			const key = `${e.title}|${moment(e.start).format("YYYY-MM-DD")}`;
			const existing = groups.get(key);
			if (!existing) groups.set(key, { ...e, count: 1 });
			else existing.count++;
		}

		return this.capped([...groups.values()].sort((a, b) => a.start.localeCompare(b.start)));
	},

	capped(list) {
		const max = Number(this.config.maxItems) || 0;
		return max > 0 ? list.slice(0, max) : list;
	},

	/** "Today", "Tomorrow", a weekday inside the week, else a short date. */
	dayLabel(at) {
		const days = at.clone().startOf("day").diff(moment().startOf("day"), "days");
		if (days === 0) return "Today";
		if (days === 1) return "Tomorrow";
		if (days > 1 && days <= 6) return at.format("dddd");
		return at.format(this.config.styling.dateFormat);
	},

	getDom() {
		const wrapper = document.createElement("div");

		if (this.error) {
			wrapper.className = "dimmed small";
			wrapper.innerHTML = this.error;
			return wrapper;
		}

		const rows = this.visibleEvents();
		if (!rows.length) {
			wrapper.className = "dimmed light small";
			wrapper.innerHTML = this.loaded ? "Nothing airing" : "Loading&hellip;";
			return wrapper;
		}

		const table = document.createElement("table");
		table.className = this.config.styling.moduleSize + " seekTable";

		for (const e of rows) {
			const at = moment(e.start);
			const row = table.insertRow(-1);
			row.className = "normal";

			const title = row.insertCell();
			title.className = "bright seekShowTitle";
			title.textContent = e.title;

			const code = row.insertCell();
			code.className = "seekEpisode";
			if (e.count > 1) {
				code.textContent = `${e.count} eps`;
			} else if (e.season !== null && e.episode !== null) {
				const s = String(e.season).padStart(2, "0");
				const ep = String(e.episode).padStart(2, "0");
				code.textContent = `S${s}E${ep}`;
			} else {
				// Movies have no season or episode; the row is the release itself.
				code.textContent = "";
			}

			const when = row.insertCell();
			when.className = "light seekAirtime";
			/* An empty timeFormat hides times entirely; otherwise a time is shown
			   only where the feed carries a real one. */
			const showTime = Boolean(this.config.styling.timeFormat) && e.hasTime;
			when.textContent = showTime
				? `${this.dayLabel(at)} ${at.format(this.config.styling.timeFormat)}`
				: this.dayLabel(at);
		}

		wrapper.appendChild(table);
		return wrapper;
	},

	pull() {
		this.sendSocketNotification("SEEK_PULL", {
			// floppyUrl was the original name; keep it working rather than break
			// anyone's config over a rename.
			serverUrl: this.config.serverUrl || this.config.floppyUrl,
			calendarToken: this.config.calendarToken,
			mediaTypes: this.config.mediaTypes,
			debug: this.config.debug
		});
	},

	socketNotificationReceived(notification, payload) {
		if (notification === "SEEK_EVENTS") {
			this.events = payload.events || [];
			this.loaded = true;
			this.error = null;
			this.updateDom();
		}
		if (notification === "SEEK_ERROR") {
			this.error = "Seek: " + payload.message;
			this.updateDom();
		}
	},

	scheduleUpdate(delay) {
		const wait = typeof delay === "number" && delay >= 0 ? delay : 0;
		setTimeout(() => {
			this.pull();
			setInterval(() => this.pull(), this.config.updateInterval);
		}, wait);

		/* Redraw on the hour regardless of fetching. "Today" and "Tomorrow" are
		   relative to now, so at midnight every label on screen becomes wrong and
		   would stay wrong until the next pull. */
		setInterval(() => this.updateDom(), 60 * 1000);
	}
});
