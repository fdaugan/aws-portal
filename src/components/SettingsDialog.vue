<script setup lang="ts">
import { computed, ref, watch } from 'vue'
import { api } from '../api/client.ts'
import { useNotify } from '../composables/useNotify.ts'
import { backupFileName, downloadText } from '../domain/backup.ts'
import { needsManualReaderPick } from '../domain/org.ts'
import { type LoadedIcons, readAwsIcons } from '../domain/service-icons.ts'
import type { GlobalSettings, OrgReaderSource, VisualMode } from '../domain/settings-schema.ts'
import { useAwsStore } from '../stores/aws.ts'
import { useServiceIconsStore } from '../stores/service-icons.ts'
import { useSettingsStore } from '../stores/settings.ts'
import AwsFormField from './aws/AwsFormField.vue'
import AwsModal from './aws/AwsModal.vue'
import OrgProgress from './OrgProgress.vue'
import RegionSelect from './RegionSelect.vue'
import ServiceSelect from './ServiceSelect.vue'

const open = defineModel<boolean>({ default: false })
const aws = useAwsStore()
const settings = useSettingsStore()
const { notify } = useNotify()

/** Visual mode and defaults are edited here, then applied by Save; Close drops them. */
type Draft = Pick<GlobalSettings, 'visualMode' | 'defaultRoleName' | 'defaultRegion' | 'defaultService' | 'logoutFirst'>
function saved(): Draft {
  const { visualMode, defaultRoleName, defaultRegion, defaultService, logoutFirst } = settings.settings.global
  return { visualMode, defaultRoleName, defaultRegion, defaultService, logoutFirst }
}
const draft = ref<Draft>(saved())
watch(open, (isOpen) => isOpen && (draft.value = saved()))

function save() {
  settings.setGlobal({ ...draft.value })
  open.value = false
}
const sessionId = computed(() => aws.currentSession?.id)
const session = computed(() => (sessionId.value ? settings.settings.sessions[sessionId.value] : undefined))
const org = computed(() => session.value?.org)
const reader = computed(() => session.value?.orgReader)

const roleNames = computed(() => [...new Set(aws.accounts.flatMap((a) => a.roles))].sort())
const accountName = (id?: string) => aws.accounts.find((a) => a.accountId === id)?.accountName
const rolesOf = (id?: string) => aws.accounts.find((a) => a.accountId === id)?.roles ?? []
const accountItems = computed(() =>
  aws.accounts.map((a) => ({ title: `${a.accountName} (${a.accountId})`, value: a.accountId })),
)

const source = computed<OrgReaderSource>({
  get: () => reader.value?.source ?? 'management',
  set: (value) => void aws.setReader(value),
})
const readerRole = computed({
  get: () => reader.value?.roleName,
  set: (role) => void aws.setReader(source.value, role ?? undefined, reader.value?.accountId),
})
const manualPick = computed(() => needsManualReaderPick(reader.value))

const describe = (id?: string) => (id ? `${accountName(id) ?? 'unknown account'} · ${id}` : 'not detected')

function exportSettings() {
  downloadText(backupFileName(new Date()), settings.exportJson())
}

const fileInput = ref<HTMLInputElement>()
const pendingImport = ref<string>()
async function chooseFile(event: Event) {
  const file = (event.target as HTMLInputElement).files?.[0]
  if (file) pendingImport.value = await file.text()
  if (fileInput.value) fileInput.value.value = ''
}
function confirmImport() {
  try {
    settings.importJson(pendingImport.value ?? '')
    draft.value = saved() // the import replaced what the draft started from
    notify('Settings imported', 'success')
    void aws.loadAccounts()
  } catch (e) {
    notify((e as Error).message, 'error')
  } finally {
    pendingImport.value = undefined
  }
}

/**
 * AWS's icons are the user's own copy, downloaded by the local server from AWS's site or read from a folder of the
 * unzipped package; they are kept right away, and are not a setting.
 */
const serviceIcons = useServiceIconsStore()
const folderInput = ref<HTMLInputElement>()
const downloading = ref(false)
const iconsStatus = computed(() => {
  const n = serviceIcons.count
  return `${n} AWS icon${n === 1 ? '' : 's'} (${serviceIcons.serviceCount} of ${serviceIcons.serviceTotal} services), from ${serviceIcons.source ?? 'the chosen folder'}`
})

/** Keeps the icons and says how many; says why when they can't be kept, keeping the ones before. */
function keepIcons(loaded: LoadedIcons, done: string) {
  const n = Object.keys(loaded.icons).length
  serviceIcons.replace(loaded)
  notify(`${n} AWS icon${n === 1 ? '' : 's'} ${done}`, 'success')
}

