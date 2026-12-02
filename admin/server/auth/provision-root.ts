import { readFileSync } from 'node:fs'
import { Pool } from 'pg'
import { accountInput, auditAdminAccess, insertAccount, prepareAccount } from './accounts'

async function provisionRoot() {
  const databaseUrl = process.env.ADMIN_DATABASE_URL
  if (!databaseUrl) throw new Error('Configure ADMIN_DATABASE_URL')
  const input = accountInput.safeParse(JSON.parse(readFileSync(0, 'utf8')))
  if (!input.success) throw new Error('Expected name, email and a 12–128 character password')
  const hash = await prepareAccount(input.data)
  const pool = new Pool({ connectionString: databaseUrl, connectionTimeoutMillis: 5000 })
  try {
    const db = await pool.connect()
    try {
      await db.query('BEGIN')
      await db.query('LOCK TABLE admin_root IN EXCLUSIVE MODE')
      const root = await db.query('SELECT user_id FROM admin_root')
      if (root.rowCount) throw new Error('An Admin root already exists')
      const account = await insertAccount(db, input.data, hash)
      if (!account) throw new Error('That email is already registered')
      await db.query('INSERT INTO admin_root (user_id) VALUES ($1)', [account.id])
      await auditAdminAccess(db, { actorId: account.id, action: 'root.provision', targetId: account.id })
      await db.query('COMMIT')
      return account.id
    } catch (error) {
      await db.query('ROLLBACK')
      throw error
    } finally {
      db.release()
    }
  } finally {
    await pool.end()
  }
}

if (import.meta.main) {
  provisionRoot().then(
    id => console.log(id),
    () => {
      console.error('Root provisioning failed. Check the input, migrations and whether a root already exists.')
      process.exitCode = 1
    }
  )
}
