// The map.
import type { FeatureCollection } from 'geojson';
import { useEffect, useMemo, useRef, useState } from 'react';
import {
  LngLatBounds,
  Map as MapView,
  Marker,
  NavigationControl,
  setWorkerUrl,
  type GeoJSONSource,
  type StyleSpecification,
} from 'maplibre-gl';
import 'maplibre-gl/dist/maplibre-gl.css';
import workerUrl from 'maplibre-gl/dist/maplibre-gl-worker.mjs?worker&url';
import {
  BASEMAPS,
  basemapsAt,
  loadTileAddress,
  readTileAddress,
  saveTileAddress,
} from '../../lib/gps/basemaps';
import { around, endsOf, type Box } from '../../lib/sharing/hiding';
import { onCursorTime, setCursorTime } from '../../lib/timing/cursor';
import { momentNear, pathWithin, positionAt } from '../../lib/gps/geo';
import type { LatLon, Spot } from '../../lib/gps/gps';
import { firstAtLeast } from '../../lib/shared/numbers';
import type { Place } from '../../lib/gps/places';
import { color, type Theme } from '../../lib/shared/palette';
import type { Track } from '../../lib/shared/types';
import type { Range } from './Chart';
import MapPicture, { type PictureJob } from './MapPicture';
import { Swatch } from './Swatch';

setWorkerUrl(workerUrl);

/** 'none', 'satellite' (set when the app was built), 'own', or the id of a background. */
type Base = string;
const SATELLITE: string | undefined = import.meta.env.VITE_SATELLITE_TILES;
const CREDIT: string = import.meta.env.VITE_SATELLITE_ATTRIBUTION ?? '';

function baseStyle(base: Base, theme: Theme, own: string): StyleSpecification | string {
  const known = BASEMAPS.find((b) => b.id === base);
  if (known?.vector) return known.url;
  const tiles = known?.url ?? (base === 'satellite' ? SATELLITE : base === 'own' ? own : '');
  return {
    version: 8,
    sources: tiles
      ? {
          base: {
            type: 'raster',
            tiles: [tiles],
            tileSize: 256,
            maxzoom: known?.maxzoom ?? 19,
            attribution: known?.credit ?? (base === 'satellite' ? CREDIT : ''),
          },
        }
      : {},
    layers: [
      {
        id: 'background',
        type: 'background',
        paint: { 'background-color': theme === 'dark' ? '#121615' : '#eef1f0' },
      },
      ...(tiles ? [{ id: 'base', type: 'raster' as const, source: 'base' }] : []),
    ],
  };
}

interface Props {
  tracks: Track[];
  range: Range;
  bounds: Range;
  theme: Theme;
  onToggle: (id: string) => void;
  /** Numbered places to point out, in list order. */
  spots?: Spot[];
  /** A known route, or the one being drawn. */
  route?: LatLon[];
  lapLine?: LatLon | null;
  /** Set while drawing: receives each place clicked. */
  onPlace?: (point: LatLon) => void;
  /** What a click places; route points are only shown while drawing a route. */
  placing?: 'route' | 'lap';
  places?: Place[];
  /** Set to open the picture tool on one place. */
  closeUp?: Place | null;
  onCloseUp?: () => void;
}

const EMPTY: FeatureCollection = { type: 'FeatureCollection', features: [] };

/**
 * Starting a map takes the browser a while, so one is kept when its tab closes and moved into the next place that
 * needs it. `look` is the style it was last given.
 */
let spare: { map: MapView; box: HTMLDivElement; look: string; size: string } | null = null;
const lookOf = (base: Base, theme: Theme, own: string) => `${base} ${theme} ${base === 'own' ? own : ''}`;

/** Remembered while moving between tabs. */
let lastBase: Base = 'none';

