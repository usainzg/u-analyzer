import { lazy, Suspense, useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Accuracy } from './components/Accuracy';
import { ChannelChart, type View } from './components/ChannelChart';
import type { Range } from './components/Chart';
import { Summary } from './components/Summary';
import { TrackPanel } from './components/TrackPanel';
import { withLegs } from './lib/analysis';
import { day } from './lib/format';
import { MAX_TRACKS, type Theme } from './lib/palette';
import { parseFile } from './lib/parseFile';
import { isFootSport } from './lib/recording';
import { sampleFiles } from './lib/sample';
import { timeBounds } from './lib/series';
import { suggestOffset, type OffsetSuggestion } from './lib/suggestOffset';
import { CHANNELS, type Channel, type Track } from './lib/types';

// The map library is large, so load it only when a recording has GPS.
const TrackMap = lazy(() => import('./components/TrackMap'));

const SMOOTHING = [0, 3, 5, 10, 15, 30, 60];
const systemTheme = (): Theme => (matchMedia('(prefers-color-scheme: dark)').matches ? 'dark' : 'light');
const pairKey = (a: Track, b: Track) => `${a.id}>${b.id}`;

export function App() {
  const [stored, setTracks] = useState<Track[]>([]);
  const tracks = useMemo(() => stored.map(withLegs), [stored]);
  const [tab, setTab] = useState<'overlay' | 'accuracy'>('overlay');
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
  const picker = useRef<HTMLInputElement>(null);

  useEffect(() => { document.documentElement.dataset.theme = theme; }, [theme]);

  const addFiles = useCallback(async (files: File[]) => {
    if (!files.length) return;
    setBusy(true);
    const errors: string[] = [];
    const added: Track[] = [];
    for (const file of files) {
      try {
        const recording = await parseFile(file);
        added.push({
          ...recording, id: crypto.randomUUID(), fileName: file.name, slot: -1, offset: 0, hidden: [], leftOnly: false,
          name: file.name.replace(/\.gz$/i, '').replace(/\.(fit|tcx|gpx|xml)$/i, ''),
        });
      } catch (e) {
        errors.push(`${file.name}: ${e instanceof Error ? e.message : 'could not be read.'}`);
      }
    }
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
  }, []);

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
  const view: View = { range, origin: bounds[0], elapsed, pace, smoothing, theme, onRange: changeZoom };

  const messages = problems.length > 0 && (
    <div className="problems" role="alert">
      <ul>{problems.map((p) => <li key={p}>{p}</li>)}</ul>
      <button className="quiet" onClick={() => setProblems([])} aria-label="Dismiss">✕</button>
    </div>
  );

  return (
    <>
      <input ref={picker} type="file" multiple hidden accept=".fit,.tcx,.gpx,.gz,.xml"
        onChange={(e) => { void addFiles([...e.target.files!]); e.target.value = ''; }} />
      {dragging && <div className="drop-overlay">Drop files to add them</div>}
      <header className="top">
        <h1><img src="/icon.svg" alt="" width="26" height="26" /> Plumbline</h1>
        {first && <span className="muted">{day(first.time[0])}</span>}
        <button className="quiet" onClick={() => setTheme(theme === 'dark' ? 'light' : 'dark')}>{theme === 'dark' ? 'Light' : 'Dark'} mode</button>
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
          <button className="link" disabled={busy} onClick={() => void addFiles(sampleFiles())}>Try it with a simulated ride</button>
        </main>
      ) : (
        <main className="workspace">
          <aside>
            <ul className="tracks">
              {tracks.map((t, i) => (
                <TrackPanel key={t.id} track={t} isFirst={i === 0} theme={theme} suggestion={suggestionFor(t)}
                  onChange={(change) => patch(t.id, change)} onRemove={() => remove(t.id)} />
              ))}
            </ul>
            <button className="primary" disabled={busy || tracks.length >= MAX_TRACKS} onClick={() => picker.current!.click()}>
              {busy ? 'Reading…' : tracks.length >= MAX_TRACKS ? `Limit of ${MAX_TRACKS} files reached` : 'Add files'}
            </button>
            <p className="muted">Files stay in this browser. Reloading the page clears them.</p>
          </aside>
          <div className="charts">
            <nav className="tabs" aria-label="Views">
              <button aria-current={tab === 'overlay' ? 'page' : undefined} onClick={() => setTab('overlay')}>Overlay</button>
              <button aria-current={tab === 'accuracy' ? 'page' : undefined} onClick={() => setTab('accuracy')}>Accuracy</button>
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
            {tab === 'accuracy' ? <Accuracy tracks={tracks} view={view} zoomed={zoom !== null} /> : (
              <div className={located.length ? 'overlay with-map' : 'overlay'}>
                {located.length > 0 && (
                  <Suspense fallback={<section className="card map muted">Loading map…</section>}>
                    <TrackMap tracks={located} range={range} bounds={bounds} theme={theme} onToggle={(id) => toggle(id, 'map')} />
                  </Suspense>
                )}
                <div className="stack">
                  {channels.map((c) => <ChannelChart key={c} channel={c} tracks={tracks} view={view} onToggle={(id) => toggle(id, c)} />)}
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
