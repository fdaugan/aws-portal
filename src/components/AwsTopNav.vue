<script setup lang="ts">
import SessionPicker from './SessionPicker.vue'

/**
 * The console's top bar: light (dark in dark mode), product on the left, utilities on the right separated by thin
 * rules. The side-panel toggle lives in the toolbar under it (AwsToolbar).
 */
const emit = defineEmits<{ settings: []; launcher: [] }>()
const shortcut = typeof navigator !== 'undefined' && /Mac|iPhone|iPad/.test(navigator.platform) ? '⌘K' : 'Ctrl-K'
</script>

<template>
  <v-app-bar flat height="44" color="top-nav" class="aws-top-nav">
    <div class="aws-top-nav__identity">
      <span class="aws-top-nav__logo" aria-hidden="true"><v-icon icon="key" /></span>
      <span class="aws-top-nav__title">AWS Sessions</span>
    </div>
    <v-spacer />
    <v-btn
      icon="search"
      variant="text"
      size="small"
      class="me-2"
      :aria-label="`Open an account (${shortcut})`"
      :title="`Open an account (${shortcut} or /)`"
      @click="emit('launcher')"
    />
    <span class="aws-top-nav__divider me-3" aria-hidden="true" />
    <SessionPicker />
    <span class="aws-top-nav__divider mx-3" aria-hidden="true" />
    <v-btn icon="settings" variant="text" size="small" class="me-3" aria-label="Settings" title="Settings" @click="emit('settings')" />
  </v-app-bar>
</template>
