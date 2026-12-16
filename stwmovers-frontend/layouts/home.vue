<script setup lang="ts">
import '~/assets/styles/css/home.css'
import '~/assets/styles/css/marketing-interactions.css'

useLocalBusinessSchema()

useHead({
  link: [{
    rel: 'preload',
    href: '/fonts/instrument-serif-latin-400.woff2',
    as: 'font',
    type: 'font/woff2',
    crossorigin: '',
  }],
})
</script>

<template>
  <div class="site-root site-root--home">
    <AppNavbar />
    <main id="main-content" class="layout-main layout-main--home" role="main">
      <slot />
    </main>
    <HomeFooter />
    <MobileBottomNav />
    <WhatsappFloatingButton />
    <AppToast />
    <CustomerSignInModal />
  </div>
</template>
