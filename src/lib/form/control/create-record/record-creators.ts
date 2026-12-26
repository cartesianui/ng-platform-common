import {
  EnvironmentInjector, EnvironmentProviders, Injectable, InjectionToken, Injector, Type, createEnvironmentInjector, inject
} from '@angular/core';
import { PermissionCheckerService } from '@cartesianui/platform-core';
import type { FormBaseComponent } from '../../form-base.component';

/** The create form of one kind of record, offered by the "+" of every select box on that record's list. */
export interface RecordCreator {
  /** List URL of the boxes that offer it, without a query string: `/customers`. */
  url: string;
  /** Plain word for one record: `customer`. */
  singular: string;
  /** The user needs one of these; without any the "+" is not shown. */
  permissions: string[];
  /** The section's own create form with the providers of its feature. Fetched on the first click. */
  load: () => Promise<{ component: Type<FormBaseComponent<any>>; providers: EnvironmentProviders }>;
}

/**
 * The create forms an app offers from its select boxes. Provided by the app (`main.ts`), because this library cannot
 * know the sections. Not provided = no "+" anywhere in that app.
 */
export const RECORD_CREATORS = new InjectionToken<RecordCreator[]>('RECORD_CREATORS');

/** A record made from a box, with the form that made it. */
export interface CreatedRecord {
  creator: RecordCreator;
  record: any;
}

@Injectable({ providedIn: 'root' })
export class RecordCreators {
  private readonly creators = inject(RECORD_CREATORS, { optional: true }) ?? [];
  private readonly injector = inject(Injector);
  private readonly root = inject(EnvironmentInjector);
  /**
   * One per form, kept for the life of the app: destroying it would take the section's store feature away from the
   * section's own pages, which register the same one.
   */
  private readonly features = new Map<RecordCreator, EnvironmentInjector>();

  /** The form for a box on this list, if the app has one and the user may create such a record. */
  for(url: string | null | undefined): RecordCreator | null {
    if (!url || !this.creators.length) return null;
    const path = url.split('?')[0];
    const creator = this.creators.find((c) => c.url === path);
    if (!creator) return null;
    const permissions = this.injector.get(PermissionCheckerService);
    return creator.permissions.some((name) => permissions.isGranted(name)) ? creator : null;
  }

  async form(creator: RecordCreator): Promise<{ component: Type<FormBaseComponent<any>>; environmentInjector: EnvironmentInjector }> {
    const { component, providers } = await creator.load();
    let environmentInjector = this.features.get(creator);
    if (!environmentInjector) {
      environmentInjector = createEnvironmentInjector([providers], this.root);
      this.features.set(creator, environmentInjector);
    }
    return { component, environmentInjector };
  }
}
