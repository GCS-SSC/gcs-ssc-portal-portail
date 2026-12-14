import { financialMessage, parseChoices } from '@gcs-ssc-portal-portail/forms'
import type { FinancialConfig, FinancialIssue, SurveyError, SurveyQuestion } from '@gcs-ssc-portal-portail/forms'
import { displayCurrencyInput, formatMoney } from '@gcs-ssc-portal-portail/forms/money'

export function currencyInputError(locale: 'en' | 'fr', currency = 'CAD'): string {
  const example = displayCurrencyInput('1234.56', locale, currency)
  return locale === 'fr'
    ? `Saisissez un montant comme ${example}.`
    : `Enter an amount like ${example}.`
}

export function presentFinancialMessage(input: { issue: FinancialIssue; locale: 'en' | 'fr'; currency: FinancialConfig['currency'] }): string {
  const displayLimit = 'limit' in input.issue ? formatMoney(input.issue.limit, input.locale, input.currency) : undefined
  return financialMessage(input.issue, input.locale, displayLimit)
}

const ordinaryMessages = {
  required: { en: 'Complete this answer.', fr: 'Répondez à cette question.' },
  email: { en: 'Enter an email address such as name@example.com.', fr: 'Saisissez une adresse courriel comme nom@example.com.' },
  number: { en: 'Enter a number using a period for decimals.', fr: 'Saisissez un nombre avec un point pour les décimales.' },
  date: { en: 'Enter a valid date (YYYY-MM-DD).', fr: 'Saisissez une date valide (AAAA-MM-JJ).' },
  choice: { en: 'Check the selections or entries in this answer.', fr: 'Vérifiez les choix ou les entrées de cette réponse.' },
  length: { en: 'Shorten this answer.', fr: 'Raccourcissez cette réponse.' },
  unknown: { en: 'A saved answer is not recognized in this form.', fr: 'Une réponse enregistrée n’est pas reconnue dans ce formulaire.' },
  rule: { en: 'Review this answer.', fr: 'Vérifiez cette réponse.' },
} satisfies Record<SurveyError, { en: string; fr: string }>

export function presentOrdinaryMessage(input: {
  code: SurveyError; locale: 'en' | 'fr'; question?: SurveyQuestion
}): string {
  const { code, locale, question } = input
  if (code === 'length' && (question?.type === 'text' || question?.type === 'textarea')) {
    if (question.wordLimit !== undefined) {
      const plural = question.wordLimit === 1 ? '' : 's'
      return locale === 'fr' ? `Utilisez au plus ${question.wordLimit} mot${plural}.` : `Use no more than ${question.wordLimit} word${plural}.`
    }
    return locale === 'fr' ? `Utilisez au plus ${question.maxLength} caractères.` : `Use no more than ${question.maxLength} characters.`
  }
  if (code === 'choice' && question?.type === 'select')
    return locale === 'fr' ? 'Choisissez une option proposée.' : 'Choose an available option.'
  return ordinaryMessages[code][locale]
}

export function selectedChoiceLabels(question: Extract<SurveyQuestion, { type: 'checkboxes' | 'multiselect' }>, raw: string, locale: 'en' | 'fr'): string {
  const selected = parseChoices(raw)
  return question.options.filter(option => selected.includes(option.value)).map(option => option.label[locale]).join(', ')
}
