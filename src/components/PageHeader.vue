<script setup lang="ts">
import { useAccountViews } from '../composables/useAccountViews.ts'
import { useViewStore } from '../stores/view.ts'

/** The page title and the filter; the breadcrumbs are in the toolbar (AwsToolbar). */
const view = useViewStore()
const { allSessions, filtering, filtered } = useAccountViews()
</script>

<template>
  <header class="aws-page-header">
    <h1 class="aws-h1">Accounts</h1>
    <div class="aws-text-filter mt-3">
      <v-text-field
        :model-value="view.query"
        :placeholder="allSessions ? 'Filter by name, account ID, OU or session' : 'Filter by name, account ID or OU'"
        prepend-inner-icon="search"
        aria-label="Filter accounts"
        clearable
        @update:model-value="(v: string | null) => (view.query = v ?? '')"
      />
      <v-chip
        v-if="view.tag"
        class="ms-3"
        size="small"
        closable
        :close-label="'Remove the tag filter'"
        @click:close="view.tag = undefined"
      >
        Tag: {{ view.tag }}
      </v-chip>
      <span v-if="filtering" class="aws-counter ms-4 text-no-wrap" role="status">
        {{ filtered.length }} {{ filtered.length === 1 ? 'match' : 'matches' }}
      </span>
    </div>
  </header>
</template>
