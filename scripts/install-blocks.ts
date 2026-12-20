/**
 * The install and uninstall commands of the README, each in the fenced block after a `<!-- block: <name> -->`
 * marker. A test keeps the project page's copy in step with them, and CI runs them as written after each release.
 *
 * Usage: node scripts/install-blocks.ts <name>   prints that block of the README
 */
import { readFileSync } from 'node:fs'
import { pathToFileURL } from 'node:url'

export const BLOCK_NAMES = ['install-sh', 'install-powershell', 'uninstall-sh', 'uninstall-powershell'] as const
export type BlockName = (typeof BLOCK_NAMES)[number]

/** The body of the block after each marker, without its fences, its lines joined with \n. */
export function installBlocks(markdown: string): Record<BlockName, string> {
  const lines = markdown.split(/\r?\n/)
  const blocks = {} as Record<BlockName, string>
  for (const name of BLOCK_NAMES) {
    const marker = lines.indexOf(`<!-- block: ${name} -->`)
    const open = lines[marker + 1]
    const close = lines.indexOf('```', marker + 2)
    if (marker < 0 || !open?.startsWith('```') || close < 0) throw new Error(`No ${name} block in the README`)
    blocks[name] = lines.slice(marker + 2, close).join('\n')
  }
  return blocks
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  const name = process.argv[2] as BlockName
  try {
    if (!BLOCK_NAMES.includes(name)) throw new Error(`name one of: ${BLOCK_NAMES.join(', ')}`)
    const readme = readFileSync(new URL('../README.md', import.meta.url), 'utf8')
    process.stdout.write(`${installBlocks(readme)[name]}\n`)
  } catch (e) {
    process.stderr.write(`install-blocks: ${(e as Error).message}\n`)
    process.exitCode = 1
  }
}
