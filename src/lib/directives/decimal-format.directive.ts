import { Directive, ElementRef, HostListener, OnInit, Optional, inject } from '@angular/core';
import { NgControl } from '@angular/forms';
import { roundDecimal } from '../helpers/currency.helpers';

/**
 * `[decimalFormat]` — keeps the displayed value of an editable decimal
 * `<input>` at a fixed precision (default 2dp) while leaving the underlying
 * form control value clean. Use on any editable decimal input — money
 * (unit price, line total, shipping, discount), tax rates, weights,
 * percentages, etc.
 *
 * Behaviour:
 * - On focus: shows the raw form-value so the user can edit freely (e.g.
 *   type `24` without seeing it snap to `24.00` mid-keystroke), and selects
 *   it so typing replaces the value rather than appending to it.
 * - On blur: rounds via `roundDecimal` and pads to 2dp (`.toFixed(2)`) so
 *   `24` → `24.00`, `24.1` → `24.10`, `24.150000003` → `24.15`. The form
 *   control value is updated to the rounded numeric (string-form, since
 *   the input element holds strings — the BE parses).
 * - On init / form-value change from the model side: pads to 2dp once
 *   ngModel/formControl emits its first value, so values loaded from the
 *   BE display as `24.00` not `24`.
 *
 * Usage:
 *   <input decimalFormat formControlName="unitPrice" class="form-control" />
 *
 * Why not just use the `regionalCurrency` pipe: pipes don't write back to
 * an editable input. This directive is the editable-input twin of the pipe
 * — same `roundDecimal` substrate, same 2dp default.
 */
@Directive({
  selector: 'input[decimalFormat]',
  standalone: false,
})
export class DecimalFormatDirective implements OnInit {
  private el = inject(ElementRef<HTMLInputElement>);
  @Optional() private ngControl = inject(NgControl, { optional: true });

  private readonly precision = 2;
  private selectOnMouseUp = false;

  ngOnInit(): void {
    this.guardWritesWhileFocused();

    // Pad the initial value once the form control has it. Use a microtask
    // so we don't race ControlValueAccessor's initial write.
    queueMicrotask(() => this.formatToInput(this.readValue()));

    // Re-pad whenever the model side pushes a new value (e.g. parent
    // recalculation patches the form control, or BE-loaded edit form
    // patches lineTotal). Subscribing here keeps the display in sync
    // without users having to blur/refocus.
    this.ngControl?.valueChanges?.subscribe((v) => {
      // Skip if the input is currently focused — user is editing; the
      // blur handler will re-format.
      if (document.activeElement === this.el.nativeElement) return;
      this.formatToInput(v);
    });
  }

  @HostListener('focus')
  onFocus(): void {
    this.showRawValue();
    // Select the content so typing replaces the value instead of appending
    // to it (`5.00` + `6` → `6`, not `5.006`).
    this.el.nativeElement.select();
    this.selectOnMouseUp = true;
  }

  /**
   * A model-side write that lands while the user is in the field must not undo
   * the focus selection. Repeatable rows round-trip their values through the
   * parent on a debounce and patch the whole row back (`patchFormFromData`,
   * `emitEvent: false`), so the ControlValueAccessor rewrites this input with
   * the padded `17.00` a few hundred ms after focus — the selection collapses
   * to a caret at the end and typing `5` gives `17.005`. Seen on Shift+Tab back
   * from Discount, whose blur starts that round-trip. `valueChanges` cannot see
   * these writes (no event), so wrap the accessor's `writeValue` instead.
   */
  private guardWritesWhileFocused(): void {
    const accessor = this.ngControl?.valueAccessor;
    if (!accessor) return;
    const write = accessor.writeValue.bind(accessor);
    accessor.writeValue = (v: any) => {
      const input = this.el.nativeElement;
      if (document.activeElement !== input) {
        write(v);
        return;
      }
      // Same number as what is shown: nothing to change, so leave the text,
      // caret and selection exactly as the user has them.
      if (this.sameNumber(v, input.value)) return;
      // A genuinely new value: show it raw, as on focus, and keep the field
      // selected if it was.
      const allSelected =
        input.value.length > 0 && input.selectionStart === 0 && input.selectionEnd === input.value.length;
      write(v);
      this.showRawValue();
      if (allSelected) input.select();
    };
  }

  private sameNumber(a: any, b: any): boolean {
    const isBlank = (x: any) => x === null || x === undefined || x === '';
    if (isBlank(a) || isBlank(b)) return isBlank(a) && isBlank(b);
    const na = typeof a === 'number' ? a : parseFloat(a);
    const nb = typeof b === 'number' ? b : parseFloat(b);
    return Number.isFinite(na) && Number.isFinite(nb) && na === nb;
  }

  // A focusing click's mouseup can collapse the selection (WebKit); swallow
  // that one mouseup so the selection survives. Later clicks place the caret.
  @HostListener('mouseup', ['$event'])
  onMouseUp(event: MouseEvent): void {
    if (this.selectOnMouseUp) {
      event.preventDefault();
      this.selectOnMouseUp = false;
    }
  }

  private showRawValue(): void {
    // Strip trailing zeros for editing convenience: `24.00` → `24`,
    // `24.10` → `24.1`. The form value stays untouched.
    const raw = this.readValue();
    if (raw === null || raw === undefined || raw === '') return;
    const n = typeof raw === 'string' ? parseFloat(raw) : raw;
    if (!Number.isFinite(n)) return;
    // Display the canonical numeric string without padding.
    this.el.nativeElement.value = String(n);
  }

  @HostListener('blur')
  onBlur(): void {
    this.selectOnMouseUp = false;
    const raw = this.el.nativeElement.value;
    if (raw === null || raw === undefined || raw === '') {
      // Leave empty value alone — let validators decide if it's required.
      this.writeValue('');
      return;
    }
    const n = parseFloat(raw);
    if (!Number.isFinite(n)) {
      this.writeValue('');
      return;
    }
    const rounded = roundDecimal(n, this.precision);
    const padded = rounded.toFixed(this.precision);
    this.el.nativeElement.value = padded;
    this.writeValue(padded);
  }

  private readValue(): any {
    return this.ngControl?.value ?? this.el.nativeElement.value;
  }

  private writeValue(v: string): void {
    if (this.ngControl?.control) {
      this.ngControl.control.setValue(v, { emitEvent: true });
    } else {
      this.el.nativeElement.value = v;
    }
  }

  private formatToInput(v: any): void {
    if (v === null || v === undefined || v === '') return;
    const n = typeof v === 'string' ? parseFloat(v) : v;
    if (!Number.isFinite(n)) return;
    const padded = roundDecimal(n, this.precision).toFixed(this.precision);
    if (this.el.nativeElement.value !== padded) {
      this.el.nativeElement.value = padded;
    }
  }
}