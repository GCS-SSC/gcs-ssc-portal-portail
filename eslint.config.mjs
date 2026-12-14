import typescriptParser from '@typescript-eslint/parser'
import typescriptPlugin from '@typescript-eslint/eslint-plugin'
import vueParser from 'vue-eslint-parser'
import recordIdPresentation from './eslint-rules/record-id-presentation.js'
import sharedPlugin from 'gcs-common-lint'
import requireAuthorizationGuard from './eslint-rules/authorization-policy.js'
import noRawTables from './eslint-rules/no-raw-tables.js'
import approvedUiComposition from './eslint-rules/approved-ui-composition.js'
import workspaceBoundaries from './eslint-rules/workspace-boundaries.js'

const source = '{admin,portal,shared,packages,workspaces,scripts,tests}/**/*'
const browser = '{admin,portal}/{app,shared}/**/*'
const extensions = '{js,mjs,cjs,jsx,ts,mts,cts,tsx,vue}'
const typescript = '{ts,mts,cts,tsx}'

export default [
  {
    ignores: ['**/.nuxt*/', '**/.output*/', '**/.data/', '**/.nitro/', '**/dist/', '**/coverage/', '**/test-results/', '**/playwright-report/', '**/.audit/', 'packages/gcs-ssc-*/**']
  },
  {
    files: [`${source}.${extensions}`],
    linterOptions: { noInlineConfig: true },
    plugins: {
      local: {
        rules: {
          'workspace-boundaries': workspaceBoundaries,
          'no-raw-tables': noRawTables,
          'approved-ui-composition': approvedUiComposition,
          'record-id-presentation': recordIdPresentation,
          ...sharedPlugin.rules
        }
      }
    },
    rules: { 'local/workspace-boundaries': 'error' }
  },
  {
    files: [`${source}.${extensions}`],
    ignores: ['packages/gcs-common-authorization/**', '{admin,portal}/server/auth/access.ts'],
    rules: { 'local/no-direct-authorize': 'error' }
  },
  {
    files: [`${source}.${typescript}`, '{vitest,playwright}.config.ts'],
    languageOptions: { parser: typescriptParser }
  },
  {
    files: [`${source}.jsx`],
    languageOptions: { parserOptions: { ecmaFeatures: { jsx: true } } }
  },
  {
    files: [`${source}.vue`],
    languageOptions: { parser: vueParser, parserOptions: { parser: typescriptParser } }
  },
  {
    files: [`${browser}.${extensions}`, `{shared,packages}/**/*.${extensions}`],
    ignores: ['packages/gcs-common-authorization/**', 'packages/gcs-common-lint/**'],
    rules: {
      'local/no-server-secrets': 'error',
      'no-restricted-globals': ['error', {
        globals: ['process', 'Bun', 'Deno'].map(name => ({ name, message: 'Read server environment variables from server code.' })),
        checkGlobalObject: true
      }]
    }
  },
  {
    files: [`${browser}.${extensions}`, `shared/**/*.${extensions}`],
    rules: {
      'local/record-id-presentation': 'error',
      'local/approved-ui-composition': 'error',
      'local/no-raw-tables': 'error',
      'no-restricted-imports': ['error', {
        paths: [{ name: 'sqids', message: 'Use the shared record-ids package for entity prefixes and the approved alphabet.' }]
      }]
    }
  },
  {
    files: ['shared/components/WorkspaceTable.vue'],
    rules: { 'local/no-raw-tables': ['error', { allowGcds: true }] }
  },
  {
    files: [`{admin,portal}/{app,server}/**/*.${extensions}`],
    rules: {
      'no-restricted-syntax': ['error',
        { selector: 'ImportSpecifier[imported.name="randomUUID"]', message: 'Allocate record IDs in PostgreSQL. Use Nano ID for opaque identifiers.' },
        { selector: 'CallExpression[callee.property.name="randomUUID"]', message: 'Allocate record IDs in PostgreSQL. Use Nano ID for opaque identifiers.' }
      ]
    }
  },
  {
    files: ['{admin,portal}/nuxt.config.{js,mjs,cjs,ts,mts,cts}'],
    rules: { 'local/no-server-secrets': ['error', { mode: 'nuxt-config' }], 'local/record-id-presentation': 'error' }
  },
  {
    files: [`{admin,portal}/server/{api,routes}/**/*.${extensions}`],
    plugins: { gcs: { rules: { 'require-authorization-guard': requireAuthorizationGuard } } },
    rules: { 'gcs/require-authorization-guard': 'error' }
  },
  {
    files: [
      `{admin,portal}/server/**/*.${typescript}`,
      `{admin,portal}/app/components/production/**/*.vue`,
      `{packages,workspaces,scripts,tests}/**/*.${typescript}`
    ],
    plugins: { '@typescript-eslint': typescriptPlugin },
    rules: {
      eqeqeq: 'error',
      'no-debugger': 'error',
      'no-var': 'error',
      '@typescript-eslint/ban-ts-comment': 'error',
      '@typescript-eslint/consistent-type-imports': 'error',
      '@typescript-eslint/no-explicit-any': 'error'
    }
  }
]
