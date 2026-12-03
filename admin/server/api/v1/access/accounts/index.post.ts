import { createError, defineEventHandler, readValidatedBody, setResponseStatus } from 'h3'
import { requireAdminAccess } from '../../../../auth/access'
import { accountInput, auditAdminAccess, insertAccount, prepareAccount } from '../../../../auth/accounts'
import { requireSameOrigin, withAuthTransaction } from '../../../../auth/request'

export default defineEventHandler(async (event) => {
  requireSameOrigin(event)
  await requireAdminAccess(event, { action: 'manage-access' })
  const input = await readValidatedBody(event, accountInput.parse)
  const hash = await prepareAccount(input)
  const account = await withAuthTransaction(async (db) => {
    const actor = await requireAdminAccess(event, { action: 'manage-access' }, db)
    const created = await insertAccount(db, input, hash)
    if (!created) throw createError({ statusCode: 409, statusMessage: 'Account already exists' })
    await auditAdminAccess(db, { actorId: actor.userId, action: 'account.create', targetId: created.id })
    return created
  })
  setResponseStatus(event, 201)
  return account
})
