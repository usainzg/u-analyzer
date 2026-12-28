# File list

Made from the first line of each file by `npm run format`, so change it there.

## src/components/home

| File | What it does |
| --- | --- |
| [AccuracyByBattery.tsx](../src/components/home/AccuracyByBattery.tsx) | Scoreboard chart of GPS error against battery use. |
| [Averages.tsx](../src/components/home/Averages.tsx) | Scoreboard tables for everything except GPS. |
| [DayToDay.tsx](../src/components/home/DayToDay.tsx) | The Same route over days tab. |
| [DevicePage.tsx](../src/components/home/DevicePage.tsx) | The Device tab. |
| [HeadToHead.tsx](../src/components/home/HeadToHead.tsx) | The Head to head tab. |
| [Insights.tsx](../src/components/home/Insights.tsx) | The tabs under the saved workouts: results over all of them. |
| [Library.tsx](../src/components/home/Library.tsx) | The list of saved workouts on the start page. |
| [PlanTest.tsx](../src/components/home/PlanTest.tsx) | "Plan a fair test" on the start page. |
| [Review.tsx](../src/components/home/Review.tsx) | The Review page tab. |
| [Scoreboard.tsx](../src/components/home/Scoreboard.tsx) | The Scoreboard tab. |

## src/components/shared

| File | What it does |
| --- | --- |
| [ChannelChart.tsx](../src/components/shared/ChannelChart.tsx) | A chart of one metric, such as heart rate, for every device. |
| [Chart.tsx](../src/components/shared/Chart.tsx) | The chart used everywhere: zoom, crosshair, legend and saving an image. |
| [LazyMap.tsx](../src/components/shared/LazyMap.tsx) | Loads the map only when it is needed, because it is large. |
| [MapPicture.tsx](../src/components/shared/MapPicture.tsx) | The Save a map picture window. |
| [ResultTable.tsx](../src/components/shared/ResultTable.tsx) | A table with a Copy table button. |
| [Swatch.tsx](../src/components/shared/Swatch.tsx) | The small coloured line beside a device name. |
| [TrackMap.tsx](../src/components/shared/TrackMap.tsx) | The map. |

## src/components/tabs

| File | What it does |
| --- | --- |
| [Agreement.tsx](../src/components/tabs/Agreement.tsx) | The Agreement tab: how closely devices match on any metric. |
| [AgreementPlot.tsx](../src/components/tabs/AgreementPlot.tsx) | The scatter chart in the Agreement tab. |
| [Conditions.tsx](../src/components/tabs/Conditions.tsx) | The Conditions tab: where devices were worn, the checklist and notes. |
| [Elevation.tsx](../src/components/tabs/Elevation.tsx) | The Elevation tab. |
| [HeartEvents.tsx](../src/components/tabs/HeartEvents.tsx) | When heart rate went wrong, and the hard efforts, in the Heart rate tab. |
| [HeartRate.tsx](../src/components/tabs/HeartRate.tsx) | The Heart rate tab. |
| [LagCard.tsx](../src/components/tabs/LagCard.tsx) | Response delay, in the Agreement tab. |
| [Pace.tsx](../src/components/tabs/Pace.tsx) | The Pace tab, called Speed for sports not done on foot. |
| [ResultsCard.tsx](../src/components/tabs/ResultsCard.tsx) | The Results card in the Overlay tab: the main result of each topic, with links to the tabs behind them. |
| [Summary.tsx](../src/components/tabs/Summary.tsx) | The table of averages in the Overlay tab. |

## src/components/tabs/battery

| File | What it does |
| --- | --- |
| [Battery.tsx](../src/components/tabs/battery/Battery.tsx) | The Battery tab: results and typed levels. |
| [BatteryChart.tsx](../src/components/tabs/battery/BatteryChart.tsx) | Battery level over time. |
| [Marks.tsx](../src/components/tabs/battery/Marks.tsx) | What was on during the workout. |
| [Projected.tsx](../src/components/tabs/battery/Projected.tsx) | Projected battery life, which lasts longest, and the maker's claim. |

## src/components/tabs/gps

