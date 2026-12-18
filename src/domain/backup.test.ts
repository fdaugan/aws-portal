import { describe, expect, it } from 'vitest'
import { backupFileName } from './backup.ts'

describe('backupFileName', () => {
  it('names the export file after the day', () => {
    expect(backupFileName(new Date('2026-12-16T10:00:00Z'))).toBe('aws-sessions-settings-2026-12-16.json')
  })
})
