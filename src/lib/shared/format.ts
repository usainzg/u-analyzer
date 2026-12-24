// Turns numbers and times into text.
import { CHANNEL_INFO, type Channel } from './types';

const two = (n: number) => String(n).padStart(2, '0');

export function duration(total: number, withSeconds = true): string {
  const s = Math.round(Math.abs(total));
  const h = Math.floor(s / 3600),
    m = Math.floor(s / 60) % 60;
  return (total < 0 ? '−' : '') + (withSeconds ? `${h}:${two(m)}:${two(s % 60)}` : `${h}:${two(m)}`);
}

export const clock = (t: number) => new Date(t * 1000).toLocaleTimeString([], { hourCycle: 'h23' });
export const day = (t: number) => new Date(t * 1000).toLocaleDateString([], { dateStyle: 'medium' });
export const signed = (n: number) => (n > 0 ? `+${n}` : n < 0 ? `−${-n}` : '0');

/** Pace is only a different way to print speed, so the plotted data stays the same. */
export function value(channel: Channel, v: number | null | undefined, pace: boolean): string {
  if (v === null || v === undefined) return '–';
  if (channel === 'speed' && pace) {
    if (v < 1.5) return '–';
    const s = Math.round(3600 / v);
    return `${Math.floor(s / 60)}:${two(s % 60)}`;
  }
  return v.toFixed(CHANNEL_INFO[channel].digits);
}

export const unit = (channel: Channel, pace: boolean) =>
  channel === 'speed' && pace ? 'min/km' : CHANNEL_INFO[channel].unit;

export function shortDuration(total: number): string {
  const s = Math.round(total);
  if (s < 60) return `${s} s`;
  if (s < 3600) return s % 60 ? `${Math.floor(s / 60)}:${two(s % 60)}` : `${s / 60} min`;
  return s % 3600 ? duration(s) : `${s / 3600} h`;
}

export const signedValue = (v: number, digits: number) => {
  const text = Math.abs(v).toFixed(digits);
  return Number(text) === 0 ? text : (v < 0 ? '−' : '+') + text;
};
