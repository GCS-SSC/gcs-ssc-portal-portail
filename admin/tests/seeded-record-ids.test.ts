import { expect, test } from 'bun:test'
import { displayRecordId, readRouteId } from '@gcs-ssc-portal-portail/record-ids'
import { extensionFundingRecords, manualFundingRecords } from '../app/data/agencyFunding'
import { organizationSources } from '../app/data/organizations'
import { initialTenancy } from '../app/data/tenancy'
import { createFormsState } from '../app/domain/forms'

test('seeded Administration records have four-character Sqid bodies', () => {
  const groups = [
    ['agency', initialTenancy.agencies],
    ['person', initialTenancy.members],
    ['organization', [...organizationSources.portalOrganizations, ...organizationSources.gcsOrganizations]],
    ['agreement', organizationSources.agreements],
    ['claim', organizationSources.claims],
    ['forecast', organizationSources.forecasts],
    ['record', [...manualFundingRecords, ...extensionFundingRecords]]
  ] as const
  for (const [kind, records] of groups) {
    const ids = records.map(record => displayRecordId(kind, record.id))
    expect(new Set(ids).size).toBe(records.length)
    expect(ids.every(id => /^[A-Z]-[ACDEFHJKMNPQRTUVWXY34679]{4}$/.test(id))).toBe(true)
    expect(ids.map(id => readRouteId(kind, id))).toEqual(records.map(record => record.id))
  }
  for (const agency of initialTenancy.agencies) {
    const state = createFormsState(agency.id)
    expect(state.forms.every(form => /^M-[ACDEFHJKMNPQRTUVWXY34679]{4}$/.test(displayRecordId('form', form.id)))).toBe(true)
  }
})
