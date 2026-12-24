// The GPS score of each device, and its weights.
import {
  DEFAULT_WEIGHTS,
  PART_INFO,
  PART_KEYS,
  type GpsScore,
  type Weights,
} from '../../../lib/gps/gpsScore';
import type { Theme } from '../../../lib/shared/palette';
import type { Track } from '../../../lib/shared/types';
import { Swatch } from '../../shared/Swatch';
import { ResultTable } from '../../shared/ResultTable';

export function WeightEditor({ weights, onWeights }: { weights: Weights; onWeights: (w: Weights) => void }) {
  const total = PART_KEYS.reduce((n, k) => n + weights[k], 0);
  return (
    <details>
      <summary>How the score works, and its weights</summary>
      <div className="scroll">
        <table className="weights">
          <thead>
            <tr>
              <th scope="col">Part</th>
              <th scope="col">Based on</th>
              <th scope="col">Full marks</th>
              <th scope="col">No marks</th>
              <th scope="col">
                Weight<small>share of the score</small>
              </th>
            </tr>
          </thead>
          <tbody>
            {PART_KEYS.map((k) => (
              <tr key={k}>
                <th scope="row">{PART_INFO[k].label}</th>
                <td>
                  {PART_INFO[k].scales.map((s) => (
                    <div key={s.what}>{s.what}</div>
                  ))}
                </td>
                <td>
                  {PART_INFO[k].scales.map((s) => (
                    <div key={s.what}>
                      {s.full} {s.unit}
                    </div>
                  ))}
                </td>
                <td>
                  {PART_INFO[k].scales.map((s) => (
                    <div key={s.what}>
                      {s.zero} {s.unit}
                    </div>
                  ))}
                </td>
                <td>
                  <input
                    className="level"
                    type="number"
                    min={0}
                    max={100}
                    value={weights[k]}
                    aria-label={`Weight of ${PART_INFO[k].label}`}
                    onChange={(e) =>
                      onWeights({
                        ...weights,
                        [k]: Math.min(100, Math.max(0, Math.round(e.target.valueAsNumber || 0))),
                      })
                    }
                  />
                  <small className="muted">{total ? Math.round((weights[k] / total) * 100) : 0}%</small>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      {!total && <p className="warning">Give at least one part a weight to get a score.</p>}
      <p className="muted note">
        The limits and weights are this app's own choice, not an industry standard. A part that cannot be
        measured is left out and the others count for more.{' '}
        <button className="link" onClick={() => onWeights(DEFAULT_WEIGHTS)}>
          Use the original weights
        </button>
      </p>
    </details>
  );
}

interface Props {
  rows: { track: Track; score: GpsScore | null; claimed: number | null }[];
  weights: Weights;
  onWeights: (w: Weights) => void;
  theme: Theme;
}

export function ScoreCard({ rows, weights, onWeights, theme }: Props) {
  const claims = rows.some((r) => r.claimed !== null);
  const sorted = [...rows].sort((a, b) => (b.score?.total ?? -1) - (a.score?.total ?? -1));
  return (
    <section className="card">
      <header>
        <h2>
          GPS score <small>whole workout, out of 100</small>
        </h2>
      </header>
      <ResultTable>
        <table>
          <thead>
            <tr>
              <th scope="col">Device</th>
              <th scope="col">Score</th>
              {PART_KEYS.map((k) => (
                <th scope="col" key={k}>
                  {PART_INFO[k].label}
                </th>
              ))}
              {claims && (
                <th scope="col">
                  Device's own claim<small>typical, m</small>
                </th>
              )}
            </tr>
          </thead>
          <tbody>
            {sorted.map(({ track, score, claimed }) => (
              <tr key={track.id}>
                <th scope="row">
                  <Swatch slot={track.slot} theme={theme} /> {track.name}
                </th>
                {score ? (
                  <>
                    <td>
                      <strong className="score">{Math.round(score.total)}</strong>
                    </td>
                    {PART_KEYS.map((k) => (
                      <td key={k}>
                        {score.parts[k] === null ? (
                          <span className="muted">not measured</span>
                        ) : (
                          Math.round(score.parts[k]!)
                        )}
                      </td>
                    ))}
                  </>
                ) : (
                  <td colSpan={1 + PART_KEYS.length}>Too few positions on the route</td>
                )}
                {claims && <td>{claimed === null ? '–' : claimed.toFixed(0)}</td>}
              </tr>
            ))}
          </tbody>
        </table>
      </ResultTable>
      <p className="muted note">
        {sorted.some((r) => r.score?.missing.includes('consistency')) &&
          'Consistency needs repeated laps, or this device and mode on the same route on another day. '}
        A few points either way mean little.{' '}
        {claims &&
          "The device's own claim is shown for interest and does not count, because makers work it out differently."}
      </p>
      <WeightEditor weights={weights} onWeights={onWeights} />
    </section>
  );
}
