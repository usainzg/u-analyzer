// The Save a map picture window.
import { useEffect, useMemo, useRef, useState } from 'react';
import type { StyleSpecification } from 'maplibre-gl';
import { download, safeFileName } from '../../lib/sharing/exporting';
import { areasFor, cutSources, frame, HIDE_CHOICES, isHidden, type Box } from '../../lib/sharing/hiding';
import type { LatLon } from '../../lib/gps/gps';
import { dress, renderMap, SIZES, type Rendered, type Size } from '../../lib/sharing/mapPicture';

export interface PictureJob {
  style: StyleSpecification;
  /** What the map shows. */
  view: Box;
  /** Show just that, instead of framing the tracks in it. */
  exact: boolean;
  title: string;
  photo: boolean;
  base: string;
  legend: { name: string; color: string }[];
  marks: { at: [lon: number, lat: number]; text: string }[];
  ends: LatLon[];
}

/** Carried from one picture to the next, so a series looks alike. */
let last: { size: Size; hide: number; legend: boolean; scale: boolean; marks: boolean } = {
  size: 'article',
  hide: 500,
  legend: true,
  scale: true,
  marks: true,
};

export default function MapPicture({ job, onClose }: { job: PictureJob; onClose: () => void }) {
  const dialog = useRef<HTMLDialogElement>(null),
    shown = useRef<HTMLDivElement>(null);
  const [title, setTitle] = useState(job.title);
  const [look, setLook] = useState(last);
  const [base, setBase] = useState<Rendered | null>(null);
  const [empty, setEmpty] = useState(false);
  const [problem, setProblem] = useState('');
  const areas = useMemo(() => areasFor(job.ends, look.hide), [job, look.hide]);
  const change = (part: Partial<typeof last>) => setLook((l) => (last = { ...l, ...part }));
  useEffect(() => {
    dialog.current?.showModal();
  }, []);
  useEffect(() => {
    const stop = new AbortController();
    setBase(null);
    setProblem('');
    const { sources, tracks: left } = cutSources(job.style.sources, areas);
    const [w, s, e, n] = job.view;
    setEmpty(!left.flat().some(([x, y]) => x >= w && x <= e && y >= s && y <= n));
    renderMap(
      { ...job.style, sources },
      job.exact ? job.view : frame(left, job.view),
      look.size,
      job.photo,
      stop.signal,
    ).then(
      (done) => {
        if (!stop.signal.aborted) setBase(done);
      },
      () => {
        if (!stop.signal.aborted) setProblem('The picture could not be made in this browser.');
      },
    );
    return () => stop.abort();
  }, [job, look.size, areas]);

  const marks = useMemo(() => job.marks.filter((m) => !isHidden([m.at[1], m.at[0]], areas)), [job, areas]);
  const canvas = useMemo(
    () =>
      base &&
      dress(base, {
        title,
        legend: look.legend ? job.legend : [],
        scale: look.scale,
        marks: look.marks ? marks : [],
      }),
    [base, title, look, marks, job],
  );
  useEffect(() => {
    shown.current?.replaceChildren(...(canvas ? [canvas] : []));
  }, [canvas]);
  const save = () =>
    canvas?.toBlob(
      (blob) => {
        if (blob) download(blob, `${safeFileName(title.trim() || 'map')}.${job.photo ? 'jpg' : 'png'}`);
        else setProblem('The picture could not be saved in this browser.');
      },
      job.photo ? 'image/jpeg' : 'image/png',
      0.92,
    );
  const tick = (key: 'legend' | 'scale' | 'marks', label: string) => (
    <label>
      <input type="checkbox" checked={look[key]} onChange={(e) => change({ [key]: e.target.checked })} />{' '}
      {label}
    </label>
  );
  return (
    <dialog ref={dialog} className="report picture-dialog" aria-label="Save a map picture" onClose={onClose}>
      <header>
        <h2>Save a map picture</h2>
        <button className="quiet" onClick={() => dialog.current!.close()} aria-label="Close">
          ✕
        </button>
      </header>
      <div className="pickers">
        <label>
          Title{' '}
          <input
            className="title"
            maxLength={120}
            placeholder="None"
            value={title}
            onChange={(e) => setTitle(e.target.value)}
          />
        </label>
        <label>
          Size
          <select value={look.size} onChange={(e) => change({ size: e.target.value as Size })}>
            {Object.entries(SIZES).map(([k, s]) => (
              <option key={k} value={k}>
                {s.label}
              </option>
            ))}
          </select>
        </label>
        <label>
          Hide around start and finish
          <select value={look.hide} onChange={(e) => change({ hide: Number(e.target.value) })}>
            {HIDE_CHOICES.map(([m, label]) => (
              <option key={m} value={m}>
                {label}
              </option>
            ))}
          </select>
        </label>
        {tick('legend', 'Legend')}
        {tick('scale', 'Scale')}
        {job.marks.length > 0 && tick('marks', 'Numbers')}
      </div>
      <div ref={shown} className="preview" role="img" aria-label="Preview of the picture" aria-busy={!base} />
      {!base && !problem && (
        <p className="muted" role="status">
          Drawing the picture…
        </p>
      )}
      {problem && (
        <p className="warning" role="alert">
          {problem}
        </p>
      )}
      {empty && (
        <p className="warning">
          {look.hide > 0
            ? 'No tracks are left to show here, because this is close to a start or finish. Hide a smaller distance only if the place is not private.'
            : 'No tracks are in view here.'}
        </p>
      )}
      {base?.partial && (
        <p className="warning">
          Part of the background did not arrive. Close this and try again in a moment.
        </p>
      )}
      <p className="muted">
        {job.exact
          ? 'It shows the place and a little around it.'
          : 'It shows the tracks now in view on the map, so zoom and move the map first.'}
        {job.base !== 'none' &&
          ' The background shows real places, so check that nothing private is in view.'}
        {look.hide > 0 && ' Tracks near each start and finish are left out.'}
        {job.base === 'own' &&
          ' Check that your tile provider allows publishing pictures, and add the credit it asks for.'}
        {job.base === 'topo' && " OpenTopoMap's licence (CC-BY-SA) also applies to pictures made from it."}
      </p>
      <div className="actions">
        <button className="primary" disabled={!canvas} onClick={save}>
          Save the picture
        </button>
      </div>
    </dialog>
  );
}
