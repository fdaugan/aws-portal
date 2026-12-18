<script setup lang="ts">
import { computed, onMounted, onUnmounted, ref } from 'vue'
import { useTheme } from 'vuetify'
import { useNotify } from '../composables/useNotify.ts'
import { sessionStatus, sessionStatusHint } from '../domain/session-status.ts'
import { useAwsStore } from '../stores/aws.ts'
import { useSettingsStore } from '../stores/settings.ts'
import { useViewStore } from '../stores/view.ts'
import AwsCopyButton from './aws/AwsCopyButton.vue'
import AwsStatus from './aws/AwsStatus.vue'

const aws = useAwsStore()
// The top navigation is dark in both themes; its menu follows the page's theme, as the console's do.
const theme = useTheme()
const menuTheme = computed(() => (theme.global.current.value.dark ? 'dark' : 'light'))
const { notify } = useNotify()

const now = ref(new Date())
let timer: ReturnType<typeof setInterval> | undefined
onMounted(() => (timer = setInterval(() => (now.value = new Date()), 30_000)))
onUnmounted(() => clearInterval(timer))

const view = useViewStore()
/** The status, user name and sign-in belong to one session: the all-sessions list has its notices instead. */
const session = computed(() => (aws.allSessions ? undefined : aws.currentSession))
const label = computed(() => (aws.allSessions ? 'All sessions' : (aws.currentSession?.name ?? 'none')))

// An OU filter belongs to the list it was picked in.
function pick(id: string) {
  view.clearScope()
  void aws.selectSession(id)
}
function pickAll() {
  view.clearScope()
  void aws.showAllSessions()
}
const settings = useSettingsStore()
const userName = computed(() => (session.value ? settings.settings.sessions[session.value.id]?.userName : undefined))
const status = computed(() => (session.value ? sessionStatus(session.value.token, now.value) : undefined))
const hint = computed(() => (session.value ? sessionStatusHint(session.value.token, now.value) : ''))
const needsSignIn = computed(() => !!session.value && session.value.token.status !== 'valid')

async function signIn() {
  try {
    await aws.signIn()
    if (session.value?.token.status !== 'valid') notify('Sign-in did not complete. Try again.', 'error')
  } catch (e) {
    notify((e as Error).message, 'error')
  }
}
</script>

<template>
  <div class="d-flex align-center ga-3">
    <template v-if="userName && session">
      <span class="aws-top-nav__user" :title="`Signed in to ${session.name} as ${userName}`">
        <v-icon icon="user-profile" size="16" aria-hidden="true" />
        <span class="aws-truncate">{{ userName }}</span>
      </span>
      <span class="aws-top-nav__divider aws-top-nav__divider--user" aria-hidden="true" />
    </template>
    <v-menu location="bottom end" :theme="menuTheme">
      <template #activator="{ props: menuProps }">
        <v-btn v-bind="menuProps" variant="text" class="aws-top-nav__utility" append-icon="caret-down-filled" :loading="aws.loading.sessions">
          <span class="text-truncate" style="max-width: 240px">Session: {{ label }}</span>
        </v-btn>
      </template>
      <v-list class="aws-session-menu" aria-label="SSO sessions">
        <v-list-item v-if="!aws.sessions.length" title="No SSO session in ~/.aws/config" disabled />
        <template v-if="aws.sessions.length > 1">
          <v-list-item
            :active="aws.allSessions"
            title="All sessions"
            subtitle="The accounts of every session in one list"
            @click="pickAll"
          />
          <v-divider />
        </template>
        <v-list-item
          v-for="s in aws.sessions"
          :key="s.id"
          :active="!aws.allSessions && s.id === aws.currentSession?.id"
          :title="s.name"
          :subtitle="s.startUrl"
          @click="pick(s.id)"
        >
          <template #append>
            <AwsStatus :type="sessionStatus(s.token, now).type" class="aws-small ms-4">{{ sessionStatus(s.token, now).text }}</AwsStatus>
          </template>
        </v-list-item>
      </v-list>
    </v-menu>
    <span v-if="status" class="aws-top-nav__divider" aria-hidden="true" />
    <v-tooltip v-if="status" location="bottom" max-width="380" :text="hint" :theme="menuTheme">
      <template #activator="{ props: tip }">
        <!-- Focusable so that the explanation is reachable from the keyboard too. -->
        <AwsStatus v-bind="tip" :type="status.type" class="aws-small aws-top-nav__status" tabindex="0">{{ status.text }}</AwsStatus>
      </template>
    </v-tooltip>
    <template v-if="needsSignIn && session">
      <v-btn v-if="session.canSignIn" color="button-primary" variant="flat" size="small" :loading="aws.loginPending" @click="signIn">
        Sign in
      </v-btn>
      <AwsCopyButton v-else :text="session.loginCommand" :label="session.loginCommand" variant="text" placement="bottom" />
    </template>
  </div>
</template>
