import { displayRecordId, recordQueryKind } from '@gcs-ssc-portal-portail/record-ids'
import { canonicalPagePath, isCanonicalPageSection, localizedPagePath, pageLocale } from '../shared/page-locales.ts'

const retiredRoute = /^\/preview\/journey(?:[/?#]|$)/
const recordPath = /^\/(agreements|forms|funding|organizations)\/([^/?#]*)/
const fundingHistory = /^\/funding\/applications(?:[?#]|$)/
const namedRouteParams = new Map([
  ['agreements-id', { id: 'agreement' }],
  ['agreements-id-claims', { id: 'agreement' }],
  ['agreements-id-forecasts', { id: 'agreement' }],
  ['agreements-id-forms-formId', { id: 'agreement', formId: 'form' }],
  ['agreements-id-form-categories-categoryId', { id: 'agreement', categoryId: 'category' }],
  ['forms-id', { id: 'form' }],
  ['funding-id', { id: 'opportunity' }],
  ['funding-id-apply', { id: 'opportunity' }],
  ['organizations-id', { id: 'organization' }]
])
const fieldKinds = new Map([
  ['agencyId', ['agency']], ['categoryId', ['category']], ['connectionId', ['source']],
  ['contextId', ['context', 'agreement', 'opportunity']], ['draftId', ['draft']],
  ['fiscalYearId', ['fiscalYear']], ['formId', ['form']], ['actor_id', ['person']],
  ['nativeId', ['intake']], ['organizationId', ['organization']], ['programId', ['program']],
  ['proponentId', ['proponent']], ['publicationId', ['publication']], ['streamId', ['stream']],
  ['submissionId', ['submission', 'claim', 'forecast']],
])
const codecHelpers = new Set(['displayRecordId', 'routeRecordId', 'readRouteId'])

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

function rawVisibleIdentifier(expression) {
  if (!expression) return false
  switch (expression.type) {
    case 'TemplateLiteral': return expression.expressions.some(rawVisibleIdentifier)
    case 'ConditionalExpression': return rawVisibleIdentifier(expression.consequent) || rawVisibleIdentifier(expression.alternate)
    case 'LogicalExpression': return rawVisibleIdentifier(expression.left) || rawVisibleIdentifier(expression.right)
    case 'BinaryExpression': return expression.operator === '+' &&
      (rawVisibleIdentifier(expression.left) || rawVisibleIdentifier(expression.right))
    case 'MemberExpression':
      return fieldKinds.has(keyName(expression.property)) && !['copy', 'messages'].includes(rootName(expression))
    case 'Identifier': return fieldKinds.has(expression.name)
    default: return false
  }
}

export default {
  meta: {
    type: 'problem',
    schema: [],
    messages: {
      retired: 'The journey-map route was retired. Link to the current task or record instead.',
      path: 'Build record links with portalPath or localePath, or encode explicit route fields with routeRecordId.',
      locale: 'Build page links with portalPath or localePath so the URL follows the current language.',
      display: 'Display this identifier with displayRecordId and its entity kind.',
      prefix: 'Use {{expected}} for {{field}}. The current codec kind is {{actual}}.'
    }
  },
  create(context) {
    const checkedPrefixes = new WeakSet()

    function checkPrefix(argument, field, kinds) {
      if (argument?.type !== 'Literal' || typeof argument.value !== 'string' || !kinds || checkedPrefixes.has(argument)) return
      if (kinds.includes(argument.value)) return
      checkedPrefixes.add(argument)
      const expected = kinds.map(kind => `'${kind}' (${displayRecordId(kind, 1).slice(0, 2)})`).join(' or ')
      context.report({ node: argument, messageId: 'prefix', data: { expected, field, actual: argument.value } })
    }

    function checkFields(node, fieldKind, requireEncoded = true) {
      for (const property of properties(node)) {
        const kind = fieldKind(keyName(property.key))
        const value = property.value
        if (!kind || (value.type === 'Literal' && (value.value === null || value.value === ''))) continue
        if (value.type === 'Identifier' && value.name === 'undefined') continue
        if (value.type === 'CallExpression' && value.callee.type === 'Identifier'
          && value.callee.name === 'routeRecordId' && value.arguments[0]?.type === 'Literal') {
          checkPrefix(value.arguments[0], keyName(property.key), [kind])
          continue
        }
        if (requireEncoded) context.report({ node: property, messageId: 'path' })
      }
    }

    function checkDestination(node, value = destinationText(node)) {
      if (node?.type === 'ObjectExpression') {
        const path = propertyValue(node, 'path')
        const name = propertyValue(node, 'name')
        const routeName = name?.type === 'Literal' && typeof name.value === 'string' ? name.value.replace(/___fr$/, '') : undefined
        const params = routeName ? namedRouteParams.get(routeName) : undefined
        const query = propertyValue(node, 'query')
        if (path) checkDestination(path)
        const namedSubjectPath = routeName === 'agreements-id-claims' ? '/agreements/:id/claims'
          : routeName === 'agreements-id-forecasts' ? '/agreements/:id/forecasts' : undefined
        const pathname = destinationText(path)
        checkFields(query, key => recordQueryKind(key, pathname ? canonicalPagePath(pathname) : namedSubjectPath))
        if (params && !path) checkFields(propertyValue(node, 'params'), key => Object.hasOwn(params, key) ? params[key] : undefined)
        return
      }
      if (typeof value !== 'string') return
      const [beforeHash] = value.split('#', 1)
      const queryStart = beforeHash.indexOf('?')
      const publicPath = queryStart < 0 ? beforeHash : beforeHash.slice(0, queryStart)
      const path = canonicalPagePath(publicPath)
      const query = queryStart < 0 ? [] : beforeHash.slice(queryStart + 1).split('&')
      const match = fundingHistory.test(path) ? null : recordPath.exec(path)
      if (match?.[2] || query.some(entry => entry.includes('=') && recordQueryKind(entry.split('=', 1)[0], path))) {
        context.report({ node, messageId: 'path' })
      } else if (publicPath.startsWith('/') && isCanonicalPageSection(path) && publicPath.replace(/\/$/, '') !== localizedPagePath(path.replace(/\/$/, '') || '/', pageLocale(publicPath))) {
        context.report({ node, messageId: 'locale' })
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
        if (callee.type === 'Identifier' && codecHelpers.has(name)) {
          const [kind, id] = node.arguments
          const field = id?.type === 'MemberExpression' ? keyName(id.property) : keyName(id)
          const queryKind = name === 'readRouteId' && id?.type === 'MemberExpression'
            && id.object.type === 'MemberExpression' && keyName(id.object.property) === 'query'
            ? recordQueryKind(field) : undefined
          const kinds = queryKind === 'submission' ? fieldKinds.get('submissionId')
            : queryKind ? [queryKind] : fieldKinds.get(field)
          checkPrefix(kind, field, kinds)
        }
        if (callee.type === 'Identifier' && name === 'portalPath') {
          const [path, query] = node.arguments
          checkFields(query, key => recordQueryKind(key, destinationText(path)), false)
        }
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
        if (['label', 'title', 'aria-label'].includes(attribute) && node.value?.type === 'VExpressionContainer' &&
          rawVisibleIdentifier(node.value.expression)) {
          context.report({ node, messageId: 'display' })
        }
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
        if (rawVisibleIdentifier(node.expression)) {
          context.report({ node, messageId: 'display' })
        }
      }
    }
    return context.sourceCode.parserServices.defineTemplateBodyVisitor?.(template, script) ?? script
  }
}
