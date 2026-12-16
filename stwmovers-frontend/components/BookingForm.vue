<script setup lang="ts">
import { EDIT_JOURNEY_FLAG, routes } from '~/constants/routes'
import { PASSENGER_CAPACITY_CHOICES, passengerCapacityLabel } from '~/constants/passengers'
import { formatDistanceKm } from '~/utils/geo'
import { routeEndpoint } from '~/utils/routeEndpoint'
import { resolvePickupCity } from '~/utils/cities'
import { normalizeCarFilters } from '~/utils/carFilters'
import { areSameBookingPlaces, isPastPickupDate, isPastPickupTimeToday, minPickupDateValue, minPickupTimeValue } from '~/utils/bookingValidation'
import { trackMarketingEvent } from '~/utils/marketingEvents'
import { ridesService } from '~/services/api/rides.service'
import type { BookingDraft } from '~/types/booking'

const props = withDefaults(
  defineProps<{
    variant?: 'card' | 'bar'
    heading?: string
    headingTag?: 'h2' | 'h3'
  }>(),
  { variant: 'card', heading: 'Get your transfer quote', headingTag: 'h3' },
)

const booking = useBookingStore()
const toast = useToastStore()
const router = useRouter()
const route = useRoute()
const maps = useGoogleMaps()
const config = useRuntimeConfig()

/**
 * Trip details are kept here instead of in the store so every visit to this page starts
 * blank, even though the store still restores an in-progress booking from localStorage.
 * The store is written on submit, when the booking funnel actually begins.
 */
const form = reactive<BookingDraft>({
  pickupLocation: '',
  dropoffLocation: '',
  pickupDate: '',
  pickupTime: '',
})

const loading = ref(false)
const vehicleSearchFailed = ref(false)
const destinationTooBroad = ref(false)
const routeSyncId = ref(0)
const showPickupModal = ref(false)
const pickupRef = ref<HTMLInputElement | null>(null)
const dropoffRef = ref<HTMLInputElement | null>(null)
const dateRef = ref<HTMLInputElement | null>(null)
const timeRef = ref<HTMLInputElement | null>(null)

const openPicker = (input: HTMLInputElement | null) => {
  if (!input) return
  input.focus()
  if (typeof input.showPicker === 'function') {
    try {
      input.showPicker()
    } catch {
      /* Browser may block showPicker without a direct user gesture */
    }
  }
}
const passengerCount = computed({
  get: () => form.passengerCount ?? '',
  set: (value: number | string) => {
    form.passengerCount = value === '' ? undefined : Number(value)
  },
})

const touched = reactive({ pickupLocation: false, dropoffLocation: false, pickupDate: false, pickupTime: false })

const minPickupDate = computed(() => minPickupDateValue())
const minPickupTime = computed(() => minPickupTimeValue(form.pickupDate))

const errors = computed(() => {
  const e: Record<string, string> = {}
  if (!form.pickupLocation) e.pickupLocation = 'Pickup is required.'
  else if (!form.pickup?.lat) e.pickupLocation = 'Select a place from suggestions.'
  if (!form.dropoffLocation) e.dropoffLocation = 'Drop-off is required.'
  else if (destinationTooBroad.value) e.dropoffLocation = 'Choose a destination town, hotel or street address, rather than a region or country.'
  else if (!form.dropoff?.lat) e.dropoffLocation = 'Select a place from suggestions.'
  else if (areSameBookingPlaces(form.pickup, form.dropoff)) {
    e.dropoffLocation = 'Pickup and destination cannot be the same.'
  }
  if (!form.pickupDate) e.pickupDate = 'Date is required.'
  else if (isPastPickupDate(form.pickupDate)) e.pickupDate = 'Travel date cannot be in the past.'
  if (!form.pickupTime) e.pickupTime = 'Time is required.'
  else if (isPastPickupTimeToday(form.pickupDate, form.pickupTime)) {
    e.pickupTime = 'Pickup time cannot be in the past.'
  }
  return e
})

