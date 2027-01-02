import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { ComponentFixture, TestBed, fakeAsync, tick } from '@angular/core/testing';
import { FormControl } from '@angular/forms';
import { SimilarNameNoteComponent } from './similar-name-note.component';

describe('similar-name-note', () => {
  let fixture: ComponentFixture<SimilarNameNoteComponent>;
  let http: HttpTestingController;
  const control = new FormControl('');

  beforeEach(() => {
    TestBed.configureTestingModule({ imports: [SimilarNameNoteComponent], providers: [provideHttpClient(), provideHttpClientTesting()] });
    http = TestBed.inject(HttpTestingController);
    control.setValue('');
    fixture = TestBed.createComponent(SimilarNameNoteComponent);
    fixture.componentRef.setInput('url', '/customers');
    fixture.componentRef.setInput('control', control);
    fixture.detectChanges();
  });
  afterEach(() => http.verify());

  const type = (name: string) => {
    control.setValue(name);
    tick(400);
  };
  const asked = () => http.expectOne((r) => r.url.endsWith('/customers'));
  const text = () => {
    fixture.detectChanges();
    return (fixture.nativeElement as HTMLElement).textContent!.replace(/\s+/g, ' ').trim();
  };

  it('names what is already there', fakeAsync(() => {
    type('Al Khair');
    const request = asked();
    expect(request.request.params.get('search')).toBe('name:Al Khair');
    expect(request.request.params.get('searchFields')).toBe('name:like');
    request.flush({ data: [{ name: 'Al-Khair G-9/3' }], meta: { pagination: { total: 1 } } });
    expect(text()).toBe('A similar name already exists: Al-Khair G-9/3.');

    control.setValue('Al Khair B');
    expect(text()).withContext('gone while typing goes on').toBe('');
    tick(400);
    asked().flush({ data: [{ name: 'A' }, { name: 'B' }, { name: 'C' }], meta: { pagination: { total: 8 } } });
    expect(text()).toBe('Similar names already exist: A, B, C and 5 more.');
  }));

  it('asks nothing for a short or empty name, and keeps the separators of a request out', fakeAsync(() => {
    type('A-l i');
    type('');
    http.expectNone(() => true);

    type('Shop: one; two');
    const request = asked();
    expect(request.request.params.get('search')).toBe('name:Shop  one  two');
    request.flush({ data: [] });
    expect(text()).toBe('');
  }));

  it('says nothing when the list is refused, and works again after', fakeAsync(() => {
    type('Al Khair');
    asked().flush({}, { status: 403, statusText: 'Forbidden' });
    expect(text()).toBe('');

    type('Al Khair T');
    asked().flush({ data: [{ name: 'Al-Khair' }] });
    expect(text()).toContain('Al-Khair');
  }));
});
