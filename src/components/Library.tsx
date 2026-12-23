import { day } from '../lib/format';
import type { WorkoutSummary } from '../lib/workouts';

interface Props { workouts: WorkoutSummary[]; busy: boolean; onOpen: (id: string) => void; onDelete: (w: WorkoutSummary) => void; unsaved: number; onBackUp: () => void }

export function Library({ workouts, busy, onOpen, onDelete, unsaved, onBackUp }: Props) {
  return (
    <section className="library" aria-label="Saved workouts">
      <header><h3>Saved workouts</h3><button disabled={busy} onClick={onBackUp}>Back up everything</button></header>
      {unsaved > 0 && (
        <p className="suggestion">{unsaved === 1 ? '1 workout has' : `${unsaved} workouts have`} changes that are not in a full backup. Clearing this browser's data would lose {unsaved === 1 ? 'it' : 'them'}.</p>
      )}
      <ul>
        {workouts.map((w) => (
          <li key={w.id} className="card">
            <button className="open" disabled={busy} onClick={() => onOpen(w.id)}>
              <strong>{w.name}</strong>
              <span className="muted">{day(w.start)} · {w.devices.join(', ')}</span>
            </button>
            <button className="quiet" onClick={() => onDelete(w)} aria-label={`Delete ${w.name}`} title="Delete">✕</button>
          </li>
        ))}
      </ul>
    </section>
  );
}
