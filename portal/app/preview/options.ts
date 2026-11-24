export interface PreviewOption {
  id: string
  label: Record<'en' | 'fr', string>
  organization?: Record<'en' | 'fr', string>
  person?: string
}

export interface PagePreview {
  options: PreviewOption[]
  resetQuery?: string[]
}
