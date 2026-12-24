import {
  Component, Input, Output, EventEmitter,
  ContentChildren, ViewChild, QueryList,
  ChangeDetectionStrategy, TemplateRef,
  AfterViewInit, OnDestroy, OnInit, ElementRef, NgZone, ChangeDetectorRef, inject
} from '@angular/core';
import { CommonModule } from '@angular/common';
import { NgxDatatableModule, DatatableComponent as NgxDatatableComponent } from '@swimlane/ngx-datatable';
import { DatatableColumnDirective } from './datatable-column.directive';
import { DatatableCards, DatatableCardsComponent } from './datatable-cards.component';
import { FormatterRegistry } from '../models/formatter.registry';
import { LIST_NOT_LOADED } from '../store/state.types';

@Component({
  selector: 'app-datatable',
  templateUrl: 'datatable.component.html',
  changeDetection: ChangeDetectionStrategy.OnPush,
  standalone: true,
  imports: [CommonModule, NgxDatatableModule, DatatableCardsComponent]
})
export class AppDatatableComponent implements OnInit, AfterViewInit, OnDestroy {

  private readonly host = inject(ElementRef<HTMLElement>);
  private readonly zone = inject(NgZone);
  private readonly cdr = inject(ChangeDetectorRef);
  private resizeObserver?: ResizeObserver;
  private resizeTimer?: ReturnType<typeof setTimeout>;
  private lastWidth = 0;

  // === Required Inputs ===
  @Input() rows: any[] = [];
  @Input() columns: any[] = [];
  @Input() headers: { name: string; prop?: string }[] = [];
  // Listings pass `sb.x.pagination()?.total`, which is undefined until the first
  // page lands (or when the response has no pagination meta). ngx-datatable then
  // renders "0 selected / NaN total". `footerCount` below falls back to the row
  // count so the footer always shows a number; with no rows either, see `unanswered`.
  @Input() count: number | null | undefined = 0;
  @Input() offset: number = 0;
  @Input() limit: number = 30;

  // === Optional Inputs (with defaults) ===
  @Input() selected: any[] = [];
  @Input() tableClass: string = 'material dt-light';
  @Input() columnMode: string = 'force';
  @Input() headerHeight: number = 50;
  @Input() footerHeight: number = 50;
  @Input() rowHeight: number | string = 43;
  @Input() externalPaging: boolean = true;
  @Input() selectionType: string = 'checkbox';
  @Input() sortType: string = 'single';
  @Input() showCheckboxColumn: boolean = true;
  @Input() detailRowHeight: number | string = 'auto';
  /** Draw the built-in expand / collapse column on the right. Off when the host draws its own toggle (e.g. in the first column). */
  @Input() detailToggleColumn = true;
  /** Text shown when there are no rows. Callers can pass a friendlier, entity-specific line. */
  @Input() emptyMessage: string = 'No records found';

  protected readonly failedMessage = 'Could not load. Try again.';

  /** The list store marks a list that could not be loaded in its total. */
  get failed(): boolean {
    return this.count === LIST_NOT_LOADED && !this.rows?.length;
  }

  /**
   * Horizontal scroll (ngx-datatable's `scrollbarH`). When a table's columns are wider
   * than its container, the body scrolls sideways (columns keep their widths) instead of
   * being clipped. Left unset, it is ON for an embedded table (an `embedded` token in
   * `tableClass`, or a `.dt-embedded` wrapper: a listing inside a document's tab or
   * detail page) and OFF for a full-page listing, which keeps its squeeze-to-fit
   * behaviour. Pass `true` / `false` to choose explicitly.
   */
  @Input() scrollbarH: boolean | null = null;
  /**
   * Extra CSS class(es) for a data column, set on its header cell and on every body cell of that column
   * (ngx-datatable's `headerClass` / `cellClass`). The host gets the column object and returns a class string,
   * e.g. to colour a group of columns. Unset, the columns carry no extra class.
   */
  @Input() columnClass: ((col: any) => string) | null = null;

