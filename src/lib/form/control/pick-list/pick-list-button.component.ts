import {
  ChangeDetectionStrategy,
  Component,
  ElementRef,
  Injector,
  OnDestroy,
  OnInit,
  computed,
  effect,
  inject,
  input,
  output,
  signal,
  viewChild
} from '@angular/core';
import { BsModalRef } from 'ngx-bootstrap/modal';
import { take } from 'rxjs';
import { PickListRequest } from './pick-list.types';

/** A box narrower than this keeps its room for the text. */
const MIN_BOX_WIDTH = 120;
/** A lower box, as in the order lines, gets the small icon. */
const FULL_BOX_HEIGHT = 40;

/**
 * The icon at the end of a select box that opens its list in a window. Put it directly inside the box's bordered
 * element, which must be `position: relative`: it fits itself to that element's size and reserves its own room there.
 */
@Component({
  selector: 'pick-list-button',
  standalone: true,
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    @if (!tooNarrow()) {
      <!-- mousedown is swallowed so the input keeps its focus until the window opens. -->
      <button
        #button
        type="button"
        class="browse-btn"
        title="Browse list"
        aria-haspopup="dialog"
        [class.browse-btn--small]="low()"
        [attr.aria-label]="'Browse ' + plural()"
        [disabled]="disabled()"
        (mousedown)="$event.preventDefault()"
        (click)="$event.stopPropagation(); open()"
      >
        <i class="fa-solid fa-list" aria-hidden="true"></i>
      </button>
    }
  `,
  styles: [
    `
      :host {
        display: contents;
      }
      .browse-btn {
        position: absolute;
        inset-block-start: 0;
        inset-inline-end: 2px;
        width: 34px;
        height: min(42px, 100%);
        display: grid;
        place-items: center;
        padding: 0;
        border: 0;
        border-radius: var(--ct-radius-xs);
        background: transparent;
        color: var(--ct-text-muted);
        cursor: pointer;
      }
      .browse-btn--small {
        inset-block-end: 0;
        margin-block: auto;
        width: 28px;
        height: 28px;
        font-size: 0.8rem;
      }
      .browse-btn:hover:not(:disabled) {
        color: var(--ct-primary);
      }
      .browse-btn:focus-visible {
        outline: 2px solid var(--ct-primary);
        outline-offset: -2px;
      }
      .browse-btn:disabled {
        opacity: 0.5;
        cursor: not-allowed;
      }
    `
  ]
})
export class PickListButtonComponent implements OnInit, OnDestroy {
  /** Read when the window opens, so it carries the box's value and limits of that moment. */
  request = input.required<() => PickListRequest>();
  /** What the list holds, for the button's name. */
  plural = input('options');
  disabled = input(false);

  /** The window is about to open: close the dropdown. */
  opening = output<void>();
  /** The window did not open; the text to show under the box. */
  failed = output<string>();

  private readonly injector = inject(Injector);
  private readonly host = inject<ElementRef<HTMLElement>>(ElementRef);
  private readonly button = viewChild<ElementRef<HTMLButtonElement>>('button');

  private readonly size = signal<{ width: number; height: number } | null>(null);
  protected readonly tooNarrow = computed(() => (this.size()?.width ?? MIN_BOX_WIDTH) < MIN_BOX_WIDTH);
  protected readonly low = computed(() => (this.size()?.height ?? FULL_BOX_HEIGHT) < FULL_BOX_HEIGHT);

  private readonly box = signal<HTMLElement | null>(null);
  private observer?: ResizeObserver;
  private windowRef: BsModalRef | null = null;
  private loading = false;
  private destroyed = false;

  // Inline and important: some order lines set the box's padding from outside.
  private readonly room = effect(() => {
    const room = this.tooNarrow() ? null : this.low() ? '32px' : '38px';
    if (room) this.box()?.style.setProperty('padding-inline-end', room, 'important');
    else this.box()?.style.removeProperty('padding-inline-end');
  });

  ngOnInit(): void {
    const box = this.host.nativeElement.parentElement;
    if (!box) return;
    this.box.set(box);
    this.observer = new ResizeObserver(() => {
      const { offsetWidth: width, offsetHeight: height } = box;
      // Nothing to go by while the box is in a hidden tab.
      if (!width || !height) return;
      const last = this.size();
      if (last?.width !== width || last?.height !== height) this.size.set({ width, height });
    });
    this.observer.observe(box, { box: 'border-box' });
  }

  ngOnDestroy(): void {
    this.destroyed = true;
    this.observer?.disconnect();
    this.box()?.style.removeProperty('padding-inline-end');
    this.windowRef?.hide();
  }

  protected async open(): Promise<void> {
    if (this.loading || this.windowRef || this.disabled()) return;
    this.opening.emit();
    this.loading = true;
    try {
      const { openPickList } = await import('./pick-list-window.component');
      if (this.destroyed) return;
      const ref = openPickList(this.injector, this.request()());
      this.windowRef = ref;
      ref.onHidden?.pipe(take(1)).subscribe(() => {
        this.windowRef = null;
        if (!this.destroyed) this.button()?.nativeElement.focus();
      });
    } catch (error) {
      // The window's code is fetched on the first click; offline, that fetch fails.
      console.error('[pick-list-button] the list window did not open', error);
      if (!this.destroyed) this.failed.emit('Could not open the list. Please try again.');
    } finally {
      this.loading = false;
    }
  }
}
