// The Share a report window.
import { useEffect, useMemo, useRef, useState } from 'react';
import type { TestNotes } from '../../lib/measuring/conditions';
import { download, safeFileName } from '../../lib/sharing/exporting';
import { day } from '../../lib/shared/format';
import { HIDE_CHOICES } from '../../lib/sharing/hiding';
import { withScores, type Weights } from '../../lib/gps/gpsScore';
import { buildReport } from '../../lib/sharing/report';
import { measureWorkout, type Setup } from '../../lib/measuring/results';
import type { Track } from '../../lib/shared/types';
import type { WorkoutSummary } from '../../lib/storage/workouts';

interface Props {
  tracks: Track[];
  name: string;
  notes: TestNotes;
  smoothing: number;
  pace: boolean;
  setup: Setup;
  workoutId: string;
  library: WorkoutSummary[];
  weights: Weights;
  onClose: () => void;
}

export function Report({
  tracks,
  name,
  notes,
  smoothing,
  pace,
  setup,
  workoutId,
  library,
  weights,
  onClose,
}: Props) {
  const dialog = useRef<HTMLDialogElement>(null);
  useEffect(() => {
    dialog.current?.showModal();
  }, []);
  // New workouts are named after their date, which is left out unless asked for.
  const [title, setTitle] = useState(() => name.replace(`, ${day(tracks[0].time[0])}`, ''));
  const [hide, setHide] = useState(500);
  const [on, setOn] = useState({ map: true, heart: true, date: false, note: false });
  const located = tracks.some((t) => t.positions.some(Boolean));
  const results = useMemo(
    () =>
      withScores(
        [
          ...library
            .filter((w) => w.id !== workoutId)
            .map((w) => ({ id: w.id, route: w.route, scores: w.scores })),
          { id: workoutId, route: setup.route, scores: measureWorkout(tracks, setup) },
        ],
        weights,
      ).at(-1)!.scores,
    [],
  );
  const page = useMemo(
    () =>
      buildReport(
        { tracks, results, route: setup.route, notes, smoothing, pace },
        { title: title.trim() || 'Device comparison', hide, ...on },
      ),
    [results, title, hide, on],
  );
  const tick = (key: keyof typeof on, label: string) => (
    <label>
      <input type="checkbox" checked={on[key]} onChange={(e) => setOn({ ...on, [key]: e.target.checked })} />{' '}
      {label}
    </label>
  );
  return (
    <dialog ref={dialog} className="report" aria-label="Share a report" onClose={onClose}>
      <header>
        <h2>Share a report</h2>
        <button className="quiet" onClick={() => dialog.current!.close()} aria-label="Close">
          ✕
        </button>
      </header>
      <div className="pickers">
        <label>
          Title{' '}
          <input className="title" maxLength={120} value={title} onChange={(e) => setTitle(e.target.value)} />
        </label>
        {located && (
          <>
            {tick('map', 'Map')}
            {on.map && (
              <label>
                Hide around start and finish
                <select value={hide} onChange={(e) => setHide(Number(e.target.value))}>
                  {HIDE_CHOICES.map(([m, label]) => (
                    <option key={m} value={m}>
                      {label}
                    </option>
                  ))}
                </select>
              </label>
            )}
          </>
        )}
        {tracks.some((t) => t.channels.heartRate) && tick('heart', 'Heart rate')}
        {tick('date', 'Date and time')}
        {notes.note.trim() && tick('note', 'Your notes')}
      </div>
      <iframe title="Preview of the report" sandbox="" srcDoc={page} />
      <p className="muted">
        This is exactly what others will see. The file holds pictures and results, not your recordings.
        {located &&
          on.map &&
          ' The map has no place names, but someone who knows the area may still recognise the shape of the route. If you pass home mid-route, leave the map out.'}
      </p>
      <div className="actions">
        <button
          className="primary"
          onClick={() =>
            download(
              new Blob([page], { type: 'text/html' }),
              `${safeFileName(title.trim() || 'Device comparison')}.html`,
            )
          }
        >
          Save the report
        </button>
        <span className="muted">Send the file to anyone; it opens in a browser and can be printed.</span>
      </div>
    </dialog>
  );
}
