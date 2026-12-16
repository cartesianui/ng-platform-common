import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { ComponentFixture, TestBed } from '@angular/core/testing';
import { DevModeService } from '../../services/dev-mode.service';
import { DocNumberComponent } from './doc-number.component';

describe('DocNumberComponent: "Created by"', () => {
  let fixture: ComponentFixture<DocNumberComponent>;
  let http: HttpTestingController;

  const button = () => fixture.nativeElement.querySelector('.doc-number--creator') as HTMLButtonElement | null;
  const shown = () => (button()?.querySelector('.doc-number__tip')?.textContent ?? '').trim();
  const press = () => {
    button()!.click();
    fixture.detectChanges();
  };
  const isCreator = (id: string) => (r: { url: string }) => r.url.endsWith(`/records/${id}/created-by`);
  const answer = (data: object) => {
    http.expectOne(isCreator('a-1')).flush({ data });
    fixture.detectChanges();
  };

  beforeEach(() => {
    localStorage.clear();
    (globalThis as any).cartesian = { regional: { timeZone: 'Asia/Karachi' } };
    TestBed.configureTestingModule({ imports: [DocNumberComponent], providers: [provideHttpClient(), provideHttpClientTesting()] });
    http = TestBed.inject(HttpTestingController);
    TestBed.inject(DevModeService).set(true);
    fixture = TestBed.createComponent(DocNumberComponent);
    fixture.componentRef.setInput('value', 'RV-2026-0052');
    fixture.componentRef.setInput('id', 'a-1');
    fixture.detectChanges();
  });

  afterEach(() => {
    http.verify();
    localStorage.clear();
  });

  it('is not there with developer mode off, or without an id', () => {
    fixture.componentRef.setInput('id', null);
    fixture.detectChanges();
    expect(button()).toBeNull();

    fixture.componentRef.setInput('id', 'a-1');
    TestBed.inject(DevModeService).set(false);
    fixture.detectChanges();
    expect(button()).toBeNull();
    expect(fixture.nativeElement.querySelectorAll('button').length).toBe(1);
  });

  it('asks only when pressed, shows the name and date, and hides on a second press', () => {
    http.expectNone(isCreator('a-1'));

    press();
    answer({ created_by_name: 'Sana Clerk', created_at: '2026-12-14T20:30:00+00:00' });
    expect(shown()).toBe('Created by Sana Clerk, 15 Dec 2026'); // the company's day, not UTC's

    press();
    expect(shown()).toBe('');
  });

  it('says when nobody was recorded', () => {
    press();
    answer({ created_by_name: null, created_at: '2026-12-14T09:30:00+00:00' });
    expect(shown()).toBe('Created by: not recorded');
  });

  for (const [status, text] of [
    [403, 'Created by: only an admin can see this'],
    [404, 'Created by: not available for this record'],
    [500, 'Created by: could not be loaded']
  ] as const) {
    it(`answers a ${status} in plain words and can be asked again`, () => {
      press();
      http.expectOne(isCreator('a-1')).flush({}, { status, statusText: 'x' });
      fixture.detectChanges();
      expect(shown()).toBe(text);
      expect(button()!.disabled).toBeFalse();
    });
  }

  it('never shows one record the answer of another', () => {
    press();
    fixture.componentRef.setInput('id', 'b-2');
    answer({ created_by_name: 'Sana Clerk', created_at: null });
    expect(shown()).toBe('');
  });
});
