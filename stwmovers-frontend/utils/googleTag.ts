import { isGaMeasurementId } from './seo'

/** Google Ads conversion IDs are `AW-` plus digits. */
export function isGoogleAdsId(value: string) {
  return /^AW-\d+$/.test(value.trim())
}

export function googleTagLoaderId(gaId: string, adsId: string) {
  if (isGaMeasurementId(gaId)) return gaId.trim()
  if (isGoogleAdsId(adsId)) return adsId.trim()
  return ''
}

/**
 * First-HTML Google tag boot. Consent defaults to denied before any config.
 * One gtag.js load can send to both GA4 and Google Ads.
 */
export function buildGoogleTagBootScript(gaId: string, adsId: string) {
  const gaReady = isGaMeasurementId(gaId)
  const adsReady = isGoogleAdsId(adsId)
  if (!gaReady && !adsReady) return ''

  const configs = [
    gaReady ? `gtag('config',${JSON.stringify(gaId.trim())},{send_page_view:false});` : '',
    adsReady ? `gtag('config',${JSON.stringify(adsId.trim())});window.__stwAdsBooted=true;` : '',
  ].join('')

  return `window.dataLayer=window.dataLayer||[];window.gtag=window.gtag||function(){window.dataLayer.push(arguments);};if(!window.__stwGaBooted){window.__stwGaBooted=true;gtag('consent','default',{analytics_storage:'denied',ad_storage:'denied',ad_user_data:'denied',ad_personalization:'denied'});gtag('js',new Date());${configs}}`
}
