import { expect, test } from 'bun:test'
import { extensionPortalProfile, manualPortalProfile, portalProfileSchema, portalSetupSchema } from '../app/domain/portalSetup'

test('Portal setup requires bilingual content and a valid contact email', () => {
  expect(portalProfileSchema.safeParse(manualPortalProfile).success).toBe(true)
  expect(portalProfileSchema.safeParse(extensionPortalProfile).success).toBe(true)
  expect(portalProfileSchema.safeParse({ ...manualPortalProfile, welcomeFr: '  ' }).success).toBe(false)
  expect(portalProfileSchema.safeParse({ ...manualPortalProfile, email: 'portal' }).success).toBe(false)
})

test('restore preserves distinct agency profiles and rejects invalid saved envelopes', () => {
  const saved = {
    version: 1,
    profiles: {
      'agency-manual': manualPortalProfile,
      'agency-other': { ...manualPortalProfile, email: 'other@example.test' }
    }
  }
  expect(portalSetupSchema.parse(saved)).toEqual(saved)
  expect(portalSetupSchema.safeParse({ ...saved, version: 2 }).success).toBe(false)
  expect(portalSetupSchema.safeParse({ version: 1, profiles: { 'agency-manual': { email: 'invalid' } } }).success).toBe(false)
})
