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
- `src/lib/usage.ts`: what was switched on, and what it costs in battery
- `src/lib/corners.ts`: sharp turns on a known route, and the error in them
- `src/lib/roads.ts`: roads from OpenStreetMap, and tracks that follow them too neatly
- `src/lib/readXml.ts`: fast reader for GPX and TCX, leaving anything unusual to the browser
- `src/lib/places.ts`: key places, and each device's error at them on every run
- `src/lib/mapPicture.ts`: pictures of the map at a chosen size, with legend, scale and credits
- `src/lib/hiding.ts`: keeps starts and finishes out of anything shared
- `src/lib/report.ts`: the shareable one-page report, and hiding places in it
- `src/lib/review.ts`: the shareable review page about one device, over every workout
- `src/lib/pace.ts`: how steady, prompt and accurate a device's own pace is
- `src/lib/conditions.ts`: where devices were worn, the checklist, and how even a comparison is
- `src/lib/basemaps.ts`: map backgrounds
- `src/lib/backup.ts`: one file with every workout
- `src/lib/conclusions.ts`: what the reviewer wrote about each device
- `src/lib/lag.ts`: response delay, and telling a slow sensor from a wrong clock
- `src/lib/apart.ts`: recordings from different days, and lining up their starts
- `src/lib/copyTable.ts`: results tables copied into articles and spreadsheets
- `src/lib/geo.ts`: GPS paths and positions
- `src/components/`: charts, device panel and summary table

Data rules: samples are rounded to whole seconds, missing values are never interpolated, lines break at
recording gaps, and speed or distance is shown only when the file contains it.

## Map backgrounds

`src/lib/basemaps.ts` lists the backgrounds: aerial photos of Spain, France, Switzerland and the United States from
their mapping agencies, and streets, topographic and cycling maps. All allow this use without a key and are credited
on the map. Only those covering the workout are offered. Nothing is requested until a background is chosen.

For photos elsewhere, choose "Your own tiles" and paste a provider's tile address, which stays in the browser. To
build one into the app instead, create `.env.local`:

    VITE_SATELLITE_TILES=https://provider.example/{z}/{x}/{y}.jpg?key=YOUR_KEY
    VITE_SATELLITE_ATTRIBUTION=Credit text the provider asks for

A key built in this way is visible to anyone who can open the app, so restrict it to your own site at the provider.

## Road-snapping check

"Look up roads" in the GPS tab asks https://overpass.private.coffee for the roads in the 1 km squares a workout passes through,
only when pressed. That service allows apps without a key and asks for modest use. Its privacy policy is on the same page. A map
file exported from openstreetmap.org works instead. Road data is © OpenStreetMap contributors, under the ODbL.

## FIT files

The app has its own FIT reader. Garmin's FIT SDK is used only by the tests, to check that reader, and is not part of
the published app because its licence does not allow passing it on. Garmin and other product names belong to their owners.
