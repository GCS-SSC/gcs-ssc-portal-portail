<script setup lang="ts">
const portal = usePortal()
const { locale, localize, localePath } = useLocale()
const requests = computed(() => portal.bundles.value.filter(bundle => bundle.status === 'information-requested'))
const drafts = computed(() => portal.bundles.value.filter(bundle => bundle.status === 'draft'))
const recent = computed(() => [...portal.bundles.value].sort((a, b) => b.updatedAt.localeCompare(a.updatedAt)).slice(0, 5))
function path(destination: string) { return localePath(`${destination}?organization=${portal.organization.value?.id ?? ''}`) }
</script>

<template>
  <div>
    <h1 class="page-heading">{{ locale === 'fr' ? 'Accueil' : 'Home' }}</h1>
    <template v-if="portal.person.value && portal.organization.value">
      <div class="home-layout"><div class="home-main">
      <section aria-labelledby="requests-heading" class="home-section">
        <h2 id="requests-heading" class="home-section-heading">{{ locale === 'fr' ? 'Renseignements à fournir' : 'Information to provide' }}</h2>
        <DiscoveryBundleList v-if="requests.length" :bundles="requests" />
        <p v-else class="empty-state">{{ locale === 'fr' ? 'Aucun renseignement demandé pour vos dossiers accessibles.' : 'No information requests for your accessible records.' }}</p>
      </section>
      <section aria-labelledby="drafts-heading" class="home-section">
        <h2 id="drafts-heading" class="home-section-heading">{{ locale === 'fr' ? 'Reprendre un brouillon' : 'Resume a draft' }}</h2>
        <DiscoveryBundleList v-if="drafts.length" :bundles="drafts" />
        <p v-else class="empty-state">{{ locale === 'fr' ? 'Vous n’avez aucun brouillon accessible. Choisissez une entente ou une occasion de financement pour commencer.' : 'You have no accessible drafts. Choose an agreement or funding opportunity to begin.' }}</p>
      </section>
      <section aria-labelledby="recent-heading" class="home-section">
        <h2 id="recent-heading" class="home-section-heading">{{ locale === 'fr' ? 'Activité récente' : 'Recent activity' }}</h2>
        <DiscoveryBundleList v-if="recent.length" :bundles="recent" />
        <p v-else class="empty-state">{{ locale === 'fr' ? 'Aucune activité pour vos dossiers accessibles.' : 'No activity for your accessible records.' }}</p>
      </section>
      </div>
      <aside class="journey-links" :aria-label="locale === 'fr' ? 'Vos activités' : 'Your activities'">
        <section>
          <h2><NuxtLink :to="path('/agreements')">{{ locale === 'fr' ? 'Ententes' : 'Agreements' }}</NuxtLink></h2>
          <p>{{ locale === 'fr' ? 'Formulaires et soumissions par sujet.' : 'Forms and submissions by subject.' }}</p>
        </section>
        <section>
          <h2><NuxtLink :to="path('/funding')">{{ locale === 'fr' ? 'Financement' : 'Funding' }}</NuxtLink></h2>
          <p>{{ locale === 'fr' ? 'Occasions et historique des demandes.' : 'Opportunities and application history.' }}</p>
        </section>
      </aside>
      </div>
    </template>
    <p v-else class="empty-state">{{ locale === 'fr' ? 'Connectez-vous et choisissez une organisation pour commencer.' : 'Sign in and choose an organization to begin.' }} <NuxtLink :to="localePath('/')">{{ locale === 'fr' ? 'Connexion simulée' : 'Simulated sign in' }}</NuxtLink></p>
  </div>
</template>

<style scoped>
.home-layout { display: grid; grid-template-columns: minmax(0, 2fr) minmax(15rem, 1fr); gap: 3rem; }
.home-main { min-width: 0; }
.home-section { margin-block: 0 2.5rem; }
.home-section-heading { font: var(--gcds-heading-h3-desktop); }
h2 { margin-bottom: .8rem; }
.home-section:first-child h2 { margin-top: 0; }
.journey-links { border-top: 4px solid #26374a; padding-top: 1rem; }
.journey-links h2 { font-size: 1.5rem; margin-top: 1rem; }
.journey-links section + section { margin-top: 2rem; border-top: 1px solid #d6d9dc; padding-top: 1rem; }
@media (max-width: 56rem) { .home-layout { grid-template-columns: minmax(0, 1fr); gap: 1rem; } }
@media (width < 48em) { .home-section-heading { font: var(--gcds-heading-h3-mobile); } }
</style>
