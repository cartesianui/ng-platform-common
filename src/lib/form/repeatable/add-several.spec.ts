import { HttpClientModule, provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { ApplicationRef, ChangeDetectionStrategy, Component, ViewChild } from '@angular/core';
import { ComponentFixture, TestBed } from '@angular/core/testing';
import { ReactiveFormsModule, Validators } from '@angular/forms';
import { NoopAnimationsModule } from '@angular/platform-browser/animations';
import { ActivatedRoute, Router } from '@angular/router';
import { ModalModule } from 'ngx-bootstrap/modal';
import {
  AppConfig, FeatureCheckerService, HttpErrorService, KeyFormats, LocalizationService, MessageService, NotifyService, PermissionCheckerService,
  SessionService, SettingService, TenancyService, UiService
} from '@cartesianui/platform-core';
import { AppDialogService, BaseModel, CommonModule, ENTITY_CONSTRUCTOR, EntityMeta, ValidationService } from '../../index';
import { SelectableControlComponent } from '../control/selectable-control.component';
import { RepeatableFormBaseComponent } from './repeatable-form-base.component';
import { RepeatableAddOption, RepeatableAddSeveral, RepeatableFormControlsComponent } from './repeatable-from-controls.component';

@EntityMeta({
  form: [
    { key: 'kind', label: 'Kind', opt: {} },
    { key: 'skuId', label: 'Product', opt: { validators: [Validators.required] } },
    { key: 'quantity', label: 'Quantity', opt: { validators: [Validators.required] } }
  ]
} as any)
class Line extends BaseModel {
  kind?: string;
  skuId?: string;
  quantity?: number;
}

@Component({
  selector: 'test-line',
  standalone: true,
  imports: [ReactiveFormsModule, SelectableControlComponent],
  providers: [{ provide: ENTITY_CONSTRUCTOR, useValue: Line }],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `<form [formGroup]="formGroup">
    <selectable-control #productBox [url]="url" formControlName="skuId" (entityChange)="picked.push($event)"></selectable-control>
    <input required formControlName="quantity" placeholder="Qty" />
    <input required class="price" placeholder="Unit Price" />
    <input class="batch" placeholder="Batch" />
  </form>`
})
class LineComponent extends RepeatableFormBaseComponent<any> {
  readonly url = '/product-skus?active_products_only=1';
  readonly picked: any[] = [];

  constructor() {
    super(Line as any);
    this.initForm();
    this.formGroup.valueChanges.subscribe(() => this.emitChange());
  }
}

@Component({
  standalone: true,
  imports: [CommonModule, LineComponent],
  template: `<repeatable-form [data]="items" addLabel="Add item" [addOptions]="options" [addSeveral]="several" [readonly]="readonly" (dataChange)="items = $event">
    <ng-template let-item let-i="index" let-onChange="onChange">
      <test-line [data]="item" [index]="i" (dataChange)="onChange($event, i)"></test-line>
    </ng-template>
  </repeatable-form>`
})
class HostComponent {
  @ViewChild(RepeatableFormControlsComponent) form!: RepeatableFormControlsComponent<any>;
  items: any[] = [];
  options: RepeatableAddOption[] = [];
  readonly = false;
  several: RepeatableAddSeveral | null = {
    url: '/product-skus?active_products_only=1',
    include: ['price'],
    lookupFields: ['price', 'taxRate'],
    document: 'order',
    keyOfLine: (line) => line?.skuId
  };
}

/** Real ids: a box fetches a value by id only when it looks like one, and these lines must not need that. */
const id = (n: number) => `3f2b7c1e-5a4d-4e8b-9c6f-1d2e3f4a5b6${n}`;
const row = (n: number) => ({ id: id(n), name: `Product ${n}`, tax_rate: 17, price: { data: { price: 10 * n } } });
const lookup = (n: number) => ({ id: id(n), name: `Product ${n}`, taxRate: 17, price: { price: 10 * n } });

describe('"Add several…" on a repeatable form', () => {
  let fixture: ComponentFixture<HostComponent>;
  let host: HostComponent;
  let http: HttpTestingController;
  const formats = { api: AppConfig.keysFormatAPI, app: AppConfig.keysFormatAPP };
  const quiet = (): any => new Proxy({}, { get: (_t, key) => (key === 'then' || key === 'ngOnDestroy' ? undefined : () => undefined) });

  beforeEach(() => {
    AppConfig.keysFormatAPI = KeyFormats.SNAKE;
    AppConfig.keysFormatAPP = KeyFormats.CAMEL;
    TestBed.configureTestingModule({
      imports: [HostComponent, NoopAnimationsModule, ModalModule.forRoot()],
      providers: [
        provideHttpClient(),
        provideHttpClientTesting(),
        { provide: ActivatedRoute, useValue: { snapshot: { params: {}, queryParams: {} } } },
        ...[
          Router, AppDialogService, ValidationService, FeatureCheckerService, HttpErrorService, LocalizationService, MessageService,
          NotifyService, PermissionCheckerService, SessionService, SettingService, TenancyService, UiService
        ].map((token: any) => ({ provide: token, useFactory: quiet }))
      ]
    });
    TestBed.overrideComponent(SelectableControlComponent, { remove: { imports: [HttpClientModule] } });
    http = TestBed.inject(HttpTestingController);
  });

  afterEach(async () => {
    fixture?.destroy();
    await until(() => !win(), 'the window to go with its form');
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
  async function settle(): Promise<void> {
    for (let i = 0; i < 3; i++) {
      fixture.detectChanges();
      TestBed.inject(ApplicationRef).tick();
      await pause(5);
    }
  }
  const win = () => document.querySelector<HTMLElement>('pick-list-window');
  const text = (el: Element | null | undefined) => (el?.textContent ?? '').replace(/\s+/g, ' ').trim();
  const addButtons = () => Array.from<HTMLButtonElement>(fixture.nativeElement.querySelectorAll('.repeatable-add button'));
  const severalButton = () => addButtons().find((b) => text(b) === 'Add several…');
  const lines = () => fixture.debugElement.queryAll((d) => d.componentInstance instanceof LineComponent && d.name === 'test-line').map((d) => d.componentInstance as any);
  const quantities = () => Array.from<HTMLInputElement>(fixture.nativeElement.querySelectorAll('input[formcontrolname=quantity]'));
  const choices = () => Array.from(win()!.querySelectorAll<HTMLElement>('[role=option]'));
  const confirm = () => win()!.querySelector<HTMLButtonElement>('.pl-foot .pl-btn-plain--primary')!;

  async function create(setup: Partial<HostComponent> = {}): Promise<void> {
    fixture = TestBed.createComponent(HostComponent);
    host = fixture.componentInstance;
    Object.assign(host, setup);
    document.body.appendChild(fixture.nativeElement);
    await settle();
  }

  async function open(rows: any[]) {
    severalButton()!.click();
    await until(win, 'the window');
    let found: any[] = [];
    await until(() => (found = http.match(() => true)).length, 'the list request');
    expect(found.length).toBe(1);
    found[0].flush({ data: rows, meta: { pagination: { total: rows.length } } });
    await settle();
    return found[0].request;
  }

  async function confirmPicks(): Promise<void> {
    confirm().click();
    await settle();
    await until(() => !win(), 'the window to close');
    await settle();
  }

  it('is not there unless the form asks for it: one add button, as before', async () => {
    await create({ several: null });
    expect(addButtons().map(text)).toEqual(['Add item']);
    expect(fixture.nativeElement.querySelector('.repeatable-add').className).toBe('repeatable-add');
    expect(fixture.nativeElement.querySelector('[role=status]')).toBeNull();

    addButtons()[0].click();
    await settle();
    expect(host.items).toEqual([{}]);
    expect(host.items[0].__rowValid).toBeFalse();
  });

  it('is not there unless the form asks for it: the buttons per kind, as before', async () => {
    await create({ several: null, options: [{ label: 'Add product', seed: { kind: 'p' } }, { label: 'Add service', seed: { kind: 's' } }] });
    expect(addButtons().map(text)).toEqual(['Add product', 'Add service']);
    expect(fixture.nativeElement.querySelector('.repeatable-add').className).toBe('repeatable-add d-flex gap-2');

    addButtons()[1].click();
    await settle();
    expect(host.items).toEqual([{ kind: 's' }]);
  });

  it('stands beside "Add item", and goes with it on a closed document', async () => {
    await create();
    expect(addButtons().map(text)).toEqual(['Add item', 'Add several…']);

    fixture.destroy();
    await create({ readonly: true });
    expect(addButtons()).toEqual([]);
  });

  it('lists what the box of a line lists, and locks what the document already holds', async () => {
    await create({ items: [{ skuId: id(2), quantity: 1 }] });
    // The saved line reads its own product by id; that is not the window's request.
    http.match(() => true).forEach((r) => r.flush({ data: row(2) }));
    await settle();

    const request = await open([row(1), row(2)]);
    expect(request.url).toContain('/product-skus?active_products_only=1');
    expect(request.params.get('include')).toBe('price,stock,product.category');
    expect(text(win()!.querySelector('.pl-title'))).toBe('Add products to this order');
    expect(choices().map((o) => o.getAttribute('aria-disabled'))).toEqual([null, 'true']);
    expect(text(choices()[1].querySelector('.pl-tag'))).toBe('On this order');
    expect(text(confirm())).toBe('Add to order');

    choices()[1].click();
    choices()[0].click();
    await settle();
    expect(text(confirm())).toBe('Add 1 to order');
  });

  it('adds one line per product in the order ticked, and goes to the first quantity', async () => {
    await create();
    addButtons()[0].click();
    await settle();

    await open([row(1), row(2), row(3)]);
    for (const n of [2, 0, 1]) choices()[n].click();
    await settle();
    await confirmPicks();

    expect(host.items.map((i) => i.skuId || null)).toEqual([null, id(3), id(1), id(2)]);
    expect(lines().slice(1).map((l) => l.picked.filter(Boolean))).toEqual([[lookup(3)], [lookup(1)], [lookup(2)]]);
    // The row came with the pick: no request per line.
    http.expectNone(() => true);
    expect(host.items.slice(1).map((i) => i.__rowValid)).toEqual([false, false, false]);
    expect(document.activeElement).toBe(quantities()[1]);
    expect(text(fixture.nativeElement.querySelector('[role=status]'))).toBe('3 lines added. Enter the quantities.');
    expect(fixture.nativeElement.querySelectorAll('.repeatable-row--picked').length).toBe(3);
  });

  it('leaves a line exactly as picking its product by hand does', async () => {
    const seen = async () => {
      await settle();
      const [line] = lines();
      return {
        item: host.items[0], picked: line.picked, value: line.formGroup.value, dirty: line.formGroup.dirty, touched: line.formGroup.touched,
        text: fixture.nativeElement.querySelector('selectable-control input').value
      };
    };
    await create();
    addButtons()[0].click();
    await settle();
    const box = fixture.debugElement.query((d) => d.name === 'selectable-control').componentInstance;
    box.items.set([lookup(1)]);
    box.searchControl.setValue('Product 1');
    box.onSelect(lookup(1));
    const byHand = await seen();
    expect(byHand.value.skuId).toBe(id(1));
    fixture.destroy();

    await create();
    host.form.addPicked([lookup(1)]);
    expect(await seen()).toEqual(byHand);
  });

  it('marks every required cell still empty on a new line, and nothing else', async () => {
    document.documentElement.style.setProperty('--ct-danger', 'rgb(1, 2, 3)');
    try {
      await create();
      addButtons()[0].click();
      host.form.addPicked([lookup(1)]);
      await settle();
      const marked = () => Array.from<HTMLInputElement>(fixture.nativeElement.querySelectorAll('.repeatable-row input'))
        .filter((input) => getComputedStyle(input).borderTopColor.includes('rgb(1, 2, 3)'));
      const [, line] = Array.from<HTMLElement>(fixture.nativeElement.querySelectorAll('.repeatable-row'));
      const price = line.querySelector<HTMLInputElement>('.price')!;
      expect(marked()).toEqual([quantities()[1], price]);

      price.value = '0.00';
      expect(marked()).toEqual([quantities()[1]]);
    } finally {
      document.documentElement.style.removeProperty('--ct-danger');
    }
  });

  it('takes the words of its button from the form', async () => {
    await create();
    host.several = { ...host.several!, label: 'Add several products…' };
    fixture.componentRef.changeDetectorRef.markForCheck();
    await settle();
    expect(addButtons().map(text)).toEqual(['Add item', 'Add several products…']);
  });

  it('starts the lines as the first of several add buttons does, and stands after it', async () => {
    await create({ options: [{ label: 'Add product', seed: { kind: 'p' } }, { label: 'Add service', seed: { kind: 's' } }] });
    expect(addButtons().map(text)).toEqual(['Add product', 'Add several…', 'Add service']);

    host.form.addPicked([lookup(1), lookup(2)]);
    expect(host.items).toEqual([{ kind: 'p' }, { kind: 'p' }]);
  });

  it('changes nothing when the window is closed, and returns to its button', async () => {
    await create();
    await open([row(1)]);
    choices()[0].click();
    await settle();
    win()!.querySelector<HTMLButtonElement>('[aria-label=Close]')!.click();
    await until(() => !win(), 'the window to close');
    await settle();
    expect(host.items).toEqual([]);
    expect(document.activeElement).toBe(severalButton()!);
  });
});
