export const portalRoles = ['viewer', 'contributor', 'manager'] as const
export type PortalRole = typeof portalRoles[number]
export type PortalAction = 'view' | 'edit' | 'submit'
export const portalActions: Readonly<Record<PortalRole, readonly PortalAction[]>> = {
  viewer: ['view'],
  contributor: ['view', 'edit'],
  manager: ['view', 'edit', 'submit'],
}
export const membershipRoles = ['owner', 'member'] as const
export type MembershipRole = typeof membershipRoles[number]

export type PortalSubject =
  | { kind: 'opportunity', agencyId: string, id: string, subject?: string }
  | { kind: 'agreement', agencyId: string, id: string, subject?: string }

export type PortalGrantScope = {
  agencyId: string
  kind: PortalSubject['kind']
  recordId: string
  subject: string
}

export type PortalAccess =
  | { action: 'identity' }
  | { action: 'member' | 'manage-members', organizationId: string }
  | { action: PortalAction, organizationId: string, subject: PortalSubject }

export function scopeForPortalSubject(subject: PortalSubject): PortalGrantScope {
  return {
    agencyId: subject.agencyId,
    kind: subject.kind,
    recordId: subject.kind === 'agreement' ? subject.id : '',
    subject: subject.subject ?? (subject.kind === 'agreement' ? 'agreement' : 'application')
  }
}
