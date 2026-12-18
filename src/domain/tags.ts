/** Longest tag kept: a tag is a short label, shown as a badge. */
export const MAX_TAG_LENGTH = 40

/** Trimmed tags without empty ones, too long ones or repeats (ignoring case), in the order given. */
export function normalizeTags(tags: unknown[]): string[] {
  const seen = new Set<string>()
  const result: string[] = []
  for (const value of tags) {
    if (typeof value !== 'string') continue
    const tag = value.trim()
    const key = tag.toLowerCase()
    if (!tag || tag.length > MAX_TAG_LENGTH || seen.has(key)) continue
    seen.add(key)
    result.push(tag)
  }
  return result
}
