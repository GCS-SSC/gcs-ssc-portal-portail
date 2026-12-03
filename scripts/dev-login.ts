import { createError, defineEventHandler, setHeader } from 'h3'
import { adminFixturePersonas, devFixturePassword, fixtureAccounts, portalFixturePersonas } from './dev-fixture'

export default defineEventHandler(event => {
  const app = process.env.LOCAL_DEV_APP
  if (app !== 'admin' && app !== 'portal') throw createError({ statusCode: 404 })
  setHeader(event, 'Cache-Control', 'no-store')
  const personas = app === 'admin' ? adminFixturePersonas : portalFixturePersonas
  return {
    email: fixtureAccounts[app].email,
    password: devFixturePassword,
    personas: personas.map(({ email, role }) => ({ email, role })),
  }
})
