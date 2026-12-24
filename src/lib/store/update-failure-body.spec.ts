import { Injector } from '@angular/core';
import { TestBed, fakeAsync, tick } from '@angular/core/testing';
import { HttpErrorResponse, provideHttpClient } from '@angular/common/http';
import { provideMockActions } from '@ngrx/effects/testing';
import { Store, provideState, provideStore } from '@ngrx/store';
import { Observable, of, throwError } from 'rxjs';

import { entityActions } from './entity-actions.util';
import { EntityEffect } from './entity-effect';
import { entityFeature } from './entity-feature.util';
import { EntitySandbox } from './entity-sandbox';

/** A refused update keeps the server's reply, so a screen can tell one refusal from another by its status. */
describe('a failed update keeps the response body', () => {
  const actions: any = entityActions<any, 'Thing'>('Thing');
  const feature: any = entityFeature<any>('things', actions);
  const REFUSED = { message: 'SO-1 has changed since you opened it.', __status: 409 };

  // the sandbox builds the session service, which reads this global
  let before: any;
  beforeEach(() => {
    before = (globalThis as any).cartesian;
    (globalThis as any).cartesian = { session: {} };
  });
  afterEach(() => ((globalThis as any).cartesian = before));

  it('the effect hands the body on', fakeAsync(() => {
    TestBed.configureTestingModule({ providers: [provideMockActions(() => of(actions.update({ entity: { id: '1', changes: {} } })))] });
    const http: any = { update: () => throwError(() => new HttpErrorResponse({ status: 409, error: REFUSED })) };
    class ThingEffect extends EntityEffect<any, any> {}
    const effect: any = TestBed.runInInjectionContext(() => new (ThingEffect as any)(http, actions));
    let sent: any;
    (effect.update$ as Observable<any>).subscribe((action) => (sent = action));
    tick();
    expect(sent.type).toBe(actions.updateFailure.type);
    expect(sent.body).toEqual(REFUSED);
  }));

  it('the sandbox shows it while the update stands failed, and only then', () => {
    TestBed.configureTestingModule({ providers: [provideHttpClient(), provideStore(), provideState(feature)] });
    const store = TestBed.inject(Store);
    const sandbox: any = TestBed.runInInjectionContext(
      () => new EntitySandbox<any>(store, TestBed.inject(Injector), { selectors: feature, actions, model: Object } as any)
    );
    expect(sandbox.updateErrorBody()).toBeNull();
    store.dispatch(actions.updateFailure({ errors: null, message: 'x', body: REFUSED }));
    expect(sandbox.updateErrorBody()).toEqual(REFUSED);
    store.dispatch(actions.update({ entity: { id: '1', changes: {} } }));
    expect(sandbox.updateErrorBody()).toBeNull();
    store.dispatch(actions.updateFailure({ errors: null, message: 'x' }));
    expect(sandbox.updateErrorBody()).withContext('a dispatcher that sends no body').toBeNull();
  });
});
