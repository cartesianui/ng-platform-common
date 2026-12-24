import { AfterViewInit, Component, ElementRef, Input, OnDestroy, Output, EventEmitter, OnChanges, SimpleChange, ViewChild, input, ContentChild, ContentChildren, QueryList, inject } from '@angular/core';
import { WatchedEventEmitter } from './WatchedEventSubscriber';
import { ActionMenuItemComponent } from './action-menu-item.component';
import { AttentionAction, AttentionComponent } from '../attention/attention.component';
import { ACTIONS_HEADER_HOST, ActionsHeaderClaim } from './actions-header-host';

export type DisplayMode = 'icon' | 'text' | 'icon_text';

@Component({
    selector: 'default-actions, page-actions',
    styleUrls: ['./default-actions.component.scss'],
    templateUrl: './default-actions.component.html',
    standalone: false
})
export class DefaultActionsComponent implements AfterViewInit, OnDestroy {
  /**
   * Inside a container that offers its title bar (`app-offcanvas`), the whole row moves there, between
   * the title and the close button, and the form body gets that height back. Elsewhere (routed pages,
   * cards) nothing changes. `[inHeader]="false"` keeps the row in place inside a drawer.
   */
  @Input()
  set inHeader(value: boolean) {
    this._inHeader = value !== false;
    this.syncHeader();
  }
  get inHeader(): boolean {
    return this._inHeader;
  }
  private _inHeader = true;

  @ViewChild('bar', { static: true }) private bar: ElementRef<HTMLElement>;
  private readonly headerHost = inject(ACTIONS_HEADER_HOST, { optional: true });
  private readonly hostEl: HTMLElement = inject(ElementRef).nativeElement;
  private viewReady = false;
  private claim?: ActionsHeaderClaim;

  ngAfterViewInit(): void {
    this.viewReady = true;
    this.syncHeader();
  }

  ngOnDestroy(): void {
    this.viewReady = false;
    this.syncHeader();
  }

  private syncHeader(): void {
    const want = !!this.headerHost && this.viewReady && this._inHeader;
    if (want && !this.claim) {
      const el = this.bar.nativeElement;
      this.claim = {
        element: el,
        home: this.hostEl,
        placed: (inHeader) => {
          el.classList.toggle('app-actions--header', inHeader);
          el.classList.toggle('mb-2', !inHeader);
        }
      };
      this.headerHost.claim(this.claim);
    } else if (!want && this.claim) {
      this.headerHost.release(this.claim);
      this.claim = undefined;
    }
  }

  _disabled: { [key: string]: boolean };
  @Input()
  set disabled(disabled: { [key: string]: boolean }) {
    this._disabled = disabled;
  }

  /**
   * Why Save is off, e.g. `Reload first`. Turns Save off and shows the reason as its tooltip (a disabled button takes no
   * pointer events by default, so its tooltip would never show: hence `pe-auto`). Null leaves Save to `disabled`.
   */
  readonly saveBlocked = input<string | null>(null);

  _hide: { [key: string]: boolean };
  @Input()
  set hide(hide: { [key: string]: boolean }) {
    this._hide = hide;
  }

  /**
   * Projected `<action-menu-item>`s, rendered as ONE "Actions" dropdown left of Save (see
   * `ActionMenuItemComponent` for usage). Items removed with `*ngIf` drop out of the list, and
   * the dropdown disappears when none remain, so a page that projects no item is unchanged.
   */
  @ContentChildren(ActionMenuItemComponent, { descendants: true }) menuItems: QueryList<ActionMenuItemComponent>;

  /**
   * The `<app-attention actionsStart>` chip, when a screen projects one. Its actionable alerts are
   * mirrored at the top of the Actions menu and counted on the pointer, from the same registry the
   * chip reads, so the two cannot disagree. None projected: nothing changes.
   */
  @ContentChild(AttentionComponent, { descendants: true }) attention?: AttentionComponent;

  attentionActions(): AttentionAction[] {
    return this.attention?.actions() ?? [];
  }

  actionsAriaLabel(): string {
    const n = this.attentionActions().length;
    return n ? `Actions, ${n} ${n === 1 ? 'action needs' : 'actions need'} attention` : 'Actions';
  }

  /** Non-danger items, in projection order. */
  get regularMenuItems(): ActionMenuItemComponent[] {
    return this.menuItems?.filter((item) => !item.danger) ?? [];
  }

  /** Danger items, listed last after a divider. */
  get dangerMenuItems(): ActionMenuItemComponent[] {
    return this.menuItems?.filter((item) => item.danger) ?? [];
  }

  @Input() display: DisplayMode = 'icon_text';
  @Input() search: string = '';
  @Input() startDate: string = '';
  @Input() endDate: string = '';

  /**
   * Optional per-action label overrides, keyed by action name (e.g.
   * `{ hire: 'Onboard', workspace: 'Open' }`). Lets a consumer relabel any
   * button without forking the template. Falls back to each button's default.
   */
  readonly labels = input<Record<string, string>>({});

  /** Resolve a button's label: consumer override (via `labels`) or the default. */
  label(key: string, fallback: string): string {
    return this.labels()?.[key] ?? fallback;
  }

