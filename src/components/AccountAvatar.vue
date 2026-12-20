<script setup lang="ts">
import { computed } from 'vue'
import { AWS_ICON_PREFIX } from '../domain/service-icons.ts'
import type { AccountPrefs } from '../domain/settings-schema.ts'
import { useServiceIconsStore } from '../stores/service-icons.ts'

const props = withDefaults(defineProps<{ prefs: AccountPrefs; name: string; size?: number }>(), { size: 32 })
const icons = useServiceIconsStore()

const initials = computed(() =>
  props.name
    .split(/[\s_.-]+/)
    .filter(Boolean)
    .slice(0, 2)
    .map((part) => part[0]!.toUpperCase())
    .join(''),
)
/** An AWS icon chosen for the account: its image, while this browser has it. */
const awsIcon = computed(() => (props.prefs.icon?.startsWith(AWS_ICON_PREFIX) ? icons.urlOf(props.prefs.icon.slice(AWS_ICON_PREFIX.length)) : undefined))
const materialIcon = computed(() => (props.prefs.icon && !props.prefs.icon.startsWith(AWS_ICON_PREFIX) ? props.prefs.icon : undefined))
</script>

<template>
  <v-avatar v-if="awsIcon" :size="size" class="aws-avatar aws-avatar--aws">
    <img :src="awsIcon" alt="" :width="size" :height="size" />
  </v-avatar>
  <v-avatar v-else :size="size" :color="prefs.color || 'badge-grey'" class="aws-avatar" :class="{ 'aws-avatar--plain': !prefs.color }">
    <v-icon v-if="materialIcon" :icon="materialIcon" :size="Math.round(size * 0.6)" />
    <span v-else class="aws-avatar__initials" :style="{ fontSize: size < 28 ? '10px' : '12px' }">{{ initials }}</span>
  </v-avatar>
</template>
