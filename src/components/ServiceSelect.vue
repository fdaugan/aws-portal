<script setup lang="ts">
import { SERVICES } from '../../shared/services.ts'
import AwsFormField from './aws/AwsFormField.vue'

const model = defineModel<string | undefined>()
defineProps<{ label: string; hint?: string }>()

const items = SERVICES.map((s) => ({ title: s.label, value: s.id }))
/** A catalog pick stores its id; free text (a console path) is stored as typed. */
function update(value: unknown) {
  if (value && typeof value === 'object' && 'value' in value) model.value = String((value as { value: string }).value)
  else model.value = typeof value === 'string' && value.trim() ? value.trim() : undefined
}
</script>

<template>
  <AwsFormField :label="label" :constraint="hint ?? 'Pick a service or type a console path, e.g. cloudwatch/home#dashboards'">
    <template #default="{ id }">
      <v-combobox
        :id="id"
        :model-value="model"
        :items="items"
        placeholder="Choose a service"
        :return-object="false"
        clearable
        @update:model-value="update"
      />
    </template>
  </AwsFormField>
</template>
