const defaultPerson = { id: '601', name: 'Alex Morgan' }

export const demoPeople = [
  defaultPerson,
  { id: '602', name: 'Sam Chen' },
  { id: '603', name: 'Jules Martin' },
  { id: '604', name: 'Taylor Singh' },
  { id: '605', name: 'River Campbell' }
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
