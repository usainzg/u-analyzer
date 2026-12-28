// The page itself: what is open, saving, and which tab is shown.
import { Suspense, useCallback, useDeferredValue, useEffect, useMemo, useRef, useState } from 'react';
import { Agreement } from './components/tabs/Agreement';
import { wrongClocks } from './lib/timing/apart';
import { ApartNotice } from './components/workout/ApartNotice';
import { Battery } from './components/tabs/battery/Battery';
import { ChannelChart, type View } from './components/shared/ChannelChart';
import type { Range } from './components/shared/Chart';
import { Conditions } from './components/tabs/Conditions';
import { Elevation } from './components/tabs/Elevation';
import { GpsAccuracy } from './components/tabs/gps/GpsAccuracy';
import { HeartRate } from './components/tabs/HeartRate';
import { Insights } from './components/home/Insights';
import { loadMap, TrackMap } from './components/shared/LazyMap';
import { Library } from './components/home/Library';
import { Pace } from './components/tabs/Pace';
import { PlanTest } from './components/home/PlanTest';
import { Report } from './components/workout/Report';
import { ResultsCard } from './components/tabs/ResultsCard';
import { Summary } from './components/tabs/Summary';
import { TrackPanel } from './components/workout/TrackPanel';
import { withLegs } from './lib/timing/analysis';
import { isBackup, loadBackedUp, packAll, restoreAll, saveBackedUp } from './lib/storage/backup';
import { addConclusions, loadConclusions } from './lib/sharing/conclusions';
import { routeKey } from './lib/gps/consistency';
import { NO_NOTES } from './lib/measuring/conditions';
import { download, safeFileName, toCsv } from './lib/sharing/exporting';
import { day } from './lib/shared/format';
import { MAX_TRACKS, type Theme } from './lib/shared/palette';
import { readTrack, unlike } from './lib/reading/readTrack';
import { isFootSport } from './lib/reading/recording';
import type { LatLon } from './lib/gps/gps';
import { loadPlaces, mergePlaces, placesNear, savePlaces, type Place } from './lib/gps/places';
import type { Route } from './lib/gps/route';
import { sampleFiles, sampleRoute, sampleSections } from './lib/reading/sample';
import { loadWeights, saveWeights, withScores, type Weights } from './lib/gps/gpsScore';
import { measureWorkout, RESULTS_VERSION } from './lib/measuring/results';
import type { Section } from './lib/gps/sections';
import { loadSensorNames, saveSensorNames } from './lib/reading/sensors';
import { timeBounds } from './lib/timing/series';
import { suggestOffset, type OffsetSuggestion } from './lib/timing/suggestOffset';
import { CHANNELS, type Channel, type Track } from './lib/shared/types';
import {
  deleteWorkout,
  isPacked,
  listWorkouts,
  loadWorkout,
  packedPlaces,
  packWorkout,
  saveResults,
  saveWorkout,
  signature,
  toWorkout,
  unpackWorkout,
  type Workout,
  type WorkoutSummary,
} from './lib/storage/workouts';
import { cleanMarksOf } from './lib/measuring/usage';

const NO_VERDICTS: Record<string, string> = {};

const TABS = {
  overlay: 'Overlay',
  gps: 'GPS',
  elevation: 'Elevation',
  heart: 'Heart rate',
  pace: 'Pace',
  battery: 'Battery',
  accuracy: 'Agreement',
  conditions: 'Conditions',
} as const;
type Tab = keyof typeof TABS;
const SMOOTHING = [0, 3, 5, 10, 15, 30, 60];
/** The one chosen last time, or else the one the computer uses. */
function firstTheme(): Theme {
  try {
    const kept = localStorage.getItem('u-analyzer.theme');
    if (kept === 'dark' || kept === 'light') return kept;
  } catch {
    // Storage is blocked.
  }
  return matchMedia('(prefers-color-scheme: dark)').matches ? 'dark' : 'light';
}
const message = (e: unknown) => (e instanceof Error ? e.message : 'could not be read.');

/** Files are often named after the workout; the tables read better with the device. Names that mention it are left alone. */
const deviceName = (t: Track, all: Track[]) =>
  t.device && !t.name.toLowerCase().includes(t.device.toLowerCase())
    ? unlike(
        t.device,
        all.filter((x) => x !== t).map((x) => x.name),
      )
    : undefined;

