import { ComponentFixture, TestBed } from '@angular/core/testing';
import { AppDatatableComponent, BaseModel, DatatableCards } from '@cartesianui/platform-common';

/** `app-datatable` with `cards`: a phone shows cards, any wider screen the table. */
describe('app-datatable cards', () => {
  const cards: DatatableCards = {
    title: { key: 'number', label: 'SO#' },
    status: { key: 'status', label: 'Status', opt: { formatter: { displayAs: 'badge', valueMap: { draft: { label: 'Draft', color: 'secondary' } } } } },
    name: { key: 'customer.name', label: 'Customer' },
    amount: { key: 'amount', label: 'Amount' },
    facts: [{ key: 'day', label: 'Order Date', opt: { sortable: false } }]
  };

  class Row extends BaseModel {}
  const row = (number: string, amount: any, name: string | null = 'Corner Shop'): any =>
    new Row({ id: number, number, amount, status: 'draft', day: 'Dec 24, 2026', customer: { name } });

  let phone: boolean;
  let resized: (() => void) | undefined;
  let fixture: ComponentFixture<AppDatatableComponent>;

  const el = (): HTMLElement => fixture.nativeElement;
  const items = (): string[] => Array.from(el().querySelectorAll('li')).map((li) => li.textContent.replace(/\s+/g, ' ').trim());
  const set = (inputs: Record<string, unknown>): void => {
    Object.entries(inputs).forEach(([key, value]) => fixture.componentRef.setInput(key, value));
    fixture.detectChanges();
  };
  const show = (inputs: Record<string, unknown>): void => {
    fixture = TestBed.createComponent(AppDatatableComponent);
    set({ rows: [row('SO-1', '90.00'), row('SO-2', '1000.00')], count: 2, cards, ...inputs });
  };
  const click = (selector: string): void => {
    el().querySelector<HTMLElement>(selector).click();
    fixture.detectChanges();
  };
  const sortBy = (key: string): void => {
    const select = el().querySelector('select');
    select.value = key;
    select.dispatchEvent(new Event('change'));
    fixture.detectChanges();
  };

  beforeEach(() => {
    phone = true;
    resized = undefined;
    spyOn(window, 'matchMedia').and.callFake(
      () =>
        ({
          get matches() { return phone; },
          addEventListener: (_: string, listener: () => void) => (resized = listener),
          removeEventListener: () => (resized = undefined)
        }) as any
    );
  });

  it('shows every field of a row with its label, and no table', () => {
    show({});
    expect(el().querySelector('ngx-datatable')).toBeNull();
    expect(items()[0]).toBe('Select SO-1SO-1Status: DraftCustomer: Corner ShopAmount: 90.00Order Date: Dec 24, 2026');
  });

  it('keeps the table for a list that did not ask for cards, and on a wider screen', () => {
    show({ cards: null });
    expect(el().querySelector('ngx-datatable')).not.toBeNull();
    phone = false;
    show({});
    expect(el().querySelector('ngx-datatable')).not.toBeNull();
    expect(el().querySelector('app-datatable-cards')).toBeNull();
  });

  it('opens the row from its number', () => {
    show({});
    let opened: any;
    fixture.componentInstance.editClick.subscribe((r) => (opened = r));
    click('li button');
    expect(opened.id).toBe('SO-1');
  });

  it('selects one row, all rows and none, as the table does', () => {
    show({});
    let ids: string[] = [];
    fixture.componentInstance.selectChange.subscribe(({ selected }) => {
      ids = selected.map((r: any) => r.id);
      set({ selected });
    });
    click('li input');
    expect(ids).toEqual(['SO-1']);
    expect(el().querySelector('.datatable-footer').textContent).toMatch(/1 selected \/\s+2 total/);
    click('input');
    expect(ids).toEqual(['SO-1', 'SO-2']);
    click('input');
    expect(ids).toEqual([]);
  });

  it('sorts the page, amounts as numbers, and offers no field that opted out', () => {
    show({ rows: [row('SO-1', '1000.00'), row('SO-2', '90.00'), row('SO-3', null)] });
    const order = (): string[] => items().map((text) => text.match(/SO-\d/)[0]);
    expect(Array.from(el().querySelectorAll('option')).map((o) => o.value)).toEqual(['', 'number', 'customer.name', 'status', 'amount']);
    sortBy('amount');
    expect(order()).toEqual(['SO-3', 'SO-2', 'SO-1']);
    click('[aria-label^="Ascending"]');
    expect(order()).toEqual(['SO-1', 'SO-2', 'SO-3']);
    sortBy('');
    expect(order()).toEqual(['SO-1', 'SO-2', 'SO-3']);
  });

  it('pages from the page the server answered with', () => {
    show({ count: 65, limit: 30, currentPage: 2 });
    const pages: number[] = [];
    fixture.componentInstance.pageChange.subscribe(({ offset }) => pages.push(offset));
    expect(el().querySelector('nav').textContent).toContain('Page 2 of 3');
    click('[aria-label="Previous page"]');
    click('[aria-label="Next page"]');
    expect(pages).toEqual([0, 2]);
  });

  it('says it is empty only once an answer arrived', () => {
    show({ rows: [], count: undefined });
    expect(el().textContent.trim()).toBe('');
    set({ count: 0 });
    expect(el().textContent).toContain('No records found');
    expect(el().textContent).toContain('0 total');
  });

  it('turns into the table, on the same page, when the phone is turned sideways', async () => {
    show({ count: 65, limit: 30, currentPage: 3 });
    const pages: number[] = [];
    fixture.componentInstance.pageChange.subscribe(({ offset }) => pages.push(offset));
    phone = false;
    resized();
    fixture.detectChanges();
    expect(el().querySelector('app-datatable-cards')).toBeNull();
    // ngx-datatable measures itself one frame after it appears
    await new Promise((frame) => requestAnimationFrame(frame));
    expect(fixture.componentInstance.table.offset).toBe(2);
    expect(pages).toEqual([]);
    fixture.destroy();
    expect(resized).toBeUndefined();
  });
});
