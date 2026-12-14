export const agencySources = ['manual', 'connected'] as const
export type AgencySource = typeof agencySources[number]

export const adminRoles = ['viewer', 'editor', 'administrator'] as const
export type AdminRole = typeof adminRoles[number]
export const adminActions: Readonly<Record<AdminRole, readonly ('read' | 'write')[]>> = {
  viewer: ['read'],
  editor: ['read', 'write'],
  administrator: ['read', 'write'],
}

export type AdminAccess =
  | { action: 'identity' | 'manage-access' | 'read-audit' }
  | { action: 'read' | 'write', agencyId: string }

export const integrationOperations = ['connection:read'] as const
export type IntegrationOperation = typeof integrationOperations[number]
