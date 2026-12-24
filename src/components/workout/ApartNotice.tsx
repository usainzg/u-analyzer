// The notice when recordings share no time.
import { apart, otherDay, toStart } from '../../lib/timing/apart';
import { listed } from '../../lib/measuring/conditions';
import type { Track } from '../../lib/shared/types';

export function ApartNotice({
  tracks,
  onOffsets,
}: {
  tracks: Track[];
  onOffsets: (offsets: Map<string, number>) => void;
}) {
  if (tracks.length < 2) return null;
  const away = apart(tracks),
    days = otherDay(tracks),
    names = (list: Track[]) => listed(list.map((t) => t.name));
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
