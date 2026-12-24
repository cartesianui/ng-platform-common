import { Component } from '@angular/core';
import { TestBed } from '@angular/core/testing';

import { CommonModule } from '../../common.module';

@Component({
  standalone: true,
  imports: [CommonModule],
  template: `<default-actions (save)="saves = saves + 1" [saveBlocked]="reason" [disabled]="{ save: invalid }"></default-actions>`
})
class HostComponent {
  reason: string | null = null;
  invalid = false;
  saves = 0;
}

describe('default-actions: a Save that is off for a reason', () => {
  function saveButton(host: Partial<HostComponent>) {
    const fixture = TestBed.createComponent(HostComponent);
    Object.assign(fixture.componentInstance, host);
    fixture.detectChanges();
    const button = Array.from((fixture.nativeElement as HTMLElement).querySelectorAll('button')).find((b) => b.textContent?.trim() === 'Save')!;
    return { button, host: fixture.componentInstance };
  }

  it('turns Save off and says why', () => {
    const { button, host } = saveButton({ reason: 'Reload first' });
    button.click();
    expect(button.disabled).toBeTrue();
    expect(button.title).toBe('Reload first');
    expect(host.saves).toBe(0);
  });

  it('leaves Save as it was without a reason', () => {
    const { button, host } = saveButton({});
    button.click();
    expect(button.disabled).toBeFalse();
    expect(button.hasAttribute('title')).toBeFalse();
    expect(host.saves).toBe(1);
    expect(saveButton({ invalid: true }).button.disabled).toBeTrue();
  });
});