async function downloadIcons() {
  downloading.value = true
  try {
    keepIcons(await api.awsIcons(), 'downloaded')
  } catch (e) {
    notify((e as Error).message, 'error')
  } finally {
    downloading.value = false
  }
}

async function chooseIconFolder(event: Event) {
  const input = event.target as HTMLInputElement
  try {
    const loaded = await readAwsIcons(input.files ?? [])
    if (!Object.keys(loaded.icons).length) {
      notify(`No AWS icons in ${loaded.source ?? 'this folder'}. Choose the folder of AWS's icon package, unzipped.`, 'error')
      return
    }
    keepIcons(loaded, 'loaded')
  } catch (e) {
    notify((e as Error).message, 'error')
  } finally {
    input.value = ''
  }
}

const VISUAL_MODE_LABELS: [VisualMode, string][] = [
  ['system', 'Browser default'],
  ['light', 'Light'],
  ['dark', 'Dark'],
]
</script>

<template>
  <AwsModal v-model="open" title="Settings" size="large">
    <section class="aws-section">
      <h3 class="aws-h3">Visual mode</h3>
      <p class="text-text-body-secondary mb-3">Browser default follows the light or dark preference of your system.</p>
      <v-btn-toggle
        :model-value="draft.visualMode ?? 'system'"
        mandatory
        aria-label="Visual mode"
        @update:model-value="(v: VisualMode) => (draft.visualMode = v)"
      >
        <v-btn
          v-for="[mode, text] in VISUAL_MODE_LABELS"
          :key="mode"
          :value="mode"
          :aria-pressed="(draft.visualMode ?? 'system') === mode"
          size="small"
        >
          {{ text }}
        </v-btn>
      </v-btn-toggle>
    </section>

    <section class="aws-section">
      <h3 class="aws-h3">Service icons</h3>
      <p class="text-text-body-secondary mb-3">
        Show the AWS icon of each link's service, and pick AWS icons for accounts. The icons are AWS's
        <a href="https://aws.amazon.com/architecture/icons/" target="_blank" rel="noopener noreferrer" class="aws-link"
          >Architecture Icons</a
        >
        and don't come with this app: the local server downloads them from AWS's site in one click, or choose the
        folder of the package, downloaded and unzipped. This acts right away.
      </p>
      <p v-if="serviceIcons.count" class="mb-3">{{ iconsStatus }}</p>
      <div class="d-flex flex-wrap ga-2">
        <v-btn variant="flat" color="button-primary" prepend-icon="download" :loading="downloading" @click="downloadIcons">
          Download from AWS
        </v-btn>
        <v-btn prepend-icon="folder" :disabled="downloading" @click="folderInput?.click()">Choose a folder</v-btn>
        <v-btn v-if="serviceIcons.count" :disabled="downloading" @click="serviceIcons.remove()">Remove</v-btn>
        <input ref="folderInput" type="file" webkitdirectory multiple hidden @change="chooseIconFolder" />
      </div>
    </section>

    <section class="aws-section">
      <h3 class="aws-h3">Defaults</h3>
      <AwsFormField label="Default permission set for one-click access" description="Used when an account has no remembered role">
        <template #default="{ id }">
          <v-combobox
            :id="id"
            :model-value="draft.defaultRoleName"
            :items="roleNames"
            placeholder="Choose or type a permission set"
            clearable
            @update:model-value="(v: string | null) => (draft.defaultRoleName = v?.trim() || undefined)"
          />
        </template>
      </AwsFormField>
      <RegionSelect
        :model-value="draft.defaultRegion"
        label="Default region"
        @update:model-value="(v) => (draft.defaultRegion = v)"
      />
      <ServiceSelect
        :model-value="draft.defaultService"
        label="Default service"
        @update:model-value="(v) => (draft.defaultService = v)"
      />
      <div class="d-flex align-center">
        <v-switch
          :model-value="draft.logoutFirst"
          label="Sign out of the current console session before opening another account"
          hide-details
          class="flex-grow-0"
          @update:model-value="(v) => (draft.logoutFirst = !!v)"
        />
        <v-tooltip location="top" max-width="380">
          <template #activator="{ props: tip }">
            <v-btn v-bind="tip" icon="status-info" variant="text" size="small" class="ms-1" aria-label="About signing out first" />
          </template>
          AWS will not open the console in an account while this browser is still signed in to the console
          of another account (“You must first log out before logging into a different AWS account”). When
          this is on, the new tab first signs out of the console, then opens the account you chose about
          1.5 seconds later. This also signs out console tabs that are already open. Turn it on if you get
          that message; leave it off if you use the console's multi-session mode, or work in one account at a
          time.
        </v-tooltip>
      </div>
    </section>

    <section class="aws-section">
      <h3 class="aws-h3">Organization · {{ aws.currentSession?.name ?? 'no session' }}</h3>
      <p class="text-text-body-secondary mb-3">
        The account used to read OU paths from AWS Organizations. Changes here act right away: they read the OU
        paths again.
      </p>
      <template v-if="sessionId">
        <AwsFormField label="Read the organization from">
          <v-radio-group v-model="source" hide-details>
            <v-radio value="management">
              <template #label>
                <div>
                  <div>Management account</div>
                  <div class="aws-small text-text-muted">{{ describe(org?.managementAccountId) }}</div>
                </div>
              </template>
            </v-radio>
            <v-radio value="delegatedIdentityCenter">
              <template #label>
                <div>
                  <div>Identity Center delegated administrator</div>
                  <div class="aws-small text-text-muted">
                    {{ describe(org?.delegatedIdentityCenterAccountId ?? org?.managementAccountId) }}
                    <span v-if="org?.delegatedError"> (could not be checked: {{ org.delegatedError }})</span>
                    <span v-else-if="org && !org.delegatedDetected"> (same as management)</span>
                  </div>
                </div>
              </template>
            </v-radio>
          </v-radio-group>
        </AwsFormField>
        <AwsFormField
          v-if="manualPick"
          label="Pick the account by hand"
          description="No account reads the organization yet: choose one where you have a role"
        >
          <template #default="{ id }">
            <v-autocomplete
              :id="id"
              :model-value="reader?.accountId"
              :items="accountItems"
              placeholder="Choose an account"
              @update:model-value="(id: string | null) => id && aws.setReader(source, undefined, id)"
            />
          </template>
        </AwsFormField>
        <AwsFormField label="Role used to read the organization">
          <template #default="{ id }">
            <v-select :id="id" v-model="readerRole" :items="rolesOf(reader?.accountId)" :disabled="!reader" placeholder="Choose a role" />
          </template>
        </AwsFormField>
        <v-alert v-if="aws.orgError" type="error" class="mb-3" :text="aws.orgError" />
        <p v-if="session?.orgPaths" class="aws-small text-text-muted mb-2">
          {{ Object.keys(session.orgPaths.byAccount).length }} OU paths read
          {{ new Date(session.orgPaths.fetchedAt).toLocaleString() }}
        </p>
        <div class="d-flex ga-2">
          <v-btn :loading="aws.loading.org" prepend-icon="search" @click="aws.discoverOrg()">Detect</v-btn>
          <v-btn :disabled="!reader" :loading="aws.loading.org" prepend-icon="refresh" @click="aws.refreshOrgPaths()">
            Refresh OU paths
          </v-btn>
        </div>
        <p class="aws-small text-text-muted mt-2">
          <strong>Detect</strong> tries your roles to find the organization's management account and its Identity
          Center delegated administrator, then reads the OU paths. <strong>Refresh OU paths</strong> only reads the
          OU paths again, walking every OU of the organization one after the other.
        </p>
        <OrgProgress class="mt-3" />
      </template>
    </section>

    <section class="aws-section">
      <h3 class="aws-h3">Backup</h3>
      <p class="text-text-body-secondary mb-3">
        Settings live in this browser only. Export them to keep a copy or move them to another browser. Both buttons
        act right away.
      </p>
      <div class="d-flex ga-2">
        <v-btn prepend-icon="download" @click="exportSettings">Export</v-btn>
        <v-btn prepend-icon="upload" @click="fileInput?.click()">Import</v-btn>
        <input ref="fileInput" type="file" accept="application/json,.json" hidden @change="chooseFile" />
      </div>
    </section>

    <template #footer>
      <v-btn variant="text" @click="open = false">Close</v-btn>
      <v-btn variant="flat" color="button-primary" @click="save">Save</v-btn>
    </template>
  </AwsModal>

  <AwsModal
    :model-value="pendingImport !== undefined"
    title="Replace all current settings?"
    size="small"
    @update:model-value="(v) => !v && (pendingImport = undefined)"
  >
    Favorites, names, colors, defaults and recents in this browser will be replaced by the imported file.
    <template #footer>
      <v-btn variant="text" @click="pendingImport = undefined">Cancel</v-btn>
      <v-btn variant="flat" color="button-primary" @click="confirmImport">Replace</v-btn>
    </template>
  </AwsModal>
</template>
