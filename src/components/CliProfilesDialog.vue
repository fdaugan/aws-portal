<script setup lang="ts">
import { computed, ref, watch } from 'vue'
import type { ConfigProfile } from '../../shared/api-types.ts'
import { api } from '../api/client.ts'
import type { AccountView } from '../domain/listing.ts'
import { planProfiles } from '../domain/profiles.ts'
import { resolveDestination } from '../domain/resolve.ts'
import { useAwsStore } from '../stores/aws.ts'
import { useSettingsStore } from '../stores/settings.ts'
import AwsCopyButton from './aws/AwsCopyButton.vue'
import AwsModal from './aws/AwsModal.vue'

/**
 * `[profile …]` sections for the AWS CLI, to paste into the config: the app never writes it. The profiles already in
 * the config are read first, so that a profile is not repeated and a name never collides.
 */
export interface CliProfilesTarget {
  title: string
  items: { view: AccountView; roleName: string }[]
  /** Favorites without a role to use. */
  skipped?: AccountView[]
}
const props = defineProps<{ target?: CliProfilesTarget }>()
const emit = defineEmits<{ close: [] }>()
const aws = useAwsStore()
const settings = useSettingsStore()

const existing = ref<ConfigProfile[]>([])
const readError = ref(false)
const loading = ref(false)
watch(
  () => props.target,
  async (target) => {
    if (!target) return
    loading.value = true
    readError.value = false
    try {
      existing.value = await api.profiles()
    } catch {
      existing.value = []
      readError.value = true
    } finally {
      loading.value = false
    }
  },
  { immediate: true },
)

const plans = computed(() =>
  props.target && !loading.value
    ? planProfiles(props.target.items, aws.sessions, existing.value, (v) => resolveDestination(v.prefs, settings.settings.global).region)
    : [],
)
const text = computed(() => plans.value.flatMap((p) => p.block ?? []).join('\n'))
const firstNew = computed(() => plans.value.find((p) => p.block)?.name)
</script>

<template>
  <AwsModal
    :model-value="!!target"
    :title="target?.title ?? 'CLI profile'"
    description="Profiles for the AWS CLI and SDKs, signing in through your SSO session"
    size="large"
    @update:model-value="(open) => !open && emit('close')"
  >
    <template v-if="target">
      <v-progress-linear v-if="loading" indeterminate color="primary" class="mb-4" />
      <v-alert
        v-if="readError"
        type="warning"
        class="mb-4"
        text="Your AWS config could not be read: check that these names are not in it already, as a repeated profile stops every aws command."
      />
      <template v-if="!loading">
        <ul v-if="plans.some((p) => p.existing) || target.skipped?.length" class="mb-4 aws-cli-profiles__notes">
          <li v-for="p in plans.filter((p) => p.existing)" :key="p.name">
            {{ p.view.displayName }} · {{ p.roleName }}: Already in your config as <code>{{ p.existing }}</code>
          </li>
          <li v-for="v in target.skipped" :key="`${v.sessionId}/${v.account.accountId}`">
            No role to use for {{ v.displayName }}: open it once with a role, or set a default permission set.
          </li>
        </ul>
        <template v-if="text">
          <div class="d-flex align-center mb-2">
            <h3 class="aws-h4">Add to ~/.aws/config</h3>
            <v-spacer />
            <AwsCopyButton :text="text" />
          </div>
          <pre class="aws-code">{{ text }}</pre>
          <p class="aws-small text-text-muted mt-2">
            Then, for example: <code>aws sts get-caller-identity --profile {{ firstNew }}</code>. The app only shows these
            lines; it never changes your config.
          </p>
        </template>
      </template>
    </template>
    <template #footer>
      <v-btn variant="flat" color="button-primary" @click="emit('close')">Close</v-btn>
    </template>
  </AwsModal>
</template>
