import { z } from 'zod'
import { agencyIdSchema } from './tenancy'

export const displayNameLimit = 100
export const welcomeLimit = 500
export const contactEmailLimit = 254

export const portalProfileSchema = z.strictObject({
  displayEn: z.string().min(1).max(displayNameLimit).refine(value => value.trim().length > 0),
  displayFr: z.string().min(1).max(displayNameLimit).refine(value => value.trim().length > 0),
  welcomeEn: z.string().min(1).max(welcomeLimit).refine(value => value.trim().length > 0),
  welcomeFr: z.string().min(1).max(welcomeLimit).refine(value => value.trim().length > 0),
  email: z.string().trim().max(contactEmailLimit).pipe(z.email())
})

export type PortalProfile = z.infer<typeof portalProfileSchema>

export const portalSetupSchema = z.strictObject({
  version: z.literal(1),
  profiles: z.record(agencyIdSchema, portalProfileSchema)
})

export const manualPortalProfile: PortalProfile = {
  displayEn: 'Cedar River Funding Portal',
  displayFr: 'Portail de financement de la Rivière-Cedar',
  welcomeEn: 'Welcome. Manage your funding agreements and applications here.',
  welcomeFr: 'Bienvenue. Gérez ici vos ententes de financement et vos demandes.',
  email: 'portal@cedar-river.example.test'
}

export const extensionPortalProfile: PortalProfile = {
  displayEn: 'Maple Shore Funding Portal',
  displayFr: 'Portail de financement de la Rive-de-l’Érable',
  welcomeEn: 'Welcome to Maple Shore. Find your funding agreements and track your activity.',
  welcomeFr: 'Bienvenue à la Rive-de-l’Érable. Consultez vos ententes de financement et suivez vos activités.',
  email: 'portal@maple-shore.example.test'
}
