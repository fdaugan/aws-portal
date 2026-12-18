<script setup lang="ts">
import { useId } from 'vue'

/** Cloudscape form field: label above the control, description under the label, constraint or error under it. */
defineProps<{ label: string; description?: string; constraint?: string; error?: string }>()
const id = useId()
</script>

<template>
  <div class="aws-form-field">
    <label :for="id" class="aws-form-field__label">{{ label }}</label>
    <div v-if="description" class="aws-form-field__description">{{ description }}</div>
    <div class="aws-form-field__control">
      <slot :id="id" />
    </div>
    <div v-if="error" class="aws-form-field__error" role="alert">
      <v-icon icon="status-negative" class="me-1" />{{ error }}
    </div>
    <div v-else-if="constraint" class="aws-form-field__constraint">{{ constraint }}</div>
  </div>
</template>
