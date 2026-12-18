// Starts the server in fake mode for the browser tests, from this checkout, with its own secret and config: nothing of
// the user's ~/.aws or ~/.config is read. No AWS CLI needed: the fake gateway makes no AWS call.
import { execFileSync, spawn } from 'node:child_process'
import { mkdirSync, rmSync, writeFileSync } from 'node:fs'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { E2E_HOME, E2E_PORT } from './settings.ts'

const repo = dirname(dirname(fileURLToPath(import.meta.url)))
rmSync(E2E_HOME, { recursive: true, force: true })
mkdirSync(E2E_HOME, { recursive: true })
writeFileSync(join(E2E_HOME, 'config'), '')

// The interpreter's own path, found before XDG_CONFIG_HOME changes: a version manager's shim may read its settings there.
const python = process.env.PYTHON ?? execFileSync('python3', ['-c', 'import sys; print(sys.executable)'], { encoding: 'utf8' }).trim()
const server = spawn(python, ['-B', '-m', 'aws_sessions', '--fake', '--no-open'], {
  stdio: 'inherit',
  env: {
    ...process.env,
    PYTHONPATH: join(repo, 'python'),
    XDG_CONFIG_HOME: E2E_HOME,
    AWS_CONFIG_FILE: join(E2E_HOME, 'config'),
    AWS_SESSIONS_PORT: String(E2E_PORT),
  },
})
for (const signal of ['SIGINT', 'SIGTERM'] as const) process.on(signal, () => server.kill('SIGINT'))
server.on('exit', (code) => process.exit(code ?? 0))
