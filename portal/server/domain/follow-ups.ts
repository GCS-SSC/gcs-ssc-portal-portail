import { defineEventHandler } from 'h3'
import { z } from 'zod'
import { applicant, applicantWrite, appendExport, getSubmission } from './applicant'
import { exact, fail, id, param, revision, sequence } from './http'

const fence = {
  revision, sequence, linkId: id, linkRevision: revision, nativeId: id, nativeSubmissionId: id, commandId: id,
}
const request = z.discriminatedUnion('action', [
  z.strictObject({ ...fence, action: z.literal('return-pickup'), returnId: id }),
  z.strictObject({ ...fence, action: z.literal('information-reply'), threadId: id.optional(), requestId: id, message: z.string().trim().min(1).max(5000) }),
]).transform(command => 'requestId' in command
  ? { ...command, threadId: command.threadId ?? command.requestId }
  : command)

export const readFollowUps = defineEventHandler(event => applicant(event, 'view', async (db, scope, _user, _publication, subjectRole) => {
  const submission = await getSubmission(db, scope, param(event, 'submissionId'))
  const entries = (await db.query(
    'SELECT sequence, revision, payload, created_at AS "createdAt" FROM business.follow_ups WHERE submission_id=$1 ORDER BY sequence',
    [submission.id],
  )).rows
  return {
    sequence: submission.sequence, revision: submission.revision, linkId: submission.link_id, linkRevision: submission.link_revision,
    nativeId: submission.native_id, nativeSubmissionId: submission.native_submission_id, entries, canRespond: subjectRole === 'manager',
  }
}, true))

export const writeFollowUp = defineEventHandler(event => applicantWrite(event, request, 'submit', async (db, scope, userId, current, input) => {
  const submission = await getSubmission(db, scope, param(event, 'submissionId'), true)
  if (!current.link.active || current.link.id !== input.linkId || current.link.revision !== input.linkRevision
    || submission.link_id !== input.linkId || submission.link_revision !== input.linkRevision
    || submission.native_id !== input.nativeId || submission.native_submission_id !== input.nativeSubmissionId)
    fail(409, 'Follow-up link changed')
  const replay = (await db.query<{ sequence: number; payload: unknown }>(
    "SELECT sequence,payload FROM business.follow_ups WHERE submission_id=$1 AND actor_id=$2 AND payload->>'commandId'=$3",
    [submission.id, 'portal:' + userId, input.commandId],
  )).rows[0]
  if (replay) {
    exact(replay.payload, input)
    return { sequence: replay.sequence, revision: input.revision }
  }
  if (submission.submission_state !== 'submitted' || submission.business_status?.terminal) fail(409, 'Submission is terminal')
  if (submission.revision !== input.revision || submission.sequence !== input.sequence) fail(409, 'Follow-up sequence changed')
  const isPickup = input.action === 'return-pickup'
  const related = isPickup ? 'returnId' : 'requestId'
  const actions = (await db.query<{ action: string; nativeRevision: number | null; threadId: string | null }>(
    `SELECT payload->>'action' AS action,payload->>'threadId' AS "threadId",(payload->>'nativeRevision')::integer AS "nativeRevision"
      FROM business.follow_ups WHERE submission_id=$1 AND revision=$2 AND payload->>$3=$4 ORDER BY sequence DESC`,
    [submission.id, input.revision, related, isPickup ? input.returnId : input.requestId],
  )).rows
  const pending = actions[0]
  if (pending?.action !== (isPickup ? 'return-offered' : 'information-requested')
    || (!isPickup && pending.threadId !== input.threadId))
    fail(409, 'Follow-up is unavailable')
  const next = input.sequence + 1
  await db.query('UPDATE business.submissions SET sequence=$2 WHERE id=$1', [submission.id, next])
  await db.query('INSERT INTO business.follow_ups (submission_id,sequence,revision,actor_id,payload) VALUES ($1,$2,$3,$4,$5)',
    [submission.id, next, input.revision, 'portal:' + userId, JSON.stringify(input)])
  await appendExport(db, submission, input.action, { ...input, sequence: next, submissionId: submission.id,
    nativeRevision: pending.nativeRevision })
  return { sequence: next, revision: input.revision }
}, true))
