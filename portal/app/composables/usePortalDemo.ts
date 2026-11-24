const defaultPerson = { id: 'person-alex', name: 'Alex Morgan' }

export const demoPeople = [
  defaultPerson,
  { id: 'person-sam', name: 'Sam Chen' },
  { id: 'person-jules', name: 'Jules Martin' },
  { id: 'person-taylor', name: 'Taylor Singh' },
  { id: 'person-river', name: 'River Campbell' }
]

export function usePortalDemo() {
  const person = useState<(typeof demoPeople)[number]>('portal-demo-person', () => defaultPerson)
  const selectedId = useState('portal-demo-selected', () => defaultPerson.id)

  const resetVersion = useState('portal-demo-reset-version', () => 0)

  function resetDemo() {
    person.value = defaultPerson
    selectedId.value = defaultPerson.id
    resetVersion.value++
  }

  return { person, selectedId, resetDemo, resetVersion }
}
