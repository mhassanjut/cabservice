import { isGaMeasurementId } from '~/utils/seo'
import { getCampaignAttribution, getMeasurementConsent } from '~/utils/measurementConsent'

declare global {
  interface Window {
    dataLayer?: unknown[]
    gtag?: (...args: unknown[]) => void
    clarity?: ((...args: unknown[]) => void) & { q?: unknown[] }
    __stwGaBooted?: boolean
  }
}

function shouldTrackPath(path: string): boolean {
  return !path.startsWith('/admin')
}

function injectAsyncScript(src: string) {
  if (document.querySelector(`script[src="${src}"]`)) return
  const script = document.createElement('script')
  script.async = true
  script.src = src
  const firstScript = document.getElementsByTagName('script')[0]
  firstScript?.parentNode?.insertBefore(script, firstScript)
}

function ensureGtag() {
  window.dataLayer = window.dataLayer || []
  window.gtag =
    window.gtag ||
    function gtagQueue(...args: unknown[]) {
      window.dataLayer!.push(args)
    }
}

function consentState(consent: 'granted' | 'denied') {
  return {
    analytics_storage: consent,
    ad_storage: consent,
    ad_user_data: consent,
    ad_personalization: consent,
  }
}

function pageViewFields(fullPath: string) {
  return {
    page_title: document.title,
    page_location: `${window.location.origin}${fullPath}`,
    page_path: fullPath,
  }
}

function loadMicrosoftClarity(projectId: string) {
  const w = window as Window & { clarity?: ((...args: unknown[]) => void) & { q?: unknown[] } }
  w.clarity =
    w.clarity ||
    function clarityQueue(...args: unknown[]) {
      ;(w.clarity!.q = w.clarity!.q || []).push(args)
    }

  injectAsyncScript(`https://www.clarity.ms/tag/${encodeURIComponent(projectId)}`)
}

export default defineNuxtPlugin({
  name: 'analytics',
  setup() {
    const config = useRuntimeConfig()
    const gaId = String(config.public.googleAnalyticsId || '').trim()
    const adsId = String(config.public.googleAdsConversionId || '').trim()
    const clarityId = String(config.public.microsoftClarityId || '').trim()
    const gaReady = isGaMeasurementId(gaId)

    if (!gaReady && !clarityId && !adsId) return

    const router = useRouter()
    let consented = getMeasurementConsent() === 'granted'
    let grantPushed = false
    let adsConfigured = false
    let clarityLoaded = false
    let trackedPath = ''

    const installGoogleTag = (fullPath: string) => {
      if (!gaReady || window.__stwGaBooted) return
      ensureGtag()
      window.gtag!('consent', 'default', consentState('denied'))
      injectAsyncScript(`https://www.googletagmanager.com/gtag/js?id=${encodeURIComponent(gaId)}`)
      window.gtag!('js', new Date())
      window.gtag!('config', gaId, { send_page_view: false, ...pageViewFields(fullPath) })
      window.__stwGaBooted = true
    }

    const applyGrant = () => {
      if (!consented || grantPushed || !window.gtag) return
      window.gtag('consent', 'update', consentState('granted'))
      grantPushed = true
    }

    const loadAdsTag = () => {
      if (!adsId || adsConfigured || !consented) return
      ensureGtag()
      if (!window.__stwGaBooted) {
        window.gtag!('js', new Date())
        injectAsyncScript(`https://www.googletagmanager.com/gtag/js?id=${encodeURIComponent(adsId)}`)
      }
      window.gtag!('config', adsId)
      adsConfigured = true
    }

    const loadClarity = () => {
      if (!clarityId || clarityLoaded || !consented) return
      loadMicrosoftClarity(clarityId)
      clarityLoaded = true
    }

    const track = (path: string, fullPath: string) => {
      if (!shouldTrackPath(path)) return
      installGoogleTag(fullPath)
      if (gaReady && !window.__stwGaBooted) return
      applyGrant()
      if (fullPath !== trackedPath) {
        window.gtag?.('event', 'page_view', pageViewFields(fullPath))
        trackedPath = fullPath
      }
      if (consented) {
        loadAdsTag()
        loadClarity()
        getCampaignAttribution()
      }
    }

    const scheduleTrack = (path: string, fullPath: string) => {
      nextTick(() => track(path, fullPath))
    }

    scheduleTrack(router.currentRoute.value.path, router.currentRoute.value.fullPath)

    window.addEventListener('stw:measurement-consent', ((event: CustomEvent<'granted' | 'denied'>) => {
      if (event.detail === 'granted') {
        const wasDenied = !consented
        consented = true
        const current = router.currentRoute.value
        if (wasDenied) trackedPath = ''
        track(current.path, current.fullPath)
      } else {
        consented = false
        grantPushed = false
        window.gtag?.('consent', 'update', consentState('denied'))
        window.location.reload()
      }
    }) as EventListener)

    router.afterEach((to) => {
      scheduleTrack(to.path, to.fullPath)
    })
  },
})
