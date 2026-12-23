# Plumbline

Compare recordings of one workout from several devices. Files are read in the browser and never uploaded.

    npm install     # once
    npm run dev     # start, then open http://localhost:5173
    npm test        # run the tests
    npm run build   # type-check and build to dist/

- `src/lib/parse*.ts`: FIT, TCX and GPX readers, all producing a `Recording`
- `src/lib/series.ts`: time alignment, gap handling and smoothing
- `src/lib/suggestOffset.ts`: finds clock differences by matching signals
- `src/lib/analysis.ts`: agreement statistics, dropouts and power curve
- `src/lib/workouts.ts`: saved workouts (browser storage) and one-file backups
- `src/lib/sensors.ts`, `battery.ts`, `exporting.ts`: sensor names, battery use, CSV and images
- `src/lib/gps.ts`: distance from a reference track, worst spots and position delay
- `src/lib/route.ts`: known routes from files or drawn on the map, and distance from them
- `src/lib/sections.ts`: stretches marked by surroundings, and scores for each
- `src/lib/laps.ts`: finds repeated laps and how closely a device repeats itself
- `src/lib/scoreboard.ts`, `consistency.ts`: devices across workouts, and one device on the same route across days
- `src/lib/lag.ts`: response delay, and telling a slow sensor from a wrong clock
- `src/lib/geo.ts`: GPS paths and positions
- `src/components/`: charts, device panel and summary table

Data rules: samples are rounded to whole seconds, missing values are never interpolated, lines break at
recording gaps, and speed or distance is shown only when the file contains it.

## Satellite background

The map shows tracks only, or free OpenFreeMap streets. To add satellite imagery, get tiles from a provider
whose terms allow it, then create `.env.local` and restart the app:

    VITE_SATELLITE_TILES=https://provider.example/{z}/{x}/{y}.jpg?key=YOUR_KEY
    VITE_SATELLITE_ATTRIBUTION=Credit text the provider asks for

The key is visible to anyone who can open the app, so restrict it to your own site at the provider.

## Licence note

FIT decoding uses Garmin's FIT SDK, which has its own licence. Read `node_modules/@garmin/fitsdk/LICENSE.txt`
before publishing the app.
