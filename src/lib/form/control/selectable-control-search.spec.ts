import { Component } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { ReactiveFormsModule, FormControl } from '@angular/forms';
import { HttpClient, HttpErrorResponse } from '@angular/common/http';
import { NoopAnimationsModule } from '@angular/platform-browser/animations';
import { of, throwError } from 'rxjs';

import { SelectableControlComponent } from './selectable-control.component';

@Component({
  standalone: true,
  imports: [ReactiveFormsModule, SelectableControlComponent],
  template: `<selectable-control [url]="'/bank-accounts'" [formControl]="control"></selectable-control>`
})
class HostComponent {
  control = new FormControl(null);
}

const wait = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms));

describe('selectable-control: a search that fails', () => {
  let get: jasmine.Spy;

  async function typeInto(status: number) {
    get = jasmine
      .createSpy('get')
      .and.returnValues(throwError(() => new HttpErrorResponse({ status })), of({ data: [{ id: '1', name: 'Main Bank' }] }));
    TestBed.configureTestingModule({ imports: [NoopAnimationsModule] });
    TestBed.overrideComponent(SelectableControlComponent, { add: { providers: [{ provide: HttpClient, useValue: { get: (...args: unknown[]) => get(...args) } }] } });

    const fixture = TestBed.createComponent(HostComponent);
    fixture.detectChanges();
    await wait(20);
    fixture.detectChanges();
    const page = fixture.nativeElement as HTMLElement;
    const input = page.querySelector('input') as HTMLInputElement;

    const type = async (text: string) => {
      input.value = text;
      input.dispatchEvent(new Event('input'));
      await wait(60);
      fixture.detectChanges();
    };

    return { page, type };
  }

  for (const [status, message] of [
    [403, 'You do not have permission to view these options.'],
    [0, 'Could not load options. Please try again.']
  ] as [number, string][]) {
    it(`says why on ${status}, and the next letter searches again`, async () => {
      const { page, type } = await typeInto(status);

      await type('M');
      expect(get).toHaveBeenCalledTimes(1);
      expect(page.querySelector('.lookup-error')?.textContent?.trim()).toBe(message);

      await type('Ma');
      expect(get).toHaveBeenCalledTimes(2);
      expect(page.querySelector('.lookup-error')).toBeNull();
    });
  }
});
