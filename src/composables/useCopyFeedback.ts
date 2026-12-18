import { getCurrentScope, onScopeDispose, ref } from 'vue'

/** How long "Copied" (or "Failed to copy") stays next to the copy button. */
export const COPIED_MS = 2000

export type CopyState = 'idle' | 'copied' | 'failed'

/** Copy to the clipboard and say so next to the button, as Cloudscape's copy-to-clipboard does. */
export function useCopyFeedback(write: (text: string) => Promise<void> = (text) => navigator.clipboard.writeText(text)) {
  const state = ref<CopyState>('idle')
  let timer: ReturnType<typeof setTimeout> | undefined

  async function copy(text: string): Promise<void> {
    clearTimeout(timer)
    try {
      await write(text)
      state.value = 'copied'
    } catch {
      state.value = 'failed'
    }
    timer = setTimeout(() => (state.value = 'idle'), COPIED_MS)
  }

  if (getCurrentScope()) onScopeDispose(() => clearTimeout(timer))
  return { state, copy }
}
