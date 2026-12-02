<script setup lang="ts">
import type { FundingRecord } from '~/domain/agencyFunding'
import { fundingCopy } from '~/locales/funding'

const props = defineProps<{ records: readonly Readonly<FundingRecord>[]; locale: 'en' | 'fr' }>()
const { localePath } = useLocale()
const copy = computed(() => fundingCopy[props.locale])
const programs = computed(() => props.records.filter(item => item.kind === 'program').map(program => ({
  ...program,
  streams: props.records.filter(item => item.parentId === program.id && item.kind === 'stream').map(stream => ({
    ...stream,
    groups: (['agreement', 'opportunity'] as const).map(kind => ({
      kind,
      records: props.records.filter(item => item.parentId === stream.id && item.kind === kind),
    })),
  })),
})))
const recordPath = (id: string) => localePath(`/funding?record=${encodeURIComponent(id)}`)
</script>

<template>
  <p v-if="!programs.length">{{ copy.empty }}</p>
  <ul v-else class="programs">
    <li v-for="program in programs" :key="program.id">
      <h3><NuxtLink :to="recordPath(program.id)">{{ program.title[locale] }}</NuxtLink></h3>
      <p class="group-title">{{ copy.sections.stream }}</p>
      <p v-if="!program.streams.length">{{ copy.empty }}</p>
      <ul v-else class="branch">
        <li v-for="stream in program.streams" :key="stream.id">
          <h4><NuxtLink :to="recordPath(stream.id)">{{ stream.title[locale] }}</NuxtLink></h4>
          <div class="branch">
            <div v-for="group in stream.groups" :key="group.kind">
              <p class="group-title">{{ copy.sections[group.kind] }}</p>
              <p v-if="!group.records.length">{{ copy.empty }}</p>
              <ul v-else>
                <li v-for="record in group.records" :key="record.id">
                  <NuxtLink :to="recordPath(record.id)">{{ record.title[locale] }}</NuxtLink>
                </li>
              </ul>
            </div>
          </div>
        </li>
      </ul>
    </li>
  </ul>
</template>

<style scoped>
.programs, .branch { list-style: none; margin: 0; padding: 0; }
.programs > li { border-block-start: 1px solid var(--gcds-border-default, #d6d9dc); padding-block: .75rem; }
.branch { border-inline-start: 2px solid var(--gcds-border-default, #d6d9dc); padding-inline-start: clamp(.75rem, 3vw, 1.5rem); }
.branch > li + li { margin-block-start: 1rem; }
h3, h4 { margin: 0; font: var(--gcds-heading-h5-desktop); }
p { margin: 0; }
.group-title { font: var(--gcds-font-text-small); font-weight: 700; margin-block-start: .5rem; }
a { display: inline-flex; align-items: center; min-height: 44px; overflow-wrap: anywhere; }
</style>
