<script setup lang="ts">
/** Cloudscape badge: small bold label on a filled background. */
withDefaults(defineProps<{ color?: 'grey' | 'blue' | 'green' | 'red' }>(), { color: 'grey' })
</script>

<template>
  <span class="aws-badge" :class="`aws-badge--${color}`"><slot /></span>
</template>
