import { readonly, ref } from 'vue'

export type NoticeType = 'success' | 'info' | 'warning' | 'error'

export interface Notice {
  id: number
  text: string
  type: NoticeType
}

/** Success and information notices close by themselves; errors and warnings wait to be dismissed. */
export const NOTICE_TIMEOUT_MS = 5000

export function createNotifier() {
  const notices = ref<Notice[]>([])
  let nextId = 1

  function dismiss(id: number): void {
    notices.value = notices.value.filter((n) => n.id !== id)
  }

  function notify(text: string, type: NoticeType = 'info'): number {
    const id = nextId++
    notices.value = [{ id, text, type }, ...notices.value]
    if (type === 'success' || type === 'info') setTimeout(() => dismiss(id), NOTICE_TIMEOUT_MS)
    return id
  }

  return { notices: readonly(notices), notify, dismiss }
}

const app = createNotifier()

/** App-wide notices, shown by AwsFlashbar in App.vue. */
export function useNotify() {
  return app
}
