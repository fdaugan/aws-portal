<script setup lang="ts">
import { toRef } from 'vue'
import type { SessionId } from '../../shared/api-types.ts'
import { useRoleCredentials } from '../composables/useRoleCredentials.ts'
import { formatCredentialsFile, formatEnvExports, profileNameFor } from '../domain/keys.ts'
import AwsCopyButton from './aws/AwsCopyButton.vue'
import AwsModal from './aws/AwsModal.vue'

const props = defineProps<{ target?: { sessionId: SessionId; accountId: string; roleName: string; label: string } }>()
const emit = defineEmits<{ close: [] }>()
const { creds, error, loading } = useRoleCredentials(toRef(props, 'target'))
</script>

<template>
  <AwsModal
    :model-value="!!target"
    :title="target ? `Access keys · ${target.label}` : 'Access keys'"
    :description="target ? `${target.accountId} · ${target.roleName}` : undefined"
    size="large"
    @update:model-value="(open) => !open && emit('close')"
  >
    <template v-if="target">
      <v-progress-linear v-if="loading" indeterminate color="primary" class="mb-4" />
      <v-alert v-if="error" type="error" :text="error" />
      <template v-if="creds">
        <p class="mb-4">Expires {{ new Date(creds.expiration).toLocaleString() }}</p>
        <div
          v-for="block in [
            { title: 'Environment variables', text: formatEnvExports(creds) },
            { title: 'AWS credentials file', text: formatCredentialsFile(creds, profileNameFor(target)) },
          ]"
          :key="block.title"
          class="mb-5"
        >
          <div class="d-flex align-center mb-2">
            <h3 class="aws-h4">{{ block.title }}</h3>
            <v-spacer />
            <AwsCopyButton :text="block.text" />
          </div>
          <pre class="aws-code">{{ block.text }}</pre>
        </div>
      </template>
    </template>
    <template #footer>
      <v-btn variant="flat" color="button-primary" @click="emit('close')">Close</v-btn>
    </template>
  </AwsModal>
</template>