const applyPickup = (p: { label: string; lat: number; lng: number; city?: string | null; placeId?: string }) => {
  const resolved = resolvePickupCity(p.city, p.lat, p.lng)
  if (!resolved) {
    showPickupModal.value = true
    form.pickupLocation = ''
    form.pickup = undefined
    form.pickupCity = undefined
    return
  }
  form.pickupLocation = p.label
  form.pickup = routeEndpoint({ lat: p.lat, lng: p.lng }, p.label, p.placeId)
  form.pickupCity = resolved
  syncDistance()
}

const mapsAttached = ref(false)
/** True while Places is warming after focus (in-field pending, never full-page). */
const mapsWarming = ref(false)
const mapsNoticeVisible = ref(false)
let mapsInitPromise: Promise<void> | null = null

const placesPending = computed(
  () =>
    Boolean(config.public.googleMapsApiKey) &&
    mapsWarming.value &&
    !maps.ready.value &&
    !maps.error.value,
)

const showMapsUnavailable = computed(
  () => mapsNoticeVisible.value && Boolean(maps.error.value || !config.public.googleMapsApiKey),
)

const attachAutocomplete = () => {
  if (mapsAttached.value || !maps.ready.value) return
  if (pickupRef.value) {
    maps.autocomplete(pickupRef.value, (p) => applyPickup(p))
  }
  if (dropoffRef.value) {
    maps.autocomplete(dropoffRef.value, (p) => {
      destinationTooBroad.value = Boolean(p.broadArea)
      form.dropoffLocation = p.label
      form.dropoff = routeEndpoint({ lat: p.lat, lng: p.lng }, p.label, p.placeId)
      form.destinationCity = p.city ?? undefined
      syncDistance()
    })
  }
  mapsAttached.value = true
}

/** Defer Maps off the critical path; still warm before most users type. */
const ensureMapsReady = () => {
  if (!config.public.googleMapsApiKey) return mapsInitPromise
  if (mapsInitPromise) return mapsInitPromise
  mapsInitPromise = (async () => {
    await maps.load()
    attachAutocomplete()
  })()
  return mapsInitPromise
}

/** Start Maps on first interaction; show field-level pending until Places is ready. */
const onPlaceFocus = () => {
  mapsNoticeVisible.value = true
  if (!config.public.googleMapsApiKey || maps.ready.value || maps.error.value) return
  mapsWarming.value = true
  void Promise.resolve(ensureMapsReady()).finally(() => {
    mapsWarming.value = !maps.ready.value
  })
}

watch(
  () => maps.ready.value,
  (ready: boolean) => {
    if (ready) mapsWarming.value = false
  },
)

onMounted(() => {
  // Returning via "Edit Journey" is the only case where the saved trip belongs in the form.
  if (route.query.edit === EDIT_JOURNEY_FLAG) Object.assign(form, booking.draft)
})

const syncDistance = async () => {
  if (!form.pickup || !form.dropoff) {
    form.distanceKm = undefined
    form.durationMinutes = undefined
    return
  }
  if (areSameBookingPlaces(form.pickup, form.dropoff)) {
    form.distanceKm = undefined
    form.durationMinutes = undefined
    return
  }
  const syncId = ++routeSyncId.value
  const route = await maps.resolveDrivingRoute(
    routeEndpoint(form.pickup, form.pickupLocation, form.pickup.placeId),
    routeEndpoint(form.dropoff, form.dropoffLocation, form.dropoff.placeId),
  )
  if (syncId !== routeSyncId.value) return
  form.distanceKm = route.distanceKm
  form.durationMinutes = route.durationMinutes
}

const barDateLabel = computed(() => {
  if (!form.pickupDate) return 'Select Date'
  const d = new Date(`${form.pickupDate}T00:00:00`)
  return d.toLocaleDateString('en-US', { month: 'short', day: 'numeric', year: 'numeric' })
})

