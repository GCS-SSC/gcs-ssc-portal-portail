import { apps, isWithin, memberName, sourcePath } from './module-paths.js'

export default {
  meta: {
    type: 'problem',
    docs: { description: 'Keep raw authorize calls in the policy package and app adapters' },
    schema: [],
    messages: { direct: 'Call the app access guard here. Reserve authorize() for the policy package and app server/auth/access.ts adapters.' }
  },
  create: context => {
    const path = sourcePath(context.physicalFilename)
    const owner = path.split('/')[0]
    if (isWithin(path, 'packages/authorization') || (apps.has(owner) && path === `${owner}/server/auth/access.ts`)) return {}

    return {
      CallExpression: ({ callee }) => {
        const name = callee.type === 'MemberExpression' ? memberName(callee) : callee.name
        if (name === 'authorize') context.report({ node: callee, messageId: 'direct' })
      }
    }
  }
}
