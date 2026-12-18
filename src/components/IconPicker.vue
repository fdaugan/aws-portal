<script setup lang="ts">
import { computed, ref, watch } from 'vue'
import { loadIconNames } from '../domain/icons.ts'
import AwsModal from './aws/AwsModal.vue'

const model = defineModel<string | undefined>()
const open = ref(false)
const query = ref('')
const names = ref<string[]>([])
const loading = ref(false)
const PER_ROW = 8

watch(open, async (isOpen) => {
  if (!isOpen || names.value.length) return
  loading.value = true
  try {
    names.value = await loadIconNames()
  } finally {
    loading.value = false
  }
})

const rows = computed(() => {
  const q = query.value.trim().toLowerCase()
  const matches = q ? names.value.filter((n) => n.includes(q)) : names.value
  const result: string[][] = []
  for (let i = 0; i < matches.length; i += PER_ROW) result.push(matches.slice(i, i + PER_ROW))
  return result
})

function pick(name: string) {
  model.value = `mdi-${name}`
  open.value = false
}
</script>

<template>
  <div class="d-flex align-center ga-2">
    <v-avatar color="surface-variant" rounded="lg">
      <v-icon v-if="model" :icon="model" size="24" />
      <v-icon v-else icon="mdi-image-off-outline" size="24" title="No icon" />
    </v-avatar>
    <v-btn @click="open = true">Choose icon</v-btn>
    <v-btn v-if="model" variant="text" @click="model = undefined">No icon</v-btn>
    <AwsModal v-model="open" title="Choose an icon">
      <v-text-field v-model="query" placeholder="Search icons (e.g. database, shield, cart)" prepend-inner-icon="search" autofocus aria-label="Search icons" class="mb-3" />
      <v-progress-linear v-if="loading" indeterminate />
      <v-virtual-scroll v-else :items="rows" height="360" item-height="56">
        <template #default="{ item: row }">
          <div class="d-flex">
            <v-btn
              v-for="name in row"
              :key="name"
              :icon="`mdi-${name}`"
              :title="name"
              :color="model === `mdi-${name}` ? 'primary' : undefined"
              variant="text"
              @click="pick(name)"
            />
          </div>
        </template>
      </v-virtual-scroll>
      <p v-if="!loading && !rows.length" class="text-text-muted">No icon matches.</p>
      <template #footer>
        <v-btn variant="text" @click="open = false">Cancel</v-btn>
      </template>
    </AwsModal>
  </div>
</template>