const barTimeLabel = computed(() => {
  if (!form.pickupTime) return 'Select Time'
  const [hours, minutes] = form.pickupTime.split(':')
  if (!hours || !minutes) return form.pickupTime
  const hour = Number.parseInt(hours, 10)
  const suffix = hour >= 12 ? 'PM' : 'AM'
  const hour12 = hour % 12 || 12
  return `${String(hour12).padStart(2, '0')}:${minutes} ${suffix}`
})

const onPickupModalChoose = () => {
  showPickupModal.value = false
  nextTick(() => pickupRef.value?.focus())
}

const onSubmit = async () => {
  if (loading.value) return
  vehicleSearchFailed.value = false
  mapsNoticeVisible.value = true
  Object.assign(touched, { pickupLocation: true, dropoffLocation: true, pickupDate: true, pickupTime: true })
  const e = errors.value
  const firstError = e.pickupLocation || e.dropoffLocation || e.pickupDate || e.pickupTime
  if (firstError) {
    // The bar layout has no room for the inline messages the card variant shows.
    if (props.variant === 'bar') {
      toast.show(firstError, 'error')
    }
    await nextTick()
    const field = e.pickupLocation ? pickupRef : e.dropoffLocation ? dropoffRef : e.pickupDate ? dateRef : timeRef
    field.value?.focus()
    return
  }
  loading.value = true
  try {
    await syncDistance()
  } catch {
    loading.value = false
    toast.show('Could not calculate route distance. Please retry.', 'error')
    return
  }
  if (!form.distanceKm) {
    loading.value = false
    if (props.variant === 'bar') {
      toast.show('Pickup and destination cannot be the same.', 'error')
    }
    return
  }
  const resolvedPickup = resolvePickupCity(form.pickupCity, form.pickup?.lat, form.pickup?.lng)
  if (!resolvedPickup) {
    loading.value = false
    showPickupModal.value = true
    return
  }
  form.pickupCity = resolvedPickup
  if (!form.destinationCity) {
    loading.value = false
    toast.show('Select drop-off from suggestions so we can detect the destination city.', 'error')
    return
  }
  try {
    booking.beginNewTrip({ ...form })
    const res = await ridesService.carsWithFare({
      pickupLat: form.pickup!.lat,
      pickupLng: form.pickup!.lng,
      dropoffLat: form.dropoff!.lat,
      dropoffLng: form.dropoff!.lng,
      distanceKm: form.distanceKm,
      pickupCity: resolvedPickup,
      destinationCity: form.destinationCity,
      filters: normalizeCarFilters(booking.filters),
      page: 0,
      size: 50,
    })
    booking.setCars(res.content)
    booking.persistToStorage()
    trackMarketingEvent('quote_funnel_started', {
      form_variant: props.variant,
      source_path: route.fullPath,
      pickup_city: resolvedPickup,
      destination_city: form.destinationCity,
      distance_km: form.distanceKm,
      passenger_count: form.passengerCount,
      vehicle_results: res.content.length,
    })
    await router.push(routes.cars)
  } catch {
    vehicleSearchFailed.value = true
  } finally {
    loading.value = false
  }
}
</script>

