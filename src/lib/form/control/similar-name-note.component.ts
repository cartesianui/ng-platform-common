import { HttpClient, HttpContext } from '@angular/common/http';
import { ChangeDetectionStrategy, Component, inject, input } from '@angular/core';
import { toObservable, toSignal } from '@angular/core/rxjs-interop';
import { AbstractControl } from '@angular/forms';
import { AppConfig, SKIP_ERROR_TOAST } from '@cartesianui/platform-core';
import { catchError, combineLatest, debounceTime, distinctUntilChanged, map, of, startWith, switchMap } from 'rxjs';

interface Similar {
  names: string[];
  more: number;
}

const NONE: Similar = { names: [], more: 0 };

/**
 * A note under the name box of a create form: "A similar name already exists: Al-Khair G-9/3." It only tells; saving
 * is never stopped. The list's own search decides what is similar (it ignores signs and the order of the words).
 *
 *     <input formControlName="name" />
 *     <similar-name-note url="/customers" [control]="formGroup.get('name')" />
 *
 * Someone who may not open the list sees no note and no error.
 */
@Component({
  selector: 'similar-name-note',
  standalone: true,
  changeDetection: ChangeDetectionStrategy.OnPush,
  host: { role: 'status', class: 'd-block' },
  template: `
    @if (similar(); as found) {
      @if (found.names.length) {
        <div class="form-text text-warning-emphasis text-break">
          <i class="fa-solid fa-triangle-exclamation me-1" aria-hidden="true"></i>{{ found.names.length + found.more === 1 ? 'A similar name already exists' : 'Similar names already exist' }}:
          <strong>{{ found.names.join(', ') }}</strong>@if (found.more) { and {{ found.more }} more}.
        </div>
      }
    }
  `
})
export class SimilarNameNoteComponent {
  private static readonly SHOWN = 3;
  /** Shorter than this, letters and digits only, almost everything is similar. */
  private static readonly SHORTEST = 4;

  private readonly http = inject(HttpClient);

  /** The list to look in, for example `/customers`. */
  readonly url = input.required<string>();
  readonly control = input.required<AbstractControl | null>();

  protected readonly similar = toSignal(
    combineLatest([toObservable(this.url), toObservable(this.control)]).pipe(
      switchMap(([url, control]) =>
        control
          ? control.valueChanges.pipe(
              startWith(control.value),
              // ";" and ":" separate the parts of a search request.
              map((value) => String(value ?? '').replace(/[;:]+/g, ' ').trim()),
              distinctUntilChanged(),
              // The old note goes at once, the new one comes when the typing stops.
              switchMap((name) => of(name).pipe(debounceTime(400), switchMap((typed) => this.find(url, typed)), startWith(NONE)))
            )
          : of(NONE)
      )
    ),
    { initialValue: NONE }
  );

  private find(url: string, name: string) {
    if (name.replace(/[^\p{L}\p{N}]+/gu, '').length < SimilarNameNoteComponent.SHORTEST) return of(NONE);

    const params = { search: `name:${name}`, searchFields: 'name:like', limit: SimilarNameNoteComponent.SHOWN };
    return this.http.get<any>(`${AppConfig.remoteServiceBaseUrl}${url}`, { params, context: new HttpContext().set(SKIP_ERROR_TOAST, true) }).pipe(
      map((answer): Similar => {
        const names = ((answer?.data ?? []) as { name: string }[]).slice(0, SimilarNameNoteComponent.SHOWN).map((row) => row.name);
        return { names, more: Math.max(0, (answer?.meta?.pagination?.total ?? names.length) - names.length) };
      }),
      catchError(() => of(NONE))
    );
  }
}
