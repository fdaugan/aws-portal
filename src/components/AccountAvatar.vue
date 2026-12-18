<script setup lang="ts">
import { computed } from 'vue'
import type { AccountPrefs } from '../domain/settings-schema.ts'

const props = withDefaults(defineProps<{ prefs: AccountPrefs; name: string; size?: number }>(), { size: 32 })

const initials = computed(() =>
  props.name
    .split(/[\s_.-]+/)
    .filter(Boolean)
    .slice(0, 2)
    .map((part) => part[0]!.toUpperCase())
    .join(''),
)
</script>

<template>
  <v-avatar :size="size" :color="prefs.color || 'badge-grey'" class="aws-avatar" :class="{ 'aws-avatar--plain': !prefs.color }">
    <v-icon v-if="prefs.icon" :icon="prefs.icon" :size="Math.round(size * 0.6)" />
    <span v-else class="aws-avatar__initials" :style="{ fontSize: size < 28 ? '10px' : '12px' }">{{ initials }}</span>
  </v-avatar>
</template>
