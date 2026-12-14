import { pageUrl } from './helpers/page-url'
import { expect, test } from '@playwright/test'
import { routeRecordId } from 'portal-portail-record-ids'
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
    await page.goto(pageUrl(origin + '/?lang=' + lang))
    const landing = page.getByRole('main')
    await expect(landing.getByRole('heading', { level: 1, name: french ? 'Portail des organisations' : 'Organization portal' })).toBeVisible()
    const steps = landing.locator('ol')
    await expect(steps.getByRole('listitem')).toHaveCount(3)
    const stepRows = await steps.getByRole('listitem').evaluateAll(items => items.map(item => item.getBoundingClientRect().top))
    expect(new Set(stepRows).size).toBe(french ? 3 : 1)
    await landing.getByRole('link', { name: french ? 'Commencer' : 'Get started' }).press('Enter')
    await expect(page.locator('#applicant-name')).toBeVisible()
    await page.goBack()
    await landing.getByRole('link', { name: french ? 'Se connecter' : 'Sign in' }).click()
    await page.locator('#applicant-email').fill('demo-applicant@example.test')
    await page.locator('#applicant-password').fill(password)
    await page.getByRole('button', { name: french ? 'Se connecter' : 'Sign in', exact: true }).click()
    await expect(page).toHaveURL(/\/(?:home|accueil)/)
    await page.goto(pageUrl(origin + '/?lang=' + lang))
    await landing.getByRole('link', { name: french ? 'Vos organisations' : 'Your organizations' }).click()
    await expect(page).toHaveURL(/\/(?:home|accueil)/)
    const demoOpportunity = '/funding/' + routeRecordId('opportunity', '1312')
    const demoQuery = new URLSearchParams({ organization: routeRecordId('organization', '1305'), agency: routeRecordId('agency', '1301'), lang })
    await page.goto(pageUrl(origin + '/funding?' + new URLSearchParams({ organization: routeRecordId('organization', '1305'), lang })))
    const demoFilters = landing.getByRole('complementary', { name: french ? 'Filtrer les occasions' : 'Filter opportunities' })
    const demoFunder = french ? 'Agence d’accès communautaire' : 'Community Access Agency'
    const demoGroups = french
      ? ['Volet', 'Qui peut présenter une demande', 'Lieu', 'Organisme de financement', 'Montant maximal du financement']
      : ['Stream', 'Who can apply', 'Location', 'Funding organization', 'Maximum funding amount']
    const demoChoices = french
      ? ['Accès communautaire', 'Organismes sans but lucratif', 'À l’échelle du Canada', demoFunder, /50\s*000\s*\$ ou moins/]
      : ['Community access', 'Non-profit organizations', 'Canada-wide', demoFunder, '$50,000 or less']
    for (const name of demoGroups) await expect(demoFilters.getByRole('button', { name, exact: true })).toBeVisible()
    for (const name of demoChoices) await expect(demoFilters.getByRole('checkbox', { name, exact: true })).toBeVisible()
    await page.goto(pageUrl(origin + demoOpportunity + '?' + demoQuery))
    const demoTabs = landing.getByRole('navigation', { name: french ? 'Renseignements sur l’occasion' : 'Opportunity information' })
    await expect(demoTabs.getByRole('link')).toHaveText(french
      ? ['Résumé', 'Admissibilité', 'Objectifs', 'Dates', 'Comment présenter une demande', 'Renseignements à l’appui']
      : ['Summary', 'Eligibility', 'Objectives', 'Dates', 'How to apply', 'Supporting information'])
    await demoTabs.getByRole('link', { name: 'Dates' }).press('Enter')
    await expect(page).toHaveURL(url => url.searchParams.get('section') === 'dates')
    await page.reload()
    await expect(demoTabs.getByRole('link', { name: 'Dates' })).toHaveAttribute('aria-current', 'page')
    await expect(landing.getByRole('heading', { name: 'Dates', exact: true })).toBeVisible()
    const panel = landing.locator('.funding-tab-panel')
    await expect(panel).toContainText(french ? 'Présentez votre demande avant la date limite.' : 'Apply before the closing date.')
    await demoTabs.getByRole('link', { name: french ? 'Résumé' : 'Summary' }).press('Enter')
    await expect(landing.getByRole('definition').filter({ hasText: demoFunder })).toBeVisible()
    await expect(landing.locator('.funding-tab-panel')).toContainText(french ? 'Financement des ateliers d’apprentissage locaux.' : 'Funding for local learning workshops.')
    await expect(panel).toContainText(french ? 'Organisez des ateliers d’apprentissage locaux.' : 'Run local learning workshops.')
    await expect(panel.getByRole('definition')).toHaveText([
      'CAA-1312', demoFunder, /250[ ,\u00a0]000/, /1[ ,\u00a0]000/, /50[ ,\u00a0]000/,
    ])
    await demoTabs.getByRole('link', { name: french ? 'Comment présenter une demande' : 'How to apply' }).press('Enter')
    await expect(landing.getByRole('listitem').filter({ hasText: french ? 'Rapport d’avancement du projet' : 'Project progress report' })).toBeVisible()
    await expect(panel).toContainText(french ? 'Décrivez les ateliers prévus.' : 'Describe the planned workshops.')
    await expect(panel.getByRole('link', { name: french ? /Guide des ateliers/ : /Workshop guide/ })).toHaveAttribute('href', 'https://example.test/workshops')
    await expect(panel.getByRole('link', { name: /funding@example.test/ })).toHaveAttribute('href', 'mailto:funding@example.test')
    const application = new URL(pageUrl(origin + demoOpportunity + '/apply?' + demoQuery))
    await expect(landing.getByRole('link', { name: french ? 'Ouvrir les demandes' : 'Open applications', exact: true })).toHaveAttribute('href', application.pathname + application.search)
    const agreement = '/agreements/' + routeRecordId('agreement', fixture.agreement)
    const opportunity = '/funding/' + routeRecordId('opportunity', fixture.opportunity)
    const query = { organization: routeRecordId('organization', fixture.organization), agency: routeRecordId('agency', fixture.agency), lang }
    const routes: { path: string; en: string; fr: string; extra?: Record<string, string> }[] = [
      { path: '/organization-overview', en: 'Recent activity', fr: 'Activité récente' },
      { path: '/agreements', en: 'Agreements', fr: 'Ententes' },
      { path: agreement, en: 'Agreement profile', fr: 'Profil de l’entente' },
      { path: agreement + '/claims', en: 'Claims in progress and completed', fr: 'Demandes en cours et terminées' },
      { path: agreement + '/claims', en: 'Reporting period', fr: 'Période de déclaration', extra: { draft: routeRecordId('draft', fixture.draft) } },
      { path: agreement + '/claims', en: 'Submission received', fr: 'Soumission reçue', extra: { submission: routeRecordId('claim', fixture.receipt) } },
      { path: agreement + '/forecasts', en: 'Forecasts in progress and completed', fr: 'Prévisions en cours et terminées' },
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
      { path: '/people-and-profile', en: 'Create an organization', fr: 'Créer une organisation', extra: { section: 'register' } },
    ]
    const main = page.getByRole('main')
    const agreementBreadcrumb = page.locator('gcds-breadcrumbs').getByRole('link').last()
    async function expectAgreementBreadcrumb() {
      await expect(agreementBreadcrumb).toHaveAttribute('href', new RegExp(
        agreement.split('/').at(-1) + '\\?organization=' + query.organization + '&agency=' + query.agency + '$',
      ))
    }
    for (const route of routes) {
      await test.step(route.path + ' · ' + route[lang], async () => {
        await page.goto(pageUrl(origin + route.path + '?' + new URLSearchParams({ ...query, ...route.extra })))
        await expect(main.getByRole('heading', { name: route[lang], exact: !('submission' in (route.extra ?? {})) })).toBeVisible()
        if (route.path === agreement || route.extra?.section === 'people') {
          const caption = route.path === agreement ? (french ? 'Ventilation financière' : 'Financial breakdown') : route[lang]
          await expect(main.getByRole('table', { name: caption, exact: true })).toBeVisible()
          await expect(main.getByRole('button', { name: 'Filter and sort' })).toHaveCount(0)
        }
        if (route.path.startsWith(agreement + '/forms/') || route.path.startsWith(agreement + '/form-categories/')) {
          await expectAgreementBreadcrumb()
        }
        if (route.path === '/people-and-profile') {
          await expect(main.getByRole('navigation', { name: french ? 'Personnes et profil' : 'People and profile', exact: true })).toHaveCount(0)
        }
        await expect.poll(() => page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(width)
      })
    }
    const topNav = page.locator('gcds-top-nav')
    if (french) await topNav.getByRole('button', { name: 'Menu', exact: true }).click()
    await expect.poll(() => topNav.evaluate(nav => [...nav.children]
      .filter(item => item.matches('gcds-nav-link:not([slot]), gcds-nav-group'))
      .map(item => item.getAttribute('open-trigger') ?? item.textContent?.trim())
    )).toEqual(french ? ['Accueil', 'Notifications', 'Financement', 'Profil'] : ['Home', 'Notifications', 'Funding', 'Profile'])
    const funding = topNav.getByRole('button', { name: french ? 'Financement' : 'Funding', exact: true })
    await funding.press('Enter')
    const agreements = topNav.getByRole('link', { name: french ? 'Vos ententes' : 'Your agreements', exact: true })
    await expect(agreements).toBeVisible()
    await agreements.click()
    await expect(main.getByRole('heading', { name: french ? 'Ententes' : 'Agreements', exact: true })).toBeVisible()
    expect(new URL(page.url()).searchParams.get('organization')).toBe(query.organization)
    await expect(page.locator('body')).not.toHaveCSS('position', 'fixed')
    if (french) await topNav.getByRole('button', { name: 'Menu', exact: true }).click()
    await topNav.getByRole('button', { name: french ? 'Profil' : 'Profile', exact: true }).press('Enter')
    await topNav.getByRole('link', { name: french ? 'Créer une organisation' : 'Create an organization', exact: true }).click()
    await expect(main.getByRole('heading', { name: french ? 'Créer une organisation' : 'Create an organization', exact: true })).toBeVisible()
    await expect(main.locator('gcds-side-nav')).toHaveCount(0)
    const seededDrafts = [
      { subject: 'claims', id: fixture.draft, heading: french ? 'Documents justificatifs' : 'Supporting documents' },
      { subject: 'forecasts', id: fixture.forecastDraft, heading: french ? 'Pièces jointes' : 'Attachments' },
    ]
    for (const draft of seededDrafts) {
      await page.goto(pageUrl(origin + agreement + '/' + draft.subject + '?' + new URLSearchParams({
        ...query, draft: routeRecordId('draft', draft.id),
      })))
      await expect(main.locator('gcds-side-nav')).toHaveCount(0)
      await expect(main.getByRole('heading', { name: draft.heading, exact: true })).toBeVisible()
    }
    const seedContinue = main.getByRole('button', { name: french ? 'Enregistrer et continuer' : 'Save and continue', exact: true })
    await seedContinue.click()
    await expect(main.getByRole('textbox', { name: french ? /Nom du projet/ : /Project name/ })).toHaveValue('Neighbourhood workshops')

    await page.goto(pageUrl(origin + agreement + '?' + new URLSearchParams(query)))
    const agreementNav = main.locator('gcds-side-nav')
    await expect(agreementNav.getByRole('navigation', { name: french ? /^Navigation de l’entente/ : /^Agreement navigation/ })).toBeVisible()
    const sections = french
      ? ['Profil', 'Demandes de remboursement', 'Prévisions', 'Communications', 'Révisions', 'Soumissions budgétaires']
      : ['Profile', 'Claims', 'Forecasts', 'Communications', 'Revisions', 'Budget submissions']
    async function openAgreementMenu() {
      if (!french) return
      await expect(agreementNav.getByRole('button', { name: /^(Menu|Fermer)$/ })).toBeVisible()
      const menu = agreementNav.getByRole('button', { name: 'Menu', exact: true })
      if (await menu.isVisible()) {
        await menu.press('Enter')
        await expect(agreementNav.getByRole('button', { name: 'Fermer', exact: true })).toBeVisible()
      }
    }
    await openAgreementMenu()
    const expectedLinks = main.locator('gcds-side-nav > gcds-nav-link')
    await expect(expectedLinks).toHaveText(sections)
    for (const name of sections.slice(1, 3)) {
      await openAgreementMenu()
      const link = agreementNav.getByRole('link', { name, exact: true })
      await link.click()
      await expect(main.locator('gcds-side-nav > gcds-nav-link[current]').filter({ hasText: name })).toHaveCount(1)
      await expect(main.getByRole('heading', { name: french ? /en cours et terminées/ : /in progress and completed/ })).toBeVisible()
      const draftCard = main.getByRole('listitem').filter({
        has: page.getByRole('link', { name: french ? 'Reprendre le brouillon' : 'Resume draft', exact: true }),
      })
      const draftTitle = draftCard.getByRole('heading', { name: /2026-2027/ })
      await expect(draftTitle).toBeVisible()
      await expect(draftCard.getByText(french ? 'Brouillon' : 'Draft', { exact: true })).toBeVisible()
      await expect(draftCard.getByText(french ? 'Votre organisation doit agir' : 'Your organization has the next action')).toBeVisible()
      await expectAgreementBreadcrumb()
      if (name === sections[2]) await expect(draftTitle).toContainText('Version 1')
    }
    for (const name of sections.slice(3)) {
      await openAgreementMenu()
      const link = agreementNav.getByRole('link', { name, exact: true })
      await link.press('Enter')
      await expect(main.locator('gcds-side-nav > gcds-nav-link[current]').filter({ hasText: name })).toHaveCount(1)
      if (name === sections[3] || name === sections[4]) {
        const communications = name === sections[3]
        await expectAgreementBreadcrumb()
        await expect(main.locator('gcds-table')).toHaveCount(0)
        const heading = communications ? french ? 'Conversation sur une demande de remboursement' : 'Claim conversation' : /Version/
        const card = main.getByRole('listitem').filter({ has: page.getByRole('heading', { name: heading, exact: true }) }).first()
        const row = card.getByRole('heading', { name: heading, exact: true }).getByRole('link')
        const action = communications
          ? french ? 'Ouvrir la conversation' : 'Open conversation'
          : french ? 'Voir la soumission' : 'View submission'
        await expect(card.getByRole('link', { name: action, exact: true })).toBeVisible()
        if (communications) {
          await expect(card.getByText(fixture.conversationSubject, { exact: true })).toBeVisible()
          const search = main.getByRole('textbox', { name: french ? 'Rechercher des conversations' : 'Search conversations' })
          await search.fill('misses the conversation')
          await expect(row).toHaveCount(0)
          await search.fill('workshop participants')
          await expect(row).toBeVisible()
          await main.getByRole('button', { name: french ? 'Filtrer' : 'Filter', exact: true }).click()
          const filter = page.getByRole('dialog', { name: french ? 'Filtrer par colonne' : 'Filter by column' })
          await filter.getByRole('combobox', { name: french ? 'État' : 'Status', exact: true }).selectOption(french ? 'En attente' : 'Pending')
          await filter.getByRole('button', { name: french ? 'Appliquer les filtres' : 'Apply filters' }).click()
          await expect(row).toBeVisible()
        }
        await row.press('Enter')
        const back = main.getByRole('link', { name: communications
          ? french ? 'Retour aux communications' : 'Back to communications'
          : french ? 'Retour aux révisions' : 'Back to revisions', exact: true })
        await expect(back).toBeVisible()
        await expect(main.locator('gcds-side-nav')).toHaveCount(0)
        await expectAgreementBreadcrumb()
        if (communications) {
          const conversation = main.getByRole('heading', { name: 'Conversation', exact: true })
          await expect(conversation).toBeVisible()
          await expect(main.getByText(fixture.conversationSubject, { exact: true })).toBeVisible()
          const submittedAnswers = main.getByRole('heading', { name: french ? 'Réponses soumises' : 'Submitted answers' })
          await expect(submittedAnswers).toHaveCount(0)
          const response = main.getByRole('textbox', { name: french ? 'Réponse' : 'Response', exact: true })
          await expect(response).toBeVisible()
          const thread = main.getByRole('list').filter({ hasText: fixture.conversationSubject })
          await expect(thread.getByText(french ? 'Demande de ' + fixture.informationReviewer : 'Request from ' + fixture.informationReviewer, { exact: true })).toBeVisible()
          await expect(thread.getByRole('heading')).toHaveCount(0)
          const field = main.locator('gcds-textarea').filter({ has: page.getByRole('textbox', { name: french ? 'Réponse' : 'Response', exact: true }) })
          await expect(main.getByRole('heading', { name: french ? 'Répondre à la demande' : 'Respond to request', exact: true }))
            .toHaveCSS('font-size', french ? '26.4px' : '32px')
          await expect(thread).toHaveCSS('width', french ? '288px' : '1140px')
          await expect(thread).toHaveCSS('gap', '16px')
          await expect(field).toHaveCSS('width', french ? '288px' : '744px')
          await main.getByRole('link', { name: french ? 'Voir la soumission' : 'View submission', exact: true }).press('Enter')
          await expect(submittedAnswers).toBeVisible()
          await page.goBack()
          await expect(conversation).toBeVisible()
          await page.reload()
          await expect(conversation).toBeVisible()
          await expect.poll(() => page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(width)
        } else {
          const returned = main.getByRole('heading', { name: french ? 'Retournée pour modification' : 'Returned for changes', exact: true })
          await expect(returned).toBeVisible()
          await expect(returned).toHaveCSS('font-size', french ? '26.4px' : '32px')
          await expect(main.getByText('Please update the workshop expenses.', { exact: true })).toBeVisible()
          await expect(main.getByText((french ? 'Demande de ' : 'Requested by ') + fixture.revisionReviewer, { exact: true })).toBeVisible()
          await expect(main.getByRole('button', { name: french ? 'Vérifier les modifications et réviser' : 'Review changes and revise' })).toBeVisible()
          await page.reload()
          await expect(returned).toBeVisible()
          await expectAgreementBreadcrumb()
        }
        await back.click()
        await expect(row).toBeVisible()
        await page.reload()
        await expect(row).toBeVisible()
        await expect.poll(() => page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(width)
        continue
      }
      const message = main.getByText(french ? 'Non implémenté.' : 'Not implemented.', { exact: true })
      await expect(message).toBeVisible()
      await page.reload()
      await expect(message).toBeVisible()
      await expect.poll(() => page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(width)
    }
    await openAgreementMenu()
    await agreementNav.getByRole('link', { name: sections[0], exact: true }).click()
    await expect(main.getByRole('heading', { name: french ? 'Profil de l’entente' : 'Agreement profile' })).toBeVisible()

    const baseAgreement = '/agreements/' + routeRecordId('agreement', '1304')
    const baseQuery = new URLSearchParams({ organization: routeRecordId('organization', '1305'), lang })
    await page.goto(pageUrl(origin + baseAgreement + '?' + baseQuery))
    await openAgreementMenu()
    await agreementNav.getByRole('link', { name: sections[1], exact: true }).click()
    await expect(main.getByText(french ? 'Les demandes de remboursement ne sont pas configurées pour cette entente.' : 'Claims are not configured for this agreement.')).toBeVisible()
    await openAgreementMenu()
    await expect(agreementNav.getByRole('link', { name: sections[2], exact: true })).toBeVisible()
    await page.goto(pageUrl(origin + baseAgreement + '/communications?' + new URLSearchParams(query)))
    await expect(agreementNav).toHaveCount(0)
    await expect(main.getByText(french ? 'Non implémenté.' : 'Not implemented.', { exact: true })).toHaveCount(0)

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
    await expect(tabs.getByRole('link', { name: french ? 'Résumé' : 'Summary' })).toHaveAttribute('aria-current', 'page')
    await expect(main.locator('.funding-tab-panel')).toContainText(french ? 'Bureau de l’apprentissage communautaire' : 'Community Learning Office')
    await expect(main.locator('.funding-tab-panel')).toContainText(/50[ ,\u00a0]000/)
    await tabs.getByRole('link', { name: french ? 'Admissibilité' : 'Eligibility' }).press('Enter')
    await expect(main.getByRole('listitem').filter({ hasText: nonprofitLabel })).toBeVisible()
    await expect(main.getByText(french ? 'À l’échelle du Canada' : 'Canada-wide', { exact: true })).toBeVisible()
    await tabs.getByRole('link', { name: french ? 'Objectifs' : 'Objectives', exact: true }).click()
    await expect(main.getByText(french ? 'Élargir l’accès aux ateliers locaux.' : 'Expand access to local workshops.')).toBeVisible()
    await tabs.getByRole('link', { name: french ? 'Renseignements à l’appui' : 'Supporting information' }).click()
    await expect(main.getByText(french ? 'Préparez un calendrier des ateliers.' : 'Prepare a workshop schedule.')).toBeVisible()
    await main.getByRole('link', { name: french ? 'Retour aux occasions de financement' : 'Back to funding opportunities' }).click()
    await expect(nonprofit).toBeChecked()
    await filters.getByRole('button', { name: french ? 'Effacer tous les filtres' : 'Clear all filters' }).click()
    await expect(main.getByRole('link', { name: closedTitle })).toBeVisible()
    const folders = main.getByRole('navigation', { name: french ? 'Dossiers des occasions' : 'Opportunity folders' })
    const allOpportunities = folders.getByRole('link', { name: french ? 'Toutes les occasions' : 'All opportunities' })
    const openNow = folders.getByRole('link', { name: french ? 'Ouvertes maintenant' : 'Open now' })
    await expect(allOpportunities).toHaveAttribute('aria-current', 'page')
    await openNow.press('Enter')
    await expect(page).toHaveURL(url => url.searchParams.get('availability') === 'open' && url.searchParams.get('organization') === query.organization)
    await expect(main.getByRole('link', { name: openTitle, exact: true })).toBeVisible()
    await expect(main.getByRole('link', { name: closedTitle, exact: true })).toHaveCount(0)
    await page.reload()
    await expect(openNow).toHaveAttribute('aria-current', 'page')
    await expect(main.getByRole('link', { name: openTitle, exact: true })).toBeVisible()
    await expect(main.getByRole('link', { name: closedTitle, exact: true })).toHaveCount(0)
    await allOpportunities.press('Enter')
    await expect(page).toHaveURL(url => !url.searchParams.has('availability') && url.searchParams.get('organization') === query.organization)
    await expect(allOpportunities).toHaveAttribute('aria-current', 'page')
    await expect(main.getByRole('link', { name: closedTitle, exact: true })).toBeVisible()
    await main.getByRole('link', { name: closedTitle, exact: true }).press('Enter')
    await expect(main.getByText(french ? 'Fermé' : 'Closed', { exact: true })).toBeVisible()
    await expect(main.getByRole('link', { name: french ? 'Demande de financement' : 'Funding application', exact: true })).toHaveCount(0)
    await tabs.getByRole('link', { name: french ? 'Comment présenter une demande' : 'How to apply' }).press('Enter')
    await expect(main.locator('.funding-tab-panel')).toContainText(french ? 'Fermé' : 'Closed')
    await expect(main.getByRole('link', { name: french ? 'Ouvrir les demandes' : 'Open applications' })).toHaveCount(0)
    await main.getByRole('link', { name: french ? 'Retour aux occasions de financement' : 'Back to funding opportunities' }).press('Enter')
    await filters.getByText(french ? 'Canada atlantique' : 'Atlantic Canada', { exact: true }).click()
    await expect(main.getByRole('link', { name: openTitle, exact: true })).toHaveCount(0)
    await expect(main.getByRole('link', { name: closedTitle, exact: true })).toBeVisible()
    await nonprofit.press('Space')
    await expect(main.getByRole('link', { name: closedTitle, exact: true })).toHaveCount(0)
    await expect(main.getByRole('link', { name: openTitle, exact: true })).toHaveCount(0)
    expect(failures).toEqual([])
  })

  test(`Portal switches organizations from Home in ${lang}`, async ({ page }) => {
    if (!origin || !password) throw new Error('Run with the disposable PostgreSQL browser harness')
    const french = lang === 'fr'
    const width = french ? 320 : 1280
    const home = french ? 'Accueil' : 'Home'
    const manage = french ? 'Gérer l’organisation' : 'Manage organization'
    await page.setViewportSize({ width, height: 900 })
    await page.goto(pageUrl(origin + '/?mode=signin&lang=' + lang))
    await page.locator('#applicant-email').fill('demo-applicant@example.test')
    await page.locator('#applicant-password').fill(password)
    await page.getByRole('button', { name: french ? 'Se connecter' : 'Sign in', exact: true }).click()
    const main = page.getByRole('main')
    await expect(main.getByRole('heading', { name: french ? 'Vos organisations' : 'Your organizations' })).toBeVisible()
    if (!french) {
      const topNav = page.locator('gcds-top-nav')
      const signOut = topNav.getByRole('button', { name: 'Sign out' })
      await expect(signOut).toBeVisible()
      await expect.poll(async () => {
        const bar = await topNav.boundingBox()
        const button = await signOut.boundingBox()
        if (!bar || !button) return Infinity
        return Math.abs(button.y + button.height / 2 - (bar.y + bar.height / 2))
      }).toBeLessThanOrEqual(1)
    }
    const community = routeRecordId('organization', '1305')
    await page.goto(pageUrl(origin + '/agreements?' + new URLSearchParams({ lang, organization: community })))
    await expect(main.getByRole('heading', { name: french ? 'Ententes' : 'Agreements', exact: true })).toBeVisible()
    await page.locator('gcds-breadcrumbs').getByRole('link', { name: home, exact: true }).press('Enter')
    await expect(main.getByRole('heading', { name: french ? 'Vos organisations' : 'Your organizations' })).toBeVisible()
    expect(new URL(page.url()).searchParams.has('organization')).toBe(false)
    await expect(main).toBeFocused()
    await expect.poll(() => page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(width)
    const open = french ? 'Ouvrir l’organisation' : 'Open organization'
    await main.getByRole('link', { name: open + ' — Community Access Society' }).press('Enter')
    await expect(main.getByRole('heading', { name: 'Community Access Society', level: 1, exact: true })).toBeVisible()
    await page.reload()
    await expect(main.getByRole('heading', { name: 'Community Access Society', level: 1, exact: true })).toBeVisible()
    await expect(main.locator('gcds-select[select-id="selected-organization"]')).toHaveCount(0)
    await page.locator('gcds-breadcrumbs').getByRole('link', { name: home, exact: true }).press('Enter')
    await main.getByRole('link', { name: manage + ' — Portal Layout Workshop' }).press('Enter')
    await expect(main.getByRole('heading', { name: french ? 'Profil' : 'Profile', level: 2, exact: true })).toBeVisible()
    await expect(main.getByText('Portal Layout Workshop', { exact: true })).toBeVisible()
    await page.goBack()
    await main.getByRole('link', { name: open + ' — Portal Layout Workshop' }).press('Enter')
    await expect(main.getByRole('heading', { name: 'Portal Layout Workshop', level: 1, exact: true })).toBeVisible()
    expect(new URL(page.url()).searchParams.get('organization')).toBe(routeRecordId('organization', fixture.organization))
    await page.goto(pageUrl(origin + '/organization-overview?' + new URLSearchParams({
      lang, organization: routeRecordId('organization', '999999'),
    })))
    await main.getByRole('link', { name: french ? 'Retour à l’accueil' : 'Return to Home' }).press('Enter')
    await expect(main.getByRole('heading', { name: french ? 'Vos organisations' : 'Your organizations' })).toBeVisible()
  })
}
