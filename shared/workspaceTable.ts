type Sort = { id: string; desc: boolean }

export type WorkspaceTableState = {
  filterValue: string
  page: number
  pageSize: number
  sorting: Sort[] | null
}

function validSort(value: unknown): value is Sort {
  return typeof value === 'object' && value !== null && 'id' in value && typeof value.id === 'string'
    && 'desc' in value && typeof value.desc === 'boolean'
}

export function readTableState(value: unknown): WorkspaceTableState | undefined {
  if (!value || typeof value !== 'object' || !('filterValue' in value) || !('page' in value)
    || !('pageSize' in value) || !('sorting' in value)) return
  const { filterValue, page, pageSize, sorting } = value
  if (typeof filterValue !== 'string' || typeof page !== 'number' || !Number.isSafeInteger(page) || page < 1
    || typeof pageSize !== 'number' || !Number.isSafeInteger(pageSize) || pageSize < 0
    || !(sorting === null || (Array.isArray(sorting) && sorting.every(validSort)))) return
  return { filterValue, page, pageSize, sorting }
}
