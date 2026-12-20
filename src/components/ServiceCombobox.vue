<script setup lang="ts">
import { computed } from 'vue'
import { SERVICES } from '../../shared/services.ts'
import { useServiceIconsStore } from '../stores/service-icons.ts'

/** A console page: a service of the catalog (stored by its id), or whatever is typed. Shows AWS's icons once loaded. */
const model = defineModel<string | undefined>()
defineProps<{ placeholder?: string }>()
const icons = useServiceIconsStore()

const items = SERVICES.map((s) => ({ title: s.label, value: s.id }))
const fieldIcon = computed(() => (model.value ? icons.urlFor(model.value) : undefined))

/** A catalog pick stores its id; free text (a console path) is stored as typed. */
function update(value: unknown) {
  if (value && typeof value === 'object' && 'value' in value) model.value = String((value as { value: string }).value)
  else model.value = typeof value === 'string' && value.trim() ? value.trim() : undefined
}
</script>

<template>
  <v-combobox :model-value="model" :items="items" :placeholder="placeholder" :return-object="false" clearable @update:model-value="update">
    <template v-if="fieldIcon" #prepend-inner>
      <img :src="fieldIcon" alt="" width="16" height="16" class="service-icon" />
    </template>
    <template #item="{ props: itemProps, item }">
      <v-list-item v-bind="itemProps" role="option">
        <!-- Once icons are loaded, a service without one keeps the place of its icon, so that names line up. -->
        <template v-if="icons.serviceCount" #prepend>
          <img v-if="icons.urlFor(item.value)" :src="icons.urlFor(item.value)" alt="" width="16" height="16" class="service-icon service-icon--list" />
          <span v-else class="service-icon service-icon--list service-icon--empty" />
        </template>
      </v-list-item>
    </template>
  </v-combobox>
</template>
