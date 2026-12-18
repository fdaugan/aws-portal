<script setup lang="ts">
import { computed } from 'vue'
import { useAwsStore } from '../stores/aws.ts'

/** compact: for the side navigation, where the counts alone fit. */
const props = defineProps<{ compact?: boolean }>()
const aws = useAwsStore()

const plural = (n: number, word: string) => `${n} ${word}${n === 1 ? '' : 's'}`
const step = computed(() => {
  const p = aws.orgProgress
  if (!p) return ''
  if (p.step === 'discover') {
    return props.compact
      ? 'Finding the management account…'
      : 'Finding the management account and the Identity Center delegated administrator…'
  }
  return props.compact ? '' : 'Reading the OU paths…'
})
const counts = computed(() => {
  const p = aws.orgProgress
  if (p?.step !== 'paths' || p.ousRead === undefined) return ''
  return `${plural(p.ousRead, 'OU')} read, ${p.ousLeft} to go · ${plural(p.accounts ?? 0, 'account')} placed`
})
</script>

<template>
  <div v-if="aws.orgProgress" class="aws-org-progress" :class="{ 'aws-org-progress--compact': compact }">
    <v-progress-linear indeterminate color="primary" height="4" rounded aria-label="Reading the organization" />
    <div class="aws-small text-text-body-secondary mt-1">
      <span v-if="step" role="status">{{ step }}</span>
      <span v-if="counts" :class="{ 'ms-1': step }">{{ counts }}</span>
    </div>
  </div>
</template>
