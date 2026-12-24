# u-analyzer

Compare recordings of one workout from several GPS devices, and turn the results into a review.

**Open it at https://usainzg.github.io/u-analyzer/**

Add FIT, TCX or GPX files, or try the simulated ride.

## Guides

| I want to… | Read |
| --- | --- |
| find where something is in the code | [Find your way around](docs/find-your-way.md) |
| change something and publish it | [Make a change](docs/make-a-change.md) |
| understand how it works | [How it works](docs/how-it-works.md) |
| see what every file does | [File list](docs/files.md) |

## Run it on your computer

You need [Node.js](https://nodejs.org/) 26 or newer. In this folder:

```bash
npm install     # once
npm run dev     # then open http://localhost:5173
```

The page updates by itself when you save a file. Press Ctrl+C in the terminal to stop.

| Command | What it does |
| --- | --- |
| `npm run dev` | Runs the app on your computer |
| `npm test` | Runs the tests |
| `npm run check` | Looks for mistakes: types, layout and tests |
| `npm run format` | Tidies the layout of the code and updates the file list |
| `npm run build` | Builds the published version into `dist/` |

Every push to `main` is tested and published by `.github/workflows/pages.yml`.

## Privacy

Files are read in the browser and never uploaded. Workouts are saved in that browser only, so use **Back up everything**
now and then. Two things contact other services, and only when asked:

- **Map backgrounds.** The provider of the chosen background can see which area is viewed.
- **"Look up roads"** in the GPS tab. It asks https://overpass.private.coffee for the roads in the 1 km squares a workout
  passes through. A map file exported from openstreetmap.org works instead.

## Credits

Road data is © OpenStreetMap contributors, under the ODbL. Map backgrounds are credited on the map. The app has its own
FIT reader. Garmin's FIT SDK is used only by the tests, to check that reader, and is not part of the published app because
its licence does not allow passing it on. Garmin and other product names belong to their owners.
