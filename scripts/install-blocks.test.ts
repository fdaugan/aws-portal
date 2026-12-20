// @vitest-environment node
import { readFileSync } from 'node:fs'
import { describe, expect, it } from 'vitest'
import { BLOCK_NAMES, installBlocks } from './install-blocks.ts'

const root = new URL('..', import.meta.url)
const read = (path: string) => readFileSync(new URL(path, root), 'utf8')
const fence = (name: string, lang: string, body: string) => `<!-- block: ${name} -->\n\`\`\`${lang}\n${body}\n\`\`\`\n`
const all = (body: string) => BLOCK_NAMES.map((n) => fence(n, 'sh', `${body} ${n}`)).join('\n')

// Each line ends with && so that a failed step stops the paste, as it stops CI's `sh -e`; the installer runs
// through sh, which works where /tmp forbids running programs.
const INSTALL_SH = `cd "$(mktemp -d)" &&
curl -fsSLO https://github.com/fdaugan/aws-portal/releases/latest/download/aws-portal.tar.gz &&
tar -xzf aws-portal.tar.gz &&
sh aws-portal/install.sh`

const INSTALL_POWERSHELL = `cd (New-Item -Type Directory "$env:TEMP\\aws-portal-$(Get-Random)")
curl.exe -fsSLO https://github.com/fdaugan/aws-portal/releases/latest/download/aws-portal.tar.gz
tar -xzf aws-portal.tar.gz
powershell -ExecutionPolicy Bypass -File aws-portal\\install.ps1`

const ENTITIES: Record<string, string> = { '&lt;': '<', '&gt;': '>', '&quot;': '"', '&#39;': "'", '&amp;': '&' }
/** Every <code data-block="NAME">…</code> of the page, as the Copy button's innerText gives it. */
function pageBlocks(html: string): Record<string, string> {
  return Object.fromEntries(
    [...html.matchAll(/<code data-block="([a-z-]+)">([\s\S]*?)<\/code>/g)].map(([, name, text]) => [
      name,
      text!.replace(/&(lt|gt|quot|#39|amp);/g, (e) => ENTITIES[e]!),
    ]),
  )
}

describe('installBlocks', () => {
  it('reads the block after each marker, without its fences', () => {
    expect(installBlocks(all('echo'))['install-powershell']).toBe('echo install-powershell')
    expect(installBlocks(all('a\nb'))['uninstall-sh']).toBe('a\nb uninstall-sh')
  })

  it('reads a README checked out with Windows line ends', () => {
    expect(installBlocks(all('a\nb').replaceAll('\n', '\r\n'))['install-sh']).toBe('a\nb install-sh')
  })

  it('names a missing block', () => {
    expect(() => installBlocks(fence('install-sh', 'sh', 'x'))).toThrow(/install-powershell/)
  })
})

describe('the install commands', () => {
  const readme = () => installBlocks(read('README.md'))

  it('are ready to paste, in the README', () => {
    expect(readme()['install-sh']).toBe(INSTALL_SH)
    expect(readme()['install-powershell']).toBe(INSTALL_POWERSHELL)
  })

  it('uninstall with the same commands and the option on the installer line', () => {
    expect(readme()['uninstall-sh']).toBe(`${INSTALL_SH} --uninstall`)
    expect(readme()['uninstall-powershell']).toBe(`${INSTALL_POWERSHELL} -Uninstall`)
  })

  it('are the same on the project page, once its HTML is decoded', () => {
    expect(pageBlocks(read('site/index.html'))).toEqual({
      'install-sh': readme()['install-sh'],
      'install-powershell': readme()['install-powershell'],
    })
  })

  it('are the ones the tour types, line by line', () => {
    const typed = [...read('site/app.js').matchAll(/type\('((?:[^'\\]|\\.)*)'/g)].map(([, line]) => line)
    for (const line of readme()['install-sh'].split('\n')) expect(typed).toContain(line)
  })

  it('no page names a versioned archive any more', () => {
    for (const file of ['README.md', 'site/index.html', 'site/app.js']) {
      expect(read(file), file).not.toMatch(/aws-portal-(<version>|&lt;version&gt;|\d)/)
    }
  })
})
