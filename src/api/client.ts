import {
  ACCESS_KEY_HEADER,
  type AccountWithRoles,
  type ApiErrorBody,
  type AwsIconPackage,
  type ConfigProfile,
  type ConsoleRequest,
  type ConsoleResponse,
  type ErrorCode,
  type OrgDiscoverRequest,
  type OrgDiscoverResult,
  type OrgPaths,
  type OrgPathsLine,
  type OrgPathsProgress,
  type OrgPathsRequest,
  type RoleCredentials,
  type RoleRequest,
  type SessionId,
  type SessionInfo,
  type WhoamiResult,
} from '../../shared/api-types.ts'
import { createAccessKeyStore, type AccessKeyStore } from './access-key.ts'

export class ApiError extends Error {
  readonly status: number
  readonly code: ErrorCode | 'NETWORK'

  constructor(status: number, code: ErrorCode | 'NETWORK', message: string) {
    super(message)
    this.name = 'ApiError'
    this.status = status
    this.code = code
  }
}

/** Fired on `window` whenever the server says this browser is not unlocked. */
export const LOCKED_EVENT = 'aws-sessions:locked'

export interface Api {
  sessions(): Promise<SessionInfo[]>
  login(sessionId: SessionId): Promise<void>
  accounts(sessionId: SessionId): Promise<AccountWithRoles[]>
  console(req: ConsoleRequest): Promise<ConsoleResponse>
  credentials(req: RoleRequest): Promise<RoleCredentials>
  orgDiscover(req: OrgDiscoverRequest): Promise<OrgDiscoverResult>
  orgPaths(req: OrgPathsRequest, onProgress?: (p: OrgPathsProgress) => void): Promise<OrgPaths>
  whoami(req: RoleRequest): Promise<WhoamiResult>
  /** The profiles of the AWS config: names, and the session, account and role of SSO ones. */
  profiles(): Promise<ConfigProfile[]>
  unlock(secret: string): Promise<void>
  /** Has the local server download AWS's icon package from AWS's site, and answers its 16-pixel icons. */
  awsIcons(): Promise<AwsIconPackage>
}

export function createApi(
  fetchFn: typeof fetch = (...args) => fetch(...args),
  keys: AccessKeyStore = createAccessKeyStore(),
): Api {
  async function send(url: string, body?: unknown): Promise<Response> {
    const headers: Record<string, string> = {}
    const key = keys.get()
    if (key) headers[ACCESS_KEY_HEADER] = key
    try {
      return await fetchFn(
        url,
        body === undefined
          ? { credentials: 'omit', headers }
          : {
              method: 'POST',
              credentials: 'omit',
              headers: { ...headers, 'content-type': 'application/json' },
              body: JSON.stringify(body),
            },
      )
    } catch (e) {
      throw new ApiError(0, 'NETWORK', `The local server is not reachable (${(e as Error).message})`)
    }
  }

  /** Turns a refused request into an ApiError, from its JSON error body. */
  function failure(status: number, parsed: unknown): ApiError {
    const err = parsed as Partial<ApiErrorBody> | undefined
    if (!err?.code) return new ApiError(status, 'NETWORK', `Unexpected response from the local server (HTTP ${status})`)
    if (err.code === 'LOCKED') window.dispatchEvent(new Event(LOCKED_EVENT))
    return new ApiError(status, err.code, err.message ?? err.code)
  }

  const parse = (text: string): unknown => {
    try {
      return text ? JSON.parse(text) : undefined
    } catch {
      return undefined
    }
  }

  async function request<T>(url: string, body?: unknown): Promise<T> {
    const res = await send(url, body)
    const parsed = parse(await res.text())
    if (!res.ok) throw failure(res.status, parsed)
    return parsed as T
  }

  /** Reads a streamed answer, one JSON object per line: progress lines, then a result or an error line. */
  async function orgPathsStream(req: OrgPathsRequest, onProgress?: (p: OrgPathsProgress) => void): Promise<OrgPaths> {
    const res = await send('/api/org/paths', req)
    if (!res.ok || !res.body) throw failure(res.status, parse(await res.text()))
    const reader = res.body.getReader()
    const decoder = new TextDecoder()
    let buffer = ''
    for (;;) {
      const { value, done } = await reader.read()
      buffer += decoder.decode(value, { stream: !done })
      const lines = buffer.split('\n')
      buffer = lines.pop() ?? ''
      for (const text of lines) {
        const line = parse(text.trim()) as OrgPathsLine | undefined
        if (!line) continue
        if ('progress' in line) onProgress?.(line.progress)
        else if ('result' in line) return line.result
        else if ('error' in line) throw failure(res.status, line.error)
      }
      if (done) throw new ApiError(res.status, 'NETWORK', 'The local server stopped answering before the end')
    }
  }

  return {
    sessions: () => request('/api/sessions'),
    login: async (sessionId) => {
      await request('/api/login', { sessionId })
    },
    accounts: (sessionId) => request(`/api/accounts?sessionId=${encodeURIComponent(sessionId)}`),
    console: (req) => request('/api/console', req),
    credentials: (req) => request('/api/credentials', req),
    orgDiscover: (req) => request('/api/org/discover', req),
    orgPaths: orgPathsStream,
    whoami: (req) => request('/api/whoami', req),
    profiles: () => request('/api/profiles'),
    unlock: async (secret) => {
      await request('/api/unlock', { secret })
      keys.set(secret)
    },
    awsIcons: () => request('/api/aws-icons', {}),
  }
}

export const api: Api = createApi()
