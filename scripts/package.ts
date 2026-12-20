/**
 * Builds the release archive, release/aws-portal.tar.gz, which needs nothing but the AWS CLI v2. Its name has no
 * version, so https://github.com/fdaugan/aws-portal/releases/latest/download/aws-portal.tar.gz is always the latest
 * one, as the README's install commands expect; the version is on the first line of its README.txt.
 * Inside, aws-portal/ holds install.sh and install.ps1, the aws_sessions package carrying the built web app in
 * its web/ folder, and the licenses of what the web app bundles.
 *
 * Usage: npm run package (which builds the web app first).
 */
import { execFileSync } from 'node:child_process'
import { chmodSync, cpSync, existsSync, mkdirSync, readFileSync, rmSync, statSync, writeFileSync } from 'node:fs'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'

const root = join(dirname(fileURLToPath(import.meta.url)), '..')
const { version } = JSON.parse(readFileSync(join(root, 'package.json'), 'utf8')) as { version: string }
const name = 'aws-portal'
const out = join(root, 'release')
const stage = join(out, name)
const archive = join(out, `${name}.tar.gz`)

const bundled = join(root, 'dist', '.vite', 'license.md') // written by the build (vite.config.ts)
if (!existsSync(join(root, 'dist', 'index.html')) || !existsSync(bundled)) throw new Error('No web app build: run "npm run build" first.')
rmSync(stage, { recursive: true, force: true })
rmSync(archive, { force: true })
mkdirSync(stage, { recursive: true })

const notCompiled = (path: string) => !/(^|\/)__pycache__(\/|$)|\.pyc$/.test(path)
cpSync(join(root, 'python', 'aws_sessions'), join(stage, 'aws_sessions'), { recursive: true, filter: notCompiled })
cpSync(join(root, 'dist'), join(stage, 'aws_sessions', 'web'), { recursive: true, filter: (p) => !p.includes('/.vite') })
cpSync(join(root, 'python', 'install.sh'), join(stage, 'install.sh'))
chmodSync(join(stage, 'install.sh'), 0o755)
cpSync(join(root, 'python', 'install.ps1'), join(stage, 'install.ps1'))
cpSync(join(root, 'licenses'), join(stage, 'licenses'), { recursive: true })
cpSync(bundled, join(stage, 'licenses', 'THIRD-PARTY.md'))
writeFileSync(
  join(stage, 'README.txt'),
  `AWS Portal ${version}

A local web page like the AWS IAM Identity Center portal, using the SSO sessions of the
AWS CLI, served by the CLI itself as \`aws portal\`. It needs the AWS CLI v2 with Python 3.10
or later (any official installer since 2.12.2) and nothing else.

macOS and Linux:
  Install or upgrade:  ./install.sh            then start it with: aws portal
  Uninstall:           ./install.sh --uninstall
  Other options:       ./install.sh --help

Windows (PowerShell):
  Install or upgrade:  powershell -ExecutionPolicy Bypass -File .\\install.ps1
  Uninstall:           powershell -ExecutionPolicy Bypass -File .\\install.ps1 -Uninstall
  Other options:       powershell -ExecutionPolicy Bypass -File .\\install.ps1 -Help

The licenses of the code and artwork bundled in the web app are in licenses/.
`,
)

execFileSync('tar', ['-czf', archive, name], { cwd: out, env: { ...process.env, COPYFILE_DISABLE: '1' } })
console.log(`${archive} (${Math.round(statSync(archive).size / 1024)} kB)`)

