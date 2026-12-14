import assert from 'node:assert/strict'
import { test } from 'node:test'
import { fileURLToPath } from 'node:url'
import { ESLint } from 'eslint'

const eslint = new ESLint({ cwd: fileURLToPath(new URL('../../', import.meta.url)) })

const check = async (filename, code, expected = []) => {
  const [result] = await eslint.lintText(code, { filePath: filename })
  const issues = result.messages.map(({ ruleId, messageId, message }) => [ruleId, messageId ?? message])
  assert.deepEqual(issues, expected)
}

const safeAdminRoute = (body, imports = "import { requireAdminAccess } from '#server/auth/access'") =>
  `${imports}\nexport default defineEventHandler(async event => { ${body} })`

const authDelegate = `
import { defineEventHandler, toWebRequest } from 'h3'
import { getAuthRuntime } from '../../../auth/runtime'
export default defineEventHandler(event => getAuthRuntime().auth.handler(toWebRequest(event)))`

const valid = [
  ['Admin owns its app aliases', 'admin/app/domain/example.ts', "import type { Row } from '~/domain/report'"],
  ['Shared presentation uses the consuming app alias', 'shared/components/Example.vue', `<script setup lang="ts">import type { Row } from '~/domain/report'</script><template><gcds-text /></template>`],
  ['Public Better Auth client exports', 'portal/app/composables/example.ts', "import { createAuthClient } from 'better-auth/vue'"],
  ['Server reads environment and imports PostgreSQL', 'admin/server/auth/runtime.ts', "import { Pool } from 'pg'; export const db = new Pool({ connectionString: process.env.ADMIN_DATABASE_URL })"],
  ['A production route can narrow an unknown input', 'admin/server/domain/example.ts', 'export const toLabel = (label: unknown) => typeof label === "string" ? label : ""'],
  ['Server uses an enum and a type from the app contract', 'admin/server/domain/example.ts', "import { adminRoles, type AdminAccess } from '../../../shared/auth/admin'"],
  ['Browser uses public role values from the app contract', 'portal/app/domain/example.ts', "import { portalRoles } from '../../../shared/auth/portal'"],
  ['Access adapter calls the shared service', 'admin/server/auth/access.ts', "import { createAuthorizationService } from 'gcs-common-authorization'; createAuthorizationService(policy).authorize(request)"],
  ['Policy package owns authorize calls', 'packages/gcs-common-authorization/src/example.ts', 'export const decide = (scope: Scope) => authorize(scope)'],
  ['Browser uses explicit public config and build flags', 'portal/app/composables/example.ts', 'const { public: settings, app } = useRuntimeConfig(); const mode = import.meta.env.MODE; const enabled = useRuntimeConfig().public.enabled'],
  ['Vue template reads public config', 'admin/app/components/Example.vue', '<template><gcds-text>{{ $config.public.title }}</gcds-text></template>'],
  ['Nuxt config exposes public settings and keeps server config private', 'portal/nuxt.config.ts', 'export default defineNuxtConfig({ runtimeConfig: { authSecret: process.env.PORTAL_AUTH_SECRET, public: { production: true, minPasswordLength: 12 } } })'],
  ['Admin waits for the owning guard', 'admin/server/api/v1/agencies/[id].get.ts', safeAdminRoute("const { userId } = await requireAdminAccess(event, { action: 'read', agencyId }); return { userId }")],
  ['Admin can read the route parameter and set no-store before authorization', 'admin/server/api/v1/agencies/[id].get.ts', safeAdminRoute(
    "setResponseHeader(event, 'Cache-Control', 'no-store'); const agencyId = param(event, 'agencyId'); await requireAdminAccess(event, { action: 'read', agencyId }); return data()",
    "import { setResponseHeader } from 'h3'; import { param } from '#server/domain/http'; import { requireAdminAccess } from '#server/auth/access'"
  )],
  ['Portal can check origin and parse its organization before authorization', 'portal/server/api/v1/organizations/[organizationId]/grants.put.ts', `
    import { requireSameOrigin } from '#server/auth/request'
    import { organizationIdFrom } from '#server/auth/organizations'
    import { requirePortalAccess } from '#server/auth/access'
    export default defineEventHandler(async event => {
      requireSameOrigin(event)
      const organizationId = organizationIdFrom(event)
      await requirePortalAccess(event, { action: 'manage-grants', organizationId })
      return save()
    })`],
  ['Portal can alias its guard import', 'portal/server/api/v1/organizations/index.get.ts', `
    import { requirePortalAccess as access } from '../../../auth/access.ts'
    import { eventHandler as handler } from 'h3'
    export default handler(async event => { await access(event, { action: 'identity' }); return listOrganizations() })`],
  ['Admin integration uses the integration guard', 'admin/server/api/v1/integration/connection.get.ts', `
    import { requireIntegrationAccess } from '~~/server/auth/access'
    export default defineEventHandler(async event => { await requireIntegrationAccess(event, 'connection:read'); return readConnection() })`],
  ...['admin', 'portal'].map(app => [`${app} delegates the exact Better Auth catch-all`, `${app}/server/api/v1/auth/[...auth].ts`, authDelegate])
]

