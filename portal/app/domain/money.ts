import type { Locale } from './models'
export type MoneyDraft = { kind: 'blank' } | { kind: 'invalid' } | { kind: 'valid'; cents: bigint }
export function parseMoney(input: string): MoneyDraft {
  const text = input.trim()
  if (!text) return { kind: 'blank' }
  if (!/^-?\d+(?:\.\d{1,2})?$/.test(text)) return { kind: 'invalid' }
  const negative = text.startsWith('-')
  const [whole = '0', fraction = ''] = text.replace(/^-/, '').split('.')
  return { kind: 'valid', cents: (BigInt(whole) * 100n + BigInt(fraction.padEnd(2, '0'))) * (negative ? -1n : 1n) }
}
export function totalMoney(inputs: string[]): MoneyDraft {
  let cents = 0n
  let blank = false
  for (const input of inputs) {
    const parsed = parseMoney(input)
    if (parsed.kind === 'invalid') return parsed
    if (parsed.kind === 'blank') blank = true
    else cents += parsed.cents
  }
  return blank ? { kind: 'blank' } : { kind: 'valid', cents }
}
export function formatMoney(input: string, locale: Locale, currency = 'CAD'): string {
  const parsed = parseMoney(input)
  if (parsed.kind !== 'valid') return '—'
  const negative = parsed.cents < 0n
  const absolute = negative ? -parsed.cents : parsed.cents
  const whole = new Intl.NumberFormat(locale === 'fr' ? 'fr-CA' : 'en-CA').format(absolute / 100n)
  const fraction = String(absolute % 100n).padStart(2, '0')
  return locale === 'fr' ? `${negative ? '-' : ''}${whole},${fraction} ${currency}` : `${negative ? '-' : ''}${currency} ${whole}.${fraction}`
}
