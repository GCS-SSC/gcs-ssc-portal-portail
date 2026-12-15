import type { Publication } from './publication'

type Form = Publication['bundles'][number]['forms'][number]
type DistributedForm = Form & { otherForm: NonNullable<Form['otherForm']> }

export function distributeQuestionnaire(head: Publication, { publicationId, form }: {
  publicationId: string
  form: DistributedForm
}): Publication | undefined {
  if (head.retired || head.context.kind !== 'agreement') return
  const agreement = head.bundles.find(bundle => bundle.subject === 'agreement')
  const forms = agreement?.forms ?? []
  const previous = forms.find(item => item.formId === form.formId)
  if (previous && !previous.otherForm) return
  const updated = previous ? forms.map(item => item === previous ? form : item) : [...forms, form]
  const bundles: Publication['bundles'] = agreement
    ? head.bundles.map(bundle => bundle === agreement ? { ...bundle, forms: updated } : bundle)
    : [...head.bundles, { subject: 'agreement', forms: updated }]
  return { ...head, publicationId, bundles }
}