<template>
  <form
    id="booking-section"
    class="booking-form"
    :class="props.variant === 'bar' ? 'booking-form--bar' : 'card card--elevated'"
    @submit.prevent="onSubmit"
  >
    <VehicleSearchError v-if="vehicleSearchFailed" :busy="loading" @retry="onSubmit" />
    <PickupValidationModal
      :show="showPickupModal"
      @close="showPickupModal = false"
      @choose-pickup="onPickupModalChoose"
    />
    <template v-if="props.variant === 'bar'">
      <p v-if="showMapsUnavailable" class="booking-form__bar-notice env-warn" role="status">
        Place suggestions are unavailable right now. Continue by WhatsApp or contact our team for help.
      </p>
      <div class="booking-form__bar-grid">
        <div class="booking-form__field" :class="{ 'booking-form__field--maps-pending': placesPending }">
          <span class="booking-form__bar-icon" aria-hidden="true"><i class="fa-solid fa-location-dot" /></span>
          <span class="booking-form__bar-copy">
            <label class="booking-form__bar-label" for="pickup">
              Pickup
              <span v-if="placesPending" class="booking-form__maps-hint">Loading places…</span>
            </label>
            <input
              id="pickup"
              ref="pickupRef"
              v-model="form.pickupLocation"
              class="booking-form__bar-input"
              placeholder="Select Pickup"
              required
              autocomplete="off"
              :aria-busy="placesPending || undefined"
              @blur="touched.pickupLocation = true"
              @focus="onPlaceFocus"
            >
          </span>
        </div>
        <div class="booking-form__field" :class="{ 'booking-form__field--maps-pending': placesPending }">
          <span class="booking-form__bar-icon" aria-hidden="true"><i class="fa-solid fa-flag-checkered" /></span>
          <span class="booking-form__bar-copy">
            <label class="booking-form__bar-label" for="dropoff">
              Destination
              <span v-if="placesPending" class="booking-form__maps-hint">Loading places…</span>
            </label>
            <input
              id="dropoff"
              ref="dropoffRef"
              v-model="form.dropoffLocation"
              class="booking-form__bar-input"
              placeholder="Select Destination"
              required
              autocomplete="off"
              :aria-busy="placesPending || undefined"
              @blur="touched.dropoffLocation = true"
              @focus="onPlaceFocus"
            >
          </span>
        </div>
        <div class="booking-form__field">
          <span class="booking-form__bar-icon" aria-hidden="true"><i class="fa-regular fa-calendar-days" /></span>
          <span class="booking-form__bar-copy">
            <span id="date-label" class="booking-form__bar-label">Date</span>
            <div class="booking-form__bar-control">
              <span class="booking-form__bar-value">{{ barDateLabel }}</span>
              <input
                id="date"
                ref="dateRef"
                v-model="form.pickupDate"
                class="booking-form__bar-native"
                type="date"
                required
                :min="minPickupDate"
                aria-labelledby="date-label"
                @blur="touched.pickupDate = true"
                @click="openPicker(dateRef)"
              >
            </div>
          </span>
        </div>
        <div class="booking-form__field">
          <span class="booking-form__bar-icon" aria-hidden="true"><i class="fa-regular fa-clock" /></span>
          <span class="booking-form__bar-copy">
            <span id="time-label" class="booking-form__bar-label">Time</span>
            <div class="booking-form__bar-control">
              <span class="booking-form__bar-value">{{ barTimeLabel }}</span>
              <input
                id="time"
                ref="timeRef"
                v-model="form.pickupTime"
                class="booking-form__bar-native"
                type="time"
                required
                :min="minPickupTime"
                aria-labelledby="time-label"
                @blur="touched.pickupTime = true"
                @click="openPicker(timeRef)"
              >
            </div>
          </span>
        </div>
        <div class="booking-form__field booking-form__field--passengers">
          <span class="booking-form__bar-icon" aria-hidden="true"><i class="fa-regular fa-user" /></span>
          <span class="booking-form__bar-copy">
            <label class="booking-form__bar-label" for="passengers-bar">Passengers</label>
            <select
              id="passengers-bar"
              v-model="passengerCount"
              class="booking-form__bar-input booking-form__bar-select"
            >
              <option value="">Select passengers</option>
              <option v-for="n in PASSENGER_CAPACITY_CHOICES" :key="n" :value="n">
                {{ passengerCapacityLabel(n) }}
              </option>
            </select>
          </span>
        </div>
        <div class="booking-form__submit-wrap">
          <button class="booking-form__bar-submit" type="submit" :disabled="loading" :aria-busy="loading" aria-live="polite">
            <span>{{ loading ? 'Finding vehicles…' : 'View Vehicles & Prices' }}</span>
            <i class="fa-solid fa-arrow-right" aria-hidden="true" />
          </button>
        </div>
      </div>
    </template>
    <template v-else>
    <p v-if="showMapsUnavailable" class="env-warn" role="status">
      Place suggestions are unavailable right now. Continue by WhatsApp or contact our team for help.
    </p>
    <component :is="props.headingTag" class="font-serif">{{ props.heading }}</component>
    <div class="grid cols-2">
      <div class="field" :class="{ 'field--maps-pending': placesPending }">
        <label class="label" for="pickup-card">
          Pickup
          <span v-if="placesPending" class="booking-form__maps-hint">Loading places…</span>
        </label>
        <input
          id="pickup-card"
          ref="pickupRef"
          v-model="form.pickupLocation"
          class="input"
          placeholder="Select Pickup"
          required
          autocomplete="off"
          :aria-busy="placesPending || undefined"
          @blur="touched.pickupLocation = true"
          @focus="onPlaceFocus"
        >
        <p v-if="touched.pickupLocation && errors.pickupLocation" class="err">{{ errors.pickupLocation }}</p>
      </div>
      <div class="field" :class="{ 'field--maps-pending': placesPending }">
        <label class="label" for="dropoff-card">
          Destination
          <span v-if="placesPending" class="booking-form__maps-hint">Loading places…</span>
        </label>
        <input
          id="dropoff-card"
          ref="dropoffRef"
          v-model="form.dropoffLocation"
          class="input"
          placeholder="Select Destination"
          required
          autocomplete="off"
          :aria-busy="placesPending || undefined"
          @blur="touched.dropoffLocation = true"
          @focus="onPlaceFocus"
        >
        <p v-if="touched.dropoffLocation && errors.dropoffLocation" class="err">{{ errors.dropoffLocation }}</p>
      </div>
      <div class="field">
        <span id="date-label-card" class="label">Date</span>
        <label class="input-picker" aria-labelledby="date-label-card" @click="openPicker(dateRef)">
          <input
            id="date-card"
            ref="dateRef"
            v-model="form.pickupDate"
            class="input input--picker"
            type="date"
            required
            :min="minPickupDate"
            aria-labelledby="date-label-card"
            @blur="touched.pickupDate = true"
            @click="openPicker(dateRef)"
          >
          <i class="fa-regular fa-calendar input-picker__icon" aria-hidden="true" />
        </label>
        <p v-if="touched.pickupDate && errors.pickupDate" class="err">{{ errors.pickupDate }}</p>
      </div>
      <div class="field">
        <span id="time-label-card" class="label">Time</span>
        <label class="input-picker" aria-labelledby="time-label-card" @click="openPicker(timeRef)">
          <input
            id="time-card"
            ref="timeRef"
            v-model="form.pickupTime"
            class="input input--picker"
            type="time"
            required
            :min="minPickupTime"
            aria-labelledby="time-label-card"
            @blur="touched.pickupTime = true"
            @click="openPicker(timeRef)"
          >
          <i class="fa-regular fa-clock input-picker__icon" aria-hidden="true" />
        </label>
        <p v-if="touched.pickupTime && errors.pickupTime" class="err">{{ errors.pickupTime }}</p>
      </div>
      <div class="field">
        <label class="label" for="passengers-card">Passengers</label>
        <select
          id="passengers-card"
          v-model="passengerCount"
          class="input"
        >
          <option value="">Select passengers</option>
          <option v-for="count in PASSENGER_CAPACITY_CHOICES" :key="count" :value="count">
            {{ passengerCapacityLabel(count) }}
          </option>
        </select>
      </div>
    </div>
    <p v-if="form.distanceKm" class="help">Distance ≈ {{ formatDistanceKm(form.distanceKm) }}</p>
    <button class="btn btn--solid-gold" type="submit" :disabled="loading" :aria-busy="loading" aria-live="polite">
      {{ loading ? 'Finding vehicles…' : 'View Vehicles & Prices' }}
    </button>
    </template>
    <LoadingOverlay :show="loading" label="Finding premium vehicles…" />
  </form>
