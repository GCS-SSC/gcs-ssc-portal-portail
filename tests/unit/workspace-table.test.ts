import { expect, test } from 'bun:test'
import { readTableState } from '../../shared/workspaceTable'

test('table navigation retains controls without caching the records from the event', () => {
  const state = { filterValue: 'Projet', page: 2, pageSize: 25, sorting: [{ id: 'name', desc: false }] }
  expect(readTableState({ ...state, visibleRows: [{ original: { id: '123' } }] })).toEqual(state)
  const all = { filterValue: '', page: 1, pageSize: 0, sorting: null }
  expect(readTableState(all)).toEqual(all)
  expect(readTableState(null)).toBeUndefined()
  expect(readTableState({})).toBeUndefined()
  for (const invalid of [{ page: 0 }, { pageSize: -1 }, { page: 1.5 }, { filterValue: 1 },
    { sorting: [null] }, { sorting: [{ id: 'name', desc: 'false' }] }]) {
    expect(readTableState({ ...state, ...invalid })).toBeUndefined()
  }
})
