<script setup lang="ts">
import type { Crumb } from '../../domain/breadcrumbs.ts'

/** The console's breadcrumbs: underlined links separated by slashes, the current page last and not a link. */
defineProps<{ items: Crumb[] }>()
const emit = defineEmits<{ select: [crumb: Crumb] }>()
</script>

<template>
  <nav class="aws-breadcrumbs" aria-label="Breadcrumbs">
    <ol>
      <li v-for="(crumb, i) in items" :key="i">
        <span v-if="i" class="aws-breadcrumbs__separator" aria-hidden="true">/</span>
        <span v-if="crumb.current" aria-current="page" class="aws-breadcrumbs__current" :title="crumb.text">{{ crumb.text }}</span>
        <a v-else href="#" class="aws-link" :title="crumb.text" @click.prevent="emit('select', crumb)">{{ crumb.text }}</a>
      </li>
    </ol>
  </nav>
</template>
