<script setup lang="ts">
/** Cloudscape status indicator: a status icon in its color, then the text in body color. */
export type StatusType = 'success' | 'warning' | 'error' | 'info' | 'stopped' | 'pending'
defineProps<{ type: StatusType }>()
const ICON: Record<StatusType, string> = {
  success: 'status-positive',
  warning: 'status-warning',
  error: 'status-negative',
  info: 'status-info',
  stopped: 'status-stopped',
  pending: 'status-pending',
}
const COLOR: Record<StatusType, string> = {
  success: 'text-success',
  warning: 'text-warning',
  error: 'text-error',
  info: 'text-info',
  stopped: 'text-text-muted',
  pending: 'text-text-muted',
}
</script>

<template>
  <span class="aws-status">
    <v-icon :icon="ICON[type]" :class="COLOR[type]" class="me-1" />
    <slot />
  </span>
</template>
