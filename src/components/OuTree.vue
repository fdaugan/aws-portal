<script setup lang="ts">
import { computed } from 'vue'
import { useAccountViews } from '../composables/useAccountViews.ts'
import { parseTreeNodeId, treeNodeId, type OuNode } from '../domain/listing.ts'
import { useAwsStore } from '../stores/aws.ts'
import { useViewStore } from '../stores/view.ts'
import OrgProgress from './OrgProgress.vue'

const view = useViewStore()
const emit = defineEmits<{ close: [] }>()
const aws = useAwsStore()
const { allSessions, tree, sessionSettings, views, tags } = useAccountViews()
const pickTag = (tag: string) => (view.tag = view.tag?.toLowerCase() === tag.toLowerCase() ? undefined : tag)

type TreeItem = Omit<OuNode, 'children'> & { children?: TreeItem[] }
// Leaves must not carry an empty children array, or the tree shows an expand arrow.
const toItems = (nodes: OuNode[]): TreeItem[] =>
  nodes.map(({ children, ...node }) => (children.length ? { ...node, children: toItems(children) } : node))
const items = computed(() => toItems(tree.value))

// With every session, node ids name the session and the OU (see treeNodeId); with one, they are OU paths.
const activated = computed({
  get: () => {
    if (allSessions.value) return view.ouSession ? [treeNodeId(view.ouSession, view.ouNode)] : []
    return view.ouNode ? [view.ouNode] : []
  },
  set: (ids: unknown[]) => {
    const id = typeof ids[0] === 'string' ? ids[0] : undefined
    const node = id && allSessions.value ? parseTreeNodeId(id) : undefined
    view.ouSession = node?.sessionId
    view.ouNode = node ? node.ouNode : id
  },
})
const filtered = computed(() => !!view.ouNode || (allSessions.value && !!view.ouSession) || !!view.tag)
</script>

<template>
  <nav class="aws-side-nav" aria-label="Organization">
    <div class="aws-side-nav__header">
      <div class="aws-side-nav__heading">
        <span v-if="allSessions" class="aws-side-nav__context aws-small">All sessions</span>
        <span v-else-if="aws.currentSession" class="aws-side-nav__context aws-small">{{ aws.currentSession.name }}</span>
        <h2 class="aws-side-nav__title">Organization</h2>
      </div>
      <v-btn
        v-if="!allSessions && sessionSettings.orgReader"
        icon="refresh"
        variant="text"
        size="small"
        aria-label="Refresh OU paths"
        title="Refresh OU paths"
        :loading="aws.loading.org"
        @click="aws.refreshOrgPaths()"
      />
      <v-btn
        :icon="view.wide ? 'angle-left' : 'close'"
        variant="text"
        size="small"
        aria-label="Close navigation"
        title="Close navigation"
        :aria-expanded="true"
        @click="emit('close')"
      />
    </div>
    <OrgProgress compact class="aws-side-nav__progress" />
    <button
      type="button"
      class="aws-side-nav__all"
      :class="{ 'aws-side-nav__all--active': !filtered }"
      :aria-current="filtered ? undefined : 'page'"
      @click="view.clearScope()"
    >
      <span>All accounts</span>
      <span class="aws-counter aws-small">{{ views.length }}</span>
    </button>
    <p v-if="!tree.length" class="text-text-muted px-6">No accounts.</p>
    <v-treeview
      v-else
      v-model:activated="activated"
      :items="items"
      item-title="name"
      item-value="id"
      activatable
      open-all
      density="compact"
    >
      <template #title="{ item }">
        <span class="aws-side-nav__name" :title="item.name">{{ item.name }}</span>
      </template>
      <template #append="{ item }">
        <span class="aws-counter aws-small">{{ item.count }}</span>
      </template>
    </v-treeview>
    <template v-if="tags.length">
      <h2 class="aws-side-nav__section">Tags</h2>
      <ul class="aws-side-nav__tags">
        <li v-for="{ tag, count } in tags" :key="tag">
          <button
            type="button"
            class="aws-side-nav__tag"
            :class="{ 'aws-side-nav__tag--active': view.tag?.toLowerCase() === tag.toLowerCase() }"
            :aria-pressed="view.tag?.toLowerCase() === tag.toLowerCase()"
            @click="pickTag(tag)"
          >
            <span class="aws-truncate" :title="tag">{{ tag }}</span>
            <span class="aws-counter aws-small">{{ count }}</span>
          </button>
        </li>
      </ul>
    </template>
  </nav>
</template>
