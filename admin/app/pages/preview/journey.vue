<script setup lang="ts">
import { workspaceCopy } from '~/locales/workspace'

const { locale, localePath, t } = useLocale()
const { activeAgency, isRoot } = useAdminTenancy()
const copy = computed(() => workspaceCopy[locale.value])
const branches = computed(() => {
  const messages = copy.value
  const step = (path: string, label: string) => ({ path, label })
  const fundingPath = '/funding'
  const forms = [
    step(fundingPath, messages.opportunityFormPath),
    step(fundingPath, messages.agreementFormPath),
  ]
  return [
    {
      source: 'manual',
      title: messages.manualPath,
      steps: [
        step(fundingPath, messages.setupProgram),
        step(fundingPath, messages.setupStream),
        step(fundingPath, messages.setupVariables),
        step(fundingPath, messages.manualAgreements),
        step(fundingPath, messages.setupAgreementContext),
        step(fundingPath, messages.setupOpportunity),
        ...forms,
      ],
    },
    {
      source: 'extension',
      title: messages.extensionPath,
      steps: [
        step(fundingPath, messages.extensionCatalogue),
        step(fundingPath, messages.extensionAgreements),
        ...forms,
      ],
    },
  ]
})
</script>

<template>
  <div class="journey">
    <DemoPageHeading :title="t('journey')" />
    <p>{{ copy.journeyIntro }}</p>
    <section class="journey-stage" aria-labelledby="root-setup">
      <h2 id="root-setup">{{ copy.rootSetup }}</h2>
      <ol class="journey-steps journey-entry">
        <li v-for="step in [copy.createAgency, copy.delegate]" :key="step">
          <NuxtLink v-if="isRoot" :to="localePath('/access')">{{ step }}</NuxtLink>
          <span v-else>{{ step }}</span>
        </li>
      </ol>
    </section>
    <section class="journey-stage" aria-labelledby="agency-paths">
      <h2 id="agency-paths">{{ copy.agencyPaths }}</h2>
      <div class="journey-branches">
        <section v-for="branch in branches" :key="branch.source" class="journey-branch">
          <h3>{{ branch.title }}</h3>
          <ol class="journey-steps">
            <li v-for="step in branch.steps" :key="step.label">
              <NuxtLink v-if="!isRoot && activeAgency?.source === branch.source" :to="localePath(step.path)">{{ step.label }}</NuxtLink>
              <span v-else>{{ step.label }}</span>
            </li>
          </ol>
        </section>
      </div>
    </section>
    <section class="journey-stage" aria-labelledby="portal-outcomes">
      <h2 id="portal-outcomes">{{ copy.portalOutcomes }}</h2>
      <ul class="journey-outcomes">
        <li>{{ copy.outcomeProfile }}</li>
        <li>{{ copy.outcomeFunding }}</li>
        <li>{{ copy.outcomeAgreements }}</li>
      </ul>
      <p>{{ copy.outcomeIsolation }}</p>
    </section>
  </div>
</template>

<style scoped>
.journey { --journey-line: #687f99; --journey-surface: #eff3f7; }
.journey p { max-width: 65ch; }
.journey-stage { position: relative; padding: 1.25rem; margin-block: 1.5rem; background: var(--journey-surface); border-block-start: 3px solid #26374a; }
.journey-stage + .journey-stage::before { content: ''; position: absolute; width: 2px; height: 1.5rem; inset-block-end: calc(100% + 3px); inset-inline-start: 50%; background: var(--journey-line); }
.journey-stage h2, .journey-branch h3 { margin-block-start: 0; }
.journey-branches, .journey-steps { display: grid; gap: 1rem; }
.journey-entry, .journey-branches { grid-template-columns: repeat(2, minmax(0, 1fr)); }
.journey-steps { list-style: none; padding: 0; margin: 0; }
.journey-steps li { position: relative; }
.journey-steps li + li::before { content: ''; position: absolute; inset-block-start: -1rem; inset-inline-start: 50%; width: 2px; height: 1rem; background: var(--journey-line); }
.journey-entry li + li::before { inset-block-start: 50%; inset-inline-start: -1rem; width: 1rem; height: 2px; }
.journey-steps a, .journey-steps span { display: grid; place-items: center; min-height: 3.5rem; height: 100%; padding: .5rem .75rem; text-align: center; border: 1px solid #9cb0c3; border-radius: .25rem; background: white; }
.journey-steps a { font-weight: 700; }
.journey-steps a:hover { background: #e1ebf7; }
.journey-outcomes { padding-inline-start: 1.25rem; }
@media (width < 42rem) {
  .journey-entry, .journey-branches { grid-template-columns: minmax(0, 1fr); }
  .journey-entry li + li::before { inset-block-start: -1rem; inset-inline-start: 50%; width: 2px; height: 1rem; }
}
</style>
