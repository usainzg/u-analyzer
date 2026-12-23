# u-analyzer

Compare recordings of one workout from several devices, with a focus on GPS accuracy.

**Open it at https://usainzg.github.io/u-analyzer/**

Add FIT, TCX or GPX files, or try the simulated ride. Files are read in your browser and never uploaded. Workouts are
saved in that browser only, so use **Back up workout** to move them elsewhere. The optional street map loads
its images from OpenFreeMap, which can therefore see which area you are viewing.

## Run it yourself

    npm install     # once
    npm run dev     # start, then open http://localhost:5173
    npm test        # run the tests
    npm run build   # type-check and build to dist/

Every push to `main` is tested and published by `.github/workflows/pages.yml`.

- `src/lib/fit.ts`: a small reader for the FIT format
- `src/lib/parse*.ts`: FIT, TCX and GPX files turned into a `Recording`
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
- `src/lib/results.ts`: everything measured about each device in one workout, saved with it
- `src/lib/elevation.ts`, `heart.ts`, `battery.ts`, `routeResult.ts`: the measurements behind those results
- `src/lib/measures.ts`: the list of measures compared across workouts, and their averages
- `src/lib/gpsScore.ts`: the GPS score, its limits and weights
- `src/lib/duel.ts`: head-to-head comparisons, history and software versions
- `src/lib/backup.ts`: one file with every workout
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

## FIT files

The app has its own FIT reader. Garmin's FIT SDK is used only by the tests, to check that reader, and is not part of
the published app because its licence does not allow passing it on. Garmin and other product names belong to their owners.
