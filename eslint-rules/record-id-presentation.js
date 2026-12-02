const retiredRoute = /^\/preview\/journey(?:[/?#]|$)/
const recordPath = /^\/(agreements|forms|funding|organizations)\/([^/?#]*)/
const fundingHistory = /^\/funding\/applications(?:[?#]|$)/
const recordQuery = /[?&](?:agency|agreement|claim|context|draft|forecast|opportunity|organization|person|record|source|stream|submission)=/
const visibleFields = new Set([
  'agencyId', 'connectionId', 'contextId', 'draftId', 'fiscalYearId', 'formId',
  'organizationId', 'proponentId', 'publicationId', 'streamId', 'submissionId'
])

function keyName(node) {
  return node?.type === 'Identifier' ? node.name : node?.value
}

function staticText(node) {
  if (node?.type === 'Literal') return typeof node.value === 'string' ? node.value : undefined
  if (node?.type === 'TemplateLiteral') return node.quasis[0]?.value.cooked
  if (node?.type === 'BinaryExpression' && node.operator === '+') return staticText(node.left)
}

function rootName(node) {
  while (node?.type === 'MemberExpression') node = node.object
  return keyName(node)
}

export default {
  meta: {
    type: 'problem',
    schema: [],
    messages: {
      retired: 'The journey-map route was retired. Link to the current task or record instead.',
      path: 'Build record links with portalPath or localePath so they use entity-prefixed Sqids.',
      display: 'Display this identifier with displayRecordId and its entity kind.'
    }
  },
  create(context) {
    function checkDestination(node, value = staticText(node)) {
      if (node?.type === 'ObjectExpression') {
        const path = node.properties.find(property => property.type === 'Property' && keyName(property.key) === 'path')
        if (path) checkDestination(path.value)
        return
      }
      if (typeof value !== 'string') return
      const match = fundingHistory.test(value) ? null : recordPath.exec(value)
      const dynamicPath = node.type === 'BinaryExpression' || (node.type === 'TemplateLiteral' && node.expressions.length)
      if (recordQuery.test(value) || (match && (match[2] || dynamicPath))) {
        context.report({ node, messageId: 'path' })
      }
    }

    const script = {
      Program(node) {
        if (/[\\/]pages[\\/]preview[\\/]journey(?:\.[a-z]+|[\\/]index\.[a-z]+)$/.test(context.filename)) {
          context.report({ node, messageId: 'retired' })
        }
      },
      'Literal, TemplateLiteral'(node) {
        if (retiredRoute.test(staticText(node) ?? '')) context.report({ node, messageId: 'retired' })
      },
      CallExpression(node) {
        const callee = node.callee
        const name = keyName(callee.type === 'MemberExpression' ? callee.property : callee)
        if (name !== 'navigateTo' && !(callee.type === 'MemberExpression'
          && keyName(callee.object) === 'router' && ['push', 'replace'].includes(name))) return
        const target = node.arguments[0]
        if (target) checkDestination(target)
      }
    }

    const template = {
      VAttribute(node) {
        const attribute = node.directive ? node.key.argument?.name : node.key.name
        if ((attribute !== 'to' && attribute !== 'href') || !node.value) return
        if (node.value.type === 'VLiteral') {
          if (retiredRoute.test(node.value.value)) context.report({ node, messageId: 'retired' })
          checkDestination(node, node.value.value)
        } else {
          const expression = node.value.expression
          if (retiredRoute.test(staticText(expression) ?? '')) context.report({ node, messageId: 'retired' })
          if (expression) checkDestination(expression)
        }
      },
      VExpressionContainer(node) {
        if (node.parent.type !== 'VElement') return
        const expression = node.expression
        const field = expression?.type === 'MemberExpression' ? keyName(expression.property) : keyName(expression)
        if (visibleFields.has(field) && !['copy', 'messages'].includes(rootName(expression))) {
          context.report({ node, messageId: 'display' })
        }
      }
    }
    return context.sourceCode.parserServices.defineTemplateBodyVisitor?.(template, script) ?? script
  }
}
