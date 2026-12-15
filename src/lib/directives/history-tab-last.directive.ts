import { Directive, inject } from '@angular/core';
import { TabDirective, TabsetComponent } from 'ngx-bootstrap/tabs';

const HISTORY = 'History';

/**
 * Keeps the History tab last on every edit screen (owner, 2026-12-15). Applies by itself to every `<tabset>`.
 *
 * Templates already write it last, but `tabset` orders tabs by when they APPEAR: the ones that wait for the record
 * (`*ngIf`: Bills & Memos, Payments, Adjustments) were added after it, so History ended up second.
 */
@Directive({
  selector: 'tabset',
  standalone: true
})
export class HistoryTabLastDirective {
  constructor() {
    const tabset = inject(TabsetComponent, { self: true, optional: true });
    if (!tabset) return;

    const addTab = tabset.addTab.bind(tabset);
    tabset.addTab = (tab: TabDirective) => {
      addTab(tab);
      // Only an earlier tab can be History here: the new one gets its heading after this call, and is last already.
      const at = tabset.tabs.findIndex((t) => t !== tab && t.heading === HISTORY);
      if (at >= 0) tabset.tabs.push(...tabset.tabs.splice(at, 1));
    };
  }
}
