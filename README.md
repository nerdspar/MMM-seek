# MMM-seek

[![MagicMirror²](https://img.shields.io/badge/MagicMirror²-module-1e88e5)](https://magicmirror.builders/)
[![License: MIT](https://img.shields.io/badge/license-MIT-green)](LICENSE.md)
[![Dependencies: none](https://img.shields.io/badge/dependencies-none-brightgreen)](package.json)

A [MagicMirror²](https://magicmirror.builders/) module that shows your upcoming episodes and releases from a self-hosted [Yamtrack](https://github.com/FuzzyGrim/Yamtrack) instance.

If you have been using [MMM-trakt](https://github.com/Kiina/MMM-trakt) and have since moved to self-hosted tracking, this is a drop-in replacement. Same layout and column rhythm — your own server instead of Trakt, and no OAuth to reconnect when it eventually expires.

```
Ted Lasso                       S04E04   Today
The Great British Sewing Bee    S12E07   Today 3:00 PM
Re:ZERO -Starting Life in ...   S01E80   Tomorrow
Silo                            S03E09   Thursday
Below Deck Mediterranean        S11E13   Monday 8:00 PM
Ted Lasso                       S04E05   September 1
```

## Features

- **No account, no OAuth.** Yamtrack authenticates its calendar feed with a static token, so there is no pairing flow, no token refresh, and nothing to reconnect at 2am.
- **No dependencies.** Uses `fetch` (built into Node 18+) and the `moment` MagicMirror already ships, so `npm install` is not part of the setup.
- **Honest air times.** Yamtrack pads events it has a date but no time for; those rows show the day alone rather than inventing a time. Or hide times entirely with one setting.
- **Sensible grouping.** When a show drops several episodes at once, they collapse into one row instead of filling the mirror.
- **Stays correct overnight.** The visible window is recomputed every minute, so "Today" stops meaning yesterday at midnight without waiting for the next fetch.
- **Keeps your token server-side.** The feed URL contains a credential, so it is built in the node helper and never reaches the browser — not even in debug logs.

## Requirements

- MagicMirror² running on Node 18 or newer
- A [Yamtrack](https://github.com/FuzzyGrim/Yamtrack) instance the mirror can reach, and its calendar token

## Installation

```sh
cd ~/MagicMirror/modules
git clone https://github.com/nerdspar/MMM-seek
```

That is the whole installation. There is nothing to `npm install`.

## Getting your calendar token

1. Open your Yamtrack instance and go to **Calendar**.
2. Copy the `.ics` feed URL. It looks like `https://yamtrack.example.com/calendar/download/abc123def456…`
3. The last path segment is your `calendarToken`.

> [!IMPORTANT]
> That token is a credential — anyone holding it can read your entire watch schedule. Keep it in `config.js` and out of anywhere public. The module only ever uses it server-side.

## Configuration

Add to `~/MagicMirror/config/config.js`:

```js
{
  module: "MMM-seek",
  position: "top_left",
  header: "TV Schedule",
  config: {
    serverUrl: "https://yamtrack.example.com",
    calendarToken: "abc123def456…",
    days: 7,
    maxItems: 10
  }
}
```

### Options

| Option | Type | Default | Description |
|---|---|---|---|
| `serverUrl` | `string` | — | **Required.** Your Yamtrack base URL, as the mirror can reach it. |
| `calendarToken` | `string` | — | **Required.** The last path segment of the `.ics` feed URL. |
| `days` | `number` | `1` | How far ahead to look. `0` is today only, `1` is today and tomorrow. |
| `maxItems` | `number` | `0` | Maximum rows to draw. `0` means no limit. |
| `mediaTypes` | `string[]` | `["tv","season","movie","anime"]` | Which trackers to include. See [the note below](#a-note-on-mediatypes). |
| `updateInterval` | `number` | `3600000` | How often to refetch, in ms. Release schedules barely move; hourly is plenty. |
| `initialLoadDelay` | `number` | `0` | Delay before the first fetch, in ms. Useful when several modules start at once. |
| `debug` | `boolean` | `false` | Logs event counts. Never logs the feed URL — your token is in it. |
| `styling.moduleSize` | `string` | `"small"` | `xsmall`, `small`, `medium`, `large` or `xlarge`. |
| `styling.dateFormat` | `string` | `"MMMM D"` | Used once an event is more than a week out. [Format reference](https://momentjs.com/docs/#/displaying/format/). |
| `styling.timeFormat` | `string` | `"h:mm A"` | Air time format. Set to `""` to hide times entirely. |
| `styling.collapseSameDay` | `boolean` | `true` | Collapse several episodes of one show on one day into a single row. |

### Recipes

**A quiet, day-only list** — no clock times, just what is coming:

```js
config: {
  serverUrl: "https://yamtrack.example.com",
  calendarToken: "…",
  days: 30,
  maxItems: 10,
  styling: { moduleSize: "medium", timeFormat: "" }
}
```

**Tonight only, in larger type:**

```js
config: {
  serverUrl: "https://yamtrack.example.com",
  calendarToken: "…",
  days: 0,
  styling: { moduleSize: "large" }
}
```

**A 24-hour clock:**

```js
styling: { timeFormat: "HH:mm" }
```

## Things worth knowing

### The feed covers about three months

Yamtrack builds the feed from a fixed window — 30 days back to 90 days ahead — so setting `days` beyond about 90 will not show anything further out. The data simply is not in the feed. Past events are filtered out by the module.

### Episode titles are not available

The feed carries only the show, season and episode number:

```
SUMMARY:House of the Dragon Season 3 S3 E6
DTSTART:20260727T010000Z
UID:8603
```

There is no episode title in it, and no JSON calendar endpoint to enrich from, so MMM-trakt's `showEpisodeTitle` has no equivalent here. Recovering titles would mean matching every event back to your library and querying it season by season — a lot of work for a panel that redraws once an hour.

### Most rows have no exact air time

Yamtrack pads events it knows the date but not the time for to `11:59:59`. On a typical feed that is around 60% of events. Those rows deliberately show the day alone rather than a time that would be wrong. Set `timeFormat: ""` if you would rather no row showed one.

### A note on `mediaTypes`

Stock Yamtrack **ignores query parameters** on the calendar feed and always returns everything, so this option does nothing there and is harmless left at its default.

Some forks add filtering. On those, the behaviour does not quite match what the names suggest: `tv` and `season` each return the full set, `anime` returns nothing (anime is classified as `tv`), and `movie` returns entries only for unwatched movies with a future release date. The default asks for all four so nothing goes silently missing.

## Troubleshooting

| What you see | What it means |
|---|---|
| `Calendar feed returned 401` | `calendarToken` is wrong, or was regenerated in Yamtrack. |
| `Calendar feed returned 404` | `serverUrl` is wrong. The feed lives at `/calendar/download/`. |
| `Set serverUrl and calendarToken in config.js` | One of the two required options is missing or empty. |
| `fetch failed` | The mirror cannot reach the server. Check the URL and port, and that the mirror is on a network that can see it. |
| `Nothing airing` | The feed loaded but holds no events inside your window. Try a larger `days`. |
| Nothing at all, and no error | The module is still loading. If it persists, set `debug: true` and check the MagicMirror log. |

If your server is on the same network as the mirror, point `serverUrl` at its local address. There is no reason for an hourly poll to travel out to a reverse proxy and back.

## Development

```sh
npm install   # only needed for the tests
npm test      # parser and render logic
```

`npm run preview` runs the module's real `getDom()` against a saved feed and prints the resulting table as text. It is far quicker than restarting the mirror to see what a config change does:

```sh
curl -s "https://yamtrack.example.com/calendar/download/$TOKEN" -o /tmp/cal.ics
npm run preview -- /tmp/cal.ics 30 10        # feed, days, maxItems
npm run preview -- /tmp/cal.ics 30 10 ""     # …and hide air times
```

The iCal parser has two rules that look arbitrary but are not. Each came from a real mismatch against a live feed:

- **RFC 5545 escaping is undone.** Commas arrive escaped, so `Life\, Larry and the Pursuit of Unhappiness` would otherwise render with a stray backslash.
- **`11:59:59` means "no time known".** Treating it as an air time would be wrong for the majority of a typical feed.

Both are covered by tests. If you change one, keep its test in step.

## Contributing

Issues and pull requests are welcome. Please run `npm test` before opening a PR, and add a test for anything that changes how the feed is parsed or how rows are chosen.

## Acknowledgements

- [MMM-trakt](https://github.com/Kiina/MMM-trakt) by Kiina, whose layout this follows so the two can be swapped without the mirror looking different.
- [Yamtrack](https://github.com/FuzzyGrim/Yamtrack) by FuzzyGrim, which does the actual tracking.
- The iCal parser is shared with [Seek](https://github.com/nerdspar/seek), a PWA front-end for the same data.

## Licence

[MIT](LICENSE.md)
