import { createAuthorizationGuard } from 'gcs-common-lint'
import { memberName, propertyName, staticString } from 'gcs-common-lint/syntax'
import { resolveModule, sourcePath } from './module-paths.js'

const routePattern = /^(admin|portal)\/server\/(api|routes)\/(.+)$/
const agreementFollowUps = 'v1/business/organizations/[organizationId]/agreements/[agreementId]/follow-ups.get.ts'
const scopeParameters = new Set(['agencyId', 'organizationId', 'agreementId'])
const memberObject = (node, property) => node?.type === 'MemberExpression' &&
  !node.optional && memberName(node) === property ? node.object : undefined

const callsImport = (node, name, matchesSource, importDefinition) => {
  const imported = node?.type === 'CallExpression' && !node.optional && importDefinition(node.callee)
  return imported?.name === name && matchesSource(imported.source)
}

const constBinding = statement => {
  const declaration = statement.type === 'VariableDeclaration' && statement.kind === 'const'
    && statement.declarations.length === 1 && statement.declarations[0]
  return declaration?.id?.type === 'Identifier' ? declaration : undefined
}

const hasEarlierConst = (handler, name, reference) => handler.body.type === 'BlockStatement' &&
  handler.body.body.some(statement => statement.range[0] < reference.range[0] && constBinding(statement)?.id.name === name)

const requestSetup = (matchesModule, isPortal, isAgreementFollowUps) => {
  const matchesHttp = matchesModule('domain/http')
  const matchesH3 = source => source === 'h3'
  const checkParameter = (node, handler, { importDefinition, isHandlerEvent }) =>
    callsImport(node, 'param', matchesHttp, importDefinition) &&
    node.arguments.length === 2 && isHandlerEvent(node.arguments[0], handler) && scopeParameters.has(staticString(node.arguments[1]))

  const checkBeforeGuard = (statement, handler, helpers) => {
    const { importDefinition, isHandlerEvent } = helpers
    if (statement.type === 'ExpressionStatement') {
      const call = statement.expression
      return (callsImport(call, 'setResponseHeader', matchesH3, importDefinition) &&
        call.arguments.length === 3 && isHandlerEvent(call.arguments[0], handler) &&
        staticString(call.arguments[1]) === 'Cache-Control' && staticString(call.arguments[2]) === 'no-store') ||
        (callsImport(call, 'requireSameOrigin', matchesModule('auth/request'), importDefinition) &&
        call.arguments.length === 1 && isHandlerEvent(call.arguments[0], handler))
    }

    const declaration = constBinding(statement)
    if (!declaration?.init) return false
    const { id, init } = declaration
    if (checkParameter(init, handler, helpers)) return id.name === staticString(init.arguments[1])
    if (isPortal && callsImport(init, 'organizationIdFrom', matchesModule('auth/organizations'), importDefinition)) {
      return id.name === 'organizationId' && init.arguments.length === 1 && isHandlerEvent(init.arguments[0], handler)
    }
    if (!isAgreementFollowUps) return false

    if (id.name === 'agencyId' && callsImport(init, 'parse', matchesHttp, importDefinition) && init.arguments.length === 2) {
      const [schema, kind] = init.arguments
      const schemaImport = importDefinition(schema)
      const query = memberObject(kind, 'agency')
      return schemaImport?.name === 'id' && matchesHttp(schemaImport.source) &&
        callsImport(query, 'getQuery', matchesH3, importDefinition) &&
        query.arguments.length === 1 && isHandlerEvent(query.arguments[0], handler)
    }

    if (id.name !== 'agreement' || init.type !== 'ObjectExpression' || init.properties.length !== 3) return false
    const [kind, agreementId, agencyId] = init.properties
    const isProperty = (property, name) => property.type === 'Property' && property.kind === 'init' &&
      !property.method && !property.computed && propertyName(property.key, false) === name
    const kindValue = kind.value?.type === 'TSAsExpression' ? kind.value.expression : kind.value
    return isProperty(kind, 'kind') && staticString(kindValue) === 'agreement' &&
      isProperty(agreementId, 'id') && agreementId.value.type === 'Identifier' && agreementId.value.name === 'agreementId' &&
      isProperty(agencyId, 'agencyId') && agencyId.value.type === 'Identifier' && agencyId.value.name === 'agencyId' &&
      hasEarlierConst(handler, 'agreementId', statement) && hasEarlierConst(handler, 'agencyId', statement)
  }

  const checkGuardArgument = (node, handler, helpers) => checkParameter(node, handler, helpers) ||
    (isAgreementFollowUps && node.type === 'SpreadElement' && node.argument.type === 'Identifier' &&
    node.argument.name === 'agreement' && hasEarlierConst(handler, 'agreement', node))

  return { checkBeforeGuard, checkGuardArgument }
}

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
    missing: 'Await {{guard}} from the owning server/auth/access.ts before protected work. Pass the exported handler event.',
    integration: 'Only the Admin connection check may use the integration API.',
    version: 'Place API handlers under server/api/v1/ so they are served at /v1/.',
    delegation: 'Delegate this exact catch-all to the owning Better Auth handler with the current H3 request.'
  },
  selectPolicy: filename => {
    const route = routePattern.exec(sourcePath(filename))
    if (!route) return

    const [, app, directory, routePath] = route
    if (directory === 'api' && !routePath.startsWith('v1/')) return { report: 'version' }

    const matchesModule = module => specifier => !/[?#]/.test(specifier.slice(1)) &&
      resolveModule(filename, specifier)?.replace(/\.(?:[cm]?[jt]s)$/, '') === `${app}/server/${module}`
    if (directory === 'api' && routePath === 'v1/auth/[...auth].ts') {
      return { checkDelegate: checkBetterAuth(matchesModule('auth/runtime')), messageId: 'delegation' }
    }

    const integration = directory === 'api' && routePath.startsWith('v1/integration/')
    if (integration && (app !== 'admin' || routePath !== 'v1/integration/connection.get.ts')) return { report: 'integration' }
    const guard = app === 'portal' ? 'requirePortalAccess' : integration ? 'requireIntegrationAccess' : 'requireAdminAccess'
    return {
      guard,
      matchesSource: matchesModule('auth/access'),
      ...requestSetup(matchesModule, app === 'portal', app === 'portal' && routePath === agreementFollowUps)
    }
  }
})
