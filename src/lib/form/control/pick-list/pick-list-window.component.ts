import {
  ChangeDetectionStrategy,
  Component,
  DestroyRef,
  ElementRef,
  Injector,
  OnInit,
  ViewChild,
  ViewChildren,
  QueryList,
  computed,
  inject,
  signal
} from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { HttpContext } from '@angular/common/http';
import { FormsModule } from '@angular/forms';
import { BsModalRef, BsModalService } from 'ngx-bootstrap/modal';
import { Subject, catchError, debounceTime, map, of, switchMap } from 'rxjs';
import { AppConfig, SKIP_ERROR_TOAST } from '@cartesianui/platform-core';
import { DatetimeService, DateFormat } from '../../../services/datetime.service';
import { SearchFieldDescriptor } from '../../../models/types';
import { formatPrice } from '../../../helpers/currency.helpers';
import { SelectControlComponent } from '../select-control.component';
import { SelectableControlComponent } from '../selectable-control.component';
import { PickListColumn, PickListRequest, PickListSource } from './pick-list.types';
import { asDisplayRow, asLookupRow, lookupIncludes, readPath } from './pick-list.rows';
import { keepPageScroll } from './keep-page-scroll';

const PAGE_SIZE = 25;
const NO_PRICE = '—';
let nextId = 1;

interface PickRow {
  key: string;
  label: string;
  /** What the box receives: the same shape as a dropdown item. */
  item: any;
  under: string;
  cells: { text: string; out: boolean; end: boolean }[];
  /** Everything beside the name on one line, for a phone. */
  summary: string;
  added: boolean;
  current: boolean;
}

/** Opens the window for a box. Reached only through `import()`, so a page pays for it on the first click. */
export function openPickList(injector: Injector, request: PickListRequest): BsModalRef {
  return keepPageScroll(() => injector.get(BsModalService).show(PickListWindowComponent, {
    initialState: { request },
    class: 'modal-dialog-centered pick-list-dialog',
    ariaLabelledBy: `pick-list-${nextId}-title`,
    // The window draws its own scrim, closes itself on Escape, and does not animate: ngx-bootstrap has one
    // backdrop for all its modals and leaves Escape to an offcanvas underneath as well.
    animated: false,
    backdrop: false,
    keyboard: false
  }));
}

/**
 * The list behind a select box, in a window: search, filters, pages of 25, one or several picks.
 * Design: docs/tmp/agents/diana/2026-12-25-pick-list-window/SPEC.md. All of its look is in this file.
 *
 * A plain listbox rather than `app-datatable`: the search input drives the active row (`aria-activedescendant`)
 * and rows are options, which ngx-datatable's own row, focus and tick handling does not allow.
 */
