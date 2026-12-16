import { shortestRouteMetrics } from '~/utils/directions'
import type { RouteEndpoint } from '~/utils/routeEndpoint'
import { isBroadBookingPlace } from '~/utils/bookingPlace'

type PlaceResult = { label: string; lat: number; lng: number; city?: string | null; placeId?: string; broadArea?: boolean }

export type AutocompleteHandle = {
  triggerSuggestions: () => void
}

export type DrivingRouteResult = {
  distanceKm: number
  durationMinutes: number
}

const READY_CALLBACK = '__stwmoversGoogleMapsReady'

type GooglePlace = {
  types?: string[]
  formatted_address?: string
  geometry?: { location?: { lat: () => number; lng: () => number } }
  address_components?: Array<{ long_name: string; types: string[] }>
  name?: string
  place_id?: string
}

type GoogleAutocomplete = {
  addListener: (event: 'place_changed', callback: () => void) => void
  getPlace: () => GooglePlace
}

type GoogleMapsNamespace = {
  maps: {
    importLibrary?: (name: string) => Promise<unknown>
    places: {
      Autocomplete: new (
        input: HTMLInputElement,
        options: {
          componentRestrictions?: { country: string }
          fields?: string[]
          types?: string[]
        },
      ) => GoogleAutocomplete
    }
    DirectionsService: new () => { route: (...args: unknown[]) => void }
    DirectionsStatus: { OK: string }
    TravelMode: { DRIVING: string }
  }
}

function getGoogleMaps(): GoogleMapsNamespace {
  const google = (window as Window & { google?: GoogleMapsNamespace }).google
  if (!google) throw new Error('Google Maps is not loaded')
  return google
}

/** Shared so the Maps script is only ever appended once per page load. */
let scriptLoad: Promise<void> | null = null
const authFailureListeners = new Set<() => void>()

function placesAvailable() {
  const g = (window as Window & { google?: { maps?: { places?: unknown } } }).google
  return Boolean(g?.maps?.places)
}

const MAPS_UNAVAILABLE = 'Google Maps could not be loaded. Check the API key and your connection.'

/**
 * Direct script load with `loading=async`, then `importLibrary('places')`.
 * Google's loader can invoke the callback before the Places library exists;
 * constructing `Autocomplete` at that point throws. `importLibrary` is the
 * supported way to wait for it:
 * https://developers.google.com/maps/documentation/javascript/load-maps-js-api
 * Same failure is reported when the script is injected dynamically:
 * https://stackoverflow.com/questions/79687362/googles-direct-dynamic-script-loading-no-longer-works-for-googles-new-auto-comp
 */
function loadMapsScript(key: string): Promise<void> {
  if (scriptLoad) return scriptLoad
  scriptLoad = new Promise<void>((resolve, reject) => {
    const w = window as unknown as Record<string, unknown>
    w.gm_authFailure = () => {
      for (const listener of authFailureListeners) listener()
      reject(new Error(MAPS_UNAVAILABLE))
    }
    w[READY_CALLBACK] = () => {
      Reflect.deleteProperty(w, READY_CALLBACK)
      const maps = getGoogleMaps().maps
      const imported = maps.importLibrary?.('places')
      if (!imported) {
        reject(new Error(MAPS_UNAVAILABLE))
        return
      }
      imported.then(() => resolve()).catch((err: unknown) => reject(err))
    }
    const s = document.createElement('script')
    s.src =
      'https://maps.googleapis.com/maps/api/js' +
      `?key=${encodeURIComponent(key)}&libraries=places&loading=async&callback=${READY_CALLBACK}&v=weekly`
    s.async = true
    s.onerror = () => reject(new Error('Google Maps failed to load'))
    document.head.appendChild(s)
  }).catch((err: unknown) => {
    scriptLoad = null
    throw err
  })
  return scriptLoad
}

export function extractCityName(place: {
  address_components?: Array<{ long_name: string; types: string[] }>
  name?: string
}) {
  const components = place.address_components ?? []
  const locality = components.find((c) => c.types.includes('locality'))
  if (locality) return locality.long_name
  const admin2 = components.find((c) => c.types.includes('administrative_area_level_2'))
  if (admin2) return admin2.long_name
  return place.name ?? null
}

function estimateDurationMinutes(km: number): number {
  return Math.max(5, Math.round(km * 1.5))
}

function endpointForDirections(point: RouteEndpoint) {
  if (point.placeId) return { placeId: point.placeId }
  if (point.label?.trim()) return point.label.trim()
  return { lat: point.lat, lng: point.lng }
}

let directionsService: { route: (...args: unknown[]) => void } | null = null

