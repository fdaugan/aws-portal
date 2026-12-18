<script setup lang="ts">
/** Cloudscape modal: title and close button, scrolling content, actions on the right of the footer. */
const open = defineModel<boolean>({ required: true })
withDefaults(defineProps<{ title: string; description?: string; size?: 'small' | 'medium' | 'large' }>(), {
  size: 'medium',
})
const WIDTH = { small: 320, medium: 600, large: 820 } as const
</script>

<template>
  <v-dialog v-model="open" :max-width="WIDTH[size]" scrollable>
    <v-card class="aws-modal" :aria-label="title">
      <div class="aws-modal__header">
        <div class="aws-modal__heading">
          <h2 class="aws-h2">{{ title }}</h2>
          <p v-if="description" class="aws-modal__description">{{ description }}</p>
        </div>
        <v-btn icon="close" variant="text" size="small" aria-label="Close modal" @click="open = false" />
      </div>
      <v-card-text class="aws-modal__content">
        <slot />
      </v-card-text>
      <div v-if="$slots.footer" class="aws-modal__footer">
        <slot name="footer" />
      </div>
    </v-card>
  </v-dialog>
</template>
