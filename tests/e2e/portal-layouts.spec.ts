import { pageUrl } from './helpers/page-url'
import { expect, test } from '@playwright/test'
import { routeRecordId } from '@gcs-ssc-portal-portail/record-ids'
import { portalLayoutFixture as fixture } from '../../scripts/testing/portal-layout-fixture'

const { TEST_PORTAL_ORIGIN: origin, DEMO_PASSWORD: password } = process.env

for (const lang of ['en', 'fr'] as const) {
  test(`Portal seeded layout inventory renders in ${lang}`, async ({ page }) => {
    if (!origin || !password) throw new Error('Run with the disposable PostgreSQL browser harness')
    const failures: string[] = []
    page.on('pageerror', error => failures.push(error.message))
    page.on('response', response => { if (response.status() >= 500) failures.push(response.url()) })
    const french = lang === 'fr'
    const width = french ? 320 : 1280
    await page.setViewportSize({ width, height: 900 })
    await page.goto(pageUrl(origin + '/?lang=' + lang + '&mode=signup'))
    await expect(page.locator('#applicant-name')).toBeVisible()
    await page.goto(pageUrl(origin + '/?lang=' + lang))
    await page.locator('#applicant-email').fill('demo-applicant@example.test')
    await page.locator('#applicant-password').fill(password)
    await page.getByRole('button', { name: french ? 'Se connecter' : 'Sign in', exact: true }).click()
    await expect(page).toHaveURL(/\/(?:home|accueil)/)
    const agreement = '/agreements/' + routeRecordId('agreement', fixture.agreement)
    const opportunity = '/funding/' + routeRecordId('opportunity', fixture.opportunity)
    const query = { organization: routeRecordId('organization', fixture.organization), agency: routeRecordId('agency', fixture.agency), lang }
    const routes = [
      { path: '/home', en: 'Recent activity', fr: 'Activité récente' },
      { path: '/agreements', en: 'Agreements', fr: 'Ententes' },
      { path: agreement, en: 'Agreement profile', fr: 'Profil de l’entente' },
      { path: agreement + '/claims', en: 'Submitted records', fr: 'Dossiers soumis' },
      { path: agreement + '/claims', en: 'Draft', fr: 'Brouillon', extra: { draft: routeRecordId('draft', fixture.draft) } },
      { path: agreement + '/claims', en: 'Submission received', fr: 'Soumission reçue', extra: { submission: routeRecordId('claim', fixture.receipt) } },
      { path: agreement + '/forecasts', en: 'Submitted records', fr: 'Dossiers soumis' },
      { path: agreement + '/forecasts', en: 'Forecast breakdown', fr: 'Ventilation des prévisions', extra: { draft: routeRecordId('draft', fixture.forecastDraft) } },
      { path: agreement + '/form-categories/' + routeRecordId('category', 'reports'), en: 'Reports', fr: 'Rapports' },
      { path: agreement + '/forms/' + routeRecordId('form', fixture.form), en: 'Workshop progress report', fr: 'Rapport d’avancement des ateliers' },
      { path: agreement + '/forms/' + routeRecordId('form', fixture.form), en: 'Draft', fr: 'Brouillon', extra: { draft: routeRecordId('draft', fixture.reportDraft) } },
      { path: '/funding', en: 'Funding opportunities', fr: 'Occasions de financement' },
      { path: opportunity, en: 'Summary', fr: 'Résumé' },
      { path: '/funding/' + routeRecordId('opportunity', fixture.closedOpportunity), en: 'Summary', fr: 'Résumé' },
      { path: opportunity + '/apply', en: 'Submitted records', fr: 'Dossiers soumis' },
      { path: opportunity + '/apply', en: 'Draft', fr: 'Brouillon', extra: { draft: routeRecordId('draft', fixture.applicationDraft) } },
      { path: '/funding/applications', en: 'Your applications', fr: 'Vos demandes' },
      { path: '/notifications', en: 'Requests that need your attention', fr: 'Demandes qui nécessitent votre attention' },
      { path: '/people-and-profile', en: 'Profile', fr: 'Profil' },
      { path: '/people-and-profile', en: 'People', fr: 'Personnes', extra: { section: 'people' } },
      { path: '/people-and-profile', en: 'Invitations', fr: 'Invitations', extra: { section: 'invitations' } },
      { path: '/people-and-profile', en: 'Transfer ownership', fr: 'Transférer la propriété', extra: { section: 'transfer' } },
    ]
    const main = page.getByRole('main')
    for (const route of routes) {
      await test.step(route.path + ' · ' + route[lang], async () => {
        await page.goto(pageUrl(origin + route.path + '?' + new URLSearchParams({ ...query, ...route.extra })))
        await expect(main.getByRole('heading', { name: route[lang], exact: !('submission' in (route.extra ?? {})) })).toBeVisible()
        await expect.poll(() => page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(width)
      })
    }
    await page.goto(pageUrl(origin + '/funding?' + new URLSearchParams(query)))
    await expect(page.locator('#selected-organization')).toHaveCount(0)
    const filters = main.getByRole('complementary', { name: french ? 'Filtrer les occasions' : 'Filter opportunities' })
    const groups = french
      ? ['Qui peut présenter une demande', 'Lieu', 'Organisme de financement', 'Montant maximal du financement']
      : ['Who can apply', 'Location', 'Funding organization', 'Maximum funding amount']
    for (const name of groups) await expect(filters.getByRole('button', { name, exact: true })).toBeVisible()
    const nonprofitLabel = french ? 'Organismes sans but lucratif' : 'Non-profit organizations'
    await expect(filters.getByText(nonprofitLabel, { exact: true })).toBeVisible()
    await expect(filters.getByText(french ? 'Bureau de l’apprentissage communautaire' : 'Community Learning Office', { exact: true })).toBeVisible()
    const nonprofit = filters.getByRole('checkbox', { name: nonprofitLabel })
    await nonprofit.press('Space')
    await expect(page).toHaveURL(url => url.searchParams.get('applicants') === routeRecordId('record', 'nonprofit'))
    const closedTitle = french ? 'Financement fermé des ateliers' : 'Closed workshop funding'
    await expect(main.getByRole('link', { name: closedTitle })).toHaveCount(0)
    await page.reload()
    await expect(nonprofit).toBeChecked()
    const openTitle = french ? 'Financement des ateliers de quartier' : 'Neighbourhood workshop funding'
    await main.getByRole('link', { name: openTitle, exact: true }).click()
    const tabs = main.getByRole('navigation', { name: french ? 'Renseignements sur l’occasion' : 'Opportunity information' })
    await expect(tabs.getByRole('link')).toHaveCount(6)
    await tabs.getByRole('link', { name: french ? 'Admissibilité' : 'Eligibility' }).press('Enter')
    await expect(main.getByRole('listitem').filter({ hasText: nonprofitLabel })).toBeVisible()
    await tabs.getByRole('link', { name: french ? 'Objectifs' : 'Objectives', exact: true }).click()
    await expect(main.getByText(french ? 'Élargir l’accès aux ateliers locaux.' : 'Expand access to local workshops.')).toBeVisible()
    await tabs.getByRole('link', { name: french ? 'Renseignements à l’appui' : 'Supporting information' }).click()
    await expect(main.getByText(french ? 'Préparez un calendrier des ateliers.' : 'Prepare a workshop schedule.')).toBeVisible()
    await main.getByRole('link', { name: french ? 'Retour aux occasions de financement' : 'Back to funding opportunities' }).click()
    await expect(nonprofit).toBeChecked()
    await filters.getByRole('button', { name: french ? 'Effacer tous les filtres' : 'Clear all filters' }).click()
    await expect(main.getByRole('link', { name: closedTitle })).toBeVisible()
    await filters.getByText(french ? 'Canada atlantique' : 'Atlantic Canada', { exact: true }).click()
    await expect(main.getByRole('link', { name: openTitle, exact: true })).toHaveCount(0)
    await expect(main.getByRole('link', { name: closedTitle, exact: true })).toBeVisible()
    await nonprofit.press('Space')
    await expect(main.getByRole('link', { name: closedTitle, exact: true })).toHaveCount(0)
    await expect(main.getByRole('link', { name: openTitle, exact: true })).toHaveCount(0)
    await page.goto(pageUrl(origin + '/home?' + new URLSearchParams(query)))
    await expect(page.locator('gcds-select#selected-organization, gcds-select[select-id="selected-organization"]')).toBeVisible()
    expect(failures).toEqual([])
  })
}
