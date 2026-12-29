import {
  ChangeDetectionStrategy,
  ChangeDetectorRef,
  Component,
  OnDestroy,
  ViewChild,
  computed,
  effect,
  inject,
  input,
  output,
  signal
} from '@angular/core';
import { CommonModule } from '@angular/common';
import { FormControl, ReactiveFormsModule } from '@angular/forms';
import { HttpClient } from '@angular/common/http';
import { TypeaheadMatch, TypeaheadModule } from 'ngx-bootstrap/typeahead';
import { Observable, Observer, Subscription, asapScheduler, catchError, forkJoin, map, observeOn, of, switchMap } from 'rxjs';
import { AppConfig, ObjectUtils, RequestCriteria, unwrapFractalData } from '@cartesianui/platform-core';
import { FixedPopupPositionDirective } from '../../directives';
import { PickListRequest } from './pick-list/pick-list.types';
import { pickListDefinition } from './pick-list/pick-list.registry';
import { PickListButtonComponent } from './pick-list/pick-list-button.component';
import { CreatedRecord, RecordCreator, RecordCreators } from './create-record/record-creators';
import { firstRows } from './pick-list/pick-list.rows';
import { OpenOnClickDirective } from './open-on-click.directive';

/** One list the party box searches: its type value, the label shown beside a name, and its endpoint. */
export interface PartySource {
  type: string;
  label: string;
  url: string;
}

/** What the party box reports when a party is picked. */
export interface PartySelection {
  type: string;
  id: string;
  name: string;
}

/** The default lists: customers and vendors, typed with the morph aliases the API stores. */
export const DEFAULT_PARTY_SOURCES: PartySource[] = [
  { type: 'customer', label: 'Customer', url: '/customers' },
  { type: 'vendor', label: 'Vendor', url: '/vendors' }
];

interface PartyOption extends PartySelection {
  typeLabel: string;
  display: string;
}

/**
 * One search box that finds parties of several types at once (customers and vendors by default) and
 * shows the type beside each name: "Acme Traders · Customer". A user who is both appears once per type,
 * so the type picked is explicit.
 *
 * It queries each source's existing list endpoint in parallel with the same name search
 * `selectable-control` sends, and merges the results; no combined endpoint is needed, so a screen in one
 * section never depends on another section's API.
 *
 * Not a form control: the two values (type and id) live in the caller's form. Bind them in with
 * `[partyType]` / `[partyId]` (so a preset shows its name) and write them back from `(selected)`, which
 * emits `null` when the box is cleared.
 */
