import { ChangeDetectionStrategy, Component, ComponentRef, Directive, ElementRef, EnvironmentInjector, OnDestroy, afterEveryRender, booleanAttribute, createComponent, inject, input } from '@angular/core';

/**
 * The text itself. It lies over the box's input with the box's own colours, type and room, so a name that fits on one
 * line looks as it did. Clicks go through it to the input; while the box has the focus it is gone.
 */
@Component({
  selector: 'two-line-text',
  standalone: true,
  changeDetection: ChangeDetectionStrategy.OnPush,
  host: { 'aria-hidden': 'true' },
  template: `<span></span>`,
  styles: [
    `
      :host {
        position: absolute;
        inset: 0;
        display: flex;
        align-items: center;
        padding-inline: inherit;
        border-radius: inherit;
        background-color: inherit;
        color: var(--ct-text, inherit);
        line-height: 1.25;
        pointer-events: none;
      }
      :host([hidden]),
      :host-context(.lookup-input-wrapper:focus-within) {
        display: none;
      }
      span {
        display: -webkit-box;
        -webkit-box-orient: vertical;
        -webkit-line-clamp: 2;
        line-clamp: 2;
        overflow: hidden;
        overflow-wrap: anywhere;
      }
    `
  ]
})
class TwoLineTextComponent {}

/**
 * Shows the text of a select box on up to two lines while it is not being typed in, with dots after the second: an
 * input has one line only, and cuts a long name. For a box on a narrow line of a document. The caller gives the
 * tooltip. A read-only box shows its text without an input, and that wraps by itself.
 */
@Directive({ selector: 'selectable-control[twoLineText]', standalone: true })
export class TwoLineTextDirective implements OnDestroy {
  twoLineText = input(true, { transform: booleanAttribute });

  private readonly host = inject<ElementRef<HTMLElement>>(ElementRef).nativeElement;
  private readonly environmentInjector = inject(EnvironmentInjector);
  private line?: ComponentRef<TwoLineTextComponent>;

  constructor() {
    // The box writes its text into the input without an event, so the input is what tells it.
    afterEveryRender({ write: () => this.draw() });
  }

  private draw(): void {
    const box = this.twoLineText() ? this.host.querySelector<HTMLInputElement>('.lookup-input-wrapper > input') : null;
    if (!box) {
      this.remove();
      return;
    }
    if (!this.line) {
      this.line = createComponent(TwoLineTextComponent, { environmentInjector: this.environmentInjector });
      this.line.changeDetectorRef.detectChanges();
    }
    const element: HTMLElement = this.line.location.nativeElement;
    // Before the list icon, which has to stay on top.
    if (element.previousSibling !== box) box.after(element);
    const text = element.querySelector('span')!;
    if (text.textContent !== box.value) text.textContent = box.value;
    element.hidden = !box.value;
  }

  private remove(): void {
    // Destroying a component that was placed by hand leaves its element on the page.
    this.line?.location.nativeElement.remove();
    this.line?.destroy();
    this.line = undefined;
  }

  ngOnDestroy(): void {
    this.remove();
  }
}
