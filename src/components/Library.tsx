import { day } from '../lib/format';
import type { WorkoutSummary } from '../lib/workouts';

interface Props { workouts: WorkoutSummary[]; busy: boolean; onOpen: (id: string) => void; onDelete: (w: WorkoutSummary) => void }

export function Library({ workouts, busy, onOpen, onDelete }: Props) {
  return (
    <section className="library" aria-label="Saved workouts">
      <h3>Saved workouts</h3>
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
