<script setup lang="ts">
import { computed } from 'vue'
import { breadcrumbTrail, type Crumb } from '../domain/breadcrumbs.ts'
import { useAwsStore } from '../stores/aws.ts'
import { useViewStore } from '../stores/view.ts'
import AwsBreadcrumbs from './aws/AwsBreadcrumbs.vue'

/** The console's toolbar under the top bar: the side-panel toggle, then where the list is (the breadcrumbs). */
const aws = useAwsStore()
const view = useViewStore()
const crumbs = computed(() => {
  const ouSession = aws.allSessions ? aws.sessions.find((s) => s.id === view.ouSession) : undefined
  return breadcrumbTrail(aws.currentSession?.name, view.ouNode, {
    allSessions: aws.allSessions,
    ...(ouSession ? { ouSession: { id: ouSession.id, name: ouSession.name } } : {}),
  })
})

function select(crumb: Crumb) {
  view.ouSession = crumb.ouSession
  view.ouNode = crumb.ouNode
}
</script>

<template>
  <v-app-bar flat height="36" color="background" class="aws-toolbar">
    <v-btn
      icon="menu"
      variant="text"
      class="aws-toolbar__toggle"
      :class="{ 'aws-toolbar__toggle--open': view.navigationOpen }"
      :aria-label="view.navigationOpen ? 'Close navigation' : 'Open navigation'"
      :title="view.navigationOpen ? 'Close navigation' : 'Open navigation'"
      :aria-expanded="view.navigationOpen"
      @click="view.setNavigationOpen(!view.navigationOpen)"
    />
    <AwsBreadcrumbs :items="crumbs" class="aws-toolbar__breadcrumbs" @select="select" />
  </v-app-bar>
</template>
