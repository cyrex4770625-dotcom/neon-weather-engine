export { cities, province } from './cities.mjs'

const fields = {
  temperature_2m: ['tempC', '°C'],
  apparent_temperature: ['feelsC', '°C'],
  wind_speed_10m: ['windKmh', 'km/h'],
  wind_direction_10m: ['degrees', '°'],
  wind_gusts_10m: ['gustKmh', 'km/h'],
  precipitation: ['precipMm', 'mm'],
  snowfall: ['snowCm', 'cm'],
  snowfall_height: ['snowLineM', 'm'],
  freezing_level_height: ['freezingM', 'm'],
  soil_temperature_0cm: ['surfaceC', '°C']
}
const models = ['icon_eu', 'ecmwf_ifs025']
const compass = 'N NNE NE ENE E ESE SE SSE S SSW SW WSW W WNW NW NNW'.split(' ')

export function windFrom(degrees) {
  if (!Number.isFinite(degrees) || degrees < 0 || degrees > 360) return null
  return compass[Math.round(degrees / 22.5) % 16]
}

// Screening signal only. Ground cover and melt are not observed here.
export function settling({ snowCm, tempC, surfaceC }) {
  if (!Number.isFinite(snowCm) || snowCm < 0) return null
  if (snowCm === 0) return 'no-snowfall'
  if (![tempC, surfaceC].every(Number.isFinite)) return null
  if (surfaceC <= 0 && tempC <= 0) return 'favorable'
  if (surfaceC > 2 || tempC > 2) return 'unfavorable'
  return 'marginal'
}

// Linear interpolation to the first downward 0°C crossing, in metres ASL.
export function freezingLevel(profile) {
  if (!Array.isArray(profile) || !profile.length) return null
  for (const [i, p] of profile.entries()) {
    if (!Number.isFinite(p?.m) || !Number.isFinite(p?.c) ||
        (i && p.m <= profile[i - 1].m)) throw new RangeError('Invalid vertical profile')
  }
  for (const [i, p] of profile.entries()) {
    if (p.c === 0) return p.m
    const q = profile[i - 1]
    if (q && q.c > 0 && p.c < 0) return q.m + (p.m - q.m) * q.c / (q.c - p.c)
  }
  return null
}

export function compare(payload) {
  const { hourly: h, hourly_units: units, utc_offset_seconds: offset } = payload
  if (!Array.isArray(h?.time) || !h.time.length || offset !== 0)
    throw new TypeError('Expected hourly UTC data')
  const columns = models.map(model => Object.entries(fields).map(([field, [key, unit]]) => {
    const name = field + '_' + model
    const values = h[name]
    if (values === undefined && key !== 'tempC') return [key, []]
    if (!Array.isArray(values) || values.length !== h.time.length)
      throw new TypeError('Missing or misaligned: ' + name)
    if (units?.[name] !== unit && values.some(Number.isFinite))
      throw new TypeError('Unexpected unit: ' + name)
    return [key, values]
  }))
  return h.time.map((time, i) => {
    if (!/^\d{4}-\d\d-\d\dT\d\d:00$/.test(time) || !Number.isFinite(Date.parse(time+'Z')) ||
        (i && time <= h.time[i-1])) throw new TypeError('Invalid UTC timeline')
    const [icon, ecmwf] = columns.map(cols => {
      const row = Object.fromEntries(cols.map(([key, values]) =>
        [key, Number.isFinite(values[i]) ? values[i] : null]))
      row.from = row.windKmh > 0 ? windFrom(row.degrees) : null
      row.settling = settling(row)
      return row
    })
    const spreadC = [icon.tempC, ecmwf.tempC].every(Number.isFinite)
      ? Number(Math.abs(icon.tempC - ecmwf.tempC).toFixed(2)) : null
    return { utc: time + 'Z', icon, ecmwf, spreadC }
  })
}

export async function forecast(locations, { hours = 24, fetcher = globalThis.fetch,
  endpoint = 'https://api.open-meteo.com/v1/forecast', signal } = {}) {
  if (!Number.isInteger(hours) || hours < 1 || hours > 72) throw new RangeError('Use 1–72 hours')
  if (!Array.isArray(locations) || !locations.length || locations.some(p =>
    !Number.isFinite(p?.lat) || !Number.isFinite(p?.lon) ||
    Math.abs(p.lat) > 90 || Math.abs(p.lon) > 180)) throw new RangeError('Invalid locations')
  const result = []
  for (let i = 0; i < locations.length; i += 10) {
    const batch = locations.slice(i, i + 10)
    const url = new URL(endpoint)
    const params = { latitude: batch.map(p => p.lat), longitude: batch.map(p => p.lon),
      models, hourly: Object.keys(fields), forecast_hours: hours, timezone: 'GMT',
      wind_speed_unit: 'kmh', temperature_unit: 'celsius', precipitation_unit: 'mm' }
    for (const [k,v] of Object.entries(params)) url.searchParams.set(k, String(v))
    const response = await fetcher(url, { signal: signal ?? AbortSignal.timeout(20000) })
    if (!response.ok) throw new Error('Forecast HTTP ' + response.status)
    const data = await response.json()
    const rows = Array.isArray(data) ? data : [data]
    if (rows.length !== batch.length) throw new Error('Location count mismatch')
    rows.forEach((row, j) => {
      if (row.location_id != null && row.location_id !== j) throw new Error('Location order mismatch')
      result.push({ location: batch[j], elevationM: row.elevation ?? null, hourly: compare(row) })
    })
  }
  return result
}

// NWS wind chill index with metric input and output.
export function windChillC(tempC, windKmh) {
  if (![tempC, windKmh].every(Number.isFinite) || tempC > 10 || windKmh <= 3 * 1.609344) return null
  const f = tempC * 1.8 + 32
  const v = (windKmh / 1.609344) ** 0.16
  return (35.74 + 0.6215 * f - 35.75 * v + 0.4275 * f * v - 32) / 1.8
}
