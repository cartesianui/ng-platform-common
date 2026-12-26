import {
  ChangeDetectionStrategy, Component, ComponentRef, DestroyRef, ElementRef, Injector, OnInit, ViewChild, ViewContainerRef, inject, signal
} from '@angular/core';
import { BsModalRef, BsModalService } from 'ngx-bootstrap/modal';
import { ACTIONS_HEADER_HOST, ActionsHeaderSlot } from '../../../widgets/actions/actions-header-host';
import type { FormBaseComponent } from '../../form-base.component';
import { keepPageScroll } from '../pick-list/keep-page-scroll';
import { CreatedRecord, RecordCreator, RecordCreators } from './record-creators';

let nextId = 1;

export interface CreateRecordRequest {
  /** One form, or several behind a switch (the box that finds customers and vendors). */
  creators: RecordCreator[];
  /** Text typed in the box that found nothing: the new record's name. */
  name: string;
  done: (created: CreatedRecord) => void;
}

/** Opens the window. Reached only through `import()`, so a page pays for it on the first click. */
export function openCreateRecord(injector: Injector, request: CreateRecordRequest): BsModalRef {
  return keepPageScroll(() => injector.get(BsModalService).show(CreateRecordWindowComponent, {
    initialState: { request },
    class: 'modal-dialog-centered create-record-dialog',
    ariaLabelledBy: `create-record-${nextId}-title`,
    // As the pick-list window: its own scrim, its own Escape, no animation.
    animated: false,
    backdrop: false,
    keyboard: false
  }));
}

/**
 * A section's own create form in a window over the form being filled. The form is used as it is, its action row moves
 * into the title bar as in a drawer, and the record it reports goes to the box.
 */
@Component({
  selector: 'create-record-window',
  standalone: true,
  changeDetection: ChangeDetectionStrategy.OnPush,
  providers: [{ provide: ACTIONS_HEADER_HOST, useFactory: () => new ActionsHeaderSlot() }],
  template: `
    <div class="modal-backdrop show cr-scrim" [class.cr-scrim--over]="overAnother"></div>

    <header class="cr-head">
      <h2 class="cr-title" [id]="id + '-title'">New {{ creator().singular }}</h2>
      <div #actions class="cr-actions"></div>
      <button type="button" class="btn-close" aria-label="Close" (click)="close()"></button>
    </header>

    @if (request.creators.length > 1) {
      <div class="cr-kinds btn-group" role="group" aria-label="Kind of record">
        @for (kind of request.creators; track kind.url) {
          <button type="button" class="btn btn-outline-primary" [class.active]="kind === creator()" [attr.aria-pressed]="kind === creator()" (click)="show(kind)">
            {{ kind.singular[0].toUpperCase() + kind.singular.slice(1) }}
          </button>
        }
      </div>
    }

    <div class="cr-body">
      @if (failed()) {
        <div class="text-center p-4" role="alert">
          <p>Could not open the form. What you entered so far is unchanged.</p>
          <button type="button" class="btn btn-outline-primary" (click)="show(creator())">Try again</button>
        </div>
      }
      <ng-container #form></ng-container>
    </div>
  `,
  styles: [
    `
      ::ng-deep .modal-dialog.create-record-dialog {
        max-width: min(1140px, 94vw);
        margin-inline: auto;
      }
      ::ng-deep .modal-dialog.create-record-dialog > .modal-content {
        padding: 0;
        overflow: hidden;
        background: var(--ct-surface);
        color: var(--ct-text);
        border: 1px solid var(--ct-border);
        border-radius: var(--ct-radius);
        box-shadow: var(--ct-card-shadow);
      }
      :host {
        display: flex;
        flex-direction: column;
        max-height: 88vh;
        min-height: 0;
      }
      /* Behind the dialog and inside its layer, so it also covers a window below. */
      .cr-scrim {
        z-index: -1;
      }
      .cr-scrim.cr-scrim--over {
        opacity: 0.3;
      }
      .cr-head {
        display: flex;
        flex-wrap: wrap;
        align-items: center;
        gap: 0.5rem 0.75rem;
        padding: 0.5rem 1rem;
        border-bottom: 1px solid var(--ct-border);
      }
      .cr-title {
        flex: 1 1 8rem;
        margin: 0;
        font-size: 1.125rem;
      }
      .cr-actions {
        display: flex;
        align-items: center;
        min-height: 2.375rem;
      }
      .cr-kinds {
        align-self: flex-start;
        margin: 0.75rem 1rem 0;
      }
      /* The forms are drawn for a full-width drawer; here a row of choices (Gender) wraps instead of running under the next field. */
      .cr-body ::ng-deep .checkbox-grid {
        display: flex;
        flex-wrap: wrap;
        column-gap: 1rem;
      }
      .cr-body {
        flex: 1 1 auto;
        min-height: 12rem;
        overflow-y: auto;
        padding: 1rem;
      }
    `
  ]
})
export class CreateRecordWindowComponent implements OnInit {
  /** Set through ngx-bootstrap's `initialState`, before the first check. */
  request!: CreateRecordRequest;

