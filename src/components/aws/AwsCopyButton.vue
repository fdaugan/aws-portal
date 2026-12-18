<script setup lang="ts">
import { useCopyFeedback } from '../../composables/useCopyFeedback.ts'

/** Cloudscape copy-to-clipboard: a button, and "Copied" said right next to it rather than in a notice. */
// placement: where "Copied" opens; 'bottom' where nothing fits above, as in the top navigation.
withDefaults(defineProps<{ text: string; label?: string; variant?: 'outlined' | 'text'; placement?: 'top' | 'bottom' }>(), {
  label: 'Copy',
  variant: 'outlined',
  placement: 'top',
})
const { state, copy } = useCopyFeedback()
</script>

<template>
  <span class="aws-copy">
    <v-btn size="small" :variant="variant" prepend-icon="copy" @click="copy(text)">{{ label }}</v-btn>
    <span v-if="state !== 'idle'" class="aws-copy__popover" :class="`aws-copy__popover--${placement}`" role="status">
      <v-icon
        :icon="state === 'copied' ? 'status-positive' : 'status-negative'"
        :class="state === 'copied' ? 'text-success' : 'text-error'"
        class="me-1"
      />{{ state === 'copied' ? 'Copied' : 'Failed to copy' }}
    </span>
  </span>
</template>