| File | What it does |
| --- | --- |
| [Corners.tsx](../src/components/tabs/gps/Corners.tsx) | Error in sharp turns. |
| [GpsAccuracy.tsx](../src/components/tabs/gps/GpsAccuracy.tsx) | The GPS tab. The other files in this folder are its cards. |
| [LapsCard.tsx](../src/components/tabs/gps/LapsCard.tsx) | Repeated laps. |
| [Places.tsx](../src/components/tabs/gps/Places.tsx) | Key places. |
| [RoadCheck.tsx](../src/components/tabs/gps/RoadCheck.tsx) | The road-snapping check. |
| [RouteTools.tsx](../src/components/tabs/gps/RouteTools.tsx) | Known route: load, draw or reuse one. |
| [ScoreCard.tsx](../src/components/tabs/gps/ScoreCard.tsx) | The GPS score of each device, and its weights. |
| [Surroundings.tsx](../src/components/tabs/gps/Surroundings.tsx) | Results by surroundings. |

## src/components/workout

| File | What it does |
| --- | --- |
| [ApartNotice.tsx](../src/components/workout/ApartNotice.tsx) | The notice when clocks disagree or recordings share no time. |
| [Report.tsx](../src/components/workout/Report.tsx) | The Share a report window. |
| [TrackPanel.tsx](../src/components/workout/TrackPanel.tsx) | The card of one device, on the left: name, time shift, sensors and GPS mode. |

## src/lib/comparing

| File | What it does |
| --- | --- |
| [asBefore.ts](../src/lib/comparing/asBefore.ts) | Finds in earlier workouts how to set up this one: the same route, references and GPS modes. |
| [duel.ts](../src/lib/comparing/duel.ts) | Two devices head to head, and whether a difference is clear. |
| [scoreboard.ts](../src/lib/comparing/scoreboard.ts) | Averages for each device over all workouts. |

## src/lib/gps

| File | What it does |
| --- | --- |
| [basemaps.ts](../src/lib/gps/basemaps.ts) | The map backgrounds on offer. |
| [consistency.ts](../src/lib/gps/consistency.ts) | One device on the same route over several days. |
| [corners.ts](../src/lib/gps/corners.ts) | Sharp turns on a known route, and the error in them. |
| [geo.ts](../src/lib/gps/geo.ts) | The recorded path, and the position at a moment. |
| [gps.ts](../src/lib/gps/gps.ts) | Distance from a reference track, worst spots and position delay. |
| [gpsScore.ts](../src/lib/gps/gpsScore.ts) | The GPS score: its parts, limits and weights. |
| [laps.ts](../src/lib/gps/laps.ts) | Finds repeated laps and how closely a device repeats itself. |
| [oval.ts](../src/lib/gps/oval.ts) | Finds a 400 m running track in the laps, so that it can be the known route. |
| [places.ts](../src/lib/gps/places.ts) | Key places, and the error of each device there. |
| [roads.ts](../src/lib/gps/roads.ts) | Checks whether a track follows mapped roads too neatly. |
| [route.ts](../src/lib/gps/route.ts) | Known routes, and how far a track is from them. |
| [routeResult.ts](../src/lib/gps/routeResult.ts) | Everything measured against a known route for one device. |
| [sections.ts](../src/lib/gps/sections.ts) | Stretches marked as open sky, trees or city, and the error in each. |

## src/lib/measuring

| File | What it does |
| --- | --- |
| [battery.ts](../src/lib/measuring/battery.ts) | Battery use, projected life and why a result is missing. |
| [conditions.ts](../src/lib/measuring/conditions.ts) | Where devices were worn, the test checklist, and how fair a comparison is. |
| [elevation.ts](../src/lib/measuring/elevation.ts) | Climb, drift and noise in elevation. |
| [heart.ts](../src/lib/measuring/heart.ts) | Heart rate against a chosen reference. |
| [heartEvents.ts](../src/lib/measuring/heartEvents.ts) | When heart rate went wrong and the likely reason, and how a device followed hard efforts. |
| [measures.ts](../src/lib/measuring/measures.ts) | The list of everything compared between devices, such as typical error or battery use. |
| [overview.ts](../src/lib/measuring/overview.ts) | Picks the main result of each topic for the Results card, and says what is needed for the missing ones. |
| [pace.ts](../src/lib/measuring/pace.ts) | How steady, prompt and accurate pace is. |
| [results.ts](../src/lib/measuring/results.ts) | Runs every measurement for a workout. The results are saved with it. |
| [usage.ts](../src/lib/measuring/usage.ts) | What was switched on, such as music, and what it costs in battery. |

