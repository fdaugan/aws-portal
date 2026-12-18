import { ref, watch, type Ref } from 'vue'
import type { RoleCredentials, RoleRequest } from '../../shared/api-types.ts'
import { api as defaultApi, type Api } from '../api/client.ts'

/**
 * Temporary keys for the current target. An answer for an earlier target is dropped: showing it under the new
 * target's name would hand the user another account's keys.
 */
export function useRoleCredentials(target: Ref<RoleRequest | undefined>, a: Pick<Api, 'credentials'> = defaultApi) {
  const creds = ref<RoleCredentials>()
  const error = ref<string>()
  const loading = ref(false)
  let request = 0

  watch(
    target,
    async (t) => {
      const mine = ++request
      creds.value = undefined
      error.value = undefined
      loading.value = !!t
      if (!t) return
      try {
        const result = await a.credentials({ sessionId: t.sessionId, accountId: t.accountId, roleName: t.roleName })
        if (mine === request) creds.value = result
      } catch (e) {
        if (mine === request) error.value = (e as Error).message
      } finally {
        if (mine === request) loading.value = false
      }
    },
    { immediate: true },
  )

  return { creds, error, loading }
}
