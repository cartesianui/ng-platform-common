import { DateTime, Settings as DateTimeSettings } from 'luxon';

/**
 * ngx-bootstrap's date picker has no time zone setting: it draws a `Date` with the COMPUTER's clock (`getDate()`), and
 * a picked day comes back as that clock's day. Everything else here works in the company's zone, which the app
 * initializer puts in luxon's `Settings.defaultZone`. With the two apart, a stored 14 Dec showed as 13, and 20 was
 * saved as 21 (company on Karachi time, computer on UTC, measured 2026-12-15).
 *
 * These two turn a `Date` at that one boundary. The instant changes; the date and time read off the clock do not. When
 * both zones agree they return the same `Date`.
 */

/** The company's date and time, as a `Date` the picker will draw unchanged. */
export function toPickerDate(value: Date): Date {
  return sameClock(value, DateTime.fromJSDate(value, { zone: DateTimeSettings.defaultZone }).setZone('system', { keepLocalTime: true }));
}

/** What the picker shows, as the instant it is in the company's zone. */
export function fromPickerDate(value: Date): Date {
  return sameClock(value, DateTime.fromJSDate(value, { zone: 'system' }).setZone(DateTimeSettings.defaultZone, { keepLocalTime: true }));
}

function sameClock(value: Date, moved: DateTime): Date {
  return !moved.isValid || moved.toMillis() === value.getTime() ? value : moved.toJSDate();
}
