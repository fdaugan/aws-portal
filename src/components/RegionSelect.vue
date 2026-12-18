<script setup lang="ts">
import { REGIONS } from '../../shared/regions.ts'
import AwsFormField from './aws/AwsFormField.vue'

const model = defineModel<string | undefined>()
defineProps<{ label: string; hint?: string }>()
const items = REGIONS.map((r) => ({ title: `${r.id} — ${r.label}`, value: r.id }))
</script>

<template>
  <AwsFormField :label="label" :constraint="hint">
    <template #default="{ id }">
      <v-autocomplete
        :id="id"
        :model-value="model"
        :items="items"
        placeholder="Choose a region"
        clearable
        @update:model-value="(v: string | null) => (model = v || undefined)"
      />
    </template>
  </AwsFormField>
</template>
