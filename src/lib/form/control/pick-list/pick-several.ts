import { EnvironmentInjector, Injector, createComponent } from '@angular/core';
import { BsModalRef } from 'ngx-bootstrap/modal';
import { take } from 'rxjs';
import { SelectableControlComponent } from '../selectable-control.component';
import { PickListRequest, PickSeveralList } from './pick-list.types';

/**
 * Opens the pick-list window for a caller that is not a select box. `pick` gets the ticked rows in the order they were
 * ticked, each in the shape the dropdown of that box delivers. Rejects when the window's code cannot be fetched.
 *
 * The request is the one a multi select box on the same list builds: the box is made for it but never put on the page,
 * so there is one builder for the search, the includes, the columns and the limits shown.
 */
export async function openPickSeveral(injector: Injector, list: PickSeveralList, chosen: any[], pick: (rows: any[]) => void): Promise<BsModalRef> {
  const { openPickList } = await import('./pick-list-window.component');
  const box = createComponent<SelectableControlComponent<any>>(SelectableControlComponent, { environmentInjector: injector.get(EnvironmentInjector) });
  try {
    box.setInput('url', list.url);
    box.setInput('include', list.include ?? null);
    box.setInput('lookupFields', list.lookupFields ?? null);
    box.setInput('multi', true);
    // Private to the box; the bracket keeps it type-checked.
    const own: PickListRequest = box.instance['browseRequest']();
    const ref = openPickList(injector, {
      ...own,
      chosen,
      pick,
      title: `Add ${own.definition.plural ?? 'options'} to this ${list.document}`,
      chosenTag: `On this ${list.document}`,
      confirmText: (count) => `Add ${count ? count + ' ' : ''}to ${list.document}`
    });
    ref.onHidden?.pipe(take(1)).subscribe(() => box.destroy());
    return ref;
  } catch (error) {
    box.destroy();
    throw error;
  }
}
