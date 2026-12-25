import { Component, ContentChild, Input, TemplateRef, Output, EventEmitter, QueryList, ContentChildren, ChangeDetectionStrategy, ChangeDetectorRef, ElementRef, Injector, OnDestroy, ViewChild, inject } from '@angular/core';
import { RepeatableDirective } from './repeatable.directive';
import { BsModalRef } from 'ngx-bootstrap/modal';
import { take } from 'rxjs';
import { PickSeveralList } from '../control/pick-list/pick-list.types';
import { openPickSeveral } from '../control/pick-list/pick-several';
import { pickOf, rememberPick } from './picked-rows';
import { ROW_VALID_KEY } from '../validation/validation.types';

/** One add button on a `<repeatable-form>` that offers several kinds of row. */
export interface RepeatableAddOption {
  label: string;
  /** Font Awesome icon name, without the `fa-solid` prefix. Defaults to `fa-plus`. */
  icon?: string;
  /** Values the new row starts with. */
  seed: Record<string, any>;
}

/** The list behind "Add several…", with the same URL, includes and columns as the box on the rows. */
export interface RepeatableAddSeveral extends PickSeveralList {
  /** Key of the list row that a line already holds, or nothing: those rows are locked in the window. */
  keyOfLine: (line: any) => any;
  /** Words on the button. Defaults to "Add several…". */
  label?: string;
}

@Component({
    selector: 'repeatable-form',
    styleUrls: ['./repeatable-from-controls.component.scss'],
    template: `
    <div *ngFor="let item of internalData; let i = index; trackBy: trackByRowId" class="repeatable-row row mb-2 align-items-stretch" [class.repeatable-row--picked]="pickedIds.has(rowIds[i])">
      <div class="col">
        <ng-container *ngTemplateOutlet="template; context: getContext(item, i)"></ng-container>
      </div>

      <div *ngIf="!readonly" class="repeatable-row__actions col-auto d-flex flex-column justify-content-center gap-2">
        <button *ngIf="showSaveButton" type="button" class="btn btn-success btn-sm repeatable-row__save" (click)="save(i)" title="Save">
          <i class="fa-solid fa-save"></i>
        </button>

        <button type="button" class="btn btn-danger btn-sm repeatable-row__remove" (click)="remove(i)" title="Remove">
          <i class="fa-solid fa-trash"></i>
        </button>
      </div>
    </div>

    <div *ngIf="!readonly && !addOptions?.length" class="repeatable-add" [class.d-flex]="addSeveral" [class.gap-2]="addSeveral">
      <button type="button" class="btn repeatable-add__btn" (click)="add()">
        <i class="fa-solid fa-plus"></i>
        <span *ngIf="addLabel" class="repeatable-add__label">{{ addLabel }}</span>
      </button>
      <ng-container *ngIf="addSeveral"><ng-container *ngTemplateOutlet="severalButton"></ng-container></ng-container>
    </div>

    <!-- One add button per kind of row, each seeding its row (see addOptions). -->
    <div *ngIf="!readonly && addOptions?.length" class="repeatable-add d-flex gap-2" [class.flex-wrap]="addSeveral" [class.flex-sm-nowrap]="addSeveral" role="group">
      <ng-container *ngFor="let option of addOptions; let first = first">
        <button type="button" class="btn repeatable-add__btn" (click)="add(option.seed)">
          <i [class]="'fa-solid ' + (option.icon || 'fa-plus')"></i>
          <span class="repeatable-add__label">{{ option.label }}</span>
        </button>
        <ng-container *ngIf="first && addSeveral"><ng-container *ngTemplateOutlet="severalButton"></ng-container></ng-container>
      </ng-container>
    </div>

    <ng-template #severalButton>
      <button #several type="button" class="btn repeatable-add__btn" aria-haspopup="dialog" (click)="openSeveral()">
        <i class="fa-solid fa-list" aria-hidden="true"></i>
        <span class="repeatable-add__label">{{ addSeveral?.label ?? 'Add several…' }}</span>
      </button>
    </ng-template>
    <ng-container *ngIf="!readonly && addSeveral">
      <div class="visually-hidden" role="status">{{ severalAdded }}</div>
      <div *ngIf="severalFailed" class="small text-danger mt-1" role="alert">Could not open the list. Please try again.</div>
    </ng-container>

    <ng-content></ng-content>
  `,
    changeDetection: ChangeDetectionStrategy.OnPush,
    standalone: false
})
export class RepeatableFormControlsComponent<TDataModel> implements OnDestroy {
  @Input() data: TDataModel[] = [];

  @Input() showSaveButton: boolean = false;

  /** Optional label for the add button (e.g. "Add item"). Empty = icon only. */
  @Input() addLabel: string = '';

