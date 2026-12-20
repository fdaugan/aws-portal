<script setup lang="ts">
import { backupFileName, downloadText } from '../domain/backup.ts'
import { useSettingsStore } from '../stores/settings.ts'

/** Says when settings changes are not being saved, until a save works again. */
const settings = useSettingsStore()
</script>

<template>
  <v-alert
    v-if="settings.saveFailed"
    type="error"
    class="mb-4"
    title="Your changes are not being saved"
    text="This browser's storage for the page is full or unavailable, so changes made now are lost when the page closes. Download your settings to keep them. To free space, remove the AWS icons (Settings → Service icons), then try again."
  >
    <template #append>
      <div class="d-flex ga-2">
        <v-btn prepend-icon="download" @click="downloadText(backupFileName(new Date()), settings.exportJson())">Download settings</v-btn>
        <v-btn @click="settings.retrySave()">Try again</v-btn>
      </div>
    </template>
  </v-alert>
</template>
