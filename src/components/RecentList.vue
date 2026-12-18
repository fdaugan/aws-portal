<script setup lang="ts">
import { onMounted, onUnmounted, ref } from 'vue'
import { useAccountViews } from '../composables/useAccountViews.ts'
import { useOpenConsole } from '../composables/useOpenConsole.ts'
import { formatRelative } from '../domain/format.ts'
import type { AccountView } from '../domain/listing.ts'
import { useSettingsStore } from '../stores/settings.ts'
import AccountAvatar from './AccountAvatar.vue'
import AwsContainer from './aws/AwsContainer.vue'

const { allSessions, recents } = useAccountViews()
const { openConsole } = useOpenConsole()
const settings = useSettingsStore()
const emit = defineEmits<{ edit: [view: AccountView] }>()

const now = ref(new Date())
let timer: ReturnType<typeof setInterval> | undefined
onMounted(() => (timer = setInterval(() => (now.value = new Date()), 60_000)))
onUnmounted(() => clearInterval(timer))
</script>

<template>
  <AwsContainer v-if="recents.length" title="Recently opened" :counter="recents.length">
    <table class="aws-table">
      <colgroup>
        <col />
        <col style="width: 30%" />
        <col style="width: 20%" />
        <col style="width: 96px" />
      </colgroup>
      <thead>
        <tr>
          <th scope="col">Account</th>
          <th scope="col">Role</th>
          <th scope="col">Opened</th>
          <th scope="col">Actions</th>
        </tr>
      </thead>
      <tbody>
        <tr v-for="item in recents" :key="`${item.view.sessionId}/${item.view.account.accountId}/${item.roleName}`" class="recent-row">
          <td>
            <div class="d-flex align-center ga-2">
              <AccountAvatar :prefs="item.view.prefs" :name="item.view.displayName" :size="24" />
              <button
                type="button"
                class="aws-link aws-link--account aws-truncate"
                :title="`Open ${item.view.displayName} as ${item.roleName}`"
                @click="openConsole(item.view.sessionId, item.view.account, item.roleName)"
              >
                {{ item.view.displayName }}
              </button>
              <span v-if="allSessions" class="aws-small text-text-muted aws-truncate recent-row__session">{{ item.view.sessionName }}</span>
            </div>
          </td>
          <td><div class="aws-truncate" :title="item.roleName">{{ item.roleName }}</div></td>
          <td class="text-text-muted">{{ formatRelative(item.at, now) }}</td>
          <td class="recent-row__actions">
            <v-btn
              :icon="item.view.prefs.favorite ? 'star-filled' : 'star'"
              :class="{ 'recent-row__star--on': item.view.prefs.favorite }"
              :aria-pressed="!!item.view.prefs.favorite"
              :aria-label="`${item.view.prefs.favorite ? 'Remove' : 'Add'} ${item.view.displayName} ${item.view.prefs.favorite ? 'from' : 'to'} favorites`"
              :title="item.view.prefs.favorite ? 'Remove from favorites' : 'Add to favorites'"
              variant="text"
              size="small"
              @click="settings.toggleFavorite(item.view.sessionId, item.view.account.accountId)"
            />
            <v-btn
              icon="edit"
              :aria-label="`Edit ${item.view.displayName}`"
              title="Edit"
              variant="text"
              size="small"
              @click="emit('edit', item.view)"
            />
          </td>
        </tr>
      </tbody>
    </table>
  </AwsContainer>
</template>
