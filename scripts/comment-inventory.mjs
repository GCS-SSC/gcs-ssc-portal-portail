import { fileURLToPath } from 'node:url'
import { runCommentInventory } from 'gcs-common-lint/comments'

const sourceRoots = ['admin/app', 'admin/server', 'portal/app', 'portal/server', 'shared',
  'packages/gcs-common-authorization', 'packages/portal-portail-forms/src', 'packages/portal-portail-record-ids', 'workspaces/publication', 'extensions/gcs-ssc-portal/server', 'scripts']

runCommentInventory({
  root: fileURLToPath(new URL('../', import.meta.url)),
  sourceRoots,
  baselinePath: fileURLToPath(new URL('./comment-baseline.json', import.meta.url))
})
