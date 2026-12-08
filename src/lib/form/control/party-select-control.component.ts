import {
  ChangeDetectionStrategy,
  ChangeDetectorRef,
  Component,
  OnDestroy,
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
  imports: [CommonModule, ReactiveFormsModule, TypeaheadModule],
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
          [formControl]="searchControl"
          (blur)="onBlur()"
          autocomplete="off"
        />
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

  /** Lists to search. Defaults to customers and vendors. */
  sources = input<PartySource[]>(DEFAULT_PARTY_SOURCES);
  placeholder = input<string>('Search customers and vendors');
  /** The current value, from the caller's form, so a preset shows its name. */
  partyType = input<string | null | undefined>(null);
  partyId = input<string | null | undefined>(null);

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
    switchMap((query: string) => (query ? this.search(query) : of([]))),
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
    const option = match.item;
    this.pickedDisplay = option.display;
    this.picked = { type: option.type, id: option.id };
    this.selected.emit({ type: option.type, id: option.id, name: option.name });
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

  private search(query: string): Observable<PartyOption[]> {
    const criteria = new RequestCriteria();
    criteria.where('name', 'like', query);
    criteria.filter(['id', 'name']);
    criteria.output('lookup');
    const params = criteria.pairs() as Record<string, string>;

    const requests = this.sources().map((source) =>
      this.http.get<any>(`${AppConfig.remoteServiceBaseUrl}${source.url}`, { params }).pipe(
        map((res) => {
          const rows = (this.toAppKeys(res?.data) ?? []) as any[];
          return rows
            .filter((row) => row?.id)
            .map((row) => ({
              type: source.type,
              typeLabel: source.label,
              id: String(row.id),
              name: String(row.name ?? ''),
              display: this.displayOf(String(row.name ?? ''), source.label)
            }));
        }),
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
