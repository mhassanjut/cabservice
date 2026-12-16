<script setup lang="ts">
import { isGaMeasurementId, robotsForPath } from '~/utils/seo'

const route = useRoute()
const gaId = String(useRuntimeConfig().public.googleAnalyticsId || '').trim()
const gaReady = isGaMeasurementId(gaId)

useHead(() => {
  const robots = robotsForPath(route.path)
  const track = gaReady && !route.path.startsWith('/admin')

  // Advanced Consent Mode: the tag has to be in the first HTML response.
  // Consent default is denied, and it is set before config. Storage stays off
  // until Accept. https://support.google.com/analytics/answer/14009635
  return {
    meta: robots.startsWith('noindex') ? [{ name: 'robots', content: robots }] : [],
    link: track ? [{ rel: 'preconnect' as const, href: 'https://www.googletagmanager.com' }] : [],
    script: track
      ? [
          {
            key: 'stw-ga-boot',
            tagPosition: 'head' as const,
            tagPriority: 'critical' as const,
            innerHTML: `window.dataLayer=window.dataLayer||[];window.gtag=window.gtag||function(){window.dataLayer.push(arguments);};if(!window.__stwGaBooted){window.__stwGaBooted=true;gtag('consent','default',{analytics_storage:'denied',ad_storage:'denied',ad_user_data:'denied',ad_personalization:'denied'});gtag('js',new Date());gtag('config',${JSON.stringify(gaId)},{send_page_view:false});}`,
          },
          {
            key: 'stw-ga-src',
            tagPosition: 'head' as const,
            tagPriority: 'low' as const,
            src: `https://www.googletagmanager.com/gtag/js?id=${encodeURIComponent(gaId)}`,
            defer: true,
          },
        ]
      : [],
  }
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
