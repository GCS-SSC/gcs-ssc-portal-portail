import { defineGcsAuditOwnership, defineGcsExtension } from '@gcs-ssc/extensions'
import { DELIVERY_TABLE, EXPORT_TABLE, EXTENSION_KEY } from './server/config.ts'

export default defineGcsExtension({
  key: EXTENSION_KEY,
  sdkVersion: '^0.4.0',
  name: { en: 'GCS–SSC Portal', fr: 'Portail GCS–SSC' },
  description: {
    en: 'Receives Portal submission evidence and supports linked financial submission receipts.',
    fr: 'Reçoit les éléments de preuve du Portail et prend en charge les reçus de soumission financière liés.'
  },
  configurationScope: 'agency',
  requiredHostCapabilities: [
    'agency-only-configuration', 'server-handlers', 'server-handler-rbac', 'migrations',
    'audit-ownership', 'extension-lifecycle-hooks', 'background-queue', 'scheduled-agreement-import'
  ],
  auditOwnership: defineGcsAuditOwnership([
    { table: EXPORT_TABLE, owner: { kind: 'owner', owner: 'agency', column: 'agency_id' } },
    { table: DELIVERY_TABLE, owner: { kind: 'owner', owner: 'agency', column: 'agency_id' } }
  ]),
  nitroPlugin: './server/import-queue.ts',
  migrations: [{ path: './server/migrations/0001_delivery.ts' }],
  serverHandlers: [
    {
      route: '/agencies/[agencyId]/status',
      method: 'get',
      rbac: { subject: 'agency', action: 'delete', agency: { param: 'agencyId' } },
      path: './server/api/status.get.ts'
    },
    {
      route: '/agencies/[agencyId]/publish-context',
      method: 'post',
      rbac: { subject: 'agency', action: 'delete', agency: { param: 'agencyId' } },
      path: './server/api/publish-agency-context.post.ts'
    },
    {
      route: '/agencies/[agencyId]/opportunities/[opportunityId]/publish-context',
      method: 'post',
      rbac: {
        subject: 'transfer_payment', action: 'update',
        entity: { target: 'opportunity', param: 'opportunityId' }
      },
      path: './server/api/publish-context.post.ts'
    }
  ]
})
