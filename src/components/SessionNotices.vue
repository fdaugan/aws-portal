<script setup lang="ts">
import { computed } from 'vue'
import { useNotify } from '../composables/useNotify.ts'
import { useAwsStore } from '../stores/aws.ts'
import { useSettingsStore } from '../stores/settings.ts'

/**
 * In the all-sessions list, one notice per session other than the selected one that needs a sign-in, or whose list
 * could not be read. The selected session's problems show above, as with a single session.
 */
const aws = useAwsStore()
const settings = useSettingsStore()
const { notify } = useNotify()
const text = (s: { id: string; name: string }) =>
  settings.settings.sessions[s.id]?.accountsCache
    ? `Its accounts below are from the last list read. Sign in to ${s.name} to open them.`
    : `Sign in to ${s.name} to list its accounts.`
const others = computed(() => (aws.allSessions ? aws.sessions.filter((s) => s.id !== aws.currentSession?.id) : []))
const signedOut = computed(() => others.value.filter((s) => s.token.status !== 'valid'))
const failed = computed(() => others.value.flatMap((s) => (aws.otherErrors[s.id] && s.token.status === 'valid' ? [{ s, error: aws.otherErrors[s.id] }] : [])))

async function signIn(id: string) {
  try {
    await aws.signIn(id)
  } catch (e) {
    notify((e as Error).message, 'error')
  }
}
</script>

<template>
  <v-alert
    v-for="s in signedOut"
    :key="s.id"
    type="warning"
    class="mb-4"
    :title="`${s.name}: ${s.token.status === 'missing' ? 'not signed in' : 'session expired'}`"
    :text="text(s)"
  >
    <template #append>
      <v-btn v-if="s.canSignIn" color="button-primary" variant="flat" :loading="aws.loginPending" @click="signIn(s.id)">
        Sign in
      </v-btn>
      <code v-else>{{ s.loginCommand }}</code>
    </template>
  </v-alert>
  <v-alert
    v-for="{ s, error } in failed"
    :key="`error-${s.id}`"
    type="error"
    class="mb-4"
    :text="`The accounts of ${s.name} could not be read: ${error}`"
  />
</template>
