<script setup lang="ts">
import { buildGoogleTagBootScript, googleTagLoaderId } from '~/utils/googleTag'
import { robotsForPath } from '~/utils/seo'

const route = useRoute()
const runtimeConfig = useRuntimeConfig()
const gaId = String(runtimeConfig.public.googleAnalyticsId || '').trim()
const adsId = String(runtimeConfig.public.googleAdsConversionId || '').trim()
const loaderId = googleTagLoaderId(gaId, adsId)

useHead(() => {
  const robots = robotsForPath(route.path)
  const track = Boolean(loaderId) && !route.path.startsWith('/admin')
  const bootScript = track ? buildGoogleTagBootScript(gaId, adsId) : ''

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
            innerHTML: bootScript,
          },
          {
            key: 'stw-ga-src',
            tagPosition: 'head' as const,
            tagPriority: 'low' as const,
            src: `https://www.googletagmanager.com/gtag/js?id=${encodeURIComponent(loaderId)}`,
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
