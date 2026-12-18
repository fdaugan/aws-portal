import { describe, expect, it, vi } from 'vitest'
import { nextTick, ref } from 'vue'
import type { RoleCredentials, RoleRequest } from '../../shared/api-types.ts'
import { useRoleCredentials } from './useRoleCredentials.ts'

const creds = (accessKeyId: string): RoleCredentials => ({
  accessKeyId,
  secretAccessKey: 'S',
  sessionToken: 'T',
  expiration: '2026-12-16T20:00:00Z',
})
const A: RoleRequest = { sessionId: 's', accountId: '111111111111', roleName: 'Admin' }
const B: RoleRequest = { sessionId: 's', accountId: '222222222222', roleName: 'Admin' }

function deferred<T>() {
  let resolve!: (v: T) => void
  let reject!: (e: unknown) => void
  const promise = new Promise<T>((res, rej) => ((resolve = res), (reject = rej)))
  return { promise, resolve, reject }
}

describe('useRoleCredentials', () => {
  it('shows the keys of the current target even when an earlier answer arrives last', async () => {
    const forA = deferred<RoleCredentials>()
    const forB = deferred<RoleCredentials>()
    const credentials = vi.fn((req: RoleRequest) => (req.accountId === A.accountId ? forA.promise : forB.promise))
    const target = ref<RoleRequest | undefined>(A)
    const state = useRoleCredentials(target, { credentials })
    target.value = B
    await nextTick()
    forB.resolve(creds('KEY-B'))
    await nextTick()
    forA.resolve(creds('KEY-A'))
    await new Promise((r) => setTimeout(r))
    expect(state.creds.value?.accessKeyId).toBe('KEY-B')
    expect(state.loading.value).toBe(false)
  })

  it('ignores a late failure for an earlier target', async () => {
    const forA = deferred<RoleCredentials>()
    const credentials = vi.fn((req: RoleRequest) => (req.accountId === A.accountId ? forA.promise : Promise.resolve(creds('KEY-B'))))
    const target = ref<RoleRequest | undefined>(A)
    const state = useRoleCredentials(target, { credentials })
    target.value = B
    await new Promise((r) => setTimeout(r))
    forA.reject(new Error('A failed'))
    await new Promise((r) => setTimeout(r))
    expect(state.error.value).toBeUndefined()
    expect(state.creds.value?.accessKeyId).toBe('KEY-B')
  })

  it('clears everything when the dialog closes', async () => {
    const target = ref<RoleRequest | undefined>(A)
    const state = useRoleCredentials(target, { credentials: vi.fn(async () => creds('KEY-A')) })
    await new Promise((r) => setTimeout(r))
    target.value = undefined
    await nextTick()
    expect(state.creds.value).toBeUndefined()
  })
})
