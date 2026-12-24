// The Conditions tab: where devices were worn, the checklist and notes.
import {
  CHECK_KEYS,
  CHECKS,
  isWrist,
  MAX_NOTE,
  SPOTS,
  unevenness,
  WORN,
  type Spot,
  type TestNotes,
  type Worn,
} from '../../lib/measuring/conditions';
import type { Theme } from '../../lib/shared/palette';
import type { Track } from '../../lib/shared/types';
import { Swatch } from '../shared/Swatch';

interface Props {
  tracks: Track[];
  theme: Theme;
  notes: TestNotes;
  onNotes: (n: TestNotes) => void;
  onChange: (id: string, change: Partial<Track>) => void;
}

/** How the test was done, which decides how far its results can be trusted. */
export function Conditions({ tracks, theme, notes, onNotes, onChange }: Props) {
  const uneven = unevenness(tracks);
  const unset = tracks.filter((t) => !t.wear).length;
  return (
    <>
      <section className="card">
        <header>
          <h2>Where each device was worn</h2>
        </header>
        <div className="scroll">
          <table className="conditions">
            <thead>
              <tr>
                <th scope="col">Device</th>
                <th scope="col">Worn on</th>
                <th scope="col">If it shared a wrist</th>
                <th scope="col">GPS mode</th>
                <th scope="col">Software</th>
              </tr>
            </thead>
            <tbody>
              {tracks.map((t) => (
                <tr key={t.id}>
                  <th scope="row">
                    <Swatch slot={t.slot} theme={theme} /> {t.name}
                  </th>
                  <td>
                    <select
                      aria-label={`Where ${t.name} was worn`}
                      value={t.wear?.on ?? ''}
                      onChange={(e) => {
                        const on = e.target.value as Worn | '';
                        onChange(t.id, {
                          wear: on
                            ? { on, spot: on === 'left' || on === 'right' ? (t.wear?.spot ?? null) : null }
                            : null,
                        });
                      }}
                    >
                      <option value="">Not set</option>
                      {Object.entries(WORN).map(([k, label]) => (
                        <option key={k} value={k}>
                          {label}
                        </option>
                      ))}
                    </select>
                  </td>
                  <td>
                    <select
                      aria-label={`Place of ${t.name} on the wrist`}
                      disabled={!isWrist(t.wear)}
                      value={t.wear?.spot ?? ''}
                      onChange={(e) =>
                        onChange(t.id, {
                          wear: { ...t.wear!, spot: (e.target.value || null) as Spot | null },
                        })
                      }
                    >
                      <option value="">Alone there</option>
                      {Object.entries(SPOTS).map(([k, label]) => (
                        <option key={k} value={k}>
                          {label}
                        </option>
                      ))}
                    </select>
                  </td>
                  <td>
                    <input
                      list="gps-modes"
                      aria-label={`GPS mode of ${t.name}`}
                      placeholder="Not set"
                      value={t.mode}
                      onChange={(e) => onChange(t.id, { mode: e.target.value })}
                    />
                  </td>
                  <td>{t.firmware ?? '–'}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
        <h3>How even this comparison is</h3>
        {tracks.length < 2 ? (
          <p className="muted note">Add a second device to compare.</p>
        ) : (
          <>
            {uneven.map((text) => (
              <p key={text} className="warning">
                {text}
              </p>
            ))}
            {!uneven.length && (
              <p className="note">{unset ? 'Nothing uneven found in the files.' : 'Nothing uneven found.'}</p>
            )}
            {unset > 0 && (
              <p className="muted note">
                Set where {unset === tracks.length ? 'each device was' : 'the others were'} worn to check that
                too.
              </p>
            )}
          </>
        )}
        <p className="muted note">
          One workout cannot tell a better device from a better place on your body. Swap places on the next
          run: All workouts, then Head to head, shows whether two devices have traded places evenly.
          Surroundings are marked in the GPS tab.
        </p>
      </section>
      <section className="card">
        <header>
          <h2>Before you started</h2>
        </header>
        <ul className="checks">
          {CHECK_KEYS.map((k) => (
            <li key={k}>
              <label>
                <input
                  type="checkbox"
                  checked={notes.checks.includes(k)}
                  onChange={(e) =>
                    onNotes({
                      ...notes,
                      checks: CHECK_KEYS.filter((c) =>
                        c === k ? e.target.checked : notes.checks.includes(c),
                      ),
                    })
                  }
                />{' '}
                {CHECKS[k]}
              </label>
            </li>
          ))}
        </ul>
        <label className="sensor">
          <span>Notes</span>
          <textarea
            rows={3}
            maxLength={MAX_NOTE}
            placeholder="Weather, strap tightness, anything unusual"
            value={notes.note}
            onChange={(e) => onNotes({ ...notes, note: e.target.value })}
          />
        </label>
        <p className="muted note">Anything left unticked counts as unknown, not as a fault.</p>
      </section>
    </>
  );
}