  /**
   * Opt-in: below 576 px each row shows as a card with these fields, instead of a table that scrolls sideways.
   * Unset, or from 576 px up, the table is as it always was. Columns drawn by a `dtColumn` template are not carried over.
   */
  @Input() cards: DatatableCards | null = null;
  /** The page the server answered with (1-based), for the cards' pager. Only read when `cards` is set. */
  @Input() currentPage: number | null | undefined;

  // === Outputs ===
  @Output() selectChange = new EventEmitter<any>();
  @Output() pageChange = new EventEmitter<any>();
  @Output() sortChange = new EventEmitter<any>();
  @Output() editClick = new EventEmitter<any>();
  @Output() detailToggle = new EventEmitter<any>();
  // Fires when a `copy`-formatted cell (see FormatterRegistry 'copy') is
  // clicked, after the value has already been written to the clipboard —
  // purely informational, for callers that want to layer a toast on top of
  // the built-in checkmark feedback.
  @Output() copyClick = new EventEmitter<string>();

  // === Detail Template (passed as TemplateRef input) ===
  @Input() detailTemplate: TemplateRef<any> | null = null;

  // === Content Projection ===
  @ContentChildren(DatatableColumnDirective) customColumns: QueryList<DatatableColumnDirective>;

  /** The total ngx-datatable shows: `count` when it is a real number, else the rows on hand. */
  get footerCount(): number {
    const n = Number(this.count);
    if (this.count !== null && this.count !== undefined && n !== LIST_NOT_LOADED && Number.isFinite(n)) return n;
    return this.rows?.length ?? 0;
  }

  /**
   * No answer yet: the host's total is still undefined and there are no rows, so neither "No records found" nor
   * "0 total" is known. A host with no total of its own passes `rows.length` (or nothing) and is never unanswered.
   */
  get unanswered(): boolean {
    return (this.count === null || this.count === undefined) && !this.rows?.length;
  }

  /** Whether this table sits embedded, read once (its wrapper does not change). */
  private embedded = false;

  /**
   * The `scrollbarH` handed to ngx-datatable: the input when set, else ON for an embedded table.
   * Always OFF with no rows, so the columns fit the frame and the empty message centres in what
   * is visible (with scroll on it centres across the full column width, off-screen on a phone).
   * ngx-datatable recalculates its columns when the rows change, so it re-lays out either way.
   */
  get horizontalScroll(): boolean {
    if (!this.rows?.length) return false;
    return this.scrollbarH ?? this.embedded;
  }

  ngOnInit(): void {
    this.embedded = this.isEmbedded();
    if (this.cards) this.watchPhoneWidth();
  }

  // === Cards on a phone ===

  /** Bootstrap's `sm` breakpoint. */
  private readonly phoneWidth = window.matchMedia('(max-width: 575.98px)');
  protected showCards = false;
  /**
   * The cards were on screen once, so a table that follows (phone turned sideways) must open on their page.
   * Its `virtualization` is off then: with it on, a new ngx-datatable announces page 1 and the list reloads.
   * Without `scrollbarV` it does nothing else.
   */
  protected cardsShown = false;

  protected get cardsOffset(): number {
    return this.currentPage ? this.currentPage - 1 : this.offset;
  }

  private readonly onPhoneWidth = (): void => {
    this.showCards = this.phoneWidth.matches;
    this.cardsShown ||= this.showCards;
    this.cdr.markForCheck();
  };

  private watchPhoneWidth(): void {
    this.onPhoneWidth();
    this.phoneWidth.addEventListener('change', this.onPhoneWidth);
  }

  private isEmbedded(): boolean {
    if ((this.tableClass ?? '').split(/\s+/).includes('embedded')) return true;
    return !!this.host.nativeElement.closest?.('.dt-embedded');
  }

  // === NgxDatatable Reference ===
  @ViewChild('dtTable') table: NgxDatatableComponent;
  @ViewChild(DatatableCardsComponent) private cardList?: DatatableCardsComponent;

  // === Width changes ===
  // ngx-datatable sizes its columns once; a window resize or a sidebar
  // collapse left the old widths (and a horizontal scroll) until the next
  // navigation. Watch the host width and recalculate, debounced.

