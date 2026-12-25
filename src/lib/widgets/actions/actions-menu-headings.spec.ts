import { NgIf } from '@angular/common';
import { Component } from '@angular/core';
import { TestBed, fakeAsync, flush } from '@angular/core/testing';
import { NoopAnimationsModule } from '@angular/platform-browser/animations';

import { CommonModule } from '../../common.module';
import { AttentionAction } from '../attention/attention.component';
import { DefaultActionsComponent } from './default-actions.component';

@Component({
  standalone: true,
  imports: [CommonModule, NgIf],
  template: `<default-actions>
    <action-menu-item *ngIf="regular">Refund</action-menu-item>
    <action-menu-item *ngIf="danger" danger>Cancel</action-menu-item>
  </default-actions>`
})
class HostComponent {
  regular = false;
  danger = false;
}

describe('default-actions: the headings of the Actions menu', () => {
  /** The open menu, top to bottom: a heading as '# text', a divider as '---', an entry as its label. Null: no menu at all. */
  function menu(entries: Partial<HostComponent>, alerts: string[] = []): string[] | null {
    const actions = alerts.map((label) => ({ label, icon: '', kind: 'warning', disabled: false, run: () => undefined }) as unknown as AttentionAction);
    spyOn(DefaultActionsComponent.prototype, 'attentionActions').and.returnValue(actions);
    TestBed.configureTestingModule({ imports: [HostComponent, NoopAnimationsModule] });
    const fixture = TestBed.createComponent(HostComponent);
    Object.assign(fixture.componentInstance, entries);
    fixture.detectChanges();
    fixture.detectChanges();
    const root = fixture.nativeElement as HTMLElement;
    const toggle = root.querySelector<HTMLElement>('[dropdownToggle]');
    if (!toggle) return null;
    toggle.click();
    flush();
    fixture.detectChanges();
    return Array.from(root.querySelectorAll('ul[role="menu"] > li')).map((li) =>
      li.querySelector('hr') ? '---' : (li.querySelector('h6') ? '# ' : '') + li.textContent!.trim());
  }

  it('only danger entries: no "Actions" heading and no divider', fakeAsync(() => {
    expect(menu({ danger: true })).toEqual([`# Can't be undone`, 'Cancel']);
  }));

  it('only regular entries: the "Actions" heading alone', fakeAsync(() => {
    expect(menu({ regular: true })).toEqual(['# Actions', 'Refund']);
  }));

  it('both: each under its heading, one divider between', fakeAsync(() => {
    expect(menu({ regular: true, danger: true })).toEqual(['# Actions', 'Refund', '---', `# Can't be undone`, 'Cancel']);
  }));

  it('neither: no menu', fakeAsync(() => {
    expect(menu({})).toBeNull();
  }));

  it('alerts above only danger entries: exactly one divider', fakeAsync(() => {
    expect(menu({ danger: true }, ['Create Bill'])).toEqual(['# Needs attention', 'Create Bill', '---', `# Can't be undone`, 'Cancel']);
  }));

  it('alerts alone: no "Actions" heading and no divider', fakeAsync(() => {
    expect(menu({}, ['Create Bill'])).toEqual(['# Needs attention', 'Create Bill']);
  }));
});
