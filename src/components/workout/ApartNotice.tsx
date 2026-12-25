// The notice when clocks disagree or recordings share no time.
import { useState } from 'react';
import { apart, howFar, otherDay, toStart, type ClockError } from '../../lib/timing/apart';
import { listed } from '../../lib/measuring/conditions';
import type { Track } from '../../lib/shared/types';

export function ApartNotice({
  tracks,
  clocks,
  onOffsets,
}: {
  tracks: Track[];
  clocks: ClockError[];
  onOffsets: (offsets: Map<string, number>) => void;
}) {
  const [ignored, setIgnored] = useState<string[]>([]);
  if (tracks.length < 2) return null;
  const away = apart(tracks),
    days = otherDay(tracks),
    names = (list: Track[]) => listed(list.map((t) => t.name));
  const wrong = clocks.filter((c) => !ignored.includes(c.track.id));
  if (wrong.length)
    return (
      <p className="warning apart" role="status">
        <strong>
          {wrong.length > 1 ? 'These clocks look wrong: ' : 'A clock looks wrong: '}
          {listed(wrong.map((c) => `${c.track.name} is ${howFar(c.offset)} ${tracks[0].name}`))}.
        </strong>{' '}
        Until that is corrected, results compare different moments of the workout.{' '}
        <button onClick={() => onOffsets(new Map(wrong.map((c) => [c.track.id, c.offset])))}>
          {wrong.length > 1 ? 'Correct the clocks' : 'Correct the clock'}
        </button>{' '}
        <button className="quiet" onClick={() => setIgnored(tracks.map((t) => t.id))}>
          Leave as it is
        </button>
      </p>
    );
  if (away.length)
    return (
      <p className="warning apart" role="status">
        <strong>
          {names(away)} {away.length > 1 ? 'share' : 'shares'} no time with {tracks[0].name}, so there is
          nothing to compare second by second.
        </strong>{' '}
        To test devices against each other, record the same workout with all of them. To see different
        workouts on one chart, line up their starts.{' '}
        <button onClick={() => onOffsets(new Map(away.map((t) => [t.id, toStart(tracks[0], t)])))}>
          Line up the starts
        </button>
      </p>
    );
  if (days.length)
    return (
      <p className="warning apart" role="status">
        {names(days)} {days.length > 1 ? 'were' : 'was'} recorded on another day than {tracks[0].name}.
        Differences here mix the devices with the workouts themselves. For a fair result across days, use a
        known route under GPS and keep each day as a workout of its own.{' '}
        <button onClick={() => onOffsets(new Map(days.map((t) => [t.id, 0])))}>Use the real times</button>
      </p>
    );
  return null;
}
