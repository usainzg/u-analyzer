import { useMemo, useState } from 'react';
import type { Workout } from '../lib/duel';
import { download, safeFileName } from '../lib/exporting';
import { buildReview, companions, reviewable } from '../lib/review';

const KEY = 'u-analyzer.conclusions';
const load = (): Record<string, string> => { try { return JSON.parse(localStorage.getItem(KEY) ?? '{}') ?? {}; } catch { return {}; } };

/** One page about a device over every saved workout, to publish or send. */
export function Review({ workouts }: { workouts: Workout[] }) {
  const models = useMemo(() => reviewable(workouts), [workouts]);
  const [wanted, setModel] = useState('');
  const model = models.includes(wanted) ? wanted : models[0];
  const rivals = useMemo(() => companions(workouts, model), [workouts, model]);
  // The two it was worn with most, until chosen by hand.
  const [picked, setPicked] = useState<Record<string, string[]>>({});
  const others = useMemo(() => rivals.filter((r, i) => picked[model]?.includes(r) ?? i < 2), [rivals, picked, model]);
  const [conclusions, setConclusions] = useState(load);
  const conclusion = conclusions[model] ?? '';
  const [typed, setTitle] = useState<string | null>(null);
  const title = typed?.trim() || `${model} review`;
  const page = useMemo(() => buildReview(workouts, { title, model, others, conclusion }), [workouts, title, model, others, conclusion]);
  const write = (text: string) => {
    const next = { ...conclusions, [model]: text };
    setConclusions(next);
    try { localStorage.setItem(KEY, JSON.stringify(next)); } catch { /* Still in the page being written. */ }
  };
  return (
    <section className="card review">
      <header><h2>Review page</h2></header>
      <div className="pickers">
        <label>Device
          <select value={model} onChange={(e) => setModel(e.target.value)}>{models.map((m) => <option key={m}>{m}</option>)}</select>
        </label>
        <label>Title <input className="title" maxLength={120} value={typed ?? ''} placeholder={`${model} review`} onChange={(e) => setTitle(e.target.value)} /></label>
      </div>
      {rivals.length > 0 && (
        <div className="pickers" role="group" aria-label="Compare with">
          <span className="muted">Compare with</span>
          {rivals.map((r) => (
            <label key={r}><input type="checkbox" checked={others.includes(r)} onChange={(e) => setPicked({ ...picked, [model]: e.target.checked ? [...others, r] : others.filter((o) => o !== r) })} /> {r}</label>
          ))}
        </div>
      )}
      <textarea aria-label="Your conclusion" rows={3} maxLength={4000} placeholder="Your conclusion, in your own words (optional). It goes at the top of the page." value={conclusion} onChange={(e) => write(e.target.value)} />
      <iframe title="Preview of the review" sandbox="" srcDoc={page} />
      <div className="actions">
        <button className="primary" onClick={() => download(new Blob([page], { type: 'text/html' }), `${safeFileName(title)}.html`)}>Save the review</button>
        <span className="muted">This is exactly what others will see. It leaves out maps, dates, and the names of workouts and routes. Your conclusion stays in this browser and is not in backups.</span>
      </div>
    </section>
  );
}