  @Output() view: WatchedEventEmitter = new WatchedEventEmitter();
  @Output() save: WatchedEventEmitter = new WatchedEventEmitter();
  @Output() create: WatchedEventEmitter = new WatchedEventEmitter();
  @Output() hire: WatchedEventEmitter = new WatchedEventEmitter();
  @Output() workspace: WatchedEventEmitter = new WatchedEventEmitter();
  @Output() update: WatchedEventEmitter = new WatchedEventEmitter();
  @Output() edit: WatchedEventEmitter = new WatchedEventEmitter();
  @Output() delete: WatchedEventEmitter = new WatchedEventEmitter();
  @Output() deleteAll: WatchedEventEmitter = new WatchedEventEmitter();
  @Output() deleteSelected: WatchedEventEmitter = new WatchedEventEmitter();
  @Output() activate: WatchedEventEmitter = new WatchedEventEmitter();
  @Output() activateAll: WatchedEventEmitter = new WatchedEventEmitter();
  @Output() activateSelected: WatchedEventEmitter = new WatchedEventEmitter();
  @Output() deactivate: WatchedEventEmitter = new WatchedEventEmitter();
  @Output() deactivateAll: WatchedEventEmitter = new WatchedEventEmitter();
  @Output() deactivateSelected: WatchedEventEmitter = new WatchedEventEmitter();
  @Output() enable: WatchedEventEmitter = new WatchedEventEmitter();
  @Output() disable: WatchedEventEmitter = new WatchedEventEmitter();
  @Output() attach: WatchedEventEmitter = new WatchedEventEmitter();
  @Output() detach: WatchedEventEmitter = new WatchedEventEmitter();
  @Output() assign: WatchedEventEmitter = new WatchedEventEmitter();
  @Output() revoke: WatchedEventEmitter = new WatchedEventEmitter();
  @Output() remove: WatchedEventEmitter = new WatchedEventEmitter();
  @Output() import: WatchedEventEmitter = new WatchedEventEmitter();
  @Output() export: WatchedEventEmitter = new WatchedEventEmitter();
  @Output() exportAll: WatchedEventEmitter = new WatchedEventEmitter();
  @Output() exportSelected: WatchedEventEmitter = new WatchedEventEmitter();
  @Output() searchChange: WatchedEventEmitter = new WatchedEventEmitter();
  @Output() dateChange: WatchedEventEmitter<{ start: string | null; end: string | null }> = new WatchedEventEmitter<{ start: string | null; end: string | null }>();
  @Output() dateRangeChange: WatchedEventEmitter<{ start: Date | null; end: Date | null }> = new WatchedEventEmitter<{ start: Date | null; end: Date | null }>();

  onView(e) {
    this.view.emit({ event: e });
  }

  onDelete(e) {
    this.delete.emit({ event: e });
  }

  onExport(e) {
    this.export.emit({ event: e });
  }

  onImport(e) {
    this.import.emit({ event: e });
  }

  onDeactivate(e) {
    this.deactivate.emit({ event: e });
  }

  onActivate(e) {
    this.activate.emit({ event: e });
  }

  onDisable(e) {
    this.disable.emit({ event: e });
  }

  onEnable(e) {
    this.enable.emit({ event: e });
  }

  onAttach(e) {
    this.attach.emit({ event: e });
  }

  onDetach(e) {
    this.detach.emit({ event: e });
  }

  onAssign(e) {
    this.assign.emit({ event: e });
  }

  onRemove(e) {
    this.remove.emit({ event: e });
  }

  onRevoke(e) {
    this.revoke.emit({ event: e });
  }

  onUpdate(e) {
    this.update.emit({ event: e });
  }

  onEdit(e) {
    this.edit.emit({ event: e });
  }

  onSave(e) {
    this.save.emit({ event: e });
  }

  onCreate(e) {
    this.create.emit({ event: e });
  }

  onHire(e) {
    this.hire.emit({ event: e });
  }

  onWorkspace(e) {
    this.workspace.emit({ event: e });
  }

  onSearch() {
    this.searchChange.emit({ text: this.search });
  }

  onDateChange(control: 'start' | 'end', event: Event) {
    const input = event.target as HTMLInputElement;
    if (control === 'start') {
      this.startDate = input.value || null;
    } else {
      this.endDate = input.value || null;
    }

    this.dateChange.emit({
      start: this.startDate ?? null,
      end: this.endDate ?? null
    });
  }

  onDateRangeChange(range: Date[]) {
    this.dateRangeChange.emit({
      start: range[0] ?? null,
      end: range[1] ?? null
    });
  }

  /**
   * Returns CSS classes based on display mode
   * - 'icon': only show icon
   * - 'text': only show text
   * - 'icon_text': show icon and text
   */
  getDisplayClasses(): string {
    switch (this.display) {
      case 'icon':
        return 'd-flex align-items-center';
      case 'text':
        return 'd-flex align-items-center';
      case 'icon_text':
      default:
        return 'd-flex align-items-center gap-1';
    }
  }

  /**
   * Check if icon should be displayed
   */
  showIcon(): boolean {
    return this.display === 'icon' || this.display === 'icon_text';
  }

  /**
   * Check if text should be displayed
   */
  showText(): boolean {
    return this.display === 'text' || this.display === 'icon_text';
  }
  
}