@Component({
  selector: 'party-select-control',
  standalone: true,
  imports: [CommonModule, ReactiveFormsModule, TypeaheadModule, FixedPopupPositionDirective, OpenOnClickDirective, PickListButtonComponent],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <div class="party-select-control">
      <div class="lookup-input-wrapper form-control d-flex align-items-center">
        <input
          type="text"
          class="flex-grow-1 border-0"
          [placeholder]="placeholder()"
          [typeahead]="options$"
          typeaheadOptionField="display"
          [typeaheadMinLength]="1"
          [typeaheadWaitMs]="250"
          (typeaheadOnSelect)="onSelect($event)"
          [openOnClick]="mayOpen"
          [formControl]="searchControl"
          (blur)="onBlur()"
          autocomplete="off"
        />
        <pick-list-button
          *ngIf="browse()"
          [request]="browseRequest"
          [plural]="plural()"
          (opening)="closeDropdown()"
          (failed)="loadError.set($event)"
          [creators]="creators()"
          [typed]="unpickedText"
          (created)="onCreated($event)"
        ></pick-list-button>
      </div>
      <div *ngIf="loadError()" class="lookup-error small mt-1" role="alert">{{ loadError() }}</div>
    </div>
  `,
  styles: [
    `
      .party-select-control {
        width: 100%;
      }
      .lookup-input-wrapper {
        min-height: 44px;
        position: relative;
      }
      .lookup-input-wrapper input {
        outline: none;
        background: transparent;
      }
      .lookup-error {
        color: var(--ct-form-invalid-color, var(--ct-danger));
      }
    `
  ]
})
export class PartySelectControlComponent implements OnDestroy {
  private readonly http = inject(HttpClient);
  private readonly cdr = inject(ChangeDetectorRef);
  @ViewChild(OpenOnClickDirective) private opener?: OpenOnClickDirective;

  /** Lists to search. Defaults to customers and vendors. */
  sources = input<PartySource[]>(DEFAULT_PARTY_SOURCES);
  placeholder = input<string>('Search customers and vendors');
  /** The current value, from the caller's form, so a preset shows its name. */
  partyType = input<string | null | undefined>(null);
  partyId = input<string | null | undefined>(null);

  /** The icon that opens the lists in a window; `false` turns it off. */
  browse = input(true);

  selected = output<PartySelection | null>();

  readonly searchControl = new FormControl<string>('', { nonNullable: true });
  readonly loadError = signal<string | null>(null);

  /** The text shown for the current pick; restored on blur so a half-typed search never looks like a value. */
  private pickedDisplay = '';
  /** The last pick made here, so its own echo through the inputs does not refetch the name. */
  private picked: { type: string; id: string } | null = null;
  private readonly subs = new Subscription();

  readonly options$: Observable<PartyOption[]> = new Observable((observer: Observer<string>) => {
    observer.next(this.searchControl.getRawValue());
  }).pipe(
    switchMap((query: string) => {
      if (this.opener?.begin(query)) return this.opener.deliver(this.search(''));
      return query ? this.search(query) : of([]);
    }),
    // Same reason as selectable-control: hand ngx-bootstrap the result after the current change-detection pass.
    observeOn(asapScheduler)
  );

  /** Resolve the name of a preset (or externally changed) value. */
  private readonly prefill = effect(() => {
    const type = this.partyType();
    const id = this.partyId();
    if (!type || !id) {
      if (!id) this.setDisplay('');
      return;
    }
    if (this.picked?.type === type && this.picked?.id === id) return;
    const source = this.sources().find((s) => s.type === type);
    if (!source) return;
    this.subs.add(
      this.http.get<any>(`${AppConfig.remoteServiceBaseUrl}${source.url}/${id}`).subscribe({
        next: (res) => {
          const item = this.toAppKeys(res?.data ?? res);
          if (item?.name) this.setDisplay(this.displayOf(String(item.name), source.label));
        },
        error: () => undefined
      })
    );
  });

  ngOnDestroy(): void {
    this.subs.unsubscribe();
  }

  onSelect(match: TypeaheadMatch<PartyOption>): void {
    this.take(match.item);
  }

  closeDropdown(): void {
    this.opener?.close();
  }

  private take(option: PartyOption): void {
    this.pickedDisplay = option.display;
    this.picked = { type: option.type, id: option.id };
    this.selected.emit({ type: option.type, id: option.id, name: option.name });
  }

  protected readonly plural = computed(() => this.sources().map((s) => pickListDefinition(s.url).plural).join(' and '));

  /** The window for this box: one list per source, opened on the type already picked. */
  protected readonly browseRequest = (): PickListRequest => {
    const id = this.partyId();
    // Not every form binds the type back.
    const type = this.partyType() ?? (this.picked?.id === id ? this.picked?.type : null);
    const lists = this.sources().map((source) => ({
      label: `${source.label}s`,
      url: source.url,
      definition: pickListDefinition(source.url),
      chosen: id && source.type === type ? [id] : [],
      pick: (rows: any[]) => {
        const option = this.toOption(rows[0], source);
        this.loadError.set(null);
        this.setDisplay(option.display);
        this.take(option);
      }
    }));
    const { label, ...shown } = lists[Math.max(0, this.sources().findIndex((s) => s.type === type))];
    return {
      ...shown,
      http: this.http,
      criteria: (query) => this.criteria(query),
      multi: false,
      optionField: 'name',
      fixedLimits: [],
      keyOf: (item) => item?.id,
      labelOf: (item) => String(item?.name ?? ''),
      ignored: [],
      current: this.pickedDisplay || null,
      // This box cannot tell whether its form requires a party; emptying the text still clears it.
      clearable: false,
      clear: () => undefined,
      lists: lists.length > 1 ? lists : undefined
    };
  };

  /** The "+": the create form of each list this box searches. */
  private readonly recordCreators = inject(RecordCreators);
  protected readonly creators = computed(() => this.sources().map((s) => this.recordCreators.for(s.url)).filter((c): c is RecordCreator => !!c));
  protected readonly unpickedText = (): string => (this.pickedDisplay ? '' : this.searchControl.getRawValue().trim());

  protected onCreated({ creator, record }: CreatedRecord): void {
    const source = this.sources().find((s) => s.url.split('?')[0] === creator.url);
    if (!source) return;
    const option = this.toOption(record, source);
    this.loadError.set(null);
    this.setDisplay(option.display);
    this.take(option);
  }

  onBlur(): void {
    const text = this.searchControl.getRawValue();
    if (!text) {
      if (this.pickedDisplay) {
        this.pickedDisplay = '';
        this.picked = null;
        this.selected.emit(null);
      }
      return;
    }
    // Leaving the box with unpicked text keeps the last pick, shown as picked.
    if (text !== this.pickedDisplay) this.searchControl.setValue(this.pickedDisplay, { emitEvent: false });
  }

  /** A preset whose name could not be read is a value too, although the box shows no text. */
  protected readonly mayOpen = (): boolean => !!this.pickedDisplay || !this.partyId();

  /** With no text: the first rows of every list. */
  private search(query: string): Observable<PartyOption[]> {
    const rowsOf = (source: PartySource): Observable<any[]> =>
      query
        ? this.http
            .get<any>(`${AppConfig.remoteServiceBaseUrl}${source.url}`, { params: this.criteria(query).pairs() as Record<string, string> })
            .pipe(map((res) => (this.toAppKeys(res?.data) ?? []) as any[]))
        : firstRows(this.http, source.url, this.criteria(''), {}, 'name');

    const requests = this.sources().map((source) =>
      rowsOf(source).pipe(
        map((rows) => rows.filter((row) => row?.id).map((row) => this.toOption(row, source))),
        // One list failing (e.g. no permission on vendors) still shows the other; the error says why.
        catchError((err) => {
          const status = err?.status ?? err?.statusCode ?? null;
          this.loadError.set(
            status === 403 ? `You do not have permission to view ${source.label.toLowerCase()}s.` : 'Could not load parties. Please try again.'
          );
          this.cdr.markForCheck();
          return of([] as PartyOption[]);
        })
      )
    );

    this.loadError.set(null);
    return forkJoin(requests).pipe(
      map((lists) => lists.flat().sort((a, b) => a.name.localeCompare(b.name) || a.typeLabel.localeCompare(b.typeLabel)))
    );
  }

  private criteria(query: string): RequestCriteria {
    return new RequestCriteria().where('name', 'like', query).filter(['id', 'name']).output('lookup');
  }

  private toOption(row: any, source: PartySource): PartyOption {
    const name = String(row.name ?? '');
    return { type: source.type, typeLabel: source.label, id: String(row.id), name, display: this.displayOf(name, source.label) };
  }

  private displayOf(name: string, typeLabel: string): string {
    return `${name} · ${typeLabel}`;
  }

  private setDisplay(display: string): void {
    this.pickedDisplay = display;
    this.searchControl.setValue(display, { emitEvent: false });
    this.cdr.markForCheck();
  }

  private toAppKeys(data: any): any {
    if (data == null) return data;
    const converted =
      AppConfig.keysFormatAPI !== AppConfig.keysFormatAPP
        ? ObjectUtils.convertObjectKeys(data, AppConfig.keysFormatAPI, AppConfig.keysFormatAPP)
        : data;
    return Array.isArray(converted) ? converted : unwrapFractalData(converted);
  }
}
