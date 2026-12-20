<script setup lang="ts">
import { computed, ref, watch } from 'vue'
import { loadIconNames } from '../domain/icons.ts'
import { AWS_ICON_PREFIX, awsIconLabel } from '../domain/service-icons.ts'
import { useServiceIconsStore } from '../stores/service-icons.ts'
import AwsModal from './aws/AwsModal.vue'

type Tab = 'aws' | 'material'

const model = defineModel<string | undefined>()
const icons = useServiceIconsStore()
const open = ref(false)
const tab = ref<Tab>('material')
const query = ref('')
const names = ref<string[]>([])
const loading = ref(false)
const PER_ROW = 8
const TABS: [Tab, string, string][] = [
  ['aws', 'AWS', "AWS's Architecture Icons, from Settings → Service icons. The icon fills the account's avatar."],
  ['material', 'Material', "Material Design Icons, drawn on the account's color."],
]

// AWS's icons first, when this browser has them.
watch(open, (isOpen) => isOpen && (tab.value = icons.count ? 'aws' : 'material'))

watch([open, tab], async ([isOpen, current]) => {
  if (!isOpen || current !== 'material' || names.value.length) return
  loading.value = true
  try {
    names.value = await loadIconNames()
  } finally {
    loading.value = false
  }
})

function inRows<T>(items: T[]): T[][] {
  const result: T[][] = []
  for (let i = 0; i < items.length; i += PER_ROW) result.push(items.slice(i, i + PER_ROW))
  return result
}

const q = computed(() => query.value.trim().toLowerCase())
const materialRows = computed(() => inRows(q.value ? names.value.filter((n) => n.includes(q.value)) : names.value))
const awsRows = computed(() => {
  const all = icons.names.map((name) => ({ name, label: awsIconLabel(name) }))
  return inRows(q.value ? all.filter((i) => i.label.toLowerCase().includes(q.value)) : all)
})
const placeholder = computed(() =>
  tab.value === 'aws' ? 'Search AWS icons (e.g. storage, security, lambda)' : 'Search icons (e.g. database, shield, cart)',
)

/** The chosen icon as an image, when it is one of AWS's and this browser has it. */
const awsPreview = computed(() =>
  model.value?.startsWith(AWS_ICON_PREFIX) ? icons.urlOf(model.value.slice(AWS_ICON_PREFIX.length)) : undefined,
)
const materialPreview = computed(() => (model.value && !model.value.startsWith(AWS_ICON_PREFIX) ? model.value : undefined))

function pick(value: string) {
  model.value = value
  open.value = false
}
</script>

<template>
  <div class="d-flex align-center ga-2">
    <v-avatar color="surface-variant" rounded="lg">
      <img v-if="awsPreview" :src="awsPreview" alt="" width="40" height="40" class="icon-picker__preview" />
      <v-icon v-else-if="materialPreview" :icon="materialPreview" size="24" />
      <v-icon v-else icon="mdi-image-off-outline" size="24" title="No icon" />
    </v-avatar>
    <v-btn @click="open = true">Choose icon</v-btn>
    <v-btn v-if="model" variant="text" @click="model = undefined">No icon</v-btn>
    <AwsModal v-model="open" title="Choose an icon">
      <v-btn-toggle :model-value="tab" mandatory aria-label="Icon set" class="mb-3" @update:model-value="(v: Tab) => (tab = v)">
        <v-btn v-for="[value, text, help] in TABS" :key="value" :value="value" :aria-pressed="tab === value" size="small">
          {{ text }}
          <v-tooltip activator="parent" location="top" max-width="320" :text="help" />
        </v-btn>
      </v-btn-toggle>
      <v-text-field v-model="query" :placeholder="placeholder" prepend-inner-icon="search" autofocus aria-label="Search icons" class="mb-3" />
      <template v-if="tab === 'aws'">
        <p v-if="!icons.count" class="text-text-muted">
          No AWS icon in this browser yet: download them in Settings → Service icons.
        </p>
        <template v-else>
          <v-virtual-scroll :items="awsRows" height="360" item-height="56">
            <template #default="{ item: row }">
              <div class="d-flex">
                <v-btn
                  v-for="icon in row"
                  :key="icon.name"
                  icon
                  :aria-label="icon.label"
                  :variant="model === `${AWS_ICON_PREFIX}${icon.name}` ? 'tonal' : 'text'"
                  @click="pick(`${AWS_ICON_PREFIX}${icon.name}`)"
                >
                  <img :src="icons.urlOf(icon.name)" alt="" width="24" height="24" />
                  <v-tooltip activator="parent" location="top" :text="icon.label" />
                </v-btn>
              </div>
            </template>
          </v-virtual-scroll>
          <p v-if="!awsRows.length" class="text-text-muted">No icon matches.</p>
        </template>
      </template>
      <template v-else>
        <v-progress-linear v-if="loading" indeterminate />
        <v-virtual-scroll v-else :items="materialRows" height="360" item-height="56">
          <template #default="{ item: row }">
            <div class="d-flex">
              <v-tooltip v-for="name in row" :key="name" location="top" :text="name">
                <template #activator="{ props: tip }">
                  <v-btn
                    v-bind="tip"
                    :icon="`mdi-${name}`"
                    :aria-label="name"
                    :color="model === `mdi-${name}` ? 'primary' : undefined"
                    variant="text"
                    @click="pick(`mdi-${name}`)"
                  />
                </template>
              </v-tooltip>
            </div>
          </template>
        </v-virtual-scroll>
        <p v-if="!loading && !materialRows.length" class="text-text-muted">No icon matches.</p>
      </template>
      <template #footer>
        <v-btn variant="text" @click="open = false">Cancel</v-btn>
      </template>
    </AwsModal>
  </div>
</template>
