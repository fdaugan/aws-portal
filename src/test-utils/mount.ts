import { createPinia, setActivePinia, type Pinia } from 'pinia'
import { createApp, nextTick, type Component } from 'vue'
import vuetify from '../plugins/vuetify.ts'

/** Mounts a component with Pinia and the app's Vuetify into the test DOM. */
export function mount(component: Component, props: Record<string, unknown> = {}, pinia: Pinia = createPinia()) {
  setActivePinia(pinia)
  const el = document.createElement('div')
  document.body.appendChild(el)
  const app = createApp(component, props).use(pinia).use(vuetify)
  app.mount(el)
  return {
    el,
    unmount() {
      app.unmount()
      el.remove()
    },
  }
}

/** Lets promises and Vue's render queue settle. */
export async function settle(): Promise<void> {
  for (let i = 0; i < 3; i++) {
    await Promise.resolve()
    await nextTick()
  }
}

/** Declarations of every rule whose selector list contains `selector` exactly, later rules winning. */
export function cssDeclarations(css: string, selector: string): Record<string, string> {
  const normalize = (s: string) => s.replace(/\s+/g, ' ').trim()
  const wanted = normalize(selector)
  const out: Record<string, string> = {}
  const text = css.replace(/\/\*[\s\S]*?\*\//g, '')
  for (const match of text.matchAll(/([^{}]+)\{([^{}]*)\}/g)) {
    if (!match[1]!.split(',').map(normalize).includes(wanted)) continue
    for (const decl of match[2]!.split(';')) {
      const i = decl.indexOf(':')
      if (i > 0) out[decl.slice(0, i).trim()] = decl.slice(i + 1).trim()
    }
  }
  return out
}
