import { TestBed, fakeAsync, tick } from '@angular/core/testing';
import { HttpErrorResponse } from '@angular/common/http';
import { provideMockActions } from '@ngrx/effects/testing';
import { Observable, of, throwError } from 'rxjs';

import { entityActions } from './entity-actions.util';
import { EntityEffect } from './entity-effect';

/** A failed request is logged by operation, record id and server error; the form never reaches the console. */
describe('a failed request does not log what was sent', () => {
  const TYPED = 'typed-by-the-person';
  const REFUSED = { message: 'The given data was invalid.', errors: { username: ['Already taken.'] } };
  const actions: any = entityActions<any, 'Thing'>('Thing');
  const refuse = () => throwError(() => new HttpErrorResponse({ status: 422, error: REFUSED }));
  class ThingEffect extends EntityEffect<any, any> {}

  const logged = (effectName: string, action: any): string => {
    const log = spyOn(console, 'error');
    TestBed.configureTestingModule({ providers: [provideMockActions(() => of(action))] });
    const http: any = { getAll: refuse, create: refuse, update: refuse };
    const effect: any = TestBed.runInInjectionContext(() => new (ThingEffect as any)(http, actions));
    let sent: any;
    (effect[effectName] as Observable<any>).subscribe((a) => (sent = a));
    tick();
    expect(sent.message).withContext('the screen still gets the refusal').toBe(REFUSED.message);
    expect(log).toHaveBeenCalledTimes(1);
    return JSON.stringify(log.calls.mostRecent().args);
  };

  it('on create', fakeAsync(() => {
    const line = logged('create$', actions.create({ entity: { username: 'a', password: TYPED } }));
    expect(line).toContain('create failed');
    expect(line).toContain('Already taken.');
    expect(line).not.toContain(TYPED);
  }));

  it('on update, with the record id', fakeAsync(() => {
    const line = logged('update$', actions.update({ entity: { id: 'rec-1', changes: { password: TYPED } } }));
    expect(line).toContain('rec-1');
    expect(line).toContain('Already taken.');
    expect(line).not.toContain(TYPED);
  }));

  it('on a list search', fakeAsync(() => {
    expect(logged('getAll$', actions.getAll({ criteria: { search: TYPED } }))).not.toContain(TYPED);
  }));
});
