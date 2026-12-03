import { memberName, resolveModule, sourcePath } from './module-paths.js'

const functionTypes = new Set(['ArrowFunctionExpression', 'FunctionExpression', 'FunctionDeclaration'])
const handlerNames = new Set(['defineEventHandler', 'eventHandler'])
const routePattern = /^(admin|portal)\/server\/(api|routes)\/(.+)$/

const awaitedCall = expression => expression?.type === 'AwaitExpression' &&
  expression.argument.type === 'CallExpression' ? expression.argument : undefined

const statementGuard = statement => {
  if (statement.type === 'ExpressionStatement') return awaitedCall(statement.expression)
  if (statement.type === 'VariableDeclaration' && statement.declarations.length === 1) {
    return awaitedCall(statement.declarations[0].init)
  }
}

const memberObject = (node, property) => node?.type === 'MemberExpression' &&
  !node.optional && memberName(node) === property ? node.object : undefined

export default {
  meta: {
    type: 'problem',
    docs: { description: 'Require an explicit, awaited app authorization guard in each request handler' },
    schema: [],
    messages: {
      missing: 'Await {{guard}} from the owning server/auth/access.ts in the exported handler body before returning a response. Pass the handler event.',
      version: 'Place API handlers under server/api/v1/ so they are served at /v1/.',
      delegation: 'Delegate this exact catch-all to the owning Better Auth handler with the current H3 request.'
    }
  },
  create: context => {
    const filename = context.physicalFilename
    const route = routePattern.exec(sourcePath(filename))
    if (!route) return {}

    const [, app, directory, routePath] = route
    if (directory === 'api' && !routePath.startsWith('v1/')) {
      return { Program: node => context.report({ node, messageId: 'version' }) }
    }

    const integration = directory === 'api' && routePath.startsWith('v1/integration/')
    const guard = app === 'portal' ? 'requirePortalAccess' : integration ? 'requireIntegrationAccess' : 'requireAdminAccess'
    const authCatchAll = directory === 'api' && routePath === 'v1/auth/[...auth].ts'
    const returns = []
    const { sourceCode } = context
    let defaultExport

    const definition = identifier => {
      if (identifier?.type !== 'Identifier') return
      for (let scope = sourceCode.getScope(identifier); scope; scope = scope.upper) {
        const variable = scope.set.get(identifier.name)
        if (variable) return variable.defs[0]
      }
    }

    const importDefinition = identifier => {
      const binding = definition(identifier)
      if (binding?.type !== 'ImportBinding' || binding.node.type !== 'ImportSpecifier' ||
        binding.node.importKind === 'type' || binding.parent.importKind === 'type') return
      return { name: binding.node.imported.name, source: binding.parent.source.value }
    }

    const fromServerAuth = (identifier, name, module) => {
      const imported = importDefinition(identifier)
      if (imported?.name !== name) return false
      const target = resolveModule(filename, imported.source)?.replace(/\.(?:[cm]?[jt]s)$/, '')
      return target === `${app}/server/auth/${module}`
    }

    const isHandlerFactory = node => {
      const imported = importDefinition(node)
      if (imported) return handlerNames.has(imported.name) && ['h3', '#imports'].includes(imported.source)
      return node.type === 'Identifier' && handlerNames.has(node.name) && !definition(node)
    }

    const isHandlerEvent = (node, handler) => {
      const binding = definition(node)
      return binding?.type === 'Parameter' && binding.node === handler && binding.name === handler.params[0]
    }

    const delegatesToBetterAuth = handler => {
      const result = handler.body.type === 'BlockStatement' && handler.body.body.length === 1 &&
        handler.body.body[0].type === 'ReturnStatement' ? handler.body.body[0].argument : handler.body
      const dispatch = awaitedCall(result) ?? result
      if (dispatch?.type !== 'CallExpression' || dispatch.optional || dispatch.arguments.length !== 1) return false

      const runtime = memberObject(memberObject(dispatch.callee, 'handler'), 'auth')
      const request = dispatch.arguments[0]
      const requestImport = request.type === 'CallExpression' && !request.optional && importDefinition(request.callee)
      return runtime?.type === 'CallExpression' && !runtime.optional && runtime.arguments.length === 0 &&
        fromServerAuth(runtime.callee, 'getAuthRuntime', 'runtime') && requestImport?.name === 'toWebRequest' &&
        requestImport.source === 'h3' && request.arguments.length === 1 && isHandlerEvent(request.arguments[0], handler)
    }

    return {
      ExportDefaultDeclaration: node => { defaultExport = node },
      ReturnStatement: node => returns.push(node),
      'Program:exit': node => {
        const factory = defaultExport?.declaration
        const handler = factory?.type === 'CallExpression' && !factory.optional && isHandlerFactory(factory.callee) && factory.arguments[0]
        if (handler && functionTypes.has(handler.type) && handler.params[0]?.type === 'Identifier') {
          if (authCatchAll) {
            if (delegatesToBetterAuth(handler)) return
          } else if (handler.body.type === 'BlockStatement') {
            const statement = handler.body.body.find(statement => {
              const call = statementGuard(statement)
              return call && !call.optional && fromServerAuth(call.callee, guard, 'access') && isHandlerEvent(call.arguments[0], handler)
            })
            const earlyReturn = statement && returns.some(returned => returned.range[0] < statement.range[0] &&
              sourceCode.getAncestors(returned).findLast(ancestor => functionTypes.has(ancestor.type)) === handler)
            if (statement && !earlyReturn) return
          }
        }

        context.report({ node: defaultExport ?? node, messageId: authCatchAll ? 'delegation' : 'missing', data: { guard } })
      }
    }
  }
}
