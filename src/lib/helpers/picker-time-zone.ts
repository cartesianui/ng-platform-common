import { AbstractControl } from '@angular/forms';
import { BsDatepickerConfig, BsDatepickerDirective, BsDatepickerInputDirective } from 'ngx-bootstrap/datepicker';
import { fromPickerDate, toPickerDate } from './picker-date.helpers';

declare module 'ngx-bootstrap/datepicker' {
  interface BsDatepickerConfig {
    /** Ours, not the library's, which has no such setting: see `usePickerTimeZone()`. */
    timeZone?: string;
  }
}

/**
 * ONE global setting: every date picker in the app works in this time zone (owner, 2026-12-15). Each app's initializer
 * calls it once, beside `dateInputFormat`, with the company's zone.
 *
 * ngx-bootstrap (20 and 22) draws dates with the COMPUTER's clock and has no option to change that. With a company on
 * Karachi time and a computer on UTC, a stored 14 Dec showed as 13, and a picked 20 was saved as 21. So the zone goes
 * into the picker's own global config and the picker's two classes are taught to follow it, here and once. No screen,
 * template or import takes part, so none can miss it.
 *
 * The app keeps holding real instants. Only what the picker draws and gives back is turned: on a form control, between
 * the control and the picker; with `[bsValue]` / `(bsValueChange)`, at the picker's own value. A picker with a time
 * (`withTimepicker`, the shift form) is left alone: its `datetime` formatter already turns it.
 *
 * The date RANGE picker is a separate class: its only use, the list filter panel, reads `timeZone` itself.
 */
export function usePickerTimeZone(config: BsDatepickerConfig, timeZone: string): void {
  config.timeZone = timeZone;
  teachPicker();
}

/** The library's members this relies on and does not declare public (ngx-bootstrap 20). */
interface IPicker {
  bsConfig?: { withTimepicker?: boolean };
  bsValueChange: { emit(value?: Date): void };
  _config: BsDatepickerConfig;
  _bsValue?: Date;
  _datepickerRef?: { instance: { valueChange: { subscribe(next: () => void): unknown } } };
  initSubscribes(): void;
}
interface IPickerInput {
  _picker: IPicker;
  _setInputValue(value?: Date): void;
  writeValue(value: Date | string): void;
  registerOnChange(fn: (value: unknown) => void): void;
  validate(control: AbstractControl): unknown;
}
interface IState {
  /** A form control owns the value; Angular connects it before the first value is written. */
  onControl: boolean;
  /** The next value set comes from the calendar or the keyboard: it is the picker's own date already. */
  picked: boolean;
}

const states = new WeakMap<IPicker, IState>();
let taught = false;

const zoneOf = (picker: IPicker): string | undefined => (picker.bsConfig?.withTimepicker ? undefined : picker._config.timeZone);
const draw = <T>(picker: IPicker, value: T): T => (value instanceof Date ? (toPickerDate(value, zoneOf(picker)) as T) : value);
const read = <T>(picker: IPicker, value: T): T => (value instanceof Date ? (fromPickerDate(value, zoneOf(picker)) as T) : value);

function stateOf(picker: IPicker): IState {
  let state = states.get(picker);
  if (!state) {
    const created: IState = (state = { onControl: false, picked: false });
    states.set(picker, created);
    const emit = picker.bsValueChange.emit.bind(picker.bsValueChange);
    picker.bsValueChange.emit = (value?: Date) => emit(created.onControl ? value : read(picker, value));
  }
  return state;
}

function teachPicker(): void {
  if (taught) return;
  taught = true;

  const picker = BsDatepickerDirective.prototype as unknown as IPicker;
  const input = BsDatepickerInputDirective.prototype as unknown as IPickerInput;

  const bsValue = Object.getOwnPropertyDescriptor(picker, 'bsValue')!;
  Object.defineProperty(picker, 'bsValue', {
    ...bsValue,
    set(this: IPicker, value: Date | undefined) {
      const state = stateOf(this);
      const own = state.picked;
      state.picked = false;
      bsValue.set!.call(this, own ? value : draw(this, value));
    }
  });

  const initSubscribes = picker.initSubscribes;
  picker.initSubscribes = function (this: IPicker) {
    // Before the picker's own subscription, which sets the value.
    this._datepickerRef?.instance.valueChange.subscribe(() => (stateOf(this).picked = true));
    initSubscribes.call(this);
  };

  const registerOnChange = input.registerOnChange;
  input.registerOnChange = function (this: IPickerInput, fn: (value: unknown) => void) {
    stateOf(this._picker).onControl = true;
    registerOnChange.call(this, (value: unknown) => fn(read(this._picker, value)));
  };

  const writeValue = input.writeValue;
  input.writeValue = function (this: IPickerInput, value: Date | string) {
    const state = stateOf(this._picker);
    state.picked = true;
    writeValue.call(this, draw(this._picker, value));
    state.picked = false;
  };

  // It compares the control's value with `minDate` / `maxDate` by the computer's day, so it gets the picker's date.
  const validate = input.validate;
  input.validate = function (this: IPickerInput, control: AbstractControl) {
    const value = control.value;
    return validate.call(this, value instanceof Date ? ({ value: draw(this._picker, value) } as AbstractControl) : control);
  };

  // The text is always the picker's own date, whichever value it was told of.
  const setInputValue = input._setInputValue;
  input._setInputValue = function (this: IPickerInput) {
    setInputValue.call(this, this._picker._bsValue);
  };
}
