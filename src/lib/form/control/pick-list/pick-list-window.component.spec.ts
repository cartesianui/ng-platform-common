import { HttpClientModule, provideHttpClient } from '@angular/common/http';
import { HttpTestingController, TestRequest, provideHttpClientTesting } from '@angular/common/http/testing';
import { ApplicationRef, Component, ViewChild, provideZonelessChangeDetection } from '@angular/core';
import { ComponentFixture, TestBed } from '@angular/core/testing';
import { FormControl, FormsModule, ReactiveFormsModule, Validators } from '@angular/forms';
import { NoopAnimationsModule } from '@angular/platform-browser/animations';
import { ModalModule } from 'ngx-bootstrap/modal';
import { AppConfig, KeyFormats } from '@cartesianui/platform-core';
import { PartySelectControlComponent, PartySelection } from '../party-select-control.component';
import { SelectableControlComponent } from '../selectable-control.component';
import { asLookupRow } from './pick-list.rows';

@Component({
  standalone: true,
  imports: [ReactiveFormsModule, FormsModule, SelectableControlComponent],
  template: `<selectable-control
    [url]="url"
    [options]="options"
    [multi]="multi"
    [readonly]="readonly"
    [browse]="browse"
    [include]="include"
    [lookupFields]="lookupFields"
    [searchFields]="searchFields"
    [searchParams]="searchParams"
    [ignoreOptions]="ignoreOptions"
    [formControl]="control"
    (valueChange)="log.push(['value', $event])"
    (entityChange)="log.push(['entity', $event])"
  ></selectable-control>`
})
class HostComponent {
  @ViewChild(SelectableControlComponent) box!: SelectableControlComponent<any>;
  url: string | null = '/product-skus?active_products_only=1';
  options: any[] | null = null;
  multi = false;
  readonly = false;
  browse = true;
  include: string[] | null = ['price', 'stock'];
  lookupFields: string[] | null = ['price', 'stock', 'taxRate'];
  searchFields: string[] | null = null;
  searchParams: Record<string, any> | null = null;
  ignoreOptions: any[] = [];
  control = new FormControl<any>(null);
  log: [string, any][] = [];
}

@Component({
  standalone: true,
  imports: [PartySelectControlComponent],
  template: `<party-select-control [partyType]="party?.type" [partyId]="party?.id" (selected)="party = $event"></party-select-control>`
})
class PartyHostComponent {
  party: PartySelection | null = null;
}

/** A row of the normal product listing, as the API sends it. */
const row = (n: number) => ({
  id: `id-${n}`,
  name: `Product ${n}`,
  barcode: `BC-${n}`,
  tax_rate: 17,
  company_name: 'Sample Maker',
  price: { data: { id: `price-${n}`, price: 10 * n } },
  stock: { data: { total_quantity: n } },
  product: { data: { id: `p-${n}`, category: { data: { id: 'c-1', name: 'Sample category' } } } }
});
/** The same record from `output=lookup`, after the box has converted its keys. */
const lookup = (n: number) => ({
  id: `id-${n}`,
  name: `Product ${n}`,
  price: { id: `price-${n}`, price: 10 * n },
  stock: { totalQuantity: n },
  taxRate: 17
});
const page = (rows: any[], total = rows.length) => ({ data: rows, meta: { pagination: { total } } });

/** The regional settings every app loads before its first page; prices and dates in the window read them. */
let regionalBefore: any;
beforeEach(() => {
  regionalBefore = (globalThis as any).cartesian;
  (globalThis as any).cartesian = { ...regionalBefore, regional: { locale: 'en-PK', currency: 'PKR', timeZone: 'Asia/Karachi' } };
});
afterEach(() => ((globalThis as any).cartesian = regionalBefore));