</template>

<style>
.booking-form__field--maps-pending .booking-form__bar-input,
.field--maps-pending .input {
  caret-color: var(--color-gold, #c9a227);
}

.booking-form--bar .booking-form__bar-notice {
  position: absolute;
  top: -1.25rem;
  left: 0;
  margin: 0;
  font-size: 0.75rem;
}

.booking-form--bar {
  position: relative;
  box-sizing: border-box;
  width: 100%;
  height: 113px;
  min-height: 113px;
  max-height: 113px;
  background: rgba(var(--theme-surface-rgb), 1);
  box-shadow: 0 20px 20px rgba(var(--theme-shadow-rgb), 0.1);
  border-radius: 0;
  padding: 32px;
  border: 0;
  overflow: visible;
}

.booking-form--bar .booking-form__bar-grid {
  display: flex;
  flex-direction: column;
  align-items: stretch;
  width: 100%;
  height: 100%;
}

@media (min-width: 1100px) {
  .booking-form--bar .booking-form__bar-grid {
    flex-direction: row;
    align-items: center;
  }
}

.booking-form--bar .booking-form__field {
  box-sizing: border-box;
  display: flex;
  flex-direction: row;
  align-items: center;
  justify-content: center;
  gap: 12px;
  min-width: 0;
  min-height: 35px;
  padding: 12px 0;
  border-bottom: 1px solid rgba(var(--theme-ink-rgb), 0.1);
}

.booking-form--bar .booking-form__bar-icon {
  display: inline-flex;
  flex: 0 0 1.25rem;
  align-items: center;
  justify-content: center;
  width: 1.25rem;
  height: 1.25rem;
  color: rgba(var(--theme-ink-rgb), 0.86);
  font-size: 1.05rem;
  line-height: 1;
}

.booking-form--bar .booking-form__bar-icon i {
  display: block;
  width: 1.15em;
  line-height: 1;
  text-align: center;
}

/* These glyphs sit high in the Font Awesome em box. Nudge them onto the shared center line. */
.booking-form--bar .fa-location-dot,
.booking-form--bar .fa-flag-checkered,
.booking-form--bar .fa-user {
  transform: translateY(1px);
}

.booking-form--bar .booking-form__bar-copy {
  display: grid;
  min-width: 0;
  gap: 4px;
  flex: 1 1 auto;
}

@media (min-width: 1100px) {
  .booking-form--bar .booking-form__field {
    flex: 1 0 0;
    padding: 0 24px 0 0;
    border-bottom: 0;
    border-right: 1px solid rgba(var(--theme-ink-rgb), 0.1);
  }

  .booking-form--bar .booking-form__field:first-child {
    padding-left: 0;
  }

  .booking-form--bar .booking-form__field--passengers {
    padding-right: 0;
    border-right: 0;
  }
}

.booking-form--bar .booking-form__bar-label {
  display: block;
  margin: 0;
  font-family: 'Inter', system-ui, sans-serif;
  font-size: 10px;
  font-weight: 600;
  line-height: normal;
  letter-spacing: 0;
  text-transform: uppercase;
  color: rgba(var(--theme-ink-rgb), 0.6);
}

.booking-form--bar .booking-form__bar-input,
.booking-form--bar .booking-form__bar-select {
  display: block;
  width: 100%;
  margin: 0;
  padding: 0;
  border: 0;
  border-radius: 0;
  background: transparent;
  box-shadow: none;
  outline: none;
  font-family: 'Inter', system-ui, sans-serif;
  font-size: 16px;
  font-weight: 500;
  line-height: 1.25;
  color: rgba(var(--theme-ink-rgb), 1);
  height: 1.25em;
  min-height: 0;
}

.booking-form--bar .booking-form__bar-input::placeholder {
  color: rgba(var(--theme-ink-rgb), 1);
  opacity: 1;
}

.booking-form--bar .booking-form__bar-input:focus,
.booking-form--bar .booking-form__bar-select:focus {
  outline: none;
  box-shadow: none;
}

.booking-form--bar .booking-form__bar-select {
  appearance: none;
  cursor: pointer;
  background-image: none;
  padding-right: 0;
}

.booking-form--bar .booking-form__bar-control {
  position: relative;
  display: flex;
  align-items: center;
  min-height: 1.25em;
  height: 1.25em;
}

.booking-form--bar .booking-form__bar-value {
  font-family: 'Inter', system-ui, sans-serif;
  font-size: 16px;
  font-weight: 500;
  line-height: normal;
  color: rgba(var(--theme-ink-rgb), 1);
  white-space: nowrap;
  overflow: hidden;
  text-overflow: ellipsis;
  pointer-events: none;
}

.booking-form--bar .booking-form__bar-native {
  position: absolute;
  inset: 0;
  width: 100%;
  height: 100%;
  margin: 0;
  padding: 0;
  border: 0;
  opacity: 0;
  cursor: pointer;
}

.booking-form--bar .booking-form__submit-wrap {
  display: flex;
  flex: 0 0 auto;
  align-items: center;
  justify-content: center;
  padding: 12px 0 0;
}

@media (min-width: 1100px) {
  .booking-form--bar .booking-form__submit-wrap {
    padding: 0;
    margin-left: 0;
  }
}

.booking-form--bar .booking-form__bar-submit {
  box-sizing: border-box;
  display: inline-flex;
  align-items: center;
  justify-content: center;
  width: auto;
  height: 49px;
  min-height: 49px;
  margin: 0;
  padding: 16px 32px;
  border: 0;
  border-radius: 100px;
  background: #d8b24c;
  color: #17130d;
  font-family: 'Inter', system-ui, sans-serif;
  font-size: 14px;
  font-weight: 600;
  line-height: normal;
  letter-spacing: 0;
  text-transform: uppercase;
  white-space: nowrap;
  cursor: pointer;
  gap: 0.55rem;
  transition:
    transform 0.2s ease,
    filter 0.2s ease,
    box-shadow 0.2s ease;
}

.booking-form--bar .booking-form__bar-submit i {
  display: block;
  line-height: 1;
  font-size: 0.85em;
}

.booking-form--bar .booking-form__bar-submit:not(:disabled):hover {
  filter: brightness(1.06);
  transform: translateY(-1px);
  box-shadow: 0 12px 24px rgba(var(--theme-shadow-rgb), 0.18);
}

.booking-form--bar .booking-form__bar-submit:disabled {
  opacity: 0.6;
  cursor: not-allowed;
}

/* ─── Responsive booking bar ─── */
/* Tablet / small-laptop: 2-column field grid so the bar isn't a tall stack */
@media (min-width: 768px) and (max-width: 1099px) {
  .booking-form--bar .booking-form__bar-grid {
    display: grid;
    grid-template-columns: 1fr 1fr;
    column-gap: 1.5rem;
    row-gap: 0;
    align-items: stretch;
  }

  .booking-form--bar .booking-form__field {
    padding: 12px 0;
    border-right: 0;
    border-bottom: 1px solid rgba(var(--theme-ink-rgb), 0.1);
  }

  .booking-form--bar .booking-form__field:nth-child(odd) {
    padding-right: 1.5rem;
    border-right: 1px solid rgba(var(--theme-ink-rgb), 0.1);
  }

  .booking-form--bar .booking-form__submit-wrap {
    grid-column: 1 / -1;
    padding-top: 1rem;
  }

  .booking-form--bar .booking-form__bar-submit {
    width: 100%;
  }
}

/* Below 1100px the fixed 113px height clips the stacked fields */
@media (max-width: 1099px) {
  .booking-form--bar {
    height: auto;
    min-height: 0;
    max-height: none;
    padding: clamp(1rem, 3vw, 1.5rem);
    border-radius: var(--home-radius-md, 16px);
  }
}

/* Phones: full-width submit and comfortable field spacing */
@media (max-width: 767px) {
  .booking-form--bar .booking-form__bar-submit {
    width: 100%;
  }

  .booking-form--bar .booking-form__field {
    padding: 14px 0;
  }
}
</style>
