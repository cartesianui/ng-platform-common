import { HttpClient } from '@angular/common/http';
import { RequestCriteria } from '@cartesianui/platform-core';
import { SearchFieldDescriptor } from '../../../models/types';

/** One value the pick-list window shows on a row, beside the name. */
export interface PickListColumn {
  /** Path in the listing row, camelCase, dots for an included relation: `product.category.name`. */
  key: string;
  /** Read when `key` is empty: a walk-in order carries a typed name beside its customer. */
  orKey?: string;
  label: string;
  /** `stock` is a plain quantity, or a red "Out of stock" at zero or less. Default `text`. */
  format?: 'text' | 'money' | 'date' | 'stock';
  /** CSS grid width. Default `120px`. */
  width?: string;
  /** Show it as the small line under the name instead of as a column. */
  underName?: boolean;
}

/** What the window knows about one kind of list. Everything is optional: an unknown list shows the name only. */
export interface PickListDefinition {
  singular?: string;
  plural?: string;
  /** Heading of the name column. */
  nameLabel?: string;
  columns?: PickListColumn[];
  /** The user's own filters. Only `text`, `entity` and `select` are drawn. Each key must be searchable on the API. */
  filters?: SearchFieldDescriptor[];
  /** Relations the columns need, on top of what the box already asks for. */
  include?: string[];
  /** Column the list is sorted by. Default: the box's `optionField`. */
  orderBy?: string;
  /** Date the window lists latest first, instead of `orderBy`. The dropdown keeps `orderBy`. */
  latestBy?: string;
}

/** What a select box hands to the window. The box stays the owner of the request and of the value. */
export interface PickListRequest {
  /** The box's own client, so both go through the same interceptors. */
  http: HttpClient;
  /** The box's list URL, with its flags (`?exclude_inactive=1`). */
  url: string;
  /** The box's own request for a typed text; the window only pages and narrows it. */
  criteria: (query: string) => RequestCriteria;
  definition: PickListDefinition;
  multi: boolean;
  optionField: string;
  /** Plain words for what the form already limits; empty = no line. */
  fixedLimits: string[];
  keyOf: (item: any) => any;
  labelOf: (item: any) => string;
  /** Keys already in the box. */
  chosen: any[];
  /** Keys never listed (`ignoreOptions`). */
  ignored: any[];
  /** Label of the current single value, if any. */
  current: string | null;
  /** The current value may be cleared here (false on a required field). */
  clearable: boolean;
  /** Take the picked rows, in the shape the dropdown delivers. */
  pick: (items: any[]) => void;
  clear: () => void;
  /** Heading, instead of the one made from the list's name. */
  title?: string;
  /** Tag on a `chosen` row, which cannot be ticked. Default `Added`. */
  chosenTag?: string;
  /** Text of the confirm button for the number of ticked rows. Default `Add selected (3)`. */
  confirmText?: (count: number) => string;
  /** Several lists behind one single-pick box: a switch above the search shows one at a time. */
  lists?: PickListSource[];
}

/** One of several lists: what it changes in the request while it is the one shown. */
export interface PickListSource extends Pick<PickListRequest, 'url' | 'definition' | 'chosen' | 'pick'> {
  label: string;
}

/** The list a caller without a select box offers, in the terms of the box it stands for (see `openPickSeveral`). */
export interface PickSeveralList {
  /** List URL with its flags, as on the box. */
  url: string;
  include?: string[] | null;
  lookupFields?: string[] | null;
  /** What the rows are added to, in the window's own words: `order`, `invoice`. */
  document: string;
}
