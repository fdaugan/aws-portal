// Vuetify's styles first: they declare its CSS layer order, which the component styles and our overrides rely on.
import vuetify from './plugins/vuetify.ts'
import { createApp } from 'vue'
import { createPinia } from 'pinia'
import App from './App.vue'

createApp(App).use(createPinia()).use(vuetify).mount('#app')
