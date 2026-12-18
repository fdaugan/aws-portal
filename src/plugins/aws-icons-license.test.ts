import { describe, expect, it } from 'vitest'
import license from '../../licenses/cloudscape-components/LICENSE?raw'
import notice from '../../licenses/cloudscape-components/NOTICE?raw'
import generated from './aws-icons.generated.ts?raw'

// Apache-2.0 section 4: a copy of the License and the package's NOTICE go with the redistributed artwork.
describe('vendored Cloudscape icon artwork', () => {
  it('ships with the Apache License text and the package NOTICE', () => {
    expect(license).toContain('Apache License')
    expect(license).toContain('Version 2.0, January 2004')
    expect(notice).toContain('Copyright Amazon.com, Inc. or its affiliates')
  })

  it('points to them from the generated file', () => {
    expect(generated).toContain('licenses/cloudscape-components/')
  })
})
