// The Review page tab.
import { useMemo, useState } from 'react';
import type { Workout } from '../../lib/comparing/duel';
import { download, safeFileName } from '../../lib/sharing/exporting';
import { loadConclusions, MAX_CONCLUSION, saveConclusions } from '../../lib/sharing/conclusions';
import {
  buildReview,
  chartable,
  companions,
  nameOf,
  reviewable,
  stillToTest,
} from '../../lib/sharing/review';

/** One page about a device over every saved workout, to publish or send. */
export function Review({ workouts }: { workouts: Workout[] }) {
  const models = useMemo(() => reviewable(workouts), [workouts]);
  const [wanted, setModel] = useState('');
  const model = models.includes(wanted) ? wanted : models[0];
  const rivals = useMemo(() => companions(workouts, model), [workouts, model]);
  // The two it was worn with most, until chosen by hand.
  const [picked, setPicked] = useState<Record<string, string[]>>({});
  const others = useMemo(
    () => rivals.filter((r, i) => picked[model]?.includes(r) ?? i < 2),
    [rivals, picked, model],
  );
  const [conclusions, setConclusions] = useState(loadConclusions);
  const conclusion = conclusions[model] ?? '';
  const [typed, setTitle] = useState<string | null>(null);
  const title = typed?.trim() || `${model} review`;
  const charts = useMemo(() => chartable(workouts, [model, ...others]), [workouts, model, others]);
  // Typical error says most about a GPS device; anything measured will do without it.
  const [chartWanted, setChart] = useState('error');
  const chart =
    chartWanted === '' || charts.some((m) => m.key === chartWanted) ? chartWanted : (charts[0]?.key ?? '');
  const page = useMemo(
    () => buildReview(workouts, { title, model, others, conclusion, chart }),
    [workouts, title, model, others, conclusion, chart],
  );
  const missing = useMemo(() => stillToTest(workouts, model, others), [workouts, model, others]);
  const write = (text: string) => {
    const next = { ...conclusions, [model]: text };
    setConclusions(next);
    saveConclusions(next);
  };
  return (
    <section className="card review">
      <header>
        <h2>Review page</h2>
      </header>
      <div className="pickers">
        <label>
          Device
          <select value={model} onChange={(e) => setModel(e.target.value)}>
            {models.map((m) => (
              <option key={m}>{m}</option>
            ))}
          </select>
        </label>
        <label>
          Title{' '}
          <input
            className="title"
            maxLength={120}
            value={typed ?? ''}
            placeholder={`${model} review`}
            onChange={(e) => setTitle(e.target.value)}
          />
        </label>
        {charts.length > 0 && (
          <label>
            Chart
            <select value={chart} onChange={(e) => setChart(e.target.value)}>
              {charts.map((m) => (
                <option key={m.key} value={m.key}>
                  {nameOf(m)}
                </option>
              ))}
              <option value="">None</option>
            </select>
          </label>
        )}
      </div>
      {rivals.length > 0 && (
        <div className="pickers" role="group" aria-label="Compare with">
          <span className="muted">Compare with</span>
          {rivals.map((r) => (
            <label key={r}>
              <input
                type="checkbox"
                checked={others.includes(r)}
                onChange={(e) =>
                  setPicked({
                    ...picked,
                    [model]: e.target.checked ? [...others, r] : others.filter((o) => o !== r),
                  })
                }
              />{' '}
              {r}
            </label>
          ))}
        </div>
      )}
      <textarea
        aria-label="Your conclusion"
        rows={3}
        maxLength={MAX_CONCLUSION}
        placeholder="Your conclusion, in your own words (optional). It goes at the top of the page."
        value={conclusion}
        onChange={(e) => write(e.target.value)}
      />
      {missing.length > 0 && (
        <details className="missing">
          <summary>
            Still to test: {missing.length} {missing.length === 1 ? 'suggestion' : 'suggestions'}
          </summary>
          <ul>
            {missing.map((m) => (
              <li key={m}>{m}</li>
            ))}
          </ul>
          <p className="muted">Only you see this list; it is not on the page.</p>
        </details>
      )}
      <iframe title="Preview of the review" sandbox="" srcDoc={page} />
      <div className="actions">
        <button
          className="primary"
          onClick={() => download(new Blob([page], { type: 'text/html' }), `${safeFileName(title)}.html`)}
        >
          Save the review
        </button>
        <span className="muted">
          This is exactly what others will see. It leaves out maps, dates, and the names of workouts and
          routes. Your conclusion is saved in this browser and in full backups.
        </span>
      </div>
    </section>
  );
}