@Component({
  selector: 'pick-list-window',
  standalone: true,
  imports: [FormsModule, SelectControlComponent, SelectableControlComponent],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <div class="modal-backdrop show pl-scrim" [class.pl-scrim--over]="overAnother" (click)="onScrim()"></div>

    <header class="pl-head">
      <h2 class="pl-title" [id]="id + '-title'">{{ title }}</h2>
      <button type="button" class="pl-icon-btn" aria-label="Close" (click)="close()"><i class="fa-solid fa-xmark" aria-hidden="true"></i></button>
    </header>

    @if (request.fixedLimits.length) {
      <div class="pl-limits">
        Already limited by this form:
        @for (limit of request.fixedLimits; track limit) {
          <span class="pl-limit"><i class="fa-solid fa-lock" aria-hidden="true"></i>{{ limit }}</span>
        }
      </div>
    }

    @if (request.lists; as lists) {
      <div class="pl-lists" role="group" [attr.aria-label]="listsLabel">
        @for (list of lists; track list.url) {
          <button type="button" [attr.aria-pressed]="list.url === request.url" (click)="showList(list)">{{ list.label }}</button>
        }
      </div>
    }

    <div class="pl-tools">
      <div class="pl-search">
        <i class="fa-solid fa-magnifying-glass" aria-hidden="true"></i>
        <input
          #searchInput
          type="text"
          role="combobox"
          aria-autocomplete="list"
          aria-expanded="true"
          autocomplete="off"
          [attr.aria-label]="'Search ' + plural"
          [attr.aria-controls]="id + '-list'"
          [attr.aria-activedescendant]="active() >= 0 ? id + '-row-' + active() : null"
          [placeholder]="'Search ' + plural + '…'"
          [ngModel]="query()"
          (ngModelChange)="onSearch($event)"
          (keydown)="onSearchKey($event)"
        />
        @if (query()) {
          <button type="button" class="pl-icon-btn pl-icon-btn--small" aria-label="Clear search" (click)="onSearch(''); searchInput.focus()">
            <i class="fa-solid fa-xmark" aria-hidden="true"></i>
          </button>
        }
      </div>
      @if (filters.length) {
        <button type="button" class="pl-btn-plain" aria-label="Filters" [attr.aria-expanded]="filtersOpen()" (click)="filtersOpen.set(!filtersOpen())">
          <i class="fa-solid fa-filter" aria-hidden="true"></i>
          <span class="pl-btn-text">Filters</span>
          @if (filterCount()) {
            <span class="pl-count">{{ filterCount() }}</span>
          }
        </button>
      }
    </div>

    @if (filtersOpen()) {
      <div class="pl-filters">
        @for (field of filters; track field.key) {
          <label class="pl-filter">
            <span>{{ field.label ?? field.key }}</span>
            @switch (field.type) {
              @case ('entity') {
                <selectable-control
                  [browse]="false"
                  [url]="field.url ?? null"
                  [optionField]="field.optionField ?? 'name'"
                  [optionKey]="field.optionKey ?? 'id'"
                  [ngModel]="filterValues()[field.key] ?? null"
                  (ngModelChange)="onFilter(field, $event)"
                ></selectable-control>
              }
              @case ('select') {
                <select-control
                  [options]="field.options ?? []"
                  optionKey="value"
                  [optionField]="field.optionField ?? 'name'"
                  [ngModel]="filterValues()[field.key] ?? null"
                  (ngModelChange)="onFilter(field, $event)"
                ></select-control>
              }
              @default {
                <input type="text" class="form-control" [ngModel]="filterValues()[field.key] ?? ''" (ngModelChange)="onFilter(field, $event)" />
              }
            }
          </label>
        }
        @if (filterCount()) {
          <button type="button" class="pl-btn-link-plain" (click)="clearFilters()">Clear filters</button>
        }
      </div>
    }

    @if (current(); as name) {
      <div class="pl-current">
        <span>Current:</span> <b>{{ name }}</b>
        @if (request.clearable) {
          <button type="button" class="pl-btn-link-plain" (click)="clearCurrent()">Clear</button>
        }
      </div>
    }

    @if (failure() === 'failed' && rows().length) {
      <div class="pl-banner" role="alert">
        <span>Couldn't refresh the list. Showing the last results.</span>
        <button type="button" class="pl-btn-plain" (click)="reload()">Try again</button>
      </div>
    }

    <div class="pl-list" [class.pl-list--stale]="loading() || failure()" [attr.aria-busy]="loading()">
      @if (failure() === 'denied') {
        <div class="pl-state" role="alert">
          <span class="pl-state-icon pl-state-icon--lock"><i class="fa-solid fa-lock" aria-hidden="true"></i></span>
          <b>You don't have access to the list of {{ plural }}</b>
          <span>Ask your admin for access. You can still type in the box if you know the name.</span>
          <button type="button" class="pl-btn-plain" (click)="reload()">Try again</button>
        </div>
      } @else if (rows().length) {
        @if (columns.length) {
          <div class="pl-row pl-row--head" aria-hidden="true" [style.--cols]="grid">
            @if (request.multi) {
              <div></div>
            }
            <div>{{ request.definition.nameLabel ?? 'Name' }}</div>
            @for (column of columns; track column.key) {
              <div [class.pl-end]="isNumber(column)">{{ column.label }}</div>
            }
          </div>
        }
        <div role="listbox" [id]="id + '-list'" [attr.aria-label]="title" [attr.aria-multiselectable]="request.multi">
          @for (row of rows(); track row.key; let i = $index) {
            <div
              class="pl-row"
              role="option"
              [id]="id + '-row-' + i"
              [style.--cols]="grid"
              [class.pl-row--active]="i === active()"
              [class.pl-row--chosen]="row.added || row.current || picks().has(row.key)"
              [class.pl-row--locked]="row.added"
              [attr.aria-selected]="row.added || row.current || picks().has(row.key)"
              [attr.aria-disabled]="row.added || null"
              (click)="choose(row)"
            >
              @if (request.multi) {
                <span class="pl-tick" [class.pl-tick--on]="row.added || picks().has(row.key)"><i class="fa-solid fa-check" aria-hidden="true"></i></span>
              }
              <div class="pl-name">
                <b
                  >{{ row.label }}
                  @if (row.added) {
                    <span class="pl-tag">{{ request.chosenTag ?? 'Added' }}</span>
                  }
                </b>
                @if (row.under) {
                  <small class="pl-under">{{ row.under }}</small>
                }
                @if (row.summary) {
                  <small class="pl-summary">{{ row.summary }}</small>
                }
              </div>
              @for (cell of row.cells; track $index) {
                <div class="pl-cell" [class.pl-end]="cell.end">
                  @if (cell.out) {
                    <span class="pl-tag pl-tag--out">{{ cell.text }}</span>
                  } @else {
                    {{ cell.text }}
                  }
                </div>
              }
              @if (!request.multi) {
                <span class="pl-mark">
                  @if (row.current) {
                    <i class="fa-solid fa-check" aria-hidden="true"></i>
                  }
                </span>
              }
            </div>
          }
        </div>
      } @else if (loading()) {
        <div role="status" [attr.aria-label]="'Loading ' + plural">
          @for (width of [62, 48, 70, 40, 56, 66]; track width) {
            <div class="pl-skeleton"><i [style.width.%]="width"></i></div>
          }
        </div>
      } @else if (failure()) {
        <div class="pl-state" role="alert">
          <span class="pl-state-icon pl-state-icon--error"><i class="fa-solid fa-xmark" aria-hidden="true"></i></span>
          <b>Couldn't load {{ plural }}</b>
          <span>The list didn't come back. Your form is unchanged.</span>
          <button type="button" class="pl-btn-plain pl-btn-plain--primary" (click)="reload()">Try again</button>
        </div>
      } @else if (query().trim() || filterCount()) {
        <div class="pl-state" role="status">
          <span class="pl-state-icon"><i class="fa-solid fa-magnifying-glass" aria-hidden="true"></i></span>
          <b>{{ query().trim() ? 'No ' + plural + ' match “' + query().trim() + '”' : 'No ' + plural + ' match these filters' }}</b>
          <span>Check the spelling, or search by part of the name.</span>
          <button type="button" class="pl-btn-plain" (click)="clearAll()">Clear search</button>
        </div>
      } @else {
        <div class="pl-state" role="status">
          <span class="pl-state-icon"><i class="fa-solid fa-list" aria-hidden="true"></i></span>
          <b>Nothing to choose from yet</b>
          <span>There are no {{ plural }} to pick for this field.</span>
        </div>
      }
    </div>

    @if (picks().size) {
      <div class="pl-tray">
        <span>{{ picks().size }} selected:</span>
        @for (pick of pickList(); track pick.key) {
          <span class="pl-chip">
            <span>{{ pick.label }}</span>
            <button type="button" [attr.aria-label]="'Remove ' + pick.label" (click)="unpick(pick.key)"><i class="fa-solid fa-xmark" aria-hidden="true"></i></button>
          </span>
        }
      </div>
    }

    @if (request.multi || total() > 0) {
      <footer class="pl-foot">
        @if (total() > 0) {
          <div class="pl-pager">
            <button type="button" aria-label="Previous page" [disabled]="loading() || shownPage() <= 1" (click)="goTo(shownPage() - 1)">
              <i class="fa-solid fa-chevron-left" aria-hidden="true"></i>
            </button>
            <span role="status">{{ from() }}–{{ to() }} of {{ total() }}</span>
            <button type="button" aria-label="Next page" [disabled]="loading() || to() >= total()" (click)="goTo(shownPage() + 1)">
              <i class="fa-solid fa-chevron-right" aria-hidden="true"></i>
            </button>
          </div>
        }
        <span class="pl-gap"></span>
        @if (request.multi) {
          <button type="button" class="pl-btn-plain" (click)="close()">Cancel</button>
          <button type="button" class="pl-btn-plain pl-btn-plain--primary" [disabled]="!picks().size" (click)="addSelected()">
            {{ request.confirmText?.(picks().size) ?? 'Add selected' + (picks().size ? ' (' + picks().size + ')' : '') }}
          </button>
        }
      </footer>
    }
  `,
  styles: [
    `
      /* The modal's own frame. Global by nature (ngx-bootstrap draws it), so held to this window's class. */
      ::ng-deep .modal-dialog.pick-list-dialog {
        max-width: min(880px, 94vw);
        margin-inline: auto;
      }
      ::ng-deep .modal-dialog.pick-list-dialog > .modal-content {
        padding: 0;
        overflow: hidden;
        background: var(--ct-surface);
        color: var(--ct-text);
        border: 1px solid var(--ct-border);
        border-radius: var(--ct-radius);
        box-shadow: var(--ct-card-shadow);
      }

      :host {
        display: flex;
        flex-direction: column;
        /* Fixed, so the window does not jump while the results change under the search. */
        height: 80vh;
        min-height: 0;
        font-size: 0.875rem;
      }
      /* Bootstrap's own backdrop look, behind the dialog and inside its layer, so it also covers a window below. */
      .pl-scrim {
        z-index: -1;
      }
      .pl-scrim.pl-scrim--over {
        opacity: 0.3;
      }

      button {
        font: inherit;
        cursor: pointer;
      }
      button:disabled {
        opacity: 0.5;
        cursor: not-allowed;
      }
      button:focus-visible {
        outline: 2px solid var(--ct-primary);
        outline-offset: 1px;
      }
      .pl-icon-btn {
        display: grid;
        place-items: center;
        width: 34px;
        height: 34px;
        border: 0;
        border-radius: var(--ct-radius-xs);
        background: transparent;
        color: var(--ct-text-muted);
      }
      .pl-icon-btn:hover {
        background: var(--ct-surface-3);
      }
      .pl-icon-btn--small {
        width: 26px;
        height: 26px;
      }
      .pl-btn-plain {
        display: inline-flex;
        align-items: center;
        gap: 6px;
        min-height: 40px;
        padding: 0 12px;
        white-space: nowrap;
        border: 1px solid var(--ct-border);
        border-radius: var(--ct-radius-xs);
        background: var(--ct-surface);
        color: var(--ct-text);
      }
      .pl-btn-plain:hover:not(:disabled) {
        background: var(--ct-surface-3);
      }
      .pl-btn-plain--primary,
      .pl-btn-plain--primary:hover:not(:disabled) {
        background: var(--ct-primary);
        border-color: var(--ct-primary);
        color: var(--ct-on-primary);
      }
      .pl-btn-plain--primary:hover:not(:disabled) {
        background: var(--ct-primary-hover);
      }
      .pl-btn-link-plain {
        border: 0;
        background: transparent;
        color: var(--ct-primary);
        text-decoration: underline;
      }

      .pl-head {
        display: flex;
        align-items: center;
        gap: 8px;
        padding: 14px 16px 8px;
      }
      .pl-title {
        flex: 1;
        margin: 0;
        font-size: 1rem;
        font-weight: 600;
      }
      .pl-limits {
        display: flex;
        flex-wrap: wrap;
        align-items: center;
        gap: 6px;
        padding: 0 16px 8px;
        color: var(--ct-text-muted);
        font-size: 0.8rem;
      }
      .pl-limit {
        display: inline-flex;
        align-items: center;
        gap: 4px;
        padding: 2px 8px;
        border-radius: var(--ct-radius-xs);
        background: var(--ct-surface-3);
      }

      .pl-lists {
        display: flex;
        gap: 6px;
        padding: 0 16px 10px;
      }
      .pl-lists button {
        min-height: 34px;
        padding: 0 14px;
        border: 1px solid var(--ct-border);
        border-radius: var(--ct-radius-xs);
        background: var(--ct-surface);
        color: var(--ct-text);
      }
      .pl-lists button[aria-pressed='true'] {
        border-color: var(--ct-primary);
        background: var(--ct-primary-soft);
        color: var(--ct-primary);
        font-weight: 600;
      }

      .pl-tools {
        display: flex;
        gap: 8px;
        padding: 0 16px 10px;
      }
      .pl-search {
        flex: 1;
        min-width: 0;
        display: flex;
        align-items: center;
        gap: 8px;
        min-height: 40px;
        padding: 0 10px;
        border: 1px solid var(--ct-border);
        border-radius: var(--ct-radius-xs);
        background: var(--ct-surface);
        color: var(--ct-text-faint);
      }
      .pl-search:focus-within {
        border-color: var(--ct-primary);
        box-shadow: 0 0 0 0.2rem var(--ct-ring);
      }
      .pl-search input {
        flex: 1;
        min-width: 0;
        border: 0;
        outline: 0;
        background: transparent;
        color: var(--ct-text);
        font: inherit;
      }
      .pl-search input::placeholder {
        color: var(--ct-text-faint);
      }
      .pl-count {
        min-width: 18px;
        padding: 0 6px;
        border-radius: var(--ct-pill);
        background: var(--ct-primary);
        color: var(--ct-on-primary);
        font-size: 0.7rem;
        text-align: center;
      }
      .pl-filters {
        display: flex;
        flex-wrap: wrap;
        align-items: end;
        gap: 10px;
        margin: 0 16px 10px;
        padding: 10px 12px;
        border: 1px solid var(--ct-border-soft);
        border-radius: var(--ct-radius-xs);
        background: var(--ct-surface-2);
      }
      .pl-filter {
        flex: 1 1 180px;
        min-width: 0;
        color: var(--ct-text-muted);
        font-size: 0.75rem;
      }
      .pl-current {
        display: flex;
        align-items: center;
        gap: 8px;
        margin: 0 16px 8px;
        padding: 6px 10px;
        border: 1px solid var(--ct-primary-border);
        border-radius: var(--ct-radius-xs);
        background: var(--ct-primary-soft);
      }
      .pl-current b {
        flex: 1;
        min-width: 0;
        overflow: hidden;
        text-overflow: ellipsis;
        white-space: nowrap;
      }
      .pl-banner {
        display: flex;
        align-items: center;
        justify-content: space-between;
        gap: 10px;
        margin: 0 16px 8px;
        padding: 8px 12px;
        border: 1px solid var(--ct-border);
        border-inline-start: 3px solid var(--ct-warning);
        border-radius: var(--ct-radius-xs);
        background: var(--ct-warning-soft);
      }

      .pl-list {
        flex: 1 1 auto;
        min-height: 220px;
        overflow: auto;
        scrollbar-gutter: stable;
        border-top: 1px solid var(--ct-border-soft);
      }
      .pl-list--stale [role='listbox'] {
        opacity: 0.6;
      }
      .pl-row {
        display: grid;
        grid-template-columns: var(--cols);
        align-items: center;
        gap: 12px;
        min-height: 48px;
        margin: 0;
        padding: 6px 16px;
        border-bottom: 1px solid var(--ct-border-soft);
        background: var(--ct-surface);
        cursor: pointer;
      }
      .pl-row--head {
        position: sticky;
        top: 0;
        z-index: 1;
        min-height: 34px;
        background: var(--ct-surface-2);
        color: var(--ct-text-muted);
        font-size: 0.72rem;
        letter-spacing: 0.04em;
        text-transform: uppercase;
        cursor: default;
      }
      .pl-row--chosen {
        background: var(--ct-primary-soft);
      }
      .pl-row:not(.pl-row--head):hover,
      .pl-row--active {
        background: var(--ct-surface-3);
      }
      .pl-row--active {
        outline: 2px solid var(--ct-primary);
        outline-offset: -2px;
      }
      .pl-row--locked {
        color: var(--ct-text-muted);
        cursor: default;
      }
      .pl-name {
        min-width: 0;
      }
      .pl-name b {
        display: block;
        font-weight: 600;
        overflow-wrap: anywhere;
      }
      .pl-name small {
        display: block;
        color: var(--ct-text-muted);
      }
      .pl-summary {
        display: none !important;
      }
      .pl-cell {
        min-width: 0;
        overflow-wrap: anywhere;
      }
      .pl-end {
        text-align: end;
        font-variant-numeric: tabular-nums;
      }
      .pl-mark {
        color: var(--ct-primary);
      }
      .pl-tick {
        display: grid;
        place-items: center;
        width: 18px;
        height: 18px;
        border: 1.6px solid var(--ct-text-faint);
        border-radius: 5px;
        color: transparent;
        font-size: 0.7rem;
      }
      .pl-tick--on {
        border-color: var(--ct-primary);
        background: var(--ct-primary);
        color: var(--ct-on-primary);
      }
      .pl-row--locked .pl-tick--on {
        opacity: 0.55;
      }
      .pl-tag {
        display: inline-block;
        padding: 0 6px;
        border-radius: var(--ct-pill);
        background: var(--ct-surface-3);
        color: var(--ct-text-muted);
        font-size: 0.7rem;
        font-weight: 400;
      }
      .pl-tag--out {
        background: var(--ct-danger-soft);
        color: var(--ct-danger);
      }
      /* The words end where the numbers and the heading end, not the pill around them. */
      .pl-end .pl-tag--out {
        margin-inline-end: -6px;
      }

      .pl-state {
        display: grid;
        place-content: center;
        justify-items: center;
        gap: 8px;
        min-height: 220px;
        padding: 36px 20px;
        color: var(--ct-text-muted);
        text-align: center;
      }
      .pl-state b {
        color: var(--ct-text);
      }
      .pl-state-icon {
        display: grid;
        place-items: center;
        width: 40px;
        height: 40px;
        border-radius: 50%;
        background: var(--ct-surface-3);
      }
      .pl-state-icon--error {
        background: var(--ct-danger-soft);
        color: var(--ct-danger);
      }
      .pl-state-icon--lock {
        background: var(--ct-warning-soft);
        color: var(--ct-warning);
      }
      .pl-skeleton {
        height: 48px;
        padding: 18px 16px;
        border-bottom: 1px solid var(--ct-border-soft);
      }
      .pl-skeleton i {
        display: block;
        height: 12px;
        border-radius: 6px;
        background: var(--ct-surface-3);
        animation: pick-list-pulse 1.4s ease-in-out infinite;
      }
      @keyframes pick-list-pulse {
        50% {
          opacity: 0.4;
        }
      }
      @media (prefers-reduced-motion: reduce) {
        .pl-skeleton i {
          animation: none;
        }
      }

      .pl-tray {
        display: flex;
        flex: none; /* it scrolls inside itself, so the column would otherwise squeeze it below one row */
        flex-wrap: wrap;
        align-items: center;
        gap: 6px;
        max-height: 96px;
        overflow: auto;
        padding: 8px 16px;
        border-top: 1px solid var(--ct-border);
        background: var(--ct-surface-2);
      }
      .pl-chip {
        display: inline-flex;
        align-items: center;
        gap: 4px;
        max-width: 100%;
        padding: 1px 4px 1px 8px;
        border: 1px solid var(--ct-border);
        border-radius: var(--ct-radius-xs);
        background: var(--ct-surface);
      }
      .pl-chip span {
        overflow: hidden;
        text-overflow: ellipsis;
        white-space: nowrap;
      }
      .pl-chip button {
        min-width: 24px;
        min-height: 24px;
        border: 0;
        background: transparent;
        color: inherit;
      }
      .pl-foot {
        display: flex;
        flex: none; /* its min-height would let the column squeeze a second row out of sight */
        flex-wrap: wrap;
        align-items: center;
        gap: 10px;
        min-height: 56px;
        padding: 8px 16px;
        border-top: 1px solid var(--ct-border);
      }
      .pl-gap {
        flex: 1;
      }
      .pl-pager {
        display: flex;
        align-items: center;
        gap: 6px;
        color: var(--ct-text-muted);
      }
      .pl-pager button {
        display: grid;
        place-items: center;
        width: 34px;
        height: 34px;
        border: 1px solid var(--ct-border);
        border-radius: var(--ct-radius-xs);
        background: var(--ct-surface);
        color: var(--ct-text);
      }

      /* Phone: a full-screen sheet, rows as two-line cards. */
      @media (max-width: 560px) {
        ::ng-deep .modal-dialog.pick-list-dialog {
          max-width: none;
          height: 100%;
          min-height: 100%;
          margin: 0;
        }
        ::ng-deep .modal-dialog.pick-list-dialog > .modal-content {
          height: 100%;
          border: 0;
          border-radius: 0;
        }
        :host {
          height: 100%;
        }
        .pl-row--head,
        .pl-cell,
        .pl-under {
          display: none !important;
        }
        .pl-summary {
          display: block !important;
        }
        .pl-row {
          grid-template-columns: minmax(0, 1fr) 22px;
          min-height: 60px;
        }
        .pl-row:has(.pl-tick) {
          grid-template-columns: 22px minmax(0, 1fr);
        }
        .pl-btn-text {
          display: none;
        }
        .pl-btn-plain,
        .pl-lists button,
        .pl-search {
          min-height: 44px;
        }
        .pl-icon-btn:not(.pl-icon-btn--small),
        .pl-pager button {
          width: 44px;
          height: 44px;
        }
        /* The pager on its own row, then the two buttons side by side; a long confirm text wraps inside its button. */
        .pl-pager {
          flex: 1 0 100%;
          justify-content: space-between;
        }
        .pl-gap {
          display: none;
        }
        .pl-foot > .pl-btn-plain {
          flex: 1 1 0;
          min-width: 0;
          justify-content: center;
          white-space: normal;
        }
      }
    `
  ]
})
export class PickListWindowComponent implements OnInit {
  /** Set through ngx-bootstrap's `initialState`, before the first check. */
  request!: PickListRequest;

  @ViewChild('searchInput', { static: true }) private searchInput!: ElementRef<HTMLInputElement>;
  @ViewChildren(SelectableControlComponent) private entityFilters!: QueryList<SelectableControlComponent>;

  private readonly host = inject<ElementRef<HTMLElement>>(ElementRef);
  private readonly destroyRef = inject(DestroyRef);
  private readonly modalRef = inject(BsModalRef);

  protected readonly id = `pick-list-${nextId++}`;
  protected plural = 'options';
  protected title = '';
  protected listsLabel = '';
  protected columns: PickListColumn[] = [];
  private underColumns: PickListColumn[] = [];
  protected filters: SearchFieldDescriptor[] = [];
  protected grid = '';
  /** Another window is already dimming the page, so this one's scrim is lighter. */
  protected overAnother = false;

  protected readonly query = signal('');
  protected readonly filtersOpen = signal(false);
  protected readonly filterValues = signal<Record<string, any>>({});
  protected readonly filterCount = computed(() => Object.keys(this.filterValues()).length);

  protected readonly rows = signal<PickRow[]>([]);
  protected readonly total = signal(0);
  protected readonly shownPage = signal(1);
  protected readonly loading = signal(true);
  protected readonly failure = signal<'failed' | 'denied' | null>(null);
  protected readonly active = signal(-1);
  protected readonly current = signal<string | null>(null);
  /** Ticked rows by key. Kept apart from the page shown, so they survive paging and searching. */
  protected readonly picks = signal<ReadonlyMap<string, PickRow>>(new Map());

  protected readonly pickList = computed(() => Array.from(this.picks().values()));

  protected readonly from = computed(() => (this.shownPage() - 1) * PAGE_SIZE + 1);
  protected readonly to = computed(() => Math.min(this.total(), this.shownPage() * PAGE_SIZE));

  private page = 1;
  private readonly load$ = new Subject<void>();
  private readonly typed$ = new Subject<void>();

  ngOnInit(): void {
    this.prepareList();
    this.current.set(this.request.current);

    this.load$
      .pipe(
        switchMap(() => {
          this.loading.set(true);
          this.active.set(-1);
          return this.fetch();
        }),
        takeUntilDestroyed(this.destroyRef)
      )
      .subscribe((result) => this.show(result));
    this.typed$.pipe(debounceTime(300), takeUntilDestroyed(this.destroyRef)).subscribe(() => this.goTo(1));
    this.load$.next();

    this.holdEscape();
    const own = this.host.nativeElement.closest('modal-container');
    this.overAnother = Array.from(document.querySelectorAll('modal-container, .modal.show, .offcanvas.show')).some((el) => el !== own);
    // After ngx-bootstrap has put the focus on its container.
    const timer = setTimeout(() => this.searchInput.nativeElement.focus());
    this.destroyRef.onDestroy(() => clearTimeout(timer));
  }

  /** Words, columns and filters of the list shown. */
  private prepareList(): void {
    const { definition, lists, multi, optionField } = this.request;
    this.plural = definition.plural ?? 'options';
    const singular = lists ? lists.map((l) => l.definition.singular ?? l.label).join(' or ') : definition.singular;
    this.title = this.request.title ?? (multi ? `Add ${this.plural}` : `Select ${singular ?? 'an option'}`);
    this.columns = (definition.columns ?? []).filter((c) => !c.underName);
    this.underColumns = (definition.columns ?? []).filter((c) => c.underName);
    // A filter on a column the form fixes would replace the form's own limit (one clause per column).
    const fixed = new Set([optionField, ...this.request.criteria('').wheres().map((w) => w.column)]);
    this.filters = (definition.filters ?? []).filter((f) => !f.hidden && !fixed.has(f.key));
    this.listsLabel = `Show ${(lists ?? []).map((l) => l.definition.plural ?? l.label).join(' or ')}`;
    const widths = this.columns.map((c) => c.width ?? '120px');
    this.grid = [...(multi ? ['22px'] : []), 'minmax(0, 1fr)', ...widths, ...(multi ? [] : ['22px'])].join(' ');
  }

  protected showList(list: PickListSource): void {
    if (list.url === this.request.url) return;
    const { label, ...own } = list;
    this.request = { ...this.request, ...own };
    this.prepareList();
    this.filterValues.set({});
    // A row of the other list must not be picked as one of this list, not even after a failed load.
    this.rows.set([]);
    this.total.set(0);
    this.failure.set(null);
    this.goTo(1);
    this.searchInput.nativeElement.focus();
  }

  // --- Loading ---

  private fetch() {
    const { criteria, definition, http, url, optionField } = this.request;
    const page = this.page;
    const request = criteria(this.query().trim());
    const columns = request.filters();
    const boxIncludes = lookupIncludes(request.relations().flatMap((r) => r.split(',')), columns);
    const windowIncludes = definition.include ?? [];

    // The box's request, as a normal page of the list: a lookup ignores paging and carries only the box's columns.
    request.output(null).filter([]);
    const includes = Array.from(new Set([...boxIncludes, ...windowIncludes]));
    request.relations.set(includes.length ? [includes.join(',')] : []);
    for (const field of this.filters) {
      const value = this.filterValues()[field.key];
      if (value !== undefined) request.where(field.key, field.operator ?? '=', value);
    }
    // The id settles equal names and dates, so no row shows on two pages or on none.
    if (definition.latestBy) request.orderByDesc(definition.latestBy).orderByDesc('createdAt').orderByDesc('id');
    else request.orderBy(definition.orderBy ?? optionField).orderBy('id');
    request.page(page).limit(PAGE_SIZE);

    return http
      .get<any>(`${AppConfig.remoteServiceBaseUrl}${url}`, {
        params: request.pairs() as Record<string, string>,
        context: new HttpContext().set(SKIP_ERROR_TOAST, true)
      })
      .pipe(
        map((response) => {
          const data: any[] = Array.isArray(response?.data) ? response.data : [];
          const total = Number(response?.meta?.pagination?.total ?? NaN);
          // Some lists are not paged by the server: they answer with everything.
          const paged = Number.isFinite(total);
          const raw = paged ? data : data.slice((page - 1) * PAGE_SIZE, page * PAGE_SIZE);
          const rows = raw.map((row) => this.toRow(row, columns, boxIncludes, windowIncludes)).filter((row): row is PickRow => !!row);
          return { page, rows, total: paged ? total : data.length };
        }),
        catchError((error) => of({ denied: (error?.status ?? error?.statusCode) === 403 }))
      );
  }

  private show(result: { page: number; rows: PickRow[]; total: number } | { denied: boolean }): void {
    this.loading.set(false);
    if ('denied' in result) {
      this.failure.set(result.denied ? 'denied' : 'failed');
      if (result.denied) {
        this.rows.set([]);
        this.total.set(0);
      }
      return;
    }
    this.failure.set(null);
    this.rows.set(result.rows);
    this.total.set(result.total);
    this.shownPage.set(result.page);
    this.host.nativeElement.querySelector('.pl-list')?.scrollTo?.({ top: 0 });
  }

  private toRow(raw: any, columns: string[], boxIncludes: string[], windowIncludes: string[]): PickRow | null {
    const { keyOf, labelOf, chosen, ignored, multi } = this.request;
    const item = asLookupRow(raw, columns, boxIncludes, windowIncludes);
    const key = String(keyOf(item));
    if (ignored.some((k) => String(k) === key)) return null;
    const shown = asDisplayRow(raw);
    const isChosen = chosen.some((k) => String(k) === key);
    const under = this.underColumns.map((c) => this.cell(c, shown).text).filter(Boolean).join(' · ');
    const cells = this.columns.map((c) => this.cell(c, shown));
    return {
      key,
      label: labelOf(item),
      item,
      under,
      cells,
      // A bare quantity needs its heading here: a phone shows no column header.
      summary: [under, ...cells.map((c, i) => (this.columns[i].format === 'stock' && !c.out && c.text ? `${this.columns[i].label} ${c.text}` : c.text))].filter((text) => text && text !== NO_PRICE).join(' · '),
      added: multi && isChosen,
      current: !multi && isChosen
    };
  }

  private cell(column: PickListColumn, row: any): PickRow['cells'][number] {
    const own = readPath(row, column.key);
    const value = own || !column.orKey ? own : readPath(row, column.orKey);
    const end = this.isNumber(column);
    if (value === null || value === '') return { text: column.format === 'money' ? NO_PRICE : '', out: false, end };
    switch (column.format) {
      case 'money':
        return { text: formatPrice(value), out: false, end };
      case 'date':
        return { text: String(DatetimeService.fromISO(value, DateFormat.SHORT) ?? ''), out: false, end };
      case 'stock': {
        const quantity = Number(value);
        return quantity > 0 ? { text: quantity.toLocaleString(), out: false, end } : { text: 'Out of stock', out: true, end };
      }
      default:
        return { text: String(value), out: false, end };
    }
  }

  protected isNumber(column: PickListColumn): boolean {
    return column.format === 'money' || column.format === 'stock';
  }

  protected reload(): void {
    this.load$.next();
  }

  protected goTo(page: number): void {
    this.page = page;
    this.load$.next();
  }

  // --- Search and filters ---

  protected onSearch(text: string): void {
    this.query.set(text);
    this.active.set(-1);
    this.typed$.next();
  }

  protected onFilter(field: SearchFieldDescriptor, value: any): void {
    const clean = typeof value === 'string' ? value.trim() : value;
    const { [field.key]: before, ...rest } = this.filterValues();
    const empty = clean === null || clean === undefined || clean === '';
    // Boxes report their empty start value too; that is no change.
    if (empty ? before === undefined : before === clean) return;
    this.filterValues.set(empty ? rest : { ...rest, [field.key]: clean });
    this.typed$.next();
  }

  protected clearFilters(): void {
    this.filterValues.set({});
    this.goTo(1);
  }

  protected clearAll(): void {
    this.query.set('');
    this.clearFilters();
    this.searchInput.nativeElement.focus();
  }

  protected onSearchKey(event: KeyboardEvent): void {
    const rows = this.rows();
    const row = rows[this.active()];
    if (event.key === 'ArrowDown' || event.key === 'ArrowUp') {
      event.preventDefault();
      if (!rows.length) return;
      const next = this.active() + (event.key === 'ArrowDown' ? 1 : -1);
      this.active.set(Math.max(0, Math.min(rows.length - 1, next)));
      this.host.nativeElement.querySelector(`#${this.id}-row-${this.active()}`)?.scrollIntoView({ block: 'nearest' });
    } else if (event.key === 'Enter') {
      event.preventDefault();
      if (row) this.choose(row);
    } else if (event.key === ' ' && row && this.request.multi) {
      event.preventDefault();
      this.choose(row);
    }
  }

  // --- Picking ---

  protected choose(row: PickRow): void {
    // Dimmed rows belong to the previous search while the next one is on its way.
    if (row.added || this.loading()) return;
    if (!this.request.multi) {
      this.request.pick([row.item]);
      this.close();
      return;
    }
    const picks = new Map(this.picks());
    if (!picks.delete(row.key)) picks.set(row.key, row);
    this.picks.set(picks);
  }

  protected unpick(key: string): void {
    const picks = new Map(this.picks());
    picks.delete(key);
    this.picks.set(picks);
    this.searchInput.nativeElement.focus();
  }

  protected addSelected(): void {
    if (!this.picks().size) return;
    this.request.pick(this.pickList().map((row) => row.item));
    this.close();
  }

  protected clearCurrent(): void {
    this.request.clear();
    this.current.set(null);
    this.rows.update((rows) => rows.map((row) => ({ ...row, current: false })));
    const lists = this.request.lists?.map((list) => ({ ...list, chosen: [] }));
    this.request = { ...this.request, chosen: [], lists };
    this.searchInput.nativeElement.focus();
  }

  // --- Closing ---

  protected close(): void {
    this.modalRef.hide();
  }

  /** Ticks are easy to lose, so only a window without any closes on a click outside. */
  protected onScrim(): void {
    if (!this.picks().size) this.close();
  }

  /**
   * Escape is taken before anyone else hears it: an offcanvas or a modal below listens on the document too and
   * would close along with this window. An open filter dropdown is the top-most thing and closes first.
   */
  private holdEscape(): void {
    const onKey = (event: KeyboardEvent) => {
      if (event.key !== 'Escape') return;
      const windows = document.querySelectorAll('modal-container');
      const top = windows[windows.length - 1];
      if (top && !top.contains(this.host.nativeElement)) return;
      event.preventDefault();
      event.stopImmediatePropagation();
      if (this.host.nativeElement.querySelector('typeahead-container')) this.entityFilters.forEach((box) => box.closeDropdown());
      else this.close();
    };
    document.addEventListener('keydown', onKey, true);
    this.destroyRef.onDestroy(() => document.removeEventListener('keydown', onKey, true));
  }
}
