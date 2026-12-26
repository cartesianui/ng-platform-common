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
import type { CreatedRecord, RecordCreator } from '../create-record/record-creators';

/** A box narrower than this keeps its room for the text. */
const MIN_BOX_WIDTH = 120;
/** The "+" needs a box with room for both icons and the text. */
const MIN_BOX_WIDTH_CREATE = 170;
/** A lower box, as in the order lines, gets the small icon. */
const FULL_BOX_HEIGHT = 40;

/**
 * The icons at the end of a select box: its list in a window, and before it a "+" for a new record where the box has a form
 * for that. Put it directly inside the box's bordered
 * element, which must be `position: relative`: it fits itself to that element's size and reserves its own room there.
 */
@Component({
  selector: 'pick-list-button',
  standalone: true,
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    @if (showCreate()) {
      <button
        #plus
        type="button"
        class="browse-btn browse-btn--create"
        [title]="createLabel()"
        aria-haspopup="dialog"
        [class.browse-btn--small]="low()"
        [attr.aria-label]="createLabel()"
        [disabled]="disabled()"
        (mousedown)="$event.preventDefault()"
        (click)="$event.stopPropagation(); openCreate()"
      >
        <i class="fa-solid fa-plus" aria-hidden="true"></i>
      </button>
    }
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
      .browse-btn--create {
        inset-inline-end: 34px;
      }
      .browse-btn--create.browse-btn--small {
        inset-inline-end: 28px;
      }
      .browse-btn:hover:not(:disabled) {
        color: var(--ct-primary);
      }
      .browse-btn:focus-visible {
        outline: 2px solid var(--ct-primary);
        outline-offset: -2px;
      }
      /* A box that cannot be changed offers nothing; :disabled also matches inside a disabled fieldset. */
      .browse-btn:disabled {
        display: none;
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

  /** The create forms this box offers; none = no "+". */
  creators = input<RecordCreator[]>([]);
  /** The text in the box that is not a value yet, for the new record's name. */
  typed = input<() => string>(() => '');

  created = output<CreatedRecord>();
  /** The window is about to open: close the dropdown. */
  opening = output<void>();
  /** The window did not open; the text to show under the box. */
  failed = output<string>();

  private readonly injector = inject(Injector);
  private readonly host = inject<ElementRef<HTMLElement>>(ElementRef);
  private readonly button = viewChild<ElementRef<HTMLButtonElement>>('button');
  private readonly plus = viewChild<ElementRef<HTMLButtonElement>>('plus');

  private readonly size = signal<{ width: number; height: number } | null>(null);
  protected readonly tooNarrow = computed(() => (this.size()?.width ?? MIN_BOX_WIDTH) < MIN_BOX_WIDTH);
  protected readonly showCreate = computed(() => this.creators().length > 0 && (this.size()?.width ?? 0) >= MIN_BOX_WIDTH_CREATE);
  protected readonly createLabel = computed(() => 'New ' + this.creators().map((c) => c.singular).join(' or '));
  protected readonly low = computed(() => (this.size()?.height ?? FULL_BOX_HEIGHT) < FULL_BOX_HEIGHT);

  private readonly box = signal<HTMLElement | null>(null);
  private observer?: ResizeObserver;
  private windowRef: BsModalRef | null = null;
  private loading = false;
  private destroyed = false;

  // Inline and important: some order lines set the box's padding from outside.
  private readonly room = effect(() => {
    const icons = this.showCreate() ? 2 : 1;
    const room = this.tooNarrow() || this.disabled() ? null : this.low() ? (icons === 2 ? '58px' : '32px') : icons === 2 ? '70px' : '38px';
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

  protected open(): Promise<void> {
    return this.openWindow('list', this.button, async () => {
      const { openPickList } = await import('./pick-list-window.component');
      return () => openPickList(this.injector, this.request()());
    });
  }

  protected openCreate(): Promise<void> {
    // Read now: leaving the box clears a text that is not a value.
    const name = this.typed()();
    return this.openWindow('form', this.plus, async () => {
      const { openCreateRecord } = await import('../create-record/create-record-window.component');
      return () => openCreateRecord(this.injector, {
        creators: this.creators(),
        name,
        done: (created) => {
          if (!this.destroyed) this.created.emit(created);
        }
      });
    });
  }

  private async openWindow(
    what: 'list' | 'form',
    button: () => ElementRef<HTMLButtonElement> | undefined,
    load: () => Promise<() => BsModalRef>
  ): Promise<void> {
    if (this.loading || this.windowRef || this.disabled()) return;
    this.opening.emit();
    this.loading = true;
    try {
      const show = await load();
      if (this.destroyed) return;
      const ref = show();
      this.windowRef = ref;
      ref.onHidden?.pipe(take(1)).subscribe(() => {
        this.windowRef = null;
        if (!this.destroyed) button()?.nativeElement.focus();
      });
    } catch (error) {
      // The window's code is fetched on the first click; offline, that fetch fails.
      console.error(`[pick-list-button] the ${what} window did not open`, error);
      if (!this.destroyed) this.failed.emit(`Could not open the ${what}. Please try again.`);
    } finally {
      this.loading = false;
    }
  }
}
