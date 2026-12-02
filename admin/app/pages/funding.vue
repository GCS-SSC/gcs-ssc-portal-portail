<script setup lang="ts">
import FundingEditor from '~/components/funding/FundingEditor.vue'

const demo = useAdminDemo()
const { actorId } = useAdminTenancy()
const { activeAgency, records, storageStatus, editable, save } = useAgencyFunding()
</script>

<template>
  <FundingEditor :active-agency="activeAgency ?? undefined" :records="records" :editable="editable" :save="save"
    :demo="{ actorId, generation: demo.resetGeneration.value, storageStatus, setDirty: demo.setDirty, requestDiscard: demo.requestDiscard }" />
</template>
