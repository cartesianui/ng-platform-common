import { Directive, inject } from '@angular/core';
import { AbstractControl } from '@angular/forms';
import { BsDatepickerInputDirective } from 'ngx-bootstrap/datepicker';
import { fromPickerDate, toPickerDate } from '../helpers/picker-date.helpers';

/**
 * Every date picker on a form control works in the COMPANY's time zone, whatever zone the computer is set to (owner,
 * 2026-12-15: one global setting for the picker). See `picker-date.helpers` for why the picker cannot do it itself.
 *
 * Applies by itself to every `input[bsDatepicker]`, like `LockedDatepickerDirective`. It sits between the form control
 * and the picker: a control keeps holding the real instant, so formatters, validators and saves are untouched, and
 * only what the picker draws and returns is turned.
 *
 * A picker bound with `[bsValue]` has no form control; its host calls the two helpers itself.
 */
@Directive({
  selector: 'input[bsDatepicker]',
  standalone: true
})
export class CompanyZoneDatepickerDirective {
  constructor() {
    const input = inject(BsDatepickerInputDirective, { self: true, optional: true });
    if (!input) return;

    // Angular connects the control after every directive on the input is built, so these are in place in time.
    const writeValue = input.writeValue.bind(input);
    input.writeValue = (value: Date | string) => writeValue(value instanceof Date ? toPickerDate(value) : value);

    const registerOnChange = input.registerOnChange.bind(input);
    input.registerOnChange = (fn: (value: unknown) => void) =>
      registerOnChange((value: unknown) => fn(value instanceof Date ? fromPickerDate(value) : value));

    // It compares the control's value with `minDate` / `maxDate` by the computer's day, so it gets the picker's date.
    const validate = input.validate.bind(input);
    input.validate = (control: AbstractControl) =>
      validate(control.value instanceof Date ? ({ value: toPickerDate(control.value) } as AbstractControl) : control);
  }
}