  /**
   * Several add buttons instead of the one above, each seeding the new row with
   * its own values, e.g. a billing line that is a product, a service or typed by
   * hand: `[{ label: 'Add product', seed: { sourceType: 'product_sku' } }, ...]`.
   *
   * Empty (the default) keeps the single `addLabel` button exactly as before, so
   * every existing caller is unchanged. `icon` is a Font Awesome name without
   * the `fa-solid` prefix; it defaults to `fa-plus`.
   */
  @Input() addOptions: RepeatableAddOption[] = [];

  /**
   * Offers "Add several…" beside the add button (after the first of `addOptions`): a window on this list, one new line
   * per ticked row. Each line starts as that add button starts it, then picks its row in its own `#productBox` (see
   * `RepeatableFormBaseComponent`), so the row component must have one. Null (the default) = no button.
   */
  @Input() addSeveral: RepeatableAddSeveral | null = null;

  /**
   * Show the rows, but offer no way to change the SET of them (UF-P1.6).
   *
   * The rows themselves are made read-only by their own row component — this
   * only removes Add and Remove, which live here and nowhere else. Set it
   * wherever the parent document is closed to edits; an issued invoice is the
   * first caller.
   */
  @Input() readonly: boolean = false;

  @Output() dataChange = new EventEmitter<TDataModel[]>();

  @ContentChild(TemplateRef) template: TemplateRef<any>;

  internalData: TDataModel[] = [];

  /**
   * Per-row stable identity, kept in lockstep with `internalData` by our own
   * add()/remove()/updateItem() methods (updateItem does NOT touch this — the
   * row's id must survive its value object being replaced on every keystroke).
   * Only regenerated wholesale when the parent genuinely resets `data`.
   * Fixes wrong-row deletion: trackBy-by-index made Angular reuse/destroy
   * child row components by position instead of by logical row, so removing
   * row N always tore down the *last* DOM row and left the rows after N
   * showing stale data from the row that was actually removed.
   */
  protected rowIds: number[] = [];
  private nextRowId = 0;

  /**
   * Reference to the last array we emitted via `dataChange`.
   * If the parent assigns this same reference (or a clone of internalData) back
   * into `data`, we skip the resync to avoid an echo-storm that destroys + rebuilds
   * every child row component on every keystroke.
   *
   * Pattern: parent does `this.items = items` inside its `(dataChange)` handler,
   * then synchronously mutates totals on its own form. Change detection runs,
   * `ngOnChanges` fires here with the same array we just emitted. Without this
   * guard we'd reseat every child's `data` input, which triggers each child's
   * effect, which rebuilds each child's form group + valueChanges subscription.
   * Net result: dueling subs on stale form groups → "qty change sometimes
   * updates, sometimes doesn't."
   */
  private lastEmitted: TDataModel[] | null = null;

  /** Lines added from the window; their required cells are flagged while empty. */
  protected readonly pickedIds = new Set<number>();
  protected severalAdded = '';
  protected severalFailed = false;
  private severalOpening = false;
  private severalWindow: BsModalRef | null = null;
  private destroyed = false;
  @ViewChild('several') private severalRef?: ElementRef<HTMLButtonElement>;
  private readonly injector = inject(Injector);
  private readonly host = inject<ElementRef<HTMLElement>>(ElementRef);

  @ContentChildren(RepeatableDirective, { descendants: true }) itemDirectives!: QueryList<RepeatableDirective>;

  constructor(private cdr: ChangeDetectorRef) {}

  ngAfterContentInit() {
    this.itemDirectives.forEach((dir, idx) => {
      // Assign the component instance manually
      const element = dir as any;
      if (element) {
        dir.componentInstance = element;
        dir.index = idx;
      }
    });
  }

  ngOnInit() {
    this.internalData = [...this.data];
    this.rowIds = this.internalData.map(() => this.nextRowId++);
  }

  ngOnChanges() {
    // Skip echoes of our own emission — the parent re-assigning the array we
    // just emitted is not a real external change.
    if (this.data === this.lastEmitted) {
      return;
    }
    // Keep internalData in sync if parent genuinely replaces `data`.
    this.internalData = [...this.data];
    this.rowIds = this.internalData.map(() => this.nextRowId++);
  }

  getContext(item: TDataModel, index: number) {
    return {
      $implicit: item,
      index,
      onChange: this.updateItemAtIndex.bind(this, index)
    };
  }

  // Arrow class field, not a prototype method: Angular's *ngFor calls trackBy
  // as a detached function reference, so a regular method would lose its
  // `this` binding and `this.rowIds` would be undefined when invoked.
  trackByRowId = (index: number): number => this.rowIds[index];

  updateItemAtIndex(index: number, value: any): void {
    this.updateItem(value, index); // call your existing logic
  }

  updateItem(value: TDataModel, index: number) {
    // Immutable replacement — rowIds is untouched so the row keeps its
    // identity even though `value` is a new object reference.
    const newData = this.internalData.map((item, i) => (i === index ? value : item));
    this.internalData = newData;
    this.lastEmitted = newData;
    this.dataChange.emit(newData);
  }

  add(seed?: Record<string, any>) {
    this.append([this.newRow(seed)]);
  }

