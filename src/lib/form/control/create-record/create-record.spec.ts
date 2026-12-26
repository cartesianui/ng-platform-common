import { HttpClientModule, provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { ApplicationRef, Component, EventEmitter, makeEnvironmentProviders, provideZonelessChangeDetection } from '@angular/core';
import { ComponentFixture, TestBed } from '@angular/core/testing';
import { FormControl, FormGroup, ReactiveFormsModule } from '@angular/forms';
import { PermissionCheckerService } from '@cartesianui/platform-core';
import { ModalModule } from 'ngx-bootstrap/modal';
import { PartySelectControlComponent, PartySelection } from '../party-select-control.component';
import { SelectableControlComponent } from '../selectable-control.component';
import { RECORD_CREATORS, RecordCreator } from './record-creators';

const NEW = '3f2b7c1e-5a4d-4e8b-9c6f-1d2e3f4a5b6c';

/** Stands for a section's create form. */
@Component({ standalone: true, imports: [ReactiveFormsModule], template: `<form [formGroup]="formGroup"><input class="new-name" formControlName="name" /></form>` })
class CreateFormComponent {
  formGroup = new FormGroup({ name: new FormControl('') });
  created = new EventEmitter<any>();
  constructor() {
    form = this;
  }
}
let form: CreateFormComponent;

@Component({
  standalone: true,
  imports: [ReactiveFormsModule, SelectableControlComponent, PartySelectControlComponent],
  template: `
    <div [style.width.px]="width">
      @if (party) {
        <party-select-control (selected)="picked = $event"></party-select-control>
      } @else {
        <selectable-control [optionsUrl]="url" [create]="create" [multi]="multi" [readonly]="readonly" [lookupFields]="['filerStatus']" [formControl]="control" (entityChange)="entity = $event"></selectable-control>
      }
    </div>`
})
class HostComponent {
  control = new FormControl<any>(null);
  url = '/customers?exclude_inactive=1';
  create = true;
  multi = false;
  readonly = false;
  party = false;
  width = 300;
  entity: any;
  picked: PartySelection | null = null;
}

describe('The "+" on a select box', () => {
  let fixture: ComponentFixture<HostComponent>;
  let granted: string[];

  const creator = (url: string, singular: string): RecordCreator => ({
    url, singular, permissions: [`create:${singular}`], load: async () => ({ component: CreateFormComponent as any, providers: makeEnvironmentProviders([]) })
  });
  const setUp = (creators: RecordCreator[] | null = [creator('/customers', 'customer'), creator('/vendors', 'vendor')]) => {
    granted = ['create:customer', 'create:vendor'];
    TestBed.configureTestingModule({
      imports: [HostComponent, ModalModule.forRoot()],
      providers: [
        provideZonelessChangeDetection(),
        provideHttpClient(),
        provideHttpClientTesting(),
        { provide: PermissionCheckerService, useValue: { isGranted: (name: string) => granted.includes(name) } },
        ...(creators ? [{ provide: RECORD_CREATORS, useValue: creators }] : [])
      ]
    });
    TestBed.overrideComponent(SelectableControlComponent, { remove: { imports: [HttpClientModule] } });
  };
  const settle = async (ms = 60) => {
    for (let i = 0; i < 3; i++) {
      TestBed.inject(ApplicationRef).tick();
      await new Promise((done) => setTimeout(done, ms));
    }
  };
  const start = async (setup: Partial<HostComponent> = {}) => {
    fixture = TestBed.createComponent(HostComponent);
    document.body.appendChild(fixture.nativeElement);
    Object.assign(fixture.componentInstance, setup);
    fixture.changeDetectorRef.markForCheck();
    await settle();
  };
  const plus = () => fixture.nativeElement.querySelector('.browse-btn--create') as HTMLButtonElement | null;
  const list = () => fixture.nativeElement.querySelector('.browse-btn:not(.browse-btn--create)') as HTMLButtonElement | null;
  const open = async () => {
    plus()!.click();
    // The window's code is fetched on the first click.
    for (let i = 0; i < 40 && !document.querySelector('.new-name'); i++) await settle(25);
  };
  const windowOpen = () => !!document.querySelector('create-record-window');

  afterEach(async () => {
    document.querySelector<HTMLButtonElement>('create-record-window .btn-close')?.click();
    await settle(20);
    fixture?.destroy();
  });

  it('is there only where a new record can be made and picked', async () => {
    setUp();
    await start();
    expect(plus()!.title).toBe('New customer');
    for (const off of [{ create: false }, { multi: true }, { readonly: true }, { url: '/bank-accounts' }, { width: 150 }] as Partial<HostComponent>[]) {
      fixture.destroy();
      await start(off);
      expect(plus()).withContext(JSON.stringify(off)).toBeNull();
      expect(!!list()).withContext(JSON.stringify(off)).toBe(!off.readonly);
    }
  });

  it('is gone with the list icon while the box is disabled, and leaves the size of the box as it is', async () => {
    setUp();
    await start();
    const { control } = fixture.componentInstance;
    const shown = () => [plus()!, list()!].map((icon) => getComputedStyle(icon).display !== 'none');
    const size = () => {
      const { width, height } = fixture.nativeElement.querySelector('.lookup-input-wrapper').getBoundingClientRect();
      return [width, height];
    };
    const before = size();
    expect(shown()).toEqual([true, true]);
    control.disable();
    await settle();
    expect(shown()).toEqual([false, false]);
    expect(size()).toEqual(before);
    control.enable();
    await settle();
    expect(shown()).toEqual([true, true]);
  });

  it('is not there without the permission, or in an app that offers no forms', async () => {
    setUp();
    granted = [];
    await start();
    expect(plus()).toBeNull();
    fixture.destroy();
    TestBed.resetTestingModule();
    setUp(null);
    await start();
    expect(plus()).toBeNull();
    expect(list()).not.toBeNull();
  });

  it('leaves the size of the box as it is', async () => {
    setUp();
    await start({ create: false });
    const size = () => {
      const { width, height } = fixture.nativeElement.querySelector('.lookup-input-wrapper').getBoundingClientRect();
      return [width, height];
    };
    const before = size();
    fixture.destroy();
    await start();
    expect(plus()).not.toBeNull();
    expect(size()).toEqual(before);
  });

  it('opens the form with the typed name, and picks what was made, read from the server', async () => {
    setUp();
    await start();
    const box = fixture.debugElement.query((d) => d.name === 'selectable-control').componentInstance;
    box.searchControl.setValue('Sample Traders', { emitEvent: false });
    await open();
    expect(document.querySelector('create-record-window .cr-title')!.textContent).toContain('New customer');
    expect(form.formGroup.value.name).toBe('Sample Traders');

    form.created.emit({ id: NEW, name: 'Sample Traders' });
    const read = TestBed.inject(HttpTestingController).expectOne((r) => r.url.includes('/customers/' + NEW));
    read.flush({ data: { id: NEW, name: 'Sample Traders', filer_status: 'non_filer' } });
    await settle();
    expect(windowOpen()).toBeFalse();
    expect(fixture.componentInstance.control.value).toBe(NEW);
    expect([fixture.componentInstance.entity].flat()[0].name).toBe('Sample Traders');
    expect(fixture.nativeElement.querySelector('input').value).toBe('Sample Traders');
  });

  it('picks the record the form reported when it cannot be read back', async () => {
    setUp();
    await start();
    await open();
    // Its own id: a by-id read is shared for two seconds.
    const id = NEW.replace('3f', '4a');
    form.created.emit({ id, name: 'Sample Traders' });
    TestBed.inject(HttpTestingController).expectOne((r) => r.url.includes(id)).flush(null, { status: 403, statusText: 'Forbidden' });
    await settle();
    expect(fixture.componentInstance.control.value).toBe(id);
  });

  it('keeps the value when the window is closed, and Escape does not throw typed details away', async () => {
    setUp();
    await start();
    fixture.componentInstance.control.setValue(null);
    await open();
    form.formGroup.markAsDirty();
    const escape = () => document.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape' }));
    escape();
    await settle();
    expect(windowOpen()).toBeTrue();
    form.formGroup.markAsPristine();
    escape();
    await settle();
    expect(windowOpen()).toBeFalse();
    expect(fixture.componentInstance.control.value).toBeNull();
  });

  it('leaves the page unscrollable behind an open drawer after it closes', async () => {
    setUp();
    await start();
    const drawer = document.body.appendChild(Object.assign(document.createElement('div'), { className: 'offcanvas show' }));
    document.body.style.overflowY = 'hidden';
    try {
      await open();
      document.querySelector<HTMLButtonElement>('create-record-window .btn-close')!.click();
      await settle();
      expect(windowOpen()).toBeFalse();
      expect(document.body.style.overflowY).toBe('hidden');
    } finally {
      drawer.remove();
      document.body.style.overflowY = '';
    }
  });

  it('offers both kinds on the box that finds customers and vendors, and picks the kind that was made', async () => {
    setUp();
    await start({ party: true });
    expect(plus()!.title).toBe('New customer or vendor');
    await open();
    form.formGroup.setValue({ name: 'Sample Traders' });
    const first = form;
    document.querySelectorAll<HTMLButtonElement>('create-record-window .cr-kinds button')[1].click();
    await settle();
    expect(form).not.toBe(first);
    expect(form.formGroup.value.name).toBe('Sample Traders');
    form.created.emit({ id: NEW, name: 'Sample Traders' });
    await settle();
    expect(fixture.componentInstance.picked).toEqual({ type: 'vendor', id: NEW, name: 'Sample Traders' });
  });
});
