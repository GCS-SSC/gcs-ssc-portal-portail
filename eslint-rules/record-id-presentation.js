import { recordQueryKind } from '@gcs-ssc-portal-portail/record-ids'

const retiredRoute = /^\/preview\/journey(?:[/?#]|$)/
const recordPath = /^\/(agreements|forms|funding|organizations)\/([^/?#]*)/
const fundingHistory = /^\/funding\/applications(?:[?#]|$)/
const namedRouteParams = new Map([
  ['agreements-id', { id: 'agreement' }],
  ['agreements-id-claims', { id: 'agreement' }],
  ['agreements-id-forecasts', { id: 'agreement' }],
  ['agreements-id-forms-formId', { id: 'agreement', formId: 'form' }],
  ['forms-id', { id: 'form' }],
  ['funding-id', { id: 'opportunity' }],
  ['funding-id-apply', { id: 'opportunity' }],
  ['organizations-id', { id: 'organization' }]
])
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

function destinationText(node) {
  if (node?.type === 'TemplateLiteral') return node.quasis.map(part => part.value.cooked).join('\0')
  if (node?.type === 'BinaryExpression' && node.operator === '+') {
    return (destinationText(node.left) ?? '\0') + (destinationText(node.right) ?? '\0')
  }
  return staticText(node)
}

function properties(node) {
  return node?.type === 'ObjectExpression'
    ? node.properties.filter(property => property.type === 'Property' && (!property.computed || property.key.type === 'Literal'))
    : []
}

function propertyValue(node, name) {
  return properties(node).findLast(property => keyName(property.key) === name)?.value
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
      path: 'Build record links with portalPath or localePath, or encode explicit route fields with routeRecordId.',
      display: 'Display this identifier with displayRecordId and its entity kind.'
    }
  },
  create(context) {
    function checkFields(node, fieldKind) {
      for (const property of properties(node)) {
        const kind = fieldKind(keyName(property.key))
        const value = property.value
        if (!kind || (value.type === 'Literal' && (value.value === null || value.value === ''))) continue
        if (value.type === 'Identifier' && value.name === 'undefined') continue
        if (value.type === 'CallExpression' && value.callee.type === 'Identifier'
          && value.callee.name === 'routeRecordId' && value.arguments[0]?.type === 'Literal' && value.arguments[0].value === kind) continue
        context.report({ node: property, messageId: 'path' })
      }
    }

    function checkDestination(node, value = destinationText(node)) {
      if (node?.type === 'ObjectExpression') {
        const path = propertyValue(node, 'path')
        const name = propertyValue(node, 'name')
        const params = name?.type === 'Literal' ? namedRouteParams.get(name.value) : undefined
        const query = propertyValue(node, 'query')
        if (path) checkDestination(path)
        checkFields(query, key => recordQueryKind(key, destinationText(path)))
        if (params && !path) checkFields(propertyValue(node, 'params'), key => Object.hasOwn(params, key) ? params[key] : undefined)
        return
      }
      if (typeof value !== 'string') return
      const [beforeHash] = value.split('#', 1)
      const queryStart = beforeHash.indexOf('?')
      const path = queryStart < 0 ? beforeHash : beforeHash.slice(0, queryStart)
      const query = queryStart < 0 ? [] : beforeHash.slice(queryStart + 1).split('&')
      const match = fundingHistory.test(path) ? null : recordPath.exec(path)
      if (match?.[2] || query.some(entry => entry.includes('=') && recordQueryKind(entry.split('=', 1)[0], path))) {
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
      CallExpression: script.CallExpression,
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
