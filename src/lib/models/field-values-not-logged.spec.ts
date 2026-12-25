import { FormControl, FormGroup } from '@angular/forms';
import { DatetimeService } from '../services';
import { formatForDataTable } from './datatable.utils';
import { formatForDb, formatForForm, fromFormGroup, toFormGroup } from './form.utils';
import { formatDate, formatValue } from './formatter.utils';
import { FormatterRegistry } from './formatter.registry';

/** A field that fails to format is logged by name; what the person typed never reaches the console. */
describe('a formatting error does not log the field value', () => {
  const TYPED = 'typed-by-the-person';
  const fail = () => { throw new Error('no format'); };
  const model: any = { getValue: () => TYPED, init: () => undefined };
  const col: any = { key: 'secretField', opt: { formatter: { type: 'func', func: fail } } };
  let log: jasmine.Spy;

  beforeEach(() => (log = spyOn(console, 'error')));

  const logged = () => {
    expect(log).toHaveBeenCalledTimes(1);
    return JSON.stringify(log.calls.mostRecent().args);
  };

  it('in the form and the table', () => {
    const runs = [
      () => formatForDb(model, col, String),
      () => formatForForm(model, col, String),
      () => formatForDataTable(model, col, String),
      () => toFormGroup(model, [col], fail),
      () => fromFormGroup(model, new FormGroup({ secretField: new FormControl(TYPED) }), [col], fail)
    ];
    for (const run of runs) {
      log.calls.reset();
      run();
      expect(logged()).toContain('secretField');
      expect(logged()).not.toContain(TYPED);
    }
  });

  it('in the formatters', () => {
    spyOn(DatetimeService, 'fromISO').and.callFake(fail as any);
    formatDate('form', TYPED);
    expect(logged()).not.toContain(TYPED);

    log.calls.reset();
    spyOn(FormatterRegistry, 'get').and.returnValue(fail as any);
    formatValue('form', TYPED, { type: 'text' } as any, model);
    expect(logged()).not.toContain(TYPED);
  });
});
