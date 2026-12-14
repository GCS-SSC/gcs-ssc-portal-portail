import { isDeepStrictEqual } from 'node:util'
import type { PoolClient } from 'pg'
import type { BudgetConfig, SurveyDefinition } from '@gcs-ssc-portal-portail/forms'
import { budgetStreamOptions } from '../../app/domain/budgetStreams'
import { fail } from './http'
import { readFundingCatalogue } from './manual-funding'

function catalogueItems(items: BudgetConfig['costItems']) {
  return items.map(({ id, categoryId, label }) => ({ id, categoryId, label }))
}

export async function verifyBudgetStreams(definition: SurveyDefinition, scope: {
  agencyId: string; admin: PoolClient; portal: PoolClient
}) {
  const budgets = definition.questions.filter(question => question.type === 'budget')
  if (!budgets.some(question => question.config.sourceStreamIds)) return
  const { records } = await readFundingCatalogue(scope.admin, scope.agencyId, scope.portal)
  for (const question of budgets) {
    const { config } = question
    if (!config.sourceStreamIds) continue
    const options = budgetStreamOptions(records, config.sourceStreamIds)
    if (!options || !isDeepStrictEqual(config.categories, options.categories)
      || !isDeepStrictEqual(catalogueItems(config.costItems), catalogueItems(options.costItems)))
      fail(422, 'Budget options must match the selected agency streams', {
        details: [{
          code: 'BUDGET_STREAMS_CHANGED',
          path: `questions.${definition.questions.indexOf(question)}.config.sourceStreamIds`,
          message: 'Reopen the funding stream settings and review the selected streams.',
        }],
      })
  }
}