  ngAfterViewInit(): void {
    if (typeof ResizeObserver === 'undefined') return;
    this.zone.runOutsideAngular(() => {
      this.resizeObserver = new ResizeObserver((entries) => {
        const width = Math.round(entries[0]?.contentRect.width ?? 0);
        if (width === 0 || width === this.lastWidth) return;
        const first = this.lastWidth === 0;
        this.lastWidth = width;
        if (first) return;
        clearTimeout(this.resizeTimer);
        this.resizeTimer = setTimeout(() => this.zone.run(() => this.table?.recalculate()), 150);
      });
      // <app-datatable> is an inline host (no box of its own), so watch its
      // container: that is the width the table flexes into.
      const target = this.host.nativeElement.parentElement ?? this.host.nativeElement;
      this.resizeObserver.observe(target);
    });
  }

  ngOnDestroy(): void {
    this.resizeObserver?.disconnect();
    this.phoneWidth.removeEventListener('change', this.onPhoneWidth);
    clearTimeout(this.resizeTimer);
  }

  // === Internal Event Handlers ===

  onSelectInternal(event: any): void {
    this.selectChange.emit(event);
  }

  onPageInternal(event: any): void {
    this.pageChange.emit(event);
  }

  onSortInternal(event: any): void {
    this.sortChange.emit(event);
  }

  onEditInternal(row: any): void {
    this.editClick.emit(row);
  }

  onDetailToggleInternal(event: any): void {
    this.detailToggle.emit(event);
  }

  // A `copy`-formatted cell is plain [innerHTML] (Angular's sanitizer strips
  // any `onclick=` we'd try to bake in), so the actual clipboard write is
  // wired here via delegation: the icon/text the formatter renders carries
  // a `.dt-copy` trigger, and any click inside the cell bubbles up to this
  // listener on the wrapping <span>.
  onCellClick(event: MouseEvent): void {
    this.tryCopyFromEvent(event);
  }

  // The 'link' column variant renders the same [innerHTML] inside a
  // clickable wrapper whose own click opens the edit form — a copy icon can
  // live inside that same cell (e.g. grouped into the Name column's
  // multiline stack), so this checks for the copy trigger FIRST and only
  // falls through to the edit click when the click wasn't on it.
  onLinkCellClick(event: MouseEvent, row: any): void {
    if (this.tryCopyFromEvent(event)) return;
    this.onEditInternal(row);
  }

  /** @returns true if the click was on a copy trigger (and was handled). */
  private tryCopyFromEvent(event: MouseEvent): boolean {
    const trigger = (event.target as HTMLElement)?.closest('.dt-copy') as HTMLElement | null;
    if (!trigger) return false;

    // The full value lives in a plain text node (`.dt-copy-value`), not an
    // attribute — Angular's [innerHTML] sanitizer drops non-allowlisted
    // attributes like `data-copy-value` silently (confirmed live: `class`/
    // `role`/`tabindex`/`title` survive, `data-*` does not), but never
    // touches text content.
    const value = trigger.querySelector('.dt-copy-value')?.textContent?.trim();
    if (!value) return false;

    event.stopPropagation();
    event.preventDefault();
    navigator.clipboard?.writeText(value);
    this.copyClick.emit(value);

    // CSS-only checkmark + "Copied!" bubble (see .dt-copy in
    // _datatable.scss) — no change detection needed, this is a raw DOM node
    // inside innerHTML.
    trigger.classList.add('dt-copy--done');
    window.setTimeout(() => trigger.classList.remove('dt-copy--done'), 1200);
    return true;
  }

  // === Public Methods ===

  toggleExpandRow(row: any): void {
    this.cardList?.toggleExpandRow(row);
    this.table?.rowDetail?.toggleExpandRow(row);
  }

  // === Helpers ===

  getCustomTemplate(key: string): TemplateRef<any> | null {
    return this.customColumns?.find(c => c.columnKey === key && !c.columnKey.startsWith('__'))?.templateRef ?? null;
  }

  get extraColumns(): DatatableColumnDirective[] {
    return this.customColumns?.filter(c => c.columnKey.startsWith('__')) ?? [];
  }

  isCustomFormatter(col: any): boolean {
    return !!col?.opt?.formatter?.type && FormatterRegistry.has(col.opt.formatter.type);
  }
}