describe('the pick-list window of a select box', () => {
  let fixture: ComponentFixture<HostComponent>;
  let host: HostComponent;
  let http: HttpTestingController;
  const formats = { api: AppConfig.keysFormatAPI, app: AppConfig.keysFormatAPP };

  beforeEach(() => {
    AppConfig.keysFormatAPI = KeyFormats.SNAKE;
    AppConfig.keysFormatAPP = KeyFormats.CAMEL;
    TestBed.configureTestingModule({
      // As every app does in its main.ts: ngx-bootstrap's modal service cannot be built from the platform injector alone.
      imports: [HostComponent, NoopAnimationsModule, ModalModule.forRoot()],
      providers: [provideZonelessChangeDetection(), provideHttpClient(), provideHttpClientTesting()]
    });
    // The control imports HttpClientModule itself, which would bring a real client past the test one.
    TestBed.overrideComponent(SelectableControlComponent, { remove: { imports: [HttpClientModule] } });
    http = TestBed.inject(HttpTestingController);
  });

  afterEach(async () => {
    fixture?.destroy();
    await until(() => !win(), 'the window to go with its box');
    AppConfig.keysFormatAPI = formats.api;
    AppConfig.keysFormatAPP = formats.app;
  });

  const pause = (ms = 0) => new Promise((done) => setTimeout(done, ms));
  async function until(ready: () => unknown, what: string): Promise<void> {
    for (let i = 0; i < 200; i++) {
      if (ready()) return;
      await pause(10);
    }
    throw new Error(`Waited in vain for ${what}`);
  }
  const win = () => document.querySelector<HTMLElement>('pick-list-window');
  const icon = () => fixture.nativeElement.querySelector('.browse-btn') as HTMLButtonElement | null;
  const input = () => win()!.querySelector<HTMLInputElement>('[role=combobox]')!;
  const options = () => Array.from(win()!.querySelectorAll<HTMLElement>('[role=option]'));
  const button = (text: string) => Array.from(win()!.querySelectorAll('button')).find((b) => (b.getAttribute('aria-label') ?? b.textContent!).trim().startsWith(text))!;
  const key = (target: Element, name: string) => target.dispatchEvent(new KeyboardEvent('keydown', { key: name, bubbles: true, cancelable: true }));

  async function create(setup: Partial<HostComponent> = {}): Promise<void> {
    fixture = TestBed.createComponent(HostComponent);
    host = fixture.componentInstance;
    Object.assign(host, setup);
    fixture.detectChanges();
    await pause(5);
    fixture.detectChanges();
  }

  async function nextRequest(): Promise<TestRequest> {
    let found: TestRequest[] = [];
    await until(() => (found = http.match((r) => !r.url.includes('/id-'))).length, 'a list request');
    expect(found.length).toBe(1);
    return found[0];
  }

  async function settle(): Promise<void> {
    await pause(5);
    fixture.detectChanges();
    TestBed.inject(ApplicationRef).tick();
    await pause(5);
  }

  async function answer(body: any): Promise<TestRequest> {
    const request = await nextRequest();
    request.flush(body);
    await settle();
    return request;
  }

  async function open(): Promise<void> {
    icon()!.click();
    await until(win, 'the window');
  }

  async function search(text: string): Promise<void> {
    input().value = text;
    input().dispatchEvent(new Event('input', { bubbles: true }));
    await settle();
  }

  describe('the icon', () => {
    it('is there for a box fed by the API, with a name', async () => {
      await create();
      expect(icon()!.getAttribute('aria-label')).toBe('Browse products');
    });

    it('is not there for a fixed list, a read-only box, or when turned off', async () => {
      await create({ url: null, options: [{ id: 1, name: 'One' }] });
      expect(icon()).toBeNull();
      fixture.destroy();
      await create({ readonly: true });
      expect(icon()).toBeNull();
      fixture.destroy();
      await create({ browse: false });
      expect(icon()).toBeNull();
    });

    it('is gone while the box is disabled, also by a fieldset around it, and back after', async () => {
      const shown = () => getComputedStyle(icon()!).display !== 'none';
      const room = () => (fixture.nativeElement.querySelector('.lookup-input-wrapper') as HTMLElement).style.paddingInlineEnd;
      const control = new FormControl<any>(null);
      control.disable();
      await create({ control });
      fixture.detectChanges();
      expect(shown()).toBeFalse();
      expect(room()).toBe('');

      control.enable();
      fixture.detectChanges();
      await pause(5);
      fixture.detectChanges();
      expect(shown()).toBeTrue();
      expect(room()).not.toBe('');

      const around = document.createElement('fieldset');
      around.disabled = true;
      fixture.nativeElement.replaceWith(around);
      around.append(fixture.nativeElement);
      expect(shown()).toBeFalse();
      around.replaceWith(fixture.nativeElement);
    });

    it('is small in a low box, and leaves a narrow box to its text', async () => {
      await create();
      const box = fixture.nativeElement.querySelector('.lookup-input-wrapper') as HTMLElement;
      box.style.boxSizing = 'border-box';
      const resize = async (width: number, height: number) => {
        box.style.setProperty('width', `${width}px`, 'important');
        box.style.setProperty('min-height', '0', 'important');
        box.style.setProperty('height', `${height}px`, 'important');
        await pause(60);
        fixture.detectChanges();
      };
      await resize(300, 44);
      expect(icon()!.classList).not.toContain('browse-btn--small');
      expect(box.style.paddingInlineEnd).toBe('38px');
      await resize(300, 32);
      expect(icon()!.offsetWidth).toBe(28);
      await resize(95, 44);
      expect(icon()).toBeNull();
      expect(box.style.paddingInlineEnd).toBe('');
      await resize(300, 44);
      expect(icon()).not.toBeNull();
    });

    it('keeps the text of a short box clear of it', async () => {
      await create();
      const box = fixture.nativeElement.querySelector('.lookup-input-wrapper') as HTMLElement;
      // The shortest box that has the icon, with the layout the theme gives it
      box.style.cssText += ';display: flex; box-sizing: border-box; width: 120px; padding-inline-start: 12px;';
      await pause(60);
      fixture.detectChanges();
      expect(box.querySelector('input')!.getBoundingClientRect().right).toBeLessThanOrEqual(icon()!.getBoundingClientRect().left);
    });

    it('does not take the focus from the input on press', async () => {
      await create();
      const press = new MouseEvent('mousedown', { bubbles: true, cancelable: true });
      icon()!.dispatchEvent(press);
      expect(press.defaultPrevented).toBeTrue();
    });
  });

  it('asks for what the box asks for, as one page of the list', async () => {
    await create({ searchParams: { companyName: 'Sample Maker' } });
    await open();
    await answer(page([row(1)]));
    await search('prod');
    const { request } = await answer(page([row(1)]));

    const box = (host.box as any).buildPickerCriteria('prod').pairs();
    for (const name of ['search', 'searchFields', 'searchJoin']) expect(request.params.get(name)).toBe(String(box[name]));
    expect(request.url).toContain('/product-skus?active_products_only=1');
    expect(request.params.has('output')).toBeFalse();
    expect(request.params.has('filter')).toBeFalse();
    expect(request.params.get('limit')).toBe('25');
    expect(request.params.get('page')).toBe('1');
    expect(request.params.get('include')).toBe('price,stock,product.category');
  });

  it('leaves out ignored options, and offers no filter that could undo or widen the form’s own limits', async () => {
    await create({ ignoreOptions: [{ id: 'id-1' }], searchParams: { 'product.categoryId': 'c-1' } });
    await open();
    await answer(page([row(1), row(2)]));
    expect(options().map((o) => o.querySelector('b')!.textContent!.trim())).toEqual(['Product 2']);
    button('Filters').click();
    await settle();
    expect(Array.from(win()!.querySelectorAll('.pl-filter > span')).map((s) => s.textContent)).toEqual(['Barcode']);
    fixture.destroy();
    await until(() => !win(), 'the window to go');

    await create({ searchFields: ['name', 'barcode'] });
    await open();
    await answer(page([row(1)]));
    expect(button('Filters')).toBeUndefined();
  });

  it('shows the plain stock, and says when there is none', async () => {
    await create();
    await open();
    await answer(page([row(3), { ...row(4), stock: { data: { total_quantity: 0 } } }]));
    expect(options().map((o) => Array.from(o.querySelectorAll('.pl-cell')).pop()!.textContent!.trim())).toEqual(['3', 'Out of stock']);
    expect(win()!.querySelectorAll('.pl-tag--out').length).toBe(1);
  });

  it('shows a dash for a missing price', async () => {
    await create();
    await open();
    await answer(page([{ ...row(1), price: null }]));
    expect(Array.from(options()[0].querySelectorAll('.pl-cell')).map((c) => c.textContent!.trim())).toEqual(['Sample category', '—', '1']);
    expect(options()[0].querySelector('.pl-summary')!.textContent).not.toContain('—');
  });

  it('tells documents apart by customer, date and total, a walk-in by the name typed on the order', async () => {
    await create({ url: '/sales-orders', include: null, lookupFields: null });
    await open();
    const order = (n: number, typed: string | null, customer: any) => ({
      id: `id-${n}`,
      name: `SO-${n}`,
      customer_name: typed,
      ordered_at: '2026-12-05',
      grand_total: '1250.50',
      customer
    });
    const request = await answer(page([order(1, null, { data: { id: 'c-1', name: 'Sample Shop' } }), order(2, 'Typed Name', null)]));
    expect(request.request.params.get('include')).toBe('customer');
    expect(request.request.params.get('orderBy')).toBe('ordered_at;created_at;id');
    expect(request.request.params.get('sortedBy')).toBe('desc;desc;desc');
    const cells = options().map((o) => Array.from(o.querySelectorAll('.pl-cell')).map((c) => c.textContent!.trim()));
    expect(cells.map((c) => c[0])).toEqual(['Sample Shop', 'Typed Name']);
    expect(cells[0][1]).toContain('2026');
    expect(cells[0][2]).toContain('1,250.50');

    options()[0].click();
    await settle();
    // The form still gets what a dropdown pick gives: nothing of the window's own columns.
    expect(host.log.filter(([kind]) => kind === 'entity').pop()![1]).toEqual({ id: 'id-1', name: 'SO-1' });
  });

  it('narrows by a filter', async () => {
    await create();
    await open();
    await answer(page([row(1)]));
    button('Filters').click();
    await settle();
    const barcode = win()!.querySelector<HTMLInputElement>('.pl-filter > input')!;
    barcode.value = 'BC';
    barcode.dispatchEvent(new Event('input', { bubbles: true }));
    const { request } = await answer(page([row(1)]));
    expect(request.params.get('search')).toBe('barcode:BC');
    expect(request.params.get('searchFields')).toBe('barcode:like');
  });

  it('gives the form exactly what a dropdown pick gives', async () => {
    // The dropdown: ngx-bootstrap writes the label, then reports the item.
    await create();
    host.box.items.set([lookup(2)]);
    host.box.searchControl.setValue('Product 2');
    host.box.onSelect(lookup(2));
    await settle();
    const dropdown = { log: host.log, value: host.control.value, dirty: host.control.dirty, text: host.box.searchControl.value };
    expect(dropdown.log.length).toBeGreaterThan(0);
    fixture.destroy();

    await create();
    await open();
    await answer(page([row(1), row(2)]));
    options()[1].click();
    await until(() => !win(), 'the window to close');
    await settle();
    expect({ log: host.log, value: host.control.value, dirty: host.control.dirty, text: host.box.searchControl.value }).toEqual(dropdown);
    expect(document.activeElement).toBe(icon());
  });

  it('picks with the arrow keys and Enter from the search box', async () => {
    await create();
    await open();
    await answer(page([row(1), row(2)]));
    key(input(), 'ArrowDown');
    key(input(), 'ArrowDown');
    await settle();
    expect(input().getAttribute('aria-activedescendant')).toBe(options()[1].id);
    key(input(), 'Enter');
    await until(() => !win(), 'the window to close');
    await settle();
    expect(host.control.value).toBe('id-2');
  });

  it('shows the current value, and clears it unless the field is required', async () => {
    await create();
    host.box.items.set([lookup(1)]);
    host.box.onSelect(lookup(1));
    await settle();
    await open();
    await answer(page([row(1), row(2)]));
    expect(options().map((o) => o.getAttribute('aria-selected'))).toEqual(['true', 'false']);
    expect(win()!.querySelector('.pl-current')!.textContent).toContain('Product 1');
    button('Clear').click();
    await settle();
    expect(host.control.value).toBeNull();
    fixture.destroy();
    await until(() => !win(), 'the window to go');

    await create({ control: new FormControl<any>(null, Validators.required) });
    host.box.items.set([lookup(1)]);
    host.box.onSelect(lookup(1));
    await settle();
    await open();
    await answer(page([row(1)]));
    expect(button('Clear')).toBeUndefined();
  });

  it('keeps ticks across pages and searches, and adds them once to what the box holds', async () => {
    await create({ multi: true });
    host.box.items.set([lookup(1)]);
    host.box.onSelect(lookup(1));
    await settle();
    host.log = [];

    await open();
    await answer(page([row(1), row(2)], 30));
    expect(options()[0].getAttribute('aria-disabled')).toBe('true');
    options()[0].click();
    options()[1].click();
    await settle();

    button('Next page').click();
    const second = await answer(page([row(26)], 30));
    expect(second.request.params.get('page')).toBe('2');
    options()[0].click();
    await settle();

    await search('Product 2');
    const found = await answer(page([row(2), row(3)]));
    expect(found.request.params.get('page')).toBe('1');
    expect(options().map((o) => o.getAttribute('aria-selected'))).toEqual(['true', 'false']);
    options()[1].click();
    await settle();

    expect(button('Add selected').textContent!.trim()).toBe('Add selected (3)');
    button('Add selected').click();
    await until(() => !win(), 'the window to close');
    await settle();
    const keys = ['id-1', 'id-2', 'id-26', 'id-3'];
    expect(host.control.value).toEqual(keys);
    expect(host.log).toEqual([
      ['value', keys],
      ['entity', [lookup(1), lookup(2), lookup(26), lookup(3)]]
    ]);
  });

  it('says that a load failed, and tries again', async () => {
    await create();
    await open();
    (await nextRequest()).flush({ message: 'boom' }, { status: 500, statusText: 'Server Error' });
    await settle();
    expect(win()!.querySelector('[role=alert]')!.textContent).toContain("Couldn't load products");
    expect(win()!.textContent).not.toContain('boom');
    button('Try again').click();
    await answer(page([row(1)]));
    expect(options().length).toBe(1);
    expect(win()!.querySelector('[role=alert]')).toBeNull();

    // With rows on screen a failed refresh keeps them.
    await search('x');
    (await nextRequest()).error(new ProgressEvent('error'));
    await settle();
    expect(win()!.querySelector('[role=alert]')!.textContent).toContain('Showing the last results');
    expect(options().length).toBe(1);
  });

  describe('what the list area says', () => {
    /** Its lines, one per element; the icon has no text. */
    const state = () => Array.from(win()!.querySelector('.pl-state')!.children, (line) => line.textContent!.trim()).filter(Boolean).join(' ');
    const footer = () => win()!.querySelector('.pl-foot');

    it('while the first rows are on their way', async () => {
      await create();
      await open();
      const request = await nextRequest();
      await settle();
      expect(win()!.querySelector('.pl-list')!.getAttribute('aria-busy')).toBe('true');
      expect(win()!.querySelector('.pl-list [role=status]')!.getAttribute('aria-label')).toBe('Loading products');
      expect(win()!.querySelectorAll('.pl-skeleton').length).toBe(6);
      expect(win()!.querySelector('.pl-state')).toBeNull();
      expect(footer()).toBeNull();

      request.flush(page([row(1)]));
      await settle();
      expect(win()!.querySelector('.pl-list')!.getAttribute('aria-busy')).toBe('false');
      expect(win()!.querySelector('.pl-skeleton')).toBeNull();
      expect(footer()!.textContent).toContain('1–1 of 1');
    });

    it('when the list is refused', async () => {
      await create();
      await open();
      (await nextRequest()).flush({}, { status: 403, statusText: 'Forbidden' });
      await settle();
      expect(state()).toBe(
        "You don't have access to the list of products Ask your admin for access. You can still type in the box if you know the name. Try again"
      );
      expect(footer()).toBeNull();
    });

    it('when there is nothing at all', async () => {
      await create();
      await open();
      await answer(page([]));
      expect(state()).toBe('Nothing to choose from yet There are no products to pick for this field.');
      expect(footer()).toBeNull();
    });

    it('when nothing matches the search, with a way back', async () => {
      await create();
      await open();
      await answer(page([row(1)]));
      await search('zzz');
      await answer(page([]));
      expect(state()).toBe('No products match “zzz” Check the spelling, or search by part of the name. Clear search');
      expect(footer()).toBeNull();
      button('Clear search').click();
      const again = await answer(page([row(1)]));
      expect(again.request.params.has('search')).toBeFalse();
      expect(options().length).toBe(1);
    });

    it('keeps the buttons of a multi window when there are no rows', async () => {
      await create({ multi: true });
      await open();
      await answer(page([]));
      expect(state()).toContain('Nothing to choose from yet');
      expect(footer()!.querySelector('.pl-pager')).toBeNull();
      expect(button('Cancel')).toBeDefined();
      expect(button('Add selected').disabled).toBeTrue();
    });
  });

  it('says that the list is refused, not that it is empty', async () => {
    await create();
    await open();
    (await nextRequest()).flush({}, { status: 403, statusText: 'Forbidden' });
    await settle();
    expect(win()!.querySelector('[role=alert]')!.textContent).toContain("You don't have access to the list of products");
    expect(button('Try again')).toBeDefined();
  });

  it('switches between the lists of a party box, and reports the type of the list picked from', async () => {
    const parties = TestBed.createComponent(PartyHostComponent);
    fixture = parties as any;
    parties.detectChanges();
    await pause(5);
    await open();
    expect(win()!.querySelector('.pl-title')!.textContent).toBe('Select customer or vendor');
    expect(win()!.querySelector('[role=group]')!.getAttribute('aria-label')).toBe('Show customers or vendors');
    const first = await answer(page([{ id: 'same-id', name: 'Sample Shop' }]));
    expect(first.request.url).toContain('/customers');
    button('Vendors').click();
    await settle();
    expect(options().length).toBe(0);
    const second = await answer(page([{ id: 'same-id', name: 'Sample Shop' }]));
    expect(second.request.url).toContain('/vendors');
    options()[0].click();
    await until(() => !win(), 'the window to close');
    await settle();
    expect(parties.componentInstance.party).toEqual({ type: 'vendor', id: 'same-id', name: 'Sample Shop' });
    expect((parties.nativeElement.querySelector('input') as HTMLInputElement).value).toBe('Sample Shop · Vendor');
  });

  it('closes on Escape without the window below hearing it', async () => {
    await create();
    const below = jasmine.createSpy('an offcanvas listening on the document');
    document.addEventListener('keydown', below);
    await open();
    await answer(page([row(1)]));
    const before = [...host.log];
    key(input(), 'Escape');
    await until(() => !win(), 'the window to close');
    await settle();
    document.removeEventListener('keydown', below);
    expect(below).not.toHaveBeenCalled();
    expect(host.log).toEqual(before);
    expect(document.activeElement).toBe(icon());
  });
});

