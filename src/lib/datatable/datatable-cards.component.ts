import { ChangeDetectionStrategy, Component, EventEmitter, Input, Output, TemplateRef } from '@angular/core';
import { CommonModule } from '@angular/common';
import { FormsModule } from '@angular/forms';
import { FieldDescriptor } from '../models/types';

/**
 * What a list row shows as a card on a phone. Each part is a field descriptor, formatted like a table cell;
 * its label is read out by screen readers and names it in the sort list (`opt.sortable: false` leaves it out).
 */
export type DatatableCards = {
  /** Line 1, left: the document number. Opens the row, like a link cell. */
  title: FieldDescriptor;
  /** Line 1, right. */
  status?: FieldDescriptor;
  /** Line 2, left. Wraps, never cut. */
  name?: FieldDescriptor;
  /** Line 2, right. */
  amount?: FieldDescriptor;
  /** Line 3, small. */
  facts?: FieldDescriptor[];
};

/** The phone layout of `<app-datatable>`, which shows it when its `cards` input is set. Not used on its own. */
@Component({
  selector: 'app-datatable-cards',
  templateUrl: 'datatable-cards.component.html',
  changeDetection: ChangeDetectionStrategy.OnPush,
  standalone: true,
  imports: [CommonModule, FormsModule]
})
export class DatatableCardsComponent {
  @Input() cards: DatatableCards;
  @Input() rows: any[] = [];
  @Input() count: number | null | undefined;
  /** Zero-based, as in the table. */
  @Input() offset = 0;
  @Input() limit = 30;
  @Input() selected: any[] = [];
  @Input() selectable = true;
  @Input() emptyMessage = '';
  @Input() detailTemplate: TemplateRef<any> | null = null;
  @Input() detailToggle = true;

  @Output() selectChange = new EventEmitter<{ selected: any[] }>();
  @Output() pageChange = new EventEmitter<{ offset: number }>();
  @Output() sortChange = new EventEmitter<any>();
  @Output() editClick = new EventEmitter<any>();

  protected sortKey = '';
  protected sortDescending = false;

  private expanded = new Set<any>();

  /** No answer yet: neither the empty text nor a total is known. */
  protected get unanswered(): boolean {
    return (this.count === null || this.count === undefined) && !this.rows?.length;
  }

  protected get total(): number {
    return this.count ?? this.rows?.length ?? 0;
  }

  protected get pages(): number {
    return Math.max(Math.ceil(this.total / (this.limit || 30)), 1);
  }

  protected get sortFields(): FieldDescriptor[] {
    const { title, name, status, amount, facts } = this.cards;
    return [title, name, status, amount, ...(facts ?? [])].filter((field) => field && field.opt?.sortable !== false);
  }

  /** Sorts the rows of this page, as the table's column headers do. */
  protected get sortedRows(): any[] {
    if (!this.sortKey) return this.rows ?? [];
    const direction = this.sortDescending ? -1 : 1;
    return [...(this.rows ?? [])].sort((a, b) => direction * compare(a.getValue(this.sortKey), b.getValue(this.sortKey)));
  }

  protected get allSelected(): boolean {
    return !!this.rows?.length && this.rows.every((row) => this.isSelected(row));
  }

  protected isSelected(row: any): boolean {
    return !!this.selected?.includes(row);
  }

  protected toggleSelected(row: any): void {
    const selected = this.isSelected(row) ? this.selected.filter((r) => r !== row) : [...(this.selected ?? []), row];
    this.selectChange.emit({ selected });
  }

  protected toggleAll(): void {
    this.selectChange.emit({ selected: this.allSelected ? [] : [...this.rows] });
  }

  protected onSort(): void {
    const field = this.sortFields.find((f) => f.key === this.sortKey);
    const dir = this.sortDescending ? 'desc' : 'asc';
    this.sortChange.emit({
      sorts: field ? [{ prop: field.key, dir }] : [],
      column: { prop: field?.key, name: field?.label },
      newValue: field ? dir : undefined
    });
  }

  protected isExpanded(row: any): boolean {
    return this.expanded.has(row);
  }

  toggleExpandRow(row: any): void {
    if (!this.expanded.delete(row)) this.expanded.add(row);
  }
}

/** Numbers as numbers, the rest as text without case; blanks first. */
function compare(a: any, b: any): number {
  const [x, y] = [a ?? '', b ?? ''];
  const numbers = [x, y].every((v) => v !== '' && Number.isFinite(Number(v)));
  return numbers ? Number(x) - Number(y) : String(x).localeCompare(String(y), undefined, { sensitivity: 'base' });
}
