import { validateAnswers } from '../survey/index'
import type { Bundle, BundleContext, DemoState, Status, Bilingual } from './models'
import { can } from './permissions'

export class DomainError extends Error {
  constructor(public code: 'permission' | 'not-found' | 'transition' | 'closed' | 'validation', message: string) { super(message); this.name = 'DomainError' }
}
export function nextId(state: DemoState, prefix: string): string { return `${prefix}-${state.nextId++}` }
export function validateBundle(bundle: Bundle): Record<string, Record<string, string>> {
  const errors: Record<string, Record<string, string>> = {}
  for (const form of bundle.forms) {
    const issues = validateAnswers(form.definition, bundle.answers[form.id] ?? {}, 'submit')
    if (Object.keys(issues).length) errors[form.id] = issues
  }
  return errors
}
function getBundle(state: DemoState, bundleId: string): Bundle {
  const bundle = state.bundles.find(item => item.id === bundleId)
  if (!bundle) throw new DomainError('not-found', 'Submission not found')
  return bundle
}
function authorize(state: DemoState, bundle: Bundle, actorId: string, action: Parameters<typeof can>[2]) {
  if (!can(state, { organizationId: bundle.organizationId, personId: actorId, subjectId: bundle.subjectId, context: bundle.context }, action)) throw new DomainError('permission', 'This action requires an explicit business grant')
}
function changeStatus(state: DemoState, bundle: Bundle, status: Status, actorId: string, now: string, note: Bilingual) {
  bundle.status = status; bundle.updatedAt = now
  bundle.history.push({ id: nextId(state, 'event'), at: now, status, actorId, note })
}
export function createBundle({ state, templateId, context, actorId, organizationId, now = new Date().toISOString() }: { state: DemoState; templateId: string; context: BundleContext; actorId: string; organizationId: string; now?: string }): Bundle {
  const template = state.templates.find(item => item.id === templateId)
  if (!template) throw new DomainError('not-found', 'Template not found')
  if (!can(state, { organizationId, personId: actorId, subjectId: template.subjectId, context }, 'create')) throw new DomainError('permission', 'A Contributor grant is required')
  if (context.kind === 'agreement') {
    const agreement = state.agreements.find(a => a.id === context.agreementId)
    if (!agreement?.templateIds.includes(templateId)) throw new DomainError('not-found', 'Form bundle is not available for this agreement')
  } else {
    const opportunity = state.opportunities.find(o => o.id === context.opportunityId)
    if (opportunity?.templateId !== templateId) throw new DomainError('not-found', 'Form bundle does not match the opportunity')
    if (opportunity.closed) throw new DomainError('closed', 'This opportunity is closed')
  }
  const bundle: Bundle = { id: nextId(state, 'submission'), organizationId, subjectId: template.subjectId, context: structuredClone(context), title: structuredClone(template.title), status: 'draft', forms: structuredClone(template.forms), answers: Object.fromEntries(template.forms.map(form => [form.id, {}])), attachments: [], history: [], requests: [], outcome: null, submitted: null, createdAt: now, updatedAt: now }
  changeStatus(state, bundle, 'draft', actorId, now, { en: 'Draft created', fr: 'Brouillon créé' })
  state.bundles.push(bundle)
  return bundle
}
type BundleAction = { state: DemoState; bundleId: string; actorId: string; now?: string }
export function submitBundle({ state, bundleId, actorId, now = new Date().toISOString() }: BundleAction): Bundle {
  const bundle = getBundle(state, bundleId)
  authorize(state, bundle, actorId, 'submit')
  if (bundle.status !== 'draft') throw new DomainError('transition', 'Only drafts can be submitted')
  const context = bundle.context
  if (context.kind === 'application' && state.opportunities.find(o => o.id === context.opportunityId)?.closed) throw new DomainError('closed', 'This opportunity is closed')
  if (Object.keys(validateBundle(bundle)).length) throw new DomainError('validation', 'Complete the required form fields')
  bundle.submitted = structuredClone({ forms: bundle.forms, answers: bundle.answers, attachments: bundle.attachments, at: now })
  changeStatus(state, bundle, 'submitted', actorId, now, { en: 'Submitted (simulated)', fr: 'Soumis (simulation)' })
  return bundle
}
export function withdrawBundle({ state, bundleId, actorId, now = new Date().toISOString() }: BundleAction): Bundle {
  const bundle = getBundle(state, bundleId)
  authorize(state, bundle, actorId, 'withdraw')
  if (bundle.status !== 'submitted') throw new DomainError('transition', 'Withdrawal is only available before review starts')
  changeStatus(state, bundle, 'withdrawn', actorId, now, { en: 'Withdrawn by organization', fr: 'Retiré par l’organisation' })
  return bundle
}
export function deleteDraft({ state, bundleId, actorId }: BundleAction): void {
  const bundle = getBundle(state, bundleId)
  authorize(state, bundle, actorId, 'delete')
  if (bundle.status !== 'draft') throw new DomainError('transition', 'Only drafts can be deleted')
  state.bundles.splice(state.bundles.indexOf(bundle), 1)
}
export function sendResponse({ state, bundleId, requestId, text, actorId, now = new Date().toISOString() }: BundleAction & { requestId: string; text: string }): Bundle {
  const bundle = getBundle(state, bundleId)
  authorize(state, bundle, actorId, 'send-response')
  if (bundle.status !== 'information-requested') throw new DomainError('transition', 'No response is currently requested')
  const request = bundle.requests.find(item => item.id === requestId)
  if (!request) throw new DomainError('not-found', 'Information request not found')
  if (!text.trim()) throw new DomainError('validation', 'Enter a response')
  request.responses.push({ id: nextId(state, 'response'), text, sentAt: now, actorId }); request.responseDraft = ''
  changeStatus(state, bundle, 'under-review', actorId, now, { en: 'Information-request response sent (simulated)', fr: 'Réponse à la demande de renseignements envoyée (simulation)' })
  return bundle
}
