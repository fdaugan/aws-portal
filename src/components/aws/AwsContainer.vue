<script setup lang="ts">
/** Cloudscape container: a rounded, shadowed panel with a header (title, counter, description, actions). */
defineProps<{ title: string; counter?: number; description?: string }>()
</script>

<template>
  <section class="aws-container">
    <header class="aws-container__header">
      <div class="aws-container__heading">
        <h2 class="aws-h2">
          {{ title }}<span v-if="counter !== undefined" class="aws-counter"> ({{ counter }})</span>
        </h2>
        <p v-if="description" class="aws-small text-text-muted mt-1">{{ description }}</p>
      </div>
      <div v-if="$slots.actions" class="aws-container__actions"><slot name="actions" /></div>
    </header>
    <slot />
  </section>
</template>
