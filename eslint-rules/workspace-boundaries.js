import { isBuiltin } from 'node:module'
import { apps, authorizationPackage, isWithin, resolveModule, sourcePath, visitModuleSources } from './module-paths.js'
import { staticString } from '@gcs-ssc-portal-portail/eslint-plugin/syntax'

const scope = '@gcs-ssc-portal-portail/'
const serverPackages = ['pg', 'pg-native', 'pg-pool', 'kysely', 'postgres', 'h3', 'nitropack']
const authorizationConstants = new Set(['adminRoles', 'integrationOperations', 'portalRoles'])

export const isBrowserSource = path => {
  const [owner, directory, surface] = path.split('/')
  if (isWithin(path, 'packages/eslint-plugin') || isWithin(path, 'packages/gcs-common-authorization') || isWithin(path, 'packages/audit') ||
    isWithin(path, 'packages/eslint-plugin') || isWithin(path, 'packages/api-errors/server') || isWithin(path, 'packages/api-errors/tests')) return false
  if (owner === 'packages' || owner === 'shared') return true
  if (owner === 'extensions') return ['app', 'client'].includes(surface)
  return apps.has(owner) && ['app', 'shared'].includes(directory)
}

const isServerModule = specifier => isWithin(specifier, scope + 'eslint-plugin') || isWithin(specifier, scope + 'audit') || isWithin(specifier, scope + 'api-errors/h3') ||
  isWithin(specifier, scope + 'eslint-plugin') || isBuiltin(specifier) || specifier.startsWith('node:') ||
  isWithin(specifier, '#server') || isWithin(specifier, '#internal/nitro') ||
  isWithin(specifier, '@gcs-ssc/extensions/server') ||
  serverPackages.some(name => isWithin(specifier, name)) ||
  (isWithin(specifier, 'better-auth') && specifier !== 'better-auth/vue' && !isWithin(specifier, 'better-auth/client'))

const isAuthorizationContract = source => {
  const declaration = source.parent
  if (declaration.type === 'TSImportType') return true
  if (declaration.importKind === 'type' || declaration.exportKind === 'type') return true
  return declaration.type === 'ImportDeclaration' && declaration.specifiers.length > 0 &&
    declaration.specifiers.every(binding => binding.type === 'ImportSpecifier' &&
      (binding.importKind === 'type' || authorizationConstants.has(binding.imported.name)))
}

export default {
  meta: {
    type: 'problem',
    docs: { description: 'Keep app, workspace, and browser imports within their boundaries' },
    schema: [],
    messages: {
      workspace: 'Import app code from its owning workspace. Use package exports for packages and app aliases for shared presentation.',
      upstream: 'Use a public GCS-SSC contract for integration. Keep sibling repository internals outside this workspace.',
      server: 'Keep server-only modules and tooling out of browser-capable code.',
      authorization: 'Use the app access guards. Import authorization policy functions from the owning server/auth/access.ts adapter. Server consumers may import contract types and enum values from the package.'
    }
  },
  create: context => {
    const path = sourcePath(context.physicalFilename)
    const [owner, directory] = path.split('/')
    const browser = isBrowserSource(path)
    const policy = isWithin(path, 'packages/gcs-common-authorization')
    const forms = isWithin(path, 'packages/forms')
    const adapter = apps.has(owner) && path === `${owner}/server/auth/access.ts`

    return visitModuleSources(node => {
      const value = staticString(node)
      if (!value) return
      const specifier = value.replace(/^!/, '').replace(/\?.*$/, '')
      const target = resolveModule(context.physicalFilename, specifier)
      const [targetOwner, targetDirectory] = target?.split('/') ?? []
      const workspaceName = specifier.startsWith(scope) ? specifier.slice(scope.length).split('/')[0] : undefined
      const sharedAliasEscape = owner === 'shared' && /^(?:~{1,2}|@{1,2}|#shared)\//.test(specifier) &&
        specifier.split('/').includes('..')
      let messageId

      if ((target && isWithin(target, '../gcs-ssc')) || isWithin(specifier, 'gcs-ssc') ||
        (specifier.startsWith('@gcs-ssc/') && !isWithin(specifier, '@gcs-ssc/extensions'))) {
        messageId = 'upstream'
      } else if (sharedAliasEscape || (forms && /^(?:nuxt(?:\/|$)|~{1,2}\/|@{1,2}\/|#)/.test(specifier)) ||
        (apps.has(targetOwner) && targetOwner !== owner) || (apps.has(workspaceName) && workspaceName !== owner) ||
        (targetOwner === 'packages' && (owner !== 'packages' || directory !== targetDirectory)) ||
        (targetOwner === 'extensions' && (owner !== 'extensions' || directory !== targetDirectory)) ||
        (['packages', 'extensions'].includes(owner) && targetOwner === 'shared')) {
        messageId = 'workspace'
      } else if (isWithin(specifier, authorizationPackage) && !policy && (
        !apps.has(owner) || browser ||
        (specifier === authorizationPackage ? !adapter : specifier !== authorizationPackage + '/portal' || (!adapter && !isAuthorizationContract(node)))
      )) {
        messageId = 'authorization'
      } else if (browser && (isServerModule(specifier) || (target && !isBrowserSource(target)))) {
        messageId = 'server'
      }

      if (messageId) context.report({ node, messageId })
    })
  }
}
