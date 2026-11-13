import { describe, expect, test } from 'bun:test'
import { localizedPortalPath, requiresDemoSignIn, signInReturnPath } from '../app/utils/portal-routing'

describe('locale and sign-in return links', () => {
  test('explicit French href survives English defaults and keeps draft location', () => {
    expect(localizedPortalPath('/submissions/submission-draft?form=costs&lang=fr#answers', { locale: 'en', organizationId: 'org-maple' }))
      .toBe('/submissions/submission-draft?form=costs&lang=fr&organization=org-maple#answers')
  })
  test('explicit English href survives French defaults and organization override', () => {
    expect(localizedPortalPath('/home?lang=en&organization=org-north', { locale: 'fr', organizationId: 'org-maple' }))
      .toBe('/home?lang=en&organization=org-north')
  })
  test('ordinary links inherit current language and organization', () => {
    expect(localizedPortalPath('/funding', { locale: 'fr', organizationId: 'org-maple' }))
      .toBe('/funding?lang=fr&organization=org-maple')
  })
  test('sign-in return preserves complete direct record location', () => {
    const path = '/submissions/submission-draft?organization=org-maple&lang=fr&form=costs#answers'
    expect(new URL(signInReturnPath(path), 'https://portal.example').searchParams.get('next')).toBe(path)
    expect(requiresDemoSignIn('/submissions/submission-draft')).toBe(true)
    expect(requiresDemoSignIn('/organizations/new')).toBe(true)
    expect(requiresDemoSignIn('/funding/opportunity-inclusive')).toBe(false)
    expect(requiresDemoSignIn('/register')).toBe(false)
    expect(requiresDemoSignIn('/invitations/invite-river')).toBe(false)
  })
})
