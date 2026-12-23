import { describe, expect, it } from 'vitest'
import { buildGoogleTagBootScript, googleTagLoaderId, isGoogleAdsId } from '../utils/googleTag'

describe('Google Ads tag helpers', () => {
  it('accepts AW- conversion ids and rejects other tag ids', () => {
    expect(isGoogleAdsId('AW-18582913034')).toBe(true)
    expect(isGoogleAdsId(' G-TF0BEJTZDT ')).toBe(false)
    expect(isGoogleAdsId('AW-')).toBe(false)
    expect(isGoogleAdsId('')).toBe(false)
  })

  it('loads gtag.js with the GA4 id when both destinations exist', () => {
    expect(googleTagLoaderId('G-TF0BEJTZDT', 'AW-18582913034')).toBe('G-TF0BEJTZDT')
    expect(googleTagLoaderId('', 'AW-18582913034')).toBe('AW-18582913034')
    expect(googleTagLoaderId('', '')).toBe('')
  })

  it('boots consent denied, then configs GA4 and Ads on the same tag', () => {
    const script = buildGoogleTagBootScript('G-TF0BEJTZDT', 'AW-18582913034')
    expect(script).toContain("gtag('consent','default'")
    expect(script).toContain("gtag('config',\"G-TF0BEJTZDT\",{send_page_view:false})")
    expect(script).toContain("gtag('config',\"AW-18582913034\")")
    expect(script.indexOf("gtag('consent','default'")).toBeLessThan(script.indexOf("gtag('config'"))
  })
})
