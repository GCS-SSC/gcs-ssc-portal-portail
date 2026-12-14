import { defineConfig } from 'vitest/config'

const apiErrorSources = 'packages/gcs-common-api-errors/{index,server/h3}.ts'
const floors = { lines: 80, statements: 80, functions: 80, branches: 80 }
const formSources = '{packages/portal-portail-forms/src/{builder,json,money},shared/forms/{preview-presentation,respondent-presentation}}.ts'
const authorizationSources = 'packages/gcs-common-authorization/src/**/*.ts'
const authorizationContracts = 'shared/auth/**/*.ts'
const adminSources = 'admin/app/domain/**/*.ts'
const recordIdSources = 'packages/portal-portail-record-ids/index.ts'
const publicationSources = 'workspaces/publication/index.ts'
const portalSources = 'portal/app/domain/**/*.ts'

export default defineConfig({
  resolve: { alias: { 'bun:test': 'vitest' } },
  test: {
    allowOnly: false,
    include: ['packages/gcs-common-audit/tests/**/*.test.ts', 'packages/gcs-common-api-errors/tests/**/*.test.ts', 'packages/gcs-common-authorization/tests/**/*.test.ts', 'packages/portal-portail-forms/tests/**/*.test.ts', 'admin/tests/**/*.test.ts', 'portal/tests/**/*.test.ts', 'packages/portal-portail-record-ids/tests/**/*.test.ts', 'workspaces/publication/tests/**/*.test.ts', 'tests/unit/**/*.test.ts'],
    coverage: {
      provider: 'v8',
      include: ['shared/opportunityFilters.ts', authorizationSources, authorizationContracts, formSources, adminSources, portalSources, recordIdSources, apiErrorSources, publicationSources],
      reporter: ['text', 'json-summary'],
      thresholds: {
        ...floors,
        [authorizationSources]: floors,
        [authorizationContracts]: floors,
        [formSources]: floors,
        [adminSources]: floors,
        [portalSources]: floors,
        [recordIdSources]: floors,
        [publicationSources]: floors,
        [apiErrorSources]: floors
      }
    }
  }
})
