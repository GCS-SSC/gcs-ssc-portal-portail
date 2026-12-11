export function useFundingBreadcrumbs() {
  return useState<{ path: string; stream: boolean; items: { label: string; to: string }[] } | undefined>('admin-funding-breadcrumbs')
}
