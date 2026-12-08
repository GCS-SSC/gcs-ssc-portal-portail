export const devFixturePassword = 'gcs-local-dev-password'

export const fixtureAccounts = {
  admin: { id: '1310', email: 'demo-admin@example.test' },
  portal: { id: '1311', email: 'demo-applicant@example.test' },
}

export const portalFixtureMembers = [
  { id: '1320', email: 'demo-contributor@example.test', name: 'Demo Contributor', role: 'contributor' },
  { id: '1321', email: 'demo-viewer@example.test', name: 'Demo Viewer', role: 'viewer' },
] as const

export const portalFixturePersonas = [
  { ...fixtureAccounts.portal, name: 'Demo Applicant', role: 'owner' },
  ...portalFixtureMembers,
] as const

export const adminFixtureStaff = [
  { id: '1322', email: 'demo-agency-admin@example.test', name: 'Demo Agency Administrator', role: 'administrator' },
  { id: '1323', email: 'demo-agency-editor@example.test', name: 'Demo Agency Editor', role: 'editor' },
  { id: '1324', email: 'demo-agency-viewer@example.test', name: 'Demo Agency Viewer', role: 'viewer' },
] as const

export const adminFixturePersonas = [
  { ...fixtureAccounts.admin, role: 'root' },
  ...adminFixtureStaff,
] as const
