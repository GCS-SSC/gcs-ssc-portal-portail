import { sql } from 'kysely'
import type { Migration } from 'kysely'

const agreements = [
  { id: '1304', submissions: ['2064', '2069'], returnSubject: 'claim', claimQuestion: 'Please confirm which accessibility supplies were purchased for the workshops.',
    forecastQuestion: 'Can you confirm the expected timing of the remaining workshop costs?',
    returnMessage: 'Please separate the accessibility supplies from the workshop delivery expenses.' },
  { id: '2061', submissions: ['2045', '2048'], returnSubject: 'forecast', claimQuestion: 'Please clarify which mobile hub visits are covered by this claim.',
    forecastQuestion: 'Can you confirm when the mobile hub equipment will be delivered?',
    returnMessage: 'Please update the monthly forecast to reflect the new equipment delivery date.' },
]

export async function seedManualFinancialFollowUps(db: Parameters<Migration['up']>[0]) {
  for (const agreement of agreements) {
    const { rows } = await sql<{ id: string; revision: number; sequence: number; terminal: boolean; subject: 'claim' | 'forecast' }>`
      SELECT s.id, s.revision, s.sequence, s.subject, l.terminal FROM business.submissions s
      JOIN business.submission_lifecycle l ON l.id=s.id
      WHERE agency_id='1301' AND organization_id='1305' AND context_id=${agreement.id}
        AND s.id=ANY(${agreement.submissions}::text[]) AND subject IN ('claim','forecast') AND submission_state='submitted' AND native_id IS NULL
        AND EXISTS (SELECT 1 FROM business.exports e WHERE e.submission_id=s.id AND e.revision=s.revision AND e.kind='submission')
      ORDER BY s.id FOR UPDATE OF s`.execute(db)
    for (const row of rows) {
      const threadId = 'seed-manual-thread-' + row.id
      const requestId = 'seed-manual-question-' + row.id
      const returnId = 'seed-manual-return-' + row.id
      const events = [
        { action: 'information-requested', threadId, requestId, reviewerName: 'Morgan Lee',
          message: row.subject === 'claim' ? agreement.claimQuestion : agreement.forecastQuestion },
        ...(row.subject === 'forecast' || row.terminal ? [{ action: 'information-closed', threadId, requestId }] : []),
        ...(!row.terminal && row.subject === agreement.returnSubject
          ? [{ action: 'return-offered', returnId, nativeRevision: 1, message: agreement.returnMessage, reviewerName: 'Samira Roy' }] : []),
      ]
      let sequence = row.sequence
      for (const event of events) {
        const commandId = 'seed-manual-' + event.action + '-' + row.id
        const result = await sql`
          INSERT INTO business.follow_ups (submission_id, sequence, revision, actor_id, payload)
          SELECT ${row.id}, ${sequence + 1}, ${row.revision}, 'agency:1301', ${JSON.stringify({ ...event, commandId })}::jsonb
          WHERE NOT EXISTS (SELECT 1 FROM business.follow_ups
            WHERE submission_id=${row.id} AND (payload->>'commandId'=${commandId}
              OR (payload ? 'returnId' AND ${event.action}='return-offered')))
          RETURNING sequence`.execute(db)
        if (result.rows.length) sequence++
      }
      if (sequence !== row.sequence) {
        await sql`UPDATE business.submissions SET sequence=${sequence} WHERE id=${row.id}`.execute(db)
      }
    }
  }
}
