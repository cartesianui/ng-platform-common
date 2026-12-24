import { Component } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { AppDatatableComponent, entityActions, entityFeature } from '@cartesianui/platform-common';

const actions: any = entityActions<any, 'Thing'>('Thing');
const { reducer }: any = entityFeature<any>('things', actions);
const page = (entities: any[]): any => actions.load({ entities, meta: { pagination: { total: entities.length } } });

/** Binds the total the way the listings do: in a template, `pagination()?.total` is null before the first answer. */
@Component({
  imports: [AppDatatableComponent],
  template: `<app-datatable columnMode="force" [rows]="rows" [count]="pagination()?.total"></app-datatable>`
})
class ListingComponent {
  state: any;
  rows: any[] = [];
  pagination = () => this.state.meta?.pagination ?? null;
}

/** A list that could not be loaded says so, and only then. */
describe('app-datatable after a failed load', () => {
  const FAILED = 'Could not load. Try again.';

  function shown(...list: any[]): { text: string; footer: string } {
    const fixture = TestBed.createComponent(ListingComponent);
    const host = fixture.componentInstance;
    host.state = list.reduce((state, action) => reducer(state, action), undefined);
    host.rows = Object.values(host.state.entities);
    fixture.detectChanges();
    const read = (css: string): string => fixture.nativeElement.querySelector(css)?.textContent.replace(/\s+/g, ' ').trim() ?? '';
    return { text: read('.empty-row'), footer: read('datatable-footer') };
  }

  it('says so, without a total', () => {
    expect(shown(actions.getAll({}), actions.getFailure({}))).toEqual({ text: FAILED, footer: '' });
  });

  it('does not say so while the first answer is on its way', () => {
    expect(shown(actions.getAll({})).text).not.toBe(FAILED);
  });

  it('does not say so for an empty answer, also after a retry', () => {
    const empty = { text: 'No records found', footer: '0 selected / 0 total' };
    expect(shown(actions.getAll({}), page([]))).toEqual(empty);
    expect(shown(actions.getAll({}), actions.getFailure({}), page([]))).toEqual(empty);
  });

  it('shows and counts rows it does have', () => {
    const fixture = TestBed.createComponent(ListingComponent);
    fixture.componentInstance.state = reducer(undefined, actions.getFailure({}));
    fixture.componentInstance.rows = [{ id: '1', dtFormatted: () => '' }];
    fixture.detectChanges();
    expect(fixture.nativeElement.querySelector('datatable-footer').textContent.replace(/\s+/g, ' ').trim()).toBe('0 selected / 1 total');
  });
});
