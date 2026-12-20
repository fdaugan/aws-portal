<script setup lang="ts">
import { computed, ref, watch } from 'vue'
import type { SessionId } from '../../shared/api-types.ts'
import { REGIONS, regionTitle } from '../../shared/regions.ts'
import type { AccountView } from '../domain/listing.ts'
import type { AccountPrefs } from '../domain/settings-schema.ts'
import { linkProblems, normalizeLink, type AccountLink } from '../domain/links.ts'
import { MAX_TAG_LENGTH, normalizeTags } from '../domain/tags.ts'
import { useSettingsStore } from '../stores/settings.ts'
import AccountAvatar from './AccountAvatar.vue'
import AwsFormField from './aws/AwsFormField.vue'
import AwsModal from './aws/AwsModal.vue'
import IconPicker from './IconPicker.vue'
import RegionSelect from './RegionSelect.vue'
import ServiceCombobox from './ServiceCombobox.vue'
import ServiceSelect from './ServiceSelect.vue'

const props = defineProps<{ target?: { sessionId: SessionId; view: AccountView } }>()
const emit = defineEmits<{ close: [] }>()
const settings = useSettingsStore()

/** `checked`: its problems show, and follow what is typed; a new link is checked once left, or on Save. */
type LinkDraft = { label: string; service: string; region?: string; roleName?: string; checked?: boolean }
type Form = Pick<AccountPrefs, 'alias' | 'color' | 'icon' | 'defaultRegion' | 'defaultService' | 'ouPathOverride'> & {
  tags: string[]
  links: LinkDraft[]
}
const form = ref<Form>({ tags: [], links: [] })
/** What keeps each link from being saved, live. */
const problems = computed(() => form.value.links.map(linkProblems))
const problemsOf = (i: number) => (form.value.links[i]?.checked ? problems.value[i]! : {})
const messagesOf = (i: number) => [problemsOf(i).label, problemsOf(i).page].filter((m): m is string => !!m)
/** Tags too long to keep, live: they would be dropped. */
const tagProblems = computed(() =>
  form.value.tags
    .map((t) => t.trim())
    .filter((t) => t.length > MAX_TAG_LENGTH)
    .map((t) => `“${t}” is longer than ${MAX_TAG_LENGTH} characters: shorten it or remove it.`),
)
/** Every tag used in this browser, to suggest. */
const knownTags = computed(() =>
  normalizeTags(Object.values(settings.settings.sessions).flatMap((s) => Object.values(s.accounts).flatMap((p) => p.tags ?? []))),
)

const SWATCHES = [
  ['#C62828', '#AD1457', '#6A1B9A'],
  ['#283593', '#1565C0', '#00838F'],
  ['#2E7D32', '#9E9D24', '#F9A825'],
  ['#EF6C00', '#4E342E', '#546E7A'],
]

watch(
  () => props.target,
  (target) => {
    const p = target?.view.prefs ?? {}
    form.value = {
      alias: p.alias,
      color: p.color,
      icon: p.icon,
      defaultRegion: p.defaultRegion,
      defaultService: p.defaultService,
      ouPathOverride: p.ouPathOverride,
      tags: [...(p.tags ?? [])],
      // Saved links were valid: any change to them is checked at once.
      links: (p.links ?? []).map((l) => ({ ...l, checked: true })),
    }
  },
  { immediate: true },
)

const regionItems = REGIONS.map((r) => ({ title: regionTitle(r), value: r.id }))
function removeLink(i: number) {
  form.value.links.splice(i, 1)
}
/** Focus left the link's row (not to another of its fields): check it from now on. */
function leaveLink(link: LinkDraft, event: FocusEvent) {
  if (!(event.currentTarget as Element).contains(event.relatedTarget as Node | null)) link.checked = true
}

const clean = (v?: string) => (v && v.trim() ? v.trim() : undefined)

function save() {
  if (!props.target) return
  const f = form.value
  for (const link of f.links) link.checked = true
  if (problems.value.some((p) => p.label || p.page) || tagProblems.value.length) return
  const links = f.links.filter((l) => l.label.trim() || l.service.trim()).map((l) => normalizeLink(l))
  settings.updateAccount(props.target.sessionId, props.target.view.account.accountId, {
    alias: clean(f.alias),
    color: clean(f.color),
    icon: clean(f.icon),
    defaultRegion: clean(f.defaultRegion),
    defaultService: clean(f.defaultService),
    ouPathOverride: clean(f.ouPathOverride),
    tags: normalizeTags(f.tags).length ? normalizeTags(f.tags) : undefined,
    links: links.length ? (links as AccountLink[]) : undefined,
  })
  emit('close')
}
</script>

