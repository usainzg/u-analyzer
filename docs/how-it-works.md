# How it works

There is no server. The app is a page that reads files, calculates and saves inside the browser. It is written in
TypeScript with React; charts are drawn by uPlot and maps by MapLibre.

## From a file to the screen

```text
file ─► reading/parseFile ─► Recording ─► reading/readTrack ─► Track ─► App.tsx ─► a tab ─► charts and tables
                                                                          │
                                                                          ├─► measuring/results ─► DeviceResult
                                                                          └─► storage/workouts (this browser)
```

1. **Reading.** `src/lib/reading/parseFile.ts` looks at the content, not the name, to tell FIT, TCX and GPX apart. All three
   become the same `Recording`.
2. **Settings.** `src/lib/reading/readTrack.ts` adds a name, a colour and a time shift, which makes a `Track`.
3. **Clock.** `src/lib/timing/suggestOffset.ts` compares positions, or else heart rate and other metrics, and suggests a
   shift.
4. **Showing.** `src/App.tsx` keeps the list of tracks and hands it to the tab that is open. Changing a setting replaces
   the track with a changed copy, and React draws again what depends on it.
5. **Saving.** Shortly after any change, the original files, your settings and the results go into the browser's storage.
   Files are read again each time a workout is opened, so better reading also helps old workouts.

## Over many workouts

The start page never opens the recordings. It uses the results saved with each workout, a list of `DeviceResult`.
When `RESULTS_VERSION` in `src/lib/measuring/results.ts` has gone up, it reads the files once and saves new results.

`src/lib/comparing/duel.ts` compares two devices only on workouts both recorded. If there are none, it compares the same
route on different days. A difference is clear when there are at least `ENOUGH` comparisons and the 95% range of the
difference leaves out zero.

## Rules the calculations follow

- Samples are rounded to whole seconds.
- Missing values are never filled in, and lines break where a recording has a gap.
- Distance from a route or reference is measured sideways, so a small delay does not count as a position error.
- A pause is not lost signal. FIT files say when the timer was stopped. In other files, a gap is a pause when the device
  goes on at the same spot.
- Turning around on a known route is fine: each way counts towards the distance covered.
- Speed and distance are shown only when the file contains them.
- Positions far from a known route are left out, because you were on the way there. Far is 200 m, or a tenth of a short
  route if you stay away for a minute.
- A 400 m running track is placed where it fits the laps of all devices best, with the official size and lane lengths. An
  error all devices share cannot be seen that way.
- Whole battery percents leave doubt, so battery life always has a range.

## Staying fast

- `src/lib/shared/remember.ts` keeps slow results until something they depend on changes.
- The map is loaded only when a recording has positions, and one map is kept and moved between tabs.
- `settled` in `src/App.tsx` is the list of tracks for charts and maps. It may be a moment behind, so the time-shift slider
  can answer first. Anything you type into must use `tracks` instead.

## What the browser keeps

| What | Where |
| --- | --- |
| Workouts, with the original files | IndexedDB, database `plumbline` (`src/lib/storage/workouts.ts`) |
| Sensor names, key places, conclusions, score weights, hidden areas, light or dark mode | localStorage, names starting with `u-analyzer.` |

A full backup holds the workouts, sensor names, key places and conclusions. The other settings are not in it.

## Satellite photos of your own

In the app, choose "Your own tiles" and paste a provider's address. To build one in instead, create `.env.local`:

```text
VITE_SATELLITE_TILES=https://provider.example/{z}/{x}/{y}.jpg?key=YOUR_KEY
VITE_SATELLITE_ATTRIBUTION=Credit text the provider asks for
```

A key built in this way is visible to anyone who can open the app, so restrict it to your own site at the provider.

## Tests

`tests/` has one file per topic, run by Vitest. `tests/docs.test.ts` checks these guides: that every file and name they
mention exists.