## src/lib/reading

| File | What it does |
| --- | --- |
| [fit.ts](../src/lib/reading/fit.ts) | A small reader and writer for the FIT format itself. |
| [fitNames.ts](../src/lib/reading/fitNames.ts) | Names of sports, brands and devices for the numbers FIT files use. |
| [parseFile.ts](../src/lib/reading/parseFile.ts) | Opens a file: works out whether it is FIT, TCX or GPX and calls the right reader. |
| [parseFit.ts](../src/lib/reading/parseFit.ts) | Turns a FIT file into a recording. |
| [parseXml.ts](../src/lib/reading/parseXml.ts) | Turns a TCX or GPX file into a recording. |
| [readTrack.ts](../src/lib/reading/readTrack.ts) | Turns a file into a device in the workout, with its name and settings. |
| [readXml.ts](../src/lib/reading/readXml.ts) | A fast reader for plain XML. Anything unusual is left to the browser. |
| [recording.ts](../src/lib/reading/recording.ts) | Sorts and cleans samples, whatever file they came from. |
| [sample.ts](../src/lib/reading/sample.ts) | The simulated ride offered on the start page. |
| [sensors.ts](../src/lib/reading/sensors.ts) | Paired sensors: which one supplied each metric, and the names given to them. |

## src/lib/shared

| File | What it does |
| --- | --- |
| [format.ts](../src/lib/shared/format.ts) | Turns numbers and times into text. |
| [numbers.ts](../src/lib/shared/numbers.ts) | Fast sorting, medians and searching. |
| [palette.ts](../src/lib/shared/palette.ts) | Colours of the devices, and the most devices allowed. |
| [remember.ts](../src/lib/shared/remember.ts) | Keeps a slow result until something it depends on changes. |
| [types.ts](../src/lib/shared/types.ts) | The main data types: Recording, Track and the channels they hold. |

## src/lib/sharing

| File | What it does |
| --- | --- |
| [conclusions.ts](../src/lib/sharing/conclusions.ts) | What the reviewer wrote about each device. |
| [copyTable.ts](../src/lib/sharing/copyTable.ts) | Copies a table for an article or spreadsheet. |
| [exporting.ts](../src/lib/sharing/exporting.ts) | CSV files, chart images and downloads. |
| [hiding.ts](../src/lib/sharing/hiding.ts) | Keeps starts and finishes out of anything shared. |
| [mapPicture.ts](../src/lib/sharing/mapPicture.ts) | Pictures of the map, with legend, scale and credits. |
| [report.ts](../src/lib/sharing/report.ts) | Builds the page about one workout. |
| [review.ts](../src/lib/sharing/review.ts) | Builds the review page about one device, and the list of what is still to test. |

## src/lib/storage

| File | What it does |
| --- | --- |
| [backup.ts](../src/lib/storage/backup.ts) | Packs every workout into one backup file, and restores it. |
| [workouts.ts](../src/lib/storage/workouts.ts) | Saves and loads workouts in the browser, and packs one into a file. |

## src/lib/timing

| File | What it does |
| --- | --- |
| [analysis.ts](../src/lib/timing/analysis.ts) | Agreement between two devices, dropouts and the power curve. |
| [apart.ts](../src/lib/timing/apart.ts) | Recordings that share no time, and lining up their starts. |
| [cursor.ts](../src/lib/timing/cursor.ts) | The moment under the pointer, shared by all charts and the map. |
| [lag.ts](../src/lib/timing/lag.ts) | Tells a sensor that responds slowly from a clock that is wrong. |
| [pauses.ts](../src/lib/timing/pauses.ts) | Finds the moments a device was paused, so that they do not count as lost signal. |
| [series.ts](../src/lib/timing/series.ts) | Puts devices on one time axis for charts: gaps and smoothing. |
| [suggestOffset.ts](../src/lib/timing/suggestOffset.ts) | Finds how far a device clock is off, by matching signals. |