const workspace = ['local/workspace-boundaries', 'workspace']
const upstream = ['local/workspace-boundaries', 'upstream']
const server = ['local/workspace-boundaries', 'server']
const authorization = ['local/workspace-boundaries', 'authorization']
const config = ['local/no-server-secrets', 'config']
const env = ['local/no-server-secrets', 'env']
const publicSecret = ['local/no-server-secrets', 'publicSecret']
const direct = ['local/no-direct-authorize', 'direct']
const missingGuard = ['gcs/require-authorization-guard', 'missing']
const delegation = ['gcs/require-authorization-guard', 'delegation']

const invalid = [
  ['Production code cannot opt out of typing data', 'admin/server/domain/example.ts', 'export const toLabel = (label: any) => label',
    ['@typescript-eslint/no-explicit-any', 'unexpectedAny']],
  ['Relative cross-app import', 'admin/app/ex.ts', "import x from '../../portal/app/domain/report'", workspace],
  ['Cross-app type re-export', 'portal/app/ex.ts', "export type { Row } from '@gcs-ssc-portal-portail/admin/app/domain/report'", workspace],
  ['Cross-app Nuxt alias escape', 'admin/app/ex.ts', "const mod = import('~~/../portal/app/domain/report')", workspace],
  ['Shared component escapes the consuming app', 'shared/components/Example.vue', `<script setup lang="ts">import type { Row } from '~~/../portal/app/domain/report'</script>`, workspace],
  ['Forms package cannot use Nuxt aliases', 'packages/portal-portail-forms/src/example.ts', "import { useLocale } from '#imports'", workspace],
  ['A package reaches through to another package source', 'packages/library/src/ex.ts', "import { authorize } from '../../authorization/src'", workspace],
  ['Host SDK imports are forbidden', 'admin/server/ex.ts', "import x from '@gcs-ssc/extensions/server'", upstream],
  ['Admin integration cannot expose business routes', 'admin/server/api/v1/integration/context.put.ts', `
    import { requireIntegrationAccess } from '~~/server/auth/access'
    export default defineEventHandler(async event => { await requireIntegrationAccess(event, 'context:write'); return updateContext() })`,
    ['gcs/require-authorization-guard', 'integration']],
  ['Import from the sibling GCS-SSC checkout', 'portal/app/ex.ts', "import x from '../../../gcs-ssc/shared/types'", upstream],
  ['Import from a GCS-SSC private package', 'portal/app/ex.ts', "import x from '@gcs-ssc/authorization'", upstream],
  ['Browser imports from the Nuxt server alias', 'admin/app/ex.ts', "import x from '#server/auth/runtime'", server],
  ['Browser re-exports server code through the Nuxt root alias', 'portal/app/ex.ts', "export { getAuthRuntime } from '@@/server/auth/runtime'", server],
  ['Browser uses a TS import-type expression for a server module', 'portal/app/ex.ts', "type Db = import('../server/auth/runtime').Db", server],
  ['Browser uses TypeScript import equals to load PostgreSQL', 'portal/app/ex.cts', "import pg = require('pg')", server],
  ['Browser imports Kysely', 'portal/app/ex.ts', "import { Kysely } from 'kysely'", server],
  ['Browser cannot import the lint package', 'portal/app/ex.ts', "import { runCommentInventory } from 'gcs-common-lint/comments'", server],
  ['Browser cannot import the audit adapter', 'admin/app/domain/audit.ts', "import { createAuditedPool } from 'gcs-common-audit/pg'", server],
  ['Browser glob loads server files', 'portal/app/ex.ts', "const files = import.meta.glob(['./*.ts', '../server/**/*.ts'])", server],
  ['Browser requires a Node built-in', 'portal/app/ex.cjs', "const fs = require('node:fs')", server],
  ['Browser imports server Better Auth', 'portal/app/ex.ts', "import { betterAuth } from 'better-auth'", server],
  ['Browser cannot import the common authorization service', 'portal/app/domain/ex.ts', "import { createAuthorizationService } from 'gcs-common-authorization'", authorization],
  ['Access adapter cannot use the retired package entry point', 'admin/server/auth/access.ts', "import type { AdminAccess } from 'gcs-common-authorization/portal'", authorization],
  ['Route cannot import the shared service', 'admin/server/domain/ex.ts', "import { createAuthorizationService } from 'gcs-common-authorization'", authorization],
  ['Route imports the common service under an alias', 'admin/server/domain/ex.ts', "import { createAuthorizationService as check } from 'gcs-common-authorization'", authorization],
  ['Server domain dynamically loads the common service', 'admin/server/domain/ex.ts', "const policy = await import('gcs-common-authorization')", authorization],
  ['Route imports a raw authorization function from another module', 'portal/server/domain/ex.ts', "import { authorize } from './policy'; authorize()", direct],
  ['Route calls a raw namespace authorization method', 'portal/server/domain/ex.ts', "policy['authorize']()", direct],
  ['Vue setup reads a server environment variable', 'portal/app/components/Example.vue', '<script setup lang="ts">const secret = process.env.PORTAL_AUTH_SECRET</script>', ['no-restricted-globals', 'customMessage']],
  ['Browser reads raw env through globalThis', 'portal/app/ex.ts', 'const secret = globalThis.process.env.PORTAL_AUTH_SECRET', ['no-restricted-globals', 'customMessage']],
  ['Browser tries to read a Vite env secret', 'admin/app/ex.ts', 'const secret = import.meta.env.ADMIN_AUTH_SECRET', env],
  ['Browser tries to unpack all Vite env keys', 'admin/app/ex.ts', 'const { ADMIN_AUTH_SECRET } = import.meta.env', env],
  ['Browser reads private runtime config', 'admin/app/ex.ts', 'const secret = useRuntimeConfig().databaseUrl', config],
  ['Browser config read uses a namespace import', 'admin/app/ex.ts', "import * as nuxt from '#imports'; const secret = nuxt.useRuntimeConfig().databaseUrl", config],
  ['Vue template reads private runtime config', 'admin/app/components/Example.vue', '<template><gcds-text>{{ $config.authSecret }}</gcds-text></template>', config],
  ['Nuxt config gives a public key a sensitive name', 'portal/nuxt.config.ts', "export default defineNuxtConfig({ runtimeConfig: { public: { nested: { authSecret: 'fictional' } } } })", publicSecret],
  ['Nuxt config reads a server secret into a public setting', 'portal/nuxt.config.ts', 'export default defineNuxtConfig({ runtimeConfig: { public: { title: process.env.PORTAL_AUTH_SECRET } } })', publicSecret],
  ['Nuxt config exposes a named server secret in public settings', 'portal/nuxt.config.ts', 'export default defineNuxtConfig({ runtimeConfig: { public: { title: portalAuthSecret } } })', publicSecret],
  ...['admin', 'portal'].map(app => [
    `${app} rejects an unversioned API route`, `${app}/server/api/auth/[...auth].ts`, authDelegate,
    ['gcs/require-authorization-guard', 'version']
  ]),
  ['Admin route omits the guard', 'admin/server/api/v1/ex.get.ts', safeAdminRoute('return data()'), missingGuard],
  ['Admin guard comes from an unapproved module', 'admin/server/api/v1/ex.get.ts', safeAdminRoute('await requireAdminAccess(event); return data()', "import { requireAdminAccess } from './fake'"), missingGuard],
  ['Admin guard call is unawaited', 'admin/server/api/v1/ex.get.ts', safeAdminRoute('requireAdminAccess(event); return data()'), missingGuard],
  ['Admin guard call uses the wrong event', 'admin/server/api/v1/ex.get.ts', safeAdminRoute('await requireAdminAccess(otherEvent); return data()'), missingGuard],
  ['Admin guard call is dead after a return', 'admin/server/api/v1/ex.get.ts', safeAdminRoute('return data(); await requireAdminAccess(event)'), missingGuard],
  ['Admin guard follows a conditional early response', 'admin/server/api/v1/ex.get.ts', safeAdminRoute('if (input) return data(); await requireAdminAccess(event); return data()'), missingGuard],
  ['Admin guard cannot follow a protected read', 'admin/server/api/v1/ex.get.ts', safeAdminRoute('const rows = await getPrivateRecords(event); await requireAdminAccess(event); return rows'), missingGuard],
  ['Admin guard argument cannot perform a protected read', 'admin/server/api/v1/ex.get.ts', safeAdminRoute("await requireAdminAccess(event, { action: 'read', agencyId: await getPrivateAgency(event) }); return data()"), missingGuard],
  ['A request parameter helper must come from the owning app', 'admin/server/api/v1/ex.get.ts', safeAdminRoute(
    "const agencyId = param(event, 'agencyId'); await requireAdminAccess(event, { action: 'read', agencyId }); return data()",
    "import { param } from './fake'; import { requireAdminAccess } from '#server/auth/access'"
  ), missingGuard],
  ['The parameter helper must receive the current event', 'admin/server/api/v1/ex.get.ts', safeAdminRoute(
    "await requireAdminAccess(event, { action: 'read', agencyId: param(otherEvent, 'agencyId') }); return data()",
    "import { param } from '#server/domain/http'; import { requireAdminAccess } from '#server/auth/access'"
  ), missingGuard],
  ['Pre-guard response headers must only disable caching', 'admin/server/api/v1/ex.get.ts', safeAdminRoute(
    "setResponseHeader(event, 'X-Private', getPrivatePreference()); await requireAdminAccess(event); return data()",
    "import { setResponseHeader } from 'h3'; import { requireAdminAccess } from '#server/auth/access'"
  ), missingGuard],
  ['Admin guard runs only in a branch', 'admin/server/api/v1/ex.get.ts', safeAdminRoute('if (input) await requireAdminAccess(event); return data()'), missingGuard],
  ['Admin guard runs only inside a nested function', 'admin/server/api/v1/ex.get.ts', safeAdminRoute('const later = async () => { await requireAdminAccess(event) }; return data()'), missingGuard],
  ['Admin guard is shadowed', 'admin/server/api/v1/ex.get.ts', safeAdminRoute('const requireAdminAccess = async () => true; await requireAdminAccess(event); return data()'), missingGuard],
  ['Admin guard is a type-only import', 'admin/server/api/v1/ex.get.ts', safeAdminRoute('await requireAdminAccess(event); return data()', "import type { requireAdminAccess } from '#server/auth/access'"), missingGuard],
  ['Admin integration rejects an Admin user guard', 'admin/server/api/v1/integration/connection.get.ts', safeAdminRoute('await requireAdminAccess(event); return data()'), missingGuard],
  ['Portal custom auth route is still protected', 'portal/server/api/v1/auth/extra.get.ts', 'export default defineEventHandler(() => ({ private: true }))', missingGuard],
  ['Alternate Better Auth catch-all name is still protected', 'portal/server/api/v1/auth/[...other].ts', authDelegate, missingGuard],
  ['Exact Better Auth catch-all cannot replace delegation', 'admin/server/api/v1/auth/[...auth].ts', 'export default defineEventHandler(() => ({ private: true }))', delegation],
  ['Better Auth delegation must forward the current request', 'portal/server/api/v1/auth/[...auth].ts', authDelegate.replace('toWebRequest(event)', 'toWebRequest(other)'), delegation],
  ['Nitro server route outside the API directory still needs a guard', 'portal/server/routes/ex.ts', 'export default defineEventHandler(() => ({ private: true }))', missingGuard]
]