export function useGoogleMaps() {
  const config = useRuntimeConfig()
  const ready = ref(false)
  const error = ref<string | null>(null)
  let authListener: (() => void) | null = null

  onScopeDispose(() => {
    if (authListener) authFailureListeners.delete(authListener)
  })

  const load = async () => {
    const key = config.public.googleMapsApiKey as string
    if (!key) {
      error.value = 'NUXT_PUBLIC_GOOGLE_MAPS_API_KEY is missing. Add it to .env'
      return
    }
    if (import.meta.server) return
    if (placesAvailable() && typeof getGoogleMaps().maps.places.Autocomplete === 'function') {
      ready.value = true
      return
    }
    if (!authListener) {
      authListener = () => {
        ready.value = false
        error.value = MAPS_UNAVAILABLE
      }
      authFailureListeners.add(authListener)
    }
    try {
      await loadMapsScript(key)
      if (!placesAvailable() || typeof getGoogleMaps().maps.places.Autocomplete !== 'function') {
        error.value = MAPS_UNAVAILABLE
        return
      }
      error.value = null
      ready.value = true
    } catch {
      error.value = MAPS_UNAVAILABLE
    }
  }

  const autocomplete = (
    input: HTMLInputElement,
    onPick: (p: PlaceResult) => void,
  ): AutocompleteHandle | null => {
    if (!ready.value) return null

    const g = getGoogleMaps()
    const ac = new g.maps.places.Autocomplete(input, {
      componentRestrictions: { country: 'es' },
      fields: ['formatted_address', 'geometry', 'address_components', 'name', 'place_id', 'types'],
    })
    ac.addListener('place_changed', () => {
      const place = ac.getPlace()
      const loc = place.geometry?.location
      if (!loc || !place.formatted_address) return
      onPick({
        label: place.formatted_address,
        lat: loc.lat(),
        lng: loc.lng(),
        city: extractCityName(place),
        placeId: place.place_id ?? undefined,
        broadArea: isBroadBookingPlace(place),
      })
    })

    const triggerSuggestions = () => {
      if (!input.value.trim()) return
      input.focus()
      input.dispatchEvent(new Event('input', { bubbles: true }))
      window.setTimeout(() => {
        input.dispatchEvent(
          new KeyboardEvent('keydown', { key: 'ArrowDown', bubbles: true, cancelable: true }),
        )
      }, 50)
    }

    return { triggerSuggestions }
  }

  const cityAutocomplete = (input: HTMLInputElement, onPick: (city: string) => void) => {
    if (!ready.value) return

    const g = getGoogleMaps()
    const ac = new g.maps.places.Autocomplete(input, {
      types: ['(cities)'],
      componentRestrictions: { country: 'es' },
      fields: ['address_components', 'name'],
    })
    ac.addListener('place_changed', () => {
      const place = ac.getPlace()
      const city = extractCityName(place)
      if (!city) return
      input.value = city
      onPick(city)
    })
  }

  const drivingRoute = (origin: RouteEndpoint, destination: RouteEndpoint): Promise<DrivingRouteResult> => {

    const g = getGoogleMaps()
    if (!directionsService) {
      directionsService = new g.maps.DirectionsService()
    }
    return new Promise((resolve, reject) => {
      directionsService!.route(
        {
          origin: endpointForDirections(origin),
          destination: endpointForDirections(destination),
          travelMode: g.maps.TravelMode.DRIVING,
          provideRouteAlternatives: true,
        },
        (
          result: { routes?: Array<{ legs?: Array<{ distance?: { value: number }; duration?: { value: number } }> }> },
          status: string,
        ) => {
          if (status !== g.maps.DirectionsStatus.OK) {
            reject(new Error(`Directions request failed: ${status}`))
            return
          }
          const metrics = shortestRouteMetrics(result?.routes ?? [])
          if (!metrics) {
            reject(new Error('Directions response missing route leg'))
            return
          }
          resolve({
            distanceKm: metrics.distanceKm,
            durationMinutes: metrics.durationMinutes,
          })
        },
      )
    })
  }

  /** Driving distance via Directions API; falls back to straight-line if unavailable. */
  const resolveDrivingRoute = async (
    origin: RouteEndpoint,
    destination: RouteEndpoint,
  ): Promise<DrivingRouteResult> => {
    const { distanceKm } = await import('~/utils/geo')
    const fallback = () => {
      const km = distanceKm(origin, destination)
      return { distanceKm: km, durationMinutes: estimateDurationMinutes(km) }
    }
    if (!ready.value) return fallback()
    try {
      return await drivingRoute(origin, destination)
    } catch {
      return fallback()
    }
  }

  return { ready, error, load, autocomplete, cityAutocomplete, drivingRoute, resolveDrivingRoute }
}

