import { createError, defineEventHandler, setHeader } from 'h3'
import { devFixturePassword, fixtureAccounts } from './dev-fixture'

export default defineEventHandler(event => {
  const app = process.env.LOCAL_DEV_APP
  if (app !== 'admin' && app !== 'portal') throw createError({ statusCode: 404 })
  setHeader(event, 'Cache-Control', 'no-store')
  return { email: fixtureAccounts[app].email, password: devFixturePassword }
})
