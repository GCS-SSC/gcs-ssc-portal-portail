export function usePortalProduction() {
  return useRuntimeConfig().public.production === true
}
