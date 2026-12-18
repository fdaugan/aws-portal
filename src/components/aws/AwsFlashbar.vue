<script setup lang="ts">
import { useNotify } from '../../composables/useNotify.ts'

/** Cloudscape flashbar: notices pinned under the top navigation, above dialogs, newest first. */
const { notices, dismiss } = useNotify()
const ICON = { success: 'status-positive', info: 'status-info', warning: 'status-warning', error: 'status-negative' } as const
</script>

<template>
  <div class="aws-flashbar">
    <TransitionGroup name="aws-flash">
      <div
        v-for="n in notices"
        :key="n.id"
        class="aws-flash"
        :class="`aws-flash--${n.type}`"
        :role="n.type === 'error' ? 'alert' : 'status'"
      >
        <v-icon :icon="ICON[n.type]" class="aws-flash__icon" />
        <div class="aws-flash__text">{{ n.text }}</div>
        <v-btn icon="close" variant="text" size="small" aria-label="Dismiss" class="aws-flash__dismiss" @click="dismiss(n.id)" />
      </div>
    </TransitionGroup>
  </div>
</template>
