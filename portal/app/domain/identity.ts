export function demoLoginAlias(personId: string): string {
  const reference = personId.replace(/^person-/, '')
  return `${/^\d/.test(reference) ? 'demo-' : ''}${reference}@example.test`
}
