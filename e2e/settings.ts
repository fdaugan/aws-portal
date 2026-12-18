import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'

/** Port of the server under test: not the app's (47820), nor the dev server's (47821). */
export const E2E_PORT = 47840
export const E2E_URL = `http://127.0.0.1:${E2E_PORT}`
/** XDG_CONFIG_HOME of the server under test: its secret is in aws-sessions/secret. Ignored by git. */
export const E2E_HOME = join(dirname(fileURLToPath(import.meta.url)), '.home')
