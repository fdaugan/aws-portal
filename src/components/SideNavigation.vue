<script setup lang="ts">
import { nextTick } from 'vue'
import { NAVIGATION_BREAKPOINT, useViewStore } from '../stores/view.ts'
import OuTree from './OuTree.vue'

const view = useViewStore()
// The toolbar's toggle opens and closes the panel at every width: in the page on a wide screen, over it on a narrow
// one. Closed, Vuetify keeps the drawer in the page but inert.

/** Closes the panel from its own button, and gives the focus to the toolbar toggle that opens it again. */
async function close() {
  view.setNavigationOpen(false)
  await nextTick()
  document.querySelector<HTMLElement>('[aria-label="Open navigation"]')?.focus()
}
</script>

<template>
  <v-navigation-drawer
    :model-value="view.navigationOpen"
    width="280"
    :mobile-breakpoint="NAVIGATION_BREAKPOINT"
    disable-resize-watcher
    class="aws-side-nav-drawer"
    @update:model-value="(open: boolean) => !view.wide && view.setNavigationOpen(open)"
  >
    <OuTree @close="close" />
  </v-navigation-drawer>
</template>