<template>
  <AwsModal
    :model-value="!!target"
    :title="target ? `Edit ${target.view.displayName}` : 'Edit account'"
    :description="target?.view.account.accountId"
    @update:model-value="(open) => !open && emit('close')"
  >
    <template v-if="target">
      <div class="d-flex align-center ga-3 mb-5">
        <AccountAvatar :prefs="form" :name="form.alias || target.view.account.accountName" />
        <span class="aws-body text-text-body-secondary">Preview</span>
      </div>
      <AwsFormField label="Display name" :description="`AWS name: ${target.view.account.accountName}`">
        <template #default="{ id }">
          <v-text-field :id="id" v-model="form.alias" :placeholder="target.view.account.accountName" clearable />
        </template>
      </AwsFormField>
      <AwsFormField label="Tags" description="Your own labels, to filter on in the side panel. Enter adds one.">
        <template #default="{ id }">
          <v-combobox
            :id="id"
            v-model="form.tags"
            :items="knownTags"
            aria-label="Tags"
            multiple
            chips
            closable-chips
            placeholder="prod, payments, team-a…"
            :error-messages="tagProblems"
            hide-details="auto"
          />
        </template>
      </AwsFormField>
      <AwsFormField label="Color">
        <div class="d-flex align-start ga-4">
          <v-color-picker
            :model-value="form.color ?? null"
            :swatches="SWATCHES"
            show-swatches
            hide-canvas
            hide-inputs
            hide-sliders
            elevation="0"
            width="260"
            @update:model-value="(c: string | null) => (form.color = c ?? undefined)"
          />
          <v-btn variant="text" :disabled="!form.color" @click="form.color = undefined">No color</v-btn>
        </div>
      </AwsFormField>
      <AwsFormField label="Icon">
        <IconPicker v-model="form.icon" />
      </AwsFormField>
      <RegionSelect v-model="form.defaultRegion" label="Default region" hint="Empty: use the global default" />
      <ServiceSelect v-model="form.defaultService" label="Default service" />
      <AwsFormField
        label="Links"
        description="Console pages to open from the account: a service (s3), a console path (cloudwatch/home#dashboards) or a console URL"
      >
        <div
          v-for="(link, i) in form.links"
          :key="i"
          class="account-edit__link"
          :class="{ 'account-edit__link--error': messagesOf(i).length }"
          @focusout="leaveLink(link, $event)"
        >
          <div class="d-flex ga-2">
            <v-text-field
              v-model="link.label"
              aria-label="Link label"
              placeholder="Label"
              hide-details
              :error="!!problemsOf(i).label"
              class="account-edit__link-label"
            />
            <ServiceCombobox
              :model-value="link.service"
              aria-label="Link page"
              placeholder="Service, console path or console URL"
              hide-details
              :error="!!problemsOf(i).page"
              @update:model-value="(v) => (link.service = v ?? '')"
            />
          </div>
          <div class="d-flex ga-2 align-center mt-2">
            <v-autocomplete
              v-model="link.region"
              :items="regionItems"
              aria-label="Link region"
              placeholder="Default region"
              clearable
              hide-details
            />
            <v-select
              v-model="link.roleName"
              :items="target.view.account.roles"
              aria-label="Link role"
              placeholder="One-click role"
              clearable
              hide-details
            />
            <v-btn icon="close" variant="text" size="small" :aria-label="`Remove link ${i + 1}`" title="Remove link" @click="removeLink(i)" />
          </div>
          <p v-for="message in messagesOf(i)" :key="message" class="aws-small text-error mt-1" role="alert">{{ message }}</p>
        </div>
        <v-btn prepend-icon="add-plus" size="small" @click="form.links.push({ label: '', service: '' })">Add link</v-btn>
      </AwsFormField>
      <AwsFormField label="OU path override" constraint="Replaces the path read from AWS Organizations">
        <template #default="{ id }">
          <v-text-field :id="id" v-model="form.ouPathOverride" :placeholder="target.view.ouPath ?? 'Root/…'" clearable />
        </template>
      </AwsFormField>
    </template>
    <template #footer>
      <v-btn variant="text" @click="emit('close')">Cancel</v-btn>
      <v-btn variant="flat" color="button-primary" @click="save">Save</v-btn>
    </template>
  </AwsModal>
</template>
