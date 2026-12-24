// The tabs under the saved workouts: results over all of them.
import { useState } from 'react';
import type { Weights } from '../../lib/gps/gpsScore';
import type { Theme } from '../../lib/shared/palette';
import type { WorkoutSummary } from '../../lib/storage/workouts';
import { DayToDay, dayGroups } from './DayToDay';
import { DevicePage } from './DevicePage';
import { HeadToHead } from './HeadToHead';
import { Review } from './Review';
import { Scoreboard } from './Scoreboard';

const VIEWS = {
  board: 'Scoreboard',
  duel: 'Head to head',
  device: 'Device',
  review: 'Review page',
  days: 'Same route over days',
} as const;
type ViewName = keyof typeof VIEWS;

/** What all saved workouts say together. */
export function Insights({
  workouts,
  weights,
  onWeights,
  theme,
}: {
  workouts: WorkoutSummary[];
  weights: Weights;
  onWeights: (w: Weights) => void;
  theme: Theme;
}) {
  const [wanted, setView] = useState<ViewName>('board');
  const [model, setModel] = useState('');
  const names = (Object.keys(VIEWS) as ViewName[]).filter(
    (v) => v !== 'days' || dayGroups(workouts).length > 0,
  );
  const view = names.includes(wanted) ? wanted : 'board';
  return (
    <div className="insights">
      <nav className="tabs" aria-label="Results across workouts">
        {names.map((v) => (
          <button key={v} aria-current={view === v ? 'page' : undefined} onClick={() => setView(v)}>
            {VIEWS[v]}
          </button>
        ))}
      </nav>
      {view === 'board' ? (
        <Scoreboard
          workouts={workouts}
          weights={weights}
          onWeights={onWeights}
          onDevice={(m) => {
            setModel(m);
            setView('device');
          }}
        />
      ) : view === 'duel' ? (
        <HeadToHead workouts={workouts} />
      ) : view === 'device' ? (
        <DevicePage workouts={workouts} model={model} onModel={setModel} />
      ) : view === 'review' ? (
        <Review workouts={workouts} />
      ) : (
        <DayToDay workouts={workouts} theme={theme} />
      )}
    </div>
  );
}
