<script setup lang="ts">
import { isGaMeasurementId, robotsForPath } from '~/utils/seo'

const route = useRoute()
const gaId = String(useRuntimeConfig().public.googleAnalyticsId || '').trim()
const gaReady = isGaMeasurementId(gaId)

useHead(() => {
  const robots = robotsForPath(route.path)
  const track = gaReady && !route.path.startsWith('/admin')
  const head: {
    meta?: { name: string; content: string }[]
    link?: { rel: string; href: string }[]
    script?: Record<string, unknown>[]
  } = {}

  if (robots.startsWith('noindex')) {
    head.meta = [{ name: 'robots', content: robots }]
  }

  // Advanced Consent Mode: the tag has to be in the first HTML response.
  // Consent default is denied, and it is set before config. Storage stays off
  // until Accept. https://support.google.com/analytics/answer/14009635
  if (track) {
    head.link = [{ rel: 'preconnect', href: 'https://www.googletagmanager.com' }]
    head.script = [
      {
        key: 'stw-ga-boot',
        tagPosition: 'head',
        tagPriority: 'critical',
        innerHTML: `window.dataLayer=window.dataLayer||[];window.gtag=window.gtag||function(){window.dataLayer.push(arguments);};if(!window.__stwGaBooted){window.__stwGaBooted=true;gtag('consent','default',{analytics_storage:'denied',ad_storage:'denied',ad_user_data:'denied',ad_personalization:'denied'});gtag('js',new Date());gtag('config',${JSON.stringify(gaId)},{send_page_view:false});}`,
      },
      {
        key: 'stw-ga-src',
        tagPosition: 'head',
        tagPriority: 'low',
        src: `https://www.googletagmanager.com/gtag/js?id=${encodeURIComponent(gaId)}`,
        defer: true,
      },
    ]
  }

  return head
})
</script>

<template>
  <NuxtLayout>
    <NuxtPage />
  </NuxtLayout>
  <ClientOnly>
    <WhatsappLeadDialog />
    <MeasurementConsentBanner />
  </ClientOnly>
</template>
