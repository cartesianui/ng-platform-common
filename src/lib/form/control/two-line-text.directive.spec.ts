import { HttpClientModule, provideHttpClient } from '@angular/common/http';
import { provideHttpClientTesting } from '@angular/common/http/testing';
import { ApplicationRef, Component, signal } from '@angular/core';
import { ComponentFixture, TestBed } from '@angular/core/testing';
import { SelectableControlComponent } from './selectable-control.component';
import { TwoLineTextDirective } from './two-line-text.directive';

const LONG = 'Sample Plain Tablets 500mg (BLI 10)';

@Component({
  standalone: true,
  imports: [SelectableControlComponent, TwoLineTextDirective],
  template: `<div style="width: 200px"><selectable-control [twoLineText]="on()" [url]="'/product-skus'" [readonly]="readonly()"></selectable-control></div>`
})
class HostComponent {
  on = signal(true);
  readonly = signal(false);
}

describe('selectable-control twoLineText', () => {
  let fixture: ComponentFixture<HostComponent>;

  beforeEach(async () => {
    TestBed.configureTestingModule({ imports: [HostComponent], providers: [provideHttpClient(), provideHttpClientTesting()] });
    TestBed.overrideComponent(SelectableControlComponent, { remove: { imports: [HttpClientModule] } });
    fixture = TestBed.createComponent(HostComponent);
    document.body.appendChild(fixture.nativeElement);
    await draw();
  });
  afterEach(() => fixture.destroy());

  const draw = async () => {
    fixture.detectChanges();
    TestBed.inject(ApplicationRef).tick();
    await fixture.whenStable();
  };
  const box = () => fixture.debugElement.query((d) => d.name === 'selectable-control').componentInstance as SelectableControlComponent;
  const field = () => fixture.nativeElement.querySelector('.lookup-input-wrapper > input') as HTMLInputElement;
  const line = () => fixture.nativeElement.querySelector('two-line-text') as HTMLElement | null;
  const shown = () => !!line() && getComputedStyle(line()!).display !== 'none';

  it('shows the text the box was given, also when that came without an event', async () => {
    expect(shown()).toBeFalse();

    box().searchControl.setValue(LONG, { emitEvent: false });
    await draw();
    expect(shown()).toBeTrue();
    expect(line()!.textContent).toBe(LONG);
    expect(line()!.getAttribute('aria-hidden')).toBe('true');
    const one = parseFloat(getComputedStyle(line()!).lineHeight);
    expect(Math.round(line()!.querySelector('span')!.getBoundingClientRect().height / one)).toBe(2);

    box().searchControl.setValue('', { emitEvent: false });
    await draw();
    expect(shown()).toBeFalse();
  });

  it('gives way to the input while that is typed in, and lets clicks through', async () => {
    box().searchControl.setValue(LONG, { emitEvent: false });
    await draw();
    expect(getComputedStyle(line()!).pointerEvents).toBe('none');
    field().focus();
    expect(shown()).toBeFalse();
    field().blur();
    expect(shown()).toBeTrue();
  });

  it('is not there when switched off, nor on a read-only box', async () => {
    box().searchControl.setValue(LONG, { emitEvent: false });
    fixture.componentInstance.on.set(false);
    await draw();
    expect(line()).toBeNull();

    fixture.componentInstance.on.set(true);
    await draw();
    expect(line()).not.toBeNull();
    fixture.componentInstance.readonly.set(true);
    await draw();
    expect(line()).toBeNull();
  });
});
