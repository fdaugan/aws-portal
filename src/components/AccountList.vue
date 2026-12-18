<script setup lang="ts">
import { computed, onMounted, onUnmounted, ref } from 'vue'
import { useAccountViews } from '../composables/useAccountViews.ts'
import { formatRelative } from '../domain/format.ts'
import type { AccountView } from '../domain/listing.ts'
import { useAwsStore } from '../stores/aws.ts'
import { useSettingsStore } from '../stores/settings.ts'
import AccountRow from './AccountRow.vue'
import AwsContainer from './aws/AwsContainer.vue'
import CliProfilesDialog, { type CliProfilesTarget } from './CliProfilesDialog.vue'
import KeysDialog from './KeysDialog.vue'

const emit = defineEmits<{ edit: [view: AccountView] }>()
const aws = useAwsStore()
const settings = useSettingsStore()
const { allSessions, groups, views, filtered } = useAccountViews()

const now = ref(new Date())
let timer: ReturnType<typeof setInterval> | undefined
onMounted(() => (timer = setInterval(() => (now.value = new Date()), 60_000)))
onUnmounted(() => clearInterval(timer))
/** How old the saved list is (the oldest one, for every session): it is read again after an hour, or on Refresh. */
const updated = computed(() => {
  const times = groups.value.flatMap((g) => g.settings.accountsCache?.fetchedAt ?? [])
  if (!times.length) return undefined
  const oldest = times.reduce((a, b) => (Date.parse(a) <= Date.parse(b) ? a : b))
  return `Updated ${formatRelative(oldest, now.value)}`
})
const loading = computed(() => aws.loading.accounts || aws.loading.others)

const profileTarget = ref<CliProfilesTarget>()
const keysTarget = ref<{ sessionId: string; accountId: string; roleName: string; label: string }>()
const sortMode = computed({
  get: () => settings.settings.global.sortMode,
  set: (mode) => settings.setGlobal({ sortMode: mode }),
})
</script>

<template>
  <AwsContainer title="All accounts" :counter="filtered.length" :description="updated">
    <template #actions>
      <v-btn
        icon="refresh"
        aria-label="Refresh accounts"
        title="Refresh accounts"
        variant="outlined"
        size="small"
        :loading="loading"
        @click="aws.refreshAccounts()"
      />
      <v-btn-toggle v-model="sortMode" mandatory aria-label="Sort accounts by">
        <v-btn value="name" :aria-pressed="sortMode === 'name'" size="small">Name</v-btn>
        <v-btn value="id" :aria-pressed="sortMode === 'id'" size="small">Account ID</v-btn>
        <v-btn value="usage" :aria-pressed="sortMode === 'usage'" size="small">Usage</v-btn>
      </v-btn-toggle>
    </template>
    <v-skeleton-loader v-if="loading && !views.length" type="list-item-avatar-two-line@6" />
    <p v-else-if="!loading && !views.length && !aws.accountsError" class="text-text-muted py-4">
      {{ allSessions ? 'No accounts in these sessions.' : 'No accounts in this session.' }}
    </p>
    <p v-else-if="views.length && !filtered.length" class="text-text-muted py-4">No match.</p>
    <ul v-if="filtered.length" class="aws-account-list">
      <li v-for="view in filtered" :key="`${view.sessionId}/${view.account.accountId}`">
        <AccountRow
          :view="view"
          :show-session="allSessions"
          @edit="emit('edit', view)"
          @keys="(roleName) => (keysTarget = { sessionId: view.sessionId, accountId: view.account.accountId, roleName, label: view.displayName })"
          @profile="(roleName) => (profileTarget = { title: `CLI profile · ${view.displayName}`, items: [{ view, roleName }] })"
        />
      </li>
    </ul>
    <KeysDialog :target="keysTarget" @close="keysTarget = undefined" />
    <CliProfilesDialog :target="profileTarget" @close="profileTarget = undefined" />
  </AwsContainer>
</template>
