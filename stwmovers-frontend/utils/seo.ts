import { seoDefaults } from '~/config/seo'
import { isPaidCampaignPath } from '~/config/seoPagePolicy'

const NOINDEX_PATH_PREFIXES = [
  '/admin',
  '/booking',
  '/bookings',
  '/cars',
  '/confirm',
  '/dashboard',
  '/driver',
  '/guest',
  '/login',
  '/payment',
]

export function absoluteUrl(pathOrUrl: string, siteUrl: string) {
  if (/^https?:\/\//i.test(pathOrUrl)) return pathOrUrl
  return `${siteUrl.replace(/\/$/, '')}/${pathOrUrl.replace(/^\//, '')}`
}

export function robotsForPath(path?: string) {
  if (!path) return 'index,follow'
  return isPaidCampaignPath(path) || NOINDEX_PATH_PREFIXES.some((prefix) => path === prefix || path.startsWith(`${prefix}/`))
    ? 'noindex,follow'
    : 'index,follow'
}

export function pageTitle(title?: string) {
  return title ? `${title}` : seoDefaults.defaultTitle
}

/** Final document title. Skips a second brand suffix when the title already names STW Movers. */
export function documentTitle(title?: string | null) {
  const value = title?.trim()
  if (!value) return undefined
  if (value.toLowerCase().includes(seoDefaults.brandName.toLowerCase())) return value
  return `${value} | ${seoDefaults.brandName}`
}

/** GA4 measurement IDs are `G-` plus letters or digits. Google's IDs are uppercase; some properties use lowercase. */
export function isGaMeasurementId(value: string) {
  return /^G-[A-Za-z0-9]+$/.test(value.trim())
}

export function pageDescription(description?: string) {
  return description || seoDefaults.defaultDescription
}
