import { describe, expect, it, vi } from 'vitest'
import { ACCESS_KEY_HEADER } from '../../shared/api-types.ts'
import { ACCESS_KEY_STORAGE, createAccessKeyStore, type AccessKeyStore } from './access-key.ts'
import { ApiError, LOCKED_EVENT, createApi } from './client.ts'

const json = (status: number, body: unknown) =>
  new Response(JSON.stringify(body), { status, headers: { 'content-type': 'application/json' } })

describe('createApi', () => {
  it('turns an error body into an ApiError and announces a locked app', async () => {
    const listener = vi.fn()
    window.addEventListener(LOCKED_EVENT, listener)
    const api = createApi(vi.fn(async () => json(401, { code: 'LOCKED', message: 'Request refused' })))
    const error = await api.sessions().catch((e) => e)
    expect(error).toBeInstanceOf(ApiError)
    expect(error).toMatchObject({ status: 401, code: 'LOCKED', message: 'Request refused' })
    expect(listener).toHaveBeenCalledTimes(1)
    window.removeEventListener(LOCKED_EVENT, listener)
  })

  it('reports a non-JSON failure as NETWORK', async () => {
    const api = createApi(vi.fn(async () => new Response('<html>Bad gateway</html>', { status: 502 })))
    await expect(api.sessions()).rejects.toMatchObject({ code: 'NETWORK', status: 502 })
  })

  it('reports an unreachable server as NETWORK', async () => {
    const api = createApi(vi.fn(async () => Promise.reject(new TypeError('Failed to fetch'))))
    await expect(api.sessions()).rejects.toMatchObject({ code: 'NETWORK', status: 0 })
  })

  it('encodes the session id in the accounts query', async () => {
    const fetchFn = vi.fn(async (_url: string, _init?: RequestInit) => json(200, []))
    await createApi(fetchFn as unknown as typeof fetch).accounts('https://x.awsapps.com/start')
    expect(fetchFn.mock.calls[0][0]).toBe('/api/accounts?sessionId=https%3A%2F%2Fx.awsapps.com%2Fstart')
  })

  it('posts JSON bodies', async () => {
    const fetchFn = vi.fn(async (_url: string, _init?: RequestInit) => json(200, { url: 'u' }))
    const req = { sessionId: 's', accountId: '123456789012', roleName: 'Admin' }
    await expect(createApi(fetchFn as unknown as typeof fetch).console(req)).resolves.toEqual({ url: 'u' })
    const [url, init] = fetchFn.mock.calls[0]
    expect(url).toBe('/api/console')
    expect(init?.method).toBe('POST')
    expect(new Headers(init?.headers).get('content-type')).toBe('application/json')
    expect(JSON.parse(String(init?.body))).toEqual(req)
  })

  it('downloads the AWS icons through the local server', async () => {
    const icons = { source: 'Icon-package_test', icons: { 'Arch_AWS-Lambda_16.svg': '<svg></svg>' } }
    const fetchFn = vi.fn(async (_url: string, _init?: RequestInit) => json(200, icons))
    const api = createApi(fetchFn as unknown as typeof fetch, { get: () => 'K', set: vi.fn() })
    await expect(api.awsIcons()).resolves.toEqual(icons)
    const [url, init] = fetchFn.mock.calls[0]
    expect([url, init?.method, JSON.parse(String(init?.body))]).toEqual(['/api/aws-icons', 'POST', {}])
    expect(new Headers(init?.headers).get(ACCESS_KEY_HEADER)).toBe('K')
  })

  it('accepts empty success responses', async () => {
    const api = createApi(vi.fn(async () => new Response(null, { status: 204 })))
    await expect(api.unlock('secret')).resolves.toBeUndefined()
  })

  it('sends the stored access key in a header and never sends cookies', async () => {
    const fetchFn = vi.fn(async (_url: string, _init?: RequestInit) => json(200, []))
    const api = createApi(fetchFn as unknown as typeof fetch, { get: () => 'K', set: vi.fn() })
    await api.sessions()
    await api.credentials({ sessionId: 's', accountId: '123456789012', roleName: 'Admin' })
    for (const [, init] of fetchFn.mock.calls) {
      expect(new Headers(init?.headers).get(ACCESS_KEY_HEADER)).toBe('K')
      expect(init?.credentials).toBe('omit')
    }
  })

  it('sends no access key header when none is stored', async () => {
    const fetchFn = vi.fn(async (_url: string, _init?: RequestInit) => json(200, []))
    await createApi(fetchFn as unknown as typeof fetch, { get: () => null, set: vi.fn() }).sessions()
    expect(new Headers(fetchFn.mock.calls[0][1]?.headers).has(ACCESS_KEY_HEADER)).toBe(false)
  })

  it('stores the access key once the server accepts the unlock secret, and only then', async () => {
    const keys: AccessKeyStore = { get: () => null, set: vi.fn() }
    await createApi(vi.fn(async () => new Response(null, { status: 204 })), keys).unlock('good')
    expect(keys.set).toHaveBeenCalledWith('good')
    const refused = { get: () => null, set: vi.fn() }
    const api = createApi(vi.fn(async () => json(401, { code: 'LOCKED', message: 'Wrong unlock link' })), refused)
    await expect(api.unlock('bad')).rejects.toMatchObject({ code: 'LOCKED' })
    expect(refused.set).not.toHaveBeenCalled()
  })
})

