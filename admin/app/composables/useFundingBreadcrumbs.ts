export function useFundingBreadcrumbs() {
  return useState<{ path: string; items: { label: string; to: string }[] } | undefined>('admin-funding-breadcrumbs')
}
