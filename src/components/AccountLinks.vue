<script setup lang="ts">
import { ref } from 'vue'
import { useOpenConsole } from '../composables/useOpenConsole.ts'
import type { AccountView } from '../domain/listing.ts'
import { useServiceIconsStore } from '../stores/service-icons.ts'

/** The console pages saved on an account, each opening in a new tab; without a role to use, a menu asks for one. */
defineProps<{ view: AccountView }>()
const { openConsole, openLink } = useOpenConsole()
/** The official icon of each link's service, once the user loaded AWS's icon package in Settings. */
const icons = useServiceIconsStore()
const asking = ref<number>()

async function open(view: AccountView, i: number) {
  if ((await openLink(view.sessionId, view.account, view.prefs.links![i]!)) === 'choose-role') asking.value = i
}
</script>

<template>
  <ul v-if="view.prefs.links?.length" class="account-links" :aria-label="`Links of ${view.displayName}`">
    <li v-for="(link, i) in view.prefs.links" :key="i">
      <v-menu :model-value="asking === i" @update:model-value="(on) => (asking = on ? i : undefined)">
        <template #activator="{ props: menuProps }">
          <!-- The menu's props carry the ref it opens under; the click opens the link, the menu only when asked. -->
          <button
            v-bind="{ ...menuProps, onClick: () => open(view, i) }"
            type="button"
            class="aws-link aws-small account-row__link"
            :title="`Open ${link.label}${link.roleName ? ` as ${link.roleName}` : ''}`"
          >
            <img
              v-if="icons.urlFor(link.service)"
              :src="icons.urlFor(link.service)"
              alt=""
              width="16"
              height="16"
              class="account-links__icon"
            />{{ link.label }}<v-icon icon="external" size="12" class="ms-1" />
          </button>
        </template>
        <v-list :aria-label="`Open ${link.label} as`">
          <v-list-subheader>Open {{ link.label }} as</v-list-subheader>
          <v-list-item
            v-for="role in view.account.roles"
            :key="role"
            :title="role"
            append-icon="external"
            @click="asking = undefined; openConsole(view.sessionId, view.account, role, link)"
          />
        </v-list>
      </v-menu>
    </li>
  </ul>
</template>
