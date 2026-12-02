import { DEFAULT_ACTOR_ID, tenancySchema } from '../domain/tenancy'

export const initialTenancy = tenancySchema.parse({
  version: 1,
  agencies: [
    { id: 'agency-manual', name: 'Cedar River Funding Agency', source: 'manual' },
    { id: 'agency-extension', name: 'Maple Shore Funding Agency', source: 'extension' }
  ],
  members: [
    { id: DEFAULT_ACTOR_ID, agencyId: 'agency-manual', role: 'admin', name: 'Camille Roy', email: 'camille.roy@example.test' },
    { id: 'member-admin-design', agencyId: 'agency-manual', role: 'admin', name: 'Éloïse Martin', email: 'eloise.martin@example.test' },
    { id: 'member-admin-extension', agencyId: 'agency-extension', role: 'admin', name: 'Avery Chen', email: 'avery.chen@example.test' },
    { id: 'member-staff-manual', agencyId: 'agency-manual', role: 'staff', name: 'Morgan Lee', email: 'morgan.lee@example.test' }
  ]
})
