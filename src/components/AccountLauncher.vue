<script setup lang="ts">
import { computed, nextTick, onMounted, onUnmounted, ref, watch } from 'vue'
import { useAccountViews } from '../composables/useAccountViews.ts'
import { useOpenConsole } from '../composables/useOpenConsole.ts'
import { launcherResults, type LauncherItem } from '../domain/launcher.ts'
import { resolveOneClickRole } from '../domain/resolve.ts'
import { useSettingsStore } from '../stores/settings.ts'
import AccountAvatar from './AccountAvatar.vue'

/**
 * "Open an account", from the keyboard: Ctrl-K or ⌘K anywhere, or / outside a text field. Type, move with ↑ ↓, open
 * with Enter; → lists the roles of an account, ← goes back. Covers the same accounts as the list.
 */
const open = defineModel<boolean>({ default: false })
const settings = useSettingsStore()
const { views, recents, allSessions } = useAccountViews()
const { openConsole } = useOpenConsole()

const query = ref('')
const active = ref(0)
/** The account whose roles are listed, and where it was in the results. */
const rolesOf = ref<{ item: LauncherItem; index: number }>()
const listId = 'aws-launcher-list'

const items = computed(() => launcherResults(views.value, recents.value, query.value, { withSession: allSessions.value }))
const roleOf = (item: LauncherItem) =>
  item.roleName ?? resolveOneClickRole(item.view.account.roles, item.view.prefs, settings.settings.global.defaultRoleName)
const count = computed(() => (rolesOf.value ? rolesOf.value.item.view.account.roles.length : items.value.length))

watch(open, (isOpen) => {
  if (!isOpen) return
  query.value = ''
  active.value = 0
  rolesOf.value = undefined
})
watch(query, () => {
  active.value = 0
  rolesOf.value = undefined
})

function launch(item: LauncherItem, role: string) {
  // Synchronous up to window.open, so that the key press still counts as the user's gesture for pop-up blockers.
  void openConsole(item.view.sessionId, item.view.account, role)
  open.value = false
}

function showRoles(index: number) {
  const item = items.value[index]
  if (item) {
    rolesOf.value = { item, index }
    active.value = 0
  }
}

function choose(index: number) {
  if (rolesOf.value) {
    const role = rolesOf.value.item.view.account.roles[index]
    if (role) launch(rolesOf.value.item, role)
    return
  }
  const item = items.value[index]
  if (!item) return
  const role = roleOf(item)
  if (role) launch(item, role)
  else showRoles(index)
}

async function move(step: number) {
  if (!count.value) return
  active.value = (active.value + step + count.value) % count.value
  await nextTick()
  document.getElementById(`${listId}-${active.value}`)?.scrollIntoView({ block: 'nearest' })
}

function onKeydown(e: KeyboardEvent) {
  const field = e.target as HTMLInputElement
  const atEnd = field.selectionStart === field.value.length
  if (e.key === 'ArrowDown' || e.key === 'ArrowUp') {
    e.preventDefault()
    void move(e.key === 'ArrowDown' ? 1 : -1)
  } else if (e.key === 'Enter') {
    e.preventDefault()
    choose(active.value)
  } else if (e.key === 'ArrowRight' && !rolesOf.value && atEnd && items.value.length) {
    e.preventDefault()
    showRoles(active.value)
  } else if (e.key === 'ArrowLeft' && rolesOf.value) {
    e.preventDefault()
    active.value = rolesOf.value.index
    rolesOf.value = undefined
  }
}

const editable = (target: EventTarget | null) =>
  target instanceof HTMLElement && (target.isContentEditable || ['INPUT', 'TEXTAREA', 'SELECT'].includes(target.tagName))

function onGlobalKeydown(e: KeyboardEvent) {
  const shortcut = e.key.toLowerCase() === 'k' && (e.metaKey || e.ctrlKey) && !e.altKey && !e.shiftKey
  const slash = e.key === '/' && !e.metaKey && !e.ctrlKey && !e.altKey && !editable(e.target)
  if (!shortcut && !(slash && !open.value)) return
  e.preventDefault()
  open.value = shortcut ? !open.value : true
}
onMounted(() => window.addEventListener('keydown', onGlobalKeydown))
onUnmounted(() => window.removeEventListener('keydown', onGlobalKeydown))

const details = (item: LauncherItem) =>
  [allSessions.value ? item.view.sessionName : undefined, item.view.account.accountId, item.view.ouPath].filter(Boolean).join(' · ')
</script>

<template>
  <v-dialog v-model="open" max-width="640" location="top" class="aws-launcher-dialog" scrollable>
    <div class="aws-launcher" role="dialog" aria-label="Open an account">
      <v-text-field
        v-model="query"
        autofocus
        prepend-inner-icon="search"
        placeholder="Open an account: name, account ID, OU or tag"
        aria-label="Search accounts"
        role="combobox"
        aria-autocomplete="list"
        :aria-controls="listId"
        aria-expanded="true"
        :aria-activedescendant="count ? `${listId}-${active}` : undefined"
        hide-details
        @keydown="onKeydown"
      />
      <div v-if="rolesOf" class="aws-launcher__heading aws-small">
        <button type="button" class="aws-link" @click="active = rolesOf.index; rolesOf = undefined">‹ Back</button>
        <span>Open {{ rolesOf.item.view.displayName }} as</span>
      </div>
      <ul :id="listId" class="aws-launcher__list" role="listbox" :aria-label="rolesOf ? 'Roles' : 'Accounts'">
        <template v-if="rolesOf">
          <li
            v-for="(role, i) in rolesOf.item.view.account.roles"
            :id="`${listId}-${i}`"
            :key="role"
            role="option"
            class="aws-launcher__item"
            :class="{ 'aws-launcher__item--active': i === active }"
            :aria-selected="i === active"
            @mousemove="active = i"
            @click="choose(i)"
          >
            {{ role }}
          </li>
        </template>
        <template v-else>
          <li
            v-for="(item, i) in items"
            :id="`${listId}-${i}`"
            :key="`${item.view.sessionId}/${item.view.account.accountId}/${item.roleName ?? ''}`"
            role="option"
            class="aws-launcher__item"
            :class="{ 'aws-launcher__item--active': i === active }"
            :aria-selected="i === active"
            @mousemove="active = i"
            @click="choose(i)"
          >
            <AccountAvatar :prefs="item.view.prefs" :name="item.view.displayName" :size="24" />
            <div class="aws-launcher__text">
              <span class="aws-launcher__name aws-truncate">{{ item.view.displayName }}</span>
              <span class="aws-small text-text-muted aws-truncate">{{ details(item) }}</span>
            </div>
            <span class="aws-small aws-launcher__role aws-truncate" :class="{ 'text-text-muted': !roleOf(item) }">
              {{ roleOf(item) ?? 'Choose a role ›' }}
            </span>
          </li>
        </template>
        <li v-if="!count" class="aws-launcher__empty text-text-muted">
          {{ query.trim() ? 'No account matches.' : 'Type part of a name, an account ID, an OU or a tag.' }}
        </li>
      </ul>
      <p class="aws-launcher__keys aws-small text-text-muted">↑ ↓ move · Enter open · → roles · ← back · Esc close</p>
    </div>
  </v-dialog>
</template>