export default function TrackMap({
  tracks,
  range,
  bounds,
  theme,
  onToggle,
  spots,
  route,
  lapLine,
  onPlace,
  placing = 'route',
  places,
  closeUp,
  onCloseUp,
}: Props) {
  const host = useRef<HTMLDivElement>(null);
  const map = useRef<MapView>(undefined);
  const [own, setOwn] = useState(loadTileAddress);
  const [typed, setTyped] = useState(own);
  const middle = useMemo(() => {
    const fixes = tracks.find((t) => t.positions.some(Boolean))?.positions.filter((p) => p !== null) ?? [];
    return fixes[Math.floor(fixes.length / 2)] ?? route?.[0];
  }, [tracks, route]);
  const offered = useMemo(() => basemapsAt(middle), [middle]);
  const [wanted, setWanted] = useState<Base>(lastBase);
  // Moving to a workout in another country: keep showing a photo if there is one there.
  const photo = BASEMAPS.find((b) => b.id === wanted)?.kind === 'photo';
  const base =
    BASEMAPS.some((b) => b.id === wanted) && !offered.some((b) => b.id === wanted)
      ? (photo && offered.find((b) => b.kind === 'photo')?.id) || 'none'
      : wanted;
  const overPhoto =
    base === 'satellite' || base === 'own' || offered.find((b) => b.id === base)?.kind === 'photo';
  const [ready, setReady] = useState(0);
  const [picture, setPicture] = useState<PictureJob | null>(null);
  /** What is drawn now, kept because the map does not hand its data back. */
  const drawn = useRef<Record<'paths' | 'whole' | 'route', FeatureCollection>>({
    paths: EMPTY,
    whole: EMPTY,
    route: EMPTY,
  });
  const [problem, setProblem] = useState('');
  const visible = tracks.filter((t) => !t.hidden.includes('map'));
  const live = useRef({ visible, range, theme, onPlace, base, own });
  live.current = { visible, range, theme, onPlace, base, own };
  const [from, to] = range;

  useEffect(() => {
    let kept = spare;
    spare = null;
    // Browsers take the graphics away from maps when there are too many.
    if (kept?.map.getCanvas().getContext('webgl2')?.isContextLost()) {
      kept.map.remove();
      kept = null;
    }
    const box = kept?.box ?? document.createElement('div');
    box.style.height = '100%';
    host.current!.append(box);
    let m: MapView;
    const sizeNow = () => `${box.clientWidth} ${box.clientHeight}`;
    let size = kept?.size ?? '';
    if (kept) m = kept.map;
    else {
      try {
        m = new MapView({
          container: box,
          style: baseStyle(base, live.current.theme, own),
          cooperativeGestures: true,
          attributionControl: { compact: false },
          trackResize: false,
        });
        size = sizeNow();
      } catch {
        box.remove();
        setProblem('The map needs WebGL, which this browser has turned off.');
        return;
      }
      m.addControl(new NavigationControl({ showCompass: false }), 'top-right');
    }
    map.current = m;
    // Done here because the map's own way would also resize it, slowly, when it is put aside.
    const fit = () => {
      if (box.clientWidth && size !== sizeNow()) {
        size = sizeNow();
        m.resize();
      }
    };
    fit();
    const resized = new ResizeObserver(fit);
    resized.observe(box);
    const listening: { unsubscribe: () => void }[] = [];
    listening.push(
      m.on('error', (e) => {
        if (/fetch|load|http/i.test(e.error?.message ?? ''))
          setProblem('Some of the background map could not be loaded.');
      }),
    );
    // Every style change drops our layers, so add them again and let the effects refill them.
    listening.push(
      m.on('style.load', () => {
        const empty = { type: 'FeatureCollection' as const, features: [] };
        // Zero tolerance: draw every recorded point instead of a simplified line.
        m.addSource('paths', { type: 'geojson', data: empty, tolerance: 0 });
        // The whole workout, faint behind the selected section.
        m.addSource('whole', { type: 'geojson', data: empty, tolerance: 0 });
        m.addSource('cursor', { type: 'geojson', data: empty });
        m.addSource('route', { type: 'geojson', data: empty, tolerance: 0 });
        m.addLayer({
          id: 'route-edge',
          type: 'line',
          source: 'route',
          filter: ['==', ['geometry-type'], 'LineString'],
          paint: { 'line-color': '#ffffff', 'line-width': 6 },
        });
        m.addLayer({
          id: 'route',
          type: 'line',
          source: 'route',
          filter: ['==', ['geometry-type'], 'LineString'],
          paint: { 'line-color': '#191919', 'line-width': 3, 'line-dasharray': [2, 1] },
        });
        m.addLayer({
          id: 'route-points',
          type: 'circle',
          source: 'route',
          filter: ['==', ['geometry-type'], 'Point'],
          paint: {
            'circle-color': '#ffffff',
            'circle-radius': 4,
            'circle-stroke-color': '#191919',
            'circle-stroke-width': 2,
          },
        });
        m.addLayer({
          id: 'context',
          type: 'line',
          source: 'whole',
          paint: { 'line-color': ['get', 'color'], 'line-width': 1.5, 'line-opacity': 0.35 },
        });
        // A light edge keeps the tracks readable on photos and busy maps.
        m.addLayer({
          id: 'active-edge',
          type: 'line',
          source: 'paths',
          layout: {
            'line-join': 'round',
            'line-cap': 'round',
            visibility: live.current.base === 'none' ? 'none' : 'visible',
          },
          paint: { 'line-color': '#ffffff', 'line-width': 5, 'line-opacity': 0.85 },
        });
        m.addLayer({
          id: 'active',
          type: 'line',
          source: 'paths',
          layout: { 'line-join': 'round', 'line-cap': 'round' },
          paint: { 'line-color': ['get', 'color'], 'line-width': 2.5 },
        });
        m.addLayer({
          id: 'cursor',
          type: 'circle',
          source: 'cursor',
          paint: {
            'circle-color': ['get', 'color'],
            'circle-radius': 6,
            'circle-stroke-color': '#ffffff',
            'circle-stroke-width': 2,
          },
        });
        setReady((n) => n + 1);
      }),
    );
    if (kept) {
      if (kept.look !== lookOf(base, live.current.theme, own))
        m.setStyle(baseStyle(base, live.current.theme, own), { diff: false });
      else if (m.getLayer('cursor')) setReady((n) => n + 1);
    }
    listening.push(
      m.on('mousemove', (e) => {
        const { visible, range } = live.current;
        let best: { time: number; pixels: number } | null = null;
        for (const t of visible) {
          const near = momentNear(t, [e.lngLat.lng, e.lngLat.lat], range[0], range[1]);
          if (!near) continue;
          const p = m.project(near.at);
          const pixels = Math.hypot(p.x - e.point.x, p.y - e.point.y);
          if (!best || pixels < best.pixels) best = { time: near.time, pixels };
        }
        setCursorTime(best && best.pixels < 24 ? best.time : null, 'map');
      }),
    );
    listening.push(m.on('click', (e) => live.current.onPlace?.([e.lngLat.lat, e.lngLat.lng])));
    listening.push(m.on('mouseout', () => setCursorTime(null, 'map')));
    const stop = onCursorTime((time) => {
      const { visible, theme } = live.current;
      m.getSource<GeoJSONSource>('cursor')?.setData({
        type: 'FeatureCollection',
        features:
          time === null
            ? []
            : visible.flatMap((t) => {
                const at = positionAt(t, time);
                return at
                  ? [
                      {
                        type: 'Feature' as const,
                        properties: { color: color(t.slot, theme) },
                        geometry: { type: 'Point' as const, coordinates: at },
                      },
                    ]
                  : [];
              }),
      });
    });
    return () => {
      stop();
      resized.disconnect();
      listening.forEach((l) => l.unsubscribe());
      map.current = undefined;
      m.stop();
      // Keep the map, not the tracks.
      for (const id of ['paths', 'whole', 'route', 'cursor']) m.getSource<GeoJSONSource>(id)?.setData(EMPTY);
      box.remove();
      spare?.map.remove();
      spare = { map: m, box, size, look: lookOf(live.current.base, live.current.theme, live.current.own) };
    };
  }, []);

  const firstStyle = useRef(true);
  useEffect(() => {
    if (firstStyle.current) {
      firstStyle.current = false;
      return;
    }
    setProblem('');
    map.current?.setStyle(baseStyle(base, theme, own), { diff: false });
  }, [base, theme, own]);

  // Handing tracks to the map is slow, so do it only when something it shows has changed.
  // Shifting a device moves its points in time, not on the map, so what counts is which points are in the section.
  const within = (t: Track) =>
    `${firstAtLeast(t.time, from - t.offset)} ${firstAtLeast(t.time, to - t.offset + 1e-6)}`;
  const shape = visible.map((t) => `${t.id} ${t.slot} ${within(t)}`).join('|');
  const all = visible.map((t) => `${t.id} ${t.slot}`).join('|');
  const lines = (a: number, b: number): FeatureCollection => ({
    type: 'FeatureCollection',
    features: visible.map((t) => ({
      type: 'Feature',
      properties: { color: color(t.slot, theme) },
      geometry: { type: 'MultiLineString', coordinates: pathWithin(t, a, b) },
    })),
  });
  useEffect(() => {
    const source = map.current?.getSource<GeoJSONSource>('paths');
    if (ready && source) source.setData((drawn.current.paths = lines(from, to)));
  }, [shape, theme, ready]);

  // Without a selected section the bright lines cover the faint ones completely.
  const [first, last] = bounds,
    zoomed = from > first || to < last;
  useEffect(() => {
    const source = map.current?.getSource<GeoJSONSource>('whole');
    if (ready && source) source.setData((drawn.current.whole = zoomed ? lines(first, last) : EMPTY));
  }, [all, zoomed, theme, ready]);

  const drawing = onPlace !== undefined;
  useEffect(() => {
    const source = map.current?.getSource<GeoJSONSource>('route');
    if (!ready || !source) return;
    const line = (route ?? []).map(([lat, lon]) => [lon, lat]);
    source.setData(
      (drawn.current.route = {
        type: 'FeatureCollection',
        features: [
          ...(line.length > 1
            ? [
                {
                  type: 'Feature' as const,
                  properties: {},
                  geometry: { type: 'LineString' as const, coordinates: line },
                },
              ]
            : []),
          ...(drawing && placing === 'route'
            ? line.map((coordinates) => ({
                type: 'Feature' as const,
                properties: {},
                geometry: { type: 'Point' as const, coordinates },
              }))
            : []),
        ],
      }),
    );
  }, [route, drawing, placing, ready]);

  useEffect(() => {
    const m = map.current;
    if (!m || !drawing) return;
    // Two quick clicks are two points, not a zoom.
    m.doubleClickZoom.disable();
    m.getCanvas().style.cursor = 'crosshair';
    return () => {
      m.doubleClickZoom.enable();
      m.getCanvas().style.cursor = '';
    };
  }, [drawing]);

  useEffect(() => {
    if (!map.current || !lapLine) return;
    const element = document.createElement('div');
    element.className = 'lap-marker';
    element.textContent = 'Lap';
    element.style.pointerEvents = 'none';
    const marker = new Marker({ element, anchor: 'bottom' })
      .setLngLat([lapLine[1], lapLine[0]])
      .addTo(map.current);
    return () => {
      marker.remove();
    };
  }, [lapLine]);

  useEffect(() => {
    const m = map.current;
    if (!m || !spots) return;
    const markers = spots
      .filter((s) => !s.track.hidden.includes('map'))
      .map((s) => {
        const element = document.createElement('div');
        element.className = 'spot-marker';
        element.textContent = String(spots.indexOf(s) + 1);
        element.title = `${s.track.name}: ${s.peak.toFixed(0)} m off`;
        // Let clicks through to the map while a route is drawn.
        element.style.pointerEvents = 'none';
        return new Marker({ element }).setLngLat(s.at).addTo(m);
      });
    return () => markers.forEach((marker) => marker.remove());
  }, [spots]);

  // Follow the charts: frame whatever section is selected.
  const members = tracks.map((t) => `${t.id} ${within(t)}`).join();
  const framed = useRef(false);
  useEffect(() => {
    const m = map.current;
    if (!m) return;
    const box = new LngLatBounds();
    for (const t of live.current.visible)
      for (const line of pathWithin(t, from, to)) for (const p of line) box.extend(p);
    if (box.isEmpty()) return;
    // Jump the first time: the map cancels animations while it settles to its size, leaving the whole world in view.
    const still = !framed.current || matchMedia('(prefers-reduced-motion: reduce)').matches;
    framed.current = true;
    m.fitBounds(box, { padding: 36, maxZoom: 18, duration: still ? 0 : 400 });
  }, [members]);

  const pinned = places?.map((p) => `${p.id} ${p.at} ${p.name}`).join('|');
  useEffect(() => {
    const m = map.current;
    if (!m || !places) return;
    const markers = places.map((p) => {
      const element = document.createElement('div');
      element.className = 'lap-marker place-marker';
      element.textContent = p.name || 'Unnamed place';
      element.style.pointerEvents = 'none';
      return new Marker({ element, anchor: 'bottom' }).setLngLat([p.at[1], p.at[0]]).addTo(m);
    });
    return () => markers.forEach((marker) => marker.remove());
  }, [pinned]);

  const takePicture = (place?: Place) => {
    const m = map.current,
      style = m?.getStyle() as StyleSpecification | undefined;
    if (!m || !style) {
      setProblem('The map is still loading. Try again in a moment.');
      onCloseUp?.();
      return;
    }
    const line = (data: FeatureCollection) => ({ type: 'geojson' as const, data, tolerance: 0 });
    setPicture({
      style: {
        ...style,
        sources: {
          ...style.sources,
          paths: line(drawn.current.paths),
          whole: line(drawn.current.whole),
          route: line(drawn.current.route),
          cursor: line(EMPTY),
        },
      },
      view: place ? around(place.at, place.radius) : (m.getBounds().toArray().flat() as Box),
      exact: place !== undefined,
      title: place?.name ?? '',
      photo: overPhoto,
      base,
      ends: endsOf(tracks, route),
      legend: visible.map((t) => ({ name: t.name, color: color(t.slot, theme) })),
      marks: (place ? [] : (spots ?? [])).flatMap((s, i) =>
        s.track.hidden.includes('map') ? [] : [{ at: s.at, text: String(i + 1) }],
      ),
    });
  };

  useEffect(() => {
    if (closeUp) takePicture(closeUp);
  }, [closeUp]);

  return (
    <section className="card map" aria-label="GPS map">
      <header>
        <h2>GPS tracks</h2>
        <label className="muted">
          Background{' '}
          <select value={base} onChange={(e) => setWanted((lastBase = e.target.value))}>
            <option value="none">None</option>
            <optgroup label="Photos">
              {SATELLITE && <option value="satellite">Satellite</option>}
              {offered
                .filter((b) => b.kind === 'photo')
                .map((b) => (
                  <option key={b.id} value={b.id}>
                    {b.label}
                  </option>
                ))}
              <option value="own">Your own tiles…</option>
            </optgroup>
            <optgroup label="Maps">
              {offered
                .filter((b) => b.kind === 'map')
                .map((b) => (
                  <option key={b.id} value={b.id}>
                    {b.label}
                  </option>
                ))}
            </optgroup>
          </select>
        </label>
      </header>
      <ul className="legend">
        {tracks.map((t) => (
          <li key={t.id}>
            <button aria-pressed={!t.hidden.includes('map')} onClick={() => onToggle(t.id)}>
              <Swatch slot={t.slot} theme={theme} />
              <span className="legend-name">{t.name}</span>
              {t.hidden.includes('map') && <strong>hidden</strong>}
            </button>
          </li>
        ))}
      </ul>
      <div ref={host} className="map-view" />
      <div className="actions">
        <button onClick={() => takePicture()}>Save picture</button>
      </div>
      {picture && (
        <MapPicture
          job={picture}
          onClose={() => {
            setPicture(null);
            onCloseUp?.();
          }}
        />
      )}
      {base === 'own' && (
        <>
          <form
            className="actions"
            onSubmit={(e) => {
              e.preventDefault();
              const url = readTileAddress(typed);
              if (typed.trim() && !url) {
                setProblem('The address must start with https:// and contain {z}, {x} and {y}.');
                return;
              }
              setProblem('');
              saveTileAddress(url ?? '');
              setOwn(url ?? '');
            }}
          >
            <input
              aria-label="Tile address"
              placeholder="https://…/{z}/{x}/{y}.jpg?key=…"
              value={typed}
              onChange={(e) => setTyped(e.target.value)}
            />
            <button>{typed.trim() ? 'Use' : 'Clear'}</button>
          </form>
          <p className="muted note">
            For satellite photos anywhere, paste the tile address of a provider you have an account with, such
            as MapTiler. It is kept in this browser only. Follow the provider's terms.
          </p>
        </>
      )}
      {problem && (
        <p className="muted note" role="status">
          {problem}
        </p>
      )}
      {overPhoto && base !== 'own' && (
        <p className="muted note">
          Photos can be off by a metre or so, and more on steep ground. Compare devices with each other before
          blaming one of them.
        </p>
      )}
      {(base === 'topo' || base === 'cycling') && (
        <p className="muted note">Volunteers run this map, so it can take a while to appear.</p>
      )}
      {base !== 'none' && (base !== 'own' || own) && (
        <p className="muted note">
          The map provider can see which area you are viewing. Your files are not sent.
        </p>
      )}
    </section>
  );
}