for (const [title, filename, code] of valid) test(title, () => check(filename, code))
for (const [title, filename, code, issue] of invalid) test(title, () => check(filename, code, [issue]))

const presentation = message => ['local/record-id-presentation', message]

test('record link helpers, typed IDs, collection links and reference labels pass', () => check(
  'portal/app/components/Example.vue',
  `<script setup lang="ts">
    import { displayRecordId } from 'portal-portail-record-ids'
    router.replace(portalPath('/agreements/' + record.id))
  </script><template>
    <NuxtLink :to="portalPath('/forms/' + record.formId)">{{ displayRecordId('form', record.formId) }}</NuxtLink>
    <NuxtLink :to="portalPath('/funding/applications')">Applications</NuxtLink>
    <NuxtLink :to="portalPath('/agreements')">Agreements</NuxtLink><span>{{ copy.formId }} {{ record.reference }}</span>
  </template>`
))

test('raw literal Vue links are rejected', () => check(
  'portal/app/components/Example.vue', '<template><NuxtLink to="/agreements/raw-id" /></template>', [presentation('path')]
))

test('raw Vue route objects are rejected', () => check(
  'admin/app/components/Example.vue', `<template><NuxtLink :to="{ path: '/forms/raw-id' }" /></template>`, [presentation('path')]
))

