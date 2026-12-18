<script setup lang="ts">
import { computed, ref, useId } from 'vue'
import { useOpenConsole } from '../composables/useOpenConsole.ts'
import type { AccountView } from '../domain/listing.ts'
import { useSettingsStore } from '../stores/settings.ts'
import AccountAvatar from './AccountAvatar.vue'
import AccountLinks from './AccountLinks.vue'
import AwsBadge from './aws/AwsBadge.vue'

/** `showSession`: the list covers every session, so the row names its own. */
const props = defineProps<{ view: AccountView; showSession?: boolean }>()
const emit = defineEmits<{ edit: []; keys: [roleName: string]; profile: [roleName: string] }>()

const settings = useSettingsStore()
const { openConsole } = useOpenConsole()
const expanded = ref(false)
const rolesId = useId()
const details = computed(() =>
  [
    props.showSession ? props.view.sessionName : undefined,
    props.view.prefs.alias ? props.view.account.accountName : undefined,
    props.view.account.accountId,
    props.view.ouPath,
  ]
    .filter(Boolean)
    .join(' · '),
)

async function oneClick() {
  if ((await openConsole(props.view.sessionId, props.view.account)) === 'choose-role') expanded.value = true
}
</script>

<template>
  <div class="account-row" :class="{ 'account-row--expanded': expanded }">
    <div class="account-row__main">
      <v-btn
        :icon="expanded ? 'caret-down-filled' : 'caret-right-filled'"
        variant="text"
        size="small"
        class="account-row__toggle"
        :aria-label="`Roles of ${view.displayName}`"
        :aria-expanded="expanded"
        :aria-controls="rolesId"
        :title="expanded ? 'Hide roles' : 'Show roles'"
        @click="expanded = !expanded"
      />
      <AccountAvatar :prefs="view.prefs" :name="view.displayName" :size="32" />
      <div class="account-row__text">
        <button type="button" class="aws-link aws-link--strong aws-link--account aws-truncate" :title="view.displayName" @click="oneClick">
          {{ view.displayName }}
        </button>
        <div class="aws-small text-text-muted aws-truncate" :title="details">
          <template v-if="showSession"><span class="account-row__session">{{ view.sessionName }}</span> · </template>
          <span v-if="view.prefs.alias">{{ view.account.accountName }} · </span>
          <span class="aws-mono">{{ view.account.accountId }}</span>
          <span v-if="view.ouPath"> · {{ view.ouPath }}</span>
        </div>
        <div v-if="view.prefs.tags?.length" class="account-row__badges" aria-label="Tags">
          <AwsBadge v-for="tag in view.prefs.tags" :key="tag" color="blue" class="account-row__tag">{{ tag }}</AwsBadge>
        </div>
        <AccountLinks :view="view" />
      </div>
      <div class="account-row__actions">
        <v-btn
          :icon="view.prefs.favorite ? 'star-filled' : 'star'"
          :class="{ 'account-row__star--on': view.prefs.favorite }"
          :aria-pressed="!!view.prefs.favorite"
          :aria-label="view.prefs.favorite ? 'Remove from favorites' : 'Add to favorites'"
          :title="view.prefs.favorite ? 'Remove from favorites' : 'Add to favorites'"
          variant="text"
          size="small"
          @click="settings.toggleFavorite(view.sessionId, view.account.accountId)"
        />
        <v-btn icon="edit" aria-label="Edit" title="Edit" variant="text" size="small" @click="emit('edit')" />
      </div>
    </div>
    <ul v-show="expanded" :id="rolesId" class="account-row__roles">
      <li v-if="!view.account.roles.length" class="text-text-muted">No role in this account</li>
      <li v-for="role in view.account.roles" :key="role" class="account-row__role">
        <button type="button" class="aws-link aws-truncate" :title="`Open ${view.displayName} as ${role}`" @click="openConsole(view.sessionId, view.account, role)">
          {{ role }}<v-icon icon="external" class="ms-1" />
        </button>
        <AwsBadge v-if="role === view.prefs.lastRole">last used</AwsBadge>
        <button type="button" class="aws-link account-row__keys" :title="`Access keys for ${role}`" @click="emit('keys', role)">
          <v-icon icon="key" class="me-1" />Access keys
        </button>
        <button type="button" class="aws-link account-row__keys" :title="`AWS CLI profile for ${role}`" @click="emit('profile', role)">
          <v-icon icon="file" class="me-1" />CLI profile
        </button>
      </li>
    </ul>
  </div>
</template>
