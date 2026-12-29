import { HttpClient, HttpContext } from '@angular/common/http';
import { Observable, map } from 'rxjs';
import { AppConfig, ObjectUtils, RequestCriteria, SKIP_ERROR_TOAST, unwrapFractalData } from '@cartesianui/platform-core';
import { PickListDefinition } from './pick-list.types';

const convert = (): boolean => AppConfig.keysFormatAPI !== AppConfig.keysFormatAPP;
const toApi = (key: string): string => (convert() ? ObjectUtils.convertKey(key, AppConfig.keysFormatAPP, AppConfig.keysFormatAPI) : key);
const pathToApi = (path: string): string => path.split('.').map(toApi).join('.');
const toApp = (value: any): any => (convert() ? ObjectUtils.convertObjectKeys(value, AppConfig.keysFormatAPI, AppConfig.keysFormatAPP) : value);
const unwrap = (value: any): any =>
  value && typeof value === 'object' && !Array.isArray(value) && 'data' in value && Object.keys(value).length === 1 ? value.data : value;

/** The includes the server honours for a lookup: only those whose relation is among the asked columns. */
export function lookupIncludes(includes: string[], columns: string[]): string[] {
  const asked = columns.map(toApi);
  return includes.filter((include) => asked.includes(toApi(include.split('.')[0])));
}

/**
 * A listing row cut down to what `output=lookup` gives for the same record, so a form reads the same fields from a
 * window pick as from a dropdown pick. Mirrors the API's LookupResponseMiddleware: the asked columns only, null when
 * absent, one `{data: …}` envelope taken off. (The window cannot ask for `output=lookup` itself: that mode ignores
 * paging and always answers with up to 1000 rows.)
 *
 * Relations the window added for its own columns are left out again, unless the box asked for them too.
 */
export function asLookupRow(raw: any, columns: string[], boxIncludes: string[], windowIncludes: string[]): any {
  const own = boxIncludes.map(pathToApi);
  const added = windowIncludes.map(pathToApi).filter((path) => !own.some((o) => o === path || o.startsWith(`${path}.`)));
  const ownRoots = new Set(own.map((path) => path.split('.')[0]));
  const row: any = {};
  for (const column of columns.map(toApi)) {
    const extra = added.filter((path) => path.split('.')[0] === column);
    if (extra.length && !ownRoots.has(column)) {
      row[column] = null;
      continue;
    }
    row[column] = extra.reduce((value, path) => without(value, path.split('.').slice(1)), unwrap(raw?.[column] ?? null));
  }
  return toApp(row);
}

/** A list's order, the same in the window and the dropdown. The id settles equal names and dates, so paging neither repeats nor skips a row. */
export function sortRows(request: RequestCriteria, { orderBy, latestBy }: Pick<PickListDefinition, 'orderBy' | 'latestBy'>, optionField: string): void {
  if (latestBy) request.orderByDesc(latestBy).orderByDesc('createdAt').orderByDesc('id');
  else request.orderBy(orderBy ?? optionField).orderBy('id');
}

/** As many rows as ngx-bootstrap shows in a dropdown. */
const DROPDOWN_ROWS = 20;

/**
 * The first rows of a box's list, for a dropdown opened without typing. `lookup` is the box's own request with no text;
 * it is sent as one short page, because a lookup would answer with up to 1000 rows. The box shows a refusal itself.
 */
export function firstRows(http: HttpClient, url: string, lookup: RequestCriteria, definition: PickListDefinition, optionField: string): Observable<any[]> {
  const columns = lookup.filters();
  const includes = lookupIncludes(lookup.relations().flatMap((r) => r.split(',')), columns);
  sortRows(lookup, definition, optionField);
  lookup.output(null).filter([]).page(1).limit(DROPDOWN_ROWS);
  lookup.relations.set(includes.length ? [includes.join(',')] : []);
  return http
    .get<any>(`${AppConfig.remoteServiceBaseUrl}${url}`, {
      params: lookup.pairs() as Record<string, string>,
      context: new HttpContext().set(SKIP_ERROR_TOAST, true)
    })
    .pipe(
      map((response) => {
        const rows: any[] = Array.isArray(response?.data) ? response.data : [];
        // Some lists are not paged by the server.
        return rows.slice(0, DROPDOWN_ROWS).map((row) => asLookupRow(row, columns, includes, []));
      })
    );
}

/** A copy of `value` without the relation at `path`, looking through `{data: …}` envelopes. */
function without(value: any, path: string[]): any {
  if (!path.length || !value || typeof value !== 'object') return value;
  if (Array.isArray(value)) return value.map((item) => without(item, path));
  if (!(path[0] in value) && 'data' in value) return { ...value, data: without(value.data, path) };
  const { [path[0]]: next, ...rest } = value;
  if (path.length === 1 || next === undefined) return rest;
  return { ...rest, [path[0]]: without(next, path.slice(1)) };
}

/** A listing row as the window reads it for its own columns. */
export function asDisplayRow(raw: any): any {
  return unwrapFractalData(toApp(raw));
}

export function readPath(row: any, path: string): any {
  return path.split('.').reduce((value, key) => value?.[key], row) ?? null;
}
