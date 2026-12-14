const requiredComponents = new Map([
  ['admin/app/layouts/production.vue', ['DemoBreadcrumbs']],
  ['portal/app/layouts/default.vue', ['DemoBreadcrumbs']],
  ['portal/app/components/production/ApplicantPage.vue', ['ApplicantOrganizationDirectory']],
  ['admin/app/components/production/AdminSignIn.vue', ['DemoSignIn']],
  ['portal/app/components/production/ApplicantAccess.vue', ['DemoSignIn']],
  ['admin/app/components/production/AdminFundingFolders.vue', ['CatalogueBrowse', 'CatalogueResult']],
  ['admin/app/components/production/AdminWorkspace.vue', ['WorkspaceSectionNav']],
  ['admin/app/components/production/AdminFormAuthoring.vue', ['AdminFormBuilder']],
  ['admin/app/components/production/AdminOpportunityApplication.vue', ['AdminFormBuilder']],
  ['admin/app/components/funding/StreamCostCategory.vue', ['WorkspaceItemGroup']],
  ['admin/app/components/funding/FundingEditor.vue', ['CatalogueBrowse', 'CatalogueResult']],
  ['admin/app/components/production/AdminOpportunities.vue', ['FundingCatalogueList']],
  ['shared/components/FundingCatalogueList.vue', ['CatalogueBrowse', 'CatalogueResult', 'WorkspaceSectionNav']],
  ['portal/app/components/production/ApplicantApplicationHistory.vue', ['CatalogueBrowse', 'CatalogueResult']],
  ['admin/app/components/production/AdminProvisioning.vue', ['WorkspaceSectionNav']],
  ['admin/app/components/production/AdminAudit.vue', ['WorkspaceSectionNav']],
  ['portal/app/components/production/ApplicantCatalogue.vue', ['gcds-side-nav', 'gcds-nav-group', 'FundingCatalogueList']],
  ['shared/components/CatalogueBrowse.vue', ['CatalogueSearchSidebar']],
])
const sharedNames = /\/(?:FundingCatalogueList|CatalogueBrowse|CatalogueResult|CatalogueSearchSidebar|DemoBreadcrumbs|DemoSignIn|WorkspaceSectionNav|WorkspaceItemGroup|WorkspaceTable)\.vue$/

function attribute(node, name) {
  return node.startTag.attributes.find(attr => !attr.directive && attr.key.name === name)
}

function inBreadcrumbSlot(node) {
  for (let child = node; child?.type === 'VElement'; child = child.parent) {
    if (child.parent?.rawName === 'gcds-header') return attribute(child, 'slot')?.value?.value === 'breadcrumb'
  }
  return false
}

function within(node, name) {
  for (let parent = node.parent; parent?.type === 'VElement'; parent = parent.parent) {
    if (parent.rawName === name) return true
  }
  return false
}

function insideDevBranch(node) {
  for (let child = node, parent = node.parent; parent; child = parent, parent = parent.parent) {
    if (parent.type !== 'IfStatement' || parent.consequent !== child) continue
    const test = parent.test
    if (test.type === 'MemberExpression' && !test.computed && test.property.name === 'dev' &&
      test.object.type === 'MetaProperty' && test.object.meta.name === 'import' && test.object.property.name === 'meta') return true
  }
  return false
}

export default {
  meta: {
    type: 'problem',
    schema: [],
    messages: {
      shared: 'Render {{component}} in this view.',
      duplicate: 'Use the existing shared SFC instead of defining or importing an app-local copy.',
      breadcrumbs: 'Render DemoBreadcrumbs in the GCDS header breadcrumb slot.',
      devOnly: 'Fetch seeded persona credentials inside an if (import.meta.dev) branch.',
      persona: 'Render the development persona selector inside DemoSignIn.',
      organization: 'Switch organizations using the Home directory.',
      labels: 'Keep option labels visible on gcds-checkboxes. Use hide-legend to hide the group heading.',
      searchForm: 'Wrap catalogue gcds-input in a native form so GCDS can submit on Enter.',
    }
  },
  create(context) {
    const path = context.filename.replaceAll('\\', '/')
    const required = new Set([...requiredComponents].find(([file]) => path.endsWith('/' + file))?.[1])
    let personaRequired = required.has('DemoSignIn')
    const script = {
      Program(node) {
        if (/\/(admin|portal)\/app\//.test(path) && sharedNames.test(path)) {
          context.report({ node, messageId: 'duplicate' })
        }
        if (!context.sourceCode.ast.templateBody) {
          for (const component of required) context.report({ node, messageId: 'shared', data: { component } })
        }
      },
      CallExpression(node) {
        if (node.arguments[0]?.value === '/v1/__dev/seed-login' && !insideDevBranch(node)) {
          context.report({ node, messageId: 'devOnly' })
        }
      },
      ImportDeclaration(node) {
        if (sharedNames.test(node.source.value) && !node.source.value.includes('/shared/components/')) {
          context.report({ node, messageId: 'duplicate' })
        }
      },
    }

    const template = {
      VElement(node) {
        required.delete(node.rawName)
        if (node.rawName === 'gcds-select' && attribute(node, 'name')?.value?.value === 'persona' && within(node, 'DemoSignIn')) {
          personaRequired = false
        }
        if (node.rawName === 'gcds-breadcrumbs' && !path.endsWith('/shared/components/DemoBreadcrumbs.vue')) {
          context.report({ node, messageId: 'breadcrumbs' })
        }
        if (node.rawName === 'DemoBreadcrumbs' && !inBreadcrumbSlot(node)) {
          context.report({ node, messageId: 'breadcrumbs' })
        }
        if (attribute(node, 'select-id')?.value?.value === 'selected-organization') {
          context.report({ node, messageId: 'organization' })
        }
        if (node.rawName === 'gcds-checkboxes') {
          const hidden = node.startTag.attributes.find(attr => attr.directive ? attr.key.argument?.name === 'hide-label' : attr.key.name === 'hide-label')
          if (hidden && (!hidden.directive || hidden.value?.expression?.value !== false)) {
            context.report({ node: hidden, messageId: 'labels' })
          }
        }
        if (path.endsWith('/shared/components/CatalogueBrowse.vue') && node.rawName === 'gcds-input' && !within(node, 'form')) {
          context.report({ node, messageId: 'searchForm' })
        }
      },
      'VElement:exit'(node) {
        if (node !== context.sourceCode.ast.templateBody) return
        for (const component of required) context.report({ node, messageId: 'shared', data: { component } })
        if (personaRequired) context.report({ node, messageId: 'persona' })
      }
    }
    return context.sourceCode.parserServices.defineTemplateBodyVisitor?.(template, script) ?? script
  }
}
