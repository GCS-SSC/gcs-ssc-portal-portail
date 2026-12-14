import { isDeepStrictEqual } from 'node:util'
import type { ApplicationSetup, ApplicationSetupCommand } from '../../app/domain/applicationSetup'
import { applicationSetup } from '../../app/domain/applicationSetup'
import { fail } from './http'

type Criteria = { en: string; fr: string }
const checksVersion = 1

export function currentSetup(value?: unknown) {
  if (!value) return applicationSetup.parse({ revision: 0, forms: [], acknowledged: false, published: false })
  const setup = applicationSetup.parse(value)
  if (setup.acknowledgedVersion !== checksVersion) setup.acknowledged = false
  return setup
}

export function releaseMatches(setup: ApplicationSetup, selection: {
  revision?: number; forms: ApplicationSetup['forms']; eligibility?: Criteria
}) {
  return setup.published && setup.acknowledged && setup.acknowledgedVersion === checksVersion
    && selection.revision === setup.revision && !!setup.eligibility
    && isDeepStrictEqual(setup.eligibility, selection.eligibility)
    && isDeepStrictEqual(setup.forms, selection.forms)
}

export function nextSetup(current: ApplicationSetup, input: ApplicationSetupCommand, options: {
  actor: string; now: string; eligibility?: Criteria
}) {
  const { actor, now, eligibility } = options
  const { action, forms, acknowledged, workingDefinition } = input
  if (current.revision !== input.expectedRevision || current.revision === 2147483647)
    fail(409, 'Application revision changed')
  if (current.published !== (action === 'unpublish')) fail(409, 'Application publication state changed')
  if (action === 'unpublish' && (!isDeepStrictEqual(forms, current.forms)
    || acknowledged !== current.acknowledged || workingDefinition)) fail(409, 'Published application changed')
  const published = action === 'publish'
  if (published && (!forms.length || !acknowledged || workingDefinition || !eligibility?.en.trim() || !eligibility.fr.trim()))
    fail(422, 'Complete eligibility, required checks and questionnaires before publication')
  return applicationSetup.parse({
    revision: current.revision + 1, forms, acknowledged, published,
    createdAt: current.createdAt ?? now, updatedAt: now, updatedBy: actor,
    ...(workingDefinition && { workingDefinition }),
    ...(acknowledged && {
      acknowledgedVersion: checksVersion,
      acknowledgedAt: current.acknowledged ? current.acknowledgedAt : now,
      acknowledgedBy: current.acknowledged ? current.acknowledgedBy : actor,
    }),
    ...(published && { publishedAt: now, publishedBy: actor, eligibility }),
  })
}