describe('createAccessKeyStore', () => {
  it('keeps the key in this origin\'s storage, apart from the exported settings', () => {
    localStorage.clear()
    const keys = createAccessKeyStore(localStorage)
    expect(keys.get()).toBeNull()
    keys.set('K')
    expect(localStorage.getItem(ACCESS_KEY_STORAGE)).toBe('K')
    expect(ACCESS_KEY_STORAGE).not.toBe('aws-sessions:settings')
    expect(createAccessKeyStore(localStorage).get()).toBe('K')
  })
})

describe('orgPaths', () => {
  const stream = (...lines: string[]) =>
    new Response(new Blob(lines).stream(), { status: 200, headers: { 'content-type': 'application/x-ndjson' } })
  const req = { sessionId: 's', accountId: '1', roleName: 'r' }

  it('passes on the progress lines and returns the result line, whatever the chunking', async () => {
    const onProgress = vi.fn()
    const api = createApi(
      vi.fn(async () =>
        stream('{"progress":{"ousRead":1,"ousLeft":1,"accounts":1}}\n{"prog', 'ress":{"ousRead":2,"ousLeft":0,"accounts":2}}\n', '{"result":{"1":"Root"}}\n'),
      ),
    )
    await expect(api.orgPaths(req, onProgress)).resolves.toEqual({ '1': 'Root' })
    expect(onProgress.mock.calls.map((c) => c[0].ousRead)).toEqual([1, 2])
  })

  it('throws the error line as an ApiError', async () => {
    const api = createApi(vi.fn(async () => stream('{"error":{"code":"TOKEN_EXPIRED","message":"Sign in again"}}\n')))
    await expect(api.orgPaths(req)).rejects.toMatchObject({ code: 'TOKEN_EXPIRED', message: 'Sign in again' })
  })

  it('reports a stream cut before the result as NETWORK', async () => {
    const api = createApi(vi.fn(async () => stream('{"progress":{"ousRead":1,"ousLeft":1,"accounts":1}}\n')))
    await expect(api.orgPaths(req)).rejects.toMatchObject({ code: 'NETWORK' })
  })

  it('still reports a refused request from its JSON body', async () => {
    const api = createApi(vi.fn(async () => json(401, { code: 'LOCKED', message: 'Request refused' })))
    await expect(api.orgPaths(req)).rejects.toMatchObject({ code: 'LOCKED' })
  })
})