test('raw interpolated navigation is rejected', () => check(
  'portal/app/example.ts', 'navigateTo(`/agreements/${record.id}/claims`)', [presentation('path')]
))

test('old marker paths are rejected by the same link rule', () => check(
  'admin/app/example.ts', "router.push({ path: '/forms/~XFDUTQ7W' })", [presentation('path')]
))

test('raw visible identifiers are rejected but references remain labels', () => check(
  'portal/app/components/Receipt.vue', '<template><p>{{ receipt.submissionId }} {{ receipt.reference }}</p></template>', [presentation('display')]
))

test('the retired journey map cannot be linked through a route helper', () => check(
  'admin/app/example.ts', "const link = localePath('/preview/journey?lang=fr')", [presentation('retired')]
))

test('the retired journey map cannot be linked from a Vue template', () => check(
  'portal/app/components/Example.vue', '<template><NuxtLink to="/preview/journey" /></template>', [presentation('retired')]
))

test('the UI cannot construct an independent Sqids codec', () => check(
  'admin/app/example.ts', "import Sqids from 'sqids'", [['no-restricted-imports', 'pathWithCustomMessage']]
))

test('raw concatenated navigation is rejected', () => check(
  'portal/app/example.ts', "router.replace('/agreements/' + record.id)", [presentation('path')]
))

