import { DateTime } from 'luxon';

/**
 * ngx-bootstrap's date picker draws a `Date` with the COMPUTER's clock (`getDate()`), and a picked day comes back as
 * that clock's day. These two turn a `Date` at that boundary: the instant changes, the date and time read off the clock
 * do not. When the computer is on `zone` already, or no zone is set, the same `Date` comes back.
 */

/** The date and time in `zone`, as a `Date` the picker will draw unchanged. */
export function toPickerDate(value: Date, zone?: string): Date {
  return sameClock(value, zone ?? 'system', 'system');
}

/** What the picker shows, as the instant it is in `zone`. */
export function fromPickerDate(value: Date, zone?: string): Date {
  return sameClock(value, 'system', zone ?? 'system');
}

function sameClock(value: Date, from: string, to: string): Date {
  const moved = DateTime.fromJSDate(value, { zone: from }).setZone(to, { keepLocalTime: true });
  return !moved.isValid || moved.toMillis() === value.getTime() ? value : moved.toJSDate();
}
