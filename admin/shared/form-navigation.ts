export function isUnavailableFormsRoute(path: string, query: { view?: unknown; context?: unknown }) {
  if (path !== '/forms' && path !== '/forms/') return false
  if (query.view === 'other') return false
  return (query.view !== undefined && query.view !== 'publish') || typeof query.context !== 'string' || !query.context
}