test('the retired journey-map page cannot be recreated', () => check(
  'portal/app/pages/preview/journey.vue', '<template><main>Journeys</main></template>', [presentation('retired')]
))

test('the retired journey map cannot reappear in the Nuxt prerender list', () => check(
  'admin/nuxt.config.ts', "export default defineNuxtConfig({ nitro: { prerender: { routes: ['/preview/journey'] } } })", [presentation('retired')]
))

test('record IDs in literal query strings must also use the app route helper', () => check(
  'admin/app/components/Example.vue', '<template><NuxtLink to="/forms?agency=raw-id" /></template>', [presentation('path')]
))

test('inline query fields use the codec in script destinations', () => check(
  'admin/app/example.ts',
  "router.push({ path: '/fr/formulaires', query: { agency: id, ['section']: sectionId, lang: 'fr' } })",
  [presentation('path'), presentation('path')]
))

test('inline Vue destinations check query fields and named route parameters', () => check(
  'portal/app/components/Example.vue',
  `<template><NuxtLink :to="{ name: 'agreements-id-forms-formId', params: { id, formId }, query: { organization: orgId } }" /></template>`,
  [presentation('path'), presentation('path'), presentation('path')]
))

test('explicit fields accept the matching codec kind and ordinary query values', () => check(
  'portal/app/example.ts',
  `navigateTo({ name: 'funding-id', params: { id: routeRecordId('opportunity', id) },
    query: { organization: routeRecordId('organization', orgId), lang: 'fr', section: 'eligibility', agency: undefined } })`
))

test('explicit record fields reject the wrong codec kind', () => check(
  'admin/app/example.ts',
  "navigateTo({ path: '/en/workspace', query: { agency: routeRecordId('organization', id) } })",
  [presentation('prefix')]
))

test('record query keys after interpolated or concatenated segments are checked', () => check(
  'portal/app/example.ts',
  'navigateTo(`/home?lang=${locale}&organization=${id}`); router.replace(\'/home?lang=\' + locale + \'&organization=\' + id)',
  [presentation('path'), presentation('path')]
))

test('forms section IDs in string destinations use the codec', () => check(
  'admin/app/example.ts', "router.push('/forms?section=raw-id')", [presentation('path')]
))

test('Vue template event navigation is checked', () => check(
  'portal/app/components/Example.vue',
  `<template><button @click="navigateTo({ query: { organization: orgId } })">Open</button></template>`,
  [presentation('path')]
))

