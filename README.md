# MMM-seek

Upcoming episodes and releases from a self-hosted [Floppy](https://github.com/FuzzyGrim/Yamtrack) instance, for [MagicMirror²](https://github.com/MichMich/MagicMirror/).

A drop-in replacement for [MMM-trakt](https://github.com/nerdspar/MMM-trakt) that reads your own server instead of Trakt. Same layout, no cloud account, and nothing to re-authorise.

```
Ted Lasso                       S04E04   Today
The Great British Sewing Bee    S12E07   Today 3:00 PM
Re:ZERO -Starting Life in ...   S01E80   Tomorrow
Silo                            S03E09   Thursday
Below Deck Mediterranean        S11E13   Monday 8:00 PM
Ted Lasso                       S04E05   September 1
```

## Why it is simpler than MMM-trakt

Trakt uses OAuth device pairing, so MMM-trakt has to run a pairing flow, draw a QR code, store a token, refresh it before expiry, and recover when a refresh token dies. Floppy authenticates the calendar feed with a static token in the URL, so **none of that exists here**. The module either has a working token or it says so.

It also has **no dependencies**. The feed needs only `fetch` (built into Node 18+) and the `moment` that MagicMirror already provides, so `npm install` is not part of the setup.

## What it cannot show

**Episode titles.** Floppy's calendar feed carries only the show, season and episode number:

```
SUMMARY:House of the Dragon Season 3 S3 E6
DTSTART:20260727T010000Z
UID:8603
```

There is no episode title in the feed and no JSON calendar endpoint to get one from, so MMM-trakt's `showEpisodeTitle` has no equivalent. Recovering titles would mean matching each event back to your library and querying per season — too much work for a panel that redraws hourly.

**Exact air times, for most rows.** Floppy pads events it has a date but no time for to `11:59:59`, which is about 60% of a typical feed. Those rows show the day alone rather than a made-up time. Rows with a real time show it, in 12-hour form — or set `timeFormat: ''` to hide times entirely and get a clean day-only column.

## Installation

```sh
cd ~/MagicMirror/modules
git clone https://github.com/nerdspar/MMM-seek
```

That is the whole installation — there are no dependencies to install.

## Getting your calendar token

In Floppy, open **Calendar** and copy the `.ics` feed URL. It looks like:

```
http://floppy.example.com/calendar/download/abc123def456…
```

The last path segment is your `calendarToken`. **It is a credential** — anyone holding it can read your entire watch schedule — so it is only ever used server-side by this module's `node_helper.js` and never reaches the browser.

## Configuration

Add to `~/MagicMirror/config/config.js`:

```js
{
  module: 'MMM-seek',
  position: 'top_left',
  header: 'TV Schedule',
  config: {
    floppyUrl: 'http://floppy.local:8007',
    calendarToken: 'abc123def456…',

    days: 30,       // optional, default 1. 0 = today only, 1 = today and tomorrow
    maxItems: 10,   // optional, default 0 (no limit)

    // optional — Floppy tracks more than television
    mediaTypes: ['tv', 'season', 'movie', 'anime'],

    styling: {
      moduleSize: 'medium',     // xsmall | small | medium | large | xlarge
      dateFormat: 'MMMM D',     // beyond a week out — https://momentjs.com/docs/#/displaying/format/
      timeFormat: 'h:mm A',     // "" hides air times entirely
      collapseSameDay: true     // several episodes of one show in a day become "3 eps"
    }
  }
}
```

### Options

| Option | Default | Notes |
|---|---|---|
| `floppyUrl` | — | **Required.** Floppy's base URL as the mirror can reach it. |
| `calendarToken` | — | **Required.** The last path segment of the `.ics` feed URL. |
| `days` | `1` | How far ahead to look. `0` is today only. |
| `maxItems` | `0` | Rows to draw; `0` means all of them. |
| `mediaTypes` | `['tv','season','movie','anime']` | Which of Floppy's trackers to include. See the note below. |
| `updateInterval` | `3600000` | Release schedules barely move; hourly is plenty. |
| `initialLoadDelay` | `0` | Stagger the first fetch if several modules start at once. |
| `debug` | `false` | Logs event counts. Never logs the feed URL — the token is in it. |
| `styling.moduleSize` | `'small'` | `xsmall` \| `small` \| `medium` \| `large` \| `xlarge`. |
| `styling.dateFormat` | `'MMMM D'` | Used once an event is more than a week out. |
| `styling.timeFormat` | `'h:mm A'` | 12-hour. Set to `''` to hide air times, as MMM-trakt's empty `daysUntilFormat` did. |
| `styling.collapseSameDay` | `true` | Stops a batch drop filling the mirror with near-identical rows. |

The visible window is recomputed every minute from events already in hand, so "Today" stops meaning yesterday at midnight without waiting for the next hourly fetch.

### A note on `mediaTypes`

Floppy honours the filter, but not the way the names suggest. Measured against a
real feed: `tv` and `season` each return the full set, while `anime` returns
nothing — anime shows arrive under `tv`, matching how Floppy classifies them
elsewhere. `movie` returns entries only when you have unwatched movies with a
future release date.

The default asks for all four, which costs nothing and means a movie you add
later simply appears. Narrow it only if you want to *exclude* something.

## Development

```sh
npm install      # only needed to run the tests
npm test         # parser and render logic
npm run preview  # renders a saved feed as text
```

`npm run preview` runs the module's real `getDom()` against a `.ics` file and prints the table, which is the quickest way to see what a config change does without a mirror in front of you:

```sh
curl -s "http://floppy.local:8007/calendar/download/$TOKEN?media_types=tv" -o /tmp/cal.ics
npm run preview -- /tmp/cal.ics 7
```

The parser in `ical.js` is a port of the one in [Seek](https://github.com/nerdspar/seek), so the mirror and the app read the feed identically. Its two non-obvious rules — undoing RFC 5545 escaping, and treating `11:59:59` as "no time known" — were each found by a real mismatch against a 163-event feed. If you change one, change it in both.

## Licence

MIT
