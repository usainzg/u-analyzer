import { lazy, Suspense, useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Accuracy } from './components/Accuracy';
import { BatteryChart } from './components/BatteryChart';
import { ChannelChart, type View } from './components/ChannelChart';
import type { Range } from './components/Chart';
import { DayToDay, dayGroups } from './components/DayToDay';
import { GpsAccuracy } from './components/GpsAccuracy';
import { Library } from './components/Library';
import { Scoreboard } from './components/Scoreboard';
import { Summary } from './components/Summary';
import { TrackPanel } from './components/TrackPanel';
import { withLegs } from './lib/analysis';
import { routeKey } from './lib/consistency';
import { download, safeFileName, toCsv } from './lib/exporting';
import { day } from './lib/format';
import { MAX_TRACKS, type Theme } from './lib/palette';
import { readTrack } from './lib/readTrack';
import { isFootSport } from './lib/recording';
import type { LatLon } from './lib/gps';
import type { Route } from './lib/route';
import { sampleFiles, sampleRoute, sampleSections } from './lib/sample';
import { scoreWorkout } from './lib/scoreboard';
import type { Section } from './lib/sections';
import { loadSensorNames, saveSensorNames } from './lib/sensors';
import { timeBounds } from './lib/series';
import { suggestOffset, type OffsetSuggestion } from './lib/suggestOffset';
import { CHANNELS, type Channel, type Track } from './lib/types';
import {
  deleteWorkout, isPacked, listWorkouts, loadWorkout, packWorkout, saveWorkout, toWorkout, unpackWorkout,
  type Workout, type WorkoutSummary,
} from './lib/workouts';

// The map library is large, so load it only when a recording has GPS.
const TrackMap = lazy(() => import('./components/TrackMap'));

const SMOOTHING = [0, 3, 5, 10, 15, 30, 60];
const systemTheme = (): Theme => (matchMedia('(prefers-color-scheme: dark)').matches ? 'dark' : 'light');
const message = (e: unknown) => (e instanceof Error ? e.message : 'could not be read.');

const pairKey = (a: Track, b: Track) => `${a.id}>${b.id}`;