test('hash content, query spreads and unrecognized named routes remain outside the check', () => check(
  'admin/app/example.ts',
  `navigateTo('/en/forms#details?section=heading'); navigateTo({ name: 'other-id', params: { id }, query: { ...currentQuery } })`
))

test('approved screens reject the previous bespoke catalogue, login and breadcrumb markup', async () => {
  const ui = 'local/approved-ui-composition'
  await check('shared/components/FundingCatalogueList.vue', '<template><CatalogueBrowse /></template>', [[ui, 'shared'], [ui, 'shared']])
  await check('admin/app/components/production/AdminOpportunities.vue', '<template><CatalogueBrowse /></template>', [[ui, 'shared']])
  await check('admin/app/components/production/AdminSignIn.vue', '<template><DemoSignIn><form /></DemoSignIn></template>', [[ui, 'persona']])
  await check('admin/app/layouts/production.vue', '<template><gcds-header><gcds-breadcrumbs slot="breadcrumb" /></gcds-header></template>', [[ui, 'shared'], [ui, 'breadcrumbs']])
  await check('portal/app/components/production/ApplicantPage.vue', '<template><ApplicantOrganizationDirectory /><ApplicantOrganizationHome><gcds-select select-id="selected-organization" /></ApplicantOrganizationHome></template>', [[ui, 'organization']])
  await check('portal/app/components/CatalogueBrowse.vue', '<template><div /></template>', [[ui, 'duplicate']])
})

test('the form and opportunity editors use one builder without a standalone chooser', async () => {
  await check('admin/app/components/production/AdminAgencyWorkspace.vue', '<template><AdminFormAuthoring /></template>')
  for (const editor of ['AdminFormAuthoring', 'AdminOpportunityApplication']) {
    const path = `admin/app/components/production/${editor}.vue`
    await check(path, '<template><AdminFormBuilder /></template>')
    await check(path, '<template><div /></template>', [['local/approved-ui-composition', 'shared']])
  }
})

test('shared controls keep catalogue option labels and Enter submission', async () => {
  const ui = 'local/approved-ui-composition'
  await check('shared/components/CatalogueSearchSidebar.vue', '<template><gcds-checkboxes hide-label /></template>', [[ui, 'labels']])
  await check('shared/components/CatalogueSearchSidebar.vue', '<template><gcds-checkboxes hide-legend /></template>')
  await check('shared/components/CatalogueBrowse.vue', '<template><gcds-input /><CatalogueSearchSidebar /></template>', [[ui, 'searchForm']])
  await check('shared/components/CatalogueBrowse.vue', '<template><form><gcds-input /></form><CatalogueSearchSidebar /></template>')
  await check('portal/app/components/production/ApplicantAccess.vue', '<template><DemoSignIn><gcds-select name="persona" /></DemoSignIn></template>')
  await check('portal/app/layouts/default.vue', '<template><gcds-header><DemoBreadcrumbs slot="breadcrumb" /></gcds-header></template>')
})

test('seed credentials are fetched only from a development branch', async () => {
  const ui = 'local/approved-ui-composition'
  await check('portal/app/composables/login.ts', "$fetch('/v1/__dev/seed-login')", [[ui, 'devOnly']])
  await check('portal/app/composables/login.ts', "if (import.meta.dev) { onMounted(() => $fetch('/v1/__dev/seed-login')) }")
  await check('portal/app/composables/login.ts', "if (import.meta.dev) {} else { $fetch('/v1/__dev/seed-login') }", [[ui, 'devOnly']])
})

test('record references reject previous raw folder queries, category links and displayed identifiers', async () => {
  const rule = 'local/record-id-presentation'
  await check('admin/app/components/Test.vue', '<template><NuxtLink :to="{ path: \'/en/funding\', query: { group: item.id } }" /></template>', [[rule, 'path']])
  await check('portal/app/components/Test.vue', '<template><NuxtLink to="/agreements/1304/form-categories/2000" /></template>', [[rule, 'path']])
  await check('portal/app/components/Test.vue', '<template><span>{{ receipt.submissionId }}</span><span>{{ selected.actor_id ?? fallback }}</span></template>', [[rule, 'display'], [rule, 'display']])
  await check('portal/app/components/Test.vue', '<template><span>{{ displayRecordId(\'submission\', receipt.submissionId) }}</span></template>')
  await check('portal/app/components/Test.vue', '<template><gcds-button :aria-label="receipt.submissionId">Open</gcds-button></template>', [[rule, 'display']])
})

