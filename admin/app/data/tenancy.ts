import { DEFAULT_ACTOR_ID, tenancySchema } from '../domain/tenancy'

export const initialTenancy = tenancySchema.parse({
  version: 1,
  agencies: [
    { id: '801', name: 'Cedar River Funding Agency', source: 'manual' },
    { id: '802', name: 'Maple Shore Funding Agency', source: 'extension' }
  ],
  members: [
    { id: DEFAULT_ACTOR_ID, agencyId: '801', role: 'admin', name: 'Camille Roy', email: 'camille.roy@example.test' },
    { id: '803', agencyId: '801', role: 'admin', name: 'Éloïse Martin', email: 'eloise.martin@example.test' },
    { id: '804', agencyId: '802', role: 'admin', name: 'Avery Chen', email: 'avery.chen@example.test' },
    { id: '805', agencyId: '801', role: 'staff', name: 'Morgan Lee', email: 'morgan.lee@example.test' }
  ]
})