export function App() {
  const [stored, setTracks] = useState<Track[]>([]);
  const tracks = useMemo(() => stored.map(withLegs), [stored]);
  const [tab, setTab] = useState<'overlay' | 'accuracy' | 'gps'>('overlay');
  const [problems, setProblems] = useState<string[]>([]);
  const [busy, setBusy] = useState(false);
  const [dragging, setDragging] = useState(false);
  const [smoothing, setSmoothing] = useState(0);
  const [zoom, setZoom] = useState<Range | null>(null);
  const [elapsed, setElapsed] = useState(true);
  const [paceChoice, setPace] = useState<boolean | null>(null);
  const [theme, setTheme] = useState<Theme>(systemTheme);
  /** Offsets relative to the first track, so they stay right when that track is shifted. */
  const [matches, setMatches] = useState<Record<string, OffsetSuggestion | null>>({});
  const [workoutId, setWorkoutId] = useState('');
  const [workoutName, setWorkoutName] = useState('');
  const [route, setRoute] = useState<Route | null>(null);
  const [sections, setSections] = useState<Section[]>([]);
  const [lapLine, setLapLine] = useState<LatLon | null>(null);
  const [isSample, setIsSample] = useState(false);
  const [saveState, setSaveState] = useState<'saved' | 'saving' | 'failed'>('saved');
  const [library, setLibrary] = useState<WorkoutSummary[]>([]);
  const [sensorNames, setSensorNames] = useState(loadSensorNames);
  const picker = useRef<HTMLInputElement>(null);

  useEffect(() => { document.documentElement.dataset.theme = theme; }, [theme]);

  const refreshLibrary = useCallback(() => listWorkouts().then(setLibrary, () => setLibrary([])), []);
  useEffect(() => { void refreshLibrary(); }, [refreshLibrary]);

  const show = useCallback((w: Workout, opened: Track[]) => {
    setTracks(opened);
    setWorkoutId(w.id);
    setWorkoutName(w.name);
    setSmoothing(w.smoothing);
    setRoute(w.route ?? null);
    setSections(w.sections ?? []);
    setLapLine(w.lapLine ?? null);
    setIsSample(false);
    setZoom(null);
    setPace(null);
    setTab('overlay');
  }, []);

  /** Opens all of a workout or none of it, so a file that fails to load is never lost from the saved copy. */
  const openWorkout = useCallback(async (w: Workout) => {
    show(w, await Promise.all(w.files.map((f) => readTrack(f.data, f.fileName, f.settings))));
  }, [show]);

  const persist = useCallback(async () => {
    if (!stored.length || isSample) return;
    setSaveState('saving');
    try {
      await saveWorkout({
        ...toWorkout(workoutId, workoutName, smoothing, stored, { route, sections, lapLine }),
        scores: scoreWorkout(stored, route, sections),
      });
      setSaveState('saved');
    } catch {
      setSaveState('failed');
    }
  }, [stored, isSample, workoutId, workoutName, smoothing, route, sections, lapLine]);
  useEffect(() => {
    const timer = setTimeout(() => void persist(), 400);
    return () => clearTimeout(timer);
  }, [persist]);

  const goHome = async () => {
    await persist();
    setTracks([]);
    setZoom(null);
    setProblems([]);
    await refreshLibrary();
  };

  const nameSensor = (key: string, name: string) => {
    const next = { ...sensorNames, [key]: name };
    setSensorNames(next);
    saveSensorNames(next);
  };

  const addFiles = useCallback(async (files: File[], sample = false) => {
    if (!files.length) return;
    setBusy(true);
    const errors: string[] = [];
    const added: Track[] = [];
    for (const file of files) {
      try {
        if (isPacked(await file.slice(0, 64).text())) {
          await persist();
          const workout = unpackWorkout(await file.text());
          await openWorkout(workout);
          setProblems([]);
          setBusy(false);
          return;
        }
        added.push(await readTrack(file, file.name));
      } catch (e) {
        errors.push(`${file.name}: ${message(e)}`);
      }
    }
    if (added.length && !stored.length) {
      const sport = added.find((t) => t.sport)?.sport;
      const label = sport ? sport.replace(/([a-z])([A-Z])/g, '$1 $2').replace(/_/g, ' ').toLowerCase() : 'workout';
      setWorkoutId(crypto.randomUUID());
      setWorkoutName(sample ? 'Simulated ride' : `${label[0].toUpperCase()}${label.slice(1)}, ${day(added[0].time[0])}`);
      setIsSample(sample);
      setRoute(sample ? sampleRoute() : null);
      setSections(sample ? sampleSections() : []);
      setLapLine(null);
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
        next.push({ ...track, slot });
      }
      return next;
    });
    setProblems(errors);
    setBusy(false);
  }, [stored.length, persist, openWorkout]);

  useEffect(() => {
    const hasFiles = (e: DragEvent) => e.dataTransfer?.types.includes('Files');
    const over = (e: DragEvent) => { if (hasFiles(e)) { e.preventDefault(); setDragging(true); } };
    const leave = (e: DragEvent) => { if (!e.relatedTarget) setDragging(false); };
    const drop = (e: DragEvent) => {
      if (!hasFiles(e)) return;
      e.preventDefault();
      setDragging(false);
      void addFiles([...e.dataTransfer!.files]);
    };
    addEventListener('dragover', over); addEventListener('dragleave', leave); addEventListener('drop', drop);
    return () => { removeEventListener('dragover', over); removeEventListener('dragleave', leave); removeEventListener('drop', drop); };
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

  const bounds = useMemo<Range>(() => (tracks.length ? timeBounds(tracks) : [0, 1]), [tracks]);
  const range = zoom ?? bounds;
  const pace = paceChoice ?? (tracks.length > 0 && tracks.every((t) => isFootSport(t.sport)));
  const channels = CHANNELS.filter((c) => tracks.some((t) => t.channels[c]));

  const changeZoom = useCallback((next: Range | null) => {
    if (!next) return setZoom(null);
    let [a, b] = next;
    const width = Math.min(bounds[1] - bounds[0], Math.max(10, b - a));
    const middle = (a + b) / 2;
    a = Math.min(Math.max(bounds[0], middle - width / 2), bounds[1] - width);
    b = a + width;
    setZoom(width >= bounds[1] - bounds[0] ? null : [a, b]);
  }, [bounds]);
  const zoomBy = (k: number) => {
    const middle = (range[0] + range[1]) / 2, half = ((range[1] - range[0]) / 2) * k;
    changeZoom([middle - half, middle + half]);
  };
  const pan = (direction: number) => {
    const step = (range[1] - range[0]) * 0.5 * direction;
    changeZoom([range[0] + step, range[1] + step]);
  };

  const patch = (id: string, change: Partial<Track>) =>
    setTracks((all) => all.map((t) => (t.id === id ? { ...t, ...change } : t)));
  const remove = (id: string) => { setTracks((all) => all.filter((t) => t.id !== id)); setZoom(null); };

  const suggestionFor = (t: Track) => {
    const m = matches[pairKey(first, t)];
    return m && { ...m, offset: m.offset + first.offset };
  };

  const toggle = (id: string, item: Channel | 'map') => {
    const { hidden } = tracks.find((t) => t.id === id)!;
    patch(id, { hidden: hidden.includes(item) ? hidden.filter((h) => h !== item) : [...hidden, item] });
  };
  const located = useMemo(() => tracks.filter((t) => t.positions.some(Boolean)), [tracks]);
  const view: View = { range, origin: bounds[0], elapsed, pace, smoothing, theme, sensorNames, onRange: changeZoom };

  const powered = useMemo(() => tracks.filter((t) => t.battery), [tracks]);

  const savedRoutes = useMemo(() => {
    const current = route && routeKey(route);
    const all = new Map(library.flatMap((w) => (w.route ? [[routeKey(w.route), w.route] as const] : [])));
    return [...all].filter(([key]) => key !== current).map(([, r]) => r);
  }, [library, route]);

  const openSaved = async (id: string) => {
    setBusy(true);
    try {
      const workout = await loadWorkout(id);
      if (!workout) throw new Error('It is no longer in this browser.');
      await openWorkout(workout);
      setProblems([]);
    } catch (e) {
      setProblems([`This workout could not be opened: ${message(e)}`]);
    }
    setBusy(false);
  };
  const deleteSaved = async (w: WorkoutSummary) => {
    if (!confirm(`Delete "${w.name}" and its files from this browser? This cannot be undone.`)) return;
    try { await deleteWorkout(w.id); } catch (e) { setProblems([`"${w.name}" could not be deleted: ${message(e)}`]); }
    await refreshLibrary();
  };
  const exportCsv = () =>
    download(new Blob(['\uFEFF', toCsv(tracks, range, bounds[0])], { type: 'text/csv' }), `${safeFileName(workoutName)}.csv`);
  const exportWorkout = async () => {
    const packed = await packWorkout(toWorkout(workoutId, workoutName, smoothing, stored, { route, sections, lapLine }));
    download(new Blob([packed], { type: 'application/json' }), `${safeFileName(workoutName)}.u-analyzer`);
  };

  const messages = problems.length > 0 && (
    <div className="problems" role="alert">
      <ul>{problems.map((p) => <li key={p}>{p}</li>)}</ul>
      <button className="quiet" onClick={() => setProblems([])} aria-label="Dismiss">✕</button>
    </div>
  );

  return (
    <>
      <input ref={picker} type="file" multiple hidden accept=".fit,.tcx,.gpx,.gz,.xml,.u-analyzer,.plumbline"
        onChange={(e) => { void addFiles([...e.target.files!]); e.target.value = ''; }} />
      <datalist id="gps-modes">{['GPS only', 'All systems', 'Dual-band', 'Automatic'].map((m) => <option key={m} value={m} />)}</datalist>
      {dragging && <div className="drop-overlay">Drop files to add them</div>}
      <header className="top">
        <h1><img src={`${import.meta.env.BASE_URL}icon.svg`} alt="" width="26" height="26" /> u-analyzer</h1>
        {first && <>
          <button onClick={() => void goHome()}>All workouts</button>
          <input className="workout-name" aria-label="Workout name" value={workoutName} onChange={(e) => setWorkoutName(e.target.value)} />
          <span className="muted" role="status">
            {isSample ? 'Sample, not saved' : saveState === 'failed' ? 'Not saved: this browser refused storage' : saveState === 'saving' ? 'Saving…' : 'Saved in this browser'}
          </span>
        </>}
        <button className="quiet theme" onClick={() => setTheme(theme === 'dark' ? 'light' : 'dark')}>{theme === 'dark' ? 'Light' : 'Dark'} mode</button>
      </header>

      {!first ? (
        <main className="welcome">
          <h2>Which device got it right?</h2>
          <p>Add recordings of the same workout from two or more devices and see where they disagree.</p>
          <div className="dropzone">
            <button className="primary" disabled={busy} onClick={() => picker.current!.click()}>{busy ? 'Reading…' : 'Choose files'}</button>
            <span>or drop FIT, TCX or GPX files here</span>
          </div>
          {messages}
          <p className="muted">Your files are read in this browser and never uploaded.</p>
          <button className="link" disabled={busy} onClick={() => void addFiles(sampleFiles(), true)}>Try it with a simulated ride</button>
          {library.length > 0 && <Library workouts={library} busy={busy} onOpen={(id) => void openSaved(id)} onDelete={(w) => void deleteSaved(w)} />}
          {library.some((w) => w.scores.length) && (
            <div className="insights">
              <Scoreboard workouts={library} />
              {dayGroups(library).length > 0 && <DayToDay workouts={library} theme={theme} />}
            </div>
          )}
        </main>
      ) : (
        <main className="workspace">
          <aside>
            <ul className="tracks">
              {tracks.map((t, i) => (
                <TrackPanel key={t.id} track={t} isFirst={i === 0} theme={theme} suggestion={suggestionFor(t)}
                  onChange={(change) => patch(t.id, change)} onRemove={tracks.length > 1 ? () => remove(t.id) : undefined}
                  sensorNames={sensorNames} onNameSensor={nameSensor} />
              ))}
            </ul>
            <button className="primary" disabled={busy || tracks.length >= MAX_TRACKS} onClick={() => picker.current!.click()}>
              {busy ? 'Reading…' : tracks.length >= MAX_TRACKS ? `Limit of ${MAX_TRACKS} files reached` : 'Add files'}
            </button>
            <div className="exports">
              <button onClick={exportCsv} title="Values for the visible section, one row per second">Export data (CSV)</button>
              <button onClick={() => void exportWorkout()} title="One file with the original recordings and your settings">Back up workout</button>
            </div>
            <p className="muted">Workouts are kept in this browser only. Clearing its site data deletes them, so keep your original files. A backup contains your full recordings, including any GPS and heart rate.</p>
          </aside>
          <div className="charts">
            <nav className="tabs" aria-label="Views">
              <button aria-current={tab === 'overlay' ? 'page' : undefined} onClick={() => setTab('overlay')}>Overlay</button>
              <button aria-current={tab === 'accuracy' ? 'page' : undefined} onClick={() => setTab('accuracy')}>Accuracy</button>
              {located.length > 0 && <button aria-current={tab === 'gps' ? 'page' : undefined} onClick={() => setTab('gps')}>GPS</button>}
            </nav>
            <div className="toolbar" role="group" aria-label="Chart controls">
              <label>Time
                <select value={elapsed ? 'elapsed' : 'clock'} onChange={(e) => setElapsed(e.target.value === 'elapsed')}>
                  <option value="elapsed">Elapsed</option><option value="clock">Clock</option>
                </select>
              </label>
              <label>Smoothing
                <select value={smoothing} onChange={(e) => setSmoothing(Number(e.target.value))}>
                  {SMOOTHING.map((s) => <option key={s} value={s}>{s ? `${s} s` : 'Off'}</option>)}
                </select>
              </label>
              {channels.includes('speed') && (
                <label>Speed as
                  <select value={pace ? 'pace' : 'speed'} onChange={(e) => setPace(e.target.value === 'pace')}>
                    <option value="speed">km/h</option><option value="pace">min/km</option>
                  </select>
                </label>
              )}
              <div className="buttons">
                <button onClick={() => pan(-1)} disabled={!zoom} aria-label="Move earlier" title="Move earlier">←</button>
                <button onClick={() => zoomBy(2)} disabled={!zoom} aria-label="Zoom out" title="Zoom out">−</button>
                <button onClick={() => zoomBy(0.5)} aria-label="Zoom in" title="Zoom in">+</button>
                <button onClick={() => pan(1)} disabled={!zoom} aria-label="Move later" title="Move later">→</button>
                <button onClick={() => setZoom(null)} disabled={!zoom}>Show all</button>
              </div>
            </div>
            {messages}
            <p className="muted hint">Drag across a chart to zoom, double-click to show all. Click a device name to hide it from that chart.</p>
            {tab === 'accuracy' ? (
              <Accuracy tracks={tracks} view={view} zoomed={zoom !== null} onShift={(id, offset) => patch(id, { offset })} />
            ) : tab === 'gps' && located.length > 0 ? (
              <GpsAccuracy tracks={located} view={view} bounds={bounds} zoomed={zoom !== null} onToggleMap={(id) => toggle(id, 'map')}
                route={route} onRoute={setRoute} sections={sections} onSections={setSections}
                lapLine={lapLine} onLapLine={setLapLine} savedRoutes={savedRoutes} />
            ) : (
              <div className={located.length ? 'overlay with-map' : 'overlay'}>
                {located.length > 0 && (
                  <Suspense fallback={<section className="card map muted">Loading map…</section>}>
                    <TrackMap tracks={located} range={range} bounds={bounds} theme={theme} onToggle={(id) => toggle(id, 'map')} />
                  </Suspense>
                )}
                <div className="stack">
                  {channels.map((c) => <ChannelChart key={c} channel={c} tracks={tracks} view={view} onToggle={(id) => toggle(id, c)} />)}
                  {powered.length > 0 && <BatteryChart tracks={powered} view={view} />}
                  <Summary tracks={tracks} channels={channels} range={range} zoomed={zoom !== null} pace={pace} theme={theme} />
                </div>
              </div>
            )}
          </div>
        </main>
      )}
    </>
  );
}
