# Make a change

## The steps

1. **Start the app** with `npm run dev` and open http://localhost:5173. This is a separate copy: it does not show the
   workouts saved on the public site, and nothing you do in it reaches that site.
2. **Make a branch**, so the published app stays as it is while you try things:

   ```bash
   git switch -c my-change
   ```

3. **Find the place** ([how](find-your-way.md)), change it and save. The page updates by itself.
4. **Check it:**

   ```bash
   npm run format
   ```

   ```bash
   npm run check
   ```

5. **Save it to GitHub.** `git add -A` includes every changed file, so look at the list from `git status` first:

   ```bash
   git status
   ```

   ```bash
   git add -A
   ```

   ```bash
   git commit -m "Say what changed"
   ```

   ```bash
   git push -u origin my-change
   ```

6. **Publish it** when you are happy. Pushing to `main` publishes the site in about a minute. If a test fails, the site
   stays as it was.

   ```bash
   git switch main
   ```

   ```bash
   git pull
   ```

   ```bash
   git merge my-change
   ```

   ```bash
   git push
   ```

   Merging this way keeps the name and address set in git. GitHub's own merge button can use the ones of your GitHub
   account instead, and commits are public.

### Undoing

- **Changes you have not committed, in one file:** `git restore src/style.css`. They cannot be brought back.
- **Something already published:** `git log --oneline` lists the changes. `git revert <code>` undoes one with a new
  commit, and `git push` publishes that. For a merge, use `git revert -m 1 <code>`.

## Common changes

### Change words

Search for the words and edit them. If a test fails afterwards, it was checking those words: change them there too.

### Change colours

- **The page:** the names at the top of `src/style.css`, such as `--accent`. The first list is light mode, the second dark.
- **The devices:** `SERIES` in `src/lib/shared/palette.ts`. Neighbouring colours were chosen to be easy to tell apart, also
  with colour blindness.
- **Reports and review pages:** `STYLE` in `src/lib/sharing/report.ts`. They are separate files, so they carry their own.

### Add something to "What was on"

Add a line to `MARKS` in `src/lib/measuring/usage.ts`:

```ts
  'Cold weather',
  'Night mode',
```

### Add a step to the test checklist

Add a line to `CHECKS` in `src/lib/measuring/conditions.ts`. The word before the colon is saved with workouts, so never
change it later. The text after it can change.

```ts
  rested: 'Every device was fully charged the day before',
```

### Add a device or brand name

FIT files hold numbers instead of names. Add them to `GARMIN` or `MAKERS` in `src/lib/reading/fitNames.ts`. The app shows
the number of a device it does not know. A test compares these with Garmin's official list, so a wrong number is caught.

### Change how the GPS score works

Both are in `src/lib/gps/gpsScore.ts`:

- `PART_INFO` holds the limits: `full` earns all points, `zero` earns none.
- `DEFAULT_WEIGHTS` says how much each part counts. Weights you changed in the app win over these.

### Change when a difference counts as clear

`ENOUGH` in `src/lib/comparing/duel.ts` is how many comparisons are needed.

### Change what counts as a hard effort, or as wrong heart rate

All in `src/lib/measuring/heartEvents.ts`:

- `CLIMB` is how many bpm heart rate must climb within a minute, and `HARD` how high it must get.
- `SHORTEST` is how many seconds an error must last to be listed.
- `REASONS` holds the words for each likely reason.

`CLIMB` and `HARD` change saved results, so raise `RESULTS_VERSION` as well (see "Change a calculation").

### Change what counts as a pause, or as a wrong clock

- `SAME_SPOT` and `CRAWL` in `src/lib/timing/pauses.ts` say how little a device may move during a gap for it to be a pause.
  They change saved results, so raise `RESULTS_VERSION` as well (see "Change a calculation").
- `CLOCK` in `src/lib/timing/apart.ts` is how many seconds a clock must be off before the app says so.

### Change when a saved route is recognised

`SHARE` and `CLOSE` in `src/lib/comparing/asBefore.ts`: how much of the workout must lie how close to the route.

### Change the running track

`KERB`, `WIDTH` and the 400 m in `src/lib/gps/oval.ts` are the official sizes. For an indoor track of 200 m, `KERB`,
`straightFor`, `laneLength`, `SHORTEST` and `LONGEST` all have to change together.

### Add a map background

Add an entry to `BASEMAPS` in `src/lib/gps/basemaps.ts`. Check first that the provider allows it, and fill in `credit`.

### Compare one more thing between devices

`MEASURES` in `src/lib/measuring/measures.ts` lists everything compared. An entry there appears by itself in Head to
head, Device, the review page and reports, as soon as a file has the value. This one shows the accuracy that devices claim
for themselves, which some files contain and the app already reads:

```ts
  {
    key: 'claimed',
    group: 'gps',
    label: 'Claimed accuracy',
    hint: 'says the device, m',
    unit: 'm',
    digits: 1,
    of: (r) => r.claimed,
  },
```

For something not measured yet, calculate it in `measureWorkout` in `src/lib/measuring/results.ts` and add it to
`DeviceResult` there.

### Change what the Results card shows

`LINES` in `src/lib/measuring/overview.ts` has one entry for each line, with the `key` of a measure in `MEASURES`. A second
key is used when no device has a value for the first.

### Change a calculation

Raise `RESULTS_VERSION` in `src/lib/measuring/results.ts` by one. Saved workouts keep their results, and this tells the app
to work them out again. **Forgetting it leaves old and new results side by side in the scoreboard.**

### Add a tab to a workout

1. Make the component in `src/components/tabs/`. `src/components/tabs/Conditions.tsx` is a good example to copy.
2. In `src/App.tsx`, add its name to `TABS`.
3. Further down, next to `current === 'conditions'`, say what it shows. The list called `available` hides a tab when there
   is nothing for it.

### Save one more setting for each device

This touches more places, and missing one loses the setting:

1. `Track` in `src/lib/shared/types.ts`: add the field, with `?` because older workouts do not have it.
2. `src/lib/storage/workouts.ts`, in three places: `TrackSettings`, `toWorkout` (saving) and `unpackWorkout` (restoring a
   backup, where the value must be checked, because the file may come from someone else).
3. `tests/library.test.ts`: copy the test called "keeps the battery life the maker promises".

## Good to know

- **Do not rename the database** `plumbline` in `src/lib/storage/workouts.ts`. It is the app's first name, and changing it
  would hide every saved workout.
- **Anything shared must hide starts and finishes.** Use `src/lib/sharing/hiding.ts`, and never put coordinates in a page.
- **Text from files or typed in** must go through `esc` before it is put in a report or review page.
- **Never commit recordings.** They contain where you live. `.gitignore` leaves out `.fit`, `.gpx`, `.tcx` and
  backup files, but not a ZIP or a renamed one.

## When something goes wrong

| You see | Try |
| --- | --- |
| `command not found: npm` | Install Node.js, then open a new terminal |
| `Cannot find module` or `vite: not found` | `npm install` |
| Red text about types, such as `is not assignable to` | It names the file and line; undo the last edit there if unsure |
| `Code style issues found` | `npm run format` |
| "The file list is out of date" in a test | `npm run format` |
| A blank page | Press F12 and read the red text under Console |
| The site did not change | Look at the Actions tab on GitHub, then reload; browsers keep the old page for up to 10 minutes |
