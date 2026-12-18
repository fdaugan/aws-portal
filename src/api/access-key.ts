/** Where the unlocked browser keeps the access key: this origin's storage, which no other port can read. */
export const ACCESS_KEY_STORAGE = 'aws-sessions:access-key'

export interface AccessKeyStore {
  get(): string | null
  set(key: string): void
}

export function createAccessKeyStore(storage: Pick<Storage, 'getItem' | 'setItem'> = localStorage): AccessKeyStore {
  return {
    get: () => storage.getItem(ACCESS_KEY_STORAGE),
    set: (key) => storage.setItem(ACCESS_KEY_STORAGE, key),
  }
}
