import { AfterViewInit, Directive, ElementRef, OnDestroy, inject, input } from '@angular/core';
import { TypeaheadDirective } from 'ngx-bootstrap/typeahead';
import { Observable, map } from 'rxjs';

/**
 * Opens a select box's dropdown when the empty box is clicked, without typing.
 *
 * ngx-bootstrap can only open on FOCUS (`typeaheadMinLength = 0`), and that also opens on Tab, on a box that has a
 * value and when a closing window hands the focus back; and a click, being focus plus click, asks twice. So the
 * minimum stays 1, and this asks for the list itself, once per opening.
 *
 * Sits on the typeahead's input, whose parent is the box. The box's search stream asks `begin()` whether a run is an
 * opening, and passes the rows of one through `deliver()`.
 */
@Directive({ selector: 'input[openOnClick]', standalone: true })
export class OpenOnClickDirective implements AfterViewInit, OnDestroy {
  /** May the box, whose text is empty, open? False for one that holds a value it does not show as text. */
  openOnClick = input.required<() => boolean>();

  private readonly typeahead = inject(TypeaheadDirective, { self: true });
  private readonly input = inject<ElementRef<HTMLInputElement>>(ElementRef).nativeElement;
  private box: HTMLElement | null = null;

  /** Clicked; the search stream has not started yet. */
  private asked = false;
  /** The rows of an opening are on their way. */
  private waiting = false;
  /** The list shown was opened by a click, so nothing in it has been asked for by the user. */
  private untyped = false;
  private moved = false;

  ngAfterViewInit(): void {
    this.box = this.input.parentElement;
    this.box?.addEventListener('click', this.onClick);
    // Before ngx-bootstrap's own key handling on the input.
    this.box?.addEventListener('keydown', this.onKeydown, true);
  }

  ngOnDestroy(): void {
    this.box?.removeEventListener('click', this.onClick);
    this.box?.removeEventListener('keydown', this.onKeydown, true);
  }

  /** Called by the box's search stream at the start of each run: is it an opening, not a typed search? */
  begin(query: string | null | undefined): boolean {
    this.waiting = this.asked && !query;
    this.asked = false;
    this.untyped = this.waiting;
    this.moved = false;
    // With the first row marked, Tab or Enter would pick it for someone who only looked at the list.
    this.typeahead.typeaheadIsFirstItemActive = !this.waiting;
    return this.waiting;
  }

  /** Rows of an opening, or none if the user has gone elsewhere meanwhile: showing a list takes the focus. */
  deliver<T>(rows: Observable<T[]>): Observable<T[]> {
    return rows.pipe(
      map((list) => {
        const wanted = this.waiting && document.activeElement === this.input;
        this.waiting = false;
        return wanted ? list : [];
      })
    );
  }

  close(): void {
    this.asked = false;
    this.waiting = false;
    this.typeahead.hide();
  }

  private readonly onClick = (event: MouseEvent): void => {
    // Not the clicks on a chip's ×, the browse icon, or the list itself.
    if ((event.target as Element).closest('button, typeahead-container')) return;
    if (this.asked || this.waiting || this.typeahead.isOpen || this.input.disabled || this.input.value || !this.openOnClick()()) return;
    this.input.focus();
    this.asked = true;
    this.typeahead.typeaheadMinLength = 0;
    this.typeahead.onInput({ target: this.input });
    this.typeahead.typeaheadMinLength = 1;
  };

  private readonly onKeydown = (event: KeyboardEvent): void => {
    if (!this.typeahead.isOpen) return;
    if (event.key === 'Escape') {
      // Only the list closes, not the offcanvas or modal around the form.
      event.stopPropagation();
      this.close();
    } else if (event.key === 'ArrowDown') {
      this.moved = true;
    } else if (this.untyped && !this.moved && (event.key === 'Tab' || event.key === 'Enter')) {
      this.close();
      if (event.key === 'Enter') event.preventDefault(); // as with any open list: it does not submit the form
    }
  };
}