  @ViewChild('actions', { static: true }) private actions!: ElementRef<HTMLElement>;
  @ViewChild('form', { static: true, read: ViewContainerRef }) private formSlot!: ViewContainerRef;

  private readonly host = inject<ElementRef<HTMLElement>>(ElementRef);
  private readonly destroyRef = inject(DestroyRef);
  private readonly modalRef = inject(BsModalRef);
  private readonly forms = inject(RecordCreators);
  private readonly header = inject(ACTIONS_HEADER_HOST, { self: true }) as ActionsHeaderSlot;

  protected readonly id = `create-record-${nextId++}`;
  protected readonly creator = signal<RecordCreator>(null!);
  protected readonly failed = signal(false);
  /** A drawer or window below has its own scrim, so this one is lighter. */
  protected overAnother = false;
  private form: ComponentRef<FormBaseComponent<any>> | null = null;
  private destroyed = false;

  ngOnInit(): void {
    this.creator.set(this.request.creators[0]);
    this.header.connect(this.actions.nativeElement);
    this.destroyRef.onDestroy(() => {
      this.destroyed = true;
      this.header.disconnect();
    });
    this.holdEscape();
    const own = this.host.nativeElement.closest('modal-container');
    this.overAnother = Array.from(document.querySelectorAll('modal-container, .modal.show, .offcanvas.show')).some((el) => el !== own);
    this.show(this.creator());
  }

  protected async show(creator: RecordCreator): Promise<void> {
    if (this.form && creator === this.creator()) return;
    // A name typed in one form goes along to the other.
    const name = this.form?.instance.formGroup.get('name')?.value ?? this.request.name;
    this.creator.set(creator);
    this.failed.set(false);
    this.formSlot.clear();
    this.form = null;
    try {
      const { component, environmentInjector } = await this.forms.form(creator);
      if (this.destroyed || creator !== this.creator()) return;
      const form = this.formSlot.createComponent(component, { environmentInjector });
      this.form = form;
      if (name) form.instance.formGroup.get('name')?.setValue(name);
      form.instance.created.subscribe((record) => this.onCreated(creator, record));
      form.changeDetectorRef.markForCheck();
      setTimeout(() => form.location.nativeElement.querySelector('input:not([type=hidden])')?.focus());
    } catch (error) {
      console.error('[create-record-window] the form did not open', error);
      this.failed.set(true);
    }
  }

  private onCreated(creator: RecordCreator, record: any): void {
    this.close();
    if (record?.id) this.request.done({ creator, record });
  }

  protected close(): void {
    this.modalRef.hide();
  }

  /**
   * Escape is taken before a drawer or modal below hears it, which would close along. It closes only an untouched
   * form: typed details are easy to lose. A window on top (a list opened from this form) has its own.
   */
  private holdEscape(): void {
    const onKey = (event: KeyboardEvent) => {
      if (event.key !== 'Escape') return;
      const windows = document.querySelectorAll('modal-container');
      const top = windows[windows.length - 1];
      if (top && !top.contains(this.host.nativeElement)) return;
      event.preventDefault();
      event.stopImmediatePropagation();
      if (!this.form?.instance.formGroup.dirty) this.close();
    };
    document.addEventListener('keydown', onKey, true);
    this.destroyRef.onDestroy(() => document.removeEventListener('keydown', onKey, true));
  }
}
