import { describe, expect, it } from 'vitest'
import { documentTitle, isGaMeasurementId } from '../utils/seo'

describe('document titles', () => {
  it('adds the brand once when the page title does not already include it', () => {
    expect(documentTitle('Barcelona Transfer Insights')).toBe('Barcelona Transfer Insights | STW Movers')
  })

  it('keeps titles that already name the brand', () => {
    expect(documentTitle('Private Barcelona Airport Transfers & Chauffeur | STW Movers')).toBe(
      'Private Barcelona Airport Transfers & Chauffeur | STW Movers',
    )
    expect(documentTitle('Airport pickup guide | STW Movers Insights')).toBe(
      'Airport pickup guide | STW Movers Insights',
    )
  })

  it('accepts GA4 measurement ids in either case', () => {
    expect(isGaMeasurementId('G-TEST1234')).toBe(true)
    expect(isGaMeasurementId('G-ab12cd34')).toBe(true)
    expect(isGaMeasurementId('GTM-ABC123')).toBe(false)
    expect(isGaMeasurementId('')).toBe(false)
  })
})
