import { parse } from 'vue/compiler-sfc'

const wrapper = '../packages/portal-portail-forms/src/components/SurveyCurrencyInput.vue'
const editableInputs = new Set(['input', 'gcds-input'])
const moneyIdentity = /(?:^|[^a-z])(?:amounts?|money|currency|totalCost|programFunding|requestedAmount|expenses?Amount|forecastMonth)(?:$|[^a-z])/i
const currencyLabel = /\b(?:CAD|USD|EUR|GBP|JPY|CHF|AUD|NZD)\b|\$\s*\d/
const identityProperties = new Set(['name', 'id', 'input-id', 'value', 'model-value', 'modelValue', 'class'])
const failures: string[] = []

const appFiles = new Bun.Glob('app/**/*.vue').scanSync('.')
const sharedFiles = new Bun.Glob('**/*.vue').scanSync('../shared/components')
const formsRoot = '../packages/portal-portail-forms/src/components'
const formsFiles = new Bun.Glob('Survey*.vue').scanSync(formsRoot)
for (const path of [...appFiles, ...Array.from(sharedFiles, file => `../shared/components/${file}`), ...Array.from(formsFiles, file => `${formsRoot}/${file}`)]) {
  if (path === wrapper) continue
  const { descriptor, errors } = parse(await Bun.file(path).text(), { filename: path })
  failures.push(...errors.map(error => `${path}: ${error}`))
  const visit = (node: NonNullable<typeof descriptor.template>['ast']['children'][number]) => {
    if (!('tag' in node) || !('props' in node)) return
    if (editableInputs.has(node.tag) && node.props.some(property => {
      if ('value' in property) {
        const value = property.value?.content ?? ''
        return identityProperties.has(property.name) ? moneyIdentity.test(value) : property.name === 'label' && currencyLabel.test(value)
      }
      if (!('exp' in property) || !property.exp || !('content' in property.exp)) return false
      const expression = property.exp.content
      const argument = property.arg && 'content' in property.arg ? property.arg.content : ''
      return property.name === 'model' ? moneyIdentity.test(expression)
        : property.name === 'bind' && (identityProperties.has(argument) ? moneyIdentity.test(expression) : argument === 'label' && currencyLabel.test(expression))
    })) {
      failures.push(`${path}:${node.loc.start.line}: Render editable money amounts with SurveyCurrencyInput.`)
    }
    node.children.forEach(visit)
  }
  descriptor.template?.ast?.children.forEach(visit)
}

if (failures.length) {
  console.error(failures.join('\n'))
  process.exitCode = 1
} else {
  console.log('Portal currency controls passed')
}