const pairKey = (a: Track, b: Track) => `${a.id}>${b.id}`;

export function App() {
  const [stored, setTracks] = useState<Track[]>([]);
  const tracks = useMemo(() => stored.map(withLegs), [stored]);
  const [tab, setTab] = useState<Tab>('overlay');
  const [problems, setProblems] = useState<string[]>([]);
  const [busy, setBusy] = useState(false);
  const [dragging, setDragging] = useState(false);
  const [smoothing, setSmoothing] = useState(0);
  const [zoom, setZoom] = useState<Range | null>(null);
  const [elapsed, setElapsed] = useState(true);
  const [paceChoice, setPace] = useState<boolean | null>(null);
  const [theme, setTheme] = useState<Theme>(firstTheme);
  /** Offsets relative to the first track, so they stay right when that track is shifted. */
  const [matches, setMatches] = useState<Record<string, OffsetSuggestion | null>>({});
  const [workoutId, setWorkoutId] = useState('');
  const [workoutName, setWorkoutName] = useState('');
  const [route, setRoute] = useState<Route | null>(null);
  const [sections, setSections] = useState<Section[]>([]);
  const [lapLine, setLapLine] = useState<LatLon | null>(null);
  const [heartSlot, setHeartSlot] = useState<number | null>(null);
  const [speedSlot, setSpeedSlot] = useState<number | null>(null);
  const [notes, setNotes] = useState(NO_NOTES);
  const [places, setPlaces] = useState(loadPlaces);
  const [planning, setPlanning] = useState(false);
  const [reporting, setReporting] = useState(false);
  const [backedUp, setBackedUp] = useState(loadBackedUp);
  const changeWeights = (w: Weights) => {
    setWeights(w);
    saveWeights(w);
  };
  const [notice, setNotice] = useState('');
  const [measuring, setMeasuring] = useState(0);
  /** What is already in storage, so merely opening a workout does not count as changing it. */
  const inStorage = useRef('');
  const [isSample, setIsSample] = useState(false);
  const [saveState, setSaveState] = useState<'saved' | 'saving' | 'failed'>('saved');
  const [weights, setWeights] = useState(loadWeights);
  const [library, setLibrary] = useState<WorkoutSummary[]>([]);
  const scoredLibrary = useMemo(() => withScores(library, weights), [library, weights]);
  const knownMarks = useMemo(() => cleanMarksOf(library.flatMap((w) => w.scores)), [library]);
  const [sensorNames, setSensorNames] = useState(loadSensorNames);
  const picker = useRef<HTMLInputElement>(null);
  // Counts restored backups, so the results start again from what those brought.
  const [restores, setRestores] = useState(0);

  useEffect(() => {
    document.documentElement.dataset.theme = theme;
  }, [theme]);

  const changeTheme = () => {
    const next = theme === 'dark' ? 'light' : 'dark';
    setTheme(next);
    try {
      localStorage.setItem('u-analyzer.theme', next);
    } catch {
      // It still applies until the page is closed.
    }
  };

  // ---- Opening and saving workouts ----

  const refreshLibrary = useCallback(() => listWorkouts().then(setLibrary, () => setLibrary([])), []);
  useEffect(() => {
    void refreshLibrary();
  }, [refreshLibrary]);

  const show = useCallback((w: Workout, opened: Track[]) => {
    setTracks(opened);
    setWorkoutId(w.id);
    setWorkoutName(w.name);
    setSmoothing(w.smoothing);
    setRoute(w.route ?? null);
    setSections(w.sections ?? []);
    setLapLine(w.lapLine ?? null);
    setHeartSlot(w.heartSlot ?? null);
    setSpeedSlot(w.speedSlot ?? null);
    setNotes(w.notes ?? NO_NOTES);
    setIsSample(false);
    setZoom(null);
    setPace(null);
    setTab('overlay');
  }, []);

  /** Opens all of a workout or none of it, so a file that fails to load is never lost from the saved copy. */
  const openWorkout = useCallback(
    async (w: Workout) => {
      show(w, await Promise.all(w.files.map((f) => readTrack(f.data, f.fileName, f.settings))));
    },
    [show],
  );

  const persist = useCallback(async () => {
    if (!stored.length || isSample) return;
    const workout = toWorkout(workoutId, workoutName, smoothing, stored, {
      route,
      sections,
      lapLine,
      heartSlot,
      speedSlot,
      notes,
    });
    const now = `${workoutId} ${signature(workout)}`;
    if (now === inStorage.current) return;
    setSaveState('saving');
    try {
      await saveWorkout({
        ...workout,
        scores: measureWorkout(stored, { route, sections, lapLine, heartSlot, speedSlot }),
        measured: RESULTS_VERSION,
      });
      inStorage.current = now;
      setSaveState('saved');
    } catch {
      setSaveState('failed');
    }
  }, [
    stored,
    isSample,
    workoutId,
    workoutName,
    smoothing,
    route,
    sections,
    lapLine,
    heartSlot,
    speedSlot,
    notes,
  ]);
  useEffect(() => {
    const timer = setTimeout(() => void persist(), 400);
    return () => clearTimeout(timer);
  }, [persist]);
  // Closing the page, or switching apps on a phone, must not lose the last change.
  // Later events, such as pagehide, leave too little time to write the files.
  useEffect(() => {
    const save = () => void persist();
    document.addEventListener('visibilitychange', save);
    addEventListener('beforeunload', save);
    return () => {
      document.removeEventListener('visibilitychange', save);
      removeEventListener('beforeunload', save);
    };
  }, [persist]);

  // ---- Bringing old results up to date ----

  // Results from older versions of the calculations are brought up to date one workout at a time.
  const outdated = stored.length ? undefined : library.find((w) => w.outdated);
  useEffect(() => {
    if (!outdated) {
      setMeasuring(0);
      return;
    }
    let stopped = false;
    setMeasuring(library.filter((w) => w.outdated).length);
    const timer = setTimeout(async () => {
      let scores: ReturnType<typeof measureWorkout> = [];
      try {
        const w = await loadWorkout(outdated.id);
        if (w) {
          const opened = await Promise.all(w.files.map((f) => readTrack(f.data, f.fileName, f.settings)));
          scores = measureWorkout(opened, {
            route: w.route ?? null,
            sections: w.sections ?? [],
            lapLine: w.lapLine ?? null,
            heartSlot: w.heartSlot ?? null,
            speedSlot: w.speedSlot ?? null,
          });
        }
      } catch {
        /* A file that cannot be read has no results; opening the workout says why. */
      }
      try {
        await saveResults(outdated.id, outdated.savedAt, scores);
      } catch {
        /* Shown without saving. */
      }
      if (!stopped)
        setLibrary((all) => all.map((w) => (w.id === outdated.id ? { ...w, scores, outdated: false } : w)));
    }, 20);
    return () => {
      stopped = true;
      clearTimeout(timer);
    };
  }, [outdated, library]);

  const goHome = async () => {
    await persist();
    setTracks([]);
    setZoom(null);
    setProblems([]);
    await refreshLibrary();
  };

  // ---- Sensor names, key places and backups ----

  const nameSensor = (key: string, name: string) => {
    const next = { ...sensorNames, [key]: name };
    setSensorNames(next);
    saveSensorNames(next);
  };

  const changePlaces = useCallback((next: Place[]) => {
    setPlaces(next);
    if (!savePlaces(next))
      setProblems([
        'This browser refused to keep your key places, so they will be gone when you close the page.',
      ]);
  }, []);
  /** Read from storage rather than state, so this stays the same function while places change. */
  const addPlaces = useCallback(
    (found: Place[]) => {
      if (found.length) changePlaces(mergePlaces(loadPlaces(), found));
    },
    [changePlaces],
  );

  const restore = useCallback(
    async (file: File) => {
      const found = await restoreAll(file);
      addPlaces(found.places);
      addConclusions(found.conclusions);
      setRestores((n) => n + 1);
      setSensorNames((mine) => {
        const next = { ...found.names, ...mine };
        saveSensorNames(next);
        return next;
      });
      setBackedUp((all) => {
        const next = { ...all, ...found.saved };
        saveBackedUp(next);
        return next;
      });
      await refreshLibrary();
      setNotice(
        [
          `Restored ${found.added} new and ${found.updated} newer ${found.added + found.updated === 1 ? 'workout' : 'workouts'}.`,
          found.kept > 0 &&
            `${found.kept} already here ${found.kept === 1 ? 'was' : 'were'} left as they are.`,
          found.damaged > 0 && `${found.damaged} could not be read.`,
        ]
          .filter(Boolean)
          .join(' '),
      );
    },
    [refreshLibrary, addPlaces],
  );

  // ---- Adding files ----

  const addFiles = useCallback(
    async (files: File[], sample = false) => {
      if (!files.length) return;
      setBusy(true);
      setNotice('');
      // Fetched while the files are read, instead of after.
      loadMap().catch(() => {});
      const errors: string[] = [];
      const added: Track[] = [];
      for (const file of files) {
        try {
          const start = await file.slice(0, 64).text();
          if (isBackup(start)) {
            await persist();
            setTracks([]);
            await restore(file);
            setProblems([]);
            setBusy(false);
            return;
          }
          if (isPacked(start)) {
            await persist();
            const packed = await file.text(),
              workout = unpackWorkout(packed);
            await openWorkout(workout);
            addPlaces(packedPlaces(packed));
            setProblems([]);
            setBusy(false);
            return;
          }
          added.push(await readTrack(file, file.name));
        } catch (e) {
          errors.push(`${file.name}: ${message(e)}`);
        }
      }
      const left = added.splice(Math.max(0, MAX_TRACKS - stored.length));
      if (left.length)
        errors.push(
          `Not added, because a workout holds up to ${MAX_TRACKS} files: ${left.map((t) => t.fileName).join(', ')}`,
        );
      if (added.length && !stored.length) {
        const sport = added.find((t) => t.sport)?.sport;
        const label = sport
          ? sport
              .replace(/([a-z])([A-Z])/g, '$1 $2')
              .replace(/_/g, ' ')
              .toLowerCase()
          : 'workout';
        setWorkoutId(crypto.randomUUID());
        setWorkoutName(
          sample ? 'Simulated ride' : `${label[0].toUpperCase()}${label.slice(1)}, ${day(added[0].time[0])}`,
        );
        setIsSample(sample);
        setRoute(sample ? sampleRoute() : null);
        setSections(sample ? sampleSections() : []);
        setLapLine(null);
        setHeartSlot(null);
        setSpeedSlot(null);
        setNotes(NO_NOTES);
        setSmoothing(0);
        setPace(null);
        setTab('overlay');
      } else if (added.length && !sample) setIsSample(false);
      setTracks((current) => {
        const next = [...current];
        for (const track of added) {
          if (next.length >= MAX_TRACKS) break;
          const used = new Set(next.map((t) => t.slot));
          let slot = 0;
          while (used.has(slot)) slot++;
          next.push({
            ...track,
            slot,
            name: unlike(
              track.name,
              next.map((t) => t.name),
            ),
          });
        }
        return next;
      });
      setProblems(errors);
      setBusy(false);
    },
    [stored.length, persist, openWorkout, restore],
  );

  useEffect(() => {
    const hasFiles = (e: DragEvent) => e.dataTransfer?.types.includes('Files');
    const over = (e: DragEvent) => {
      if (hasFiles(e)) {
        e.preventDefault();
        setDragging(true);
      }
    };
    const leave = (e: DragEvent) => {
      if (!e.relatedTarget) setDragging(false);
    };
    const drop = (e: DragEvent) => {
      if (!hasFiles(e)) return;
      e.preventDefault();
      setDragging(false);
      void addFiles([...e.dataTransfer!.files]);
    };
    addEventListener('dragover', over);
    addEventListener('dragleave', leave);
    addEventListener('drop', drop);
    return () => {
      removeEventListener('dragover', over);
      removeEventListener('dragleave', leave);
      removeEventListener('drop', drop);
    };
  }, [addFiles]);

  const first = tracks[0];
  useEffect(() => {
    const pending = tracks.slice(1).find((t) => !(pairKey(first, t) in matches));
    if (!pending) return;
    const timer = setTimeout(() => {
      const found = suggestOffset({ ...pending, offset: 0 }, { ...first, offset: 0 });
      setMatches((m) => ({ ...m, [pairKey(first, pending)]: found }));
    }, 30);
    return () => clearTimeout(timer);
  }, [tracks, first, matches]);

  // The slider answers at once; charts and maps follow when there is time, skipping steps already out of date.
  const later = useDeferredValue(tracks);
  // Never the devices of a workout just closed, or without one just added.
  const settled =
    later.length === tracks.length && later.every((t, i) => t.id === tracks[i].id) ? later : tracks;
  // ---- What charts and maps show ----

  const bounds = useMemo<Range>(() => (settled.length ? timeBounds(settled) : [0, 1]), [settled]);
  const range = zoom ?? bounds;
  const pace = paceChoice ?? (tracks.length > 0 && tracks.every((t) => isFootSport(t.sport)));
  const channels = CHANNELS.filter((c) => tracks.some((t) => t.channels[c]));

  const changeZoom = useCallback(
    (next: Range | null) => {
      if (!next) return setZoom(null);
      let [a, b] = next;
      const width = Math.min(bounds[1] - bounds[0], Math.max(10, b - a));
      const middle = (a + b) / 2;
      a = Math.min(Math.max(bounds[0], middle - width / 2), bounds[1] - width);
      b = a + width;
      setZoom(width >= bounds[1] - bounds[0] ? null : [a, b]);
    },
    [bounds],
  );
  const zoomBy = (k: number) => {
    const middle = (range[0] + range[1]) / 2,
      half = ((range[1] - range[0]) / 2) * k;
    changeZoom([middle - half, middle + half]);
  };
  const pan = (direction: number) => {
    const step = (range[1] - range[0]) * 0.5 * direction;
    changeZoom([range[0] + step, range[1] + step]);
  };

  const patch = (id: string, change: Partial<Track>) =>
    setTracks((all) => all.map((t) => (t.id === id ? { ...t, ...change } : t)));
  const remove = (id: string) => {
    setTracks((all) => all.filter((t) => t.id !== id));
    setZoom(null);
  };

  const suggestionFor = (t: Track) => {
    const m = matches[pairKey(first, t)];
    return m && { ...m, offset: m.offset + first.offset };
  };

  const toggle = (id: string, item: Channel | 'map') => {
    const { hidden } = tracks.find((t) => t.id === id)!;
    patch(id, { hidden: hidden.includes(item) ? hidden.filter((h) => h !== item) : [...hidden, item] });
  };
  const located = useMemo(() => settled.filter((t) => t.positions.some(Boolean)), [settled]);
  const view: View = {
    range,
    origin: bounds[0],
    elapsed,
    pace,
    smoothing,
    theme,
    sensorNames,
    onRange: changeZoom,
  };

  const savedRoutes = useMemo(() => {
    const current = route && routeKey(route);
    const all = new Map(library.flatMap((w) => (w.route ? [[routeKey(w.route), w.route] as const] : [])));
    return [...all].filter(([key]) => key !== current).map(([, r]) => r);
  }, [library, route]);

  // ---- The start page and exports ----

  const openSaved = async (id: string) => {
    setBusy(true);
    loadMap().catch(() => {});
    try {
      const workout = await loadWorkout(id);
      if (!workout) throw new Error('It is no longer in this browser.');
      inStorage.current = `${id} ${signature(workout)}`;
      await openWorkout(workout);
      setProblems([]);
    } catch (e) {
      setProblems([`This workout could not be opened: ${message(e)}`]);
    }
    setBusy(false);
  };
  const deleteSaved = async (w: WorkoutSummary) => {
    if (!confirm(`Delete "${w.name}" and its files from this browser? This cannot be undone.`)) return;
    try {
      await deleteWorkout(w.id);
    } catch (e) {
      setProblems([`"${w.name}" could not be deleted: ${message(e)}`]);
    }
    await refreshLibrary();
  };
  const exportCsv = () =>
    download(
      new Blob(['\uFEFF', toCsv(tracks, range, bounds[0])], { type: 'text/csv' }),
      `${safeFileName(workoutName)}.csv`,
    );
  const exportWorkout = async () => {
    const packed = await packWorkout(
      toWorkout(workoutId, workoutName, smoothing, stored, {
        route,
        sections,
        lapLine,
        heartSlot,
        speedSlot,
        notes,
      }),
      placesNear(places, stored, notes.verdicts),
    );
    download(new Blob([packed], { type: 'application/json' }), `${safeFileName(workoutName)}.u-analyzer`);
  };

  const backUpAll = async () => {
    setBusy(true);
    try {
      const { file, saved } = await packAll(
        library.map((w) => w.id),
        sensorNames,
        undefined,
        places,
        loadConclusions(),
      );
      download(file, `u-analyzer backup ${new Date().toISOString().slice(0, 10)}.u-analyzer`);
      setBackedUp(saved);
      saveBackedUp(saved);
      setNotice(
        `Your backup of ${Object.keys(saved).length} ${Object.keys(saved).length === 1 ? 'workout' : 'workouts'} is in your downloads. Add that file here, or in another browser, to restore it.`,
      );
    } catch (e) {
      setProblems([`The backup could not be made: ${message(e)}`]);
    }
    setBusy(false);
  };
  const unsaved = library.filter((w) => w.savedAt > (backedUp[w.id] ?? 0)).length;
  // ---- The page itself ----

  const available = (Object.keys(TABS) as Tab[]).filter((t) =>
    t === 'gps'
      ? located.length > 0
      : t === 'elevation'
        ? channels.includes('elevation')
        : t === 'heart'
          ? channels.includes('heartRate')
          : t === 'pace'
            ? channels.includes('speed')
            : true,
  );
  const current = available.includes(tab) ? tab : 'overlay';

  const messages = problems.length > 0 && (
    <div className="problems" role="alert">
      <ul>
        {problems.map((p) => (
          <li key={p}>{p}</li>
        ))}
      </ul>
      <button className="quiet" onClick={() => setProblems([])} aria-label="Dismiss">
        ✕
      </button>
    </div>
  );

  return (
    <>
      <input
        ref={picker}
        type="file"
        multiple
        hidden
        accept=".fit,.tcx,.gpx,.gz,.xml,.u-analyzer,.plumbline"
        onChange={(e) => {
          void addFiles([...e.target.files!]);
          e.target.value = '';
        }}
      />
      <datalist id="gps-modes">
        {['GPS only', 'All systems', 'Dual-band', 'Automatic'].map((m) => (
          <option key={m} value={m} />
        ))}
      </datalist>
      {dragging && <div className="drop-overlay">Drop files to add them</div>}
      <header className="top">
        <h1>
          <img src={`${import.meta.env.BASE_URL}icon.svg`} alt="" width="26" height="26" /> u-analyzer
        </h1>
        {first && (
          <>
            <button onClick={() => void goHome()}>All workouts</button>
            <input
              className="workout-name"
              aria-label="Workout name"
              value={workoutName}
              onChange={(e) => setWorkoutName(e.target.value)}
            />
            <span className="muted" role="status">
              {isSample
                ? 'Sample, not saved'
                : saveState === 'failed'
                  ? 'Not saved: this browser refused storage'
                  : saveState === 'saving'
                    ? 'Saving…'
                    : 'Saved in this browser'}
            </span>
          </>
        )}
        <button className="quiet theme" onClick={changeTheme}>
          {theme === 'dark' ? 'Light' : 'Dark'} mode
        </button>
      </header>

      {!first ? (
        <main className={library.length ? 'welcome returning' : 'welcome'}>
          <h2>Which device got it right?</h2>
          <p>Add recordings of the same workout from two or more devices and see where they disagree.</p>
          <div className="dropzone">
            <button className="primary" disabled={busy} onClick={() => picker.current!.click()}>
              {busy ? 'Reading…' : 'Choose files'}
            </button>
            <span>or drop FIT, TCX or GPX files here</span>
          </div>
          {messages}
          <p className="muted">Your files are read in this browser and never uploaded.</p>
          <div className="starters">
            <button className="link" disabled={busy} onClick={() => void addFiles(sampleFiles(), true)}>
              Try it with a simulated ride
            </button>
            <button className="link" disabled={busy} onClick={() => picker.current!.click()}>
              Restore a backup
            </button>
            <button className="link" aria-expanded={planning} onClick={() => setPlanning(!planning)}>
              Plan a fair test
            </button>
          </div>
          {planning && <PlanTest workouts={library} onClose={() => setPlanning(false)} />}
          {notice && <p role="status">{notice}</p>}
          {library.length > 0 && (
            <Library
              workouts={library}
              busy={busy}
              onOpen={(id) => void openSaved(id)}
              onDelete={(w) => void deleteSaved(w)}
              unsaved={unsaved}
              onBackUp={() => void backUpAll()}
            />
          )}
          {measuring > 0 && (
            <p className="muted" role="status">
              Updating results: {measuring} {measuring === 1 ? 'workout' : 'workouts'} to go…
            </p>
          )}
          {library.some((w) => w.scores.length) && (
            <Insights
              key={restores}
              workouts={scoredLibrary}
              weights={weights}
              onWeights={changeWeights}
              theme={theme}
            />
          )}
        </main>
      ) : (
        <main className="workspace">
          {reporting && (
            <Report
              tracks={tracks}
              name={workoutName}
              notes={notes}
              smoothing={smoothing}
              pace={pace}
              setup={{ route, sections, lapLine, heartSlot, speedSlot }}
              workoutId={workoutId}
              library={library}
              weights={weights}
              onClose={() => setReporting(false)}
            />
          )}
          <aside>
            <ul className="tracks">
              {tracks.map((t, i) => (
                <TrackPanel
                  key={t.id}
                  track={t}
                  isFirst={i === 0}
                  theme={theme}
                  suggestion={suggestionFor(t)}
                  suggested={deviceName(t, tracks)}
                  onChange={(change) => patch(t.id, change)}
                  onRemove={tracks.length > 1 ? () => remove(t.id) : undefined}
                  sensorNames={sensorNames}
                  onNameSensor={nameSensor}
                />
              ))}
            </ul>
            <button
              className="primary"
              disabled={busy || tracks.length >= MAX_TRACKS}
              onClick={() => picker.current!.click()}
            >
              {busy
                ? 'Reading…'
                : tracks.length >= MAX_TRACKS
                  ? `Limit of ${MAX_TRACKS} files reached`
                  : 'Add files'}
            </button>
            <div className="exports">
              <button
                onClick={() => setReporting(true)}
                title="One page with the map, results, conditions and charts"
              >
                Share a report
              </button>
              <button onClick={exportCsv} title="Values for the visible section, one row per second">
                Export data (CSV)
              </button>
              <button
                onClick={() => void exportWorkout()}
                title="One file with the original recordings and your settings"
              >
                Back up workout
              </button>
            </div>
            <p className="muted">
              Workouts are kept in this browser only. Clearing its site data deletes them, so back everything
              up from All workouts now and then. A backup contains your full recordings, including any GPS and
              heart rate.
            </p>
          </aside>
          <div className="charts">
            <nav className="tabs" aria-label="Views">
              {available.map((t) => (
                <button key={t} aria-current={current === t ? 'page' : undefined} onClick={() => setTab(t)}>
                  {t === 'pace' && !pace ? 'Speed' : TABS[t]}
                </button>
              ))}
            </nav>
            <div className="toolbar" role="group" aria-label="Chart controls">
              <label>
                Time
                <select
                  value={elapsed ? 'elapsed' : 'clock'}
                  onChange={(e) => setElapsed(e.target.value === 'elapsed')}
                >
                  <option value="elapsed">Elapsed</option>
                  <option value="clock">Clock</option>
                </select>
              </label>
              <label>
                Smoothing
                <select value={smoothing} onChange={(e) => setSmoothing(Number(e.target.value))}>
                  {SMOOTHING.map((s) => (
                    <option key={s} value={s}>
                      {s ? `${s} s` : 'Off'}
                    </option>
                  ))}
                </select>
              </label>
              {channels.includes('speed') && (
                <label>
                  Speed as
                  <select
                    value={pace ? 'pace' : 'speed'}
                    onChange={(e) => setPace(e.target.value === 'pace')}
                  >
                    <option value="speed">km/h</option>
                    <option value="pace">min/km</option>
                  </select>
                </label>
              )}
              <div className="buttons">
                <button
                  onClick={() => pan(-1)}
                  disabled={!zoom}
                  aria-label="Move earlier"
                  title="Move earlier"
                >
                  ←
                </button>
                <button onClick={() => zoomBy(2)} disabled={!zoom} aria-label="Zoom out" title="Zoom out">
                  −
                </button>
                <button onClick={() => zoomBy(0.5)} aria-label="Zoom in" title="Zoom in">
                  +
                </button>
                <button onClick={() => pan(1)} disabled={!zoom} aria-label="Move later" title="Move later">
                  →
                </button>
                <button onClick={() => setZoom(null)} disabled={!zoom}>
                  Show all
                </button>
              </div>
            </div>
            {messages}
            <ApartNotice
              tracks={tracks}
              clocks={wrongClocks(tracks, suggestionFor)}
              onOffsets={(o) => {
                setTracks((all) => all.map((t) => (o.has(t.id) ? { ...t, offset: o.get(t.id)! } : t)));
                setZoom(null);
              }}
            />
            <p className="muted hint">
              Drag across a chart to zoom, double-click to show all. Click a device name to hide it from that
              chart.
            </p>
            {current === 'elevation' ? (
              <Elevation
                tracks={settled}
                route={route}
                view={view}
                onToggle={(id) => toggle(id, 'elevation')}
              />
            ) : current === 'heart' ? (
              <HeartRate
                tracks={settled}
                view={view}
                onToggle={(id) => toggle(id, 'heartRate')}
                slot={heartSlot}
                onSlot={setHeartSlot}
              />
            ) : current === 'pace' ? (
              <Pace
                tracks={settled}
                view={view}
                onToggle={(id) => toggle(id, 'speed')}
                slot={speedSlot}
                onSlot={setSpeedSlot}
              />
            ) : current === 'battery' ? (
              <Battery
                library={library}
                workoutId={workoutId}
                known={knownMarks}
                tracks={tracks}
                view={view}
                onChange={patch}
              />
            ) : current === 'conditions' ? (
              <Conditions tracks={tracks} theme={theme} notes={notes} onNotes={setNotes} onChange={patch} />
            ) : current === 'accuracy' ? (
              <Agreement
                tracks={settled}
                view={view}
                zoomed={zoom !== null}
                onShift={(id, offset) => patch(id, { offset })}
              />
            ) : current === 'gps' ? (
              <GpsAccuracy
                tracks={located}
                view={view}
                bounds={bounds}
                zoomed={zoom !== null}
                onToggleMap={(id) => toggle(id, 'map')}
                route={route}
                onRoute={setRoute}
                sections={sections}
                onSections={setSections}
                lapLine={lapLine}
                onLapLine={setLapLine}
                savedRoutes={savedRoutes}
                workoutId={workoutId}
                library={library}
                weights={weights}
                onWeights={changeWeights}
                places={places}
                onPlaces={changePlaces}
                verdicts={notes.verdicts ?? NO_VERDICTS}
                onVerdict={(id, text) => setNotes((n) => ({ ...n, verdicts: { ...n.verdicts, [id]: text } }))}
              />
            ) : (
              <div className={located.length ? 'overlay with-map' : 'overlay'}>
                {located.length > 0 && (
                  <Suspense fallback={<section className="card map muted">Loading map…</section>}>
                    <TrackMap
                      tracks={located}
                      range={range}
                      bounds={bounds}
                      theme={theme}
                      onToggle={(id) => toggle(id, 'map')}
                    />
                  </Suspense>
                )}
                <div className="stack">
                  <ResultsCard
                    key={workoutId}
                    tracks={settled}
                    setup={{ route, sections, lapLine, heartSlot, speedSlot }}
                    workoutId={workoutId}
                    library={library}
                    weights={weights}
                    pace={pace}
                    theme={theme}
                    onOpen={setTab}
                    onAsBefore={({ route, heart, speed, modes }) => {
                      if (route) setRoute(route);
                      if (heart) setHeartSlot(heart.slot);
                      if (speed) setSpeedSlot(speed.slot);
                      const mode = new Map(modes.map((m) => [m.track.id, m.mode]));
                      setTracks((all) =>
                        all.map((t) => (mode.has(t.id) ? { ...t, mode: mode.get(t.id)! } : t)),
                      );
                    }}
                  />
                  {channels.map((c) => (
                    <ChannelChart
                      key={c}
                      channel={c}
                      tracks={settled}
                      view={view}
                      onToggle={(id) => toggle(id, c)}
                    />
                  ))}
                  <Summary
                    tracks={settled}
                    channels={channels}
                    range={range}
                    zoomed={zoom !== null}
                    pace={pace}
                    theme={theme}
                  />
                </div>
              </div>
            )}
          </div>
        </main>
      )}
    </>
  );
}
