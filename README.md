# Plumbline

Compare recordings of one workout from several devices. Files are read in the browser and never uploaded.

    npm install     # once
    npm run dev     # start, then open http://localhost:5173
    npm test        # run the tests
    npm run build   # type-check and build to dist/

- `src/lib/parse*.ts`: FIT, TCX and GPX readers, all producing a `Recording`
- `src/lib/series.ts`: time alignment, gap handling and smoothing
- `src/lib/suggestOffset.ts`: finds clock differences by matching signals
- `src/components/`: charts, device panel and summary table

Data rules: samples are rounded to whole seconds, missing values are never interpolated, lines break at
recording gaps, and speed or distance is shown only when the file contains it.

FIT decoding uses Garmin's FIT SDK, which has its own licence. Read `node_modules/@garmin/fitsdk/LICENSE.txt`
before publishing the app.
