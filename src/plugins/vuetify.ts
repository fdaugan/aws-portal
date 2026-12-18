// Inter (SIL OFL 1.1), the open stand-in for the console's Ember Modern font: one variable file per style.
import '@fontsource-variable/inter'
import '@fontsource-variable/inter/wght-italic.css'
import '@mdi/font/css/materialdesignicons.css'
import 'vuetify/styles'
import '../styles/cloudscape.css'
import { createVuetify } from 'vuetify'
import { mdi } from 'vuetify/iconsets/mdi'
import { awsAliases, awsIconSet } from './aws-icons.ts'
import { awsThemes } from './aws-theme.ts'

export default createVuetify({
  theme: { defaultTheme: 'system', themes: awsThemes },
  // Cloudscape icons by default; `mdi-…` names (icons chosen for accounts) still use Material Design Icons.
  icons: { defaultSet: 'aws', aliases: awsAliases, sets: { aws: awsIconSet, mdi } },
  // Console shapes (radii in cloudscape.css): compact outlined fields with the label above (AwsFormField), flat cards.
  defaults: {
    VIcon: { size: 16 },
    VBtn: { variant: 'outlined', ripple: false },
    VTextField: { variant: 'outlined', density: 'compact', hideDetails: 'auto' },
    VTextarea: { variant: 'outlined', density: 'compact', hideDetails: 'auto' },
    VSelect: { variant: 'outlined', density: 'compact', hideDetails: 'auto' },
    VAutocomplete: { variant: 'outlined', density: 'compact', hideDetails: 'auto' },
    VCombobox: { variant: 'outlined', density: 'compact', hideDetails: 'auto' },
    VSwitch: { color: 'primary', inset: false, density: 'compact', ripple: false },
    VCheckbox: { color: 'primary', density: 'compact', ripple: false },
    VRadioGroup: { color: 'primary', density: 'compact' },
    VRadio: { color: 'primary', density: 'compact', ripple: false },
    VCard: { elevation: 0 },
    VAlert: { variant: 'outlined', VIcon: { size: 16 } },
    VList: { density: 'compact' },
  },
})
