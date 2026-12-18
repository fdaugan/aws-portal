/** Icon names (without the `mdi-` prefix) declared by the Material Design Icons stylesheet. */
export function extractIconNames(css: string): string[] {
  const names = new Set<string>()
  for (const match of css.matchAll(/\.mdi-([a-z0-9-]+)::?before/g)) names.add(match[1])
  return [...names].sort()
}

let cached: Promise<string[]> | undefined

/** Loaded on first use only: the stylesheet text is large. */
export function loadIconNames(): Promise<string[]> {
  cached ??= import('@mdi/font/css/materialdesignicons.css?raw').then((m) => extractIconNames(m.default))
  return cached
}
