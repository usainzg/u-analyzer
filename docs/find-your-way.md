# Find your way around

## The quickest way: search for the words on the screen

Text in the app is written in the code as you see it. To find the code behind something, search for its words.

- **In VS Code:** press Ctrl+Shift+F and type a few words, such as `Likely range`.
- **In a terminal:** `git grep "Likely range" src`

Search for a short part without numbers or names: "Left after 10 h" is written as `Left after`, because the number changes.
On GitHub, press `.` on the repository page to open it in an editor with the same search.

Once you are in a file, in VS Code:

- Ctrl+click a name to jump to where it is defined.
- Shift+F12 on a name shows everywhere it is used.
- Ctrl+P opens a file by name.

## How the folders are arranged

```text
src/
  App.tsx          the page itself: what is open, saving, and which tab is shown
  style.css        colours, spacing and layout
  components/      what you see
    home/            the start page, below the file box
    workout/         the device cards and "Share a report"
    tabs/            the tabs of a workout; gps/ and battery/ have several cards each
    shared/          the chart, the map, tables
  lib/             the calculations, with nothing visible
    reading/         FIT, TCX and GPX files
    timing/          time shifts, gaps, smoothing, delays
    gps/             tracks, known routes, laps, the GPS score
    measuring/       elevation, heart rate, pace, battery; the list of measures
    comparing/       results over many workouts
    sharing/         reports, the review page, CSV, pictures
    storage/         saved workouts and backups
    shared/          data types, colours, number formats
tests/             one file per topic
```

The rule of thumb: **something looks wrong → `components/`; a number is wrong → `lib/`.** Every file starts with a line
saying what it does, and [the file list](files.md) has them all.

## What is on the screen, and where it lives

### Start page

| On the screen | File |
| --- | --- |
| Title, file box, links | `src/App.tsx` |
| Saved workouts and their search | `src/components/home/Library.tsx` |
| Plan a fair test | `src/components/home/PlanTest.tsx` |
| Scoreboard | `src/components/home/Scoreboard.tsx` |
| Head to head | `src/components/home/HeadToHead.tsx` |
| Device | `src/components/home/DevicePage.tsx` |
| Review page: the form around it | `src/components/home/Review.tsx` |
| Review page: the page itself, and "Still to test" | `src/lib/sharing/review.ts` |
| Same route over days | `src/components/home/DayToDay.tsx` |

### An open workout

| On the screen | File | Its calculations |
| --- | --- | --- |
| Device cards on the left | `src/components/workout/TrackPanel.tsx` | `src/lib/timing/suggestOffset.ts` |
| Notice about a wrong clock, or recordings that share no time | `src/components/workout/ApartNotice.tsx` | `src/lib/timing/apart.ts` |
| Overlay | `src/components/shared/ChannelChart.tsx` | `src/lib/timing/series.ts` |
| Overlay: Results | `src/components/tabs/ResultsCard.tsx` | `src/lib/measuring/overview.ts` |
| Overlay: "Set up as before?" | `src/components/tabs/ResultsCard.tsx` | `src/lib/comparing/asBefore.ts` |
| GPS | `src/components/tabs/gps/GpsAccuracy.tsx` | `src/lib/gps/gps.ts`, `src/lib/gps/route.ts` |
| GPS: running track | `src/components/tabs/gps/RouteTools.tsx` | `src/lib/gps/oval.ts` |
| Elevation | `src/components/tabs/Elevation.tsx` | `src/lib/measuring/elevation.ts` |
| Heart rate | `src/components/tabs/HeartRate.tsx` | `src/lib/measuring/heart.ts` |
| Heart rate: "When it went wrong" and "Hard efforts" | `src/components/tabs/HeartEvents.tsx` | `src/lib/measuring/heartEvents.ts` |
| Pace | `src/components/tabs/Pace.tsx` | `src/lib/measuring/pace.ts` |
| Battery | `src/components/tabs/battery/Battery.tsx` | `src/lib/measuring/battery.ts` |
| Agreement | `src/components/tabs/Agreement.tsx` | `src/lib/timing/analysis.ts` |
| Conditions | `src/components/tabs/Conditions.tsx` | `src/lib/measuring/conditions.ts` |
| Every chart | `src/components/shared/Chart.tsx` | |
| The map | `src/components/shared/TrackMap.tsx` | `src/lib/gps/geo.ts` |
| Share a report: the window | `src/components/workout/Report.tsx` | |
| Share a report: the page itself | `src/lib/sharing/report.ts` | |

## Words used in the code

| Word | Meaning |
| --- | --- |
| `Track` | One device in the open workout: its recording and your settings for it |
| `Recording` | What a file contained, before any settings |
| `channel` | One metric, such as heart rate or power |
| `slot` | A device's place in the colour order, fixed while the workout is open |
| `offset` | The time shift of a device, in seconds |
| `model`, `mode` | The device and its GPS mode, as you typed them |
| `library`, `WorkoutSummary` | The saved workouts, with their results but without the recordings |
| `DeviceResult` | Everything measured about one device in one workout |
| `Measure` | One thing compared between devices, such as typical error |
