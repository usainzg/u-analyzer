// The list of saved workouts on the start page.
import { useState } from 'react';
import { day } from '../../lib/shared/format';
import type { WorkoutSummary } from '../../lib/storage/workouts';

interface Props {
  workouts: WorkoutSummary[];
  busy: boolean;
  onOpen: (id: string) => void;
  onDelete: (w: WorkoutSummary) => void;
  unsaved: number;
  onBackUp: () => void;
}

/** Enough to find the latest test, without pushing the results out of sight. */
const FEW = 5;

export function Library({ workouts, busy, onOpen, onDelete, unsaved, onBackUp }: Props) {
  const [search, setSearch] = useState('');
  const [all, setAll] = useState(false);
  const words = search.toLowerCase().split(/\s+/).filter(Boolean);
  const found = words.length
    ? workouts.filter((w) => {
        const text = [w.name, day(w.start), ...w.devices, ...w.scores.map((s) => s.model)]
          .join(' ')
          .toLowerCase();
        return words.every((x) => text.includes(x));
      })
    : workouts;
  const shown = all ? found : found.slice(0, FEW);
  return (
    <section className="library" aria-label="Saved workouts">
      <header>
        <h3>Saved workouts</h3>
        <button disabled={busy} onClick={onBackUp}>
          Back up everything
        </button>
      </header>
      {unsaved > 0 && (
        <p className="suggestion">
          {unsaved === 1 ? '1 workout has' : `${unsaved} workouts have`} changes that are not in a full
          backup. Clearing this browser's data would lose {unsaved === 1 ? 'it' : 'them'}.
        </p>
      )}
      {workouts.length > FEW && (
        <input
          type="search"
          aria-label="Search saved workouts"
          placeholder="Search by name, device or date"
          value={search}
          onChange={(e) => setSearch(e.target.value)}
        />
      )}
      <ul>
        {shown.map((w) => (
          <li key={w.id} className="card">
            <button className="open" disabled={busy} onClick={() => onOpen(w.id)}>
              <strong>{w.name}</strong>
              <span className="muted">
                {day(w.start)} · {w.devices.join(', ')}
              </span>
            </button>
            <button
              className="quiet"
              onClick={() => onDelete(w)}
              aria-label={`Delete ${w.name}`}
              title="Delete"
            >
              ✕
            </button>
          </li>
        ))}
      </ul>
      {found.length === 0 && <p className="muted">No workout matches.</p>}
      {found.length > FEW && (
        <button className="link" onClick={() => setAll(!all)}>
          {all ? 'Show fewer' : `Show all ${found.length}`}
        </button>
      )}
    </section>
  );
}
