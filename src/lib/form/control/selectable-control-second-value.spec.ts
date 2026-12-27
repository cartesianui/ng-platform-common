import { Component } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { FormControl, ReactiveFormsModule } from '@angular/forms';
import { HttpClient } from '@angular/common/http';
import { NoopAnimationsModule } from '@angular/platform-browser/animations';
import { of } from 'rxjs';

import { SelectableControlComponent } from './selectable-control.component';

@Component({
  standalone: true,
  imports: [ReactiveFormsModule, SelectableControlComponent],
  template: `<selectable-control url="/customers" [readonly]="readonly" [formControl]="control"></selectable-control>`
})
class HostComponent {
  readonly = true;
  control = new FormControl<string | null>(null);
}

const A = 'a3713a1d-99b1-4cf9-9cef-dc6533d044c3';
const B = 'a38fb41a-b792-4f88-a693-ec40100d7a5d';
const wait = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms));

describe('selectable-control: the form sets one record after another', () => {
  for (const readonly of [true, false]) {
    it(`shows each one's name, and reads nothing for a record it already holds (readonly ${readonly})`, async () => {
      const names: Record<string, string> = { [A]: 'Blue Shop', [B]: 'Green Shop' };
      const get = jasmine.createSpy('get').and.callFake((url: string) => {
        const id = url.split('?')[0].split('/').pop()!;
        return of({ data: { id, name: names[id] } });
      });
      TestBed.configureTestingModule({ imports: [NoopAnimationsModule] });
      TestBed.overrideComponent(SelectableControlComponent, { add: { providers: [{ provide: HttpClient, useValue: { get } }] } });
      const fixture = TestBed.createComponent(HostComponent);
      fixture.componentInstance.readonly = readonly;
      const page = fixture.nativeElement as HTMLElement;
      const shown = async (value: string | null) => {
        fixture.componentInstance.control.setValue(value);
        for (let i = 0; i < 3; i++) {
          fixture.detectChanges();
          await wait(20);
        }
        return readonly ? (page.querySelector('.readonly-text')?.textContent?.trim() ?? '') : (page.querySelector('input') as HTMLInputElement).value;
      };
      fixture.detectChanges();
      await wait(20);

      expect(await shown(A)).toBe('Blue Shop');
      expect(await shown(B)).toBe('Green Shop');
      expect(await shown(A)).toBe('Blue Shop');
      const reads = get.calls.count();
      expect(await shown(A)).toBe('Blue Shop');
      expect(get.calls.count()).toBe(reads);
      expect(await shown(null)).toBe('');
      expect(await shown(B)).toBe('Green Shop');
    });
  }
});
