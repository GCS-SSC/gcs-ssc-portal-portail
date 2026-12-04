import { createAuthorizationGuard } from '@gcs-ssc-portal-portail/eslint-plugin'
import { memberName } from '@gcs-ssc-portal-portail/eslint-plugin/syntax'
import { resolveModule, sourcePath } from './module-paths.js'

const routePattern = /^(admin|portal)\/server\/(api|routes)\/(.+)$/
const memberObject = (node, property) => node?.type === 'MemberExpression' &&
  !node.optional && memberName(node) === property ? node.object : undefined

const checkBetterAuth = matchesRuntime => (handler, { importDefinition, isHandlerEvent }) => {
  const result = handler.body.type === 'BlockStatement' && handler.body.body.length === 1 &&
    handler.body.body[0].type === 'ReturnStatement' ? handler.body.body[0].argument : handler.body
  const dispatch = result?.type === 'AwaitExpression' ? result.argument : result
  if (dispatch?.type !== 'CallExpression' || dispatch.optional || dispatch.arguments.length !== 1) return false

  const runtime = memberObject(memberObject(dispatch.callee, 'handler'), 'auth')
  const request = dispatch.arguments[0]
  const requestImport = request.type === 'CallExpression' && !request.optional && importDefinition(request.callee)
  const runtimeImport = runtime?.type === 'CallExpression' && !runtime.optional && importDefinition(runtime.callee)
  return runtimeImport?.name === 'getAuthRuntime' && matchesRuntime(runtimeImport.source) && runtime.arguments.length === 0 &&
    requestImport?.name === 'toWebRequest' && requestImport.source === 'h3' &&
    request.arguments.length === 1 && isHandlerEvent(request.arguments[0], handler)
}

export default createAuthorizationGuard({
  messages: {
    missing: 'Await {{guard}} from the owning server/auth/access.ts in the exported handler body before returning a response. Pass the handler event.',
    version: 'Place API handlers under server/api/v1/ so they are served at /v1/.',
    delegation: 'Delegate this exact catch-all to the owning Better Auth handler with the current H3 request.'
  },
  selectPolicy: filename => {
    const route = routePattern.exec(sourcePath(filename))
    if (!route) return

    const [, app, directory, routePath] = route
    if (directory === 'api' && !routePath.startsWith('v1/')) return { report: 'version' }

    const matchesModule = module => specifier =>
      resolveModule(filename, specifier)?.replace(/\.(?:[cm]?[jt]s)$/, '') === `${app}/server/auth/${module}`
    if (directory === 'api' && routePath === 'v1/auth/[...auth].ts') {
      return { checkDelegate: checkBetterAuth(matchesModule('runtime')), messageId: 'delegation' }
    }

    const integration = directory === 'api' && routePath.startsWith('v1/integration/')
    const guard = app === 'portal' ? 'requirePortalAccess' : integration ? 'requireIntegrationAccess' : 'requireAdminAccess'
    return { guard, matchesSource: matchesModule('access') }
  }
})
