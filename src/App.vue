<script setup lang="ts">
import { computed, onMounted, ref } from 'vue'
import { useVisualMode } from './composables/useVisualMode.ts'
import type { SessionId } from '../shared/api-types.ts'
import AccountEditDialog from './components/AccountEditDialog.vue'
import AccountLauncher from './components/AccountLauncher.vue'
import AccountList from './components/AccountList.vue'
import AwsToolbar from './components/AwsToolbar.vue'
import AwsTopNav from './components/AwsTopNav.vue'
import AwsFlashbar from './components/aws/AwsFlashbar.vue'
import FavoritesBar from './components/FavoritesBar.vue'
import LockedScreen from './components/LockedScreen.vue'
import SideNavigation from './components/SideNavigation.vue'
import PageHeader from './components/PageHeader.vue'
import RecentList from './components/RecentList.vue'
import SessionNotices from './components/SessionNotices.vue'
import SettingsDialog from './components/SettingsDialog.vue'
import SettingsSaveAlert from './components/SettingsSaveAlert.vue'
import { useAccountViews } from './composables/useAccountViews.ts'
import type { AccountView } from './domain/listing.ts'
import { useNotify } from './composables/useNotify.ts'
import { downloadText } from './domain/backup.ts'
import { useAwsStore } from './stores/aws.ts'
import { useSettingsStore } from './stores/settings.ts'

const aws = useAwsStore()
const settings = useSettingsStore()
const { notify } = useNotify()
const { filtering } = useAccountViews()
const settingsOpen = ref(false)
const launcherOpen = ref(false)
const editTarget = ref<{ sessionId: SessionId; view: AccountView }>()

function edit(view: AccountView) {
  editTarget.value = { sessionId: view.sessionId, view }
}

const tokenProblem = computed(() => {
  const code = aws.accountsError?.code
  return code === 'TOKEN_EXPIRED' || code === 'TOKEN_MISSING'
})

async function signIn() {
  try {
    await aws.signIn()
  } catch (e) {
    notify((e as Error).message, 'error')
  }
}

useVisualMode()
onMounted(() => aws.init())
</script>

<template>
  <v-app>
    <LockedScreen v-if="aws.locked" />
    <template v-else>
      <AwsTopNav @settings="settingsOpen = true" @launcher="launcherOpen = true" />
      <AwsToolbar />
      <SideNavigation />
      <v-main>
        <AwsFlashbar />
        <v-container fluid class="aws-content">
          <PageHeader class="mb-6" />
          <SettingsSaveAlert />
          <v-alert
            v-if="settings.recovery"
            type="warning"
            class="mb-4"
            title="Your saved settings could not be read"
            :text="`They were replaced by defaults (${settings.recovery.reason}). A copy of the unreadable settings was kept in this browser.`"
          >
            <template #append>
              <div class="d-flex ga-2">
                <v-btn variant="text" @click="settings.dismissRecovery()">Dismiss</v-btn>
                <v-btn
                  prepend-icon="download"
                  @click="downloadText('aws-sessions-settings-unreadable.json', settings.recoveredText())"
                >
                  Download the copy
                </v-btn>
              </div>
            </template>
          </v-alert>
          <v-alert v-if="aws.sessionsError" type="error" class="mb-4" :text="aws.sessionsError" />
          <v-alert
            v-if="!aws.loading.sessions && !aws.sessions.length && !aws.sessionsError"
            type="info"
            class="mb-4"
            title="No SSO session found"
            text="Configure IAM Identity Center for the AWS CLI with “aws configure sso”, then reload this page."
          />
          <v-alert
            v-if="tokenProblem && aws.currentSession"
            type="warning"
            class="mb-4"
            :title="aws.accountsError?.code === 'TOKEN_MISSING' ? 'Not signed in' : 'Your SSO session has expired'"
            :text="`Sign in to ${aws.currentSession.name} to list its accounts.`"
          >
            <template #append>
              <v-btn
                v-if="aws.currentSession.canSignIn"
                color="button-primary"
                variant="flat"
                :loading="aws.loginPending"
                @click="signIn"
              >
                Sign in
              </v-btn>
              <code v-else>{{ aws.currentSession.loginCommand }}</code>
            </template>
          </v-alert>
          <v-alert v-else-if="aws.accountsError" type="error" class="mb-4" :text="aws.accountsError.message" />
          <SessionNotices />
          <template v-if="!filtering">
            <FavoritesBar />
            <RecentList @edit="edit" />
          </template>
          <AccountList @edit="edit" />
        </v-container>
      </v-main>
      <AccountEditDialog :target="editTarget" @close="editTarget = undefined" />
      <SettingsDialog v-model="settingsOpen" />
      <AccountLauncher v-model="launcherOpen" />
    </template>
  </v-app>
</template>
