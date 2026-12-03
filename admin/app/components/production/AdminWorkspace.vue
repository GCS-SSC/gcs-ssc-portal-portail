<script setup lang="ts">
import { readRouteId, displayRecordId } from '@gcs-ssc-portal-portail/record-ids'
import AdminAudit from './AdminAudit.vue'
import AdminProvisioning from './AdminProvisioning.vue'
import AdminAgencyWorkspace from './AdminAgencyWorkspace.vue'
import AdminRequestError from './AdminRequestError.vue'
import { productionCopy } from '~/locales/production'

const props = defineProps<{ section: 'workspace' | 'access-log' | 'audit' | 'access' | 'funding' | 'organizations' | 'forms' | 'unavailable' }>()
const { locale, t, localePath } = useLocale()
const route = useRoute()
const router = useRouter()
const { session, profile } = useAdminProduction()
const copy = computed(() => productionCopy[locale.value])
const agencies = computed(() => profile.value?.agencies ?? [])
const agency = computed(() => typeof route.query.agency === 'string'
  ? agencies.value.find(item => item.id === readRouteId('agency', route.query.agency)) : agencies.value[0])
function selectAgency(event: Event) {
  const id = adminInput(event)
  void router.push(localePath(`/${props.section}?agency=${encodeURIComponent(id)}`))
}
</script>

<template>
  <template v-if="section === 'workspace'">
    <DemoPageHeading :title="t('workspace')" />
    <p v-if="session">{{ copy.signedIn }} <strong>{{ session.user.name }}</strong></p>
    <p v-if="profile?.isRoot"><NuxtLink :to="localePath('/access')">{{ t('access') }}</NuxtLink></p>
    <h2>{{ copy.agency }}</h2>
    <p v-if="!agencies.length">{{ copy.noAgencies }}</p>
    <ul v-else class="production-records">
      <li v-for="item in agencies" :key="item.id">
        <h3 :lang="locale">{{ item.name[locale] }}</h3>
        <p>{{ copy[item.source] }}<span v-if="item.role"> · {{ copy[item.role] }}</span></p>
        <ul>
          <li v-for="task in ['funding', 'organizations', 'forms'] as const" :key="task">
            <NuxtLink :to="localePath(`/${task}?agency=${encodeURIComponent(item.id)}`)">{{ t(task) }}</NuxtLink>
          </li>
        </ul>
      </li>
    </ul>
  </template>
  <template v-else-if="section === 'audit' || section === 'access-log'">
    <AdminAudit v-if="profile?.isRoot" :kind="section === 'audit' ? 'change' : 'access'" />
    <template v-else><DemoPageHeading :title="t(section === 'audit' ? 'audit' : 'accessLog')" /><AdminRequestError code="forbidden" /></template>
  </template>
  <template v-else-if="section === 'access'">
    <AdminProvisioning v-if="profile?.isRoot" />
    <template v-else><DemoPageHeading :title="t('access')" /><AdminRequestError code="forbidden" /></template>
  </template>
  <template v-else-if="section === 'unavailable'">
    <DemoPageHeading :title="copy.unavailableRoute" />
    <p><NuxtLink :to="localePath('/workspace')">{{ t('workspace') }}</NuxtLink></p>
  </template>
  <template v-else>
    <DemoPageHeading :title="t(section)" />
    <p v-if="!agencies.length">{{ copy.noAgencies }}</p>
    <template v-else>
      <gcds-select select-id="production-agency" name="production-agency" :label="copy.selectAgency" :lang="locale"
        :value="agency?.id ?? ''" validate-on="other" @gcdsChange="selectAgency">
        <option v-if="!agency" value="">{{ copy.choose }}</option>
        <option v-for="item in agencies" :key="item.id" :value="item.id">{{ item.name[locale] }} · {{ displayRecordId('agency', item.id) }}</option>
      </gcds-select>
      <AdminAgencyWorkspace v-if="agency" :key="agency.id" :agency="agency" :root="Boolean(profile?.isRoot)" :section="section" />
      <AdminRequestError v-else code="forbidden" />
    </template>
  </template>
</template>
