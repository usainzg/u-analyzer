// What was on during the workout.
import { useState } from 'react';
import type { Theme } from '../../../lib/shared/palette';
import type { Track } from '../../../lib/shared/types';
import { cleanMarks, MARKS, marksOf, MAX_MARKS } from '../../../lib/measuring/usage';
import { Swatch } from '../../shared/Swatch';

/** What was switched on during the workout, per device. */
export function Marks({
  tracks,
  known,
  theme,
  onChange,
}: {
  tracks: Track[];
  known: string[];
  theme: Theme;
  onChange: (id: string, change: Partial<Track>) => void;
}) {
  const [added, setAdded] = useState<string[]>([]);
  const [typed, setTyped] = useState('');
  const has = (t: Track, mark: string) => marksOf(t).some((m) => m.toLowerCase() === mark.toLowerCase());
  // The first spelling of each counts, so ticking one never moves it.
  const names = [...MARKS, ...known, ...added, ...tracks.flatMap(marksOf)];
  const rows = names.filter((m, i) => names.findIndex((n) => n.toLowerCase() === m.toLowerCase()) === i);
  return (
    <section className="card">
      <header>
        <h2>What was on</h2>
      </header>
      <div className="scroll">
        <table className="marks">
          <thead>
            <tr>
              <th scope="col">During this workout</th>
              {tracks.map((t) => (
                <th scope="col" key={t.id}>
                  <Swatch slot={t.slot} theme={theme} /> {t.name}
                </th>
              ))}
            </tr>
          </thead>
          <tbody>
            {rows.map((mark) => (
              <tr key={mark}>
                <th scope="row">{mark}</th>
                {tracks.map((t) => (
                  <td key={t.id}>
                    <input
                      type="checkbox"
                      aria-label={`${mark}, ${t.name}`}
                      checked={has(t, mark)}
                      disabled={!has(t, mark) && marksOf(t).length >= MAX_MARKS}
                      onChange={(e) =>
                        onChange(t.id, {
                          usage: e.target.checked
                            ? cleanMarks([...marksOf(t), mark])
                            : marksOf(t).filter((m) => m.toLowerCase() !== mark.toLowerCase()),
                        })
                      }
                    />
                  </td>
                ))}
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      <form
        className="actions"
        onSubmit={(e) => {
          e.preventDefault();
          setAdded(cleanMarks([...added, typed]));
          setTyped('');
        }}
      >
        <input
          aria-label="Another thing that was on"
          placeholder="Something else, such as Night mode"
          maxLength={40}
          value={typed}
          onChange={(e) => setTyped(e.target.value)}
        />
        <button disabled={!typed.trim()}>Add</button>
      </form>
      <p className="muted note">
        Sensors listed in the file are ticked for you. Marks are saved with the workout. The scoreboard, under
        Battery, compares each device's use with and without them once you have both.
      </p>
    </section>
  );
}
