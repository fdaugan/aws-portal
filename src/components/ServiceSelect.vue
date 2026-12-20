<script setup lang="ts">
import AwsFormField from './aws/AwsFormField.vue'
import ServiceCombobox from './ServiceCombobox.vue'

const model = defineModel<string | undefined>()
defineProps<{ label: string; hint?: string }>()
</script>

<template>
  <AwsFormField :label="label" :constraint="hint ?? 'Pick a service or type a console path, e.g. cloudwatch/home#dashboards'">
    <template #default="{ id }">
      <ServiceCombobox :id="id" v-model="model" placeholder="Choose a service" />
    </template>
  </AwsFormField>
</template>
