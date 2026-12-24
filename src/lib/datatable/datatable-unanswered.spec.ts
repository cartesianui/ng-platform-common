import { TestBed } from '@angular/core/testing';
import { AppDatatableComponent, LIST_NOT_LOADED, entityActions, entityFeature } from '@cartesianui/platform-common';

/** A list that has not answered yet must not read as an empty one. */
describe('app-datatable before the first answer', () => {
  /** What the table shows for these inputs; `then` is a later change of them. */
  function shown(inputs: Record<string, unknown>, then?: Record<string, unknown>): { empty: boolean; total: string } {
    const fixture = TestBed.createComponent(AppDatatableComponent);
    fixture.componentRef.setInput('columnMode', 'force');
    for (const set of [inputs, then ?? {}]) {
      Object.entries(set).forEach(([key, value]) => fixture.componentRef.setInput(key, value));
      fixture.detectChanges();
    }
    const el: HTMLElement = fixture.nativeElement;
    return {
      empty: (el.querySelector('.empty-row')?.textContent ?? '').includes('No records found'),
      total: el.querySelector('datatable-footer')?.textContent?.replace(/\s+/g, ' ').trim() ?? ''
    };
  }

  it('shows neither the empty text nor a total while the total is unknown', () => {
    expect(shown({ rows: [], count: undefined })).toEqual({ empty: false, total: '' });
  });

  it('shows both once an empty answer arrives', () => {
    expect(shown({ rows: [], count: undefined }, { count: 0 })).toEqual({ empty: true, total: '0 selected / 0 total' });
  });

  it('hides them again while an empty list asks again', () => {
    expect(shown({ rows: [], count: 0 }, { count: undefined })).toEqual({ empty: false, total: '' });
  });

  it('shows the empty text for a host that passes no total', () => {
    expect(shown({ rows: [] })).toEqual({ empty: true, total: '0 selected / 0 total' });
  });

  it('counts the rows on hand when there is no total', () => {
    expect(shown({ rows: [{ dtFormatted: () => '' }], count: undefined }).total).toBe('0 selected / 1 total');
  });
});

describe('the total an entity list keeps', () => {
  const actions: any = entityActions<any, 'Thing'>('Thing');
  const { reducer }: any = entityFeature<any>('things', actions);
  const run = (...list: any[]): any => list.reduce((state, action) => reducer(state, action), undefined);
  const total = (state: any): number | undefined => state.meta?.pagination?.total;
  const paged = (entities: any[], n: number): any => actions.load({ entities, meta: { pagination: { total: n } } });

  it('is unknown until the first answer, and marked not loaded after a failure', () => {
    expect(total(run(actions.getAll({})))).toBeUndefined();
    expect(total(run(actions.getAll({}), actions.getFailure({})))).toBe(LIST_NOT_LOADED);
  });

  it('is unknown again when an empty list asks again, and marked not loaded on a failure', () => {
    expect(total(run(paged([], 0)))).toBe(0);
    expect(total(run(paged([], 0), actions.getAll({})))).toBeUndefined();
    expect(total(run(paged([], 0), actions.getAll({}), actions.getFailure({})))).toBe(LIST_NOT_LOADED);
  });

  it('stays with the rows while a list with rows asks again', () => {
    expect(total(run(paged([{ id: '1' }], 40), actions.getAll({})))).toBe(40);
  });

  it('is the number of rows for an answer without pagination', () => {
    expect(total(run(actions.load({ entities: [], meta: undefined })))).toBe(0);
    expect(total(run(actions.load({ entities: [{ id: '1' }], meta: undefined })))).toBe(1);
  });
});
