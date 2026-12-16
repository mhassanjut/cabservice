<script setup lang="ts">
import { siteConfig } from '~/config/site'
import { buildWhatsappUrl } from '~/utils/whatsapp'

const HERO_SLIDE = {
  src: '/img/home/generated/hero-desktop-airport-arrival-v4.webp',
  mobileSrc: '/img/home/generated/hero-mobile-user-airport-v1.webp',
  width: 1672,
  height: 941,
} as const

useHead({
  link: [
    {
      rel: 'preload',
      as: 'image',
      href: HERO_SLIDE.src,
      type: 'image/webp',
      media: '(min-width: 768px)',
      fetchpriority: 'high',
    },
    {
      rel: 'preload',
      as: 'image',
      href: HERO_SLIDE.mobileSrc,
      type: 'image/webp',
      media: '(max-width: 767px)',
      fetchpriority: 'high',
    },
  ],
})

const whatsappHref = buildWhatsappUrl({
  phone: siteConfig.whatsappNumber,
  text: 'Hello STW Movers, I want a private taxi, cab, or chauffeur quote in Barcelona.',
})

const heroIntents = [
  { icon: 'fa-solid fa-plane', label: 'Airport transfer', href: '/services/barcelona-airport-transfer' },
  { icon: 'fa-regular fa-building', label: 'Taxi alternative', href: '/barcelona-taxi-alternative' },
  { icon: 'fa-solid fa-crown', label: 'Cab service', href: '/services/cab-service-barcelona' },
  { icon: 'fa-solid fa-shield-halved', label: 'Private driver', href: '/services/private-driver-barcelona' },
] as const
</script>

<template>
  <header class="home-hero">
    <div class="home-hero__media" aria-hidden="true">
      <div class="home-hero__slider">
        <div class="home-hero__slide">
          <picture>
            <source media="(max-width: 767px)" :srcset="HERO_SLIDE.mobileSrc" type="image/webp">
            <img
              :src="HERO_SLIDE.src"
              alt=""
              :width="HERO_SLIDE.width"
              :height="HERO_SLIDE.height"
              class="home-hero__image home-hero__image--desktop"
              fetchpriority="high"
              decoding="async"
              draggable="false"
            >
          </picture>
        </div>
      </div>
      <div class="home-hero__overlay" aria-hidden="true" />
      <div class="home-hero__copy-scrim" aria-hidden="true" />
    </div>
    <div class="home-hero__content">
      <div class="container container--wide home-hero__content-inner">
        <p class="home-hero__eyebrow">Barcelona chauffeur, taxi & cab alternative</p>
        <h1 class="home-hero__title">
          Barcelona Airport Transfers.
          <span>Private Chauffeur.</span>
        </h1>
        <p class="home-hero__lead">
          Pre-book a polished private driver for BCN arrivals, hotels, cruise port pickups, and business trips.
        </p>
        <div class="home-hero__actions">
          <a class="home-hero__cta home-hero__cta--gold" href="#booking-section">
            Get Private Quote
          </a>
          <a class="home-hero__cta home-hero__cta--glass" :href="whatsappHref" target="_blank" rel="noopener noreferrer">
            WhatsApp Trip Details
          </a>
        </div>
        <ul class="home-hero__intent" aria-label="Popular transfer searches">
          <li v-for="intent in heroIntents" :key="intent.label">
            <NuxtLink :to="intent.href">
              <i :class="intent.icon" aria-hidden="true" />
              <span>{{ intent.label }}</span>
            </NuxtLink>
          </li>
        </ul>
        <a class="home-hero__scroll" href="#booking-section" aria-label="Scroll to quote form">
          <i class="fa-solid fa-arrow-down" aria-hidden="true" />
        </a>
      </div>
    </div>
    <aside class="home-hero__note" aria-hidden="true">
      <span>More than</span>
      <strong>A transfer.</strong>
      <strong>A better journey.</strong>
    </aside>
    <div class="home-hero__booking">
      <div class="container container--wide">
        <BookingForm variant="bar" />
      </div>
    </div>
  </header>
</template>