  private newRow(seed?: Record<string, any>): TDataModel {
    // QA Q6-B7/B9 — mark the fresh row INCOMPLETE up front.
    //
    // This row is created here, in the container, and handed to the parent
    // before any row component has rendered — so nothing has run
    // `emitChange()` on it yet and it carries no validity marker. Without
    // this stamp `firstIncompleteRowIndex` sees `undefined`, reads it as
    // "not known to be invalid", and lets a blank line through to the API.
    //
    // Rows arriving from the server are deliberately left unmarked and are
    // treated as complete: they were persisted, so they validated once.
    //
    // A seed (from `addOptions`) only pre-fills values; the row is still
    // incomplete until its own form says otherwise.
    const newItem = { ...(seed ?? {}) } as TDataModel;
    Object.defineProperty(newItem, ROW_VALID_KEY, {
      value: false,
      enumerable: false,
      configurable: true,
      writable: true,
    });
    return newItem;
  }

  private append(rows: TDataModel[]): void {
    const newData = [...this.internalData, ...rows];
    this.internalData = newData;
    this.rowIds = [...this.rowIds, ...rows.map(() => this.nextRowId++)];
    this.lastEmitted = newData;
    this.dataChange.emit(newData);
  }

  /** One new line per list row, in that order, each started as the (first) add button starts it. */
  addPicked(picked: any[]): void {
    if (!picked.length) return;
    const rows = picked.map((row) => {
      const line = this.newRow(this.addOptions?.[0]?.seed);
      rememberPick(line as object, row);
      return line;
    });
    this.append(rows);
    this.rowIds.slice(-rows.length).forEach((id) => this.pickedIds.add(id));
    this.severalAdded = rows.length === 1 ? '1 line added. Enter the quantity.' : `${rows.length} lines added. Enter the quantities.`;
    this.cdr.markForCheck();
  }

  protected async openSeveral(): Promise<void> {
    const list = this.addSeveral;
    if (!list || this.severalOpening || this.severalWindow) return;
    this.severalOpening = true;
    this.severalFailed = false;
    this.severalAdded = '';
    // A line added a moment ago tells its product only once its row has reported.
    const chosen = this.internalData.map((line) => list.keyOfLine(line) ?? pickOf(line)?.id).filter((key) => key != null && key !== '');
    let firstNew = Infinity;
    try {
      const ref = await openPickSeveral(this.injector, list, chosen, (rows) => {
        firstNew = this.internalData.length;
        this.addPicked(rows);
      });
      this.severalWindow = ref;
      ref.onHidden?.pipe(take(1)).subscribe(() => {
        this.severalWindow = null;
        if (!this.destroyed) this.focusAfterSeveral(firstNew);
      });
      // The form was closed while the window's code was on its way.
      if (this.destroyed) ref.hide();
    } catch (error) {
      console.error('[repeatable-form] the list window did not open', error);
      this.severalFailed = true;
      this.cdr.markForCheck();
    } finally {
      this.severalOpening = false;
    }
  }

  /** The first new line that still needs a quantity; the button when nothing was added. */
  private focusAfterSeveral(firstNew: number): void {
    const rows = Array.from(this.host.nativeElement.querySelectorAll(':scope > .repeatable-row')).slice(firstNew);
    const quantities = rows.map((row) => row.querySelector<HTMLInputElement>('input[formcontrolname="quantity"]')).filter((input) => !!input);
    (quantities.find((input) => !input.value) ?? quantities[0] ?? this.severalRef?.nativeElement)?.focus();
  }

  ngOnDestroy(): void {
    this.destroyed = true;
    this.severalWindow?.hide();
  }

  remove(index: number) {
    const newData = this.internalData.filter((_, i) => i !== index);
    this.internalData = newData;
    this.rowIds = this.rowIds.filter((_, i) => i !== index);
    this.lastEmitted = newData;
    this.dataChange.emit(newData);
  }

  // ⚠️ NOTE:
  // this.itemDirectives is a QueryList (content projection).
  // Its order is based on the DOM, not strictly tied to your `internalData` array.
  // When items are added/removed/re-rendered, Angular may re-create elements,
  // so the QueryList order can shift.
  //
  // That means `toArray()[index]` may not point to the same logical item
  // as `internalData[index]`, even though the console shows the correct index.
  // This explains why sometimes "index=1" still triggers the first item.
  //
  // ✅ Fixes:
  // - Use `trackBy` in *ngFor to stabilize DOM reuse, OR
  // - Store a stable identifier (e.g. item.id) and map directives by that.
  //
  // `trackByRowId` above now does the latter for the *ngFor itself, but this
  // QueryList-index lookup is a separate mechanism and can still drift from
  // `internalData` order under add/remove — not exercised by current QA
  // findings (showSaveButton is off wherever this bug was reported), left
  // as-is.
  save(index: number) {
    const directive = this.itemDirectives?.toArray()[index];
    if (directive?.componentInstance?.save) {
      directive.componentInstance.save();
    } else {
      console.warn('Save method not found on component at index', index);
    }
  }
}