describe('opening the dropdown by a click', () => {
  let fixture: ComponentFixture<HostComponent>;
  let host: HostComponent;
  let http: HttpTestingController;
  const formats = { api: AppConfig.keysFormatAPI, app: AppConfig.keysFormatAPP };

  beforeEach(() => {
    AppConfig.keysFormatAPI = KeyFormats.SNAKE;
    AppConfig.keysFormatAPP = KeyFormats.CAMEL;
    TestBed.configureTestingModule({
      imports: [HostComponent, NoopAnimationsModule, ModalModule.forRoot()],
      providers: [provideZonelessChangeDetection(), provideHttpClient(), provideHttpClientTesting()]
    });
    TestBed.overrideComponent(SelectableControlComponent, { remove: { imports: [HttpClientModule] } });
    http = TestBed.inject(HttpTestingController);
  });
  afterEach(() => {
    fixture.destroy();
    AppConfig.keysFormatAPI = formats.api;
    AppConfig.keysFormatAPP = formats.app;
  });

  const settle = async () => {
    fixture.detectChanges();
    await new Promise((done) => setTimeout(done, 20));
    fixture.detectChanges();
  };
  const input = () => fixture.nativeElement.querySelector('input') as HTMLInputElement;
  const list = () => Array.from(fixture.nativeElement.querySelectorAll('typeahead-container .dropdown-item')) as HTMLElement[];
  const requests = () => http.match(() => true);
  const press = (key: string) => {
    const event = new KeyboardEvent('keydown', { key, bubbles: true, cancelable: true });
    input().dispatchEvent(event);
    input().dispatchEvent(new KeyboardEvent('keyup', { key, bubbles: true }));
    return event;
  };
  /** What a mouse does: focus on press, click on release. */
  const click = async () => {
    input().focus();
    input().click();
    await settle();
  };

  async function create(setup: Partial<HostComponent> = {}): Promise<void> {
    fixture = TestBed.createComponent(HostComponent);
    host = fixture.componentInstance;
    Object.assign(host, setup);
    await settle();
  }

  it('asks for nothing when the form loads or on Tab focus, and once on a click', async () => {
    await create();
    expect(requests().length).toBe(0);
    input().focus();
    await settle();
    expect(requests().length).toBe(0);

    await click();
    await click();
    const sent = requests();
    expect(sent.length).toBe(1);
    const { params } = sent[0].request;
    expect(params.has('output')).toBeFalse();
    expect(params.get('limit')).toBe('20');
    expect(params.has('search')).toBeFalse();
    sent[0].flush(page([row(1), row(2)]));
    await settle();
    expect(list().length).toBe(2);

    await click();
    expect(requests().length).toBe(0);
  });

  it('starts at the latest document, as the window does', async () => {
    await create({ url: '/sales-orders', include: null, lookupFields: null });
    await click();
    const { params } = requests()[0].request;
    expect(params.get('orderBy')).toBe('ordered_at;created_at;id');
    expect(params.get('sortedBy')).toBe('desc;desc;desc');
  });

  it('picks from it what a typed search gives', async () => {
    await create();
    await click();
    requests()[0].flush(page([row(1), row(2)]));
    await settle();
    list()[1].click();
    await settle();
    expect(host.control.value).toBe('id-2');
    expect(host.log.filter(([name]) => name === 'entity').pop()![1]).toEqual(lookup(2));
    // The box has a value now.
    await click();
    expect(requests().length).toBe(0);
  });

  it('picks nothing on Tab or Enter unless a row was chosen with the arrows', async () => {
    await create();
    const open = async () => {
      await click();
      requests()[0].flush(page([row(1), row(2)]));
      await settle();
    };
    await open();
    expect(press('Tab').defaultPrevented).toBeFalse();
    await settle();
    expect(list().length).toBe(0);
    await open();
    expect(press('Enter').defaultPrevented).toBeTrue();
    await settle();
    expect(host.control.value).toBeNull();
    await open();
    press('ArrowDown');
    press('Enter');
    await settle();
    expect(host.control.value).toBe('id-1');
  });

  it('picks with Enter, not with Tab, the row the mouse is on', async () => {
    await create();
    const open = async () => {
      await click();
      requests()[0].flush(page([row(1), row(2)]));
      await settle();
      list()[1].dispatchEvent(new MouseEvent('mouseenter'));
    };
    await open();
    press('Tab');
    await settle();
    expect(host.control.value).toBeNull();
    await open();
    press('Enter');
    await settle();
    expect(host.control.value).toBe('id-2');
  });

  it('draws the rows as soon as they are there, without waiting for a check from elsewhere', async () => {
    await create();
    await click();
    requests()[0].flush(page([row(1), row(2)]));
    for (let i = 0; i < 20; i++) await Promise.resolve();
    expect(list().length).toBe(2);
  });

  it('keeps a long list on the screen, and the active row in view', async () => {
    await create();
    await click();
    requests()[0].flush(page(Array.from({ length: 20 }, (_, i) => row(i + 1))));
    await settle();
    // One row per line, as the apps' stylesheet has it.
    list().forEach((item) => (item.style.display = 'block'));
    const popup = fixture.nativeElement.querySelector('typeahead-container') as HTMLElement;
    const box = popup.getBoundingClientRect();
    expect(box.height).toBeLessThanOrEqual(320);
    expect(box.top).toBeGreaterThanOrEqual(0);
    expect(box.bottom).toBeLessThanOrEqual(window.innerHeight);
    expect(popup.scrollHeight).toBeGreaterThan(popup.clientHeight);
    for (let i = 0; i < 20; i++) press('ArrowDown');
    const active = popup.querySelector('.dropdown-item.active') as HTMLElement;
    expect(active.textContent!.trim()).toBe('Product 20');
    expect(active.getBoundingClientRect().bottom).toBeLessThanOrEqual(box.bottom + 1);
    press('ArrowDown');
    expect(popup.scrollTop).toBeLessThan(10);
  });

  it('closes on Escape without the form around it hearing it', async () => {
    await create();
    await click();
    requests()[0].flush(page([row(1)]));
    await settle();
    const around = jasmine.createSpy('an offcanvas');
    document.addEventListener('keydown', around);
    press('Escape');
    document.removeEventListener('keydown', around);
    await settle();
    expect(around).not.toHaveBeenCalled();
    expect(list().length).toBe(0);
  });

  it('does not take the focus back when the user has moved on', async () => {
    await create();
    await click();
    input().blur();
    requests()[0].flush(page([row(1)]));
    await settle();
    expect(list().length).toBe(0);
    expect(document.activeElement).not.toBe(input());
  });

  it('does not change how a value set later is read', async () => {
    await create();
    await click();
    requests()[0].flush(page([row(1)]));
    await settle();
    host.control.setValue('00000000-0000-4000-8000-000000000009');
    await settle();
    expect(requests().map((r) => r.request.url).join()).toContain('/product-skus/00000000-0000-4000-8000-000000000009');
  });

  it('says why it could not open, and asks again on the next click', async () => {
    await create();
    await click();
    requests()[0].flush({}, { status: 403, statusText: 'Forbidden' });
    await settle();
    expect(fixture.nativeElement.querySelector('.lookup-error').textContent).toContain('You do not have permission');
    await click();
    expect(requests().length).toBe(1);
  });
});

describe('asLookupRow', () => {
  beforeEach(() => {
    AppConfig.keysFormatAPI = KeyFormats.SNAKE;
    AppConfig.keysFormatAPP = KeyFormats.CAMEL;
  });
  const extra = ['price', 'stock', 'product.category'];

  it('keeps the asked columns, with null for what is absent', () => {
    expect(asLookupRow(row(1), ['id', 'name', 'displayName'], [], extra)).toEqual({ id: 'id-1', name: 'Product 1', displayName: null });
  });

  it('gives null for a relation only the window loaded, as a lookup would', () => {
    expect(asLookupRow(row(1), ['id', 'price'], [], extra)).toEqual({ id: 'id-1', price: null });
  });

  it('drops a nested relation the box did not ask for', () => {
    expect(asLookupRow(row(1), ['product'], ['product'], extra)).toEqual({ product: { id: 'p-1' } });
  });

  it('keeps a nested relation the box did ask for, in its envelope', () => {
    expect(asLookupRow(row(1), ['product'], ['product.category'], extra)).toEqual({
      product: { id: 'p-1', category: { data: { id: 'c-1', name: 'Sample category' } } }
    });
  });
});