test('record codecs use the entity prefix in displays, reads, and path-aware submission links', async () => {
  await check('portal/app/Test.vue', `<template>{{ displayRecordId('person', receipt.submissionId) }}</template>`, [presentation('prefix')])
  await check('portal/app/example.ts', "readRouteId('organization', route.query.agency)", [presentation('prefix')])
  await check('portal/app/example.ts', "portalPath('/agreements/A-FR4H/claims', { submission: routeRecordId('forecast', id) })", [presentation('prefix')])
  await check('portal/app/example.ts', "navigateTo({ name: 'agreements-id-claims', query: { submission: routeRecordId('claim', id) } })")
  await check('portal/app/example.ts', "navigateTo({ name: 'agreements-id-forecasts', query: { submission: routeRecordId('claim', id) } })", [presentation('prefix')])
  await check('portal/app/Test.vue', `<template>{{ displayRecordId('submission', receipt.submissionId) }}</template>`)
})

test('browser links use localized pages and translated detail paths retain ID checks', async () => {
  await check('portal/app/example.ts', "navigateTo('/funding/applications')", [presentation('locale')])
  await check('portal/app/example.ts', "navigateTo(portalPath('/funding/applications'))")
  await check('portal/app/example.ts', "navigateTo('/fr/ententes/raw-id/reclamations')", [presentation('path')])
  await check('admin/app/example.ts', "navigateTo('/fr/espace-de-travail')")
  await check('admin/app/example.ts', "navigateTo('/fr/workspace')", [presentation('locale')])
  await check('portal/app/example.ts', "navigateTo({ name: 'agreements-id-claims___fr', query: { submission: routeRecordId('forecast', id) } })", [presentation('prefix')])
})

test('the error decoder is browser-safe and the H3 adapter stays server-only', async () => {
  await check('portal/app/domain/errors.ts', "import { readApiError } from 'gcs-common-api-errors'")
  await check('portal/app/domain/errors.ts', "import { createApiError } from 'gcs-common-api-errors/h3'",
    [['local/workspace-boundaries', 'server']])
  await check('packages/gcs-common-api-errors/index.ts', "export { createApiError } from './server/h3'",
    [['local/workspace-boundaries', 'server']])
  await check('packages/gcs-common-api-errors/server/h3.ts', "import { createError } from 'h3'")
})

test('cost categories use the shared item group and neither app shadows it', async () => {
  const ui = 'local/approved-ui-composition'
  const view = 'admin/app/components/funding/StreamCostCategory.vue'
  await check(view, '<template><WorkspaceItemGroup /></template>')
  await check(view, '<template><div /></template>', [[ui, 'shared']])
  await check('shared/components/WorkspaceItemGroup.vue', '<template><div /></template>')
  for (const app of ['admin', 'portal']) {
    await check(app + '/app/components/WorkspaceItemGroup.vue', '<template><div /></template>', [[ui, 'duplicate']])
  }
})

test('both apps and shared views use WorkspaceTable', async () => {
  for (const file of ['admin/app/pages/Example.vue', 'portal/app/components/Example.vue', 'shared/components/Example.vue']) {
    await check(file, '<template><WorkspaceTable /></template>')
    for (const tag of ['table', 'gcds-table', 'GcdsTable']) {
      await check(file, `<template><${tag} /></template>`, [['local/no-raw-tables', 'raw']])
    }
  }
  await check('admin/app/components/WorkspaceTable.vue', '<template><div /></template>', [['local/approved-ui-composition', 'duplicate']])
  const owner = 'shared/components/WorkspaceTable.vue'
  await check(owner, '<template><gcds-table /></template>')
  await check(owner, '<template><table /></template>', [['local/no-raw-tables', 'raw']])
})

test('raw table creation is also rejected outside literal Vue tags', async () => {
  const expected = [['local/no-raw-tables', 'raw']]
  await check('portal/app/components/Example.vue', '<template><component is="gcds-table" /></template>', expected)
  await check('admin/app/components/Example.vue', `<template><component :is="'table'" /></template>`, expected)
  await check('shared/render.ts', "h('table')", expected)
  await check('shared/render.ts', "document.createElement('gcds-table')", expected)
  await check('admin/app/render.tsx', 'const grid = <table />', expected)
  await check('shared/render.ts', "document.querySelector('table')")
})
