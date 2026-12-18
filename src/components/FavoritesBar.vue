<script setup lang="ts">
import { nextTick, ref } from 'vue'
import { useAccountViews } from '../composables/useAccountViews.ts'
import { useOpenConsole } from '../composables/useOpenConsole.ts'
import type { AccountView } from '../domain/listing.ts'
import { useSettingsStore } from '../stores/settings.ts'
import AccountAvatar from './AccountAvatar.vue'
import AccountLinks from './AccountLinks.vue'
import AwsContainer from './aws/AwsContainer.vue'
import CliProfilesDialog, { type CliProfilesTarget } from './CliProfilesDialog.vue'
import { resolveOneClickRole } from '../domain/resolve.ts'

const { allSessions, favorites } = useAccountViews()
/** Favorites of several sessions may share an account ID. */
const key = (view: AccountView) => `${view.sessionId}/${view.account.accountId}`
const { openConsole } = useOpenConsole()
const settings = useSettingsStore()
const menuFor = ref<string>()
const profileTarget = ref<CliProfilesTarget>()

/** Profiles for every favorite, with its one-click role. */
function allProfiles() {
  const withRole = favorites.value.map((view) => ({
    view,
    roleName: resolveOneClickRole(view.account.roles, view.prefs, settings.settings.global.defaultRoleName),
  }))
  profileTarget.value = {
    title: 'CLI profiles · Favorites',
    items: withRole.flatMap(({ view, roleName }) => (roleName ? [{ view, roleName }] : [])),
    skipped: withRole.flatMap(({ view, roleName }) => (roleName ? [] : [view])),
  }
}
const cards = ref<HTMLElement>()

async function oneClick(view: AccountView) {
  if ((await openConsole(view.sessionId, view.account)) === 'choose-role') menuFor.value = key(view)
}

/** Removes the card's account from the favorites; the focus goes to the card that takes its place. */
async function unfavorite(view: AccountView) {
  const index = favorites.value.findIndex((v) => key(v) === key(view))
  settings.toggleFavorite(view.sessionId, view.account.accountId)
  await nextTick()
  const next = favorites.value[Math.min(index, favorites.value.length - 1)]
  if (next) cards.value?.querySelector<HTMLElement>(`[aria-label="Remove ${CSS.escape(next.displayName)} from favorites"]`)?.focus()
}
</script>

<template>
  <AwsContainer v-if="favorites.length" title="Favorites" :counter="favorites.length">
    <template #actions>
      <v-btn size="small" prepend-icon="file" @click="allProfiles">CLI profiles</v-btn>
    </template>
    <div ref="cards" class="aws-cards">
      <article
        v-for="view in favorites"
        :key="key(view)"
        class="aws-card favorite"
        :class="{ 'aws-card--striped': view.prefs.color }"
        :style="view.prefs.color ? { '--aws-card-stripe': view.prefs.color } : undefined"
      >
        <div class="aws-card__header">
          <AccountAvatar :prefs="view.prefs" :name="view.displayName" :size="32" />
          <button type="button" class="aws-link aws-link--strong aws-link--account aws-truncate" :title="view.displayName" @click="oneClick(view)">
            {{ view.displayName }}
          </button>
          <v-btn
            icon="star-filled"
            variant="text"
            size="small"
            class="favorite__star ms-auto"
            aria-pressed="true"
            :aria-label="`Remove ${view.displayName} from favorites`"
            title="Remove from favorites"
            @click="unfavorite(view)"
          />
        </div>
        <dl class="aws-kv aws-small">
          <div>
            <dt>Role</dt>
            <dd class="aws-truncate" :title="view.prefs.lastRole">{{ view.prefs.lastRole ?? 'Choose a role' }}</dd>
          </div>
          <div>
            <dt>Account ID</dt>
            <dd class="aws-mono">{{ view.account.accountId }}</dd>
          </div>
          <div v-if="allSessions">
            <dt>Session</dt>
            <dd class="aws-truncate favorite__session" :title="view.sessionName">{{ view.sessionName }}</dd>
          </div>
        </dl>
        <AccountLinks :view="view" />
        <v-menu
          :model-value="menuFor === key(view)"
          @update:model-value="(open) => (menuFor = open ? key(view) : undefined)"
        >
          <template #activator="{ props: menuProps }">
            <v-btn v-bind="menuProps" size="small" append-icon="caret-down-filled" class="align-self-start">Roles</v-btn>
          </template>
          <v-list :aria-label="`Roles of ${view.displayName}`">
            <v-list-item v-if="!view.account.roles.length" title="No role in this account" disabled />
            <v-list-item
              v-for="role in view.account.roles"
              :key="role"
              :title="role"
              append-icon="external"
              @click="openConsole(view.sessionId, view.account, role)"
            />
          </v-list>
        </v-menu>
      </article>
    </div>
    <CliProfilesDialog :target="profileTarget" @close="profileTarget = undefined" />
  </AwsContainer>
</template>
