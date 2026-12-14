import { memberName, staticString } from 'gcs-common-lint/syntax'

export default {
  meta: {
    type: 'problem',
    schema: [{ type: 'object', properties: { allowGcds: { type: 'boolean' } }, additionalProperties: false }],
    messages: { raw: 'Use WorkspaceTable for tables and slotted row actions.' }
  },
  create(context) {
    function check(node, name) {
      const tag = name?.toLowerCase()
      if (tag === 'table' || (!context.options[0]?.allowGcds && (tag === 'gcds-table' || tag === 'gcdstable'))) {
        context.report({ node, messageId: 'raw' })
      }
    }
    const script = {
      JSXOpeningElement(node) {
        if (node.name.type === 'JSXIdentifier') check(node, node.name.name)
      },
      CallExpression(node) {
        const name = node.callee.type === 'MemberExpression' ? memberName(node.callee) : node.callee.name
        if (['h', 'createVNode', 'createElement', 'createElementVNode'].includes(name)) {
          check(node, staticString(node.arguments[0]))
        }
      }
    }
    const template = {
      VElement(node) {
        check(node.startTag, node.rawName)
        if (node.name !== 'component') return
        for (const attr of node.startTag.attributes) {
          if (!attr.directive && attr.key.name === 'is') check(attr, attr.value?.value)
          if (attr.directive && attr.key.name.name === 'bind' && attr.key.argument?.name === 'is') {
            check(attr, staticString(attr.value?.expression))
          }
        }
      }
    }
    return context.sourceCode.parserServices.defineTemplateBodyVisitor?.(template, script) ?? script
  }
}
